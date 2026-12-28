---
title: Message IDs Explained
sidebar_position: 2
description: Understand the different types of message identifiers in EmailEngine and when to use each one
---

# Message IDs Explained

A message returned by EmailEngine carries several identifiers: `id`, `uid`, `emailId`, `threadId` and `messageId`. Each one has a different scope and a different lifetime, and choosing the wrong one is the most common cause of a "message not found" error after a move.

## Quick Reference

| Identifier    | Stability                                | Scope              | Use it for                                          |
| ------------- | ---------------------------------------- | ------------------ | --------------------------------------------------- |
| **id**        | Stable while the message stays in its folder (IMAP); permanent (Gmail API, MS Graph) | This EmailEngine instance | Every API call that addresses a message |
| **uid**       | Stable within a folder                   | One IMAP folder    | UID range searches on IMAP accounts                 |
| **emailId**   | Permanent                                | The email entity   | Tracking a message across folders where available  |
| **threadId**  | Permanent                                | The conversation   | Grouping messages into threads where available     |
| **messageId** | Permanent                                | Global             | Integration with external systems, deduplication    |

## The `id` Property

The `id` is the identifier EmailEngine uses in every message URL: `GET /v1/account/{account}/message/{id}`, `DELETE`, `PUT .../move`, and so on.

**Example**: `"AAAADAAAB40"`

What it contains depends on the backend the account uses:

| Backend | What `id` is | Survives a move? |
| ------- | ------------ | ---------------- |
| IMAP | A packed reference to the folder plus the message UID (see below) | No. The message gets a new `id` in the destination folder |
| Gmail API | The Gmail message ID, the same value as `emailId` | Yes. A Gmail move is a label change |
| MS Graph | The Graph message ID, the same value as `emailId`. EmailEngine requests immutable IDs from Graph | Yes |

### How the IMAP `id` Is Built

For an IMAP account EmailEngine packs two 32-bit numbers into a URL-safe base64 string: a per-account folder number and the IMAP UID. The folder number is allocated the first time EmailEngine sees a folder, and the mapping from that number back to the folder path and its `UIDVALIDITY` is stored in Redis with the account. The string is short and lets EmailEngine locate the message on the server without a lookup by `Message-ID`.

:::warning[An `id` only means something to the instance that issued it]
The folder number in an IMAP `id` is resolved through Redis. Another EmailEngine instance cannot resolve it, and it stops resolving if that Redis database is flushed or restored from a backup taken before the folder was first seen.

Store `messageId` next to any `id` you persist for longer than a request. It is a property of the email itself, so it survives all of the above. See [Choosing the Right Identifier](#choosing-the-right-identifier).
:::

### Old IDs Become Invalid After a Move (IMAP)

```javascript
// The message is in INBOX
const message = await getMessage("account1", "AAAADAAAB40");

// Move it to Archive. The response carries the new id
const moveResponse = await moveMessage("account1", "AAAADAAAB40", "Archive");
const newId = moveResponse.id;

// The old id now returns 404 for this account
```

Use the new `id` for any follow-up call. For cross-folder tracking that does not depend on the move response, use `emailId` or `messageId`.

On an IMAP account, an `id` that cannot be decoded at all, because it is truncated or was never issued by EmailEngine, is answered with 400 and the message `Invalid identifier` by every endpoint that takes one. Before v2.79.8 a truncated `id` produced a 500 instead.

## The `uid` Property

The IMAP **Unique Identifier** (UID) is an integer assigned by the IMAP server within a folder. The API reports it as `uid` on IMAP accounts only.

**Example**: `2240`

### Characteristics

- **Folder-specific**: Each folder has its own UID sequence
- **Ascending**: A new message always gets a higher UID than the messages already in the folder
- **Not reused**: A deleted UID is not reassigned in that folder for as long as the folder's `UIDVALIDITY` value stays the same. If the server resets `UIDVALIDITY` (after a folder rebuild, for example), every UID in that folder changes, and so does every IMAP `id` that referenced it
- **Changes on move**: A moved message gets a new UID in the destination folder
- **IMAP only**: The Gmail API and MS Graph backends have no UIDs, so `uid` is absent from their messages and a search by `uid` is refused there with a 400

### When to Use

Use `uid` for range-based operations on IMAP accounts:

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"search": {"uid": "100:500"}}'
```

This matches every message whose UID is between 100 and 500. The same criteria select the messages of a [bulk update, move or delete](/docs/receiving/message-operations#bulk-actions). The search value accepts the IMAP sequence-set syntax, so `"150,200,250"` is valid too.

## The `emailId` Property

A **stable identifier for the email entity itself** that does not change when the message is moved. On an IMAP server that provides one, copies of a message share it.

**Example**: `"187a29df5a2"`

### Availability

`emailId` is present only when the backend provides one:

| Backend | Source of `emailId` |
| ------- | ------------------- |
| IMAP server advertising `OBJECTID` (RFC 8474) | The `EMAILID` fetch item |
| Gmail over IMAP (`X-GM-EXT-1`) | `X-GM-MSGID` |
| Gmail API | The Gmail message ID (same value as `id`) |
| MS Graph | The Graph message ID (same value as `id`) |

Other IMAP servers, including most self-hosted ones, return no `emailId`. The same rule applies to `threadId`, which comes from `THREADID` (OBJECTID) or `X-GM-THRID` on IMAP and from the thread or conversation ID on the API backends. See [Threading](/docs/sending/threading) for what a `threadId` is good for.

Always check for it before relying on it:

```javascript
const trackingId = message.emailId || message.messageId;
```

### When to Use

Use `emailId` when you need to recognize the same message in two folders:

```javascript
const message1 = await getMessage("account1", id1);
const message2 = await getMessage("account1", id2);

