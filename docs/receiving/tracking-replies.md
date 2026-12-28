---
title: Tracking Email Replies
sidebar_position: 8
description: "Detect when a recipient answers a message you sent: store the Message-ID, match it in the messageNew webhook, and leave out automatic replies"
keywords:
  - email replies
  - tracking replies
  - message threading
  - in-reply-to
  - email tracking
---

# Tracking Email Replies

Reply tracking is how an integration learns that a recipient answered a message it sent: to update a lead, route an answer to its ticket, or stop a follow-up sequence. It takes three steps:

1. Send the message and store its Message-ID
2. Receive a `messageNew` webhook for every incoming message
3. Look up the Message-IDs the incoming message refers to among the stored ones

## How Replies Refer to a Message

| Header | Meaning | In EmailEngine |
| --- | --- | --- |
| `Message-ID` | Unique identifier of a message | `messageId` |
| `In-Reply-To` | The Message-ID of the message being answered | `inReplyTo` |
| `References` | The Message-IDs of the whole thread so far | `headers.references` |

When someone replies, their mail client sets `In-Reply-To` to your Message-ID and appends it to `References`. A reply to a reply, or a reply from a client that threads loosely, may carry your Message-ID only in `References`, so check both.

## Step 1: Send and Store the Message-ID

The [submit endpoint](/docs/api/post-v-1-account-account-submit) returns the Message-ID of the queued message as `messageId`. Store it with whatever you need to know when the reply arrives:

```javascript
// In-memory stand-in for a database table with an index on messageId
const trackedEmails = new Map();

async function sendTrackedEmail(accountId, recipient, subject, html, context) {
  const response = await fetch(
    `https://emailengine.example.com/v1/account/${accountId}/submit`,
    {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        to: [{ address: recipient }],
        subject,
        html
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Submission failed: ${response.status}`);
  }

  const { messageId } = await response.json();

  trackedEmails.set(messageId, {
    messageId,
    accountId,
    recipient,
    context,
    sentAt: new Date(),
    repliedAt: null
  });

  return messageId;
}

await sendTrackedEmail(
  'example',
  'customer@example.com',
  'Your quote',
  '<p>Hi, here is the quote you asked for.</p>',
  { leadId: 'lead-456' }
);
```

Send one message per recipient when you need to know who answered. To choose the Message-ID yourself, set `messageId` in the request, with a domain you control after the `@`.

Some mail servers replace the Message-ID when they accept a message, and the reply then refers to the new one. The [`messageSent`](/docs/webhooks/messagesent#messageid-vs-originalmessageid) webhook reports it: `messageId` is the value in use, and `originalMessageId` the one you stored. The handler in the next step takes care of it.

## Step 2: Receive Incoming Messages

Subscribe to `messageNew` and `messageSent`, and add the `References` header to the payload:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks/emailengine",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageSent"],
    "notifyHeaders": ["references", "list-id", "precedence"]
  }'
```

`data.inReplyTo` is in the payload regardless of `notifyHeaders`. The header names in the payload are in lower case, and each value is an array.

```javascript
const express = require('express');
const app = express();

app.use(express.json({ limit: '50mb' }));

app.post('/webhooks/emailengine', async (req, res) => {
  const { event, account, data } = req.body;

  if (event === 'messageSent' && data.originalMessageId && data.originalMessageId !== data.messageId) {
    // The mail server replaced the Message-ID, so replies will refer to the new one
    const original = trackedEmails.get(data.originalMessageId);
    if (original) {
      trackedEmails.set(data.messageId, original);
    }
  }

  if (event === 'messageNew') {
    const original = findOriginal(data);
    if (original && isGenuineReply(data)) {
      await handleReply(account, original, data);
    }
  }

  res.json({ success: true });
});

app.listen(3000);
```

## Step 3: Match the Reply

```javascript
function findOriginal(message) {
  const references = (message.headers?.references || []).flatMap(value => value.split(/\s+/));

  // In-Reply-To first, then the thread from its newest message to its oldest
  for (const messageId of [message.inReplyTo, ...references.reverse()]) {
    if (messageId && trackedEmails.has(messageId)) {
      return trackedEmails.get(messageId);
    }
  }

  return null;
}

