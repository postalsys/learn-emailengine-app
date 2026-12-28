---
title: Receiving Emails
sidebar_position: 1
description: "Receive and process email with EmailEngine: how new mail is detected on each backend, a webhook quick start, and where each receiving feature is documented"
keywords:
  - receiving emails
  - email webhooks
  - real-time processing
  - IMAP monitoring
  - mailbox operations
---

# Receiving Emails with EmailEngine

EmailEngine watches the connected mailboxes and posts a webhook to your application when a message arrives, changes or disappears. The API then reads, searches and changes the messages. Both work the same way for IMAP, Gmail API and Microsoft Graph accounts.

## What Do You Need?

| Task | Page |
| --- | --- |
| Get notified about new mail | [Webhooks](/docs/webhooks/overview) |
| Analyze, index or archive every message as it arrives | [Continuous processing](/docs/receiving/continuous-processing) |
| Get a summary, the sentiment and a risk score with each new message | [AI processing](/docs/receiving/ai-processing) |
| List, read, move, delete and flag messages | [Message operations](/docs/receiving/message-operations) |
| Find messages | [Searching](/docs/receiving/searching) |
| Show a message in a web page, or hand its text to a program | [Web-safe HTML and Markdown](/docs/receiving/web-safe-html) |
| Download files and inline images | [Attachments](/docs/receiving/attachments) |
| List and manage folders, find the Sent or Trash folder | [Mailbox operations](/docs/receiving/mailbox-operations) |
| Know when a recipient answered | [Tracking replies](/docs/receiving/tracking-replies) |
| Know when a message was deleted or moved | [Tracking deleted messages](/docs/receiving/tracking-deleted) |
| Get the mail that is already in the mailbox, in bulk | [Exporting messages](/docs/receiving/exporting) |
| Choose between `id`, `emailId`, `threadId` and `messageId` | [Message IDs](/docs/receiving/ids-explained) |
| Read an account with a standard IMAP client | [IMAP proxy server](/docs/receiving/imap-proxy-server) |

## Quick Start

### 1. Enable Webhooks

Tell EmailEngine where to send webhooks, which events to send, and what a new message carries. `webhookEvents` has no default, so nothing is delivered until it is set:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks",
    "webhooksEnabled": true,
    "webhookEvents": ["*"],
    "notifyText": true,
    "notifyWebSafeHtml": true
  }'
```

### 2. Listen for New Message Events

Set up an endpoint to receive webhooks:

```javascript
// Node.js with Express
const express = require('express');
const app = express();

app.use(express.json({ limit: '50mb' }));

app.post('/webhooks', async (req, res) => {
  const event = req.body;

  if (event.event === 'messageNew') {
    await processNewMessage(event);
  }

  // Answer once the event is handled
  res.json({ success: true });
});

async function processNewMessage(event) {
  const { account, data } = event;
  const { id, subject, from, text } = data;

  console.log(`New message in ${account}:`);
  console.log(`From: ${from?.address}`);
  console.log(`Subject: ${subject}`);
  console.log(`Message ID: ${id}`);

  // text is included because notifyText is on, and
  // text.html is the sanitized version because notifyWebSafeHtml is on
  if (text && text.html) {
    console.log(`HTML content: ${text.html.length} characters`);
  }

  // Your processing logic here
}

app.listen(3000);
```

EmailEngine delivers an event again when it gets no `2xx` answer within 30 seconds, so this handler suits quick work only. [Continuous processing](/docs/receiving/continuous-processing#consuming-the-feed) shows one that stores the event first and does the work outside the request.

### 3. Fetch Full Message Details

If you need more than the webhook carries, fetch the message with the [Get Message API endpoint](/docs/api/get-v-1-account-account-message-message). Add `textType` to include the body, which is not returned by default: `*` for the original text and HTML, or `markdown` for a [Markdown rendering](/docs/receiving/web-safe-html#requesting-markdown):

```javascript
async function fetchFullMessage(accountId, messageId) {
  const response = await fetch(
    `https://emailengine.example.com/v1/account/${accountId}/message/${messageId}?textType=*`,
    {
      headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN'
      }
    }
  );

  const message = await response.json();
  return message;
}
```

### 4. Download Attachments

The message lists its attachments with an `id` each. Fetch one with the [Get Attachment API endpoint](/docs/api/get-v-1-account-account-attachment-attachment):

```javascript
async function downloadAttachment(accountId, attachmentId) {
  const response = await fetch(
    `https://emailengine.example.com/v1/account/${accountId}/attachment/${attachmentId}`,
    {
      headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN'
      }
    }
  );

  return Buffer.from(await response.arrayBuffer());
}
```

## How New Messages Are Detected

EmailEngine keeps watching every connected account and picks up where it left off after a restart or a lost connection. How it learns about a change depends on the backend:

| Backend | Main channel | Safety net |
| --- | --- | --- |
| IMAP | A connection that stays open. The server announces changes in the main folder with IDLE, or EmailEngine polls with NOOP when the server has no IDLE | Every folder is compared with the server on a resync cycle, 15 minutes by default. This is also how changes in the other folders are found, unless a folder has a [sub-connection](/docs/accounts/managing-accounts#enable-sub-connections) of its own |
| Gmail API | Push notifications through Google Cloud Pub/Sub, when they are set up | Polling every 10 minutes by default when no notification arrives |
| Microsoft Graph | Change notifications from a Graph subscription | A pass every 10 minutes by default, which finds new messages whose notification was dropped |

What is reported also depends on the [IMAP indexer](/docs/accounts/imap-indexers): the fast one reports new messages only. [Missed changes](/docs/receiving/continuous-processing#missed-changes) lists the settings behind the intervals.

An application that cannot receive webhooks can poll the [message listing](/docs/receiving/message-operations#listing-messages) or [search](/docs/receiving/searching) instead. Messages are then seen later, and every poll costs a request against the mail server.

## See Also

- [Webhooks overview](/docs/webhooks/overview) - Delivery, retries, and the full event list
- [messageNew](/docs/webhooks/messagenew) - The event most receiving pipelines are built on
- [IMAP indexers](/docs/accounts/imap-indexers) - Which changes get detected at all
- [Messages API](/docs/api-reference/messages-api) - Reading and modifying what arrives
- [Calendars, contacts and tasks](/docs/calendars-contacts) - The other data of an account, read from the provider