if (message1.emailId && message1.emailId === message2.emailId) {
  console.log("Same email in different folders");
}
```

It is also a search term: `{"search": {"emailId": "187a29df5a2"}}` finds the message in the folder named by `path`, or wherever it is on an account that supports `path=\All`. See [Searching messages](/docs/receiving/searching#uid-and-id-operators).

## The `messageId` Property

The value of the email's `Message-ID` header, which the sending system generates to be globally unique.

**Example**: `"<01000187a29df5a2@example.com>"`

### Characteristics

- **From the email header**: RFC 5322 `Message-ID`
- **Globally unique by convention**: Uniqueness is not enforced. Senders can reuse a value or omit the header, and a copy of the message in another mailbox carries the same value
- **Permanent**: Stays the same through moves and copies. A forward is a new message with a `Message-ID` of its own
- **Available on every backend**: It is a property of the email, not of the server

### When to Use

Use `messageId` for:

1. **Integration with external systems**: Most mail-aware systems already key on `Message-ID`
2. **Deduplication**: Detect the same message arriving twice, or in two accounts
3. **Thread reconstruction**: `inReplyTo` and the `References` header contain the `Message-ID` values of its parents
4. **Persistence**: The one identifier that stays valid after an EmailEngine reinstall, a Redis restore, or a migration to another instance

A message without the header has no `messageId`, so fall back to the `id` when you use it as a key:

```javascript
const key = message.messageId || `${account}:${message.id}`;
```

### Searching by Message-ID

Use a header search to find a message by its `Message-ID`:

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"search": {"header": {"Message-ID": "<123@abc.example.com>"}}}'
```

### Thread Tracking

The `messageId` property works together with the `inReplyTo` field and the `References` header. `inReplyTo` is a field of its own on listings and message details; `References` has no field and is read from `headers.references` on message details, as the raw header value:

```json
{
  "messageId": "<current-message@example.com>",
  "inReplyTo": "<parent-message@example.com>",
  "headers": {
    "references": ["<original-message@example.com> <parent-message@example.com>"]
  }
}
```

To rebuild a conversation without a `threadId`, start from the first message's `messageId`, find replies whose `inReplyTo` matches, and follow the `Message-ID` values listed in `References`. See [Tracking Email Replies](/docs/receiving/tracking-replies).

## Sequence Numbers

IMAP sequence numbers give a message's position within a folder (1, 2, 3, ...). They are part of the IMAP protocol and EmailEngine does not expose them, because they change whenever a message earlier in the folder is expunged:

```text
INBOX before:           INBOX after expunging 1:
Seq 1: Message A        Seq 1: Message B  (was 2)
Seq 2: Message B        Seq 2: Message C  (was 3)
Seq 3: Message C        Seq 3: Message D  (was 4)
Seq 4: Message D
```

:::info[Internal Implementation]
IMAP servers push untagged `EXPUNGE` and `FETCH` responses using sequence numbers. EmailEngine keeps an ordered list of each folder's UIDs in Redis and resolves the sequence number against that list before acting on the notification. This only happens with the `full` [IMAP indexer](/docs/accounts/imap-indexers); the `fast` indexer ignores these notifications, which is one reason it does not report flag changes or deletions.
:::

## Attachment and Text Identifiers

Attachments and text bodies have their own opaque identifiers, returned in `attachments[].id` and `text.id` on message details. They are built on top of the message identifier: on IMAP the attachment `id` packs the same folder-and-UID reference as the message `id` together with the MIME part number, and on the API backends it packs the provider's message ID together with what the provider needs to fetch the part. Treat them as opaque strings, obtain them from a message details or webhook payload, and use them with `GET /v1/account/{account}/attachment/{attachment}` and `GET /v1/account/{account}/text/{text}` on the same instance. Like the IMAP message `id`, they are not portable between instances.

## Choosing the Right Identifier

```mermaid
graph TD
    Start[What do you need?]
    Start --> API{Call the EmailEngine<br/>API for this message?}
    Start --> Range{Select a UID range<br/>on an IMAP account?}
    Start --> Track{Recognize the message<br/>after a move?}
    Start --> External{Key an external<br/>system on it?}

    API -->|Yes| UseId[Use id]
    Range -->|Yes| UseUid[Use uid]
    External -->|Yes| UseMessageId1[Use messageId]

    Track -->|Yes| Provider{emailId present<br/>on this account?}
    Provider -->|Yes| UseEmailId[Use emailId]
    Provider -->|No| UseMessageId2[Use messageId]

    style Start fill:#e1f5ff,color:#1c1e21
    style UseId fill:#e8f5e9,color:#1c1e21
    style UseUid fill:#e8f5e9,color:#1c1e21
    style UseEmailId fill:#e8f5e9,color:#1c1e21
    style UseMessageId1 fill:#e8f5e9,color:#1c1e21
    style UseMessageId2 fill:#e8f5e9,color:#1c1e21
```

When you store messages in your own database, keep all of them: `messageId` as the key that lasts, `emailId` when present, and `id` for the next API call, updated whenever the message moves. [Deleted vs Moved](/docs/receiving/tracking-deleted#deleted-vs-moved) shows how to follow a message across folders with them.

## See Also

- [Message operations](/docs/receiving/message-operations) - Where each identifier appears in practice
- [Threading](/docs/sending/threading) - What a `threadId` is for, and which providers assign one
- [Searching messages](/docs/receiving/searching) - Searching by `uid`, `emailId`, `threadId` and headers
- [Messages API](/docs/api-reference/messages-api) - The fields these identifiers occupy
- [Webhooks overview](/docs/webhooks/overview) - The events whose payloads carry these identifiers