function isGenuineReply(message) {
  // Your own later messages in the thread, and replies that landed in Junk or Trash
  if (message.messageSpecialUse !== '\\Inbox') {
    return false;
  }

  // Out of office, vacation responder, and similar
  if (message.isAutoReply) {
    return false;
  }

  // A delivery failure report refers to your message too
  if (message.isBounce) {
    return false;
  }

  // Mailing list and bulk traffic
  const precedence = message.headers?.precedence?.[0] || '';
  return !message.headers?.['list-id'] && !/^(bulk|junk|list)$/i.test(precedence);
}

async function handleReply(accountId, original, message) {
  original.repliedAt = original.repliedAt || new Date();

  console.log(`${message.from.address} answered lead ${original.context.leadId}`);
  console.log(await getReplyText(accountId, message.id));
}
```

A reply can come from another address than the one you wrote to, for example from a colleague or a shared mailbox. Treat a mismatch as a signal to review rather than a reason to drop the reply.

`messageSpecialUse` names the role of the folder on every account type. On Gmail API accounts `path` is always `\All`, so it cannot be used for this.

### Read Only the New Text

Most replies quote the message they answer. `textType=markdown` with `newContentOnly=true` (since v2.97.0) returns the text the sender wrote this time, without the quoted history and recognized signatures:

```javascript
async function getReplyText(accountId, messageId) {
  const response = await fetch(
    `https://emailengine.example.com/v1/account/${accountId}/message/${messageId}?textType=markdown&newContentOnly=true`,
    { headers: { 'Authorization': 'Bearer YOUR_ACCESS_TOKEN' } }
  );

  if (!response.ok) {
    throw new Error(`Fetching the message failed: ${response.status}`);
  }

  const message = await response.json();
  return message.text?.markdown || '';
}
```

The [`notifyMarkdown` and `notifyNewContentOnly`](/docs/receiving/web-safe-html#in-webhooks) settings put the same text into the webhook, which saves the request.

## Filtering Auto-Responses

EmailEngine sets `isAutoReply: true` on a message that looks like an automatic reply. It decides from the subject and the headers:

| Source | Matches |
| --- | --- |
| Subject | Starts with `Auto` or `Automatic` followed by `reply` or `response`, with or without a space (`Automatic reply`, `Autoreply`), or with `Out of Office`, `Out of the Office`, `OOF:` or `OOO:` |
| Subject and `In-Reply-To` | Starts with `Auto:`, on a message that has an `In-Reply-To` header |
| `Precedence` | Contains `auto_reply`, `auto-reply` or `autoreply` |
| `Auto-Submitted` | Contains `auto-replied`, `auto_replied` or `autoreplied` |
| `X-Autoreply`, `X-Autorespond` | Any value |
| `X-Auto-Response-Suppress`, `X-Autoresponder` | Any value. In a `messageNew` payload these two count only when `notifyHeaders` includes them or is `["*"]` |

To reduce the number of automatic replies in the first place, send your message with an `X-Auto-Response-Suppress: OOF, AutoReply` header, which asks Exchange and Outlook not to answer it. Add it under `headers` in the submit request.

Bounces are not automatic replies in this sense. A delivery failure report in the Inbox carries `isBounce: true`, and EmailEngine also reports it as a [`messageBounce`](/docs/webhooks/messagebounce) event.

## Getting the Whole Conversation

Where the server assigns thread IDs (Gmail, Microsoft Graph, and IMAP servers with the OBJECTID extension), the `threadId` of the reply returns every message of the conversation in one request, see [Searching threads](/docs/sending/threading/searching-threads#get-a-whole-conversation).

## See Also

- [Threading](/docs/sending/threading) - The headers that make a reply a reply
- [messageNew](/docs/webhooks/messagenew) - The event a reply arrives on
- [Replies and forwards](/docs/sending/replies-forwards) - Answering from your own application
- [Continuous processing](/docs/receiving/continuous-processing) - Queueing the events so that no reply is lost
- [Searching messages](/docs/receiving/searching) - Finding the original a reply refers to
