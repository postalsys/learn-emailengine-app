---
title: Transactional Email Service
sidebar_position: 10
description: Use EmailEngine as a self-hosted service for application mail - how to submit, schedule, route through a relay, follow delivery and act on bounces
keywords:
  - transactional email
  - email delivery
  - SMTP relay
  - email scheduling
  - bounce detection
  - email queue
---

# Transactional Email Service

EmailEngine can serve as a self-hosted service for application mail such as receipts, sign-in codes and notifications. Your application submits a message over HTTP or SMTP, EmailEngine queues it and sends it from a registered account, and webhooks report what happened to it. This page shows how the parts fit together and links to the page that documents each one.

| Part | What it does | Documented on |
|------|--------------|---------------|
| Submit API or SMTP server | Take the message from your application | [Basic Email Sending](/docs/sending/basic-sending), [SMTP Server](/docs/sending/smtp-interface) |
| Outbox queue | Holds scheduled messages and retries temporary failures | [Outbox Queue](/docs/sending/outbox-queue) |
| SMTP gateway | Sends through a relay instead of the account's own server | [SMTP Gateways](/docs/sending/smtp-gateways) |
| Templates | Keep the wording out of your application code | [Templates](/docs/sending/templates) |
| Webhooks | Report sent, delayed, failed and bounced messages | [Webhooks](/docs/webhooks/overview) |

## Set Up the Sending Account

