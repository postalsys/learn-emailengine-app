---
title: "messageDeliveryError"
sidebar_position: 8
description: "Webhook event triggered when EmailEngine fails to deliver an email to the SMTP server (may be retried)"
---

# messageDeliveryError

The `messageDeliveryError` webhook event is triggered when a delivery attempt for a queued email fails. It is sent for every failed attempt, including the last one. Whether the attempt is retried depends on the error; when EmailEngine gives up, a [`messageFailed`](/docs/webhooks/messagefailed) event follows.

## When This Event is Triggered

The `messageDeliveryError` event fires when an attempt to hand a queued message to an SMTP server fails, for example because:

- The SMTP server rejects the sender, a recipient or the message content
- The connection times out, or the TCP connection cannot be established
- The whole delivery takes longer than `EENGINE_SMTP_SEND_DEADLINE` (8 minutes by default), see [Retry Behavior](#retry-behavior)
- TLS negotiation or certificate validation fails
- DNS resolution fails for the SMTP hostname
- Authentication with the SMTP server fails, or an OAuth2 access token cannot be obtained

SMTP submissions include messages routed through an [SMTP gateway](/docs/sending/transactional-service). A Gmail API or MS Graph account that submits through a gateway takes the SMTP path too.

Since v2.79.8 the event is also sent when the Gmail API or the Microsoft Graph API refuses a submission. Such a payload has no `smtpResponse`, `smtpResponseCode`, `smtpCommand` or `networkRouting`, because no SMTP server was involved, and `error` and `errorCode` carry what the provider API reported. Earlier releases reported only the final outcome of an API submission, as [`messageFailed`](/docs/webhooks/messagefailed).

A submission that names a gateway which no longer exists does not produce this event: the lookup fails before any connection is made, and the job ends with `messageFailed` at once.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL, `null` if not set |
| `account` | string | Yes | Account ID that attempted to send the message |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `event` | string | Yes | Always `messageDeliveryError` |
| `data` | object | Yes | Event data object (see below) |

The event carries no `path` or `specialUse`. The unique event identifier is sent as the HTTP header `X-EE-Wh-Event-Id`, not in the JSON payload.

### Data Object Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `queueId` | string | Yes | EmailEngine's queue ID for this submission, the same value the Submit API returned |
| `envelope` | object | Yes | SMTP envelope with sender and recipients |
| `messageId` | string | Yes | Message-ID header of the email being sent |
| `error` | string | Yes | Error message from the SMTP client |
| `errorCode` | string | No | Error code (see [Error Codes Reference](#error-codes-reference)) |
| `smtpResponse` | string | No | The server's response line, when the server answered |
| `smtpResponseCode` | number | No | SMTP reply code from that response (for example `421`, `450`, `550`) |
| `smtpCommand` | string | No | SMTP command the server rejected (for example `RCPT TO`, `DATA`, `AUTH PLAIN`) |
| `networkRouting` | object or null | SMTP only | Local address and proxy used for the SMTP connection, `null` when neither was configured (see below). Absent for Gmail API and Graph submissions |
| `job` | object | Yes | Queue job information including retry details (see below) |

Fields whose value is not known (`errorCode`, `smtpResponse`, `smtpResponseCode`, `smtpCommand`) are omitted from the JSON.

### Envelope Object Structure

| Field | Type | Description |
|-------|------|-------------|
| `from` | string | Envelope sender (`MAIL FROM` address) |
| `to` | array | Envelope recipient addresses (`RCPT TO`) |

### Network Routing Object Structure

Sent as `null` unless a [local address](/docs/configuration/local-addresses) or a proxy was used:

| Field | Type | Description |
|-------|------|-------------|
| `localAddress` | string | Local IP address used for the SMTP connection |
| `proxy` | string | Proxy URL used for the connection, with any user name and password removed (since v2.82.0; earlier releases sent the URL as configured) |
| `name` | string | Hostname used in the `EHLO` greeting |
| `requestedLocalAddress` | string | The `localAddress` requested in the submission, when a different one was used |

### Job Object Structure

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Queue job ID. The submit job is created with the queue ID as its job ID, so this is the same value as `queueId` |
| `attemptsMade` | number | Attempts completed before this one. `0` on the first attempt |
| `attempts` | number | Maximum number of attempts for this message: the `deliveryAttempts` of the submission, or the `deliveryAttempts` setting, or `10` |
| `nextAttempt` | string or boolean | ISO 8601 time of the next attempt if this one is retried, or `false` when no further attempt follows |

`nextAttempt` is `false` when the attempts are used up and, since v2.88.0, when the failure is permanent (see [Retry Behavior](#retry-behavior)); in both cases `messageFailed` follows. In earlier releases it was computed from the attempt count alone, so a permanent failure could report a retry time that never came. The time itself is computed without the random jitter, so the retry can come up to 20 percent sooner.

## Example Payload

### Connection Timeout

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2025-10-17T08:15:32.456Z",
  "event": "messageDeliveryError",
  "data": {
    "queueId": "183e4b18f0ffe977476",
    "envelope": {
      "from": "sender@example.com",
      "to": ["recipient@destination.com"]
    },
    "messageId": "<305eabf4-9538-2747-acec-dc32cb651a0e@example.com>",
    "error": "Connection timeout",
    "errorCode": "ETIMEDOUT",
    "smtpCommand": "CONN",
    "networkRouting": null,
    "job": {
      "id": "183e4b18f0ffe977476",
      "attemptsMade": 0,
      "attempts": 10,
      "nextAttempt": "2025-10-17T08:15:37.456Z"
    }
  }
}
```

### Authentication Failure

A `535` reply is permanent, so the message is not retried and `nextAttempt` is `false`:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2025-10-17T09:30:15.123Z",
  "event": "messageDeliveryError",
  "data": {
    "queueId": "184a5c29e1aaf988567",
    "envelope": {
      "from": "sender@example.com",
      "to": ["recipient@destination.com"]
    },
    "messageId": "<abc123@example.com>",
    "error": "Invalid login: 535 5.7.8 Authentication credentials invalid",
    "errorCode": "EAUTH",
    "smtpResponse": "535 5.7.8 Authentication credentials invalid",
    "smtpResponseCode": 535,
    "smtpCommand": "AUTH PLAIN",
    "networkRouting": null,
    "job": {
      "id": "184a5c29e1aaf988567",
      "attemptsMade": 0,
      "attempts": 10,
      "nextAttempt": false
    }
  }
}
```

### TLS Certificate Error

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2025-10-17T10:45:00.000Z",
  "event": "messageDeliveryError",
  "data": {
    "queueId": "184b6d30f2bbg099678",
    "envelope": {
      "from": "sender@company.com",
      "to": ["customer@external.com"]
    },
    "messageId": "<msg-456@company.com>",
    "error": "certificate has expired",
    "errorCode": "ESOCKET",
    "smtpCommand": "CONN",
    "networkRouting": null,
    "job": {
      "id": "184b6d30f2bbg099678",
      "attemptsMade": 1,
      "attempts": 10,
      "nextAttempt": "2025-10-17T10:45:10.000Z"
    }
  }
}
```

### Temporary Recipient Rejection

A `450` reply is transient, so the message is retried:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2025-10-17T12:00:00.000Z",
  "event": "messageDeliveryError",
  "data": {
    "queueId": "184d8f52h4ddi221890",
    "envelope": {
      "from": "sender@example.com",
      "to": ["greylisted@strict-server.com"]
    },
    "messageId": "<rejected-msg@example.com>",
    "error": "Can't send mail - all recipients were rejected: 450 4.7.1 <greylisted@strict-server.com>: Recipient address rejected: Greylisted, see http://postgrey.schweikert.ch/help/strict-server.com.html",
    "errorCode": "EENVELOPE",
    "smtpResponse": "450 4.7.1 <greylisted@strict-server.com>: Recipient address rejected: Greylisted, see http://postgrey.schweikert.ch/help/strict-server.com.html",
    "smtpResponseCode": 450,
    "smtpCommand": "RCPT TO",
    "networkRouting": null,
    "job": {
      "id": "184d8f52h4ddi221890",
      "attemptsMade": 2,
      "attempts": 10,
      "nextAttempt": "2025-10-17T12:00:20.000Z"
    }
  }
}
```

### With Network Routing Information

When EmailEngine uses a local address and a proxy for the SMTP connection:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2025-10-17T13:15:45.678Z",
  "event": "messageDeliveryError",
  "data": {
    "queueId": "184e9g63i5eej332901",
    "envelope": {
      "from": "marketing@company.com",
      "to": ["customer@email.com"]
    },
    "messageId": "<campaign-123@company.com>",
    "error": "connect ECONNREFUSED 203.0.113.25:587",
    "errorCode": "ESOCKET",
    "smtpCommand": "CONN",
    "networkRouting": {
      "localAddress": "192.168.1.100",
      "proxy": "socks5://proxy.company.com:1080",
      "name": "mail.company.com"
    },
    "job": {
      "id": "184e9g63i5eej332901",
      "attemptsMade": 9,
      "attempts": 10,
      "nextAttempt": false
    }
  }
}
```

## Error Codes Reference

For an SMTP submission, `errorCode` is the code set by the SMTP client library. For a Gmail API or Graph submission it is whatever code the API client attached to the error, and may be absent:

| Error Code | Description |
|------------|-------------|
| `ETIMEDOUT` | Connection or command timed out |
| `ECONNECTION` | Failed to establish a TCP connection to the SMTP server |
| `ESOCKET` | Socket-level error, including refused connections and TLS certificate failures |
| `EDNS` | DNS resolution failed for the SMTP hostname |
| `ETLS` | TLS negotiation failed |
| `EPROTOCOL` | Unexpected response from the SMTP server |
| `EAUTH` | SMTP authentication failed |
| `ENOAUTH` | The server requires authentication and no credentials were configured |
| `EOAUTH2` | An OAuth2 access token could not be obtained or was rejected |
| `EENVELOPE` | The server rejected the sender or the recipients |
| `EMESSAGE` | The server rejected the message content |
| `ESTREAM` | The message stream failed during transmission |

## Handling the Event

Record every attempt under the `queueId`, and branch on `errorCode` rather than on how many events have arrived: `EAUTH`, `ENOAUTH` and `EOAUTH2` are permanent and mean the account's SMTP credentials need attention, while a timeout or a `4xx` reply is retried by EmailEngine on its own. `data.job.nextAttempt` is `false` when no further attempt is scheduled, in which case [`messageFailed`](/docs/webhooks/messagefailed) follows:

```javascript
async function handleMessageDeliveryError(event) {
  const { account, data } = event;

  await db.deliveryAttempts.create({
    data: {
      account,
      queueId: data.queueId,
      attempt: data.job.attemptsMade + 1,
      errorCode: data.errorCode || null,
      smtpResponseCode: data.smtpResponseCode || null,
      error: data.error,
      nextAttempt: data.job.nextAttempt || null
    }
  });

  switch (data.errorCode) {
    case 'EAUTH':
    case 'ENOAUTH':
    case 'EOAUTH2':
      await notifyAdmin(account, {
        message: 'SMTP authentication failed, check the account credentials',
        error: data.error
      });
      break;
    default:
      // Transient. EmailEngine retries; messageFailed reports the final outcome
      break;
  }
}
```

## Retry Behavior

Whether a failed attempt is retried depends on the error:

- A server reply of `5xx` is permanent, except `503`. The job ends and `messageFailed` follows
- A server reply of `4xx` (or `503`) is transient and the attempt is retried
- When every recipient is rejected but some of them only with a `4xx` reply, the attempt is retried, even though the first reply was a `5xx`
- Without a server reply, `EAUTH`, `ENOAUTH`, `EOAUTH2`, `ETLS`, `EENVELOPE`, `EMESSAGE` and `EPROTOCOL` are permanent; every other error is retried
- A delivery that runs past `EENGINE_SMTP_SEND_DEADLINE` (8 minutes by default) fails with `ETIMEDOUT` and is not retried (since v2.88.0), because the server may already hold the whole message and a retry could deliver it twice. The message keeps its content, so it can be retried from the outbox. Every other `ETIMEDOUT` is retried

An `ETIMEDOUT` from the send deadline also holds back the account's next messages for a while (`EENGINE_SUBMIT_PENALTY`, 10 minutes by default), so a stalling server does not cost the queue the same wait for every message.

Retries follow an exponential backoff: 5 seconds after the first failure, doubling each time, with a random reduction of up to 20 percent. When the attempts are used up, `messageFailed` is sent. The full schedule, the `deliveryAttempts` setting and what the queue keeps afterwards are described on the [Outbox queue](/docs/sending/outbox-queue#delivery-attempts) page.

## Relationship to Other Events

The `messageDeliveryError` event is part of the email delivery lifecycle:

1. **Submit API call** - Email is queued for sending
2. **messageDeliveryError** - A delivery attempt failed (this event, may occur multiple times)
3. **messageSent** - Email accepted by the SMTP server (success path)
4. **messageFailed** - EmailEngine has given up (failure path)

```text
Submit API
    |
    v
+------------------+
| Delivery attempt |
+------------------+
    |               |
    | success       | error
    v               v
messageSent    messageDeliveryError
                    |
                    | retry?
              +-----+-----+
              | yes       | no
              v           v
         next attempt  messageFailed
```

## Related Events

- [messageSent](/docs/webhooks/messagesent) - Successful delivery to the SMTP server
- [messageFailed](/docs/webhooks/messagefailed) - EmailEngine has given up on the message
- [messageBounce](/docs/webhooks/messagebounce) - Bounce message received

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing
- [Outbox queue](/docs/sending/outbox-queue) - Retry schedule, permanent versus transient failures, and what the queue keeps
- [Submit API](/docs/api/post-v-1-account-account-submit) - Send emails via EmailEngine
- [Outbox API](/docs/api/get-v-1-outbox-queueid) - Check the state of a queued message by `queueId`
- [Local addresses](/docs/configuration/local-addresses) - Where `networkRouting` comes from
