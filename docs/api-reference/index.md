---
title: API Reference Overview
description: Conventions of the EmailEngine REST API - base URL, authentication, requests and responses, errors, pagination, timeouts and idempotency
sidebar_position: 1
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# EmailEngine API Reference

The EmailEngine API is a REST interface for managing email accounts, sending and receiving messages, reading and changing calendars, contacts and tasks, and configuring webhooks. An application that uses it never has to speak IMAP, SMTP, CalDAV or CardDAV itself.

This page describes what every endpoint has in common. Then go to the page of the resource you need:

| Page | Covers |
|------|--------|
| [Accounts API](/docs/api-reference/accounts-api) | Registering accounts, the account object and its states, the state change stream |
| [Messages API](/docs/api-reference/messages-api) | The message object, listing, searching, flags, moves, deletes and uploads |
| [Sending API](/docs/api-reference/sending-api) | Submitting messages, replies, attachments, scheduling, and the outbox |
| [Webhooks API](/docs/api-reference/webhooks-api) | The default webhook target, webhook routes, test deliveries, and queued or failed deliveries |
| [Calendars, Contacts and Tasks](/docs/calendars-contacts) | Events, invitations, free/busy, contacts and tasks (since v2.93.0) |
| [Access Tokens](/docs/api-reference/access-tokens) | Creating, narrowing and revoking the tokens requests are made with |
| [Error Codes](/docs/api-reference/error-codes) | Every HTTP status and `code` value |
| [OpenAPI Specification](/docs/api-reference/openapi-spec) | The machine-readable document, for client generators and API tools |
| [All endpoints](/docs/api/emailengine-api) | The generated reference, with the parameters and schemas of each endpoint |

An AI agent that should work with mailboxes itself connects to the [MCP endpoint](/docs/mcp), which offers a curated set of the same operations as tools.

## Base URL

Every endpoint lives under `/v1` on your EmailEngine instance. The examples on this site use a placeholder host:

```
https://emailengine.example.com/v1
```

A freshly installed instance listens on port 3000, so on the machine you just started it on the same paths are reachable at `http://localhost:3000/v1`.

## Authentication

Every request carries an access token as a bearer token:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

A client that cannot set headers, such as a browser `EventSource`, can send it as the `access_token` query parameter instead. Query strings end up in proxy and server logs, so use the header wherever you can.

To create a token, open **Integrations** > **Access Tokens** in the admin interface, click **Create access token**, and copy the value, which is shown only once. On the command line the same is `emailengine tokens issue -d "My app" -s "api"`.

A token can be bound to one account, narrowed to some operations, and limited by address, request rate or expiry. Give each application its own token with no more than it needs, and keep tokens out of client-side code. [Access Tokens](/docs/api-reference/access-tokens) describes all of this, including how to mint tokens over the API.

## Making Requests

Send request bodies as JSON with `Content-Type: application/json`. Account IDs, message IDs and other values that go into the path have to be URL-encoded.

<Tabs groupId="language">
<TabItem value="curl" label="cURL" default>

```bash
curl https://emailengine.example.com/v1/accounts \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

</TabItem>
<TabItem value="nodejs" label="Node.js">

```javascript
const res = await fetch('https://emailengine.example.com/v1/accounts', {
  headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' }
});

const { accounts } = await res.json();
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

res = requests.get(
    'https://emailengine.example.com/v1/accounts',
    headers={'Authorization': 'Bearer YOUR_ACCESS_TOKEN'}
)

accounts = res.json()['accounts']
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php
$ch = curl_init('https://emailengine.example.com/v1/accounts');
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer YOUR_ACCESS_TOKEN']);

$accounts = json_decode(curl_exec($ch), true)['accounts'];
curl_close($ch);
```

</TabItem>
</Tabs>

### Request headers

| Header | Purpose |
|--------|---------|
| `Authorization` | `Bearer` and the access token |
| `Content-Type` | `application/json` on requests with a body |
| `X-EE-Timeout` | Raises the timeout of this request above `EENGINE_TIMEOUT` (10 seconds by default), in milliseconds. A lower value has no effect. Use it for slow operations on large mailboxes |
| `Idempotency-Key` | On [message submission](/docs/api-reference/sending-api#request-parameters): a repeated request with the same key returns the stored result instead of queueing the message again |

### Response headers

| Header | Meaning |
|--------|---------|
| `X-Request-Id` | The ID of the request, on every response since v2.97.0. The records EmailEngine [logged](/docs/advanced/logging) for the request have it as `req.id`, so store it with a failure you may have to look into |
| `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` | The state of the token's [rate limit](/docs/api-reference/access-tokens#rate-limiting), when it has one. `X-RateLimit-Reset` is in seconds |
| `Retry-After` | Seconds to wait, on a `429` |

## Responses

Every successful request answers `200` with a JSON body; the API does not use 201 or 204. Exceptions are downloads, such as attachments, which answer with the file itself. The body is not wrapped in an envelope: each endpoint returns its own object. Registering an account, for example, answers:

```json
{
  "account": "user123",
  "state": "new"
}
```

New fields are added to responses between releases, so ignore the ones you do not know.

## Error Handling

An error answers with a `4xx` or `5xx` status and a JSON body:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Invalid input",
  "fields": [
    {
      "message": "\"PageSize\" must be less than or equal to 1000",
      "key": "pageSize",
      "path": "pageSize"
    }
  ]
}
```

