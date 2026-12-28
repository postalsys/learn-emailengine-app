---
title: Continuous Email Processing
sidebar_position: 10
description: "Build a pipeline that analyzes, archives or acts on every message as it arrives: the settings that shape the messageNew feed, a consumer that loses nothing, history, and duplicates"
keywords:
  - continuous processing
  - email pipeline
  - real-time processing
  - email analysis
  - vector database
  - email automation
---

# Continuous Email Processing

Continuous email processing means a pipeline that analyzes, archives or acts on messages as they arrive, rather than a one-time [export](/docs/receiving/exporting). EmailEngine's part of it is the [`messageNew`](/docs/webhooks/messagenew) webhook: every message it sees for the first time is delivered to your endpoint as a JSON document, and the rest of the pipeline is yours.

```mermaid
graph LR
    Email[IMAP<br/>Gmail API<br/>MS Graph API]
    EmailEngine[EmailEngine<br/>detect, fetch, parse]
    Endpoint[Your endpoint<br/>store in a queue]
    Processing[Your worker<br/>analyze, index, archive]

    Email --> EmailEngine
    EmailEngine -- messageNew webhook --> Endpoint
    Endpoint --> Processing

    style Email fill:#e1f5ff,color:#1c1e21
    style EmailEngine fill:#e8f5e9,color:#1c1e21
    style Endpoint fill:#f3e5f5,color:#1c1e21
    style Processing fill:#f3e5f5,color:#1c1e21
```

If summaries, sentiment, events and a risk score of each new Inbox message are all you need, you do not have to build a pipeline for them: [AI Processing](/docs/receiving/ai-processing) adds them to the webhook.

## Setting Up the Feed

### Step 1: Configure Webhooks

Enable webhooks and choose what each `messageNew` payload carries, using the [Update Settings API endpoint](/docs/api/post-v-1-settings). `webhookEvents` is an allowlist with no default, so it has to name `messageNew` (or `*`) or nothing is delivered:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks/emailengine",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew"],
    "notifyText": true,
    "notifyTextSize": 2097152,
    "notifyMarkdown": true,
    "notifyNewContentOnly": true
  }'
```

These settings decide what the payload carries:

| Setting | Effect on the payload |
|---------|-----------------------|
| `notifyText` | Include `text.plain` and `text.html`. Without it a pipeline has to fetch every body separately |
| `notifyTextSize` | Cap each text part at this many bytes |
| `notifyMarkdown` | Add `text.markdown`, a [Markdown rendering](/docs/receiving/web-safe-html#requesting-markdown) of the body, which suits an index or a language model better than HTML does (since v2.97.0) |
| `notifyWebSafeHtml` | Replace `text.html` with the sanitized [web-safe rendering](/docs/receiving/web-safe-html), for showing the message in a web page |
| `notifyNewContentOnly` | Remove quoted history, signatures and disclaimers from the Markdown and the web-safe HTML, so a thread is not processed again with every reply (since v2.97.0) |
| `notifyHeaders` | Header names to include under `headers`; `["*"]` includes all of them. `["*"]`, or a list naming `otp-token`, also adds the parsed one-time passcode as `otp` (since v2.87.0), which every receiver of the webhook then sees |
| `notifyCalendarEvents` | Parse iCalendar attachments into `calendarEvents` |
| `notifyAttachments`, `notifyAttachmentSize` | Include attachment content as base64, see [Working with Attachments](/docs/receiving/attachments#attachments-in-webhook-payloads) |

### Step 2: Include Mail That Is Already There

By default only mail that arrives after the account was added is reported. For an IMAP account, set `notifyFrom` to a date in the past when you [register it](/docs/api/post-v-1-account), and the existing messages since that date are reported with `messageNew` as well:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "example",
    "name": "John Doe",
    "email": "john@example.com",
    "notifyFrom": "2020-01-01T00:00:00.000Z",
    "imap": {
      "auth": { "user": "john@example.com", "pass": "secret-password" },
      "host": "imap.example.com",
      "port": 993,
      "secure": true
    }
  }'
```

The [hosted authentication form](/docs/accounts/hosted-authentication) takes the same `notifyFrom` value, for an account the user connects themselves.

How far back an account can go depends on the backend.

**IMAP accounts:**

- `notifyFrom` is the date from which existing messages count as new. It defaults to the time the account was added, so by default only mail that arrives afterwards is reported
- On the first sync of each folder EmailEngine starts from the first message received on or after that date and reports each one with `messageNew`. Earlier messages are not indexed and never reported
- A message that turns up later with a date before `notifyFrom`, for example an old message moved into the folder, is indexed but produces no webhook
- To run history through an account that already exists, [flush it](/docs/api/put-v-1-account-account-flush): `PUT /v1/account/{account}/flush` clears the cached index and re-syncs from scratch, and takes its own `notifyFrom` for that re-sync (default `now`, meaning nothing already in the mailbox is reported)

