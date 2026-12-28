---
title: Working with Attachments
sidebar_position: 7
description: "Listing and downloading email attachments, inline images and cid references, attachment metadata, and attachments in webhook payloads"
keywords:
  - email attachments
  - download attachments
  - inline images
  - file attachments
  - attachment handling
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Working with Attachments

Attachments are listed with the message and fetched on demand: a message response carries the metadata of each one, and the bytes come from the [download endpoint](/docs/api/get-v-1-account-account-attachment-attachment). This page covers the metadata, downloading, the inline images an HTML body references, and how attachments reach a webhook payload. Attaching files to an outgoing message is covered in [Basic sending](/docs/sending/basic-sending).

## Attachment Metadata

Message details, folder listings and search results list the attachments of each message in the `attachments` array. A message without attachments has no such array:

```json
{
  "id": "AAAAAgAAAeEBAAAAAQAAAeE",
  "contentType": "application/pdf",
  "filename": "invoice.pdf",
  "encodedSize": 45000,
  "size": 32886,
  "embedded": false,
  "inline": false,
  "encodedInMessage": false
}
```

| Field | Type | Meaning |
|-------|------|---------|
| `id` | string | Attachment identifier. This is the value the download endpoint takes. On IMAP accounts it encodes the message's folder, UID and MIME part, so it changes when the message moves; see [EmailEngine IDs Explained](/docs/receiving/ids-explained#attachment-and-text-identifiers) |
| `contentType` | string | MIME type of the part |
| `filename` | string | Original filename. Absent when the part carries none |
| `encodedSize` | integer | Size as the mail server reports it. On IMAP accounts this is the encoded MIME part, about 4/3 of the file for base64. The Gmail API and MS Graph report the file size here |
| `size` | integer | Size of the file in bytes, as an estimate (since v2.90.0). On IMAP accounts it is computed from `encodedSize` assuming base64 in 76-character lines, and is an upper bound for quoted-printable. MS Graph reports the size of the attachment item, which can be a little larger than the file |
| `embedded` | boolean | The part belongs to the HTML body, usually as an image. On IMAP and Gmail API accounts it is `true` for a part inside `multipart/related`. MS Graph accounts report it only when the message was fetched with its HTML body (`textType=html` or `*`) and the body refers to the part by `cid:` |
| `inline` | boolean | The part is marked `Content-Disposition: inline`, or belongs to the HTML body and carries no disposition. Some mail clients mark ordinary files inline as well |
| `encodedInMessage` | boolean | The part belongs to an enclosed `message/rfc822` attachment rather than the message itself. Not reported for MS Graph accounts |
| `contentId` | string | The `Content-ID` header, angle brackets included, for example `<unique-image-id@localhost>`. `cid:` references in the HTML use the value without the brackets |
| `method` | string | Calendar method (`REQUEST`, `REPLY`, `CANCEL` and so on) for iCalendar attachments |

### List the Files of a Message

An application that shows attachments to a user leaves out the images that are already part of the body. The helpers defined here are reused by the later examples on this page:

```javascript
const fs = require('fs');

const BASE_URL = 'https://emailengine.example.com';
const HEADERS = { Authorization: 'Bearer YOUR_ACCESS_TOKEN' };

async function getMessage(accountId, messageId) {
  const response = await fetch(
    `${BASE_URL}/v1/account/${accountId}/message/${messageId}`,
    { headers: HEADERS }
  );

  if (!response.ok) {
    throw new Error(`Fetching the message failed: ${response.status}`);
  }

  return await response.json();
}

// An image of the HTML body, rather than a file attached to the message
function isBodyImage(attachment) {
  return !!attachment.contentId && (attachment.embedded || attachment.inline);
}

const message = await getMessage('example', 'AAAAAQAAAeE');
const files = (message.attachments || []).filter(attachment => !isBodyImage(attachment));

for (const file of files) {
  console.log(`${file.filename || '(no filename)'} ${file.contentType}, about ${file.size ?? file.encodedSize} bytes`);
}
```