| Field | Contents |
|-------|----------|
| `statusCode`, `error` | The HTTP status code and its text |
| `message` | The human-readable reason. Show or log this field, not `error` |
| `code` | A machine-readable code, when the failure has one. Branch on it rather than on `message` |
| `fields` | On validation failures, each rejected input |

| Status | Meaning | Retry? |
|--------|---------|--------|
| `400` | The request is wrong, or the mail server refused the operation | No |
| `401` | The token is missing, unknown or expired | No |
| `403` | The token does not allow this operation | No |
| `404` | The account, message, folder or other entity does not exist | No |
| `409` | The entity is not in a state that allows the operation | No |
| `413` | The request body or the message is too large | No |
| `422` | The account's mail server lacks a feature the request needs | No |
| `429` | A rate limit or send limit is used up | After `ttl` seconds |
| `500`, `502` | Unexpected failure, or an unusable answer from the mail server | With backoff |
| `503` | The account is not connected. `code` and `state` say why | With backoff, except `AuthenticationFails` and `NotSyncing` |
| `504` | No answer within the timeout | With backoff, or a higher `X-EE-Timeout` |

[Error Codes](/docs/api-reference/error-codes) lists every `code` and has a [retry function](/docs/api-reference/error-codes#retry-logic) to copy.

## Pagination

Listings take `page` (zero-based, default 0) and `pageSize` (default 20, at most 1000), and wrap their results in counters, with the array named after what is listed:

```json
{
  "total": 523,
  "page": 0,
  "pages": 11,
  "accounts": []
}
```

Not every list is paginated. `GET /v1/account/{account}/mailboxes`, for example, returns the whole folder list as `{ "mailboxes": [] }`.

### Paging through messages

Message listings and searches also return `nextPageCursor` and `prevPageCursor`. Send the value back as `cursor` until it is `null`. Cursors work on every account type, while `page` works only on IMAP accounts:

```javascript
async function* eachMessage(account, path = 'INBOX') {
  const base = `https://emailengine.example.com/v1/account/${encodeURIComponent(account)}/messages`;
  let cursor = null;

  do {
    const query = new URLSearchParams({ path, pageSize: 100 });
    if (cursor) query.set('cursor', cursor);

    const res = await fetch(`${base}?${query}`, {
      headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' }
    });
    if (!res.ok) throw new Error((await res.json()).message);

    const { messages, nextPageCursor } = await res.json();
    yield* messages;
    cursor = nextPageCursor;
  } while (cursor);
}

for await (const message of eachMessage('user@example.com')) {
  console.log(message.id, message.subject);
}
```

:::caution[Paging a mailbox that is changing]
Pages are computed per request, so a message that arrives while you page can shift the rest, and you can see a message twice or miss one. Deduplicate on `id`, and use [webhooks](/docs/webhooks/overview) rather than repeated listings to keep up with new mail.
:::

## Quick Start Example

Subscribe to new mail, register an account, and send a message. Each step is one request:

```javascript
const BASE = 'https://emailengine.example.com/v1';
const TOKEN = 'YOUR_ACCESS_TOKEN';

const api = (path, body) =>
  fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  }).then(res => res.json());

// 1. Subscribe to new mail before it can arrive
await api('/settings', {
  webhooks: 'https://your-app.com/webhook',
  webhooksEnabled: true,
  webhookEvents: ['messageNew']
});

// 2. Register an account. EmailEngine stores it and connects in the background
const { account } = await api('/account', {
  account: 'user@example.com',
  name: 'John Doe',
  imap: {
    host: 'imap.example.com', port: 993, secure: true,
    auth: { user: 'user@example.com', pass: 'password' }
  },
  smtp: {
    host: 'smtp.example.com', port: 465, secure: true,
    auth: { user: 'user@example.com', pass: 'password' }
  }
});

// 3. Send a message
const { messageId } = await api(`/account/${encodeURIComponent(account)}/submit`, {
  to: [{ address: 'recipient@example.com' }],
  subject: 'Hello from EmailEngine',
  text: 'This is a test email sent via the API'
});

// 4. Read the mailbox
const { messages } = await api(`/account/${encodeURIComponent(account)}/messages?path=INBOX&pageSize=10`);
```

Registering an account returns as soon as the account is stored, so the last call answers `503` with the code `NotYetConnected` until EmailEngine has connected to the mail server. Rather than sleeping, subscribe to the [`accountInitialized`](/docs/webhooks/accountinitialized) webhook as well, which is sent once the first sync completes.

## See Also

- [Quick Reference](/docs/reference/quick-reference) - Endpoints, account states and settings on one page
- [Webhooks Overview](/docs/webhooks/overview) - Receiving events instead of polling
- [Message Operations](/docs/receiving/message-operations) - Working with messages, with examples per account type
- [Basic Sending](/docs/sending/basic-sending) - The submit endpoint as a walkthrough
- [Troubleshooting](/docs/troubleshooting) - When requests or accounts fail