The account that sends application mail needs working SMTP settings, OAuth2 access, or a gateway. An account can be registered for sending only, with no mailbox access; EmailEngine then cannot see bounces, because it detects them [in the mailbox](#watch-for-bounces).

An ordinary mailbox has a daily sending limit set by its provider. For volumes above it, register a relay built for bulk mail as a [gateway](/docs/sending/smtp-gateways) and name it in each submission. The message still belongs to the account, so its webhooks and its Sent Mail copy work the same way.

Before going live, run a [delivery test](/docs/sending/deliverability/email-authentication-testing) to check that mail from this account passes SPF, DKIM and DMARC, through the gateway if you use one.

## Submit a Message

### Over HTTP

```bash
curl -XPOST "https://emailengine.example.com/v1/account/notifications/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-4815-shipped" \
  -d '{
    "from": { "name": "Example Shop", "address": "orders@example.com" },
    "to": { "name": "John Doe", "address": "john@example.com" },
    "subject": "Your order has shipped",
    "text": "Order 4815 is on its way.",
    "html": "<p>Order 4815 is on its way.</p>",
    "gateway": "transactional-relay",
    "copy": false
  }'
```

```json
{
  "response": "Queued for delivery",
  "messageId": "<188db4df-3abb-806c-94c8-7a9303652c50@example.com>",
  "sendAt": "2025-10-15T10:30:00.000Z",
  "queueId": "24279fb3e0dff64e",
  "idempotency": { "key": "order-4815-shipped", "status": "MISS" }
}
```

These options matter most for application mail:

| Option | Use |
|--------|-----|
| [`Idempotency-Key`](/docs/sending/basic-sending#idempotency) header | Repeat a request after a timeout without sending the message twice |
| [`gateway`](/docs/sending/smtp-gateways) | Send through a relay |
| [`copy: false`](/docs/sending/basic-sending#skip-sent-folder) | Keep automated mail out of the Sent Mail folder |
| [`template`](/docs/sending/templates) and `render` | Send a stored template filled with your values |
| [`sendAt`](/docs/sending/basic-sending#scheduled-sending) | Send at a later time |
| [`otp`](/docs/sending/basic-sending#one-time-passcodes) | Mark a sign-in code so that mail clients can offer it to the user |
| [`deliveryAttempts`](/docs/sending/basic-sending#custom-retry-attempts) | Give up sooner on a message that is worthless when late, such as a sign-in code |

### Over SMTP

Software that only speaks SMTP uses the built-in [SMTP server](/docs/sending/smtp-interface), which is off by default. Switch it on under **Configuration > SMTP server**. The username is the account ID and the password is an [access token](/docs/api-reference/access-tokens) with the `smtp` scope. Options go into message headers, which EmailEngine removes before delivery:

```text
From: Example Shop <orders@example.com>
To: john@example.com
Subject: Your order has shipped
X-EE-Gateway: transactional-relay
X-EE-Idempotency-Key: order-4815-shipped
X-EE-Send-At: 2025-10-16T14:00:00.000Z

Order 4815 is on its way.
```

The server's reply to the message names the queue ID: `250 Message queued for delivery as 24279fb3e0dff64e (2025-10-16T14:00:00.000Z)`. All headers are listed under [EmailEngine options as headers](/docs/sending/smtp-interface#emailengine-options-as-headers).

## Follow the Delivery

Store the `messageId` and the `queueId` of every submission next to the record the message is about, then update that record from the webhooks:

| Event | Meaning | What to do |
|-------|---------|------------|
| [`messageSent`](/docs/webhooks/messagesent) | The account's server or the gateway accepted the message | Mark it as sent. If `originalMessageId` is present and differs from `messageId`, the server [replaced the Message-ID](/docs/sending/threading/sending-threaded#message-id-rewriting-by-mail-servers): store the new one, because a bounce will name it |
| [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror) | An attempt failed. `job.nextAttempt` is the time of the next one, or `false` | Usually nothing, the queue retries on its own |
| [`messageFailed`](/docs/webhooks/messagefailed) | EmailEngine gave up on the message | Mark it as failed. The message can be [retried](/docs/sending/outbox-queue#retrying-failed-messages) while its content is kept |
| [`messageBounce`](/docs/webhooks/messagebounce) | The message was accepted, and returned later | Act on the reason, see below |

```javascript
async function updateMessage({ event, date, data }) {
  switch (event) {
    case 'messageSent':
      return await db.messages.update(
        { queueId: data.queueId },
        { status: 'sent', messageId: data.messageId, sentAt: date }
      );

    case 'messageFailed':
      return await db.messages.update(
        { queueId: data.queueId },
        { status: 'failed', reason: data.error }
      );

    case 'messageBounce':
      return await db.messages.update(
        { messageId: data.messageId },
        { status: 'bounced', reason: data.response?.message }
      );
  }
}

app.post('/webhooks', async (req, res) => {
  try {
    await updateMessage(req.body);
    res.sendStatus(200);
  } catch (err) {
    // Not stored, so let EmailEngine deliver the event again
    res.sendStatus(500);
  }
});
```

`app` is an Express application with a JSON body parser, and `db.messages` stands for your own storage. Match the first two events by `queueId` and bounces by `messageId`. The `queueId` of a `messageBounce` event is the ID the bouncing mail server used, not the one of EmailEngine.

## Watch for Bounces

`messageSent` is not proof of delivery. When the recipient's server refuses the message later, a bounce is sent to the envelope sender. EmailEngine detects it when it arrives in the mailbox of a registered account, and reports it as `messageBounce` with the failed recipient, the server's answer and a recommended action. A bounce that goes elsewhere, for example to a relay that collects them itself, is not seen by EmailEngine; use the relay's own reporting for those.

Only permanent failures produce the event. A notice that a message is delayed is reported as a `deliveryReport` on the `messageNew` event instead. See [Bounces](/docs/sending/deliverability/bounces) for the payload and the bounce categories.

## Keep the Queue Healthy

- **Watch the backlog.** The **Outgoing messages** queue under **System > Queues** shows how many messages wait, and the same numbers are available from the [outbox API](/docs/sending/outbox-queue#outbox-api) and as [metrics](/docs/advanced/monitoring).
- **Know the order of sending.** Messages of one account leave one at a time. More [submit workers](/docs/advanced/performance-tuning) help when many accounts send at once.
- **Pause when needed.** [Pausing the queue](/docs/sending/outbox-queue#pausing-the-queue) holds new deliveries, for example while a relay has an outage. Submissions are still accepted.

## See Also

- [Basic Email Sending](/docs/sending/basic-sending) - Every option of a submission, with examples
- [SMTP Gateways](/docs/sending/smtp-gateways) - Registering a relay and what it changes about a delivery
- [Outbox Queue](/docs/sending/outbox-queue) - Which failures are retried, when, and how to retry by hand
- [Suppression Lists](/docs/sending/deliverability/suppression-lists) - Leaving out addresses that bounced or unsubscribed
