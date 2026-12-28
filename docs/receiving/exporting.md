---
title: Exporting Messages
sidebar_position: 11
description: "Export the messages of an account to a compressed NDJSON file: create, monitor and download an export, and the limits, concurrency and storage settings"
keywords:
  - export emails
  - bulk export
  - message archival
  - NDJSON export
  - email backup
---

# Exporting Messages

EmailEngine can export the messages of an account, in bulk, to a gzip-compressed NDJSON file, for a backup, a migration, an audit or an analysis. An export covers a date range and a set of folders, runs in the background on a dedicated worker, and can include the text and the attachments of each message. For mail that arrives from now on, use [continuous processing](/docs/receiving/continuous-processing) instead.

The steps are:

1. [Create an export](#creating-an-export)
2. Wait for the [`exportCompleted` webhook](#webhooks), or [poll the status](#monitoring-export-progress)
3. [Download the file](#downloading-export-files) before it expires, 24 hours later by default

## Creating an Export

Create a new export job using the [Create Export API endpoint](/docs/api/post-v-1-account-account-export):

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/export" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "startDate": "2024-01-01T00:00:00Z",
    "endDate": "2024-12-31T23:59:59Z",
    "folders": ["INBOX", "\\Sent"],
    "textType": "*",
    "maxBytes": 5242880,
    "includeAttachments": false
  }'
```

### Request Options

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `startDate` | ISO 8601 | Required | Export messages from this date |
| `endDate` | ISO 8601 | Required | Export messages until this date |
| `folders` | array | All Mail (Gmail/Outlook API); all folders except Junk and Trash (other accounts) | Folder paths or special-use flags such as `\Sent` to export |
| `textType` | string | `*` | Text content: `plain`, `html`, `*` (both) |
| `maxBytes` | number | 5242880 | Maximum bytes for text content per message (0 = unlimited) |
| `includeAttachments` | boolean | false | Include attachment content as base64 in each message's `attachments` array |

With `includeAttachments`, a message larger than 50 MB is skipped entirely and counted in `messagesSkipped`, and a single attachment larger than 50 MB is written with a `contentError` field instead of `content`. The limit is the `exportMaxMessageSize` setting, which can be changed since v2.82.1; see [Export Limits](#export-limits).

### Response

```json
{
  "exportId": "exp_abc123def456abc123def456",
  "status": "queued",
  "created": "2024-01-15T10:30:00.000Z"
}
```

The request is refused with `429` and the message `Maximum concurrent exports reached` when the account already has `exportMaxConcurrent` exports running, or the instance has `exportMaxGlobalConcurrent`; see [Export Limits](#export-limits).

### From the Admin Interface

The account page in the admin interface has an **Export** button, which opens the **Export Messages** dialog. It takes a **Start Date**, an **End Date** and an **Include attachments** checkbox, and **Start export** exports the default folders with both text types and the default text size. While the export runs, the dialog shows its status, phase and progress, and **Download export** fetches the file once it has completed. A badge on the **Export** button shows when the latest export of the account is queued or running.

![The Export Messages dialog with a completed export, its expiry time and the Download export button](/img/screenshots/account-export-dialog.png)

## Monitoring Export Progress

Check export status using the [Get Export Status API endpoint](/docs/api/get-v-1-account-account-export-exportid):

```bash
curl "https://emailengine.example.com/v1/account/user123/export/exp_abc123def456abc123def456" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

### Export States

Exports progress through these states:

| Status | Phase | Description |
|--------|-------|-------------|
| `queued` | - | Export is waiting in the queue (no `phase` field is set) |
| `processing` | `indexing` | Scanning folders and queuing messages |
| `processing` | `exporting` | Fetching and writing messages to file |
| `completed` | `complete` | Export finished successfully |
| `failed` | - | Export encountered an error |
| `cancelled` | - | Export was cancelled before completion |

### Progress Fields

The response includes the request parameters, progress counters and the file's expiry:

```json
{
  "exportId": "exp_abc123def456abc123def456",
  "status": "processing",
  "phase": "exporting",
  "folders": ["INBOX", "\\Sent"],
  "startDate": "2024-01-01T00:00:00.000Z",
  "endDate": "2024-12-31T23:59:59.000Z",
  "isEncrypted": false,
  "progress": {
    "foldersScanned": 2,
    "foldersTotal": 2,
    "messagesQueued": 1500,
    "messagesExported": 750,
    "messagesSkipped": 5,
    "bytesWritten": 52428800
  },
  "created": "2024-01-15T10:30:00.000Z",
  "expiresAt": "2024-01-16T10:30:00.000Z",
  "error": null
}
```

| Field | Description |
|-------|-------------|
| `foldersScanned` | Number of folders indexed so far |
| `foldersTotal` | Total folders to index |
| `messagesQueued` | Messages found and queued for export |
| `messagesExported` | Messages successfully written to file |
| `messagesSkipped` | Messages skipped: deleted or inaccessible, or larger than `exportMaxMessageSize` in an export with `includeAttachments` |
| `bytesWritten` | Total bytes written to export file |

`bytesWritten` counts uncompressed NDJSON bytes, not the size of the file on disk. A top-level `truncated: true` appears when the export was cut short by `exportMaxMessages` or `exportMaxSize` (see [Export Limits](#export-limits)); it is absent otherwise. The export still completes, but the file does not contain every matching message. `error` carries the failure reason for a `failed` export and is `null` otherwise.

## Webhooks

Export completion triggers webhook notifications. Both need to be in the `webhookEvents` allowlist (or `*`) to be delivered:

| Event | Description |
|-------|-------------|
| `exportCompleted` | Export finished, with the counters and the file's `expiresAt` |
| `exportFailed` | Export failed. Not sent when an export was cancelled through the API or its account was deleted |

Example webhook payload for `exportCompleted`:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2024-01-15T10:42:11.000Z",
  "event": "exportCompleted",
  "data": {
    "exportId": "exp_abc123def456abc123def456",
    "folders": ["INBOX", "\\Sent"],
    "startDate": "2024-01-01T00:00:00.000Z",
    "endDate": "2024-12-31T23:59:59.000Z",
    "messagesExported": 1495,
    "messagesSkipped": 5,
    "bytesWritten": 104857600,
    "duration": 731000,
    "expiresAt": "2024-01-16T10:30:00.000Z"
  }
}
```

The `exportFailed` payload carries `exportId`, `error`, `errorCode`, the `phase` the export was in, `messagesExported` and `messagesQueued`. Both events are documented on the [exportCompleted and exportFailed](/docs/webhooks/exportcompleted) reference.

## Downloading Export Files

Download a completed export using the [Download Export API endpoint](/docs/api/get-v-1-account-account-export-exportid-download):

```bash
curl "https://emailengine.example.com/v1/account/user123/export/exp_abc123def456abc123def456/download" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -o export.ndjson.gz
```

The download is only available once `status` is `completed`; before that the endpoint answers `400`, and after the file has expired or been deleted it answers `404`. The response is a gzip-compressed NDJSON file, served with `Content-Disposition: attachment` and the filename `<exportId>.ndjson.gz`. Each line is one message in the same shape as [`GET /v1/account/{account}/message/{message}`](/docs/api/get-v-1-account-account-message-message) returns, plus a `path` field naming the folder it came from:

```text
{"id":"AAAAAQAACnA","uid":12345,"path":"INBOX","emailId":"1789473523904663830","subject":"Hello","from":{"name":"Sender","address":"sender@example.com"},"to":[{"name":"","address":"recipient@example.com"}],"date":"2024-01-15T10:30:00.000Z","messageId":"<a1b2c3@example.com>","flags":["\\Seen"],"text":{"id":"AAAAAQAACnAAAAAB","encodedSize":{"plain":42},"plain":"Meeting notes attached, see you Tuesday."}}
{"id":"AAAAAQAACnB","uid":12346,"path":"INBOX","emailId":"1789473523904663831","subject":"Re: Hello","from":{"name":"Reply","address":"reply@example.com"},"to":[{"name":"Sender","address":"sender@example.com"}],"date":"2024-01-15T11:00:00.000Z","messageId":"<d4e5f6@example.com>","inReplyTo":"<a1b2c3@example.com>","flags":[],"text":{"id":"AAAAAQAACnBAAAAB","encodedSize":{"plain":19},"plain":"Tuesday works for me."}}
```

An export that is [encrypted on disk](#encryption) is decrypted during the download.

### Processing the File

Each line is a JSON document of its own, so the file can be read line by line without loading it into memory:

```javascript
const readline = require('readline');
const zlib = require('zlib');
const fs = require('fs');

const gunzip = zlib.createGunzip();
const input = fs.createReadStream('export.ndjson.gz').pipe(gunzip);

const rl = readline.createInterface({ input });

rl.on('line', (line) => {
  const message = JSON.parse(line);
  // Process each message
  console.log(`Processing: ${message.subject}`);
});
```

## Managing Exports

### List Exports

Get all exports for an account using the [List Exports API endpoint](/docs/api/get-v-1-account-account-exports). The listing is paged with the `page` (zero-based, default 0) and `pageSize` (default 20, maximum 1000) query parameters:

```bash
curl "https://emailengine.example.com/v1/account/user123/exports" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Response:

```json
{
  "total": 3,
  "page": 0,
  "pages": 1,
  "exports": [
    {
      "exportId": "exp_abc123def456abc123def456",
      "status": "completed",
      "created": "2024-01-15T10:30:00.000Z",
      "expiresAt": "2024-01-16T10:30:00.000Z"
    }
  ]
}
```

### Delete Export

Cancel a pending export or delete a completed export file using the [Delete Export API endpoint](/docs/api/delete-v-1-account-account-export-exportid):

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/user123/export/exp_abc123def456abc123def456" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "deleted": true
}
```

This cancels an export that is still queued or processing, and removes the file and the record of a finished one. A running export is marked `cancelled`, and the worker removes its partial file and record when it notices, which is within one batch.

### Handling Failed Exports

A failed export cannot be resumed. Check the `error` field of the status response, delete the export, and create a new one, with a narrower date range if the failure was caused by size or rate limits.

## Limits and Concurrency

### Export Limits

These settings limit what one export takes in and how many exports there can be. Set them with the [Settings API](/docs/api/post-v-1-settings):

| Setting | Default | Description |
|---------|---------|-------------|
| `exportMaxMessages` | 500,000 | Maximum messages per export job. Indexing stops here and the export is marked `truncated` |
| `exportMaxSize` | 10 GB | Maximum uncompressed NDJSON bytes per export. Writing stops here and the export is marked `truncated` |
| `exportMaxConcurrent` | 2 | Max concurrent exports per account. A request over this is refused with `429` |
| `exportMaxGlobalConcurrent` | 8 | Max concurrent exports system-wide. A request over this is refused with `429` |
| `exportMaxMessageSize` | 50 MB | With `includeAttachments`, the largest message and the largest single attachment the export takes in. A larger message is skipped and counted in `messagesSkipped`; a larger attachment is left out and carries a `contentError`. Settable since v2.82.1 |
| `exportMaxAge` | 24 hours | How long a finished export file is kept, in milliseconds. Overrides `EENGINE_EXPORT_MAX_AGE`. Settable since v2.82.1 |

### Workers

Exports run on worker threads of their own. How many can run at once is the number of workers times the jobs per worker:

| Environment variable | Default | Description |
|---------|---------|-------------|
| `EENGINE_WORKERS_EXPORT` | 1 | Export worker threads. Also `--workers.export` or `[workers] export` in the config file |
| `EENGINE_EXPORT_QC` | 1 | Concurrent jobs per worker |

Exports accepted beyond that number wait in the queue as `queued` until a worker is free. `exportMaxConcurrent` and `exportMaxGlobalConcurrent` work differently: they are checked when an export is created, and a request over either is refused with `429` rather than queued. Queued and running exports both count toward them.

For example, with `EENGINE_WORKERS_EXPORT=2` and `EENGINE_EXPORT_QC=2`, up to 4 exports run at once. With `exportMaxGlobalConcurrent=8`, up to 8 can be accepted, 4 running and 4 waiting. With `exportMaxGlobalConcurrent=3`, the fourth request is refused.

A license with the `singleWorkers` limit (the Developer plan) runs one export worker with one job at a time, whatever these variables say.

### Provider-Specific Batch Sizes

EmailEngine fetches messages from the Gmail API and Microsoft Graph in batches. Set the batch sizes in the **Export settings** card under **Configuration** > **Email processing** in the admin interface, or with the [Settings API](/docs/api/post-v-1-settings):

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "gmailExportBatchSize": 10,
    "outlookExportBatchSize": 20
  }'
```

| Setting | Default | Range | Description |
|---------|---------|-------|-------------|
| `gmailExportBatchSize` | 10 | 1-50 | Messages fetched in parallel from Gmail API per batch |
| `outlookExportBatchSize` | 20 | 1-20 | Messages fetched in parallel from Microsoft Graph API per batch |

Higher Gmail values speed up exports, use more memory, and can run into Gmail's rate limits on accounts that are also busy otherwise. Microsoft Graph takes at most 20 items per batch request. IMAP accounts have no batch size: messages are fetched one at a time over a connection of the account.

On a Gmail API or MS Graph account, a rate-limited batch is retried up to five times with exponential backoff starting at 5 seconds before the messages in it are skipped. On an IMAP account a message fetch that fails on a transient error is tried up to three times in all, waiting 2 and then 4 seconds between attempts. Check the logs for these retries before you raise a batch size.

### What an Export Costs

Each running export uses:

- **A connection** to the mail server for the account
- **Memory** for the batch it is fetching. With `includeAttachments` that means every attachment up to `exportMaxMessageSize`
- **Redis memory** for the list of messages to export, for the life of the export
- **Disk space and I/O** under `EENGINE_EXPORT_PATH`, where one gzip stream is written, encrypted as well when `EENGINE_SECRET` is set

Concurrency multiplies all of them, so watch the instance under a representative export before you raise the defaults.

### Very Large Accounts

An export stops at `exportMaxMessages`, so split a larger mailbox into exports of shorter date ranges. That also limits what has to be repeated when one fails, because a failed export cannot be resumed.

## File Storage

File storage and the export worker's timing are configured with environment variables. Only the retention period can also be set as a setting, `exportMaxAge`, which wins over `EENGINE_EXPORT_MAX_AGE` when set:

| Environment Variable | Default | Description |
|----------------------|---------|-------------|
| `EENGINE_EXPORT_PATH` | OS temp dir | Directory for export files. Created if missing. In production, point it at a volume with enough free space. Instances sharing a host may share the default directory: a file no export record names is removed only once it is past the retention window |
| `EENGINE_EXPORT_MAX_AGE` | 24 hours | File retention time in milliseconds. Sets `expiresAt` on each export; the record and the file are removed after it. The `exportMaxAge` setting wins when set |
| `EENGINE_EXPORT_TIMEOUT` | 5 minutes | Timeout for each request the export makes to the mail server |
| `EENGINE_EXPORT_LOCK_DURATION` | 2 minutes | The lock of a running export. A worker that dies holding it gives the export up after this long (at least 5 seconds) |
| `EENGINE_EXPORT_STALLED_INTERVAL` | 1 minute | How often export jobs whose lock lapsed are found and run again |

### Encryption

When `EENGINE_SECRET` is configured, export files are encrypted on disk with AES-256-GCM and get the extension `.ndjson.gz.enc` instead of `.ndjson.gz`. EmailEngine decrypts the file when you download it. The key is derived from `EENGINE_SECRET` with PBKDF2-HMAC-SHA256; a file created by an earlier release derived it with scrypt and still downloads wherever scrypt is available, which excludes a host in [FIPS mode](/docs/deployment/fips-mode).

## See Also

- [exportCompleted and exportFailed](/docs/webhooks/exportcompleted) - Knowing when an export finished
- [Continuous processing](/docs/receiving/continuous-processing) - Keeping up with new mail once history is exported
- [Performance tuning](/docs/advanced/performance-tuning) - What a large export costs the instance
- [Export API](/docs/api/post-v-1-account-account-export) - The endpoint reference