**Gmail API accounts:**

- `notifyFrom` is ignored. The account follows Gmail's own change history from the moment it first connects, so only messages that arrive after that produce `messageNew`
- To process history, run an [export](/docs/receiving/exporting) for the date range and feed its file through the same processing function

**Microsoft Graph accounts:**

- `notifyFrom` is ignored when the account is added. The account follows Graph change notifications from the moment it first connects
- A [flush](/docs/api/put-v-1-account-account-flush) with a `notifyFrom` in the past announces the messages received since then again, at most 30 days back (since v2.86.0)
- [`PUT /v1/account/{account}/sync`](/docs/api/put-v-1-account-account-sync) with `since` (at most 30 days back, since v2.82.1) announces messages received since that time that were never announced. Messages announced more than about six hours earlier are no longer remembered and are announced again
- For anything older, run an [export](/docs/receiving/exporting)

### Step 3: Choose the IMAP Indexer

A pipeline that only consumes new messages does not need EmailEngine to track flag changes and deletions. The `fast` IMAP indexer keeps one UID per folder instead of a record per message, still delivers `messageNew`, and skips `messageUpdated` and `messageDeleted`:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imapIndexer": "fast"
  }'
```

The setting (**Configuration** > **Email processing** in the admin interface) is copied onto each IMAP account when the account is added, so it applies to accounts added after the change. An account can name its own `imapIndexer` when it is [registered](/docs/api/post-v-1-account), and an existing account switches indexer through a [flush](/docs/api/put-v-1-account-account-flush) that carries `imapIndexer`. [IMAP indexers](/docs/accounts/imap-indexers) compares the two indexers in detail.

## Consuming the Feed

EmailEngine retries a delivery your endpoint did not answer with a 2xx status, see [Webhook delivery](/docs/webhooks/overview#delivery-and-retries). So store the event first, answer after that, and do the work outside the request. An endpoint that answers first and works later loses the message when the work fails; one that works first keeps the delivery waiting, and runs into the timeout.

This example stores the events in a [BullMQ](https://docs.bullmq.io/) queue:

```javascript
const express = require('express');
const { Queue, Worker } = require('bullmq');

const connection = { host: 'localhost', port: 6379 };
const queue = new Queue('email-processing', { connection });

const app = express();
app.use(express.json({ limit: '50mb' }));

app.post('/webhooks/emailengine', async (req, res) => {
  const { event, account, data } = req.body;

  if (event === 'messageNew') {
    try {
      await queue.add('message', { account, data }, {
        // The same event keeps its ID when a delivery is retried, so it is queued once
        jobId: req.get('X-EE-Wh-Event-Id'),
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { age: 24 * 3600 }
      });
    } catch (err) {
      // Not stored, so let EmailEngine deliver it again
      return res.status(500).json({ success: false });
    }
  }

  res.json({ success: true });
});

app.listen(3000);

const worker = new Worker(
  'email-processing',
  async job => {
    const { account, data } = job.data;

    await processMessage({
      account,
      id: data.id,
      messageKey: data.emailId || data.messageId || data.id,
      subject: data.subject || '',
      from: data.from?.address,
      date: data.date,
      content: data.text?.markdown || data.text?.plain || ''
    });
  },
  {
    connection,
    concurrency: 5,
    // At most 10 messages a second, for a downstream service with a rate limit
    limiter: { max: 10, duration: 1000 }
  }
);

worker.on('failed', (job, err) => {
  console.error(`Job ${job?.id} failed:`, err.message);
});
```

The body limit has to fit your payloads: Express accepts 100 KB by default, and answers a larger webhook with an error.

### Example: Semantic Search

`processMessage` is where your own work goes. This version creates an embedding of each message and stores it in a vector database:

```javascript
const { OpenAI } = require('openai');
const { Pinecone } = require('@pinecone-database/pinecone');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pinecone.index('emails');

