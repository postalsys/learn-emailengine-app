---
title: Low-Code and No-Code Integrations
sidebar_position: 10
description: Send EmailEngine events to Slack, Discord, Microsoft Teams, Zapier, Make and n8n with code-free webhook routes, and call the EmailEngine API back from a workflow
keywords:
  - low-code
  - no-code
  - zapier
  - make
  - n8n
  - slack
  - discord
  - webhook routes
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Low-Code and No-Code Integrations

An automation platform or a chat service connects to EmailEngine in two directions. Events flow out through [webhook routes](/docs/webhooks/webhook-routing): each route picks the events it wants and posts them to the platform's webhook URL, in the shape the platform expects. Actions flow back in through the [REST API](/docs/api-reference): a workflow step that makes an HTTP request can send mail, move a message or read an attachment.

Neither direction needs code. A route is configured with an event filter, which is plain data that EmailEngine evaluates itself: event types, accounts, folders and conditions on the payload select the events, and the whole payload, a list of fields or a JSON template is delivered.

:::info[Filter and map scripts are deprecated]
Routes created before v2.92.0 may still run JavaScript filter and map functions, which stop running after July 1, 2027 (2027-07-01). [Moving from scripts to the event filter](/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter) shows how to convert such a route.
:::

## Choosing What a Route Sends

Every route runs independently of the default webhook target, so one event can reach your application, a Slack channel and a Zapier workflow at once. What a route should deliver depends on the receiver:

| Receiver | What to send | Why |
| --- | --- | --- |
| Slack, Discord, Microsoft Teams | **Custom JSON body** | A chat webhook accepts only its own message format and refuses anything else |
| Zapier, Make, n8n | **Whole event payload** or **Selected fields** | These platforms accept any JSON and let you map its fields in later steps. Selected fields keep the data they see, and store, to what the workflow uses |
| Your own HTTP service | Any of the three | Use a template when the service has a fixed input format |

The route form's **Custom JSON body** tab has starting points for Slack, Discord, Microsoft Teams and a flat JSON object. Placeholders such as `{{data.subject}}` are filled in from the event; the [JSON template](/docs/webhooks/webhook-routing#json-template) reference lists the rules.

## Building a Route

Routes are created under **Integrations** > **Webhook Routes** in the admin interface, or with [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes). The form has four parts:

1. **Route**: a name, the platform's webhook URL as **Target URL**, and **Enable this webhook route**
2. **Events**: the event types to send, such as **New email** (`messageNew`) under **Messages**
3. **Filters**: optional **Accounts**, **Folders** and **Conditions**. Every condition has to hold for an event to be sent
4. **What to send**: the whole payload, selected fields, or a custom JSON body

![The Filters card of a route: one account, the Inbox, and two conditions on the sender and the subject](/img/screenshots/webhooks/webhook-route-conditions.png)

