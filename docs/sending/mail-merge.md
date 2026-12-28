---
title: Mail Merge
sidebar_position: 4
description: Send a personalized copy of one message to each of many recipients in a single request, with Handlebars placeholders, stored templates, per-recipient scheduling and unsubscribe handling
---

# Mail Merge

A mail merge turns one [submit request](/docs/api/post-v-1-account-account-submit) into a separate message for each recipient. Leave out `to`, and add a `mailMerge` array with one entry per recipient. Every copy is addressed to that recipient alone, is filled in with that recipient's values, and is queued, sent and reported on its own.

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": "Test message for {{params.nickname}}",
    "html": "<p>Hello {{params.nickname}}, welcome to our service!</p>",
    "mailMerge": [
      {
        "to": { "name": "Ada Lovelace", "address": "ada@example.com" },
        "params": { "nickname": "ada" }
      },
      {
        "to": { "name": "Grace Hopper", "address": "grace@example.com" },
        "params": { "nickname": "grace" }
      }
    ]
  }'
```

The response has one entry per recipient, in the order of the request:

```json
{
  "mailMerge": [
    {
      "success": true,
      "to": { "name": "Ada Lovelace", "address": "ada@example.com" },
      "messageId": "<91853631-2329-7f13-a4df-da377d873787@example.com>",
      "queueId": "182080c50b63e7e232a",
      "sendAt": "2025-05-14T09:12:23.123Z"
    },
    {
      "success": true,
      "to": { "name": "Grace Hopper", "address": "grace@example.com" },
      "messageId": "<8b47f91c-06f3-b555-ee19-2c99908aff25@example.com>",
      "queueId": "182080c50f283f49252",
      "sendAt": "2025-05-14T09:12:23.123Z"
    }
  ]
}
```

## The mailMerge Array

A request carries 1 to 1000 entries. Since v2.84.2 a longer list is refused with a validation error, so split a larger audience over several requests.

| Field | Required | Description |
|-------|----------|-------------|
| `to` | Yes | The recipient, as one `{ "name", "address" }` object |
| `params` | No | Values for the [placeholders](#personalization) in this recipient's copy |
| `messageId` | No | Message-ID of this copy, instead of a generated one |
| `sendAt` | No | When to send this copy. Overrides the message-level `sendAt` |
| `otp` | No | One-time passcode for this copy. Overrides the message-level `otp`. Since v2.87.0, see [One-Time Passcodes](/docs/sending/basic-sending#one-time-passcodes) |

A copy goes to its one `to` address; there is no `cc` or `bcc` in a mail merge. The rest of the submission (`from`, `attachments`, `headers`, `gateway`, `copy` and so on) applies to every copy, with these exceptions:

| Message-level field | With `mailMerge` |
|---------------------|------------------|
| `to`, `cc`, `bcc`, `envelope`, `raw`, `render` | Refused with a validation error |
| `messageId` | Ignored |
| `dryRun` | Nothing is queued and no preview is returned |

### Entries That Fail

An entry that cannot be queued does not stop the others, and the request is still answered with `200`. Check `success` for every entry:

```json
{
  "mailMerge": [
    {
      "success": false,
      "to": { "address": "ada@example.com" },
      "error": "Failed rendering html template",
      "code": "SubmitFail",
      "statusCode": 422
    }
  ]
}
```

A recipient who has unsubscribed from the [list](#unsubscribe-handling) the merge names is reported with `"success": true` and a `skipped` object instead of a `queueId`.

## Personalization

`subject`, `text`, `html` and `previewText` are [Handlebars](https://handlebarsjs.com/) templates. Conditions, loops, date formatting and the other helpers are described under [Template Syntax](/docs/sending/templates#template-syntax). These variables are available:

| Variable | Value |
|----------|-------|
| `{{params.*}}` | The values in the entry's `params` |
| `{{account.name}}`, `{{account.email}}` | Name and address of the sending account |
| `{{service.url}}` | The `serviceUrl` setting, or the `baseUrl` of the submission |
| `{{rcpt.unsubscribeUrl}}`, `{{rcpt.address}}`, `{{rcpt.name}}` | The recipient and a signed unsubscribe link. Only when the merge names a [`listId`](#unsubscribe-handling) |

```json
{
  "subject": "Your order #{{params.orderNumber}} has shipped",
  "html": "<p>Hi {{params.firstName}},</p><p>Tracking: <a href=\"{{params.trackingUrl}}\">{{params.trackingNumber}}</a></p>",
  "mailMerge": [
    {
      "to": { "address": "ada@example.com" },
      "params": {
        "firstName": "Ada",
        "orderNumber": "12345",
        "trackingNumber": "1Z999AA10123456784",
        "trackingUrl": "https://tracking.example.com/1Z999AA10123456784"
      }
    }
  ]
}
```

### When Placeholders Are Filled In

Content written into the request is rendered only for entries that carry `params`. An entry without it is sent with `{{params.firstName}}` as literal text. Give every entry a `params` object, even an empty one, when the content has placeholders.

Two cases render every entry, with or without `params`: a merge that names a `listId`, and a merge that uses a stored template with an HTML body.

### Missing Values

A placeholder with no value renders as an empty string, so `Hello {{params.name}}!` becomes `Hello !`. Use the `insert` helper to supply a default:

```handlebars
Hello {{insert params.name "default=there"}}!
```

### Template Escaping

In `html` and `previewText`, double braces escape HTML: a value of `<b>Ada</b>` shows up as that text, not as bold. Use triple braces to insert a value as HTML, and only with values you trust:

```json
{
  "html": "<p>Regards,</p>{{{params.signatureHtml}}}"
}
```

`subject` and `text` are plain text and are never escaped, so double braces are right there. To send literal braces in content that is rendered, put a backslash in front of them: `\{{not a placeholder}}`. Inside a JSON string the backslash itself is written as `\\`.

## Using a Stored Template

Name a [stored template](/docs/sending/templates) to keep the content out of the request:

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "template": "AAABgUIbuG0AAAAE",
    "mailMerge": [
      {
        "to": { "name": "Ada Lovelace", "address": "ada@example.com" },
        "params": { "firstName": "Ada" }
      },
      {
        "to": { "name": "Grace Hopper", "address": "grace@example.com" },
        "params": { "firstName": "Grace" }
      }
    ]
  }'
```