async function processMessage(message) {
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    // The model has an input limit, so cut long messages
    input: `${message.subject}\n\n${message.content}`.slice(0, 8000)
  });

  await index.upsert([
    {
      id: `${message.account}:${message.messageKey}`,
      values: response.data[0].embedding,
      metadata: {
        account: message.account,
        messageId: message.id,
        subject: message.subject,
        from: message.from || '',
        date: message.date || ''
      }
    }
  ]);
}
```

The record is keyed on the message rather than on `id`, because the `id` of an IMAP message changes when the message moves, see [Handling Duplicates](#handling-duplicates).

### Selecting Messages

Events that a pipeline never wants do not have to leave EmailEngine:

- The `inboxNewOnly` setting limits `messageNew` on the main webhook to messages arriving in the Inbox
- A [webhook route](/docs/webhooks/webhook-routing) selects events by type, account, folder and conditions on the payload, without any code (since v2.92.0)

What these cannot express, such as a size or an age limit, is left to a check at the start of your worker.

## Handling Duplicates {#handling-duplicates}

The same message can be reported more than once:

- **Retries.** A delivery that your endpoint did not acknowledge is retried with the same body. The `X-EE-Wh-Event-Id` request header is stable across retries of one event, so use it to recognize a retry, as the queue example above does.
- **Moves.** Moving a message into a monitored folder makes it a new message there, with a new `id`, and it is reported again. The payload's `seemsLikeNew` is `false` when the message is in the Sent folder (or carries the Sent label), and on IMAP and Microsoft Graph accounts also when EmailEngine has already seen the message's `emailId` or Message-ID in this account; it is `true` otherwise. Gmail API accounts do not check for earlier sightings, so they report `true` for every message that is not in Sent.
- **Gmail over IMAP.** Gmail exposes every label as an IMAP folder, but EmailEngine syncs only `[Gmail]/All Mail`, `[Gmail]/Spam` and `[Gmail]/Trash` on such an account, so a message that carries several labels is reported once, from All Mail, with its labels in `labels`. Moving it to Spam or Trash removes it from All Mail and reports it again in the destination. Over the Gmail API the same message is one object and is reported once.

To collapse those into one record, key on the message rather than on its location: `emailId` where the server provides one (Gmail, and IMAP servers with the `OBJECTID` extension), and the `Message-ID` header in `messageId` otherwise.

## Missed Changes

Each backend has a safety net for a change the server never reported:

- **IMAP.** Every folder is compared with the server on the resync cycle (`imap.resyncDelay` on the account, default 900 seconds). Some servers keep a session alive while its view of the selected folder stops moving. For these, EmailEngine checks the main folder over a second connection after a period without new mail, and reconnects when the server holds messages the primary connection has not seen. The check runs by default, after 5 minutes, for Feishu Mail and Lark Mail (since v2.96.0) and for Coremail servers without IDLE, such as 126.com and 163.com (since v2.99.0). `EENGINE_IMAP_STALE_CHECK_INTERVAL` (a duration such as `1h`) sets the period for every server, and `0` turns the check off everywhere
- **Gmail API.** When no Pub/Sub notification arrives, the account polls Gmail for changes every `EENGINE_GMAIL_FALLBACK_POLL_INTERVAL` (default `10m`)
- **Microsoft Graph.** Every `EENGINE_OUTLOOK_FALLBACK_POLL_INTERVAL` (default `10m`, `0` disables, never below 10 seconds) each account runs a recovery pass that announces new messages whose change notification Graph dropped. It recovers new messages only, not updates or deletions

See [Environment variables](/docs/configuration/environment-variables) for the format of these values.

### Account State

Webhooks report messages. Whether an account is still connected and able to produce them is a separate feed: `GET /v1/changes` streams every account state transition, and the sync warnings an API account raises when it had to skip messages, as Server-Sent Events. The event types, the message format and the polling fallback for an application that cannot receive either are documented under [Streaming Account State Changes](/docs/api-reference/accounts-api#streaming-account-state-changes).

### Following a Backlog

When messages reach your pipeline late, look at both queues. On EmailEngine's side, [`GET /v1/webhooks/queued`](/docs/api/get-v-1-webhooks-queued) (since v2.99.0) lists the deliveries that have not been made yet, with the reason a retried one failed the last time, and [`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed) lists the ones that were given up on. A receiver that needs a pause can answer `429` or `503` with a `Retry-After` header (since v2.97.0). See [Webhooks overview](/docs/webhooks/overview) for both.

## See Also

- [messageNew webhook](/docs/webhooks/messagenew) - The payload every example on this page consumes
- [Webhooks overview](/docs/webhooks/overview) - Delivery guarantees and retries for the events driving a pipeline
- [IMAP indexers](/docs/accounts/imap-indexers) - Choosing how much change detection a pipeline needs
- [Webhook routes](/docs/webhooks/webhook-routing) - Selecting events by account, folder and content before they reach your endpoint
- [Exporting messages](/docs/receiving/exporting) - Backfilling history the pipeline did not see
