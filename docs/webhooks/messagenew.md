---
title: "messageNew"
sidebar_position: 3
description: "Webhook event triggered when a new email is detected in a mailbox folder"
---

# messageNew

The `messageNew` webhook event is triggered when EmailEngine detects a new email in a monitored mailbox folder. It is the event whose payload depends on the most settings, see [Configuration Options](#configuration-options).

## When This Event is Triggered

The `messageNew` event fires when:

- A new email arrives in a synced mailbox (INBOX, Sent, or any other monitored folder)
- An existing email is moved or copied into a monitored folder from another folder (IMAP and MS Graph; on Gmail API accounts a move is a label change)
- On Gmail API and MS Graph accounts, a change notification reports a message EmailEngine has not seen before

The event is triggered after EmailEngine has fetched and parsed the message metadata from the mail server. On IMAP accounts a message that the server does not return on the first fetch is retried three times before a [`messageMissing`](/docs/webhooks/messagemissing) event is sent instead.

Nothing is sent for messages an IMAP server received before the account's `notifyFrom`. The default webhook target also skips the event when the instance-wide `webhookEvents` allowlist does not include `messageNew`, or, with `inboxNewOnly` set, when the message is outside the Inbox. [Webhook routes](/docs/webhooks/webhook-routing) apply their own filters instead of those two.

:::note[The initial sync does not replay the mailbox]
A newly connected IMAP account only reports messages received after `notifyFrom`, which defaults to the moment the account was registered. The rest of the mailbox is indexed silently, and is reachable through the API without ever producing an event. Set `notifyFrom` to an earlier date, when [registering the account](/docs/api/post-v-1-account) or on a [flush](/docs/accounts/imap-indexers#changing-indexer-for-existing-account), to have older messages reported as well. Gmail API and MS Graph accounts ignore the field and never replay history.
:::

By default the event is sent for every monitored folder. Set [`inboxNewOnly`](/docs/webhooks/overview#inbox-only-webhooks-inboxnewonly) to limit the default webhook to messages in the Inbox.

When the new message is itself a bounce or an ARF complaint, this event is sent first, with `isBounce` or `isComplaint` set, and a [`messageBounce`](/docs/webhooks/messagebounce) or [`messageComplaint`](/docs/webhooks/messagecomplaint) event follows it.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL, `null` if not set |
| `account` | string | Yes | Account ID that received the message |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `path` | string | Yes | Folder the message was found in. IMAP and MS Graph accounts report the folder path (for example `INBOX`). Gmail over IMAP reports `[Gmail]/All Mail`, or the localized name of that folder, for everything outside Spam and Trash, and Gmail API accounts always report `\All`; use `data.labels` or `data.messageSpecialUse` for the folder of a Gmail message |
| `specialUse` | string | No | Special use flag of the folder, for example `\Inbox`, `\Sent` or `\Trash`. Gmail API accounts report `\All` |
| `event` | string | Yes | Always `messageNew` |
| `data` | object | Yes | Message data object (see below) |

The unique event identifier is sent as the HTTP header `X-EE-Wh-Event-Id`, not in the JSON payload.

### Message Data Fields (`data` object)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | EmailEngine message ID. Base64url-packed folder and UID for IMAP, the provider's message ID for Gmail API and MS Graph |
| `uid` | number | IMAP only | IMAP UID of the message within the folder |
| `path` | string | No | Folder path. IMAP accounts only. Gmail API and MS Graph accounts report the folder in the top-level `path` instead |
| `specialUse` | string | No | Special use flag of the folder at `path`, the same value as the top-level `specialUse`. IMAP accounts only |
| `emailId` | string | No | Globally unique message ID: IMAP `EMAILID` where the server supports `OBJECTID`, the Gmail message ID, or the Graph message ID |
| `threadId` | string | No | Thread identifier, when the server or provider supplies one |
| `date` | string | Yes | Message date (ISO 8601): the `Date` header on IMAP accounts, or the time the server received the message when the header has no valid date. Gmail API and MS Graph accounts always report the time the message was received |
| `flags` | array | No | IMAP flags (for example `["\\Seen", "\\Flagged"]`). `\Recent` is never included |
| `labels` | array | No | Gmail labels, on Gmail API accounts and on Gmail over IMAP. System labels use their IMAP special-use names (`\Inbox`, `\Sent`, `\Trash`, `\Drafts`, `\Junk`); other labels are reported by Gmail label ID on API accounts and by name over IMAP. On MS Graph accounts the array carries the message's Outlook categories, and is absent when it has none |
| `unseen` | boolean | No | `true` if the message has not been read. Absent when read |
| `flagged` | boolean | No | `true` if the message is flagged or starred. Absent otherwise |
| `answered` | boolean | No | `true` if the message has been replied to. Absent otherwise |
| `draft` | boolean | No | `true` if the message is a draft. Absent otherwise |
| `size` | number | No | Message size in bytes. Not reported for MS Graph accounts |
| `subject` | string | No | Decoded subject line |
| `from` | object | No | Sender address object |
| `replyTo` | array | No | Reply-To addresses. IMAP servers usually repeat the `from` address here when the message has no `Reply-To` header |
| `sender` | object | No | Sender address. IMAP servers usually repeat the `from` address here when the message has no `Sender` header |
| `to` | array | No | Recipient addresses |
| `cc` | array | No | CC recipient addresses |
| `bcc` | array | No | BCC recipient addresses (rarely available) |
| `messageId` | string | No | Message-ID header value |
| `inReplyTo` | string | No | In-Reply-To header for threading |
| `attachments` | array | No | List of [attachment objects](#attachment-object-structure). Listed whatever the settings; only their content depends on `notifyAttachments` |
| `headers` | object | No | Selected email headers. Only present when `notifyHeaders` is configured (see below) |
| `text` | object | No | The [message body](#text-object-structure). Absent when the message has no text part |
| `preview` | string | No | Short body preview supplied by the provider. Gmail API and MS Graph accounts only |
| `deliveryReport` | object | No | Parsed delivery status notification, set when the message is a "delivered" or "delayed" DSN (see below) |
| `isAutoReply` | boolean | No | `true` when the message looks like an automatic reply. The subject decides it when it begins with `Auto reply`, `Automatic reply`, `Automatic response`, `Out of Office`, `Out of the Office`, `OOF:` or `OOO:`, or with `Auto:` on a message that also has an `In-Reply-To` header. Otherwise an `Auto-Submitted: auto-replied`, a `Precedence: auto-reply`, or any `X-Auto-Response-Suppress`, `X-Autoresponder`, `X-Autorespond` or `X-Autoreply` header decides it |
| `isBounce` | boolean | No | `true` when the message was recognized as a bounce. A [`messageBounce`](/docs/webhooks/messagebounce) event follows this one |
| `isComplaint` | boolean | No | `true` when the message was recognized as an ARF complaint. A [`messageComplaint`](/docs/webhooks/messagecomplaint) event follows this one |
| `otp` | object | No | One-time passcode from the message's `OTP-Token` header: `code`, `origin` and `authenticated`. Only present when `notifyHeaders` lists `otp-token` or `*`. Experimental, since v2.87.0. See [One-Time Passcodes](/docs/api-reference/messages-api#one-time-passcodes) |
| `relatedMessageId` | string | No | Message-ID of the original message a bounce or complaint refers to. Set together with `isBounce` or `isComplaint`. Releases before v2.81.2 listed bounces in a `bounces` array on the original message instead |
| `seemsLikeNew` | boolean | Yes | `true` if EmailEngine has not seen this message on the account before, so it is probably new rather than moved or copied. The check is an approximate one, over `emailId` where the server supplies one and the Message-ID otherwise. Always `false` for a message the account sent itself: one in the Sent folder, or, on Gmail, one carrying the `\Sent` label even next to `\Inbox`. On Gmail API accounts, where a move is a label change and never produces this event, it is `true` for every other message. Before v2.87.1 Gmail API accounts reported `true` for sent messages as well |
| `category` | string | No | Gmail inbox tab. Gmail API accounts report `primary`, `social`, `promotions`, `updates` or `forums`, derived from the message labels. Gmail over IMAP resolves it with a server-side search when `resolveGmailCategories` is enabled, and can additionally report `reservations` and `purchases` |
| `messageSpecialUse` | string | No | Special use of the folder the message belongs to, for example `\Inbox`, `\Sent` or `\Junk`. Derived from the folder or, on Gmail, from the labels |
| `missingRetries` | number | No | IMAP only. How many extra fetch attempts were needed before the server returned the message |
| `missingDelay` | number | No | IMAP only. Milliseconds spent waiting between those attempts |
| `calendarEvents` | array | No | Parsed calendar event data. Only when `notifyCalendarEvents` is enabled |
| `summary` | object | No | What the AI model returned for the message, including its `riskAssessment`. Only when `generateEmailSummary` is enabled, for Inbox messages the AI pre-processing filter selects |

### Delivery Report Structure

When an incoming message is a delivery status notification ([RFC 3464](https://www.rfc-editor.org/rfc/rfc3464)) reporting a successful delivery or a delay, EmailEngine parses its `message/delivery-status` part into `data.deliveryReport`. Failures are not reported here - those raise a separate [`messageBounce`](/docs/webhooks/messagebounce) event instead. Only messages in the Inbox are checked.

Every field of the report is passed through with its name camelCased, so the exact set of keys depends on what the reporting server sent. A value that starts with an address type, such as `rfc822; user@example.com`, is split into a `label` and a `value`, and `Arrival-Date` is normalized to an ISO 8601 timestamp:

```json
{
  "deliveryReport": {
    "reportingMta": { "label": "dns", "value": "mx.example.com" },
    "arrivalDate": "2026-08-17T09:12:44.000Z",
    "finalRecipient": { "label": "rfc822", "value": "user@example.com" },
    "action": "delayed",
    "status": "4.4.1",
    "diagnosticCode": { "label": "smtp", "value": "451 4.4.1 Connection timed out" }
  }
}
```

A notification that reports on several recipients is described one recipient at a time, so `action`, `status`, and `diagnosticCode` always belong together rather than being mixed across recipients. This shape was introduced in v2.78.0; earlier versions reported only a fixed subset of the fields.

### Address Object Structure

The `from`, `sender`, `replyTo`, `to`, `cc`, and `bcc` fields contain address objects:

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | Display name (may be empty) |
| `address` | string | Email address |

### Attachment Object Structure

Each attachment in the `attachments` array contains:

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Attachment ID for downloading via the API |
| `contentType` | string | MIME type (for example `application/pdf`) |
| `encodedSize` | number | Size of the attachment as the mail server or the provider reports it. For IMAP accounts that is the encoded size, about a third larger than the file |
| `size` | number | Size of the file in bytes, as an estimate (since v2.90.0) |
| `filename` | string | Filename (if provided) |
| `contentId` | string | Content-ID with its angle brackets, when the part has one. This is what a `cid:` reference in the HTML names |
| `embedded` | boolean | `true` if part of a `multipart/related` group |
| `inline` | boolean | `true` if the part is marked for inline display |
| `encodedInMessage` | boolean | `true` if the part belongs to an attached `message/rfc822` rather than to the message itself. IMAP and Gmail API accounts only |
| `method` | string | Calendar method (for `text/calendar` parts) |
| `content` | string | Base64-encoded content. Only when `notifyAttachments` is enabled, and only for attachments within `notifyAttachmentSize` |

### Text Object Structure

The `text` object describes the message body. With `notifyText` off it carries only `id` and `encodedSize`; every other field needs it:

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Text part ID for fetching the full content through the API |
| `encodedSize` | object | Size in bytes of the `plain` and `html` parts, for the ones the message has |
| `plain` | string | Plain text body |
| `html` | string | HTML body, or its [web-safe](/docs/receiving/web-safe-html) version when `notifyWebSafeHtml` is on |
| `webSafe` | boolean | `true` when `html` is the web-safe version |
| `markdown` | string | The body as [Markdown](/docs/receiving/web-safe-html#requesting-markdown), made from the web-safe HTML. Only with `notifyMarkdown` (since v2.97.0) |
| `removed` | object | What `notifyNewContentOnly` took out of the web-safe HTML and the Markdown: `quotes` for the quoted thread history, `signature` for a signature or a disclaimer, both booleans (since v2.97.0) |
| `hasMore` | boolean | `true` if any of the bodies was cut at `notifyTextSize`, otherwise `false` |

### Calendar Event Object Structure

If `notifyCalendarEvents` is enabled and the message contains `text/calendar` or `application/ics` attachments, each distinct event UID appears once in `calendarEvents`. A calendar file larger than 1 MB is not read. Empty values are omitted:

| Field | Type | Description |
|-------|------|-------------|
| `eventId` | string | Calendar event UID |
| `attachment` | string | ID of the attachment the event was parsed from |
| `method` | string | iCalendar method (`REQUEST`, `CANCEL`, and so on), in the letter case the message uses |
| `summary` | string | Event title |
| `description` | string | Event description, cut at `notifyTextSize` |
| `timezone` | string | Time zone ID from the embedded `VTIMEZONE` |
| `startDate` | string | Event start (ISO 8601) |
| `endDate` | string | Event end (ISO 8601) |
| `organizer` | string | Event organizer |
| `filename` | string | Attachment filename. Defaults to `invite.ics` for `REQUEST` and `CANCEL`, otherwise `event.ics` |
| `contentType` | string | MIME type of the attachment |
| `encoding` | string | Always `base64` |
| `content` | string | Base64-encoded iCalendar data. Left out when the file is larger than `notifyAttachmentSize` |

### AI Fields

`summary` is the JSON object the AI model returned for the message, and its contents depend on the configured instructions. Its `riskAssessment.risk` is held at the floor set by EmailEngine's own checks on the message, and `riskAssessment.signals` lists what they found. See [AI and ChatGPT Integration](/docs/receiving/ai-processing#webhook-enhancement) for the properties the built-in instructions ask for. Before v2.82.0 the risk assessment was lifted out of it into a separate `riskAssessment` field and the request id, token count and model name were merged into it; since v2.82.0 the object is delivered as the model returned it, with `riskAssessment` inside. Releases before v2.82.0 could also add `embeddings`, vector embeddings of the message text, when `openAiGenerateEmbeddings` was on; that setting is still accepted but has no effect.

## Example Payload

An IMAP account with `notifyText` and `notifyMarkdown` on, and `notifyHeaders` set to `["message-id", "list-id"]`. The message has no `List-ID` header, so only the other one is included:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T10:24:18.412Z",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "event": "messageNew",
  "data": {
    "id": "AAAADAAABy4",
    "uid": 1838,
    "path": "INBOX",
    "specialUse": "\\Inbox",
    "date": "2026-12-15T10:24:07.000Z",
    "flags": [],
    "unseen": true,
    "size": 85214,
    "subject": "Delivery date for order #10482",
    "from": {
      "name": "John Smith",
      "address": "john.smith@example.net"
    },
    "replyTo": [
      {
        "name": "John Smith",
        "address": "john.smith@example.net"
      }
    ],
    "sender": {
      "name": "John Smith",
      "address": "john.smith@example.net"
    },
    "to": [
      {
        "name": "Jane Doe",
        "address": "jane.doe@example.com"
      }
    ],
    "attachments": [
      {
        "id": "AAAADAAABy4y",
        "contentType": "application/pdf",
        "encodedSize": 82940,
        "size": 60610,
        "embedded": false,
        "inline": false,
        "encodedInMessage": false,
        "filename": "quote-10482.pdf"
      }
    ],
    "messageId": "<d1f7c3a2-6b0e-4c55-9f3e-2a8b7c90e411@example.net>",
    "headers": {
      "message-id": ["<d1f7c3a2-6b0e-4c55-9f3e-2a8b7c90e411@example.net>"]
    },
    "text": {
      "id": "AAAADAAABy6TkaMxLjGRozEuMpA",
      "encodedSize": {
        "plain": 108,
        "html": 128
      },
      "plain": "Hi Jane,\n\nCould you confirm the delivery date for order #10482? The signed quote is attached.\n\nThanks,\nJohn\n",
      "html": "<p>Hi Jane,</p><p>Could you confirm the delivery date for order #10482? The signed quote is attached.</p><p>Thanks,<br>John</p>\n",
      "hasMore": false,
      "markdown": "Hi Jane,\n\nCould you confirm the delivery date for order #10482? The signed quote is attached.\n\nThanks,\nJohn"
    },
    "messageSpecialUse": "\\Inbox",
    "seemsLikeNew": true
  }
}
```

## Example: Gmail API Account

On a Gmail API account `path` and `specialUse` are `\All`, the folder is expressed through `labels` and `messageSpecialUse`, and `category` names the inbox tab. With `notifyText` off, `text` carries only the ID and the sizes:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "gmail-user",
  "date": "2026-12-15T10:24:18.412Z",
  "path": "\\All",
  "specialUse": "\\All",
  "event": "messageNew",
  "data": {
    "id": "1942f0c6a7b3d851",
    "emailId": "1942f0c6a7b3d851",
    "threadId": "1942f0c6a7b3d851",
    "date": "2026-12-15T10:24:07.000Z",
    "flags": [],
    "labels": ["\\Inbox"],
    "category": "primary",
    "unseen": true,
    "size": 4187,
    "subject": "Delivery date for order #10482",
    "from": {
      "name": "John Smith",
      "address": "john.smith@example.net"
    },
    "to": [
      {
        "name": "Jane Doe",
        "address": "jane.doe@example.com"
      }
    ],
    "messageId": "<d1f7c3a2-6b0e-4c55-9f3e-2a8b7c90e411@example.net>",
    "text": {
      "id": "krAxOTQyZjBjNmE3YjNkODUxk5GhMJGhMZA",
      "encodedSize": {
        "plain": 78,
        "html": 98
      }
    },
    "preview": "Hi Jane, Could you confirm the delivery date for order #10482? Thanks, John",
    "messageSpecialUse": "\\Inbox",
    "seemsLikeNew": true
  }
}
```

## Configuration Options

Several settings shape the `messageNew` payload. Set them through the [Settings API](/docs/api/post-v-1-settings) or in the **Payload contents** card under **Configuration > Webhooks**; the AI ones are under **Configuration > AI processing**. They apply to every webhook: the default URL, account URLs and [webhook routes](/docs/webhooks/webhook-routing).

### Text Content Options

| Setting | Description |
|---------|-------------|
| `notifyText` | Include the message body in `text`. Set to `true` at first start, so it is on unless switched off. The rest of this table needs it |
| `notifyTextSize` | Maximum size of each body. Set to `2097152` (2 MB) at first start; `0` removes the limit. Longer content is cut and `text.hasMore` is `true` |
| `notifyWebSafeHtml` | Replace `text.html` with a sanitized [web-safe](/docs/receiving/web-safe-html) rendering and set `text.webSafe`. A message with no HTML part gets one made from its plain text. Inline images of up to 2 MB are embedded as data URIs |
| `notifyMarkdown` | Add `text.markdown`, the body as Markdown, for integrations and language models. Inline images stay `cid:` references. Since v2.97.0 |
| `notifyNewContentOnly` | Cut the web-safe HTML and the Markdown down to what the sender wrote this time, without quoted history, signatures and disclaimers, and add `text.removed`. `text.plain`, and `text.html` when it is not web-safe, keep the whole message. No effect unless `notifyWebSafeHtml` or `notifyMarkdown` is on. Since v2.97.0 |
| `disableThreadCollapse` | Show quoted thread history expanded in the web-safe HTML. By default it is folded into one collapsed block |

[Web-Safe HTML](/docs/receiving/web-safe-html#in-webhooks) describes the renderings in detail.

### Header Options

| Setting | Description |
|---------|-------------|
| `notifyHeaders` | Header names to include in `data.headers`. Use `["*"]` for all headers. Names are compared lowercase, so pass them in lowercase when setting this through the API (`["list-id", "x-priority"]`); the admin UI lowercases them for you |

Regardless of this setting, EmailEngine always fetches the headers it needs for its own auto-reply and bounce detection. They appear in the payload only when `notifyHeaders` names them.

Listing `otp-token` (or `*`) also adds the `otp` field, the parsed one-time passcode, to the payload (since v2.87.0). It is left out otherwise, because the [OTP-Token draft](https://datatracker.ietf.org/doc/draft-goto-otp-token/) asks that the code be kept out of sight, and a webhook copies it to every receiver.

### Attachment Options

| Setting | Description |
|---------|-------------|
| `notifyAttachments` | Include attachment content, base64-encoded, in `attachments[].content` |
| `notifyAttachmentSize` | Maximum `encodedSize` in bytes of an attachment whose content is included. Larger attachments keep their metadata but no content. Empty or `0` sets no limit |

### Calendar Options

| Setting | Description |
|---------|-------------|
| `notifyCalendarEvents` | Parse `text/calendar` and `application/ics` attachments into `calendarEvents` |

### AI Options

| Setting | Description |
|---------|-------------|
| `generateEmailSummary` | Add `summary` to Inbox messages |

It needs `openAiAPIKey` to be set as well, and it applies only to messages in the Inbox that have a text or HTML body. Which of those are sent to the AI provider is decided by the code-free `openAiPreProcessingFilter` setting (accounts, folders and conditions on this payload); the `openAiPreProcessingFn` script it replaces is deprecated. See [AI and ChatGPT Integration](/docs/receiving/ai-processing) for what the generated fields contain.

## Handling the Event

A message moved or copied in from another folder, an automatic reply, and a message outside the Inbox all arrive as `messageNew` too, so a handler for incoming mail filters on the payload before it does any work. `seemsLikeNew` is `false` for a message EmailEngine has already seen on the account, and `messageSpecialUse` names the folder's role for every account type, including Gmail API accounts where `path` is always `\All`. When `notifyText` is off, or `text.hasMore` says the body was cut at `notifyTextSize`, the full message is one API call away by `data.id`:

```javascript
async function handleMessageNew(event) {
  const { account, data } = event;

  if (!data.seemsLikeNew || data.isAutoReply) {
    // Moved or copied from another folder, or an automatic reply
    return;
  }

  if (data.messageSpecialUse !== '\\Inbox') {
    return;
  }

  let text = data.text;
  if (!text?.plain && !text?.html || text.hasMore) {
    const response = await fetch(
      `https://emailengine.example.com/v1/account/${account}/message/${data.id}?textType=*`,
      { headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' } }
    );
    ({ text } = await response.json());
  }

  await processInboxEmail(account, data, text);
}
```

## Related Events

- [messageDeleted](/docs/webhooks/messagedeleted) - Triggered when a message is removed
- [messageUpdated](/docs/webhooks/messageupdated) - Triggered when flags or labels change
- [messageBounce](/docs/webhooks/messagebounce) - Triggered when a bounce is detected
- [messageComplaint](/docs/webhooks/messagecomplaint) - Triggered when an ARF complaint is detected

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing
- [Webhook events reference](/docs/reference/webhook-events) - Every event and its payload in one place
- [Message Operations](/docs/receiving/message-operations) - Fetching the full message through the API
- [Web-safe HTML](/docs/receiving/web-safe-html) - What `notifyWebSafeHtml` does to the HTML body
- [Settings API](/docs/api/post-v-1-settings) - Setting the `notify*` options
