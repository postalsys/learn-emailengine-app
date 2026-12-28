---
title: "exportCompleted"
sidebar_position: 25
description: "Webhook event triggered when a bulk email export job finishes successfully"
---

# exportCompleted

The `exportCompleted` webhook event is triggered when EmailEngine finishes a bulk message export. It carries the export's statistics and the time the file will be deleted, and it means the file is ready for download.

## When This Event is Triggered

The `exportCompleted` event fires once every queued message has been written or skipped and the export file has been closed. The file is then available through the [Download Export API](/docs/api/get-v-1-account-account-export-exportid-download). An export that was cut short by the message or size limit still completes and sends this event; the [export status](/docs/receiving/exporting#progress-fields) then reports `truncated: true`.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL. `null` when the `serviceUrl` setting is empty |
| `account` | string | Yes | Account ID the export belongs to |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `event` | string | Yes | Always `exportCompleted` |
| `data` | object | Yes | Export details (see below) |

### Data Object Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `exportId` | string | Yes | Identifier of the export job |
| `folders` | array | Yes | The `folders` value the export was created with: folder paths or special-use flags. An empty array when none were given, which exports the [default folder set](/docs/receiving/exporting#request-options) |
| `startDate` | string | Yes | ISO 8601 start of the exported date range |
| `endDate` | string | Yes | ISO 8601 end of the exported date range |
| `messagesExported` | number | Yes | Messages written to the export file |
| `messagesSkipped` | number | Yes | Messages that were queued but not written: gone when fetched, or too large for an export with `includeAttachments`, see below |
| `bytesWritten` | number | Yes | Bytes of NDJSON written, before compression |
| `duration` | number | Yes | Milliseconds from the moment the worker picked the job up to completion |
| `expiresAt` | string | Yes | ISO 8601 time after which the export is deleted |

There is no event ID in the body. EmailEngine sends it in the `X-EE-Wh-Event-Id` request header. See [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

:::warning[Download before `expiresAt`]
The export file is deleted when it expires, and cannot be recovered afterwards. Treat this event as the start of a deadline, not only as a completion notice. The retention window is the `exportMaxAge` setting, or the `EENGINE_EXPORT_MAX_AGE` environment variable when the setting is empty, and 24 hours by default. It is counted from completion, so a long-running export gets the full window.
:::

## Example Payload

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T10:24:18.412Z",
  "event": "exportCompleted",
  "data": {
    "exportId": "exp_5f2c9a7be1d04386a2c7f0b9",
    "folders": ["INBOX", "\\Sent"],
    "startDate": "2026-11-15T00:00:00.000Z",
    "endDate": "2026-12-15T00:00:00.000Z",
    "messagesExported": 1495,
    "messagesSkipped": 5,
    "bytesWritten": 104857600,
    "duration": 125000,
    "expiresAt": "2026-12-16T10:24:18.401Z"
  }
}
```

## Field Details

### messagesExported vs messagesSkipped

- **`messagesExported`**: Messages fetched and written to the export file
- **`messagesSkipped`**: Messages that were listed while indexing but not written: the message was deleted or moved between indexing and export, the server answered 404 for it, or EmailEngine could not generate an ID for it. In an export with `includeAttachments`, a message larger than the `exportMaxMessageSize` setting (50 MB by default) is skipped as well, see [Export Limits](/docs/receiving/exporting#export-limits)

A skipped message is dropped, not retried. Transient fetch errors are retried and do not count as skipped; if the retries run out, the export fails instead and sends [`exportFailed`](/docs/webhooks/exportfailed). A folder that disappears mid-export is treated as empty rather than skipped.

A high `messagesSkipped` count on a busy mailbox usually means messages were deleted or moved while the export ran; on an export with attachments it can also mean oversized messages.

### bytesWritten

`bytesWritten` counts the NDJSON lines as written, before gzip compression, so it is larger than the downloaded file. It is the same figure the [export status](/docs/receiving/exporting#progress-fields) reports.

### duration

Time in milliseconds from the worker picking the job up to completion. Queue time before the job started is not included. Use it to estimate completion times for similar exports and to track throughput.

## Handling the Event

Download the file to your own storage, then delete the export so that it does not take up disk space until it expires:

```javascript
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

async function handleExportCompleted(event) {
  const { account, data } = event;

  const exportUrl =
    `https://emailengine.example.com/v1/account/${encodeURIComponent(account)}/export/${data.exportId}`;
  const headers = { Authorization: `Bearer ${process.env.EE_TOKEN}` };

  const response = await fetch(`${exportUrl}/download`, { headers });
  if (!response.ok) {
    throw new Error(`Export download failed with HTTP ${response.status}`);
  }
  await pipeline(response.body, createWriteStream(`${data.exportId}.ndjson.gz`));

  await fetch(exportUrl, { method: 'DELETE', headers });
}
```

Downloading a large export takes longer than a webhook receiver has to answer, so acknowledge the event first and run the download as a background job. See [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

When `EENGINE_SECRET` is set, the export file is stored encrypted on disk and decrypted by EmailEngine as it is downloaded, so the response is a plain gzip-compressed NDJSON file either way. See [Encryption](/docs/receiving/exporting#encryption).

## Related Events

- [exportFailed](/docs/webhooks/exportfailed) - The export stopped on an error

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Configuring the webhook URL and the `webhookEvents` allowlist
- [Exporting Messages](/docs/receiving/exporting) - Creating exports, status fields, limits and retention
- [Download Export API](/docs/api/get-v-1-account-account-export-exportid-download) - Fetching the file this event announces
- [Delete Export API](/docs/api/delete-v-1-account-account-export-exportid) - Removing the export once it has been downloaded
