---
title: Basic Email Sending
sidebar_position: 2
description: Send a message with the submit API - recipients, content, attachments, scheduling, tracking, idempotency, stored drafts, and how delivery is reported
---

# Basic Email Sending

[`POST /v1/account/{account}/submit`](/docs/api/post-v-1-account-account-submit) sends a message through a registered account. You describe the message as JSON, EmailEngine builds the MIME message, stores it in a queue and delivers it through the account's own SMTP server, the Gmail API or Microsoft Graph. This page starts with a first message and then goes through the options of a submission.

## Sending a First Message

### 1. Register the Account

An account that is already registered needs nothing here. Otherwise, add one with the [account registration API](/docs/api/post-v-1-account):

```bash
curl -XPOST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "example",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "imap": {
      "auth": { "user": "jane", "pass": "secretpass" },
      "host": "mail.example.com",
      "port": 993,
      "secure": true
    },
    "smtp": {
      "auth": { "user": "jane", "pass": "secretpass" },
      "host": "mail.example.com",
      "port": 465,
      "secure": true
    }
  }'
```

For an SMTP server on port 587 or 25, set `"secure": false`; the connection is then upgraded with STARTTLS. For Gmail and Microsoft 365 accounts, which sign in with OAuth2, see [Adding accounts](/docs/accounts).

### 2. Wait for the Connection

```bash
curl "https://emailengine.example.com/v1/account/example" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Wait until `state` is `connected`. Until the account has been assigned to a worker, which takes a moment after registration and after a restart, a submission is answered with `503` and `No active handler for requested account. Try again later.` Replies and forwards also need the mailbox to be reachable, because the referenced message is read from it.

### 3. Submit the Message

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [
      {
        "name": "Recipient Name",
        "address": "recipient@example.com"
      }
    ],
    "subject": "Test message",
    "text": "Hello from myself!",
    "html": "<p>Hello from myself!</p>"
  }'
```

```json
{
  "response": "Queued for delivery",
  "messageId": "<99f7f0ec-90a1-caaf-698b-18e096c7679e@example.com>",
  "sendAt": "2025-05-14T10:22:31.312Z",
  "queueId": "4646ac53857fd2b2"
}
```