The template is loaded once, and then rendered for each entry with that entry's `params`. A template stored as Markdown is converted to HTML in the same step.

## Scheduling

A message-level `sendAt` applies to every copy. An entry's own `sendAt` overrides it, so one request can spread a merge over time:

```json
{
  "subject": "Newsletter",
  "html": "<p>Weekly update</p>",
  "mailMerge": [
    { "to": { "address": "ada@example.com" }, "sendAt": "2027-01-15T09:00:00.000Z" },
    { "to": { "address": "grace@example.com" }, "sendAt": "2027-01-15T09:05:00.000Z" }
  ]
}
```

## Unsubscribe Handling

Name a `listId`, and EmailEngine adds one-click unsubscribe headers with a signed link for each recipient, hosts the unsubscribe page, and skips recipients who have unsubscribed from that list:

```json
{
  "listId": "weekly-newsletter",
  "subject": "This week at Example",
  "html": "<p>Hello {{params.name}}</p><p><a href=\"{{rcpt.unsubscribeUrl}}\">Unsubscribe</a></p>",
  "mailMerge": [
    { "to": { "address": "ada@example.com" }, "params": { "name": "Ada" } }
  ]
}
```

`listId` is accepted only together with `mailMerge`, and needs the `serviceUrl` setting. [Suppression Lists](/docs/sending/deliverability/suppression-lists) describes the whole flow.

## Sending to a Large Audience

### Sent Mail Copies

By default every copy that is sent over SMTP is also uploaded to the Sent Mail folder. Set `"copy": false` to leave them out. See [Skip Sent Folder](/docs/sending/basic-sending#skip-sent-folder) for the exact rules.

### Provider Limits

A mail merge sends through the account's own mailbox, so the provider's limit on recipients per day applies. Google documents its limits [here](https://support.google.com/a/answer/166852) and Microsoft [here](https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits). A message over the limit is rejected by the provider and reported as a [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror), followed by [`messageFailed`](/docs/webhooks/messagefailed) once EmailEngine gives up on it. For larger volumes, send the merge through an [SMTP gateway](/docs/sending/smtp-gateways).

### Pacing

The copies are queued at once and then [leave one after another](/docs/sending/basic-sending#messages-are-sent-one-after-another) over the account's SMTP connection. To send more slowly, give the entries increasing `sendAt` times. This keeps the pacing in EmailEngine, where it survives a restart of your application:

```javascript
const recipients = [
  { email: 'ada@example.com', name: 'Ada' },
  { email: 'grace@example.com', name: 'Grace' },
  { email: 'linus@example.com', name: 'Linus' }
];

const PER_REQUEST = 500; // at most 1000 entries in one request
const INTERVAL = 10 * 1000; // one message every 10 seconds
const start = Date.now();

for (let i = 0; i < recipients.length; i += PER_REQUEST) {
  const batch = recipients.slice(i, i + PER_REQUEST);

  const response = await fetch('https://emailengine.example.com/v1/account/example/submit', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.EMAILENGINE_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      subject: 'Newsletter',
      html: '<p>Hello {{params.name}}</p>',
      copy: false,
      mailMerge: batch.map((recipient, n) => ({
        to: { address: recipient.email },
        params: { name: recipient.name },
        sendAt: new Date(start + (i + n) * INTERVAL).toISOString()
      }))
    })
  });

  if (!response.ok) {
    throw new Error(`Submission failed with ${response.status}: ${await response.text()}`);
  }

  const { mailMerge } = await response.json();
  for (const entry of mailMerge) {
    console.log(entry.to.address, entry.success ? entry.queueId || 'skipped' : entry.error);
  }
}
```

### Token Limits

An access token with a [send limit](/docs/api-reference/access-tokens#send-limit) (since v2.92.0) counts one message per `mailMerge` entry. A request that goes over the limit is answered with `429` and the code `SendRateLimited`, and nothing of it is queued. A merge with more entries than the limit allows in one window can never pass, so split it. A [reply-only](/docs/api-reference/access-tokens#reply-only) token cannot send a mail merge.

## Tracking Delivery

Every copy has its own `messageId` and `queueId`, and raises its own [delivery webhooks](/docs/sending/basic-sending#delivery-status). Store the `queueId` of each entry with the recipient it belongs to, and match the `queueId` of the `messageSent` and `messageFailed` events against it. The copies that are still waiting are listed by the [outbox API](/docs/sending/outbox-queue#outbox-api).

## See Also

- [Templates](/docs/sending/templates) - The template syntax, and storing the subject and body instead of repeating them
- [Suppression Lists](/docs/sending/deliverability/suppression-lists) - Keeping unsubscribed and bounced addresses out of a merge
- [Outbox Queue](/docs/sending/outbox-queue) - Watching a large merge drain, and cancelling what is still waiting
- [Sending Threaded Messages](/docs/sending/threading/sending-threaded) - Following up in the same conversation
- [Sending API](/docs/api-reference/sending-api) - The submit fields as a reference
