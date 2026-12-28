---
title: Sending Emails
sidebar_position: 1
description: How EmailEngine sends email through a registered account - the submit API, the SMTP server, mail merge, templates, gateways, and how delivery is reported
---

# Sending Emails

EmailEngine sends email through a registered account: over the account's own SMTP server, through the Gmail API or Microsoft Graph, or through a separate [SMTP gateway](/docs/sending/smtp-gateways). The request is the same whichever of these is behind the account.

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": { "name": "Recipient Name", "address": "recipient@example.com" },
    "subject": "Hello from EmailEngine",
    "text": "Plain text version",
    "html": "<p>HTML version</p>"
  }'
```

The response confirms that the message is queued, not that it was sent. [Basic Email Sending](/docs/sending/basic-sending) explains the request field by field.

## Ways to Send

| You want to | Use |
|-------------|-----|
| Send a new message | [`POST /v1/account/{account}/submit`](/docs/sending/basic-sending) |
| Answer or forward a message in the mailbox | The same endpoint with a [`reference`](/docs/sending/replies-forwards) object |
| Send a sequence that stays in one conversation | The same endpoint with [threading headers](/docs/sending/threading/sending-threaded) |
| Send a personalized copy to each of many recipients | The same endpoint with a [`mailMerge`](/docs/sending/mail-merge) array |
| Reuse a stored subject and body | A [`template`](/docs/sending/templates) ID in the submission |
| Send a draft that is already in the mailbox | [`POST /v1/account/{account}/message/{message}/submit`](/docs/sending/basic-sending#sending-stored-drafts) |
| Send from software that only speaks SMTP | The built-in [SMTP server](/docs/sending/smtp-interface) |
| Send through a relay instead of the account's own server | An [SMTP gateway](/docs/sending/smtp-gateways) |

The SMTP server and an SMTP gateway are opposite ends of the same path. The SMTP server is how your software hands a message *to* EmailEngine. A gateway is where EmailEngine delivers a message *to*, in place of the account's own server.

## What Happens to a Message

1. **Validation.** EmailEngine checks the request, reads the referenced message or the template if there is one, and builds the MIME message.
2. **Queuing.** The message is stored in the [outbox queue](/docs/sending/outbox-queue), and the response returns its `queueId` and `messageId`.
3. **Delivery.** A submit worker hands the message to the SMTP server or the provider API, at once or at the `sendAt` time. A temporary failure is retried with increasing delays.
4. **Sent copy.** After an SMTP delivery, a copy is uploaded to the Sent Mail folder, unless the provider files it there itself or the submission [turns the copy off](/docs/sending/basic-sending#skip-sent-folder).

Each outcome is reported by a webhook:

| Event | Meaning |
|-------|---------|
| [`messageSent`](/docs/webhooks/messagesent) | The account's server, the gateway or the provider API accepted the message |
| [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror) | A delivery attempt failed. Another one follows unless it was the last |
| [`messageFailed`](/docs/webhooks/messagefailed) | EmailEngine gave up on the message |
| [`messageBounce`](/docs/webhooks/messagebounce) | The message was accepted, and a [bounce](/docs/sending/deliverability/bounces) for it arrived in the mailbox later |

## Checking Deliverability

- [Bounces](/docs/sending/deliverability/bounces) - What EmailEngine reports when a sent message is returned
- [Email authentication testing](/docs/sending/deliverability/email-authentication-testing) - Whether the account's mail passes SPF, DKIM and DMARC
- [Inbox placement testing](/docs/sending/deliverability/inbox-placement-testing) - Whether mail lands in the inbox or in spam
- [Suppression lists](/docs/sending/deliverability/suppression-lists) - Leaving out recipients who unsubscribed

## See Also

- [Basic Email Sending](/docs/sending/basic-sending) - Where to start: a first message and every option of a submission
- [Sending API](/docs/api-reference/sending-api) - The fields of the submit endpoint as a reference
- [Outbox Queue](/docs/sending/outbox-queue) - Retries, scheduled messages and failed messages
- [Transactional Email Service](/docs/sending/transactional-service) - Combining these pages into a setup for application mail