## Downloading Attachments

Download an attachment by its ID:

```bash
curl "https://emailengine.example.com/v1/account/example/attachment/AAAAAgAAAeEBAAAAAQAAAeE" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  --output invoice.pdf
```

The response body is the decoded file. `Content-Type` is the part's MIME type (`application/octet-stream` when the part declares none) and `Content-Disposition` is `attachment` with the original filename; read it from the RFC 5987 encoded `filename*` parameter, which keeps characters outside ASCII. How the file reaches EmailEngine depends on the backend:

| Backend | Download |
|---------|----------|
| IMAP | Streamed as it is read from the mail server. A download stops at 250 MB: anything past that is left out of the response without an error |
| Gmail API, MS Graph | The whole file is fetched from the provider into memory, then sent |

The request timeout (`EENGINE_TIMEOUT`, or the `x-ee-timeout` header) and the mail server decide how long a large download may take. Errors are `404` when the attachment ID does not resolve and `503` when the account's connection is unavailable.

<Tabs groupId="programming-language">
<TabItem value="nodejs" label="Node.js">

```javascript
async function downloadAttachment(accountId, attachmentId, outputPath) {
  const response = await fetch(
    `${BASE_URL}/v1/account/${accountId}/attachment/${attachmentId}`,
    { headers: HEADERS }
  );

  if (!response.ok) {
    throw new Error(`Download failed: ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(outputPath, buffer);

  return {
    path: outputPath,
    size: buffer.length
  };
}

// Download attachment
const result = await downloadAttachment(
  'example',
  'AAAAAgAAAeEBAAAAAQAAAeE',
  './downloads/invoice.pdf'
);

console.log(`Downloaded to ${result.path} (${result.size} bytes)`);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

def download_attachment(account_id, attachment_id, output_path):
    url = f"https://emailengine.example.com/v1/account/{account_id}/attachment/{attachment_id}"
    headers = {"Authorization": "Bearer YOUR_ACCESS_TOKEN"}

    response = requests.get(url, headers=headers)
    response.raise_for_status()

    with open(output_path, 'wb') as f:
        f.write(response.content)

    return {
        'path': output_path,
        'size': len(response.content)
    }

# Download attachment
result = download_attachment(
    'example',
    'AAAAAgAAAeEBAAAAAQAAAeE',
    './downloads/invoice.pdf'
)

print(f"Downloaded to {result['path']} ({result['size']} bytes)")
```

</TabItem>
</Tabs>

### Download All Files of a Message

The filename comes from the sender, so replace everything but plain characters before using it in a path:

```javascript
async function downloadAllFiles(accountId, messageId, outputDir) {
  const message = await getMessage(accountId, messageId);
  const files = (message.attachments || []).filter(attachment => !isBodyImage(attachment));

  fs.mkdirSync(outputDir, { recursive: true });

  for (const [index, file] of files.entries()) {
    const safeName = (file.filename || 'attachment').replace(/[^a-zA-Z0-9.-]/g, '_');
    // The index keeps two attachments of the same name apart
    await downloadAttachment(accountId, file.id, `${outputDir}/${index + 1}-${safeName}`);
  }

  return files.length;
}

const count = await downloadAllFiles('example', 'AAAAAQAAAeE', './downloads/AAAAAQAAAeE');
console.log(`Downloaded ${count} attachments`);
```

### Large Files

`size` is known before any download starts, so check it first when your own pipeline has a limit. Then stream the response instead of buffering it. `fetch` in Node.js returns a web `ReadableStream`, so convert it with `Readable.fromWeb` before piping it into a file:

```javascript
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const MAX_SIZE = 100 * 1024 * 1024;

