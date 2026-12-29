---
title: Outbox Queue
sidebar_position: 7
description: What happens between "queued" and "sent" - the states of a queued message, which failures are retried and when, the outbox API, and the settings of the queue
---

# Outbox Queue

A submitted message is not sent inside the API call. EmailEngine stores it, answers with a queue ID, and a submit worker delivers it. The stored message is in Redis, so a scheduled or retrying message survives a restart of EmailEngine.

This page covers the queue of outgoing mail. [Queue Management](/docs/advanced/queue-management) covers all queues of an instance.

## Job Lifecycle

| State | The message | Moves on |
|-------|-------------|----------|
| `waiting` | Is ready to be sent | To `active`, when a submit worker picks it up |
| `delayed` | Waits for its `sendAt`, or for the next attempt after a failure | To `waiting`, when the time comes |
| `active` | Is being sent | To `completed`, `delayed` or `failed` |
| `completed` | Was accepted by the SMTP server or the provider API | Its content is deleted. The entry is removed at once, unless a [history](#keep-completed-and-failed-jobs) is kept |
| `failed` | Will not be tried again | Stays listed for a while, and can be [retried by hand](#retrying-failed-messages) while its content is kept |

A failed attempt moves the message to `delayed` when the failure is temporary and attempts remain, and to `failed` otherwise.

### Temporary and Permanent Failures

A permanent failure ends the message at once, on any attempt. What decides is the answer of the SMTP server:

| Failure | Result |
|---------|--------|
| The server answered with a `5xx` code, except `503` | Permanent |
| The server answered with a `4xx` code or `503` | Retried |
| No answer, with one of the error codes in the next table | Permanent |
| The delivery ran into the [total deadline](#smtp-timeout) (`ETIMEDOUT`) | Permanent, because the server may already have the whole message |
| Any other failure, such as a refused or dropped connection | Retried |

| Error code | Meaning |
|---|---|
| `EAUTH` | The login failed |
| `ENOAUTH` | There are no credentials |
| `EOAUTH2` | No OAuth2 access token could be obtained |
| `ETLS` | The TLS connection could not be set up |
| `EENVELOPE` | The sender or the recipients are missing or invalid |
| `EMESSAGE` | The message content is invalid |
| `EPROTOCOL` | The server sent an unexpected answer |
| `GatewayNotFound` | The [gateway](/docs/sending/smtp-gateways) was deleted after the message was queued |

When a server refuses every recipient, but some of them only for now, the message is retried.

### Retry Schedule

The delay doubles after every failed attempt, starting from 5 seconds. A random reduction of up to 20% keeps messages that failed together from being retried at the same moment.

| Attempt | Delay after the previous failure |
|---|---|
| 1 | None |
| 2 | 5 seconds |
| 3 | 10 seconds |
| 4 | 20 seconds |
| 5 | 40 seconds |
| 6 | 80 seconds |
| 10 | about 21 minutes |

With the default of 10 attempts, EmailEngine gives up about 43 minutes after the first one. The number is set by [Delivery Attempts](#delivery-attempts).

The `nextAttempt` time in the outbox API and in the `messageDeliveryError` webhook does not include the random reduction, so it is the latest time the retry can happen.

### Interrupted Deliveries

A message whose worker died during a delivery is found within a few minutes and run again. EmailEngine records that the server accepted a message, so a message that was already accepted is not sent a second time (since v2.79.8). What can be missing after such an interruption is the work that follows a delivery, such as the copy in the Sent Mail folder.

### Webhook Events

| Event | Sent |
|-------|------|
| [`messageSent`](/docs/webhooks/messagesent) | When the message was accepted |
| [`messageDeliveryError`](/docs/webhooks/messagedeliveryerror) | After every failed attempt, the last one included. `job.nextAttempt` is `false` when no retry follows |
| [`messageFailed`](/docs/webhooks/messagefailed) | When the message moves to `failed` |

## Queue Browser

**System > Queues** in the admin interface shows every queue. Select **Outgoing messages** to see the messages of one state at a time, with subject, recipients, account, time, attempts and outcome. The search box looks through the newest entries of that state by subject, address, message ID, queue ID or account.

A message's own page shows the envelope, the timing, the server's answer and the raw job record. From the list and from that page you can:

- **Send now** a message that waits for its time or for its next attempt
- **Retry** a failed message whose content is still kept
- **Remove** a message that is not being delivered at that moment

The actions menu of the queue pauses and resumes it, and removes all completed or failed entries. Releases before v2.84.0 had the Bull Board page at `/admin/bull-board` instead; that address now leads to the queue browser.

## Outbox API

| Operation | Endpoint |
|-----------|----------|
| [List messages](/docs/api/get-v-1-outbox) | `GET /v1/outbox` |
| [Get a message](/docs/api/get-v-1-outbox-queueid) | `GET /v1/outbox/{queueId}` |
| [Send a delayed message now](/docs/api/post-v-1-outbox-queueid-promote) | `POST /v1/outbox/{queueId}/promote` |
| [Retry a failed message](/docs/api/post-v-1-outbox-queueid-retry) | `POST /v1/outbox/{queueId}/retry` |
| [Remove a message](/docs/api/delete-v-1-outbox-queueid) | `DELETE /v1/outbox/{queueId}` |

Since v2.86.0 the same endpoints exist for one account under `/v1/account/{account}/outbox`, where an access token bound to that account can use them.

### List Messages

```bash
curl "https://emailengine.example.com/v1/outbox?state=delayed&pageSize=10" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

| Query parameter | Default | Description |
|-----------------|---------|-------------|
| `state` | all states | `delayed`, `waiting`, `active` or `failed`. Since v2.86.0 |
| `account` | all accounts | Only the messages of this account. Since v2.86.0 |
| `page` | `0` | Page number, starting from 0 |
| `pageSize` | `20` | Entries per page, up to 1000 |

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "messages": [
    {
      "queueId": "4646ac53857fd2b2",
      "account": "example",
      "source": "api",
      "messageId": "<test123@example.com>",
      "envelope": {
        "from": "sender@example.com",
        "to": ["recipient@example.com"]
      },
      "subject": "Test message",
      "gateway": null,
      "state": "delayed",
      "created": "2025-05-14T10:00:00.000Z",
      "scheduled": "2025-05-14T10:00:00.000Z",
      "nextAttempt": "2025-05-14T10:00:15.465Z",
      "attemptsMade": 2,
      "attempts": 10,
      "progress": {
        "status": "error",
        "error": {
          "message": "Connection timeout",
          "code": "ETIMEDOUT"
        }
      }
    }
  ]
}
```

| Field | Description |
|-------|-------------|
| `source` | How the message was submitted: `api`, `smtp` (the [SMTP server](/docs/sending/smtp-interface)), `ui` (a test message from the admin interface) or `test` (a [delivery test](/docs/sending/deliverability/email-authentication-testing)) |
| `scheduled` | The time the message was first due |
| `nextAttempt` | The time of the next attempt, or `false` when none follows |
| `attemptsMade`, `attempts` | Attempts used, and the most that are made |
| `gateway`, `proxy`, `localAddress`, `idempotencyKey` | The options of the submission, or `null` when it did not set them |
| `progress.status` | How far the current or last attempt got, see below |

| `progress.status` | Meaning |
|---|---|
| `queued` | No attempt has started |
| `processing` | A worker has picked the message up |
| `smtp-starting` | The SMTP delivery has started |
| `smtp-completed` | The SMTP server or the provider API accepted the message. After an SMTP delivery, `response` has the server's answer |
| `submitted` | The delivery is finished |
| `error` | The last attempt failed. `error` has the `message`, the `code` and, when the server answered, its reply in `responseCode` |

Completed messages are never listed, not even when a history of them is kept. A list for one account leaves out failed messages whose content is gone; the list of the instance includes them.

### Get a Message

```bash
curl "https://emailengine.example.com/v1/outbox/4646ac53857fd2b2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The response is one entry of the list. A message whose content is no longer stored, because it was sent or because a failed message's content was dropped, is answered with `404`.

### Send a Delayed Message Now

```bash
curl -XPOST "https://emailengine.example.com/v1/outbox/4646ac53857fd2b2/promote" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "promoted": true,
  "queueId": "4646ac53857fd2b2",
  "messageId": "<test123@example.com>"
}
```

This works for a message that waits for its `sendAt` and for one that waits for its next attempt. A message in any other state is answered with `409` and the code `NotDelayed`.

### Remove a Message

Removing a message deletes its content with it. This is how a scheduled message is cancelled:

```bash
curl -XDELETE "https://emailengine.example.com/v1/outbox/4646ac53857fd2b2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "deleted": true
}
```

A message that is being delivered at that moment is not removed. The response is then `{"deleted": false, "locked": true}` (since v2.79.8), and the request can be repeated once the attempt is over. An unknown queue ID is answered with `{"deleted": false}`.

### Retrying Failed Messages

Since v2.84.0 a failed message keeps its content for a while, so it can be sent again as it was:

```bash
curl -XPOST "https://emailengine.example.com/v1/outbox/4646ac53857fd2b2/retry" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "retried": true,
  "queueId": "4646ac53857fd2b2",
  "messageId": "<test123@example.com>"
}
```

The message goes back to `waiting` with a full set of attempts. A request that cannot be fulfilled is answered with `409`:

| Code | Meaning |
|------|---------|
| `NotFailed` | The message is not in the `failed` state |
| `ContentGone` | Its content is no longer stored. Submit the message again. The queue browser marks such a message as **Content discarded** |

The content of the 100 most recent failures is kept, up to 100 MB in total. The oldest content is dropped first. Both limits are [settings](#keep-completed-and-failed-jobs).

## Pausing the Queue

A paused queue accepts new messages but delivers none. Deliveries that are already running finish. Use it to hold outgoing mail during maintenance or an outage of a relay. Pause and resume it in the queue browser, or over the [API](/docs/api/put-v-1-settings-queue-queue):

```bash
curl -XPUT "https://emailengine.example.com/v1/settings/queue/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"paused": true}'
```

Send `{"paused": false}` to resume.

To hold the mail of one account only, [pause the account](/docs/accounts/managing-accounts#pausing-accounts) on the server (since v2.100.0). Its queued messages stay `delayed` and keep their delivery attempts, but new submissions for it are refused.

## Configuration

### Delivery Attempts

**Delivery attempts** under **Configuration > Email processing** sets how many times a message is tried, the first attempt included. The default is 10. The same value is `deliveryAttempts` in the [Settings API](/docs/api/post-v-1-settings).

A submission can override it for one message with its own `deliveryAttempts`, from 0 to 100. In both places 0 and 1 mean a single attempt.

### Keep Completed and Failed Jobs

These settings are in the **Queue management** card under **Configuration > General**, and in the Settings API under the names below:

| Field and setting | Default | Keeps |
|-------------------|---------|-------|
| **Completed job history limit**, `queueKeep` | `0` | This many completed messages, for at most 24 hours |
| **Failed job limit**, `queueKeepFailed` | `500` | This many failed messages. Raised to the completed limit when that is higher |
| **Failed job retention (days)**, `queueKeepFailedAge` | 7 days | Failed messages for this long. In seconds in the Settings API |
| **Retryable failed messages**, `queueKeepFailedContent` | `100` | The content of this many failed messages. `0` keeps none |
| **Retryable message content (MB)**, `queueKeepFailedContentSize` | 100 MB | Failed messages' content up to this total size. In bytes in the Settings API. `0` keeps none |

The four settings for failed messages exist since v2.86.0. The environment variables [`EENGINE_QUEUE_KEEP_FAILED`](/docs/configuration/environment-variables#queue-management), `EENGINE_QUEUE_KEEP_FAILED_AGE`, `EENGINE_QUEUE_KEEP_FAILED_CONTENT` and `EENGINE_QUEUE_KEEP_FAILED_CONTENT_SIZE` override them.

A completed message keeps its job record only, never its content. A changed limit for completed or failed jobs applies to messages queued after the change.

### SMTP Timeout

An attempt fails and is retried when the server stays silent for 2 minutes.

Since v2.88.0 a delivery over SMTP also has a total deadline of 8 minutes, for a server that keeps the connection open but never finishes. A message that runs into it fails without a retry. The account's other messages are then held back for 10 minutes, without using up their attempts, so that the server does not block the queue for other accounts. `EENGINE_SMTP_SEND_DEADLINE` and `EENGINE_SUBMIT_PENALTY` can shorten the deadline and the pause, but not extend them.

### Throttling

`EENGINE_SUBMIT_DELAY` sets the shortest time between two deliveries of the whole instance; see [environment variables](/docs/configuration/environment-variables#queue-management). To pace the messages of one account, give them separate [`sendAt`](/docs/sending/basic-sending#scheduled-sending) times.

## See Also

- [Queue Management](/docs/advanced/queue-management) - Every queue, worker concurrency, and Redis tuning
- [Basic Sending](/docs/sending/basic-sending) - How a message enters the queue
- [messageDeliveryError](/docs/webhooks/messagedeliveryerror) - The full payload of a failed attempt
- [Bounces](/docs/sending/deliverability/bounces) - A failure that arrives by mail after the queue reported success