[Creating a New Route](/docs/webhooks/webhook-routing#creating-a-new-route) describes each field. The recipes below give each route as the request body for the API; the same values go into the form.

## Recipes

### Slack: New Mail From Customers

Posts each new Inbox message from two customer domains to a Slack channel, unless it is an autoresponder reply.

1. In Slack, create an app with **Incoming Webhooks** enabled, add a webhook to the channel, and copy its URL
2. Create the route:

```json
{
  "name": "Customer mail to Slack",
  "targetUrl": "https://hooks.slack.com/services/T00000000/B00000000/your-webhook-token",
  "enabled": true,
  "filter": {
    "events": ["messageNew"],
    "accounts": ["sales-inbox"],
    "paths": ["\\Inbox"],
    "conditions": [
      { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example", "@partner.example"] },
      { "field": "data.subject", "op": "notContains", "values": ["out of office", "automatic reply"] }
    ],
    "template": {
      "text": "New email from {{data.from}}: {{data.subject|\"(no subject)\"}}",
      "blocks": [
        { "type": "section", "text": { "type": "mrkdwn", "text": "*From:* {{data.from}}\n*Subject:* {{data.subject|\"(no subject)\"|truncate:200}}" } },
        { "type": "context", "elements": [{ "type": "mrkdwn", "text": "Account {{account}}" }] }
      ]
    }
  }
}
```

In the admin form, pick the **Slack** example on the **Custom JSON body** tab and adjust it:

![The What to send card with the Slack template in the JSON body editor](/img/screenshots/webhooks/webhook-route-template.png)

- `\\Inbox` in the JSON is the special-use flag `\Inbox`, which matches the Inbox under whatever name the server uses, and Gmail messages by their label. In the form, pick **Inbox** in **Folders**.
- `{{data.from}}` renders as `Name <address>`, or the address alone when the sender has no name.
- `"(no subject)"` is the default for a message without a subject, and `truncate:200` cuts a long subject to 200 characters ending with an ellipsis (`truncate` is available since v2.96.1).
- Starting a domain value with `@` matches that domain exactly, so `@customer.example` does not match `mail.customer.example`. Letter case is ignored unless the condition asks for it.

### Discord: Bounce Alerts

Posts every bounce to a Discord channel.

1. In Discord, open the channel's **Edit Channel** > **Integrations** > **Webhooks**, create a webhook and copy its URL
2. Create the route:

```json
{
  "name": "Bounces to Discord",
  "targetUrl": "https://discord.com/api/webhooks/000000000000000000/XXXXXXXXXXXXXXXXXXXX",
  "enabled": true,
  "filter": {
    "events": ["messageBounce"],
    "template": {
      "embeds": [
        {
          "title": "Bounce: {{data.recipient|\"unknown recipient\"|truncate:256}}",
          "description": "{{data.response.message|\"No reason given\"|truncate:2000}}",
          "footer": { "text": "Account {{account|truncate:200}}" }
        }
      ],
      "allowed_mentions": { "parse": [] }
    }
  }
}
```

![The What to send card with a Discord embed template](/img/screenshots/webhooks/webhook-route-discord.png)

In the admin form, the event is **Bounce received** under **Sending**; **Message bounced** there is `messageFailed`.

Discord refuses a message whose embed fields exceed its length limits, and a recipient address or a bounce reason can be of any length, so each value is truncated. `allowed_mentions` with an empty `parse` list keeps an `@everyone` in the text from notifying the channel. The [messageBounce](/docs/webhooks/messagebounce) page lists the other fields a bounce carries, such as `data.response.status` and `data.messageId`.

### Microsoft Teams

The **Microsoft Teams** example of the route form sends a message with a `text` property:

```json
{
  "text": "**{{data.subject|\"(no subject)\"}}** from {{data.from}}"
}
```

The format a Teams webhook accepts depends on how it was created in Teams, so check the receiving end and adjust the template to it.

### Zapier: Invoices With a PDF

Starts a Zap for each new Inbox message that mentions an invoice or a receipt and carries a PDF attachment.

1. In Zapier, create a Zap with the **Webhooks by Zapier** trigger and the **Catch Hook** event, and copy the webhook URL
2. Create the route:

```json
{
  "name": "Invoices to Zapier",
  "targetUrl": "https://hooks.zapier.com/hooks/catch/000000/abcdef/",
  "enabled": true,
  "filter": {
    "events": ["messageNew"],
    "paths": ["\\Inbox"],
    "conditions": [
      { "field": "data.subject", "op": "contains", "values": ["invoice", "receipt"] },
      { "field": "data.attachments.contentType", "op": "equals", "values": ["application/pdf"] }
    ],
    "fields": ["eventId", "account", "date", "data.id", "data.subject", "data.from", "data.attachments"]
  }
}
```

![The What to send card with Selected fields listing the payload fields to deliver](/img/screenshots/webhooks/webhook-route-fields.png)

- `data.attachments.contentType` passes through the attachment list, so the condition holds when any attachment is a PDF.
- `fields` keeps the delivered body to the listed fields, in their place in the payload: the subject arrives as `data.subject`. `event` is always included.
- `eventId` becomes the `X-EE-Wh-Event-Id` header and is removed from the body. Every retry of an event carries the same ID, so a workflow can deduplicate on it.
- A later Zap step downloads the PDF from EmailEngine with the attachment `id` from `data.attachments`, see [Calling the API from a Workflow](#calling-the-api-from-a-workflow).

Zapier learns the fields of the trigger from a delivery it has received. [Send it a sample](#testing-a-route) from the route form, or let one matching message arrive, before mapping the fields in later steps.

### Make: Log New Mail to a Spreadsheet

1. In Make, start a scenario with the **Webhooks** > **Custom webhook** module, add a webhook and copy its address
2. Create a route with `"events": ["messageNew"]`, the folders and conditions you need, and either the whole payload or the fields the scenario uses
3. [Send a sample event](#testing-a-route) or let one matching message arrive, so Make determines the data structure from it, then map `data.subject`, `data.from.address` and the other fields into the spreadsheet module

### n8n: Branch on the Event

1. Add a **Webhook** node, set **HTTP Method** to `POST`, and copy its URL. n8n gives a test URL, which receives only while the editor listens for a test event, and a production URL, which receives once the workflow is active; put the production URL in the route
2. Create a route with the events the workflow handles, for example `["messageNew", "messageBounce", "messageComplaint"]`, sending the whole payload
3. Branch in n8n on the `event` field of the body, for example with a **Switch** node

One route with several event types and a branch in the workflow keeps the setup in one place. Several routes, each with its own conditions and template, keep each workflow small. Both work.

## Securing the Webhook URL

A platform's webhook URL is a secret: anyone who knows it can post to the workflow. Two checks let the workflow tell EmailEngine's deliveries from anything else:

- **A custom header.** Add a header such as `X-Workflow-Secret: <long random value>` under **Custom request headers** in the route form (`customHeaders` in the API), and let the first step of the workflow stop when the header is missing or different. Every delivery of the route carries its own headers, and only those.
- **The signature.** Every delivery carries `X-EE-Wh-Signature`, an HMAC of the body with the `serviceSecret` setting. Verifying it needs a step that can compute an HMAC, such as a code step; see [Create a Webhook Handler](/docs/webhooks/overview#create-a-webhook-handler).

## Calling the API from a Workflow

Any HTTP request step can call EmailEngine: Zapier's **Webhooks by Zapier** action, Make's **HTTP** module, n8n's **HTTP Request** node. Each request carries an access token in the `Authorization` header. Mint one token per workflow, limited to what the workflow does, see [Access tokens](/docs/api-reference/access-tokens).

For example, a workflow that answers new customer mail replies to the message whose ID the route delivered in `data.id`:

<Tabs groupId="code-examples">
<TabItem value="curl" label="cURL">

```bash
curl -X POST "https://emailengine.example.com/v1/account/sales-inbox/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "reference": { "message": "AAAADAAAByA", "action": "reply" },
    "text": "Thank you, we received your message and will reply within one business day."
  }'
```

</TabItem>
<TabItem value="settings" label="HTTP step settings">

```text
Method:  POST
URL:     https://emailengine.example.com/v1/account/{account from the trigger}/submit
Headers: Authorization: Bearer YOUR_ACCESS_TOKEN
         Content-Type: application/json
Body:    {"reference": {"message": "{data.id from the trigger}", "action": "reply"},
          "text": "Thank you, we received your message and will reply within one business day."}
```

</TabItem>
</Tabs>

With `reference`, EmailEngine fills in the recipient, the subject and the threading headers from the original message. The message is queued, and the outcome arrives later as a `messageSent`, `messageDeliveryError` or `messageFailed` event. See [Sending Replies and Forwards](/docs/sending/replies-forwards#replying-to-emails) for the other `reference` options.

Other calls a workflow commonly makes:

| Task | Endpoint |
| --- | --- |
| Read the full message, with its text | [`GET /v1/account/{account}/message/{message}`](/docs/api/get-v-1-account-account-message-message) |
| Download an attachment | [`GET /v1/account/{account}/attachment/{attachment}`](/docs/api/get-v-1-account-account-attachment-attachment) |
| Move a message to another folder | [`PUT /v1/account/{account}/message/{message}/move`](/docs/api/put-v-1-account-account-message-message-move) |
| Mark a message as seen | [`PUT /v1/account/{account}/message/{message}`](/docs/api/put-v-1-account-account-message-message) |

## Logic That Belongs in the Workflow

A route selects events by event type, account, folder and conditions, and builds its body from payload fields. It does not compute. Do these in the workflow, where each platform has a step for them:

| Task | Where it goes |
| --- | --- |
| Pulling a value out of text, such as an invoice number from the subject | A text parsing or formatting step of the platform |
| Selecting by time of day, or reformatting the `date` field | A filter or date step |
| Looking something up in another service before deciding | An HTTP or app step, followed by a filter |
| Counting attachments, comparing sizes, combining fields | A formatter or code step |
| Choosing between alternatives on different fields | Two routes, or one route and a branch in the workflow |

Conditions are combined with AND, and the values of one condition are alternatives, so `contains` with `["invoice", "receipt"]` holds for either word. An event that matches several routes is delivered by each of them.

## Testing a Route

1. At the bottom of the route form, expand **Test the filter with a sample event**. Pick an example event, edit its payload to match the case you want to try, and click **Run test**. EmailEngine shows the body the receiver would get, or why the event is skipped:

   ![The filter test: the Slack route's body rendered for an example messageNew event](/img/screenshots/webhooks/webhook-route-filter-test.png)

2. Click **Send this body to the target URL** (since v2.97.0) to post that body to the platform. This shows whether Slack or Discord accepts the format, and gives Zapier, Make and n8n a request to learn the fields from. The result says whether the platform answered with a `2xx` status.
3. After real events, the route page shows how many times the route was triggered and links to its failed and waiting deliveries.

Over the API, [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api-reference/webhooks-api#test-webhook-route) with `{ "event": "messageNew" }` sends a sample event through the route's fields or template. Without `event` it posts a plain `test` event that is not shaped by the route, which a chat service may refuse. [`check`](/docs/api-reference/webhooks-api#check-a-route-filter) tells what the filter selects without sending anything.

[Troubleshooting](/docs/webhooks/webhook-routing#troubleshooting) on the routes page covers a route that does not fire or delivers an unexpected body.

## See Also

- [Webhook Routes](/docs/webhooks/webhook-routing) - The event filter, conditions and templates in full, and converting a route that still runs scripts
- [Webhooks overview](/docs/webhooks/overview) - Delivery, retries, headers and signatures of every webhook
- [Webhook events reference](/docs/reference/webhook-events) - Which events exist and the fields each one carries
- [Access tokens](/docs/api-reference/access-tokens) - A narrowed token for each workflow that calls the API
- [Sending Replies and Forwards](/docs/sending/replies-forwards) - The `reference` options of a reply a workflow sends
