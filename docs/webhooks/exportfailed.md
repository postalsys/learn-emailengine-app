---
title: "exportFailed"
sidebar_position: 26
description: "Webhook event triggered when a bulk email export job fails"
---

# exportFailed

The `exportFailed` webhook event is triggered when a bulk message export stops on an error. It carries the error, the phase the job reached, and how far it had got before it stopped.

## When This Event is Triggered

The `exportFailed` event fires when the export worker gives up on a job:

- The account's folders could not be listed when the export started, because the account was not connected or its syncing is switched off
- Listing the messages of a folder, or fetching one, failed with an error that is neither skippable nor transient
- A transient error (a dropped connection, a timeout, a provider 5xx) kept recurring until the batch retries ran out
- A command to the account's worker timed out

These endings do **not** send it:

- An export cancelled through the [Delete Export API](/docs/api/delete-v-1-account-account-export-exportid) while it was running, and an export whose account was deleted while it ran. Both are stops the caller already knows about, and a deleted account has nothing left to deliver a webhook for
- An export interrupted by an EmailEngine restart or a crashed export worker. Since v2.87.1, an export whose queue job is still waiting or active is left to the queue: once the lock of the worker that died lapses (about two minutes), the job runs again and rebuilds the export from the start, under the same `exportId`. Only an export whose job is gone is marked `failed`, with the error `Export interrupted by application restart`, and its file deleted, without a webhook. Before v2.87.1 every export still running at startup was failed that way. Poll the [export status](/docs/receiving/exporting#progress-fields) if an `exportCompleted` you were waiting for never arrives

This event is terminal. The export has stopped, will not retry on its own, and cannot be continued from where it failed. Its record stays readable through the [export status](/docs/receiving/exporting#progress-fields) as `failed` until it expires or is deleted.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL. `null` when the `serviceUrl` setting is empty |
| `account` | string | Yes | Account ID the export belongs to |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `event` | string | Yes | Always `exportFailed` |
| `data` | object | Yes | Failure details (see below) |

### Data Object Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `exportId` | string | Yes | Identifier of the export job |
| `error` | string | Yes | Human-readable error message |
| `errorCode` | string | No | Machine-readable error code, when the failure carried one |
| `phase` | string | Yes | Phase the export was in when it failed: `pending`, `indexing` or `exporting`. `unknown` if the export record could not be read |
| `messagesExported` | number | Yes | Messages written before the failure |
| `messagesQueued` | number | Yes | Messages that indexing had queued for export |

There is no event ID in the body. EmailEngine sends it in the `X-EE-Wh-Event-Id` request header. See [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

:::warning[A failed export cannot be resumed]
EmailEngine has no checkpoint or resume mechanism for exports. `messagesExported` and `messagesQueued` describe how far the job got, but the partial file is deleted and the job cannot continue from where it stopped. Recovering means starting a new export.

Narrow the folder list or the date range before retrying a large export that keeps failing, so each run has less to lose.
:::

## Example Payload

### Network error while exporting

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T10:24:18.412Z",
  "event": "exportFailed",
  "data": {
    "exportId": "exp_5f2c9a7be1d04386a2c7f0b9",
    "error": "Connection reset by peer",
    "errorCode": "ECONNRESET",
    "phase": "exporting",
    "messagesExported": 842,
    "messagesQueued": 1500
  }
}
```

### Account not connected at the start

The folder listing failed, so nothing was indexed. This failure carries no `errorCode`:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T11:12:44.000Z",
  "event": "exportFailed",
  "data": {
    "exportId": "exp_81b0c4e2f7a95d3360be12c4",
    "error": "Failed to list mailboxes: Connection not available",
    "phase": "indexing",
    "messagesExported": 0,
    "messagesQueued": 0
  }
}
```

## Field Details

### phase

Where the job was when it failed, which tells you what to fix:

| Phase | Meaning | Usual cause |
|-------|---------|-------------|
| `pending` | Queued, not yet started | The worker failed before indexing began, for example Redis was unavailable when it picked the job up |
| `indexing` | Listing folders and queuing messages | The account was not connected, or the listing failed |
| `exporting` | Fetching messages and writing the file | The connection dropped, the provider rate-limited or timed out, or retries ran out |
| `unknown` | The export record could not be read | The record had expired or been deleted by the time the worker reported the failure |

A failure during `indexing` leaves nothing written at all. A failure during `exporting` means a partial file existed, but it is deleted rather than kept.

### Common Error Codes

`errorCode` is present only when the failure carried a machine-readable code. The message in `error` is human-facing text that can change between releases, so decide from the code when there is one, and otherwise from `phase` and the state of the account.

| Code | Meaning | Worth starting a new export? |
|------|---------|------------------------------|
| None, with `error` starting `Failed to list mailboxes:` | The account was not connected, or not syncing, when the export started | Once [Get Account](/docs/api/get-v-1-account-account) reports the state `connected` |
| `ECONNRESET` | The connection to the mail server dropped | Yes |
| `ETIMEDOUT` | The mail server stopped responding | Yes |
| `Timeout` | A command to the account's worker timed out | Yes |
| `AuthenticationFails` | The account went to the `authenticationError` state while the export ran | Only after re-authorizing the account |
| `ConnectionError` | The account went to the `connectError` state while the export ran | Once it reconnects |
| `NotSyncing` | Syncing was switched off for the account while the export ran | Once syncing is enabled again |

The account-state codes are the ones the [Error Codes](/docs/api-reference/error-codes) reference lists for API requests against such an account.

## Handling the Event

```javascript
async function handleExportFailed(event) {
  const { exportId, error, errorCode, phase, messagesExported } = event.data;

  await db.exports.update(
    { exportId },
    { status: 'failed', error, errorCode, phase, messagesExported }
  );

  // Credentials keep failing until someone re-authorizes, so do not loop on this
  if (errorCode === 'AuthenticationFails') {
    return notifyUserToReauthorize(event.account);
  }

  // The account was not connected. Its own webhooks report when that changes
  if (phase === 'indexing' && !errorCode) {
    return db.exports.markWaitingForAccount(event.account);
  }

  // Transient transport failures are worth another attempt, from scratch
  if (['ECONNRESET', 'ETIMEDOUT', 'Timeout'].includes(errorCode)) {
    const attempts = await db.exports.countAttempts(event.account);
    if (attempts < 3) {
      return startExport(event.account);
    }
  }

  await alertOperator(event.account, exportId, error);
}
```

Track the attempt count yourself, and wait between attempts. EmailEngine does not carry a count between exports, because each retry is a new job with a new `exportId`.

## Related Events

- [exportCompleted](/docs/webhooks/exportcompleted) - The export finished

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Configuring the webhook URL and the `webhookEvents` allowlist
- [Exporting Messages](/docs/receiving/exporting) - Creating exports, status fields, limits and retention
- [Create Export API](/docs/api/post-v-1-account-account-export) - Starting the replacement export
- [Error Codes](/docs/api-reference/error-codes) - The account-state codes that `errorCode` can carry
