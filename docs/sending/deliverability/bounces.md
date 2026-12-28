---
title: Bounce Detection and Handling
sidebar_position: 1
description: How EmailEngine recognizes bounces in a mailbox, what the messageBounce webhook carries, how bounces are classified, and how to act on them
keywords:
  - bounces
  - bounce detection
  - bounce email
  - delivery status
  - hard bounce
  - soft bounce
  - email delivery
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Bounce Detection and Handling

A bounce is a message that reports that an earlier one could not be delivered. EmailEngine recognizes bounces that arrive in the mailbox of a registered account, finds out which message and which recipient each one is about, and reports it with the [`messageBounce`](/docs/webhooks/messagebounce) webhook.

## How Bounce Detection Works

1. EmailEngine hands your message to the account's mail server, which accepts it. You get a `messageSent` webhook.
2. The mail server tries to deliver the message to the recipient's server, and that server refuses it.
3. The mail server sends a bounce to the sender's address. It arrives in the mailbox like any other message.
4. EmailEngine reads the bounce, and takes from it the recipient, the reason, and the `Message-ID` of your message.
5. You get the `messageNew` webhook for the bounce, marked with `isBounce`, and after it a `messageBounce` webhook.

A refusal that the account's own server gives while EmailEngine is handing the message over is not a bounce. It is reported at once by [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror) and [`messageFailed`](/docs/webhooks/messagefailed).

### Which Messages Are Checked

EmailEngine checks new messages in the Inbox and in the Junk folder, on IMAP, Gmail API and Microsoft Graph accounts alike. Only a message that looks like a bounce is downloaded and read. One of these is enough:

- A sender such as `Mail Delivery System`, `Mailer-Daemon` or `postmaster@`
- A `message/delivery-status` part
- An attached original message, together with a subject that mentions a failure
- A subject used by common mail servers, such as `Mail delivery failed` or `Delivery Status Notification`
- An `Undeliverable:` subject with an `Auto-Submitted` header, as Exchange sends it

### Which Bounces Are Reported

`messageBounce` is sent only when all of these are found:

- The delivery has failed for good. The report says so with the action `failed`, or the bounce is recognized from its text
- The address of the recipient that failed
- The `Message-ID` of the original message

A bounce that lacks one of them is logged and not reported. A report about a delayed or a completed delivery is not a bounce: in the Inbox it becomes the [`deliveryReport`](/docs/webhooks/messagenew) of the `messageNew` event. Before v2.82.0 a report with another action could also produce a `messageBounce`.

