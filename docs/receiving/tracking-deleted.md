---
title: Tracking Deleted Messages
sidebar_position: 9
description: "How EmailEngine detects message deletions on IMAP, Gmail API and Microsoft Graph accounts, and how to tell a deletion from a move"
keywords:
  - deleted messages
  - IMAP EXPUNGE
  - message deletion
  - sync tracking
  - UIDVALIDITY
---

# Tracking Deleted Messages

Detecting that a message is gone is harder than detecting that one arrived. A new message announces itself; a deleted one leaves a gap that has to be noticed by comparing what the server has now with what EmailEngine saw before. This page explains how EmailEngine does that on each backend, what the `messageDeleted` webhook carries, and how to tell a deletion from a move.

What a deletion looks like depends on the account:

| Account | `messageDeleted` means | A move shows up as |
| --- | --- | --- |
| IMAP | The message is gone from that folder, deleted or moved | `messageDeleted` and `messageNew` |
| Gmail over IMAP | The message is gone from All Mail, Spam or Trash | `messageUpdated` between labels, `messageDeleted` and `messageNew` to and from Spam or Trash |
| Gmail API | The message is gone from the account | `messageUpdated` |
| Microsoft Graph | The message is gone from the mailbox | `messageNew` in the destination |

## How EmailEngine Tracks Deletions

### IMAP Accounts

An IMAP connection can watch one folder at a time, providers limit the number of connections per account, and a server does not report what happened while the client was disconnected. EmailEngine therefore keeps an index of every folder it syncs: the UID, flags and a few headers of each message, plus the folder's UIDVALIDITY, UIDNEXT, message count and, where the server supports CONDSTORE, HIGHESTMODSEQ. Deletions are found in two ways.

**In the watched folders, as they happen.** The folder EmailEngine keeps selected (INBOX, or All Mail on Gmail, or the first entry of the account's `path` list when that list limits the synced folders), and any folder listed in the account's `subconnections` (each watched over a connection of its own), reports removals immediately as untagged `EXPUNGE` responses, or `VANISHED` responses when the server supports QRESYNC. EmailEngine resolves the sequence number or UID against its index, removes the entry, and emits `messageDeleted`.

**In every folder, on the resync cycle.** Every `imap.resyncDelay` seconds (default 900) EmailEngine runs `STATUS` on each folder and compares the result with the stored values:

```
Before: messages=100, UIDNEXT=150, HIGHESTMODSEQ=12345
After:  messages=95,  UIDNEXT=150, HIGHESTMODSEQ=12351

Conclusion: the folder changed, and since UIDNEXT did not move,
nothing was added - 5 messages were removed
```

If the counts, UIDNEXT and HIGHESTMODSEQ all match the stored values, nothing changed and the folder is skipped. Otherwise the folder is opened and synced. When the drift can be explained by additions alone, a partial sync fetches only the new messages. When it cannot, a full sync walks the server's message list and compares it against the index:

```
Index:  [100, 101, 102, 103, 104, 105]
Server: [100, 102, 104, 105, 106]

Deleted: [101, 103]
Added:   [106]
```

Each UID missing from the server produces a `messageDeleted` event. On a server without CONDSTORE, a full sync also runs at least every 30 minutes for a folder whose counts did not change, because such a server cannot report flag changes any other way. The interval is set with the `EENGINE_IMAP_FULL_SYNC_DELAY` environment variable (default `30m`).

**UIDVALIDITY change.** If a folder's UIDVALIDITY differs from the stored one, the server has invalidated every UID EmailEngine knows. The index is rebuilt silently and a single [`mailboxReset`](/docs/webhooks/mailboxreset) event (`reason: "uidValidityChange"`) is emitted instead of a `messageDeleted` per message. The same happens with `reason: "syncStateLost"` when EmailEngine finds its stored index for a folder gone, for example after Redis evicted it.

:::warning[Fast indexer]
Deletion tracking needs the full indexer, which is the default. An account set to the fast indexer keeps no per-message index, ignores EXPUNGE responses, and never emits `messageDeleted`. Each IMAP account stores its indexer when it is added, from its own `imapIndexer` field or else the instance-wide `imapIndexer` setting (**Configuration** > **Email processing** in the admin interface), so changing the setting does not switch accounts that already exist; a [flush](/docs/api/put-v-1-account-account-flush) that carries `imapIndexer` switches one. See [IMAP indexers](/docs/accounts/imap-indexers).
:::

### Gmail API Accounts

EmailEngine reads the account's history log, which lists each message that was permanently removed. Moving a message to Trash, or between labels, is a label change in Gmail and arrives as [`messageUpdated`](/docs/webhooks/messageupdated) with the label difference; `messageDeleted` is emitted only when the message is gone from the account.

### Microsoft Graph Accounts

Graph sends a `deleted` change notification for a message that was removed from a folder. Before emitting `messageDeleted`, EmailEngine checks whether the message still exists in the mailbox. A message that was moved rather than deleted still exists, so no `messageDeleted` is sent for it; the destination folder reports it as a new message instead.

## Deletion Webhooks

### messageDeleted Event

When EmailEngine detects a deleted message, it sends a [`messageDeleted` webhook](/docs/webhooks/messagedeleted):

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2025-01-15T10:30:00.000Z",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "event": "messageDeleted",
  "data": {
    "id": "AAAAAQAAAeE",
    "uid": 12345
  }
}
```

`path` is the folder the message was deleted from. What `data` holds depends on the account:

| Account | Fields in `data` |
| --- | --- |
| IMAP | `id` and `uid` |
| Gmail API | `id`, `threadId`, `flags`, `labels` and `category` |
| Microsoft Graph | `id` |

The message itself can no longer be fetched. Keep whatever you need about a message from its `messageNew` event.

### messageMissing Event

A related event, [`messageMissing`](/docs/webhooks/messagemissing), is emitted when EmailEngine was told about a new message but could not fetch it, because it was removed before the fetch. It carries `id`, plus `uid`, `missingRetries` and `missingDelay` for IMAP accounts, and no message content. Treat it as "this message existed briefly"; there will be no `messageNew` for it.

## Deleted vs Moved

On Gmail API and Microsoft Graph accounts there is nothing to tell apart: a `messageDeleted` always means the message is gone. A move is a `messageUpdated` with the label difference on Gmail, and a `messageNew` with the same `emailId` as before on Microsoft Graph.

On IMAP accounts a move is a `messageDeleted` in the source folder and a `messageNew` in the destination, and the message gets a new UID and a new EmailEngine `id` there. The two events have to be matched by something that survives the move:

- `emailId`, when the server supports the OBJECTID extension (RFC 8474) or is Gmail. It is in the `messageNew` payload and identifies the message across folders
- Otherwise the `messageId` field, the Message-ID header. Copies of one message share it, so also check that the original is the one that was just reported deleted

Gmail over IMAP is a special case. EmailEngine syncs `[Gmail]/All Mail`, `[Gmail]/Spam` and `[Gmail]/Trash` rather than every label, so a move between labels is a label change on the All Mail copy and arrives as `messageUpdated`. Only moving a message to Trash or Spam removes it from All Mail and produces the pair of events.

This handler keeps a record per message, marks it as deleted when the deletion arrives, and turns the deletion into a move when the same message shows up in another folder within a minute. `db.messages` stands for a collection in your own database:

```javascript
const MOVE_WINDOW = 60 * 1000;

