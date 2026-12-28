---
title: Sending Replies and Forwards
sidebar_position: 3
description: Reply to or forward a stored message with the reference object - what EmailEngine derives from the original, quoting, attachments, and the flags it sets
---

# Sending Replies and Forwards

A `reference` object in a submit call turns the new message into a reply to, or a forward of, a message that is already in the mailbox. You supply the message ID and the new text. EmailEngine reads the original and fills in the rest, as a mail client would.

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "reference": {
      "message": "AAAADQAABl0",
      "action": "reply",
      "inline": true
    },
    "html": "<p>Hello from myself!</p>"
  }'
```

```json
{
  "response": "Queued for delivery",
  "messageId": "<cf3e91a2-5d0c-4b0e-9a57-0d8f1c0c8a11@example.com>",
  "queueId": "24279fb3e0dff64e",
  "sendAt": "2025-05-14T10:02:27.135Z",
  "reference": {
    "message": "AAAADQAABl0",
    "success": true
  }
}
```

`message` is the EmailEngine message ID, the `id` field of a [listing](/docs/api/get-v-1-account-account-messages), a [search](/docs/receiving/searching) or a [`messageNew`](/docs/webhooks/messagenew) webhook. It is neither the IMAP UID nor the `Message-ID` header.

A reference needs a mailbox to read from. An account registered for sending only is refused with `400` and the code `ReferenceNotSupported`.

## What EmailEngine Fills In

| Part of the message | `reply` | `reply-all` | `forward` |
|---------------------|---------|-------------|-----------|
| `to` | The original's `Reply-To` address, or its sender | The same address and the original's `To` recipients | Nothing, [set it yourself](#forwarding-emails) |
| `cc` | Nothing | The original's `Cc` recipients | Nothing |
| `subject` | The original's subject with `Re:` | The original's subject with `Re:` | The original's subject with `Fwd:` |
| `In-Reply-To` header | The original's `Message-ID` | The original's `Message-ID` | Not set |
| `References` header | The original's chain and its `Message-ID` | The original's chain and its `Message-ID` | The original's chain and its `Message-ID` |
| Flag on the original | `\Answered` | `\Answered` | `$Forwarded` |

- The subject prefix is added only when the subject does not start with it already.
- `References` continues the chain of the original, or its `In-Reply-To` when it has no chain. Since v2.82.0 a chain longer than 21 IDs is cut to the first one and the 20 most recent. See [Threading headers](/docs/sending/threading#threading-headers-explained).
- The flag is set once the message has been sent over SMTP, by the account's own server or a gateway. A message sent through the Gmail API or Microsoft Graph leaves the flags of the original as they are. Before v2.90.0 a forward also set `\Answered`.

### The reference Object

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `message` | string | none | EmailEngine message ID of the original. Required unless `threadId` is set |
| `action` | string | `reply` | `reply`, `reply-all` or `forward` |
| `inline` | boolean | `false` | [Quote the original](#inline-boolean) under the new text |
| `forwardAttachments` | boolean | `false` | [Attach the files of the original](#forward-with-attachments). Only with `forward`; `true` with another action is refused with `400` |
| `ignoreMissing` | boolean | `false` | Send the message even if the original cannot be found, see [Missing Originals](#missing-originals) |
| `messageId` | string | none | Expected `Message-ID` of the original. When it does not match, the request is refused with `404` and the code `MessageNotFound` |
| `threadId` | string | none | Gmail thread to add the message to. Gmail API accounts only, ignored elsewhere. Can be used without `message` |

### Overriding the Derived Fields

A field you set yourself replaces the derived one:

```json
{
  "reference": {
    "message": "AAAADQAABl0",
    "action": "reply"
  },
  "to": [{ "address": "different-recipient@example.com" }],
  "subject": "Custom subject",
  "html": "<p>Reply with overrides</p>"
}
```

In a `reply-all`, the recipients you set are added to the derived ones instead. EmailEngine sets the threading headers itself, so leave `In-Reply-To` and `References` out of `headers`. A different subject can still make some mail clients show the message as a new conversation.

A [reply-only](/docs/api-reference/access-tokens#reply-only) access token (since v2.92.0) cannot redirect a reply: it may send only a `reply` or a `reply-all`, without recipients, custom headers or attachments of its own.

## Replying to Emails

### Reply All

```json
{
  "reference": {
    "message": "AAAADQAABl0",
    "action": "reply-all",
    "inline": true
  },
  "html": "<p>Reply to everyone</p>"
}
```

- The account's own address is left out, and every other address is used once.
- `Bcc` recipients of the original are never copied, since the others on the thread do not know about them. A `bcc` that you set yourself is sent.
- Since v2.99.0 an address in the original that cannot be used, such as a malformed one, is left out instead of failing the reply. An unusable address in your own request is [refused](/docs/sending/basic-sending#recipients).

### inline (boolean)

With `"inline": true` the original is quoted under your text, in the HTML part and in the plain-text part. The text part looks like this:

```text
Your reply content