EmailEngine does not rewrite the sender address of your messages ([VERP](https://en.wikipedia.org/wiki/Variable_envelope_return_path)). If you set an [envelope sender](/docs/sending/basic-sending#smtp-envelope) that leads to another mailbox, the bounces arrive there.

## The Bounce Webhook

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "john@example.com",
  "date": "2024-10-13T12:10:40.980Z",
  "event": "messageBounce",
  "data": {
    "bounceMessage": "AAAADAAAByc",
    "recipient": "unknown@ethereal.email",
    "action": "failed",
    "response": {
      "source": "smtp",
      "message": "550 No such user here",
      "status": "5.0.0"
    },
    "mta": "mx.ethereal.email",
    "queueId": "B7D3F8220C",
    "messageId": "<3e013ba5-3bd2-a5f6-b102-5997c7d4d843@example.com>",
    "messageHeaders": {
      "return-path": ["<john@example.com>"],
      "content-type": ["text/plain; charset=utf-8"],
      "from": ["John Doe <john@example.com>"],
      "to": ["unknown@ethereal.email"],
      "subject": ["Test message"],
      "message-id": ["<3e013ba5-3bd2-a5f6-b102-5997c7d4d843@example.com>"],
      "date": ["Sun, 13 Oct 2024 12:10:34 +0000"]
    }
  }
}
```

### Webhook Payload Fields

| Field | Description |
|-------|-------------|
| `bounceMessage` | EmailEngine ID of the bounce notification message |
| `recipient` | Email address that bounced |
| `action` | Always `failed`. A report with another action does not produce this webhook |
| `response.message` | Error message from receiving server |
| `response.status` | Enhanced status code (e.g., `5.1.1`) |
| `response.source` | The diagnostic type from the report's `Diagnostic-Code:` field, usually `smtp`. Absent when the bounce was parsed from message text |
| `response.category` | The kind of failure, see [Classification](#classification) |
| `response.recommendedAction` | Suggested action to take |
| `response.blocklist` | Blocklist details if applicable |
| `response.retryAfter` | Suggested retry delay in seconds |
| `mta` | Hostname of the server that reported the failure, lowercased: `Remote-MTA`, or `Reporting-MTA` when the report carries no remote one |
| `queueId` | Queue ID of the mail server that sent the bounce (`X-Postfix-Queue-Id`), not the `queueId` of EmailEngine |
| `messageId` | Message-ID of the original sent email |
| `messageHeaders` | Headers of the original message when the report quoted them back, otherwise `null` |

The classification fields `category`, `recommendedAction`, `blocklist` and `retryAfter` are described [below](#classification). They are left out when classification fails. The [webhook reference](/docs/webhooks/messagebounce) has the complete payload.

## The Bounce Message Itself

The bounce itself is an ordinary message in the mailbox. When EmailEngine processes it, the `messageNew` event for it carries `isBounce: true` and `relatedMessageId`, the Message-ID of the message that bounced. Since EmailEngine v2.81.2 the message details endpoint reports the same two fields:

```bash
curl "https://emailengine.example.com/v1/account/john@example.com/message/AAAADAAAByc" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "id": "AAAADAAAByc",
  "uid": 1831,
  "date": "2024-10-13T12:10:40.000Z",
  "subject": "Undelivered Mail Returned to Sender",
  "from": {
    "name": "Mail Delivery System",
    "address": "MAILER-DAEMON@mx.example.com"
  },
  "to": [
    {
      "address": "john@example.com"
    }
  ],
  "messageId": "<20241013121040.B7D3F8220C@mx.example.com>",
  "isBounce": true,
  "relatedMessageId": "<3e013ba5-3bd2-a5f6-b102-5997c7d4d843@example.com>"
}
```

The fields are decided when the message is fetched, from its content, with the same parser the webhook uses. Nothing is stored for them, so they apply to any bounce in the mailbox, including ones that arrived before the account was added. They are set only for a message in the Inbox that has the shape of a bounce and whose report says the delivery failed; a delivery or delay report is not a bounce. Message listings do not carry them, and the classifier fields are only in the webhook.

:::note[The `bounces` array was removed in v2.81.2]
Up to EmailEngine v2.81.1, a sent message on an IMAP account carried a `bounces` array in listings, in message details and in its `messageNew` payload, listing the bounces recorded against its Message-ID. The store behind it was never trimmed, so v2.81.2 removed the field and sweeps the stored records on first start. The `messageBounce` webhook is the record of a bounce; keep it in your own storage keyed by `messageId`.
:::

## Classification

Since v2.60.0 EmailEngine classifies the server's error text with a machine learning model that is part of EmailEngine ([`@postalsys/bounce-classifier`](https://github.com/postalsys/bounce-classifier)). Nothing is sent to an outside service. If the classification fails, the bounce is reported without it.

### Categories

| `response.category` | Meaning | `response.recommendedAction` |
|----------|-------------|-------------------|
| `user_unknown` | Recipient email address does not exist | `remove` |
| `invalid_address` | Bad email syntax or domain not found | `remove` |
| `mailbox_disabled` | Account suspended or disabled | `remove` |
| `mailbox_full` | Over quota, storage exceeded | `retry` |
| `greylisting` | Temporary rejection, retry later | `retry` |
| `rate_limited` | Too many connections or messages | `retry` |
| `server_error` | Timeout or connection failed | `retry` |
| `ip_blacklisted` | Sender IP on a blocklist (RBL) | `retry_different_ip` |
| `domain_blacklisted` | Sender domain on a blocklist | `fix_configuration` |
| `auth_failure` | DMARC, SPF, or DKIM failure | `fix_configuration` |
| `relay_denied` | Relaying not permitted | `fix_configuration` |
| `spam_blocked` | Message detected as spam | `review` |
| `policy_blocked` | Local policy rejection | `review` |
| `virus_detected` | Infected content detected | `remove_content` |
| `geo_blocked` | Geographic/country-based rejection | `retry_different_ip` |
| `unknown` | Unclassified bounce type | `review` |

### Recommended Actions

| `response.recommendedAction` | What to do |
|--------|-------------|
| `remove` | Stop sending to the address, for example by adding it to a [suppression list](/docs/sending/deliverability/suppression-lists#feed-bounces-into-a-list) |
| `retry` | Submit the message again later. EmailEngine does not do that for a bounced message |
| `retry_different_ip` | Send from another IP address, for example through a [gateway](/docs/sending/smtp-gateways) |
| `fix_configuration` | Correct the sender's setup, such as SPF, DKIM or DMARC. A [delivery test](/docs/sending/deliverability/email-authentication-testing) shows what fails |
| `remove_content` | Remove the content that was detected as harmful |
| `review` | Look at the error text yourself |

### Blocklist Detection

When a bounce indicates a blocklist issue, the `response.blocklist` object provides details:

```json
{
  "response": {
    "message": "550 Service unavailable; Client host [1.2.3.4] blocked using zen.spamhaus.org",
    "category": "ip_blacklisted",
    "recommendedAction": "retry_different_ip",
    "blocklist": {
      "name": "Spamhaus ZEN",
      "type": "ip"
    }
  }
}
```

The `blocklist.type` indicates whether the issue is with your IP address (`ip`), your domain (`domain`), or a URI mentioned in the message content (`uri`), and `blocklist.host` is `true` when the blocklist's own lookup hostname appeared in the error text rather than only its name. If the bounce message references multiple blocklists, the response contains a `lists` array instead, where each entry has `name` and `type` fields: `{"lists": [{"name": "...", "type": "..."}, ...], "host": true}`.

### Retry Timing

When bounce messages contain timing hints (e.g., "try again in 5 minutes"), the `response.retryAfter` field provides the suggested delay in seconds:

```json
{
  "response": {
    "message": "450 4.7.1 Greylisted, please try again in 300 seconds",
    "category": "greylisting",
    "recommendedAction": "retry",
    "retryAfter": 300
  }
}
```

## Handling Bounces in Your Application

The `Message-ID` ties a bounce to the message you sent:

1. When you submit a message, store the `messageId` of the response together with the recipient.
2. When `messageSent` arrives with another `messageId`, store that one. Some servers [replace the Message-ID](/docs/sending/threading/sending-threaded#message-id-rewriting-by-mail-servers).
3. When `messageBounce` arrives, look up its `messageId`, and act on its `recommendedAction`.

```javascript
// 1. On send: remember which recipient this Message-ID belongs to
const res = await fetch(`${EE_URL}/v1/account/${account}/submit`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ to: { address: recipient }, subject, text })
});
const { messageId, queueId } = await res.json();
await db.sentMessages.insert({ messageId, queueId, recipient });

