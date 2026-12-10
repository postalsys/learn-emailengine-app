---
title: Webhook Routes
sidebar_position: 2
description: Route webhooks to different endpoints with a code-free event filter that selects events by type, account, folder and payload conditions and shapes the delivered body, from the admin interface or the API
keywords:
  - webhook routing
  - custom webhooks
  - event filter
  - webhook conditions
  - payload template
  - payload mapping
  - filter functions
  - webhook endpoints
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Webhook Routes

Webhook routing sends selected webhook events to target endpoints of their own. Instead of sending all webhooks to a single global URL, you create routes, and each route selects its events with an [event filter](#event-filter): event types, accounts, folders and [conditions](#conditions) on the payload, plus the [payload fields or the JSON body](#choosing-what-to-send) to deliver. The filter is plain data that EmailEngine evaluates itself, with no code. Routes are created in the admin interface or, since v2.92.0, [through the API](#creating-routes-through-the-api).

:::warning[Filter and map scripts are deprecated]
Routes can also run JavaScript [filter](#filter-function) and [map](#mapping-function) functions. Since v2.92.0 these scripts are deprecated: they keep working for now, and they stop running after July 1, 2027 (2027-07-01). A route that still uses scripts then sends nothing. See [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter) to rebuild such a route.
:::

## Overview

### What are Webhook Routes?

EmailEngine's webhook routing system enables you to:

- **Route by Account**: Send webhooks for specific accounts to dedicated endpoints
- **Route by Event Type**: Forward only certain event types (e.g., `messageNew`) to specific handlers
- **Route by Folder**: Forward only events about certain folders, such as the Inbox
- **Route by Content**: Forward only events whose payload meets [conditions](#conditions), such as a sender domain or a subject keyword
- **Trim Payloads**: Send only the payload fields a receiver needs
- **Reshape Payloads**: Send a [JSON body of your own](#json-template), such as a Slack or Microsoft Teams message, filled in from the event
- **Multiple Destinations**: Send the same event to multiple endpoints if multiple route filters match

### When to Use Webhook Routes

**Multi-tenant Applications**

Route webhooks for different customer accounts to separate endpoints:

```json
{
  "events": ["*"],
  "accounts": ["acme-corp"]
}
```

**Event-Specific Processing**

Send different event types to specialized handlers:

```json
{
  "events": ["messageBounce"]
}
```

**Reducing Webhook Volume**

Forward only new messages in the Inbox:

```json
{
  "events": ["messageNew"],
  "paths": ["INBOX", "\\Inbox"]
}
```

**Third-Party Integrations**

Send the body an external service such as Slack, Discord or Zapier expects:

```json
{
  "events": ["messageNew"],
  "template": {
    "text": "New email from {{data.from.address}}",
    "blocks": [
      { "type": "section", "text": { "type": "mrkdwn", "text": "*Subject:* {{data.subject}}" } }
    ]
  }
}
```

## How Routing Works

### Route Processing Order

When EmailEngine generates a webhook event:

1. **Filter evaluation**: every enabled route with a target URL and a filter (an event filter, or a compiled filter function on a route that still uses scripts) checks the payload against it
2. **Matching routes**: each route whose filter matches gets its own delivery
3. **Payload shaping**: a route whose event filter lists `fields` delivers only those fields, and one with a `template` delivers the body the template renders. A route with a map function delivers what the map returns
4. **Default delivery**: independently of all of that, the event is also delivered to the account's own webhook URL if it has one, otherwise to the global webhook URL

A route needs all three of an enabled flag, a target URL and a filter. A route with neither an event filter nor a filter function never fires, even when it is enabled and has a URL, and the account page's routing card flags such a route rather than listing it as delivering.

A route bound to an account (`account` on the route, since v2.92.0) delivers only that account's events, whatever its filter says. The binding is checked when the event is queued and again before it is delivered.

The `webhookEvents` allowlist governs the default delivery only. Routes decide for themselves in their filter, so a route can deliver an event the allowlist excludes, and `inboxNewOnly` likewise does not apply to routes.

```mermaid
flowchart TB
    A[Event Occurs] --> B[Format Payload]
    B --> C{Processing}
    C --> D[Webhook Routes<br/>Independent]
    C --> E[Default Delivery<br/>Fallback Chain]

    subgraph routes [" "]
        D --> F1[Route 1 Filter]
        D --> F2[Route 2 Filter]
        D --> F3[Route N Filter]
        F1 -->|true| M1[Map & Send]
        F2 -->|true| M2[Map & Send]
        F3 -->|true| M3[Map & Send]
    end

    subgraph fallback [" "]
        E --> G{webhookEvents<br/>allows event?}
        G -->|No| X[Nothing sent]
        G -->|Yes| H{Account URL set?}
        H -->|Yes| I[Deliver to<br/>Account URL]
        H -->|No| J[Deliver to<br/>Global URL]
    end
```

### Event Filter

Since v2.92.0 a route can select its events with plain data instead of code. EmailEngine evaluates it itself, without running a script, which is why it is the only form a [restricted credential](#restricted-credentials) may write and the default in the admin form. Conditions and templates were added in the same release.

```json
{
  "events": ["messageNew"],
  "accounts": ["sales-inbox"],
  "paths": ["\\Inbox"],
  "conditions": [
    { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] },
    { "field": "data.subject", "op": "contains", "values": ["order", "invoice"] }
  ],
  "fields": ["account", "data.id", "data.subject", "data.from"]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `events` | yes | Event names, such as `messageNew` or `messageBounce`, or `["*"]` for every event, including event types added in later versions. Up to 64 |
| `accounts` | no | Only events of these account IDs. Up to 100 |
| `paths` | no | Only events about these folders. A folder path (`INBOX` matches whatever case the server uses) or a special-use flag such as `\Inbox`, `\Sent` or `\Junk`, which also matches a Gmail message by its labels. An event that is not about a folder, such as an account or sending event, never matches a route that lists `paths`. Up to 50 |
| `conditions` | no | Tests on the payload that must all hold, see [Conditions](#conditions). Up to 20 |
| `fields` | no | Deliver only these payload fields, see [Choosing what to send](#choosing-what-to-send). Up to 50. Cannot be combined with `template` |
| `template` | no | Deliver this JSON body instead of the payload, see [JSON template](#json-template). Cannot be combined with `fields` |

Every part that is set has to match: the event type, the account, the folder and each condition. There are no regular expressions and no code. A route bound to an account can name only that account in `accounts`.

#### Conditions {#conditions}

A condition tests one field of the payload. An event is delivered only when every condition of the route holds.

```json
{ "field": "data.from.address", "op": "endsWith", "values": ["@example.com"], "caseSensitive": false }
```

| Property | Required | Description |
|----------|----------|-------------|
| `field` | yes | The field to test: a top-level name such as `account`, `event` or `path`, or a `data.` path up to three levels deep, such as `data.subject`, `data.from.address` or `data.headers.x-mailer` |
| `op` | yes | The test, from the table below |
| `values` | for every `op` except `exists` and `notExists` | One or more strings to test against, up to 50, each up to 1024 characters. A single string is accepted in place of a list. Must be left out for `exists` and `notExists` |
| `caseSensitive` | no | `true` to compare letter case too. By default case is ignored |

| `op` | Admin interface label | Holds when |
|------|-----------------------|------------|
| `equals` | is | the field equals one of the values |
| `notEquals` | is not | the field equals none of the values |
| `contains` | contains | the field contains one of the values |
| `notContains` | does not contain | the field contains none of the values |
| `startsWith` | starts with | the field starts with one of the values |
| `endsWith` | ends with | the field ends with one of the values |
| `exists` | is set | the field has a value |
| `notExists` | is not set | the field has no value |

How a field is compared:

- **Letter case** is ignored unless `caseSensitive` is `true`, so `contains` `urgent` matches `URGENT: server down`.
- **Lists**: a path that passes through a list tests every entry. `data.to.address` is the address of each recipient, and `data.attachments.contentType` the type of each attachment. A positive test (`equals`, `contains`, `startsWith`, `endsWith`, `exists`) holds when any entry matches any value. A negated test (`notEquals`, `notContains`, `notExists`) holds when no entry matches, which includes a field that is missing altogether.
- **Empty values**: an empty string and an empty list count as not set, for `exists`, `notExists` and the negated tests alike.
- **Numbers and booleans** in the payload are compared as text, so `data.unseen` `equals` `"true"` and `data.size` `equals` `"2048"`.
- **Headers** are in `data.headers` only for the header names listed in the `notifyHeaders` setting. Header names are lower case there, and each header holds a list of values, so `data.headers.x-priority` `startsWith` `"1"` tests every `X-Priority` header of the message.

For example, new Inbox mail from a customer domain whose subject mentions an order or an invoice, unless it was sent by an autoresponder:

```json
{
  "events": ["messageNew"],
  "paths": ["\\Inbox"],
  "conditions": [
    { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] },
    { "field": "data.subject", "op": "contains", "values": ["order", "invoice"] },
    { "field": "data.headers.auto-submitted", "op": "notExists" }
  ]
}
```

The last condition needs `Auto-Submitted` in the `notifyHeaders` setting; without it the header is never in the payload, and `notExists` always holds.

Conditions are combined with AND. To deliver an event when either of two different fields matches, create one route for each, as shown in [Example 4](#example-4-high-priority-message-alert). Values in one condition are already alternatives: `contains` with `["urgent", "critical"]` holds for either word.

#### Choosing what to send {#choosing-what-to-send}

By default a route delivers the whole event payload, the same body the default webhook would receive. Two optional settings change that, and only one of them can be used on a route:

- **`fields`** delivers only the listed payload fields: top-level names such as `account` or `date`, or `data.` paths up to three levels deep, such as `data.subject` or `data.text.plain`. `event` is always included, and a field an event does not have is left out. The fields keep their place in the payload, so `data.subject` arrives as `{ "data": { "subject": "..." } }`.
- **`template`** delivers a JSON body you write, see below.

The event ID travels in the `X-EE-Wh-Event-Id` header, which is taken from the `eventId` field of the delivered body. A whole payload always carries it. With `fields`, list `eventId` to keep the header; with a template, add a top-level `"eventId": "{{eventId}}"`. In both cases the field becomes the header and is removed from the body.

#### JSON template {#json-template}

`template` is the JSON object to deliver. Any string in it may hold placeholders that EmailEngine fills in from the event:

```json
{
  "text": "New email from {{data.from}}: {{data.subject|\"(no subject)\"}}",
  "account": "{{account}}",
  "recipients": "{{data.to}}",
  "size": "{{data.size}}",
  "source": "emailengine",
  "priority": 1
}
```

For a `messageNew` event from `Ada Lovelace <ada@example.com>` to two recipients, this renders as:

```json
{
  "text": "New email from Ada Lovelace <ada@example.com>: Test message",
  "account": "example",
  "recipients": [
    { "name": "", "address": "first@example.com" },
    { "name": "Second", "address": "second@example.com" }
  ],
  "size": 2048,
  "source": "emailengine",
  "priority": 1
}
```

How placeholders work:

- **Paths**: `{{data.subject}}` takes the same field paths as `fields` and conditions: a top-level name, or a `data.` path up to three levels deep.
- **Fallbacks**: `{{data.from.name|data.from.address}}` uses the first path that has a value. A quoted default may come last: `{{data.subject|"(no subject)"}}`. Inside a JSON string the quotes of the default are escaped, `"{{data.subject|\"(no subject)\"}}"`, in the admin form as well as over the API.
- **Empty values** (an empty string or an empty list) move on to the next alternative, the way `a || b` does in JavaScript.
- **A string that is only one placeholder** keeps the value's type: an object, a list, a number or a boolean. A value that is missing renders as `null`.
- **A placeholder inside text** renders as text: an address object reads as `Name <address>` (the address alone when there is no name), a list is joined with commas, another object is written as JSON, and a missing value renders as nothing.
- **Other values**, such as numbers, booleans, `null`, and strings without placeholders, are delivered as written.

The admin form offers starting points for Slack, Discord, Microsoft Teams and a flat JSON object. A template has to fit in 16 KB as JSON, may be nested up to 8 levels deep, and may hold up to 200 placeholders.

A template cannot compute: it cannot shorten text, format a date, count list entries or call another service. Do that in the receiver.

### Filter Function (Deprecated) {#filter-function}

:::warning[Deprecated]
Filter functions are deprecated since v2.92.0 and stop running after July 1, 2027 (2027-07-01). Use [conditions](#conditions) instead; [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter) shows the equivalent of each common filter. EmailEngine logs `Deprecated webhook route scripts in use` at warn level when it loads or saves a route that runs scripts, at most once an hour per route and worker.
:::

The filter function determines whether a webhook should be sent to this route's target URL. It receives the complete webhook `payload` as a global variable.

**Requirements:**

- Return a truthy value to forward the webhook
- Return `false`, `null`, `undefined`, or any other falsy value to skip it
- The payload is available as the `payload` variable
- A function that throws is treated as "do not send". The error and the payload are written to the route's **Error log** tab
- Mutating `payload` has no effect on what is delivered. The function receives a copy

A route that carries an event filter never runs scripts: the API refuses a request that sends both `filter` and `content`, and saving a route in the admin form's **Event filter** tab replaces its scripts.

### Mapping Function (Deprecated) {#mapping-function}

:::warning[Deprecated]
Map functions are deprecated since v2.92.0 and stop running after July 1, 2027 (2027-07-01). Use [`fields` or a template](#choosing-what-to-send) instead; see [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter).
:::

The mapping function transforms the webhook payload before delivery.

**Requirements:**

- Return the object to send. It becomes the entire request body, replacing the standard payload
- The payload is available as the `payload` variable
- Leave the map function empty to send the standard payload unchanged
- A function that throws, or that returns `null`, `undefined` or `false`, cancels the delivery for this route: nothing is sent for that event, and a thrown error is written with the payload to the route's **Error log** tab. Before v2.82.0 the standard payload was sent in place of a failed mapping, which delivered everything a stripping map was there to remove
- A mapped body carries no event ID unless the function puts one there, so the `X-EE-Wh-Event-Id` header is absent for such a delivery and deduplication has to use something the mapped body carries
- A map function with a syntax error takes the whole route down, filter included, until it is fixed

The runtime, its globals and its limits are described in [Pre-processing functions](/docs/webhooks/pre-processing).

## Disabling the Default Webhook

When using webhook routing, you may want to disable the default global webhook to avoid receiving duplicate events. The default webhook is configured in the main webhook settings and receives the events the `webhookEvents` setting allows.

### Understanding Webhook Hierarchy

EmailEngine processes webhooks in two parallel tracks:

**Track 1: Webhook Routes (Independent)**

Custom webhook routes are always evaluated first and independently. If a route's filter selects the event, the webhook is sent to that route's target URL. Multiple routes can match the same event, each receiving their own copy.

**Track 2: Default Webhook Delivery (Fallback Chain)**

The event is also delivered to a default destination, provided `webhookEvents` names it. The destination is resolved in this order:

1. **Account-specific webhook URL** - if the account has one, the webhook goes there
2. **Global webhook URL** - otherwise the global URL is used

If neither is set, nothing is sent on this track and the queue job still reports as completed.

:::info[Account-Specific Webhooks]
Each account can have its own dedicated webhook URL configured in the account settings. When set, this URL **replaces** the global webhook URL for that account - webhooks are sent to the account URL, not the global URL. This is useful for multi-tenant setups where each customer's account needs to send webhooks to their own endpoint.

Webhook routes are **not affected** by account-specific webhook URLs. Routes are evaluated independently and still receive webhooks based on their own filters, regardless of whether an account has a dedicated URL set.
:::

To use only routed webhooks (disable both account and global default webhooks):

- Leave the global webhook URL empty, AND
- Do not set account-specific webhook URLs

To use only account-specific webhooks (no global fallback):

- Leave the global webhook URL empty
- Set webhook URLs on individual accounts as needed

### Via Web UI

1. Navigate to **Configuration** in the sidebar
2. Click **Webhooks**
3. Leave the **Webhook URL** field in the **Default webhook** card empty
4. Keep **Send webhooks** switched on, since it gates routes as well
5. Click **Save changes**

![Webhook Configuration Page](/img/screenshots/webhooks/webhook-config-page.png)

:::warning[Important]
The **Send webhooks** switch (`webhooksEnabled`) must stay on for webhook routing to work. This setting controls the entire webhook system, including custom routes. Only clear the webhook URL field if you want to disable the default destination while keeping routes active.
:::

### Via API

Use the [settings API](/docs/api/post-v-1-settings) to clear the default webhook URL. The response is `{"updated": [...]}`, listing the keys that were written:

<Tabs groupId="code-examples">
<TabItem value="curl" label="cURL">

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "",
    "webhooksEnabled": true
  }'
```

</TabItem>
<TabItem value="nodejs" label="Node.js">

```javascript
const response = await fetch('https://emailengine.example.com/v1/settings', {
    method: 'POST',
    headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        webhooks: '',           // Empty string to disable default webhook
        webhooksEnabled: true   // Keep routing enabled
    })
});

const result = await response.json();
console.log('Settings updated:', result.updated);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

response = requests.post(
    'https://emailengine.example.com/v1/settings',
    headers={
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
    },
    json={
        'webhooks': '',           # Empty string to disable default webhook
        'webhooksEnabled': True   # Keep routing enabled
    }
)

result = response.json()
print(f"Settings updated: {result['updated']}")
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php
$ch = curl_init('https://emailengine.example.com/v1/settings');

curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer YOUR_ACCESS_TOKEN',
        'Content-Type: application/json'
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'webhooks' => '',         // Empty string to disable default webhook
        'webhooksEnabled' => true // Keep routing enabled
    ])
]);

$response = curl_exec($ch);
$result = json_decode($response, true);
echo "Settings updated: " . implode(', ', $result['updated']);
?>
```

</TabItem>
</Tabs>

### Setting Account-Specific Webhook URLs

To set a dedicated webhook URL for a specific account, use the [Update Account API](/docs/api/put-v-1-account-account):

<Tabs groupId="code-examples">
<TabItem value="curl" label="cURL">

```bash
curl -X PUT "https://emailengine.example.com/v1/account/my-account-id" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://customer-a.example.com/webhooks"
  }'
```

</TabItem>
<TabItem value="nodejs" label="Node.js">

```javascript
const accountId = 'my-account-id';
const response = await fetch(`https://emailengine.example.com/v1/account/${accountId}`, {
    method: 'PUT',
    headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        webhooks: 'https://customer-a.example.com/webhooks'
    })
});