async function handleMessageDeleted({ account, data }) {
  await db.messages.updateOne(
    { account, id: data.id },
    { $set: { deletedAt: new Date() } }
  );
}

async function handleMessageNew({ account, path, data }) {
  // What identifies the message in every folder it is moved to
  const key = data.emailId || data.messageId;

  const moved = key && await db.messages.findOne({
    account,
    key,
    deletedAt: { $gte: new Date(Date.now() - MOVE_WINDOW) }
  });

  if (moved) {
    await db.messages.updateOne(
      { _id: moved._id },
      { $set: { id: data.id, path }, $unset: { deletedAt: '' } }
    );
    return;
  }

  await db.messages.insertOne({ account, id: data.id, key, path, subject: data.subject, date: data.date });
}
```

A cleanup job can then remove the records whose `deletedAt` is older than your retention period.

The window of one minute covers a move between watched folders. A move between two folders that are both found on the resync cycle can report the deletion and the arrival up to a cycle apart, so widen the window when moves between non-watched folders matter.

The arrival can also be reported before the deletion. A handler that has to cover that order as well checks, when a deletion arrives, whether a newer record with the same key exists.

## Bursts of Deletions

A folder that is emptied while EmailEngine is disconnected, or one that is not the watched folder, reports all of its deletions in one burst when the next sync runs, so a burst is not by itself evidence that the deletions happened together.

## See Also

- [IMAP indexers](/docs/accounts/imap-indexers) - The fast indexer does not detect deletions at all
- [messageDeleted](/docs/webhooks/messagedeleted) - The event and its payload
- [messageMissing](/docs/webhooks/messagemissing) - A message that vanished before EmailEngine could fetch it
- [Message operations](/docs/receiving/message-operations) - Deleting a message yourself
- [mailboxReset](/docs/webhooks/mailboxreset) - When the server invalidates the index rather than the message