async function streamAttachment(accountId, attachment, outputPath) {
  const estimatedSize = attachment.size ?? attachment.encodedSize;
  if (estimatedSize > MAX_SIZE) {
    throw new Error(`Attachment is too large: about ${estimatedSize} bytes`);
  }

  const response = await fetch(
    `${BASE_URL}/v1/account/${accountId}/attachment/${attachment.id}`,
    { headers: HEADERS }
  );

  if (!response.ok) {
    throw new Error(`Download failed: ${response.status}`);
  }

  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(outputPath));

  return fs.statSync(outputPath).size;
}
```

An IMAP download is streamed as it is read, so its response has no `Content-Length`; use `size` as the total when you show progress.

## Working with Inline Images

An HTML body refers to an embedded image as `<img src="cid:unique-image-id@localhost">`, and the matching attachment carries `contentId: "<unique-image-id@localhost>"` and `embedded: true`.

If you are going to display the HTML, let EmailEngine do the substitution: `GET /v1/account/{account}/message/{message}?webSafeHtml=true` returns sanitized HTML with every `cid:` reference replaced by a data URI, and `embedAttachedImages=true` does the substitution without the sanitizing. See [Web-safe HTML](/docs/receiving/web-safe-html).

### Save the Images as Files

To keep the images as separate files, download each one and point the HTML at it. The `contentId` value includes the angle brackets and the `cid:` reference does not, so strip them before matching:

```javascript
async function saveHtmlWithImages(accountId, messageId, outputDir) {
  // textType=html adds text.html to the response
  const response = await fetch(
    `${BASE_URL}/v1/account/${accountId}/message/${messageId}?textType=html`,
    { headers: HEADERS }
  );

  if (!response.ok) {
    throw new Error(`Fetching the message failed: ${response.status}`);
  }

  const message = await response.json();
  let html = message.text?.html || '';

  fs.mkdirSync(outputDir, { recursive: true });

  for (const [index, image] of (message.attachments || []).filter(isBodyImage).entries()) {
    const extension = image.contentType.split('/')[1].replace(/[^a-z0-9]/gi, '');
    const filename = `image-${index + 1}.${extension}`;

    await downloadAttachment(accountId, image.id, `${outputDir}/${filename}`);

    const contentId = image.contentId.replace(/^<|>$/g, '');
    html = html.replaceAll(`cid:${contentId}`, filename);
  }

  fs.writeFileSync(`${outputDir}/message.html`, html);
}

await saveHtmlWithImages('example', 'AAAAAQAAAeE', './message');
```

The HTML saved this way is the original markup from the sender. Sanitize it, or start from `webSafeHtml=true&embedAttachedImages=false`, before showing it in a page.

## Attachments in Webhook Payloads

The `messageNew` webhook carries the same `attachments` array as the API, metadata only, unless you turn content inclusion on:

| Setting | Default | Effect |
|---------|---------|--------|
| `notifyAttachments` | `false` | Add a base64 `content` field to every attachment in the payload |
| `notifyAttachmentSize` | unset | With `notifyAttachments` on, skip the content of any attachment whose `encodedSize` is above this many bytes. Unset means no limit |

Inline images follow the same rule as other attachments: an attachment the HTML references by `cid:` carries `content` only when `notifyAttachments` includes it. To render the body without a second request, turn on [`notifyWebSafeHtml`](/docs/receiving/web-safe-html): `text.html` then carries the sanitized HTML with every inline image whose `encodedSize` is up to 2 MB embedded as a data URI.

Anything not included stays reachable by `id` through the download endpoint. The [messageNew reference](/docs/webhooks/messagenew#attachment-options) documents the payload and the related text options.

## See Also

- [Message operations](/docs/receiving/message-operations) - Where the attachment list comes from
- [Web-safe HTML](/docs/receiving/web-safe-html) - Inline images, and when to leave them out
- [messageNew webhook](/docs/webhooks/messagenew#attachment-options) - Attachment content in webhook payloads
- [Basic sending](/docs/sending/basic-sending) - Attaching files to an outgoing message
- [Attachment API](/docs/api/get-v-1-account-account-attachment-attachment) - The endpoint reference