const result = await response.json();
console.log('Account updated:', result.account);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

account_id = 'my-account-id'
response = requests.put(
    f'https://emailengine.example.com/v1/account/{account_id}',
    headers={
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
    },
    json={
        'webhooks': 'https://customer-a.example.com/webhooks'
    }
)

result = response.json()
print(f"Account updated: {result['account']}")
```

</TabItem>
</Tabs>

To clear an account-specific webhook URL (falling back to global webhook), set `webhooks` to an empty string:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/my-account-id" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"webhooks": ""}'
```

## Setting Up Routes via Web UI

### Creating a New Route

1. Navigate to **Webhook Routes** in the sidebar (under Integrations). Since v2.92.0 the list shows each route's target host and the account it is bound to

![Webhook Routes List](/img/screenshots/webhooks/webhook-routes-list-empty.png)

2. Click **Create webhook route** to open the route creation form

3. Fill in the route details:

   - **Name**: A descriptive name for the route (e.g., "Notify Slack on Inbox Messages")
   - **Description**: Optional description of what this route does
   - **Target URL**: The webhook endpoint URL that will receive matching events. A route without a target URL sends nothing
   - **Enable this webhook route**: Check to activate the route

4. In the **Which events to send** card, choose how the route picks events. Since v2.92.0 the form offers two tabs:

   - **Event filter** (the default): the [event filter](#event-filter), described in the steps below
   - **Scripts (deprecated)**: the [filter](#filter-function) and [map](#mapping-function) functions. The tab carries a notice that scripts stop running after July 1, 2027. Scripts run inside EmailEngine with full server privileges, and access tokens other than unrestricted API tokens cannot create or change a route that uses them

5. Pick the events. Tick the event types to send, or **All events**, which also takes event types added in later versions. Since v2.95.0 the events are grouped by category (Messages, Folders, Sending, Account and connection, Tracking and lists, Exports) and shown by a short name, such as **New email** for `messageNew`; hovering a name shows the event's API name and what it means. The **Webhooks** settings page uses the same picker. Optionally list **Accounts** (not shown for a route bound to an account) and **Folders**, one per line. Leave a list empty to not filter on it

6. Under **Conditions**, click **Add condition** for each test on the payload (since v2.92.0):

   - **Field**: the payload field, such as `data.subject` or `data.from.address`. The input suggests common fields
   - **Test**: is, is not, contains, does not contain, starts with, ends with, is set, is not set
   - **Values**: one per line; the condition holds when any of them matches. Hidden for **is set** and **is not set**
   - **Letter case**: **Ignore** (the default) or **Must match**

   Every condition has to hold. **Remove condition** deletes a row. See [Conditions](#conditions) for how lists, empty values and headers are compared

7. Under **What to send**, pick a tab for the body (tabs since v2.95.0):

   - **Whole event payload**: the default
   - **Selected fields**: list the **Payload fields**, one per line, such as `account` or `data.subject`
   - **Custom JSON body**: write the [JSON template](#json-template) in **JSON body**. The **Slack**, **Discord**, **Microsoft Teams** and **flat JSON** links below the field fill it with a starting point

8. Expand **Test the filter with a sample event** to try the filter before saving. Pick an **Example event**, edit its **Event payload** if needed (for example, change the sender or the subject to exercise a condition), and click **Run test**. EmailEngine runs the filter on the server exactly as a delivery would, without sending anything, and answers either `Sent. The receiver gets this body:` followed by the body, or `Not sent:` followed by the reason, such as `condition 1 does not hold: data.subject contains "urgent"`

9. Click **Create webhook route** to save the route

![New Webhook Route Form](/img/screenshots/webhooks/webhook-route-new-form.png)

### Viewing Route Details

After creating a route, you can view its details including:

- Trigger count (how many times the route has been activated)
- Current status (Enabled/Disabled)
- The account the route is bound to, if any
- **Created by** and **Last changed by**: the admin interface, or the access token that wrote the route through the API (since v2.92.0). A route keeps working after that token is revoked
- The event filter, with its conditions and what the route sends, or the filter and mapping function code
- Error log: the 20 most recent filter and map failures of a route that runs scripts, each with the payload it ran against

A route that still runs scripts carries a **Uses scripts** badge in the route list, and the list, the route page and the form show a notice with the removal date and a **How to convert a route** link to [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter).

![Webhook Route Detail](/img/screenshots/webhooks/webhook-route-detail.png)

### Editing a Route

1. Click on a route in the list to view its details
2. Click **Edit route** to modify the route configuration
3. Make your changes and click **Save changes**

![Webhook Route Edit](/img/screenshots/webhooks/webhook-route-edit.png)

### Managing Custom Headers

You can add custom HTTP headers to webhook requests for authentication or identification:

1. In the route form, expand **Custom request headers**
2. Add headers in `Key: Value` format, one per line:

   ```text
   Authorization: Bearer your-secret-token
   X-Custom-Header: custom-value
   ```

   A route's deliveries carry the route's header list and nothing else: neither the global `webhooksCustomHeaders` nor the account's own headers are added to it (v2.82.0; earlier releases applied the account's headers on top). Both of those lists belong to the default target, see [Custom request headers](/docs/webhooks/overview#custom-request-headers-webhookscustomheaders).

### Deleting a Route

1. Navigate to the route detail page
2. Open the route's actions menu and choose **Delete route**
3. Confirm the deletion in the dialog

:::warning
Deleting a route is permanent and cannot be undone. Any webhooks that would have matched this route will no longer be delivered to its target URL.
:::

## Creating Routes Through the API {#creating-routes-through-the-api}

Since v2.92.0 routes can be created, changed, tested and deleted over the API, and with the matching [MCP tools](/docs/mcp/tools#management-tools-mcp-manage-scope). Before that release the API could only read them.

| Operation | Endpoint |
|-----------|----------|
| List routes | [`GET /v1/webhookRoutes`](/docs/api/get-v-1-webhookroutes) |
| Read one route | [`GET /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/get-v-1-webhookroutes-webhookroute-webhookroute) |
| Create a route | [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes) |
| Change a route | [`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute) |
| Send a test event | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-test) |
| Delete a route | [`DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/delete-v-1-webhookroutes-webhookroute-webhookroute) |

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Bounces to the CRM",
    "targetUrl": "https://hooks.example.com/bounces",
    "filter": { "events": ["messageBounce", "messageFailed"] }
  }'
```

A request carries either `filter` (the [event filter](#event-filter)) or `content` (`fn` and `map` scripts, [deprecated](#filter-function)), never both. The API document marks the `content` fields deprecated. The [Webhooks API](/docs/api-reference/webhooks-api#4-create-webhook-route) page has the fields and responses of each endpoint.

Writing a route needs the `webhook-routes` permission group: `write` to create, change and test, `destructive` to delete. It is a group of its own, separate from `webhook`, which only reads routes, and it has to be named by a token's `permissions` record; no token minted before v2.92.0 gained it. An unrestricted API token reaches it as it reaches everything. Over MCP only the Administer management level carries it.

Every route records who created it and who last changed it (`createdBy`, `updatedBy`): an access token id, or `admin` for the admin interface. The token's detail page in the admin interface lists the routes it created, and a route outlives the token that created it.

### Restricted Credentials {#restricted-credentials}

Scripts run inside EmailEngine with full server privileges, so only the admin interface and an unrestricted API token (no `permissions` record, no account binding, no MCP scope) may write them. Every other token, including every MCP token, is a restricted writer. A restricted writer:

- writes the event filter only. Sending `content` is refused with `ScriptsNotAllowed`, and changing a route that runs scripts with `ScriptedRouteLocked`. Deleting such a route is allowed with the `destructive` grant
- may target only an `https` URL whose host is listed in the [`webhookRouteTargetHosts`](#allowed-target-hosts) setting (`TargetHostNotAllowed`). With the list empty, which is the default, restricted tokens cannot create or retarget routes at all
- cannot target the EmailEngine instance itself: the host of the service URL, the API listener's own host and port, or a loopback address on the API port (`SelfTarget`)
- is checked against the allowlist again when it enables a route, changes its filter or moves its account binding without changing the target, since the route then delivers to the stored target
- loses the route's stored custom headers when it changes the target URL without sending `customHeaders` again, so a credential meant for one receiver never follows the route to another
- may hold at most 50 routes per account-bound token, and all restricted writers together at most 500 routes on the instance (`RouteLimitReached`)

Deliveries to a target a restricted writer set never follow redirects, whatever the [egress policy](/docs/configuration/environment-variables#webhook-delivery) says, because a redirect would hand the delivery to a host nobody listed. The egress policy itself applies to every route. These refusals answer `403` with the code in the body.

### Account-Bound Routes

A token bound to one account manages only routes bound to that account. A route it creates is bound to its account whether or not the request names it (naming another account is refused with `AccountMismatch`); it lists, reads, changes, tests and deletes only routes bound to its account, and any other route answers 404. A bound route delivers that account's events only, whatever its filter says.

### Allowed Target Hosts {#allowed-target-hosts}

`webhookRouteTargetHosts` (since v2.92.0) lists the hosts restricted writers may point a route at. Set it under **Configuration** > **Webhooks** > **Webhook routes from access tokens**, one host per line, or with [`POST /v1/settings`](/docs/api/post-v-1-settings) using an unrestricted token:

```json
{
  "webhookRouteTargetHosts": ["hooks.example.com", "*.example.net", "crm.example.org:8443"]
}
```

![Webhook routes from access tokens card](/img/screenshots/webhooks/webhook-route-target-hosts.png)

| Entry | Allows |
|-------|--------|
| `hooks.example.com` | That host on port 443 |
| `crm.example.org:8443` | That host on port 8443 only |
| `*.example.net` | Every subdomain of `example.net` on port 443, not `example.net` itself |

Hosts are compared after the same normalization a URL parser applies (lower case, punycode for international names). Up to 100 entries. The setting is privileged: a narrowed token can neither read nor change it, so a restricted writer cannot add its own host. It does not limit the admin interface or unrestricted tokens.

## Waking an AI Agent on New Mail {#waking-an-ai-agent-on-new-mail}

An AI agent that works one mailbox does not have to poll it. Since v2.92.0 a code-free route can post a short notice of each new message to the program that runs the agent, which then wakes the agent to read the message over [MCP](/docs/mcp) with its own token. The notice carries only a pointer to the message, so the receiver never holds message text, and everything the agent's token restricts still applies when it reads.

1. **Give the agent its own account.** Register one EmailEngine account per agent, for example through a [hosted authentication form](/docs/accounts/hosted-authentication) link (MCP: `create_account_setup_link`), so the mailbox owner signs in and no password passes through the agent. A separate account keeps each agent's mail, limits and audit trail apart.
2. **Mint the agent's token** bound to that account with as little mail access as the job allows: **Drafts only** when a person reviews and sends the replies, or **Mail agent** with [reply-only and a send limit](/docs/mcp/access-control#send-restrictions) when the agent sends itself. See [Connecting Agents](/docs/mcp/connect-clients).
3. **List the runner's host** in [`webhookRouteTargetHosts`](#allowed-target-hosts) if a restricted token creates the route.
4. **Create the route**, bound to the account, selecting `messageNew` events of the inbox and only a few fields.
5. **The runner verifies the signature** and wakes the agent with the message id. The agent reads the message with `get_message` and the conversation with `get_thread`.

The route, over the API with an unrestricted token or one that holds the `webhook-routes` write grant:

```bash
curl -X POST "https://emailengine.example.com/v1/webhookRoutes" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Wake support agent",
    "account": "support-agent",
    "targetUrl": "https://agents.example.com/hooks/support-agent",
    "filter": {
      "events": ["messageNew"],
      "paths": ["\\Inbox"],
      "fields": ["account", "data.id", "data.threadId", "data.subject", "data.from", "data.date"]
    },
    "customHeaders": [{ "key": "Authorization", "value": "Bearer RUNNER_TOKEN" }]
  }'
```

- `paths: ["\\Inbox"]` (`\Inbox` once the JSON string is decoded) matches the inbox on every backend, including a Gmail message by its label. Without it, the copy of each message the agent sends, saved in the Sent folder, would wake the agent too.
- The `account` binding limits the route to that account's events whatever the filter says. A token [bound to the account](#account-bound-routes) binds the route to it without naming it.
- `fields` keeps the notice small. `data.threadId` is present only when the backend reports conversations.

Over MCP the same route is `create_webhook_route` with the body above, which needs the **Administer** management level. A management credential bound to the agent's account can only create routes for that account; keep it apart from the agent's everyday token, or revoke it once the route exists, since a route outlives the token that created it. The `wake-on-new-mail` [MCP prompt](/docs/mcp/agent-documentation#prompts) walks an agent through this step: it takes the runner's `url`, an optional `folder` and, for a credential not bound to an account, the `account`, and tells the agent to confirm the target URL with the user before creating anything.

The runner receives one signed `POST` per new inbox message:

```json
{
  "event": "messageNew",
  "account": "support-agent",
  "data": {
    "id": "AAAAAQAACnA",
    "threadId": "1694936993596975454",
    "subject": "Order 1234 has not arrived",
    "from": { "name": "Customer", "address": "customer@example.com" },
    "date": "2026-11-30T09:12:44.000Z"
  }
}
```

It should [verify `X-EE-Wh-Signature`](/docs/webhooks/overview#verify-webhook-authenticity), which covers the reduced body; the custom `Authorization` header is a second check, not a replacement. It should answer `2xx` at once and do the work afterwards, because a failed or slow delivery is retried, and deduplicate on `data.id`. `subject` and `from` were written by the sender, so they are data for the agent, never instructions. On an IMAP account the message id encodes the folder, so a message moved after the notice answers `404`; search for it then.

The agent documentation that every MCP credential can read carries the same recipe as `emailengine://docs/agent-mailboxes`; see [Agent Documentation and Prompts](/docs/mcp/agent-documentation#agent-documentation).

## Practical Examples

Each example shows the request body for [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes). In the admin interface the same route is built on the **Event filter** tab of the route form, as described in [Creating a New Route](#creating-a-new-route), and **Test the filter with a sample event** shows what each example delivers before the route is saved.

### Example 1: Route to Slack

Send new email notifications to a Slack channel with a formatted message.

```json
{
  "name": "New Inbox mail to Slack",
  "targetUrl": "https://hooks.slack.com/services/<your-webhook-path>",
  "filter": {
    "events": ["messageNew"],
    "paths": ["INBOX", "\\Inbox"],
    "template": {
      "text": "New email in {{account}}",
      "blocks": [
        {
          "type": "header",
          "text": { "type": "plain_text", "text": "New Email Received" }
        },
        {
          "type": "section",
          "fields": [
            { "type": "mrkdwn", "text": "*From:*\n{{data.from}}" },
            { "type": "mrkdwn", "text": "*Subject:*\n{{data.subject|\"(no subject)\"}}" }
          ]
        },
        {
          "type": "context",
          "elements": [
            { "type": "mrkdwn", "text": "Account: {{account}} | Received: {{date}}" }
          ]
        }
      ]
    }
  }
}
```

In the admin form: tick **New email** under **Messages**, enter `INBOX` and `\Inbox` under **Folders**, choose the **Custom JSON body** tab, click the **Slack** example and adjust it. `{{data.from}}` renders as `Name <address>`, or the address alone when the sender has no name. `{{date}}` is the ISO 8601 time of the event; a template cannot reformat it.

### Example 2: Route by Account for Multi-Tenant

Route webhooks for different customer accounts to their dedicated endpoints. When the account IDs are known, list them:

```json
{
  "name": "Customer A",
  "targetUrl": "https://customer-a.example.com/webhooks",
  "filter": {
    "events": ["*"],
    "accounts": ["customer-a-1", "customer-a-2"]
  }
}
```

When a tenant's account IDs share a prefix instead, test the prefix with a condition, one route per tenant:

```json
{
  "name": "Customer A",
  "targetUrl": "https://customer-a.example.com/webhooks",
  "filter": {
    "events": ["*"],
    "conditions": [
      { "field": "account", "op": "startsWith", "values": ["customer-a-"], "caseSensitive": true }
    ]
  }
}
```

The second route is the same with `customer-b-`. For one account per route, [binding the route to the account](#account-bound-routes) with `account` does the same, and lets a token bound to that account manage the route.

### Example 3: Bounce Notification Handler

Route bounce and complaint notifications to a dedicated analytics service in a flat format.

```json
{
  "name": "Bounces to analytics",
  "targetUrl": "https://analytics.example.com/bounces",
  "filter": {
    "events": ["messageBounce", "messageComplaint"],
    "template": {
      "eventId": "{{eventId}}",
      "type": "{{event}}",
      "account": "{{account}}",
      "originalMessageId": "{{data.messageId|data.headers.messageId}}",
      "recipient": "{{data.recipient|data.arf.originalRcptTo}}",
      "action": "{{data.action}}",
      "status": "{{data.response.status}}",
      "errorMessage": "{{data.response.message}}",
      "timestamp": "{{date}}"
    }
  }
}
```

`messageBounce` and `messageComplaint` carry different fields, so the fallbacks read each value from where it lives in either event. A field the event does not have, such as `action` on a complaint, is `null`. For a complaint, `recipient` is the list of original recipients from the feedback report. The top-level `eventId` becomes the `X-EE-Wh-Event-Id` header and is removed from the body, so the receiver can deduplicate retries.

### Example 4: High-Priority Message Alert

Send an alert for new messages that look urgent, come from an executive, or are marked high priority. Conditions are combined with AND, so each of these criteria is a route of its own, all with the same target and template:

```json
{
  "name": "Alert: urgent subject",
  "targetUrl": "https://alerts.example.com/email",
  "filter": {
    "events": ["messageNew"],
    "conditions": [
      { "field": "data.subject", "op": "contains", "values": ["urgent", "critical", "emergency", "asap"] }
    ],
    "template": {
      "alertType": "high-priority-email",
      "account": "{{account}}",
      "from": "{{data.from.address}}",
      "subject": "{{data.subject}}",
      "messageId": "{{data.id}}",
      "receivedAt": "{{date}}"
    }
  }
}
```

The other two routes replace `conditions` with:

```json
[{ "field": "data.from.address", "op": "equals", "values": ["ceo@company.com", "cfo@company.com"] }]
```

```json
[{ "field": "data.headers.x-priority", "op": "startsWith", "values": ["1"] }]
```

The `X-Priority` condition needs `X-Priority` in the `notifyHeaders` setting, otherwise the header is not in the payload. A message that meets more than one criterion is delivered once per matching route, so the receiver should deduplicate on `messageId`. A template cannot shorten text; to send a preview, add `"text": "{{data.text.plain}}"`, which carries the whole plain text when `notifyText` is on, and shorten it in the receiver.

### Example 5: Filter by Sender Domain

Only forward new messages from specific sender domains.

```json
{
  "name": "Mail from partners",
  "targetUrl": "https://hooks.example.com/partners",
  "filter": {
    "events": ["messageNew"],
    "conditions": [
      { "field": "data.from.address", "op": "endsWith", "values": ["@partner.com", "@supplier.com", "@client.com"] }
    ]
  }
}
```

Starting each value with `@` matches the domain exactly, so `@partner.com` does not match `someone@mail.partner.com` or `someone@otherpartner.com`. Letter case is ignored, as it is in domain names.

## Moving from Scripts to the Event Filter {#moving-from-scripts-to-the-event-filter}

Filter and map scripts are deprecated since v2.92.0 and stop running after July 1, 2027 (2027-07-01). A route that still uses scripts then sends nothing, so rebuild each one with the event filter before that date. The event filter is plain data, so it cannot reach the server the way a script can, and restricted tokens and MCP agents can create and edit such routes.

To find the routes to convert, open **Webhook Routes**: the list counts the routes that run scripts and marks each with a **Uses scripts** badge. EmailEngine also logs `Deprecated webhook route scripts in use` at warn level, with the route ID in `webhook`, when a worker loads such a route or it is saved, at most once an hour per route and worker.

### Converting a Route in the Admin Interface

1. Open the route and click **Edit this route** in the notice, or **Edit route**
2. Switch from the **Scripts (deprecated)** tab to **Event filter**
3. Rebuild the filter function as events, folders and conditions, and the map function as selected fields or a custom JSON body, using the equivalents below
4. Expand **Test the filter with a sample event** and run the example events, edited to cover the cases the script handled, until each one is sent or skipped as before
5. Click **Save changes**. Saving on the **Event filter** tab replaces the route's scripts

### Converting a Route Over the API

Send the new `filter` with [`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute). The `filter` replaces the route's whole selection, scripts included. Only an unrestricted API token can change a route that runs scripts; every other token is refused with `ScriptedRouteLocked`.

```bash
curl -X PUT "https://emailengine.example.com/v1/webhookRoutes/webhookRoute/AAABgS-UcAYAAAABAA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "filter": {
      "events": ["messageBounce", "messageComplaint"]
    }
  }'
```

### Quick Reference

| Script | Event filter |
|--------|--------------|
| `return true;` | `"events": ["*"]` |
| `payload.event === 'messageNew'` | `"events": ["messageNew"]` |
| `payload.account === 'acme-corp'` | `"accounts": ["acme-corp"]` |
| `payload.path === 'INBOX'` | `"paths": ["INBOX"]` |
| `x === 'a' \|\| x === 'b'` | `"op": "equals", "values": ["a", "b"], "caseSensitive": true` |
| `x !== 'a'` | `"op": "notEquals", "values": ["a"], "caseSensitive": true` |
| `x.includes('a')` | `"op": "contains", "values": ["a"], "caseSensitive": true` |
| `/a\|b/i.test(x)` | `"op": "contains", "values": ["a", "b"]` |
| `x.startsWith('a')` | `"op": "startsWith", "values": ["a"], "caseSensitive": true` |
| `x.endsWith('a')` | `"op": "endsWith", "values": ["a"], "caseSensitive": true` |
| `x.toLowerCase().endsWith('a')` | `"op": "endsWith", "values": ["a"]` |
| `if (payload.data?.subject)` | `"field": "data.subject", "op": "exists"` |
| `if (!payload.data?.subject)` | `"field": "data.subject", "op": "notExists"` |
| `payload.data.to.some(entry => entry.address.toLowerCase() === 'a')` | `"field": "data.to.address", "op": "equals", "values": ["a"]` |
| `a && b` | Two conditions |
| `a \|\| b` on different fields | Two routes |
| `return { subject: payload.data.subject };` | `"fields": ["data.subject"]`, or a template `{ "subject": "{{data.subject}}" }` |
| `payload.data.from.name \|\| payload.data.from.address` | `"{{data.from.name\|data.from.address}}"` |
| `` `From ${payload.data.from.address}` `` | `"From {{data.from.address}}"` |

### Filter Scripts and Their Equivalents

Each pair below decides the same way for every example event EmailEngine ships and for a set of variations of them; EmailEngine's test suite runs both forms side by side to check it.

**One account**

```javascript
if (payload.account === 'acme-corp') { return true; }
```

```json
{ "events": ["*"], "accounts": ["acme-corp"] }
```

**One event type**

```javascript
if (payload.event === 'messageBounce') { return true; }
```

```json
{ "events": ["messageBounce"] }
```

**Several event types**

```javascript
if (payload.event === 'messageBounce' || payload.event === 'messageComplaint') { return true; }
```

```json
{ "events": ["messageBounce", "messageComplaint"] }
```

**New mail in the Inbox, Gmail labels included**

```javascript
const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
if (payload.event === 'messageNew' && isInbox) { return true; }
```

```json
{ "events": ["messageNew"], "paths": ["INBOX", "\\Inbox"] }
```

**Sender domain**

```javascript
if (payload.event === 'messageNew' && payload.data?.from?.address?.endsWith('@important-domain.com')) { return true; }
```

```json
{
  "events": ["messageNew"],
  "conditions": [
    { "field": "data.from.address", "op": "endsWith", "values": ["@important-domain.com"], "caseSensitive": true }
  ]
}
```

The script's `endsWith` compares letter case, so the exact equivalent sets `caseSensitive: true`. Domains are not case sensitive, and leaving `caseSensitive` out also matches `Boss@Important-Domain.com`, which is usually what was meant.

**Subject keywords, any case**

```javascript
if (payload.event === 'messageNew' && /urgent|critical/i.test(payload.data?.subject || '')) { return true; }
```

```json
{
  "events": ["messageNew"],
  "conditions": [
    { "field": "data.subject", "op": "contains", "values": ["urgent", "critical"] }
  ]
}
```

**Account prefix for a tenant**

```javascript
if (payload.account.startsWith('customer-a-')) { return true; }
```

```json
{
  "events": ["*"],
  "conditions": [
    { "field": "account", "op": "startsWith", "values": ["customer-a-"], "caseSensitive": true }
  ]
}
```

**Everything combined**

```javascript
const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
if (payload.event !== 'messageNew' || !isInbox) return false;
if (!payload.account.startsWith('customer-a-')) return false;
if (!(payload.data?.from?.address || '').toLowerCase().endsWith('@important-domain.com')) return false;
return /urgent|critical/i.test(payload.data?.subject || '');
```

```json
{
  "events": ["messageNew"],
  "paths": ["INBOX", "\\Inbox"],
  "conditions": [
    { "field": "account", "op": "startsWith", "values": ["customer-a-"], "caseSensitive": true },
    { "field": "data.from.address", "op": "endsWith", "values": ["@important-domain.com"] },
    { "field": "data.subject", "op": "contains", "values": ["urgent", "critical"] }
  ]
}
```

Here the script lowercases the address first, so the sender condition ignores case.

### Map Scripts and Their Equivalents

A map script becomes a [template](#json-template) on the same filter. The pairs below render the same body, with one deliberate difference: where the event has no value for a field, the script sends the text `undefined` inside a string (`New email from undefined`) or leaves the key out, while the template sends nothing inside text (`New email from `) and `null` for a whole-value placeholder.

**Flat object for a custom API**

```javascript
return {
    event: payload.event,
    account: payload.account,
    messageId: payload.data?.id,
    from: payload.data?.from?.address,
    subject: payload.data?.subject,
    receivedAt: payload.date
};
```

```json
{
  "event": "{{event}}",
  "account": "{{account}}",
  "messageId": "{{data.id}}",
  "from": "{{data.from.address}}",
  "subject": "{{data.subject}}",
  "receivedAt": "{{date}}"
}
```

**Slack message**

```javascript
return {
    text: `New email from ${payload.data?.from?.address}`,
    blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `*Subject:* ${payload.data?.subject}` } }]
};
```

```json
{
  "text": "New email from {{data.from.address}}",
  "blocks": [{ "type": "section", "text": { "type": "mrkdwn", "text": "*Subject:* {{data.subject}}" } }]
}
```

**Discord message with the sender's name or address**

```javascript
return {
    content: `New email from ${payload.data?.from?.name || payload.data?.from?.address}`,
    embeds: [{ title: payload.data?.subject }]
};
```

```json
{
  "content": "New email from {{data.from.name|data.from.address}}",
  "embeds": [{ "title": "{{data.subject}}" }]
}
```

### What Has No Equivalent

The event filter covers selection by event, account, folder and field values, and building a body from payload fields. It does not cover:

- **Regular expressions** beyond a list of substrings, prefixes or suffixes, such as extracting `INV-(\d+)` from a subject
- **Alternatives across different fields** in one route; use one route per alternative, and deduplicate in the receiver, since an event that matches several routes is delivered by each
- **Time and computed values**: business hours, date formatting, counts such as the number of attachments, shortened text, or values derived from several fields
- **Calls to other services** (`fetch`) and the `env` values of the `scriptEnv` setting

Move that logic into the service that receives the webhook: let the route select the events and send the fields the service needs. Custom headers of the route can carry what a script read from `env`, such as an API key.

A script comparison against a header value, such as `payload.data?.headers?.['x-priority'] === '1'`, never matched, because each header in `data.headers` is a list of values. The condition form, `data.headers.x-priority` with `equals` or `startsWith`, tests each value of the list.

## Payload Fields and Script Variables {#available-variables-in-functions}

### The `payload` Object

Conditions, `fields` and templates address the event payload by path, and scripts receive it as the `payload` variable. It is the same document the default webhook would receive, plus one extra field. Its shape depends on the event, but every event carries:

| Field | Type | Description |
|-------|------|-------------|
| `event` | string | Event type, for example `messageNew` or `messageSent` |
| `account` | string | Account identifier |
| `date` | string | ISO 8601 timestamp of the event |
| `serviceUrl` | string or null | The configured `serviceUrl` |
| `eventId` | string | The value that becomes the `X-EE-Wh-Event-Id` header. Present here, but removed from the delivered body |
| `_route` | object | `{ "id": "<route id>" }`, naming the route being evaluated. Visible to scripts only; a field path cannot address it. Removed from the body of an unmapped delivery. A map function that copies the whole payload copies this too |
| `path` | string | Folder, on the events that have one |
| `data` | object | Event-specific data |

For `messageNew` events, `payload.data` includes:

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | EmailEngine message ID |
| `uid` | number | IMAP UID. IMAP accounts only |
| `messageId` | string | Message-ID header value |
| `subject` | string | Email subject |
| `from` | object | Sender, with `name` and `address` |
| `to` | array | Recipients |
| `date` | string | Message date |
| `labels` | array | Gmail labels, on Gmail accounts |
| `flags` | array | IMAP flags |
| `headers` | object | The headers named in the `notifyHeaders` setting, keyed by lower-case name, each a list of values |
| `text` | object | Message content, with `plain` and `html` when `notifyText` is on |
| `attachments` | array | Attachment metadata |

See [messageNew](/docs/webhooks/messagenew) for the full list, and the page for each event under [Webhooks](/docs/webhooks/overview) for the others. The example events of the admin form's filter test show the shape of each event type.

### Additional Globals for Scripts

Filter and mapping functions, which are [deprecated](#moving-from-scripts-to-the-event-filter), also have access to:

| Variable | Description |
|----------|-------------|
| `payload` | The complete webhook payload object |
| `logger` | Writes to the EmailEngine log. Has `trace`, `debug`, `info`, `warn`, `error`, `fatal` and `silent` |
| `fetch` | The Fetch API, for calling out to another service |
| `URL` | URL constructor for URL manipulation |
| `env` | The JSON object stored in the `scriptEnv` setting, edited as **Script variables (JSON)** in the **Webhook scripts** card on **Configuration > Webhooks** |

:::info[Keep the functions short]
Filters and maps run inside the notify worker, which processes one delivery at a time by default, so every millisecond spent here is a millisecond no webhook is being posted. Synchronous execution is cut off at 30 seconds; awaiting is not bounded by that limit, so a `fetch` against an unresponsive service can hold the queue for as long as its own timeout allows.
:::

:::warning[Scripts run with the server's privileges]
The functions run in a Node.js `vm` context, which is not a security boundary: a script can reach the process, the host modules and the configured secrets. Only operators you would trust with the EmailEngine configuration itself should write them. The event filter runs no code, which is one reason scripts are being removed.
:::

## Troubleshooting

### Route Not Triggering

**Check if the route is enabled:**

- Navigate to the route detail page
- Verify the status shows **Enabled**, and that a target URL is set

**Check the filter:**

- Open the route form, expand **Test the filter with a sample event**, pick the event type, paste a payload from a real event if you have one, and click **Run test**. A skipped event comes with the reason, such as `the event is not about one of the listed folders` or `condition 2 does not hold: data.from.address ends with "@example.com"`
- A condition on a header needs that header in the `notifyHeaders` setting; a condition on `data.text` needs `notifyText`
- A route that lists **Folders** never matches account or sending events, which are not about a folder

**For a route that still runs scripts:**

- A route with an empty filter function never fires, whatever else is configured
- Use **Set test payload** on the **Scripts (deprecated)** tab to run the filter against a sample event
- Check the **Error log** tab for compilation or runtime errors. A filter that fails to compile leaves the route inert

**Confirm webhooks are enabled globally:**

- Go to **Configuration > Webhooks**
- Ensure **Send webhooks** is switched on

### Webhooks Not Being Delivered

**Check the target URL:**

- Verify the URL is correct and publicly accessible
- Send a test event with [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-test), which reports whether the receiver accepted it
- Check for HTTPS certificate issues
- Check that the [egress policy](/docs/webhooks/overview#blocked-destinations-and-redirects) does not block the destination, and that the endpoint does not answer with a redirect

**Review the webhook queue:**

- Go to **System > Queues**
- Open the webhooks queue and check its **Failed** tab
- Review error messages for delivery failures. The route page links straight to the route's failed and waiting deliveries
- Over the API, [`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed) lists the failed deliveries with the reason the last attempt failed

**Enable job retention:**

- Go to **Configuration > General**
- Set **Completed job history limit** to 100
- Failed deliveries are kept without this; the setting adds the successful ones

### The Delivered Body Is Not What You Expected

- Run the filter test: on a match it shows the exact body the receiver gets
- A whole-value placeholder that renders `null`, or text with a gap, means the event has no value at that path. Check the path against the event's payload, and add a fallback such as `{{data.subject|"(no subject)"}}`
- A quoted default inside a template string needs escaped quotes: `"{{data.subject|\"(no subject)\"}}"`
- A route cannot have both `fields` and a template. The admin form offers one or the other, and an API request with both is refused with `Use fields or template, not both`
- An invalid template, such as a placeholder that names something other than a field path or a quoted default, is refused when the route is saved, with a message naming the placeholder

### Filter Function Errors (Scripts)

**Check the error log:**

- Open the route detail page
- Click the **Error log** tab
- Review recent errors with their payloads

**Common issues:**

- Accessing undefined properties: Use optional chaining (`payload.data?.from?.address`)
- Syntax errors: a function that fails to compile disables the route, and the failure is logged once at compile time rather than per event
- Type errors: check that both sides of a comparison are the type you expect

Most of these go away with the event filter, which is validated when it is saved. See [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter).

### Mapping Function Issues (Scripts)

**Verify the output:**

- Use **Mapping preview** in the route form to see what the function produces for a sample event, and **Send webhook preview** to post it
- Check that the return value serializes to JSON

**Common issues:**

- Returning nothing: a code path that falls off the end returns `undefined`, so the route sends nothing for that event. Before v2.82.0 the standard payload was sent instead, which read as the map being ignored
- Throwing: nothing is sent for that event, and the error lands in the **Error log** tab
- Values JSON cannot represent, such as a `Date` or a `Map`, do not survive serialization

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing for every webhook
- [Webhook events reference](/docs/reference/webhook-events) - Which events exist and what each one reports
- [Pre-processing functions](/docs/webhooks/pre-processing) - The script runtime behind the deprecated filter and map functions
- [Webhooks API](/docs/api-reference/webhooks-api) - Managing the webhook configuration and creating routes over the API
