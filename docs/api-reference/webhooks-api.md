---
title: Webhooks API
description: API endpoints for the default webhook target, webhook routes, test deliveries, and queued or failed webhook deliveries
sidebar_position: 6
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Webhooks API

These endpoints configure where EmailEngine sends events, test the targets, and show the deliveries that are waiting or have failed. How webhooks work, with a receiver to start from, the retry rules, the request headers and the signature, is described in the [Webhooks overview](/docs/webhooks/overview). The events and their payloads are in the [Webhook Events Reference](/docs/reference/webhook-events).

## Endpoints

| Endpoint | Purpose | Permission |
| --- | --- | --- |
| [`POST /v1/settings`](#configure-the-default-webhook) | Set the default webhook, its events and the payload contents | `write` on `settings`; the target and its headers need an unrestricted token |
| [`PUT /v1/webhooks/target`](#changing-the-global-target) | Change the URL of the default webhook | `write` on `webhook-target` |
| [`POST /v1/webhooks/test`](#test-the-default-webhook) | Send a test event to the default webhook or to a route | `write` on `webhook` |
| [`GET /v1/webhookRoutes`](#list-webhook-routes) | List webhook routes | `read` on `webhook` |
| [`GET /v1/webhookRoutes/webhookRoute/{webhookRoute}`](#get-webhook-route) | Read one route | `read` on `webhook` |
| [`POST /v1/webhookRoutes`](#create-webhook-route) | Create a route | `write` on `webhook-routes` |
| [`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](#update-webhook-route) | Change a route | `write` on `webhook-routes` |
| [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](#test-webhook-route) | Send a test event to the route's target | `write` on `webhook-routes` |
| [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](#check-a-route-filter) | Tell whether a route's filter selects an event | `read` on `webhook` |
| [`DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}`](#delete-webhook-route) | Delete a route | `destructive` on `webhook-routes` |
| [`GET /v1/webhooks/queued`](#list-queued-deliveries) | List deliveries that have not been made yet | `read` on `webhook-deliveries` |
| [`GET /v1/webhooks/failed`](#failed-deliveries) | List deliveries that were given up on | `read` on `webhook-deliveries` |
| [`POST /v1/webhooks/failed/{delivery}/retry`](#failed-deliveries) | Queue a failed delivery again | `write` on `webhook-deliveries` |
| [`DELETE /v1/webhooks/failed/{delivery}`](#failed-deliveries) | Remove a failed delivery | `destructive` on `webhook-deliveries` |

The last column applies to an access token with a [permissions record](/docs/api-reference/access-tokens#permissions). A token without one, and not bound to an account, is unrestricted and can call all of them. The queued and failed listings, the retry and the removal also exist for one account, under `/v1/account/{account}/webhooks/`, and a token bound to that account can use those.

An account's own webhook URL is not a separate endpoint: it is the `webhooks` field of the [account](/docs/api/put-v-1-account-account). See [Where an Event Is Delivered](/docs/webhooks/overview#where-an-event-is-delivered) for how the targets combine.

## The Default Webhook

### Configure the Default Webhook {#configure-the-default-webhook}

**Endpoint:** `POST /v1/settings` ([detailed API reference](/docs/api/post-v-1-settings))

| Setting | Type | Description |
|---------|------|-------------|
| `webhooks` | string | Target URL, `http` or `https`. An empty string removes it. A user name and password in the URL are sent as an `Authorization: Basic` header |
| `webhooksEnabled` | boolean | Turns webhook delivery on or off for every target, routes included. Off until set |
| `webhookEvents` | array | Event names to deliver, or `["*"]` for every event. An allowlist: unset or empty delivers nothing |
| `webhooksCustomHeaders` | array | Extra headers for the default webhook, as `{ "key": ..., "value": ... }` objects. See [Custom Request Headers](/docs/webhooks/overview#custom-request-headers-webhookscustomheaders) |

These four decide whether and where events are sent. The settings that decide what a payload holds, such as `notifyText`, `notifyTextSize`, `notifyHeaders` and `notifyAttachments`, the retry settings and `inboxNewOnly` are listed with their defaults in the [settings reference](/docs/configuration/settings#webhooks).

<Tabs groupId="code-examples">
<TabItem value="curl" label="cURL" default>

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhook",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageSent"]
  }'
```

</TabItem>
<TabItem value="nodejs" label="Node.js">

```javascript
const res = await fetch('https://emailengine.example.com/v1/settings', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer YOUR_ACCESS_TOKEN',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    webhooks: 'https://your-app.com/webhook',
    webhooksEnabled: true,
    webhookEvents: ['messageNew', 'messageSent']
  })
});

const { updated } = await res.json();
console.log('Updated settings:', updated);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

response = requests.post(
    'https://emailengine.example.com/v1/settings',
    headers={'Authorization': 'Bearer YOUR_ACCESS_TOKEN'},
    json={
        'webhooks': 'https://your-app.com/webhook',
        'webhooksEnabled': True,
        'webhookEvents': ['messageNew', 'messageSent']
    }
)

print('Updated settings:', response.json()['updated'])
```

</TabItem>
</Tabs>

The response lists the settings that were written:

```json
{
  "updated": ["webhooks", "webhooksEnabled", "webhookEvents"]
}
```

### Changing the Global Target {#changing-the-global-target}

**Endpoint:** `PUT /v1/webhooks/target` (since v2.99.0, [detailed API reference](/docs/api/put-v-1-webhooks-target))

The global target is the URL of the default webhook, the `webhooks` setting. An unrestricted token changes it with [`POST /v1/settings`](/docs/api/post-v-1-settings). A token with a [permissions record](/docs/api-reference/access-tokens#permissions) is refused that key, and uses this endpoint instead:

```bash
curl -X PUT "https://emailengine.example.com/v1/webhooks/target" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "targetUrl": "https://hooks.example.com/emailengine" }'
```

```json
{
  "updated": true,
  "webhooksEnabled": true
}
```

`updated` is `false` when the URL was the target already. `webhooksEnabled` tells whether webhooks are on, which this request does not change. The current target is not returned. The new target receives the events of every account that has no webhook URL of its own, including events already in the queue.

For a restricted token:

- the URL has to be `https` and its host listed in the [`webhookRouteTargetHosts`](/docs/webhooks/webhook-routing#allowed-target-hosts) setting (`TargetHostNotAllowed`), and it cannot be the EmailEngine instance itself (`SelfTarget`)
- the request is refused while custom headers are set for the global target (`CustomHeadersSet`), because they would be sent to the new receiver
- deliveries to the new target follow no redirects and leave out the custom headers of accounts, until an administrator saves the **Configuration > Webhooks** page or an unrestricted token sets the target. The page shows a notice while this is the case

These refusals answer `403` with the code in the body.

### Test the Default Webhook {#test-the-default-webhook}

**Endpoint:** `POST /v1/webhooks/test` (since v2.86.0, [detailed API reference](/docs/api/post-v-1-webhooks-test))

Posts one event to the configured URL, with its custom headers and a valid [signature](/docs/webhooks/overview#verify-webhook-authenticity), and reports whether the receiver accepted it. It works while `webhooksEnabled` is off, so a target can be tested before it is switched on.

| Field | Type | Description |
|-------|------|-------------|
| `event` | string | What to send. The default, `test`, checks the connection and the signature. The name of a webhook event, such as `messageNew`, sends a sample of that event (since v2.97.0) |
| `webhookRoute` | string | Test the target of this [webhook route](#webhook-routes) instead of the default webhook |

```bash
curl -X POST "https://emailengine.example.com/v1/webhooks/test" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "event": "messageNew" }'
```

```json
{
  "target": "global",
  "event": "messageNew",
  "success": true,
  "duration": 182
}
```

A sample holds made-up data with `"test": true` at the top level of the body and the account ID `sample-account`. A failed delivery is reported in the result, not as an error status: `success` is `false`, and `error`, `code` and `statusCode` say why, as far as they are known. A restricted token gets the HTTP status or the error code in `error`, not the full message, because a connection error names the host. Without a target URL the code is `NoWebhookTarget`.

## Webhook Routes {#webhook-routes}

A [webhook route](/docs/webhooks/webhook-routing) sends the events its filter selects to a target of its own, in addition to the default webhook. Routes can be created, changed, tested and deleted over the API since v2.92.0; before that release the API could only read them.

### List Webhook Routes {#list-webhook-routes}

**Endpoint:** `GET /v1/webhookRoutes` ([detailed API reference](/docs/api/get-v-1-webhookroutes))

| Query parameter | Default | Description |
| --- | --- | --- |
| `page` | `0` | Page number, starting from zero |
| `pageSize` | `20` | Entries per page, up to 1000 |
| `query` | none | Only routes whose ID, name, description or target URL contains this text |

A token bound to one account lists only the routes bound to that account.

```bash
curl "https://emailengine.example.com/v1/webhookRoutes" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "webhooks": [
    {
      "id": "AAABgS-UcAYAAAABAA",
      "name": "Send to Slack",
      "description": "Notify Slack on new messages",
      "enabled": true,
      "targetUrl": "https://hooks.example.com/emailengine",
      "customHeaders": [],
      "createdBy": "admin",
      "updatedBy": "admin",
      "created": "2026-12-14T12:31:11.070Z",
      "updated": "2026-12-14T12:40:02.514Z",
      "tcount": 123,
      "webhookErrorFlag": null
    }
  ]
}
```

| Field | Description |
| --- | --- |
| `tcount` | How many deliveries the route has queued |
| `webhookErrorFlag` | The last failed delivery: `event`, `message`, `code`, `statusCode`, `url` and `time`. `null` when there was none, or when a later delivery succeeded. The single-route response leaves the field out in that case |
| `account` | The account the route is bound to. Present only on a bound route (since v2.92.0) |
| `createdBy`, `updatedBy` | The ID of the access token that wrote the route, or `admin` for the admin interface. Absent on routes written before v2.92.0 |
| `targetUrl`, `customHeaders` | A password in the URL and the header values are masked as `******` |

The listing does not carry the filter of a route; read the single route for it.

### Get Webhook Route {#get-webhook-route}

**Endpoint:** `GET /v1/webhookRoutes/webhookRoute/{webhookRoute}` ([detailed API reference](/docs/api/get-v-1-webhookroutes-webhookroute-webhookroute))

```bash
curl "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "id": "AAABgS-UcAYAAAABAA",
  "name": "Invoices to Zapier",
  "description": "Inbox mail with a PDF that mentions an invoice",
  "enabled": true,
  "targetUrl": "https://hooks.zapier.com/hooks/catch/000000/abcdef/",
  "customHeaders": [],
  "createdBy": "ea3873f9234fb3b8b700043373138c730c56fd2f7fa27dbcdc61d4c9c2b2df8d",
  "updatedBy": "ea3873f9234fb3b8b700043373138c730c56fd2f7fa27dbcdc61d4c9c2b2df8d",
  "created": "2026-12-14T12:31:11.070Z",
  "content": {
    "fn": null,
    "map": null
  },
  "v": 1,
  "tcount": 0,
  "filter": {
    "events": ["messageNew"],
    "paths": ["\\Inbox"],
    "conditions": [
      { "field": "data.subject", "op": "contains", "values": ["invoice", "receipt"] },
      { "field": "data.attachments.contentType", "op": "equals", "values": ["application/pdf"] }
    ],
    "fields": ["account", "date", "data.id", "data.subject", "data.from", "data.attachments"]
  }
}
```

The fields are those of the listing, and in addition:

| Field | Description |
| --- | --- |
| `filter` | The route's [event filter](/docs/webhooks/webhook-routing#event-filter) |
| `content` | The scripts of a route that was created before v2.92.0, as source text in `fn` and `map`. Both are `null` on a route with an event filter. Scripts are [deprecated](/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter) and stop running after July 1, 2027 |
| `v` | A counter that grows with every change |

For a token bound to one account, a route that is not bound to that account answers `404`.

### Create Webhook Route {#create-webhook-route}

**Endpoint:** `POST /v1/webhookRoutes` (since v2.92.0, [detailed API reference](/docs/api/post-v-1-webhookroutes))

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "New mail to CRM",
    "targetUrl": "https://hooks.example.com/emailengine",
    "filter": {
      "events": ["messageNew"],
      "paths": ["\\Inbox"],
      "fields": ["account", "data.id", "data.subject", "data.from"]
    },
    "customHeaders": [{ "key": "Authorization", "value": "Bearer receiver-secret" }]
  }'
```

```json
{
  "id": "AAABgS-UcAYAAAABAA",
  "created": true
}
```

| Field | Type | Description |
|-------|------|-------------|
| `name` | string, required | Name of the route |
| `targetUrl` | string, required | Where the route posts its events, `http` or `https` |
| `filter` | object | The [code-free event filter](/docs/webhooks/webhook-routing#event-filter): `events` (required), `accounts`, `paths`, [`conditions`](/docs/webhooks/webhook-routing#conditions), and either `fields` or a [`template`](/docs/webhooks/webhook-routing#json-template) |
| `content` | object | Deprecated, stops running after 2027-07-01. Filter and map scripts, `{ "fn": "...", "map": "..." }`. `fn` is required when `content` is sent. Only an unrestricted token may send it. See [Moving from scripts to the event filter](/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter) |
| `account` | string | Bind the route to one account: it then delivers only that account's events |
| `enabled` | boolean | Default `true` |
| `description` | string | What the route is for |
| `customHeaders` | array | `{ "key", "value" }` pairs added to every delivery of this route |

Send exactly one of `filter` and `content`. Every token except an unrestricted one is held to the rules in [Restricted credentials](/docs/webhooks/webhook-routing#restricted-credentials): no scripts, an `https` target host listed in the `webhookRouteTargetHosts` setting, and a cap on the number of routes.

### Update Webhook Route {#update-webhook-route}

**Endpoint:** `PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}` (since v2.92.0, [detailed API reference](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute))

Send only the fields to change, at least one. `filter` or `content` replaces the route's whole selection, and the two cannot be sent together. `"account": null` removes the binding.

```bash
curl -X PUT "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "enabled": false }'
```

```json
{
  "id": "AAABgS-UcAYAAAABAA",
  "updated": true
}
```

Reading a route masks its secrets, so a client that reads a route and writes it back sends `******` in place of them. A masked value sent back unchanged keeps the stored one; any other masked value is refused with `400`. When a restricted token changes `targetUrl` without sending `customHeaders`, the stored headers are removed.

### Test Webhook Route {#test-webhook-route}

**Endpoint:** `POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test` (since v2.92.0, [detailed API reference](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-test))

Posts one event to the route's target with the route's custom headers, signed like a real delivery. The route does not have to be enabled. Without a body it sends the `test` event as it is, which a service that accepts only its own format, such as a chat webhook, may refuse. With `event` set it sends a sample of that event (since v2.97.0), shaped by the route's `fields` or `template` as a real event would be. The filter is not applied: the sample is sent whether or not the route would select it.

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA/test" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "event": "messageNew" }'
```

A failed delivery is reported in the result, not as an error status:

```json
{
  "target": "route",
  "event": "messageNew",
  "success": false,
  "duration": 812,
  "error": "Unauthorized",
  "statusCode": 401
}
```

The code is `NoWebhookTarget` for a route without a target URL. [`POST /v1/webhooks/test`](#test-the-default-webhook) with `webhookRoute` set sends the same test with the `write` grant on `webhook` instead of `webhook-routes`.

### Check a Route Filter {#check-a-route-filter}

**Endpoint:** `POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check` (since v2.99.0, [detailed API reference](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-check))

Tells whether the stored filter of a route selects an event, without delivering anything. Send `event` to check a sample of that event, from an account the route covers:

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA/check" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "event": "messageNew" }'
```

```json
{
  "enabled": true,
  "webhooksEnabled": true,
  "matches": false,
  "reason": "condition 1 does not hold: data.subject contains \"invoice\""
}
```

Or send `payload`, a whole event as a webhook carries it:

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA/check" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "payload": {
      "event": "messageNew",
      "account": "user123",
      "path": "INBOX",
      "data": {
        "subject": "Your invoice 2041",
        "from": { "address": "billing@example.net" }
      }
    }
  }'
```

An event the filter selects comes back as the `body` the receiver would get, after the route's `fields` or `template`:

```json
{
  "enabled": true,
  "webhooksEnabled": true,
  "matches": true,
  "body": {
    "event": "messageNew",
    "account": "user123",
    "data": {
      "subject": "Your invoice 2041",
      "from": { "address": "billing@example.net" }
    }
  }
}
```

`matches` is about the filter alone. The route delivers only while `enabled` and `webhooksEnabled` are both `true`. A route that runs scripts cannot be checked and answers `400`.

### Delete Webhook Route {#delete-webhook-route}

**Endpoint:** `DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}` (since v2.92.0, [detailed API reference](/docs/api/delete-v-1-webhookroutes-webhookroute-webhookroute))

```bash
curl -X DELETE "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "id": "AAABgS-UcAYAAAABAA",
  "deleted": true
}
```

Deliveries already queued for the route are dropped. A restricted token may delete a route that runs scripts, though it may not change one.

## Webhook Deliveries

A delivery is one event on its way to one target. These endpoints show the ones that have not been made yet and the ones that were given up on. Successful deliveries are not listed here; the admin interface shows them under **System > Queues** when [job retention](/docs/advanced/queue-management#enable-job-retention) is on.

### List Queued Deliveries {#list-queued-deliveries}

**Endpoint:** `GET /v1/webhooks/queued` or, for one account, `GET /v1/account/{account}/webhooks/queued` (since v2.99.0, detailed API reference: [instance](/docs/api/get-v-1-webhooks-queued), [account](/docs/api/get-v-1-account-account-webhooks-queued))

| Query parameter | Default | Description |
| --- | --- | --- |
| `state` | `waiting` | `waiting` for a free worker or a paused queue to resume; `delayed` until a retry is due or a [pause of the target](/docs/webhooks/overview#pauses-for-a-slow-or-busy-receiver) ends; `active`, being sent now |
| `account` | none | Only deliveries of this account. Not on the account endpoint |
| `webhookRoute` | none | Only deliveries of this webhook route |
| `page`, `pageSize` | `0`, `20` | Paging |

```bash
curl "https://emailengine.example.com/v1/webhooks/queued?state=delayed" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "scanLimited": false,
  "deliveries": [
    {
      "id": "1543",
      "event": "messageNew",
      "eventId": "4f0c73e2-ea28-4304-b214-f6bc9118d93d",
      "account": "user123",
      "path": "INBOX",
      "messageId": "<test123@example.com>",
      "route": null,
      "created": "2026-12-26T14:11:20.775Z",
      "attemptsMade": 1,
      "attempts": 10,
      "error": {
        "message": "connect ECONNREFUSED 203.0.113.10:443",
        "code": "ECONNREFUSED",
        "statusCode": null,
        "permanent": false
      },
      "state": "delayed",
      "nextAttempt": "2026-12-26T14:11:25.301Z"
    }
  ]
}
```

| Field | Description |
| --- | --- |
| `route` | The webhook route the delivery is for, with `id` and `name`. `null` for the default webhook or an account's own webhook URL |
| `error` | Why the last attempt failed. `null` when nothing has been attempted yet |
| `nextAttempt` | When a delayed delivery is due. `null` in the other states |
| `scanLimited` | With an account or a route filter only the head of the state is scanned. `true` when the scan stopped before the end, so there may be more matches |

The event payload is not included.

### Failed Deliveries {#failed-deliveries}

**Endpoints:** `GET /v1/webhooks/failed`, `POST /v1/webhooks/failed/{delivery}/retry` and `DELETE /v1/webhooks/failed/{delivery}`, or the same under `/v1/account/{account}/webhooks/failed` for one account (since v2.86.0, detailed API reference: [list](/docs/api/get-v-1-webhooks-failed), [retry](/docs/api/post-v-1-webhooks-failed-delivery-retry), [remove](/docs/api/delete-v-1-webhooks-failed-delivery))

A delivery is listed here once every attempt has failed, or when the failure was final. The listing is the most recent first and has the fields of the queued listing, with `failed`, the time of the last attempt, in place of `state` and `nextAttempt`. `error.permanent` is `true` when a retry could not have helped, such as a destination the egress policy refuses. Use it after a receiver outage to find what to send again:

```bash
curl -X POST "https://emailengine.example.com/v1/webhooks/failed/1543/retry" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "retried": true,
  "id": "1543"
}
```

A retry gets a fresh set of attempts and sends the payload the event was queued with. It goes to the same route or default webhook, at the URL that is configured now, so correct a wrong URL first and then retry. A delivery that is no longer in the failed state answers `409` with the code `NotFailed`.

How many failed deliveries are kept, and for how long, is set with `queueKeepFailed` and `queueKeepFailedAge`; see [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

## See Also

- [Webhooks overview](/docs/webhooks/overview) - Setup, a receiver with signature verification, retries, headers and debugging
- [Webhook routes](/docs/webhooks/webhook-routing) - The event filter, conditions and templates in full
- [Webhook events reference](/docs/reference/webhook-events) - Every event and its payload
- [Access tokens](/docs/api-reference/access-tokens) - Permission groups and account-bound tokens
- [Settings reference](/docs/configuration/settings#webhooks) - Every webhook setting with its default
