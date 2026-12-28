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

# Webhook Routes

A webhook route sends selected events to a target URL of its own, beside the [default webhook](/docs/webhooks/overview#where-an-event-is-delivered). Use routes to send bounces to one service and new mail to another, to give each customer a separate endpoint, or to post to a service that expects its own format, such as Slack.

Each route has an [event filter](#event-filter), plain data that EmailEngine evaluates itself, with no code. The filter picks events by type, account, folder and [conditions](#conditions) on the payload, and says [what to send](#choosing-what-to-send): the whole payload, some of its fields, or a JSON body of your own. This one selects new Inbox mail from one domain and delivers four fields of it:

```json
{
  "events": ["messageNew"],
  "paths": ["\\Inbox"],
  "conditions": [
    { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] }
  ],
  "fields": ["account", "data.id", "data.subject", "data.from"]
}
```

Routes are created [in the admin interface](#creating-a-new-route) or, since v2.92.0, [through the API](#creating-routes-through-the-api).

:::warning[Filter and map scripts are deprecated]
Routes created before v2.92.0 may select and reshape events with JavaScript functions instead of the event filter. These scripts stop running after July 1, 2027 (2027-07-01), and a route that still uses them then sends nothing. See [Moving from scripts to the event filter](#moving-from-scripts-to-the-event-filter).
:::

## How Routing Works

Every event goes through two independent tracks:

```mermaid
flowchart TB
    A[Event] --> D[Webhook routes]
    A --> G{webhookEvents<br/>names the event?}

    D --> F1{Route 1<br/>filter matches?}
    D --> F2{Route 2<br/>filter matches?}
    F1 -->|Yes| M1[Shape and send to<br/>target URL 1]
    F2 -->|Yes| M2[Shape and send to<br/>target URL 2]

    G -->|Yes| H{Account has its<br/>own webhook URL?}
    G -->|No| X[No default delivery]
    H -->|Yes| I[Send to the<br/>account URL]
    H -->|No| J[Send to the<br/>default webhook URL]
```

- **Each matching route gets its own delivery.** An event that matches three routes is delivered by all three, and also by the default webhook if that one takes it.
- **The default webhook's settings do not apply to routes.** A route can deliver an event the `webhookEvents` allowlist leaves out, and `inboxNewOnly` does not limit it. An account's own webhook URL replaces the default webhook, never a route.
- **A route needs three things to deliver**: it is enabled, it has a target URL, and it has a filter.
- **Send webhooks has to be on.** The `webhooksEnabled` setting switches off routes together with the default webhook.
- **A route can be bound to one account** (`account` on the route, since v2.92.0). It then delivers only that account's events, whatever its filter says.

Retries, timeouts, the signature and the request headers are the same as for [every webhook](/docs/webhooks/overview#delivery-and-retries). Custom headers are the exception: a route sends only its own.

## Creating a Route in the Admin Interface

### Creating a New Route

1. Go to **Integrations > Webhook Routes** and click **Create webhook route**

2. In the **Route** card, enter:

   - **Name**, and optionally a **Description**
   - **Target URL**: the endpoint that receives the events. A route without a target URL sends nothing
   - **Enable this webhook route**: new routes are disabled until this is checked
   - **Custom request headers**: optional, for example a token the receiver checks. One header per line, as `Authorization: Bearer your-secret-token`

3. In the **Events** card, tick the events to send, or **All events**, which includes event types added in later versions. Events are grouped by category and shown by a short name, such as **New email** for `messageNew`; hovering a name shows the API name. The checkbox of a category selects all of its events, and **Find an event** narrows the list

   ![The Route and Events cards of a route that sends New email events to Slack](/img/screenshots/webhooks/webhook-route-form.png)

4. In the **Filters** card, optionally narrow the events down. Every filter that is set has to match:

   - **Accounts**: search by name, address or ID. Not shown for a route bound to an account
   - **Folders**: pick a folder by role, such as **Inbox**, which matches the folder whatever the server calls it, or type a folder path. Events that are not about a folder are skipped when this is set
   - **Conditions**: click **Add condition** for each test on the payload. A condition has a **Field**, such as `data.subject`, a **Test**, **Values**, one per line, of which any may match, and a **Letter case** choice. See [Conditions](#conditions)

   ![The Filters card with one account, the Inbox, and two conditions](/img/screenshots/webhooks/webhook-route-conditions.png)

5. In the **What to send** card, pick a tab:

   - **Whole event payload**: the event as the default webhook would receive it
   - **Selected fields**: the **Payload fields** to deliver, one per line, such as `account` or `data.subject`
   - **Custom JSON body**: a [JSON template](#json-template). **Start from an example** fills in a body for **Slack**, **Discord**, **Microsoft Teams** or **Flat JSON**

   ![The What to send card with a Slack template](/img/screenshots/webhooks/webhook-route-template.png)

6. Expand **Test the filter with a sample event** to [try the route](#testing-a-route) before saving

7. Click **Create webhook route**

### Viewing and Changing Routes

The list on **Integrations > Webhook Routes** shows the target host of each route, the account it is bound to, how many times it was triggered, and its status. The **Uses scripts** badge marks the routes that still run deprecated scripts.

![Webhook Routes list with four routes; the first is marked Uses scripts, and a notice above the list counts the routes that still run scripts](/img/screenshots/webhooks/webhook-routes-list.png)

Click a route to open its page. It shows the event filter in words, the error of the last failed delivery, who created and last changed the route, and links to the route's **Failed deliveries** and **Waiting** jobs in the webhooks queue.

![Webhook route page with the event filter of the Slack route](/img/screenshots/webhooks/webhook-route-detail.png)

**Edit route** opens the form. **Delete route**, in the menu beside it, removes the route for good, together with the deliveries that are still queued for it.

## Event Filter

The filter is what the admin form edits and what the API takes as `filter`. It was added in v2.92.0.

```json
{
  "events": ["messageNew"],
  "accounts": ["sales-inbox"],
  "paths": ["\\Inbox"],
  "conditions": [
    { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] }
  ],
  "fields": ["account", "data.id", "data.subject", "data.from"]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `events` | yes | Event names, such as `messageNew` or `messageBounce`, or `["*"]` for every event, including event types added in later versions. Up to 64 |
| `accounts` | no | Only events of these account IDs. Up to 100 |
| `paths` | no | Only events about these folders. A folder path (`INBOX` matches whatever case the server uses) or a special-use flag such as `\Inbox`, `\Sent` or `\Junk`, which matches the folder whatever the server calls it. Use the flag rather than the path for Gmail accounts: they report messages in `\All` (Gmail API) or `[Gmail]/All Mail` (IMAP) with their labels, and the flag matches the label. An event that is not about a folder, such as an account or sending event, never matches a route that lists `paths`. Up to 50 |
| `conditions` | no | Tests on the payload that must all hold, see [Conditions](#conditions). Up to 20 |
| `fields` | no | Deliver only these payload fields, see [Choosing what to send](#choosing-what-to-send). Up to 50. Cannot be combined with `template` |
| `template` | no | Deliver this JSON body instead of the payload, see [JSON template](#json-template). Cannot be combined with `fields` |

Every part that is set has to match: the event type, the account, the folder and each condition. There are no regular expressions and no code. A route bound to an account can name only that account in `accounts`.

### Conditions {#conditions}

A condition tests one field of the payload. An event is delivered only when every condition of the route holds.

```json
{
  "field": "data.from.address",
  "op": "endsWith",
  "values": ["@example.com"],
  "caseSensitive": false
}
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

#### How a field is compared

- **Letter case** is ignored unless `caseSensitive` is `true`, so `contains` `urgent` matches `URGENT: server down`.
- **Lists**: a path that passes through a list tests every entry. `data.to.address` is the address of each recipient, and `data.attachments.contentType` the type of each attachment. A positive test (`equals`, `contains`, `startsWith`, `endsWith`, `exists`) holds when any entry matches any value. A negated test (`notEquals`, `notContains`, `notExists`) holds when no entry matches, which includes a field that is missing altogether.
- **Empty values**: an empty string and an empty list count as not set, for `exists`, `notExists` and the negated tests alike.
- **Numbers and booleans** in the payload are compared as text, so `data.unseen` `equals` `"true"` and `data.size` `equals` `"2048"`.
- **Headers** are in `data.headers` only for the header names listed in the `notifyHeaders` setting. Write the names in lower case, such as `x-priority`, when you change that setting over the API: a name with capital letters matches nothing (the admin form converts it). Header names are lower case in the payload too, and each header holds a list of values, so `data.headers.x-priority` `startsWith` `"1"` tests every `X-Priority` header of the message.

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

The last condition needs `auto-submitted` in the `notifyHeaders` setting; without it the header is never in the payload, and `notExists` always holds.

Conditions are combined with AND. To deliver an event when either of two different fields matches, create one route for each, as shown in [High-priority alerts](#high-priority-alerts). Values in one condition are already alternatives: `contains` with `["urgent", "critical"]` holds for either word.

### Payload Fields {#payload-fields}

Conditions, `fields` and templates address the event payload by path. These are the paths used most:

| Path | Value |
|------|-------|
| `event`, `account`, `date` | The event type, the account ID and the time of the event, on every event |
| `path` | The folder, on events that are about one. `\All` on Gmail API accounts, and usually `[Gmail]/All Mail` on Gmail over IMAP |
| `eventId` | The value of the `X-EE-Wh-Event-Id` header |
| `data.id` | The EmailEngine message ID, for reading the message over the API |
| `data.messageId` | The `Message-ID` header value |
| `data.subject` | The subject |
| `data.from.name`, `data.from.address` | The sender |
| `data.to.address`, `data.cc.address` | Each recipient |
| `data.labels` | Labels, on Gmail accounts |
| `data.attachments.filename`, `data.attachments.contentType` | Each attachment |
| `data.text.plain`, `data.text.html`, `data.text.markdown` | The message text, as far as the **Payload contents** settings include it: `notifyText`, and `notifyMarkdown` for Markdown (since v2.97.0) |
| `data.headers.<name>` | A message header listed in the `notifyHeaders` setting, in lower case |

The `data` fields above are those of `messageNew`. The [Webhook Events Reference](/docs/reference/webhook-events) and the page of each event have the others, and the example events of the [filter test](#testing-a-route) show the shape of every event type.

### Choosing What to Send {#choosing-what-to-send}

By default a route delivers the whole event payload, the same body the default webhook would receive. Two optional settings change that, and only one of them can be used on a route:

- **`fields`** delivers only the listed payload fields: top-level names such as `account` or `date`, or `data.` paths up to three levels deep, such as `data.subject` or `data.text.plain`. `event` is always included, and a field an event does not have is left out. The fields keep their place in the payload, so `data.subject` arrives as `{ "data": { "subject": "..." } }`.
- **`template`** delivers a JSON body you write, see below.

The event ID travels in the `X-EE-Wh-Event-Id` header, which is taken from the `eventId` field of the delivered body. A whole payload always carries it. With `fields`, list `eventId` to keep the header; with a template, add a top-level `"eventId": "{{eventId}}"`. In both cases the field becomes the header and is removed from the body.

### JSON Template {#json-template}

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

#### How placeholders work

- **Paths**: `{{data.subject}}` takes the same field paths as `fields` and conditions: a top-level name, or a `data.` path up to three levels deep.
- **Fallbacks**: `{{data.from.name|data.from.address}}` uses the first path that has a value. A quoted default may come last: `{{data.subject|"(no subject)"}}`. Inside a JSON string the quotes of the default are escaped, `"{{data.subject|\"(no subject)\"}}"`, in the admin form as well as over the API.
- **Truncation** (since v2.96.1): `truncate:N` at the very end, after the paths and the default, cuts the value to at most N characters (1 to 100000), ending it with an ellipsis that counts toward N: `{{data.subject|"(no subject)"|truncate:200}}`. A truncated value is always text, even when the placeholder is the whole string. Length is counted in UTF-16 code units, the way Slack and Discord count it, and a character is never split in half. Use it for chat services, which refuse a message whose title or text is over their limit.
- **Empty values** (an empty string or an empty list) move on to the next alternative, the way `a || b` does in JavaScript.
- **A string that is only one placeholder** keeps the value's type: an object, a list, a number or a boolean. A value that is missing renders as `null`.
- **A placeholder inside text** renders as text: an address object reads as `Name <address>` (the address alone when there is no name), a list is joined with commas, another object is written as JSON, and a missing value renders as nothing.
- **Other values**, such as numbers, booleans, `null`, and strings without placeholders, are delivered as written.

The admin form offers starting points for Slack, Discord, Microsoft Teams and a flat JSON object; [Low-Code and No-Code Integrations](/docs/integrations/low-code) has a complete route for each service.

A template has to fit in 16 KB as JSON, may be nested up to 8 levels deep, and may hold up to 200 placeholders.

Apart from truncating, a template cannot compute: it cannot format a date, count list entries, extract part of a value or call another service. Do that in the receiver.

## Testing a Route {#testing-a-route}

Two questions can be tested apart from each other: does the filter select the event, and does the receiver accept the delivery.

### In the Admin Interface

Expand **Test the filter with a sample event** at the bottom of the route form. The route does not have to be saved.

1. Pick an **Example event**, and edit its **Event payload** to match the case you want to try, for example another sender or subject. `messageNew` also has examples from a Gmail API account and with an AI summary
2. Click **Run test**. EmailEngine runs the filter exactly as a delivery would and shows the body the receiver would get:

   ![The filter test showing the body the Slack route would send for an example messageNew event](/img/screenshots/webhooks/webhook-route-filter-test.png)

   For an event that is skipped, it names the first check that failed:

   ![The filter test reporting that the event is not sent because condition 2 does not hold](/img/screenshots/webhooks/webhook-route-filter-test-skipped.png)

3. To check the receiver as well, click **Send this body to the target URL** (since v2.97.0). It posts the body shown to the **Target URL** and with the custom headers in the form, saved or not, and reports the answer

Nothing is sent before the last step.

### Over the API

| To find out | Use |
| --- | --- |
| Whether the filter of a saved route selects an event, and what the receiver would get | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](/docs/api-reference/webhooks-api#check-a-route-filter) with `event` for a sample or `payload` for an event of your own. Nothing is sent (since v2.99.0) |
| Whether the receiver is reachable and accepts the signature | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api-reference/webhooks-api#test-webhook-route) without a body. It posts a `test` event as it is, not shaped by the route |
| Whether the receiver accepts the route's own format | The same endpoint with `event`, for example `{ "event": "messageNew" }`. It posts a sample of that event through the route's `fields` or `template`, whether or not the filter would select it (since v2.97.0) |

A sample event carries `"test": true` at the top level of the payload, so a receiver of the whole payload can tell it from a real event. A template or a field list delivers that mark only if it names `test`.

## Creating Routes Through the API {#creating-routes-through-the-api}

Since v2.92.0 routes can be created, changed, tested and deleted over the API, and with the matching [MCP tools](/docs/mcp/tools#management-tools-mcp-manage-scope). Before that release the API could only read them.

| Operation | Endpoint |
|-----------|----------|
| List routes | [`GET /v1/webhookRoutes`](/docs/api/get-v-1-webhookroutes) |
| Read one route | [`GET /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/get-v-1-webhookroutes-webhookroute-webhookroute) |
| Create a route | [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes) |
| Change a route | [`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute) |
| Check what the filter selects (since v2.99.0) | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-check) |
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

A request carries either `filter` (the [event filter](#event-filter)) or `content` (`fn` and `map` scripts, [deprecated](#moving-from-scripts-to-the-event-filter)), never both. A route created over the API is enabled unless the request says `"enabled": false`. The [Webhooks API](/docs/api-reference/webhooks-api#webhook-routes) page has the fields and responses of each endpoint.

Writing a route needs the `webhook-routes` permission group: `write` to create, change and test, `destructive` to delete. It is a group of its own, separate from `webhook`, which reads and checks routes, and it has to be named by a token's `permissions` record; no token minted before v2.92.0 gained it. An unrestricted API token reaches it as it reaches everything. Over MCP only the Administer management level carries it.

Every route records who created it and who last changed it (`createdBy`, `updatedBy`): an access token ID, or `admin` for the admin interface. The token's page in the admin interface lists the routes it created. A route keeps working after the token that created it is deleted.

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

`webhookRouteTargetHosts` (since v2.92.0) lists the hosts restricted writers may point a route at, and since v2.99.0 also the hosts they may move the [global webhook target](/docs/api-reference/webhooks-api#changing-the-global-target) to. Set it in the **Allowed target hosts** field under **Configuration > Webhooks** > **Webhook targets from access tokens**, one host per line, or with [`POST /v1/settings`](/docs/api/post-v-1-settings) using an unrestricted token:

```json
{
  "webhookRouteTargetHosts": ["hooks.example.com", "*.example.net", "crm.example.org:8443"]
}
```

![The Webhook targets from access tokens card with three allowed hosts](/img/screenshots/webhooks/webhook-route-target-hosts.png)

| Entry | Allows |
|-------|--------|
| `hooks.example.com` | That host on port 443 |
| `crm.example.org:8443` | That host on port 8443 only |
| `*.example.net` | Every subdomain of `example.net` on port 443, not `example.net` itself |

Hosts are compared after the same normalization a URL parser applies (lower case, punycode for international names). Up to 100 entries. A target on another port than the entry allows is refused, as is any `http` URL. The setting is privileged: a narrowed token can neither read nor change it, so a restricted writer cannot add its own host. It does not limit the admin interface or unrestricted tokens.

## Examples

Each example is the request body for [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes). The same values go into the admin form. Routes for Slack, Discord, Microsoft Teams, Zapier, Make and n8n are on [Low-Code and No-Code Integrations](/docs/integrations/low-code#recipes).

### One Route per Tenant {#one-route-per-tenant}

Each customer has an endpoint of its own. When the account IDs are known, list them:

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

### Bounces and Complaints in a Flat Format {#bounces-and-complaints}

Send bounces and complaints to an analytics service that expects one flat object for both:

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

### High-Priority Alerts {#high-priority-alerts}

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
[{ "field": "data.from.address", "op": "equals", "values": ["ceo@company.example", "cfo@company.example"] }]
```

```json
[{ "field": "data.headers.x-priority", "op": "startsWith", "values": ["1"] }]
```

The `X-Priority` condition needs `x-priority` in the `notifyHeaders` setting, otherwise the header is not in the payload. A message that meets more than one criterion is delivered once per matching route, so the receiver should deduplicate on `messageId`. To send a preview of the message, add `"preview": "{{data.text.plain|truncate:300}}"`, which needs `notifyText` on, since the text is in the payload only then.

### Mail from Certain Domains {#mail-from-certain-domains}

Only forward new messages from specific sender domains.

```json
{
  "name": "Mail from partners",
  "targetUrl": "https://hooks.example.com/partners",
  "filter": {
    "events": ["messageNew"],
    "conditions": [
      { "field": "data.from.address", "op": "endsWith", "values": ["@partner.example", "@supplier.example", "@client.example"] }
    ]
  }
}
```

Starting each value with `@` matches the domain exactly, so `@partner.example` does not match `someone@mail.partner.example` or `someone@otherpartner.example`. Letter case is ignored, as it is in domain names.

## Using Routes Without the Default Webhook {#using-routes-without-the-default-webhook}

An event that a route delivers also goes to the default webhook when `webhookEvents` allows it. To deliver through routes only, leave the default webhook without a URL and keep webhooks switched on:

- In the admin interface, empty **Webhook URL** in the **Default webhook** card on **Configuration > Webhooks**, keep **Send webhooks** on, and save
- Over the API, set `webhooks` to an empty string:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "webhooks": "", "webhooksEnabled": true }'
```

Accounts with a webhook URL of their own still receive the events `webhookEvents` names at that URL. See [Where an Event Is Delivered](/docs/webhooks/overview#where-an-event-is-delivered).

## Waking an AI Agent on New Mail {#waking-an-ai-agent-on-new-mail}

A route can post a short notice of each new message to the program that runs an AI agent, which then wakes the agent to read the message over MCP with its own token. [Agent Mailboxes](/docs/mcp/agent-mailboxes) has the route and the rest of the setup.

## Moving from Scripts to the Event Filter {#moving-from-scripts-to-the-event-filter}

Filter and map scripts are JavaScript functions that routes created before v2.92.0 use to select and reshape events. They are deprecated since v2.92.0 and stop running after July 1, 2027 (2027-07-01). A route that still uses scripts then sends nothing, so rebuild each one with the event filter before that date.

To find the routes to convert, open **Webhook Routes**: the list counts the routes that run scripts and marks each with a **Uses scripts** badge. Only these routes show the **Scripts (deprecated)** tab in the form. EmailEngine also logs `Deprecated webhook route scripts in use` at warn level, with the route ID in `webhook`, when it loads or saves such a route, at most once an hour per route and worker.

### Converting a Route in the Admin Interface

1. Open the route and click **Edit this route** in the notice, or **Edit route**
2. Switch from the **Scripts (deprecated)** tab to **Event filter**
3. Rebuild the filter function as events, folders and conditions, and the map function as selected fields or a custom JSON body, using the [equivalents](#script-equivalents) below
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

### Script Equivalents {#script-equivalents}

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

For example, a filter function that takes new Inbox mail for one tenant, from one domain, with a keyword in the subject:

```javascript
const isInbox = payload.path === 'INBOX' || payload.data?.labels?.includes('\\Inbox');
if (payload.event !== 'messageNew' || !isInbox) return false;
if (!payload.account.startsWith('customer-a-')) return false;
if (!(payload.data?.from?.address || '').toLowerCase().endsWith('@customer.example')) return false;
return /urgent|critical/i.test(payload.data?.subject || '');
```

```json
{
  "events": ["messageNew"],
  "paths": ["INBOX", "\\Inbox"],
  "conditions": [
    { "field": "account", "op": "startsWith", "values": ["customer-a-"], "caseSensitive": true },
    { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] },
    { "field": "data.subject", "op": "contains", "values": ["urgent", "critical"] }
  ]
}
```

A script's `===`, `includes`, `startsWith` and `endsWith` compare letter case, so the exact equivalent of the account test sets `caseSensitive: true`. The script lowercases the address, so that condition ignores case, the default.

A map function becomes a [template](#json-template) in the same filter:

```javascript
return {
    text: `New email from ${payload.data?.from?.name || payload.data?.from?.address}`,
    messageId: payload.data?.id,
    subject: payload.data?.subject,
    receivedAt: payload.date
};
```

```json
{
  "text": "New email from {{data.from.name|data.from.address}}",
  "messageId": "{{data.id}}",
  "subject": "{{data.subject}}",
  "receivedAt": "{{date}}"
}
```

One thing differs. Where the event has no value for a field, a script puts the text `undefined` inside a string or leaves the key out. A template puts nothing inside the string, and `null` where the placeholder is the whole value.

### What Has No Equivalent

The event filter covers selection by event, account, folder and field values, and building a body from payload fields. It does not cover:

- **Regular expressions** beyond a list of substrings, prefixes or suffixes, such as extracting `INV-(\d+)` from a subject
- **Alternatives across different fields** in one route; use one route per alternative
- **Time and computed values**: business hours, date formatting, counts such as the number of attachments, or values derived from several fields. Shortening text is the exception, with [`truncate`](#json-template) since v2.96.1
- **Calls to other services** (`fetch`) and the `env` values of the `scriptEnv` setting

Move that logic into the service that receives the webhook: let the route select the events and send the fields the service needs. Custom headers of the route can carry what a script read from `env`, such as an API key.

A script comparison against a header value, such as `payload.data?.headers?.['x-priority'] === '1'`, never matched, because each header in `data.headers` is a list of values. The condition form, `data.headers.x-priority` with `equals` or `startsWith`, tests each value of the list.

## Troubleshooting

### Route Not Triggering

1. The route page shows **Enabled** and a target, and **Send webhooks** is on under **Configuration > Webhooks**
2. The filter selects the event. Run the [filter test](#testing-a-route) with the payload of a real event. A skipped event comes with the reason, such as `the event is not about one of the listed folders` or `condition 2 does not hold: data.from.address ends with "@example.com"`
3. The field a condition tests is in the payload. A condition on a header needs that header, in lower case, in the `notifyHeaders` setting, and one on `data.text` needs `notifyText`
4. A route that lists folders never matches account or sending events, which are not about a folder. On a Gmail account, list `\Inbox` rather than `INBOX`

On a route that still runs scripts, the route page has an **Error log** tab once a script has failed, with the 20 most recent errors and the payload of each. Rather than debugging the script, [convert the route](#moving-from-scripts-to-the-event-filter).

### Webhooks Not Being Delivered

- Open **Failed deliveries** and **Waiting** on the route page, or list them with [`GET /v1/webhooks/failed`](/docs/api-reference/webhooks-api#failed-deliveries) and [`GET /v1/webhooks/queued`](/docs/api-reference/webhooks-api#list-queued-deliveries). Each entry says why the last attempt failed
- [Send a test](#testing-a-route) to the target
- The errors and what to do about them are listed under [Inspect Failed Deliveries](/docs/webhooks/overview#inspect-failed-deliveries)

### The Delivered Body Is Not What You Expected

- Run the filter test: on a match it shows the exact body the receiver gets
- `null`, or text with a gap, means the event has no value at that path. Check the path against the payload, and add a fallback such as `{{data.subject|"(no subject)"}}`
- A quoted default inside a template string needs escaped quotes: `"{{data.subject|\"(no subject)\"}}"`
- A route has either `fields` or a template. A request with both is refused, and so is a template with an invalid placeholder, with a message naming it

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, headers and signing for every webhook
- [Webhook events reference](/docs/reference/webhook-events) - Which events exist and what each one reports
- [Low-Code and No-Code Integrations](/docs/integrations/low-code) - Complete routes for Slack, Discord, Teams, Zapier, Make and n8n
- [Webhooks API](/docs/api-reference/webhooks-api) - The fields and responses of each webhook endpoint
