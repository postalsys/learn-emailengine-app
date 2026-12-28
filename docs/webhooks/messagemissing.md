---
title: "messageMissing"
sidebar_position: 6
description: "Webhook event triggered when a message that should exist is not found, indicating a synchronization error"
---

# messageMissing

The `messageMissing` webhook event is triggered when EmailEngine learns about a new message but cannot fetch it from the mail server. It is sent in place of the [`messageNew`](/docs/webhooks/messagenew) event that the message would otherwise have produced.

## When This Event is Triggered

The `messageMissing` event fires when:

- **IMAP**: a new UID appeared in the folder listing, but the server returned nothing when EmailEngine fetched the message, and three retries did not change that. Servers with replication lag between the listing and the fetch, and messages deleted or moved by a filter right after arrival, are the usual causes
- **Gmail API**: the history reported a new message, but the Gmail API answers `404` for it, because the message was deleted before the history entry was processed
- **MS Graph**: a change notification reported a new message, but the Graph API answers `404` for it. Since v2.79.8; earlier releases sent nothing for such a message

On IMAP accounts the retries are spaced 1.7<sup>n</sup> seconds apart: 1000 ms, then 1700 ms, then 2890 ms, so the event is sent about 5.6 seconds after the first failed fetch. Gmail API and MS Graph accounts send the event only for a message the provider reports as gone. Since v2.81.2 a fetch that fails for any other reason, such as a `5xx` answer or a timeout, defers the message and retries it later, so it is reported by [`messageNew`](/docs/webhooks/messagenew) once the fetch succeeds rather than by this event.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL, `null` if not set |
| `account` | string | Yes | Account ID where the missing message was detected |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `path` | string | Yes | Folder the message should have been in. IMAP accounts report the folder path (for example `INBOX`). Gmail API and MS Graph accounts report `\All` |
| `specialUse` | string | No | Special use flag of the folder, for example `\Inbox`. Gmail API and MS Graph accounts report `\All` |
| `event` | string | Yes | Always `messageMissing` |
| `data` | object | Yes | Message identification and retry data (see below) |

The unique event identifier is sent as the HTTP header `X-EE-Wh-Event-Id`, not in the JSON payload.

### Message Data Fields (`data` object)

#### IMAP Accounts

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | EmailEngine message ID (base64url-packed folder and UID) |
| `uid` | number | Yes | IMAP UID of the missing message within the folder |
| `missingRetries` | number | Yes | Number of retries made before giving up, always `3` |
| `missingDelay` | number | Yes | Total time in milliseconds spent waiting between the attempts, always `5590` |

A message that the server did return on one of the retries produces a normal `messageNew` event instead, carrying the same two fields with the counts it took.

#### Gmail API Accounts

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Gmail message ID that could not be retrieved |

#### Microsoft Graph (Outlook) Accounts

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Graph message ID that could not be retrieved |

## Example Payloads

### IMAP Account

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T10:24:18.412Z",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "event": "messageMissing",
  "data": {
    "id": "AAAADAAABy4",
    "uid": 1838,
    "missingRetries": 3,
    "missingDelay": 5590
  }
}
```

### Gmail API Account

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "gmail-user",
  "date": "2026-12-15T08:15:22.123Z",
  "path": "\\All",
  "specialUse": "\\All",
  "event": "messageMissing",
  "data": {
    "id": "18b5c7d8e9f01234"
  }
}
```

### Microsoft Outlook Account

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "outlook-user",
  "date": "2026-12-15T09:30:45.789Z",
  "path": "\\All",
  "specialUse": "\\All",
  "event": "messageMissing",
  "data": {
    "id": "AAMkADI2NGVhZTVlLTI1OGItNDUwZS05ZDVkLWQzN2E2MDUyYzc3YQBGAAAAAAI"
  }
}
```

## Handling the Event

The `id` stays valid for as long as the message exists in that folder, so a handler can record the gap and try the API again after a delay; a `404` then means the message is gone for good. The event identifier is in the `X-EE-Wh-Event-Id` request header, not the body:

```javascript
async function handleMessageMissing(event, headers) {
  const { account, path, date, data } = event;

  await db.syncIssues.create({
    data: {
      eventId: headers['x-ee-wh-event-id'],
      timestamp: new Date(date),
      account,
      folder: path,
      messageId: data.id,
      uid: data.uid || null,
      retryAttempts: data.missingRetries || 0,
      totalDelay: data.missingDelay || 0
    }
  });

  await jobQueue.add('retry-fetch-message', { account, messageId: data.id }, { delay: 300000 });
}

async function retryFetchMessage(job) {
  const { account, messageId } = job.data;

  const response = await fetch(
    `https://emailengine.example.com/v1/account/${account}/message/${messageId}`,
    { headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' } }
  );

  if (response.status === 404) {
    // Deleted or moved before it could be fetched
    return;
  }

  await processNewEmail(account, await response.json());
}
```

## Important Considerations

### Not Always an Error

The event also occurs when a user, a server-side rule or a spam filter deletes or moves a message right after it arrives, and on clustered servers whose listing briefly runs ahead of the message store. A single event needs no action; a steady stream from one account points at its server.

### Correlation with messageDeleted

On IMAP accounts the UID was added to EmailEngine's index before the fetch was attempted, so under the full [indexer](/docs/accounts/imap-indexers) the server's later expunge of it produces a [`messageDeleted`](/docs/webhooks/messagedeleted) event carrying the same `id` and `uid`. Track the `id` to correlate the two.

## Related Events

- [messageNew](/docs/webhooks/messagenew) - Triggered when a new message is fetched successfully
- [messageDeleted](/docs/webhooks/messagedeleted) - Triggered when a tracked message is removed
- [connectError](/docs/webhooks/connecterror) - Triggered when connection to email server fails
- [authenticationError](/docs/webhooks/authenticationerror) - Triggered when authentication fails

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing
- [Message API](/docs/api/get-v-1-account-account-message-message) - Fetching a message by `id` later
- [IMAP indexers](/docs/accounts/imap-indexers) - How EmailEngine tracks what is in a folder
- [Troubleshooting](/docs/troubleshooting) - Diagnosing sync issues
- [Settings API](/docs/api/post-v-1-settings) - Configure webhook settings
