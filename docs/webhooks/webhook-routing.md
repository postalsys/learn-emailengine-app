---
title: Webhook Routes
sidebar_position: 2
description: Route webhooks to different endpoints with a code-free event filter or custom JavaScript filters, from the admin interface or the API
keywords:
  - webhook routing
  - custom webhooks
  - filter functions
  - event filter
  - payload mapping
  - webhook endpoints
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Webhook Routes

Webhook routing allows you to define custom conditions that route specific webhook events to different target endpoints. Instead of sending all webhooks to a single global URL, you can create multiple routes, each selecting its events either with an [event filter](#event-filter) (event types, accounts, folders and the payload fields to send, no code) or with JavaScript [filter](#filter-function) and [map](#mapping-function) functions. Routes are created in the admin interface or, since v2.92.0, [through the API](#creating-routes-through-the-api).

## Overview

### What are Webhook Routes?

EmailEngine's webhook routing system enables you to:

- **Route by Account**: Send webhooks for specific accounts to dedicated endpoints
- **Route by Event Type**: Forward only certain event types (e.g., `messageNew`) to specific handlers
- **Route by Folder**: Forward only events about certain folders, such as the Inbox
- **Trim Payloads**: Send only the payload fields a receiver needs
- **Route by Content**: Use JavaScript filter functions to inspect the payload and decide whether to forward
- **Transform Payloads**: Use mapping functions to transform the webhook payload before delivery
- **Multiple Destinations**: Send the same event to multiple endpoints if multiple route filters match

### When to Use Webhook Routes

**Multi-tenant Applications**

Route webhooks for different customer accounts to separate endpoints:

```javascript
// Filter: Route all webhooks for customer "acme-corp" to their dedicated endpoint
if (payload.account === 'acme-corp') {
    return true;
}
```

**Event-Specific Processing**

Send different event types to specialized handlers:

```javascript
// Filter: Only forward bounce notifications
if (payload.event === 'messageBounce') {
    return true;
}
```

**Reducing Webhook Volume**

Filter out events you don't need to process:

```javascript
// Filter: Only forward new messages in INBOX
const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
if (payload.event === 'messageNew' && isInbox) {
    return true;
}
```

**Third-Party Integrations**

Transform webhooks to match the expected format of external services like Slack, Discord, or Zapier:

```javascript
// Map: Transform to Slack incoming webhook format
return {
    text: `New email from ${payload.data?.from?.address}`,
    blocks: [
        {
            type: 'section',
            text: {
                type: 'mrkdwn',
                text: `*Subject:* ${payload.data?.subject}`
            }
        }
    ]
};
```

## How Routing Works

### Route Processing Order

When EmailEngine generates a webhook event:

1. **Filter evaluation**: every enabled route with a target URL and a filter (an event filter or a compiled filter function) checks the payload against it
2. **Matching routes**: each route whose filter matches gets its own delivery
3. **Payload transformation**: a route with a map function delivers what the map returns instead of the original payload, and a route whose event filter lists `fields` delivers only those fields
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

Since v2.92.0 a route can select its events with plain data instead of code. EmailEngine evaluates it itself, without running a script, which is why it is the only form a [restricted credential](#restricted-credentials) may write and the default in the admin form.

```json
{
  "events": ["messageNew"],
  "accounts": ["sales-inbox"],
  "paths": ["\\Inbox"],
  "fields": ["account", "data.id", "data.subject", "data.from"]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `events` | yes | Event names, such as `messageNew` or `messageBounce`, or `["*"]` for every event, including event types added in later versions. Up to 64 |
| `accounts` | no | Only events of these account IDs. Up to 100 |
| `paths` | no | Only events about these folders. A folder path (`INBOX` matches whatever case the server uses) or a special-use flag such as `\Inbox`, `\Sent` or `\Junk`, which also matches a Gmail message by its labels. An event that is not about a folder, such as an account or sending event, never matches a route that lists `paths`. Up to 50 |
| `fields` | no | Deliver only these payload fields: top-level names such as `account` or `date`, or `data.` paths up to three levels deep, such as `data.subject` or `data.text.plain`. `event` is always included, and a field an event does not have is left out. Up to 50. Omit to deliver the whole payload |

Every condition that is set has to match. There are no regular expressions and no expressions; for anything the event filter cannot express, use a filter function. A route bound to an account can name only that account in `accounts`.

### Filter Function

The filter function determines whether a webhook should be sent to this route's target URL. It receives the complete webhook `payload` as a global variable.

**Requirements:**

- Return a truthy value to forward the webhook
- Return `false`, `null`, `undefined`, or any other falsy value to skip it
- The payload is available as the `payload` variable
- A function that throws is treated as "do not send". The error and the payload are written to the route's **Error log** tab
- Mutating `payload` has no effect on what is delivered. The function receives a copy

**Example Filter Functions:**

```javascript
// Forward all webhooks (default behavior)
return true;

// Forward only for specific account
if (payload.account === 'my-account-id') {
    return true;
}

// Forward only new messages
if (payload.event === 'messageNew') {
    return true;
}

// Forward messages from specific sender
if (payload.event === 'messageNew' &&
    payload.data?.from?.address?.endsWith('@important-domain.com')) {
    return true;
}

// Forward messages with specific subject pattern
if (payload.event === 'messageNew' &&
    /urgent|critical/i.test(payload.data?.subject || '')) {
    return true;
}
```

### Mapping Function

The mapping function transforms the webhook payload before delivery. This is useful when integrating with third-party services that expect a specific payload format.

**Requirements:**

- Return the object to send. It becomes the entire request body, replacing the standard payload
- The payload is available as the `payload` variable
- Leave the map function empty to send the standard payload unchanged
- A function that throws, or that returns `null`, `undefined` or `false`, cancels the delivery for this route: nothing is sent for that event, and a thrown error is written with the payload to the route's **Error log** tab. Before v2.82.0 the standard payload was sent in place of a failed mapping, which delivered everything a stripping map was there to remove
- A mapped body carries no event ID unless the function puts one there, so the `X-EE-Wh-Event-Id` header is absent for such a delivery and deduplication has to use something the mapped body carries
- A map function with a syntax error takes the whole route down, filter included, until it is fixed

**Example Mapping Functions:**

```javascript
// Add a timestamp to a copy of the standard payload
return Object.assign({}, payload, { timestamp: Date.now() });

// Transform to Slack format
return {
    text: `New email received`,
    blocks: [
        {
            type: 'section',
            text: {
                type: 'mrkdwn',
                text: `*From:* ${payload.data?.from?.address}\n*Subject:* ${payload.data?.subject}`
            }
        }
    ]
};

// Transform to Discord webhook format
return {
    content: `New email from ${payload.data?.from?.name || payload.data?.from?.address}`,
    embeds: [
        {
            title: payload.data?.subject,
            description: payload.data?.text?.plain?.substring(0, 200) || '',
            color: 5814783
        }
    ]
};

// Simplify payload for processing
return {
    event: payload.event,
    account: payload.account,
    messageId: payload.data?.id,
    from: payload.data?.from?.address,
    subject: payload.data?.subject,
    receivedAt: payload.date
};
```

## Disabling the Default Webhook

When using webhook routing, you may want to disable the default global webhook to avoid receiving duplicate events. The default webhook is configured in the main webhook settings and receives all events (based on the event filter).

### Understanding Webhook Hierarchy

EmailEngine processes webhooks in two parallel tracks:

**Track 1: Webhook Routes (Independent)**

Custom webhook routes are always evaluated first and independently. If a route's filter function returns `true`, the webhook is sent to that route's target URL. Multiple routes can match the same event, each receiving their own copy.

**Track 2: Default Webhook Delivery (Fallback Chain)**

The event is also delivered to a default destination, provided `webhookEvents` names it. The destination is resolved in this order:

1. **Account-specific webhook URL** - if the account has one, the webhook goes there
2. **Global webhook URL** - otherwise the global URL is used

If neither is set, nothing is sent on this track and the queue job still reports as completed.

:::info[Account-Specific Webhooks]
Each account can have its own dedicated webhook URL configured in the account settings. When set, this URL **replaces** the global webhook URL for that account - webhooks are sent to the account URL, not the global URL. This is useful for multi-tenant setups where each customer's account needs to send webhooks to their own endpoint.

Webhook routes are **not affected** by account-specific webhook URLs. Routes are evaluated independently and will still receive webhooks based on their filter functions, regardless of whether an account has a dedicated URL set.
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
3. Leave the **Webhook URL** field empty
4. Keep **Enable Webhooks** checked, since it gates routes as well
5. Click **Save Changes**

![Webhook Configuration Page](/img/screenshots/webhooks/webhook-config-page.png)

:::warning[Important]
The **Enable Webhooks** toggle must remain enabled for webhook routing to work. This setting controls the entire webhook system, including custom routes. Only clear the webhook URL field if you want to disable the default destination while keeping routes active.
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

![New Webhook Route Form](/img/screenshots/webhooks/webhook-route-new-form.png)

4. Under **Which events to send**, choose how the route picks events. Since v2.92.0 the form offers two tabs:

   - **Event filter** (the default): tick the events to send, or **All events**, and optionally list accounts, folders and payload fields, one per line. These are the fields of the [event filter](#event-filter)
   - **Advanced: scripts**: the filter and map functions below. Scripts run inside EmailEngine with full server privileges, and access tokens other than unrestricted API tokens cannot create or change a route that uses them

   With scripts, write a filter function in JavaScript that returns `true` to send the webhook or `false` to skip it.

   ```javascript
   // Example: Only forward new messages in INBOX
   const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
   if (payload.event === 'messageNew' && isInbox) {
       return true;
   }
   ```

![Filter Function Editor](/img/screenshots/webhooks/webhook-route-filter-function.png)

5. With scripts, configure the **Map Function** (optional):

   The mapping function replaces the request body with whatever it returns. Leave it empty to send the standard payload unchanged.

6. Click **Create webhook route** to save the route

### Viewing Route Details

After creating a route, you can view its details including:

- Trigger count (how many times the route has been activated)
- Current status (Enabled/Disabled)
- The account the route is bound to, if any
- **Created by** and **Last changed by**: the admin interface, or the access token that wrote the route through the API (since v2.92.0). A route keeps working after that token is revoked
- The event filter, or the filter and mapping function code
- Error log: the 20 most recent filter and map failures, each with the payload it ran against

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

A request carries either `filter` (the [event filter](#event-filter)) or `content` (`fn` and `map` scripts), never both. The [Webhooks API](/docs/api-reference/webhooks-api#4-create-webhook-route) page has the fields and responses of each endpoint.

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

### Example 1: Route to Slack

Send new email notifications to a Slack channel with a formatted message.

**Filter Function:**

```javascript
// Only forward new messages in INBOX
const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
if (payload.event === 'messageNew' && isInbox) {
    return true;
}
```

**Map Function:**

```javascript
// Format for Slack incoming webhook
return {
    text: `New email in ${payload.account}`,
    blocks: [
        {
            type: 'header',
            text: {
                type: 'plain_text',
                text: 'New Email Received'
            }
        },
        {
            type: 'section',
            fields: [
                {
                    type: 'mrkdwn',
                    text: `*From:*\n${payload.data?.from?.name || ''} <${payload.data?.from?.address}>`
                },
                {
                    type: 'mrkdwn',
                    text: `*Subject:*\n${payload.data?.subject || '(no subject)'}`
                }
            ]
        },
        {
            type: 'context',
            elements: [
                {
                    type: 'mrkdwn',
                    text: `Account: ${payload.account} | Received: ${new Date(payload.date).toLocaleString()}`
                }
            ]
        }
    ]
};
```

### Example 2: Route by Account for Multi-Tenant

Route webhooks for different customer accounts to their dedicated endpoints.

**Route 1 - Customer A:**

```javascript
// Filter: Only Customer A's accounts
if (payload.account.startsWith('customer-a-')) {
    return true;
}
```

**Route 2 - Customer B:**

```javascript
// Filter: Only Customer B's accounts
if (payload.account.startsWith('customer-b-')) {
    return true;
}
```

### Example 3: Bounce Notification Handler

Route bounce notifications to a dedicated analytics service.

**Filter Function:**

```javascript
// Forward bounce and complaint notifications
if (payload.event === 'messageBounce' || payload.event === 'messageComplaint') {
    return true;
}
```

**Map Function:**

```javascript
// Simplify payload for bounce analytics. messageBounce and messageComplaint
// carry different fields, so read each from where it actually lives.
return {
    type: payload.event,
    account: payload.account,
    originalMessageId: payload.data?.messageId || payload.data?.headers?.messageId,
    recipient: payload.data?.recipient || payload.data?.arf?.originalRcptTo?.[0],
    action: payload.data?.action,
    status: payload.data?.response?.status,
    category: payload.data?.response?.category,
    errorMessage: payload.data?.response?.message,
    timestamp: payload.date
};
```

### Example 4: High-Priority Message Alert

Send immediate alerts for emails matching urgent criteria.

**Filter Function:**

```javascript
// Check for high-priority messages
if (payload.event !== 'messageNew') {
    return false;
}

const subject = (payload.data?.subject || '').toLowerCase();
const from = payload.data?.from?.address || '';

// Check priority indicators
const isUrgent = /urgent|critical|emergency|asap/i.test(subject);
const isVIP = ['ceo@company.com', 'cfo@company.com'].includes(from);
const hasHighPriority = payload.data?.headers?.['x-priority'] === '1';

if (isUrgent || isVIP || hasHighPriority) {
    return true;
}
```

**Map Function:**

```javascript
// Format for alerting service
return {
    alertType: 'high-priority-email',
    account: payload.account,
    from: payload.data?.from?.address,
    subject: payload.data?.subject,
    preview: (payload.data?.text?.plain || '').substring(0, 200),
    messageId: payload.data?.id,
    receivedAt: payload.date
};
```

### Example 5: Filter by Sender Domain

Only forward webhooks from specific sender domains.

**Filter Function:**

```javascript
// Forward only messages from trusted domains
const trustedDomains = ['partner.com', 'supplier.com', 'client.com'];

if (payload.event === 'messageNew') {
    const senderAddress = payload.data?.from?.address || '';
    const senderDomain = senderAddress.split('@')[1];

    if (trustedDomains.includes(senderDomain)) {
        return true;
    }
}
```

## Available Variables in Functions

### The `payload` Object

The `payload` variable holds the same document the default webhook would receive, plus one extra field. Its shape depends on the event, but every event carries:

| Field | Type | Description |
|-------|------|-------------|
| `event` | string | Event type, for example `messageNew` or `messageSent` |
| `account` | string | Account identifier |
| `date` | string | ISO 8601 timestamp of the event |
| `serviceUrl` | string or null | The configured `serviceUrl` |
| `eventId` | string | The value that becomes the `X-EE-Wh-Event-Id` header. Present here, but removed from the delivered body |
| `_route` | object | `{ "id": "<route id>" }`, naming the route being evaluated. Internal, and removed from the body of an unmapped delivery. A map function that copies the whole payload copies this too |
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
| `text` | object | Message content, with `plain` and `html` when `notifyText` is on |
| `attachments` | array | Attachment metadata |

See [messageNew](/docs/webhooks/messagenew) for the full list, and the page for each event under [Webhooks](/docs/webhooks/overview) for the others.

### Additional Globals

Filter and mapping functions have access to:

| Variable | Description |
|----------|-------------|
| `payload` | The complete webhook payload object |
| `logger` | Writes to the EmailEngine log. Has `trace`, `debug`, `info`, `warn`, `error`, `fatal` and `silent` |
| `fetch` | The Fetch API, for calling out to another service |
| `URL` | URL constructor for URL manipulation |
| `env` | The JSON object stored in the `scriptEnv` setting, edited as **Global variables** under **Webhook Scripts** on **Configuration > Webhooks** |

:::info[Keep the functions short]
Filters and maps run inside the notify worker, which processes one delivery at a time by default, so every millisecond spent here is a millisecond no webhook is being posted. Synchronous execution is cut off at 30 seconds; awaiting is not bounded by that limit, so a `fetch` against an unresponsive service can hold the queue for as long as its own timeout allows.
:::

:::warning[Scripts run with the server's privileges]
The functions run in a Node.js `vm` context, which is not a security boundary: a script can reach the process, the host modules and the configured secrets. Only operators you would trust with the EmailEngine configuration itself should write them.
:::

## Troubleshooting

### Route Not Triggering

**Check if the route is enabled:**

- Navigate to the route detail page
- Verify the status shows **Enabled**, and that a target URL is set

**Check that the route has a filter function:**

- A route with an empty filter function never fires, whatever else is configured. Add one that returns `true` to forward everything

**Verify the filter function:**

- Use **Set test payload** in the route form to run the filter against a sample event
- Check the **Error log** tab for compilation or runtime errors. A filter that fails to compile leaves the route inert
- Ensure the function returns a truthy value for matching payloads

**Confirm webhooks are enabled globally:**

- Go to **Configuration > Webhooks**
- Ensure **Enable Webhooks** is checked

### Webhooks Not Being Delivered

**Check the target URL:**

- Verify the URL is correct and publicly accessible
- Test the URL with a simple curl request
- Check for HTTPS certificate issues

**Review the webhook queue:**

- Go to **System > Queues**
- Check the **Webhooks Queue** for failed jobs
- Review error messages for delivery failures

**Enable job retention:**

- Go to **Configuration > General**
- Set **Job History Limit** to 100
- Failed deliveries are kept without this; the setting adds the successful ones

### Filter Function Errors

**Check the error log:**

- Open the route detail page
- Click the **Error log** tab
- Review recent errors with their payloads

**Common issues:**

- Accessing undefined properties: Use optional chaining (`payload.data?.from?.address`)
- Syntax errors: a function that fails to compile disables the route, and the failure is logged once at compile time rather than per event
- Type errors: check that both sides of a comparison are the type you expect

### Mapping Function Issues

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
- [Pre-processing functions](/docs/webhooks/pre-processing) - The same scripting environment applied to other parts of EmailEngine
- [Webhooks API](/docs/api-reference/webhooks-api) - Managing the webhook configuration and creating routes over the API
