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
  - slack webhook
  - webhook endpoints
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Webhook Routes

Webhook routing sends selected webhook events to target endpoints of their own. Instead of sending all webhooks to a single global URL, you create routes, and each route selects its events with an [event filter](#event-filter): event types, accounts, folders and [conditions](#conditions) on the payload, plus the [payload fields or the JSON body](#choosing-what-to-send) to deliver. The filter is plain data that EmailEngine evaluates itself, with no code. Routes are created in the admin interface or, since v2.92.0, [through the API](#creating-routes-through-the-api).

:::warning[Filter and map scripts are deprecated]
Routes created before v2.92.0 could only select and reshape events with JavaScript filter and map functions. These scripts are deprecated since v2.92.0 and stop running after July 1, 2027 (2027-07-01); a route that still uses them then sends nothing. New routes cannot be given scripts in the admin interface. See [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter) to rebuild such a route.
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

1. **Filter evaluation**: every enabled route with a target URL checks the payload against its event filter
2. **Matching routes**: each route whose filter matches gets its own delivery
3. **Payload shaping**: a route whose event filter lists `fields` delivers only those fields, and one with a `template` delivers the body the template renders. Otherwise the whole payload is delivered
4. **Default delivery**: independently of all of that, the event is also delivered to the account's own webhook URL if it has one, otherwise to the global webhook URL

A route needs all three of an enabled flag, a target URL and a filter. A route without a filter never fires, even when it is enabled and has a URL, and the account page's routing card flags such a route rather than listing it as delivering.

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
        F1 -->|match| M1[Shape & Send]
        F2 -->|match| M2[Shape & Send]
        F3 -->|match| M3[Shape & Send]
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

Since v2.92.0 a route selects its events with plain data. EmailEngine evaluates it itself, without running any code, which is why a [restricted credential](#restricted-credentials) can write it too. Conditions and templates were added in the same release.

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

Conditions are combined with AND. To deliver an event when either of two different fields matches, create one route for each, as shown in [Example 3](#example-3-high-priority-message-alert). Values in one condition are already alternatives: `contains` with `["urgent", "critical"]` holds for either word.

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
- **Truncation** (since v2.96.1): `truncate:N` at the very end, after the paths and the default, cuts the value to at most N characters (1 to 100000), ending it with an ellipsis that counts toward N: `{{data.subject|"(no subject)"|truncate:200}}`. A truncated value is always text, even when the placeholder is the whole string. Length is counted in UTF-16 code units, the way Slack and Discord count it, and a character is never split in half. Use it for chat services, which refuse a message whose title or text is over their limit.
- **Empty values** (an empty string or an empty list) move on to the next alternative, the way `a || b` does in JavaScript.
- **A string that is only one placeholder** keeps the value's type: an object, a list, a number or a boolean. A value that is missing renders as `null`.
- **A placeholder inside text** renders as text: an address object reads as `Name <address>` (the address alone when there is no name), a list is joined with commas, another object is written as JSON, and a missing value renders as nothing.
- **Other values**, such as numbers, booleans, `null`, and strings without placeholders, are delivered as written.

The admin form offers starting points for Slack, Discord, Microsoft Teams and a flat JSON object; [Low-Code and No-Code Integrations](/docs/integrations/low-code) has a complete route for each service. A template has to fit in 16 KB as JSON, may be nested up to 8 levels deep, and may hold up to 200 placeholders.

Apart from truncating, a template cannot compute: it cannot format a date, count list entries, extract part of a value or call another service. Do that in the receiver.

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

1. Navigate to **Webhook Routes** in the sidebar (under **Integrations**). The list shows each route's target host and, since v2.92.0, the account it is bound to

![Webhook Routes list with four routes; the first is marked Uses scripts, and a notice above the list counts the routes that still run scripts](/img/screenshots/webhooks/webhook-routes-list.png)

2. Click **Create webhook route**

3. In the **Route** card:

   - **Name**: a descriptive name for the route, such as "Customer mail to Slack"
   - **Description**: optional, what the route handles and where it sends it
   - **Target URL**: the endpoint that receives matching events. A route without a target URL sends nothing
   - **Enable this webhook route**: new routes are disabled until this is checked
   - **Custom request headers**: optional, see [Managing Custom Headers](#managing-custom-headers)

4. In the **Events** card, tick the event types to send, or **All events**, which also takes event types added in later versions. The events are grouped by category (Messages, Folders, Sending, Account and connection, Tracking and lists, Exports, and others) and shown by a short name, such as **New email** for `messageNew`; hovering a name shows the event's API name and what it means. The checkbox of a category selects all of its events, each category shows how many of its events are chosen, and **Find an event** narrows the list. The **Webhooks** settings page uses the same picker

5. In the **Filters** card, optionally narrow the events down:

   - **Accounts**: search by name, address or ID, or type an ID and press Enter. Not shown for a route bound to an account
   - **Folders**: pick a folder by role, such as **Inbox**, which matches the folder whatever the server calls it, or type a folder path. Events that are not about a folder are skipped when this is set
   - **Conditions**: click **Add condition** for each test on the payload. Each condition has a **Field**, such as `data.subject` or `data.from.address` (the input suggests common fields), a **Test** (is, is not, contains, does not contain, starts with, ends with, is set, is not set), **Values**, one per line, of which any may match, and **Letter case**, **Ignore** (the default) or **Must match**. **Values** and **Letter case** are hidden for **is set** and **is not set**. The trash icon removes a condition

   Every filter that is set has to match, and every condition has to hold. See [Conditions](#conditions) for how lists, empty values and headers are compared

![The Filters card with one account, the Inbox, and two conditions](/img/screenshots/webhooks/webhook-route-conditions.png)

6. In the **What to send** card, pick a tab:

   - **Whole event payload**: the default, the event as the default webhook would receive it
   - **Selected fields**: list the **Payload fields**, one per line, such as `account` or `data.subject`
   - **Custom JSON body**: write the [JSON template](#json-template) in **JSON body**. **Start from an example** fills it with a starting point for **Slack**, **Discord**, **Microsoft Teams** or **Flat JSON**, and the help beside the editor summarizes the placeholder rules

![The What to send card with a Slack template](/img/screenshots/webhooks/webhook-route-template.png)

7. Expand **Test the filter with a sample event** to try the route before saving. Pick an **Example event**, edit its **Event payload** if needed (for example, change the sender or the subject to exercise a condition), and click **Run test**. EmailEngine runs the filter on the server exactly as a delivery would, without sending anything, and answers either `Sent. The receiver gets this body:` followed by the body, or `Not sent:` followed by the reason

![The filter test showing the body the Slack route would send for an example messageNew event](/img/screenshots/webhooks/webhook-route-filter-test.png)

   A skipped event names the first check that failed:

![The filter test reporting that the event is not sent because condition 2 does not hold](/img/screenshots/webhooks/webhook-route-filter-test-skipped.png)

8. Click **Create webhook route** to save the route

The whole form of a finished route, as **Edit route** opens it:

![The complete webhook route form](/img/screenshots/webhooks/webhook-route-form.png)

### Viewing Route Details

Clicking a route in the list opens its page, which shows:

- The target host, and the trigger count (how many events the route has sent) with links to the route's **Failed deliveries** and **Waiting** jobs in the webhook queue
- Current status (Enabled/Disabled)
- The account the route is bound to, if any
- **Created by** and **Last changed by**: the admin interface, or the access token that wrote the route through the API (since v2.92.0). A route keeps working after that token is revoked
- The event filter: its events, accounts, folders and conditions, and what the route sends

![Webhook route page with the event filter of the Slack route](/img/screenshots/webhooks/webhook-route-detail.png)

A route that still runs scripts carries a **Uses scripts** badge in the route list, and the list, the route page and the form show a notice with the removal date and a **How to convert a route** link to [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter).

### Editing a Route

1. Click on a route in the list to view its details
2. Click **Edit route** to open the form
3. Make your changes and click **Save changes**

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

A request carries either `filter` (the [event filter](#event-filter)) or `content` (`fn` and `map` scripts, [deprecated](#moving-from-scripts-to-the-event-filter)), never both. The API document marks the `content` fields deprecated. The [Webhooks API](/docs/api-reference/webhooks-api#4-create-webhook-route) page has the fields and responses of each endpoint.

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

`webhookRouteTargetHosts` (since v2.92.0) lists the hosts restricted writers may point a route at, and since v2.99.0 also the hosts they may move the [global webhook target](/docs/api-reference/webhooks-api#changing-the-global-target) to. Set it under **Configuration** > **Webhooks** > **Webhook routes from access tokens**, one host per line, or with [`POST /v1/settings`](/docs/api/post-v-1-settings) using an unrestricted token:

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

Routes for Slack, Discord, Microsoft Teams, Zapier, Make and n8n are on [Low-Code and No-Code Integrations](/docs/integrations/low-code#recipes).

### Example 1: Route by Account for Multi-Tenant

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

### Example 2: Bounce Notification Handler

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

### Example 3: High-Priority Message Alert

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

The `X-Priority` condition needs `X-Priority` in the `notifyHeaders` setting, otherwise the header is not in the payload. A message that meets more than one criterion is delivered once per matching route, so the receiver should deduplicate on `messageId`. To send a preview of the message, add `"preview": "{{data.text.plain|truncate:300}}"`, which needs `notifyText` on, since the text is in the payload only then.

### Example 4: Filter by Sender Domain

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
- **Time and computed values**: business hours, date formatting, counts such as the number of attachments, or values derived from several fields. Shortening text is the exception, with [`truncate`](#json-template) since v2.96.1
- **Calls to other services** (`fetch`) and the `env` values of the `scriptEnv` setting

Move that logic into the service that receives the webhook: let the route select the events and send the fields the service needs. Custom headers of the route can carry what a script read from `env`, such as an API key.

A script comparison against a header value, such as `payload.data?.headers?.['x-priority'] === '1'`, never matched, because each header in `data.headers` is a list of values. The condition form, `data.headers.x-priority` with `equals` or `startsWith`, tests each value of the list.

## Payload Fields {#payload-fields}

Conditions, `fields` and templates address the event payload by path. It is the same document the default webhook would receive. Its shape depends on the event, but every event carries:

| Field | Type | Description |
|-------|------|-------------|
| `event` | string | Event type, for example `messageNew` or `messageSent` |
| `account` | string | Account identifier |
| `date` | string | ISO 8601 timestamp of the event |
| `serviceUrl` | string or null | The configured `serviceUrl` |
| `eventId` | string | The value that becomes the `X-EE-Wh-Event-Id` header. Present here, but removed from the delivered body |
| `path` | string | Folder, on the events that have one |
| `data` | object | Event-specific data |

For `messageNew` events, `data` includes:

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

## Troubleshooting

### Route Not Triggering

**Check if the route is enabled:**

- Navigate to the route detail page
- Verify the status shows **Enabled**, and that a target URL is set

**Check the filter:**

- Open the route form, expand **Test the filter with a sample event**, pick the event type, paste a payload from a real event if you have one, and click **Run test**. A skipped event comes with the reason, such as `the event is not about one of the listed folders` or `condition 2 does not hold: data.from.address ends with "@example.com"`
- Over the API, [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](/docs/api-reference/webhooks-api#check-a-route-filter) answers the same for a stored route (since v2.99.0)
- A condition on a header needs that header in the `notifyHeaders` setting; a condition on `data.text` needs `notifyText`
- A route that lists **Folders** never matches account or sending events, which are not about a folder

**For a route that still runs scripts:**

- Its route page has an **Error log** tab once a script has failed, with the 20 most recent errors and the payload of each. Rather than debugging the script, [convert the route](#moving-from-scripts-to-the-event-filter); it stops running after July 1, 2027 in any case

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
- Over the API, [`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed) lists the failed deliveries with the reason the last attempt failed, and [`GET /v1/webhooks/queued`](/docs/api/get-v-1-webhooks-queued) those that are still waiting (since v2.99.0)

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

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing for every webhook
- [Webhook events reference](/docs/reference/webhook-events) - Which events exist and what each one reports
- [Low-Code and No-Code Integrations](/docs/integrations/low-code) - Complete routes for Slack, Discord, Teams, Zapier, Make and n8n
- [Webhooks API](/docs/api-reference/webhooks-api) - Managing the webhook configuration and creating routes over the API
