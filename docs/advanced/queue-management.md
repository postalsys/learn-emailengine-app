---
title: Queue Management
sidebar_position: 4
description: The queues behind webhooks, outgoing messages and exports - browsing, retrying, pausing and cleaning them, job states, retention and concurrency
keywords:
  - queue management
  - BullMQ
  - job lifecycle
  - queue monitoring
  - queue browser
  - Bull Board
  - job types
---

# Queue Management

EmailEngine does its background work through three queues, stored in Redis and run by [BullMQ](https://docs.bullmq.io/):

| Queue | Name in the admin interface | One job is |
|-------|-----------------------------|------------|
| `notify` | **Webhooks** | One event on its way to one webhook target |
| `submit` | **Outgoing messages** | One message to send, now or at its `sendAt` time |
| `export` | **Exports** | One [bulk export](/docs/receiving/exporting) |

This page covers looking into the queues, retrying and removing jobs, pausing, and what is kept for how long. How a message moves through sending, with its retry schedule, is on [Outbox Queue](/docs/sending/outbox-queue), and how a webhook is retried on [Webhooks](/docs/webhooks/overview#delivery-and-retries).

## The Queue Browser

Open **System** > **Queues** (`/admin/queues`).

![The Queues page with the webhooks, outgoing messages and exports queues](/img/screenshots/queue-browser-overview.png)
*The overview: every queue with its counts by state*

Each card shows a queue's jobs by state, how many it can run at once (worker threads times the per-worker concurrency), and whether it is paused. The counts refresh every 10 seconds, and each one links to the entries behind it.

A queue's page lists its entries one state at a time, as what they are: a webhook delivery with its event, account and route, an outgoing message with its subject, sender, recipients and account, an export with its account. The search box looks through the first 500 entries of the state, and says so when there are more. The account page and the webhook route page link here with the list already filtered.

![The Failed tab of the outgoing messages queue with one message that failed to authenticate](/img/screenshots/queue-browser-failed-messages.png)
*Failed outgoing messages, each with what went wrong and the server's reason*

An entry's page starts with what went wrong, in the worker's own terms and with the server's reason under it. It shows when the entry was queued, started and finished, the attempts made and the time of the next one, and, for a failed message, whether its content is still kept for a retry. The raw BullMQ record, with the stack trace of every failed attempt, is at the bottom for support cases.

![The page of a failed message: Authentication failed at the outgoing server, the server's 535 reply, the message details and a Retry button](/img/screenshots/queue-browser-entry.png)
*A failed message: the reason, the reply of the server, and **Retry***

Releases before v2.84.0 used the third-party Bull Board page at `/admin/bull-board`. That address redirects to the queue browser until 2027-01-01.

## Retry, Send Now and Remove

The actions of an entry are in its actions menu in the list, and on its own page:

| Action | On | Effect |
|--------|----|--------|
| **Send now** | A delayed entry | Runs it at the next opportunity: a scheduled message, or an attempt waiting out its backoff |
| **Retry** | A failed entry | Puts it back with a fresh set of attempts, for example after a corrected password or a repaired endpoint. A failed message can be retried only while its [content is kept](#enable-job-retention); otherwise the button is disabled |
| **Remove** | Any entry a worker is not processing | Takes it out of the queue for good, together with a message's content |

To clear a whole state, open the queue's menu, on the overview or on the queue's page, and choose **Remove completed entries** or **Remove failed entries**. This cannot be undone, and removing failed messages drops their content too.

The entries of the export queue are read-only here. An export is managed from its account page, where canceling it also removes its file.

### Over the API

| Task | Endpoint |
|------|----------|
| List deliveries that have not been made yet (since v2.99.0) | [`GET /v1/webhooks/queued`](/docs/api/get-v-1-webhooks-queued) |
| List, retry and remove failed deliveries (since v2.86.0) | [`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed), [`POST /v1/webhooks/failed/{delivery}/retry`](/docs/api/post-v-1-webhooks-failed-delivery-retry), [`DELETE /v1/webhooks/failed/{delivery}`](/docs/api/delete-v-1-webhooks-failed-delivery) |
| List and read outgoing messages | [`GET /v1/outbox`](/docs/api/get-v-1-outbox), [`GET /v1/outbox/{queueId}`](/docs/api/get-v-1-outbox-queueid) |
| Retry, send now and remove a message | [`POST /v1/outbox/{queueId}/retry`](/docs/api/post-v-1-outbox-queueid-retry), [`POST /v1/outbox/{queueId}/promote`](/docs/api/post-v-1-outbox-queueid-promote), [`DELETE /v1/outbox/{queueId}`](/docs/api/delete-v-1-outbox-queueid) |
| Read a queue's counts, pause or resume it | [`GET`](/docs/api/get-v-1-settings-queue-queue) and [`PUT /v1/settings/queue/{queue}`](/docs/api/put-v-1-settings-queue-queue), for `notify` and `submit` |

The webhook and outbox endpoints also exist for one account, under `/v1/account/{account}/webhooks` and `/v1/account/{account}/outbox`. To see why webhooks are late, for example, list the deliveries waiting for a retry:

```bash
curl "https://emailengine.example.com/v1/webhooks/queued?state=delayed" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Each entry names the event, the account and the route, says when the next attempt is due, and carries the error of the last one. `state` is `waiting` (the default), `delayed` or `active`. [Webhook deliveries](/docs/api-reference/webhooks-api#webhook-deliveries) shows the response.

Use these endpoints rather than the queues in Redis. Job names, payloads and keys are internal and change between releases, and adding or editing jobs there corrupts state EmailEngine relies on.

## Pausing a Queue

Click **Pause** on the queue, and **Resume** to continue. While a queue is paused, its workers take nothing new, attempts already running finish, and new jobs keep arriving and stay in **Waiting**. Over the API:

```bash
curl -X PUT "https://emailengine.example.com/v1/settings/queue/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"paused": true}'
```

A paused `notify` or `submit` queue is reported as a warning by [`GET /v1/instance/health`](/docs/advanced/monitoring#instance-health).

## Job States

| State | Jobs in it | Leaves it when |
|-------|------------|----------------|
| Waiting | Ready to run, and every job while the queue is paused | A worker picks it up |
| Active | Being processed: the delivery of the message, the webhook request, or the export run | It succeeds and moves to Completed, or fails and moves to Delayed or Failed |
| Delayed | Waiting for a `sendAt` time, for the next attempt after a failed one, or for the end of a pause given to a [slow webhook target](/docs/webhooks/overview#pauses-for-a-slow-or-busy-receiver) or mail server | Its time comes |
| Completed | Finished successfully | At once, unless a [history limit](#enable-job-retention) is set |
| Failed | Given up on, after the last attempt or on an error that retrying cannot fix | It is retried or removed, or its [retention](#enable-job-retention) ends |

An export job leaves its queue the moment it ends, whatever the outcome; its result is on the account page.

```mermaid
graph TD
    Created[Created]
    Created -->|sendAt in future| DELAYED1[DELAYED]
    Created -->|sendAt now/past| WAITING1[WAITING]

    DELAYED1 --> WAITING1
    WAITING1 --> ACTIVE[ACTIVE]

    ACTIVE -->|Success| COMPLETED[COMPLETED]
    ACTIVE -->|Retriable Failure| DELAYED2[DELAYED]
    ACTIVE -->|Permanent Failure or Retries Exhausted| FAILED[FAILED]

    COMPLETED --> Removed[(Removed)]
    DELAYED2 --> WAITING2[WAITING]
    WAITING2 -->|Retry| ACTIVE

    style Created fill:#e1f5ff
    style ACTIVE fill:#fff4e1
    style COMPLETED fill:#e8f5e9
    style FAILED fill:#ffebee
    style DELAYED1 fill:#f3e5f5
    style DELAYED2 fill:#f3e5f5
    style WAITING1 fill:#fff9c4
    style WAITING2 fill:#fff9c4
```

### What Is in a Job

A **submit** job holds only metadata: the account, the queue ID, the envelope, the subject and the Message-ID. The message itself is stored separately in Redis, and loaded when it is sent.

A **notify** job holds the webhook payload, but not the target URL, which is resolved from the route, the account and the settings when the delivery runs. An event is queued only when some target could take it: nothing is queued while `webhooksEnabled` is off, the default webhook skips events that `webhookEvents` or `inboxNewOnly` rule out, and each [webhook route](/docs/webhooks/webhook-routing) that takes the event queues a copy of its own (since v2.85.0; earlier releases queued every event). The settings are checked again at delivery, so a job can complete without sending anything.

## Common Failures

| Queue | Error | What to do |
|-------|-------|------------|
| Outgoing messages | `Invalid login: 535 5.7.8 Authentication failed` | Correct the account's password or renew its OAuth2 grant, then retry. A `5xx` reply is permanent, so it fails on the first attempt |
| Outgoing messages | `ETIMEDOUT`, `Connection timeout` | Check that the SMTP server is reachable from the host, firewall included |
| Outgoing messages | `550 5.1.1 User unknown` | The recipient does not exist. Retrying does not help |
| Webhooks | `connect ECONNREFUSED 192.0.2.10:443` | Check the webhook URL, and that the receiver is running |
| Webhooks | `Webhook request timed out after 30s` | Have the handler answer first and work later. The limit is [`EENGINE_WEBHOOK_TIMEOUT`](/docs/configuration/environment-variables#webhook-delivery) |
| Webhooks | `Internal Server Error`, or another HTTP status text | The endpoint answered with a status other than 2xx. Look at its own log |
| Webhooks | `Refusing to deliver to a blocked address` | The job fails on the first attempt. See [Blocked destinations and redirects](/docs/webhooks/overview#blocked-destinations-and-redirects) |

## Queue Health

What the counts say, on the overview, in [`GET /v1/stats`](/docs/advanced/monitoring#instance-stats) or in the [`queue_size` and `queue_failed_jobs` metrics](/docs/advanced/monitoring#queue-metrics):

- **Waiting keeps growing:** jobs arrive faster than they are done. Raise the [concurrency](#concurrency), or fix what makes each job slow, usually the webhook endpoint
- **Many Delayed:** scheduled messages, or attempts that failed and wait for a retry. Open the list to tell which
- **Failed grows:** something systematic, such as wrong credentials or a receiver that is down. The entries say what

## Retention {#enable-job-retention}

A completed job is removed as soon as it finishes. To keep some for debugging:

1. Open **Configuration** > **General**
2. Set **Completed job history limit** on the **Queue management** card, for example to 100
3. Click **Save changes**

The setting is `queueKeep` over the [settings API](/docs/api/post-v-1-settings); `EENGINE_QUEUE_REMOVE_AFTER` sets its initial value. Completed entries are kept up to that number and for at most 24 hours, whichever comes first. The **Clear completed jobs** button on the same card removes the entries already kept from the **Webhooks** and **Outgoing messages** queues; note that it removes their failed entries as well as the completed ones.

Failed jobs are not covered by this setting. They are retained by default, because a failed job is the only record that a delivery was given up on. The same card holds their limits:

| Field | Setting | Default | What it limits |
|-------|---------|---------|----------------|
| Failed job limit | `queueKeepFailed` | `500` | Failed entries retained per queue, at least; a higher completed job history limit raises it |
| Failed job retention (days) | `queueKeepFailedAge` | 7 days | How long failed entries are retained. The setting is in seconds |
| Retryable failed messages | `queueKeepFailedContent` | `100` | How many of the most recent failed outgoing messages keep their content, so they can be retried. `0` keeps none |
| Retryable message content (MB) | `queueKeepFailedContentSize` | 100 MB | Total size of that content. The setting is in bytes |

Each has an [environment variable](/docs/configuration/environment-variables#queue-management) of the same purpose, such as `EENGINE_QUEUE_KEEP_FAILED`. When a variable is set it wins over the setting, and the settings page marks the field and does not save a value for it. Content is dropped oldest first past either content bound, past the failed job age, and whenever the failed job itself is gone.

Raising the completed job history limit above the failed job limit raises the failed-entry floor with it. Lower these if Redis memory is tight: a `messageNew` webhook payload can carry up to `notifyTextSize` of message text, and a receiver that is down turns every event into a retained entry.

## Concurrency

A queue runs at most its worker count times its per-worker concurrency at once:

| Queue | Worker threads | Jobs per worker |
|-------|----------------|-----------------|
| `notify` | `EENGINE_WORKERS_WEBHOOKS` | `EENGINE_NOTIFY_QC` |
| `submit` | `EENGINE_WORKERS_SUBMIT` | `EENGINE_SUBMIT_QC` |
| `export` | `EENGINE_WORKERS_EXPORT` | `EENGINE_EXPORT_QC` |

All six default to `1` and are read at startup. A Developer plan license holds all of them at 1. [Performance Tuning](/docs/advanced/performance-tuning#queues) explains what to raise when, and what it costs in memory.

## See Also

- [Outbox Queue](/docs/sending/outbox-queue) - The sending queue from the application's side, with the retry schedule
- [Webhooks](/docs/webhooks/overview) - Delivery, retries and debugging of webhooks
- [Monitoring](/docs/advanced/monitoring) - Queue metrics, health checks and alerting
- [Performance Tuning](/docs/advanced/performance-tuning) - Worker counts and Redis sizing
- [Redis Configuration](/docs/configuration/redis) - The database the queues live in