app.post('/webhooks', async (req, res) => {
  const { event, data } = req.body;

  try {
    if (event === 'messageSent') {
      // 2. The server may have replaced the Message-ID
      await db.sentMessages.update({ queueId: data.queueId }, { messageId: data.messageId });
    } else if (event === 'messageBounce') {
      // 3. Resolve the bounce back to the message
      const sent = await db.sentMessages.findOne({ messageId: data.messageId });
      await recordBounce(sent?.recipient || data.recipient, data.response);
    }
    res.sendStatus(200);
  } catch (err) {
    // Not handled, so let EmailEngine deliver the event again
    res.sendStatus(500);
  }
});
```

`db` and the functions called in `recordBounce()` below stand for your own code. A webhook that is not answered with a `2xx` status in time is [delivered again](/docs/webhooks/overview#delivery-and-retries), so `recordBounce()` has to give the same result when it runs twice.

### Acting on a Bounce

Decide by `recommendedAction` rather than by `category`: there are fewer actions, and a new category does not need a change in your code.

<Tabs>
<TabItem value="nodejs" label="Node.js" default>

```javascript
async function recordBounce(recipient, response = {}) {
  const category = response.category || 'unknown';

  switch (response.recommendedAction || 'review') {
    case 'remove':
      // Permanent: the address will never accept mail
      await db.contacts.update({ email: recipient }, { status: 'bounced', category });
      break;

    case 'retry':
      // Temporary: greylisting, rate limits, a full mailbox
      await scheduleRetry(recipient, response.retryAfter || 3600);
      break;

    case 'retry_different_ip':
      // The sending IP is blocklisted, the address is fine
      await queueForAlternateIP(recipient, response.blocklist);
      break;

    case 'fix_configuration':
      // SPF/DKIM/DMARC or relay problem, no per-recipient action helps
      await alertAdmin(category, response.message);
      break;

    case 'remove_content':
      await quarantineCampaign(recipient, response.message);
      break;

    default:
      await flagForReview(recipient, category, response.message);
  }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
def record_bounce(recipient, response=None):
    response = response or {}
    category = response.get('category', 'unknown')
    action = response.get('recommendedAction', 'review')

    if action == 'remove':
        # Permanent: the address will never accept mail
        contacts.update(recipient, status='bounced', category=category)
    elif action == 'retry':
        # Temporary: greylisting, rate limits, a full mailbox
        schedule_retry(recipient, response.get('retryAfter', 3600))
    elif action == 'retry_different_ip':
        # The sending IP is blocklisted, the address is fine
        queue_for_alternate_ip(recipient, response.get('blocklist'))
    elif action == 'fix_configuration':
        # SPF/DKIM/DMARC or relay problem, no per-recipient action helps
        alert_admin(category, response.get('message'))
    elif action == 'remove_content':
        quarantine_campaign(recipient, response.get('message'))
    else:
        flag_for_review(recipient, category, response.get('message'))
```

</TabItem>
</Tabs>

:::caution[Classification is advisory]
The classification is a judgement made from the server's error text, and it can be missing. Fall back to a manual review, and look at `response.status` as well before you delete a contact.
:::

## Status Codes

`response.status` holds the enhanced status code of the server, when it gave one. Codes that start with `5` stand for permanent failures and codes that start with `4` for temporary ones. A bounce can carry a `4` code as well: the mail server retried the delivery until it gave up.

| Code | Meaning |
|------|---------|
| `5.1.1` | The mailbox does not exist |
| `5.1.2` | The domain does not exist |
| `5.2.1` | The mailbox is disabled |
| `5.2.2`, `4.2.2` | The mailbox is full |
| `5.4.4` | The domain has no route for mail |
| `5.7.1` | The message was refused by a policy, for example as spam |
| `4.2.1` | The mailbox is temporarily unavailable, or receives mail too fast |
| `4.4.1` | The connection timed out |
| `4.7.1` | The message was put off for now, for example by greylisting |

## See Also

- [messageBounce webhook](/docs/webhooks/messagebounce) - Full payload reference for the bounce event
- [messageDeliveryError](/docs/webhooks/messagedeliveryerror) and [messageFailed](/docs/webhooks/messagefailed) - Failures EmailEngine sees while submitting, before a message ever reaches the recipient's server
- [Suppression Lists](/docs/sending/deliverability/suppression-lists) - Stop sending to addresses that have already bounced
- [Email Authentication Testing](/docs/sending/deliverability/email-authentication-testing) - Diagnose the SPF, DKIM, and DMARC problems behind `fix_configuration` bounces
- [Webhook Overview](/docs/webhooks/overview) - Delivery, retries, and routing