> On Wed, May 14, 2025, 10:30 AM, Original Sender <sender@example.com> wrote:
>
> Original message content here
```

The HTML part puts the same line and the original HTML into a `blockquote`. Images that the original embeds by Content-ID are carried over, so the quote shows them.

Which parts the message gets depends on what you supply and on the original:

| You supply | The message has |
|------------|-----------------|
| `html` | An HTML part, and a text part generated from it. Both carry the quote |
| `text`, and the original has HTML | A text part, and an HTML part generated from it. Both carry the quote |
| `text`, and the original is plain text | A text part with the quote |

The header line is written in the language of `locale` and the date in the time zone `tz`, two [fields of the submission](/docs/sending/basic-sending#language-of-the-generated-text) that default to the account's and then the instance's setting. Before v2.90.0 only the date was localized.

## Forwarding Emails

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "reference": {
      "message": "AAAADQAABl0",
      "action": "forward",
      "inline": true,
      "forwardAttachments": true
    },
    "to": {
      "name": "Jane Doe",
      "address": "jane@example.com"
    },
    "html": "<p>FYI, see below</p>"
  }'
```

:::warning[A forward needs a recipient]
`to`, `cc` or `bcc` has to be set, because a forward has no recipient to derive. A forward without one is accepted into the queue, then fails at the first delivery attempt with `No recipients defined` and is reported by the [`messageFailed`](/docs/webhooks/messagefailed) webhook.
:::

With `inline`, the original is quoted under the headers of the forwarded message. In the text part:

```text
FYI, see below

> Begin forwarded message:
>
> From: Original Sender <sender@example.com>
> Subject: Original Subject
> Date: Wed, May 14, 2025, 10:30 AM
> To: <original-recipient@example.com>
>
> Original message content
```

Without `inline`, only your own text is sent.

### Forward with Attachments

`forwardAttachments` attaches every file of the original. Without it no files are attached, apart from images that the quoted HTML shows inline.

To forward only some of the files, leave `forwardAttachments` out and list them in [`attachments`](/docs/sending/basic-sending#attachments) by their ID, which is in the attachment list of the [message details](/docs/api/get-v-1-account-account-message-message):

```json
{
  "reference": {
    "message": "AAAADQAABl0",
    "action": "forward",
    "inline": true
  },
  "to": { "address": "recipient@example.com" },
  "html": "<p>The signed contract is attached.</p>",
  "attachments": [{ "filename": "contract.pdf", "reference": "AAAADQAABl0y" }]
}
```

EmailEngine downloads the files from the mailbox while the request is open. If a request with large attachments times out, raise its limit with the `X-EE-Timeout` header, in milliseconds. A message that grows larger than the sending server accepts is rejected at delivery.

## Missing Originals

If the original has been deleted or moved, the request is refused with `404` and the code `ReferenceNotFound`. A temporary failure to read it is tried three times before the error is returned.

With `"ignoreMissing": true` the message is queued anyway, without anything derived from the original: no recipients, no subject and no threading headers. Set `to` and `subject` yourself when you use it. The response shows what happened:

```json
{
  "response": "Queued for delivery",
  "messageId": "<cf3e91a2-5d0c-4b0e-9a57-0d8f1c0c8a11@example.com>",
  "queueId": "24279fb3e0dff64e",
  "sendAt": "2025-05-14T10:02:27.135Z",
  "reference": {
    "message": "AAAADQAABl0",
    "success": false,
    "error": "Referenced message was not found"
  }
}
```

## Delivery Status

Replies and forwards raise the same [webhooks](/docs/sending/basic-sending#delivery-status) as any other message. The payloads do not mention the original, so match them by the `queueId` of the submit response.

## See Also

- [Threading](/docs/sending/threading) - The headers that keep a conversation together
- [Basic sending](/docs/sending/basic-sending) - Composing a message rather than answering one
- [Message operations](/docs/receiving/message-operations) - Finding the message ID a reference needs
- [Sending API](/docs/api-reference/sending-api) - The reference block in the endpoint reference
- [messageFailed](/docs/webhooks/messagefailed) - The event a forward without recipients ends in