The message is queued, not yet sent. Store the `messageId` and the `queueId`: the [delivery webhooks](#delivery-status) and the [outbox API](/docs/sending/outbox-queue#outbox-api) name the message by them.

To see the built message without sending it, add [`"dryRun": true`](#preview-mode-dry-run). To send real messages that never reach a real person, register an [Ethereal](https://ethereal.email/) test account: it puts everything it sends into its own inbox.

## Message Components

### Recipients

`to`, `cc` and `bcc` each take one address object or a list of them:

```json
{
  "to": [
    { "name": "Alice", "address": "alice@example.com" },
    { "name": "Bob", "address": "bob@example.com" }
  ],
  "cc": [{ "address": "manager@example.com" }],
  "bcc": [{ "address": "archive@example.com" }]
}
```

`name` is optional. `bcc` recipients get the message without the other recipients seeing their address.

An address that is not a valid email address is refused with `400`. Since v2.99.0 this includes an address that passes the format check but cannot be written into a message, such as one with an invisible character in it, which is refused with the code `EENVELOPE`. The check covers every address of the submission: `from`, `replyTo`, `to`, `cc`, `bcc`, `envelope` and the address headers of a [raw message](#raw-messages).

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Invalid email address \"us\\u200ber@example.com\"",
  "code": "EENVELOPE"
}
```

### Content

#### Plain Text and HTML

A message can carry both a plain-text and an HTML body:

```json
{
  "subject": "Welcome to our service",
  "text": "Welcome! Visit https://example.com to get started.",
  "html": "<p>Welcome!</p><p>Visit <a href='https://example.com'>our site</a> to get started.</p>"
}
```

#### HTML Only

An `html` body with no `text` still goes out as a `multipart/alternative` message: EmailEngine generates the plain-text part from the HTML, rendering each link as its text followed by the URL in square brackets. Supply `text` yourself when the generated wording is not what text-only clients should see:

```json
{
  "subject": "HTML Newsletter",
  "html": "<h1>Hello!</h1><p>This is an HTML email.</p>"
}
```

A [raw message](#raw-messages) is sent as given, with no generated part.

#### Preview Text

`previewText` is the short line mail clients show after the subject in the inbox list. EmailEngine inserts it into the HTML body as a hidden block, so it has an effect only when the message has `html`:

```json
{
  "subject": "Your order has shipped",
  "html": "<p>Order 4815 is on its way.</p>",
  "previewText": "Arriving Thursday"
}
```

### Attachments

Add attachments using the `attachments` array:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Document attached",
  "text": "Please find the document attached.",
  "attachments": [
    {
      "filename": "document.pdf",
      "content": "JVBERi0xLjQKJSBtaW5pbWFsIGV4YW1wbGUK",
      "contentType": "application/pdf"
    }
  ]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `content` | Unless `reference` is set | The file, base64-encoded |
| `reference` | No | The ID of an attachment on a stored message, from that message's attachment list. Attaches the file without downloading and uploading it again. Not accepted together with `content` |
| `filename` | No | File name shown to the recipient |
| `contentType` | No | MIME type. Derived from `filename` when left out |
| `contentDisposition` | No | `attachment` (the default) or `inline` |
| `cid` | No | Content-ID, for an [image the HTML refers to](#inline-images) |
| `encoding` | No | `base64`, the only accepted value |

A message can carry up to 500 attachments. Each `content` value, like `text`, `html`, and `raw`, is limited to `EENGINE_MAX_SIZE` (5 MB by default), and the whole request body to `EENGINE_MAX_BODY_SIZE` (50 MB by default); both are described under [environment variables](/docs/configuration/environment-variables#email-protocol-settings).

#### Inline Images

Reference inline images in HTML using Content ID:

```json
{
  "html": "<p>Logo: <img src='cid:logo' /></p>",
  "attachments": [
    {
      "filename": "logo.gif",
      "content": "R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=",
      "contentType": "image/gif",
      "cid": "logo"
    }
  ]
}
```

An `<img>` in `html` whose `src` is a `data:` URI is converted the same way: the image becomes an attachment named `image-1.png` (numbered, with the extension derived from the MIME type) with a generated Content-ID, and the `src` is rewritten to reference it. This applies to the `html` of the call, not to the HTML of a stored template.

### Custom Headers

`headers` adds headers to the message:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Test",
  "text": "Test message",
  "headers": {
    "X-Campaign-ID": "campaign-123",
    "X-Priority": "1"
  }
}
```

Use the [`replyTo`](#sender-information) field for the Reply-To address. For unsubscribe headers that EmailEngine generates and handles, see [Suppression Lists](/docs/sending/deliverability/suppression-lists).

### Sender Information

Override default sender information:

```json
{
  "from": {
    "name": "Support Team",
    "address": "support@example.com"
  },
  "replyTo": {
    "name": "No Reply",
    "address": "noreply@example.com"
  },
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Support Ticket Response",
  "text": "Your ticket has been updated."
}
```

Without `from`, the message is sent from the account's own name and address. Whether another address is accepted is up to the server that delivers the message. On a Microsoft Graph account it takes the [`useStructuredFormat`](/docs/api-reference/sending-api#request-parameters) query parameter, because Graph ignores the `From` address of a MIME message. `replyTo` accepts one address object or a list of them.

### Raw Messages

`raw` carries a complete RFC 822 message, base64-encoded, for a message built elsewhere that has to go out as it is. It cannot be combined with `text`, `html`, or `attachments`:

```json
{
  "raw": "TUlNRS1WZXJzaW9uOiAxLjANClN1YmplY3Q6IGhlbGxvIHdvcmxkDQoNCkhlbGxvIQ0K"
}
```

Fields sent alongside it are applied to the headers inside the message: `subject`, `from`, `to`, `cc`, `bcc`, and `messageId` replace the matching header, and `headers` adds to them. `envelope` sets the SMTP envelope; without it the envelope is derived from the `From`, `To`, `Cc`, and `Bcc` headers. `Message-ID`, `Date`, and `MIME-Version` are added when missing, and a `Bcc` header is removed before delivery. The `X-EE-*` control headers that the [SMTP server](./smtp-interface.md#emailengine-options-as-headers) reads are read from a raw message too, and removed from it.

## Delivery Options

### Scheduled Sending

`sendAt` holds the message until the given time:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Scheduled message",
  "text": "This will be sent at the specified time",
  "sendAt": "2025-12-25T09:00:00.000Z"
}
```

The response echoes the time, and the `Date` header of the message is set to it. A `sendAt` in the past sends at once. Until then the message is in the [outbox queue](/docs/sending/outbox-queue), where it can be sent early or cancelled.

### Skip Sent Folder

Prevent saving a copy to the Sent Mail folder:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "No copy saved",
  "text": "This won't appear in Sent Mail",
  "copy": false
}
```

Without `copy`, whether a copy is uploaded depends on how the message is delivered:

| Delivery | Default | With `copy` set |
|----------|---------|-----------------|
| Over the account's own SMTP server | Uploaded, unless the account's own `copy` setting is `false` | Followed |
| Over SMTP on a Gmail or Microsoft account | Not uploaded, the provider files the message itself | Followed, so `true` stores a second copy |
| Over SMTP on a delegated Microsoft 365 account | Uploaded, because the mail is sent through the owning account | Followed |
| Through a [gateway](#smtp-gateway) | Uploaded for every account type, because the provider never sees the message. The account's `copy` setting applies | Followed |
| Through the Gmail API or Microsoft Graph | Not uploaded, the provider files the message itself | Ignored |

No copy is stored for an account whose IMAP connection is disabled, for one that has neither an IMAP nor an OAuth2 configuration, or when the account has no folder flagged `\Sent`; the last case is logged with a warning. `sentMailPath` names another folder for the copy.

### Custom Message ID

`messageId` sets the `Message-ID` header instead of a generated value:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Custom ID",
  "text": "Message with custom ID",
  "messageId": "<custom-id-12345@example.com>"
}
```

Follow-up messages refer to this ID to stay in the same conversation, see [Sending threaded messages](/docs/sending/threading/sending-threaded).

### Delivery Status Notifications

`dsn` asks the receiving servers for a delivery status notification. It applies to SMTP deliveries:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "With DSN",
  "text": "Request delivery notification",
  "dsn": {
    "return": "headers",
    "notify": ["success", "failure", "delay"]
  }
}
```

| Field | Description |
|-------|-------------|
| `return` | Required. `headers` or `full`: how much of the message the notification quotes |
| `notify` | When to send one: any of `success`, `failure` and `delay`, or `never` |
| `id` | Envelope identifier (ENVID) that the notification repeats |
| `recipient` | Original recipient address (ORCPT) |

Not every server supports DSN.

### One-Time Passcodes

Since v2.87.0, a message carrying a login or verification code can also carry it in an `OTP-Token` header, as defined by the [OTP-Token Internet-Draft](https://datatracker.ietf.org/doc/draft-goto-otp-token/). Mail clients and browsers that support the header can offer the code to the user for the site it belongs to, instead of the user copying it out of the body:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Your sign-in code",
  "text": "Your sign-in code is 482913. It expires in 10 minutes.",
  "otp": {
    "code": "482913",
    "origin": "https://example.com"
  }
}
```

The message goes out with this header:

```
OTP-Token: "482913"; origin="https://example.com"
```

| Field | Description |
|-------|-------------|
| `code` | The passcode. Printable ASCII, up to 256 characters. It should also appear in the message body, for clients that do not read the header |
| `origin` | The site the code is for: an `https` URL, or `http` on a loopback host. A full URL is reduced to its origin, so `https://example.com/login` is sent as `https://example.com` |

Both fields are required. An invalid value is refused with `400`, as a validation error or, for a value that passes validation but cannot be written into the header, with the code `EOTP`. So is an `otp` sent with the `useStructuredFormat` query parameter, because the structured MS Graph send drops the header. In a [mail merge](/docs/sending/mail-merge) each entry can carry its own `otp`, which overrides the message-level one.

The feature is experimental: the draft is a work in progress, and EmailEngine follows its revisions. Reading the header from received messages is covered in [the message object](/docs/api-reference/messages-api#one-time-passcodes).

### Email Tracking

`trackOpens` and `trackClicks` add open and click tracking to the HTML body:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Tracked Email",
  "html": "<p>Check out <a href='https://example.com'>our website</a>!</p>",
  "trackOpens": true,
  "trackClicks": true
}
```

- `trackOpens` inserts a tracking pixel. When it is loaded, EmailEngine sends a `trackOpen` webhook.
- `trackClicks` rewrites the links to go through EmailEngine. When one is followed, EmailEngine sends a `trackClick` webhook.

A field that the message leaves out follows the instance setting: **Track email opens** and **Track link clicks** under **Configuration > Email processing** (`trackOpens` and `trackClicks` in the [Settings API](/docs/api/post-v-1-settings)). The pixel and the links point at the instance's `serviceUrl`, which has to be reachable from the internet. Tracking is not added when neither `serviceUrl` nor the `baseUrl` field of the submission is set. `baseUrl` replaces `serviceUrl` for one message and has to point at the same EmailEngine instance.

The [trackOpen](/docs/webhooks/trackopen) and [trackClick](/docs/webhooks/trackclick) pages describe the events and their payloads.

### Preview Mode (Dry Run)

`dryRun` builds the message and returns it without queuing it:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Test Email",
  "html": "<p>Preview this email</p>",
  "dryRun": true
}
```

**Response:**

```json
{
  "response": "Dry run",
  "messageId": "<generated-message-id@example.com>",
  "preview": "TUlNRS1WZXJzaW9uOiAxLjANClN1YmplY3Q6IGhlbGxvIHdvcmxkDQoNCkhlbGxvIQ0K"
}
```

`preview` is the complete RFC 822 message, base64-encoded, without the tracking pixel and the rewritten links. A dry run of a mail merge returns no preview.

### Network Configuration

#### Proxy Routing

`proxy` routes the SMTP connection through a proxy server:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Via Proxy",
  "text": "Sent through proxy",
  "proxy": "http://proxy.company.com:8080"
}
```

Accepted URL schemes are `http`, `https`, `socks`, `socks4`, `socks4a`, and `socks5`. Without it, the proxy of the account applies, and then the instance-wide proxy setting. A token with restricted permissions cannot set `proxy`, because it decides where a connection carrying the account's credentials goes; such a request is refused with `403`.

#### Local Address Binding

`localAddress` binds the SMTP connection to one of the IP addresses of the host:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "From Specific IP",
  "text": "Sent from specific interface",
  "localAddress": "192.168.1.100"
}
```

Both options apply to delivery over SMTP. A Gmail API or Microsoft Graph account sends through the provider's API, along the account's own route: its account-level [proxy](/docs/accounts/imap-smtp#what-the-per-account-proxy-covers), or the [local address](/docs/configuration/local-addresses) picked for it.

### Delivery Control

#### Custom Retry Attempts

`deliveryAttempts` sets how many times delivery of this message is tried:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "High Priority",
  "text": "Will retry up to 15 times",
  "deliveryAttempts": 15
}
```

The value is 0 to 100; 0 and 1 both mean a single attempt. The default is 10, set for the instance as **Delivery attempts** under **Configuration** > **Email processing** (the `deliveryAttempts` key in the [Settings API](/docs/api/post-v-1-settings)). A higher value keeps a message retrying for longer rather than making it more likely to arrive, so raise it only where a late delivery still has value.

#### SMTP Gateway

`gateway` delivers the message through a registered SMTP gateway:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "subject": "Via Gateway",
  "text": "Sent through custom gateway",
  "gateway": "gateway-id-123"
}
```

A gateway is a named SMTP relay registered with EmailEngine, such as a transactional sending service. The message is delivered through the relay instead of the account's own SMTP server or provider API, and still belongs to the account. [SMTP Gateways](/docs/sending/smtp-gateways) covers the gateway record, the API that manages it, and what changes for a message routed through one.

#### SMTP Envelope

`envelope` sets the SMTP envelope when it has to differ from the message headers, for example to collect bounces at another address. It applies to SMTP deliveries:

```json
{
  "to": [{ "address": "recipient@example.com" }],
  "from": { "address": "noreply@example.com" },
  "subject": "Envelope Example",
  "text": "Header From and SMTP MAIL FROM can differ",
  "envelope": {
    "from": "bounce@example.com",
    "to": ["actualrecipient@example.com"]
  }
}
```

Without it, the envelope is derived from the `from`, `to`, `cc` and `bcc` addresses.

### Language of the Generated Text

`locale` and `tz` decide the language and the time zone of text that EmailEngine itself writes into a message: the "On ... wrote:" line and the forwarded message headers of a [quoted original](/docs/sending/replies-forwards#inline-boolean). Both default to the account's own setting and then to the setting of the instance. They do not affect your content or [templates](/docs/sending/templates).

### Idempotency

An `Idempotency-Key` header makes a submission safe to repeat after a timeout or a lost response:

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-4815-shipped" \
  -d '{
    "to": [{ "address": "recipient@example.com" }],
    "subject": "Your order has shipped",
    "text": "Order 4815 is on its way."
  }'
```

The first request queues the message. A repeated request with the same key queues nothing and returns the first response again. The `idempotency` object of the response says which it was:

```json
{
  "response": "Queued for delivery",
  "messageId": "<c0fde527-5f16-1d6b-d191-0bea2716dcbc@example.com>",
  "sendAt": "2025-05-14T10:22:31.312Z",
  "queueId": "4646ac53857fd2b2",
  "idempotency": { "key": "order-4815-shipped", "status": "HIT" }
}
```

`status` is `MISS` for the request that was processed and `HIT` for a repeated one. The key is any string of up to 1024 characters, is scoped to the account, and is remembered for at least 24 hours. A request that failed does not use the key up. The body is not compared, so use a new key for every new message. Since v2.52.0.

## Sending Stored Drafts

Send a draft that already exists in the mailbox by referencing its message ID:

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/message/AAAAAQAACnA/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'
```

The message has to be a draft: stored in the Drafts folder or flagged `\Draft` on an IMAP account, labeled `DRAFT` on Gmail, or a draft message on Microsoft Graph. It can come from the user's mail client, or from the [message upload API](/docs/api/post-v-1-account-account-message), by uploading it to the Drafts folder with the `\Draft` flag. A draft with no recipients is refused with `400` and the code `DraftHasNoRecipients`.

The draft is queued like any other message, and the response carries the same `queueId` and `messageId`. The request body is optional and accepts the delivery options only: `envelope`, `copy`, `sentMailPath`, `sendAt`, `deliveryAttempts`, `gateway`, `dsn`, `proxy` and `localAddress`. The content is sent as stored, apart from the `X-EE-*` [control headers](/docs/sending/smtp-interface#emailengine-options-as-headers), which are applied and removed.

What happens to the draft after sending depends on the account:

- **Gmail API and Microsoft Graph accounts** use the provider's own draft-send call. The provider files the message in the Sent Mail folder and removes the draft.
- **IMAP accounts** send the draft over SMTP. The [sent copy](#skip-sent-folder) is stored as for any other message, and the draft is then deleted. If no sent copy exists, the draft is moved to Trash instead, so its content is not lost.

Draft submission was added in v2.76.0. The [endpoint reference](/docs/api/post-v-1-account-account-message-message-submit) has the full schema.

## Delivery Status

Delivery is reported by [webhooks](/docs/webhooks/overview). Add these events under **Configuration > Webhooks**:

| Event | When |
|-------|------|
| [`messageSent`](/docs/webhooks/messagesent) | The account's SMTP server, the gateway or the provider API accepted the message |
| [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror) | A delivery attempt failed. Sent for every failed attempt. `job.nextAttempt` is the time of the next one, or `false` when there is none |
| [`messageFailed`](/docs/webhooks/messagefailed) | EmailEngine gave up: the attempts ran out, or the server rejected the message for good |
| [`messageBounce`](/docs/webhooks/messagebounce) | A bounce for the message arrived in the mailbox |

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2025-05-14T10:32:39.499Z",
  "event": "messageSent",
  "data": {
    "messageId": "<99f7f0ec-90a1-caaf-698b-18e096c7679e@example.com>",
    "response": "250 2.0.0 Ok: queued as 5755482356",
    "queueId": "4646ac53857fd2b2",
    "envelope": {
      "from": "jane@example.com",
      "to": ["recipient@example.com"]
    }
  }
}
```

`messageSent` means that the account's own server took the message, not that the recipient has it. That server delivers the message onward, and if the recipient's server refuses it, the refusal comes back as a [bounce](/docs/sending/deliverability/bounces) in the mailbox.

A message that is still queued, scheduled or failed is listed by the outbox API. `GET /v1/account/{account}/outbox` (since v2.86.0) lists one account and is reachable with a token bound to it; `GET /v1/outbox` lists the whole instance:

```bash
curl "https://emailengine.example.com/v1/account/example/outbox" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Troubleshooting

### The Login Is Refused

A `messageDeliveryError` with the `errorCode` `EAUTH` means that the SMTP server refused the login. After a `5xx` reply, the usual case, the message is not retried. Gmail and Yahoo refuse the account password: use OAuth2 or an app password. Microsoft accounts need OAuth2. See [Gmail](/docs/accounts/gmail/gmail-imap) and [Microsoft 365](/docs/accounts/microsoft-365/outlook-365).

### `503` on Submit

`No active handler for requested account. Try again later.` means that no worker holds the account yet. Repeat the request once the account's `state` is `connected`.

### `429` on Submit

The code `SendRateLimited` comes from the [send limit](/docs/api-reference/access-tokens#send-limit) of the access token, not from the mail provider. A limit of the provider shows up as a delivery error instead.

### Large Messages

A request body over `EENGINE_MAX_BODY_SIZE` is refused by EmailEngine. A message under that limit can still be larger than the account's server accepts, commonly 20 to 25 MB after base64 encoding, which adds about a third to the size of an attachment. The delivery then fails with the server's `5xx` reply.

### Messages Are Sent One After Another

EmailEngine keeps one SMTP connection per connection configuration (server, credentials, proxy, local address and TLS options), reuses it for up to 100 messages, and closes it after 10 minutes without a send. The messages of one account therefore leave one at a time. The submit worker settings under [performance tuning](/docs/advanced/performance-tuning) add parallel deliveries for different accounts, not for one. For the time limits of a delivery, see [SMTP Timeout](/docs/sending/outbox-queue#smtp-timeout).

## See Also

- [Replies and forwards](/docs/sending/replies-forwards) - Answering a stored message rather than composing one
- [Templates](/docs/sending/templates) - Reusing a subject and body across sends
- [Outbox queue](/docs/sending/outbox-queue) - Watching, retrying, and cancelling a queued message
- [Sending API](/docs/api-reference/sending-api) - The endpoint reference for every field on this page
- [messageSent](/docs/webhooks/messagesent) - The event that confirms the handoff to the server
