---
title: Webhook Overview
sidebar_position: 1
description: "How EmailEngine webhooks work: setup, a signature-checking receiver, where each event is delivered, retries, request headers, testing and debugging"
keywords:
  - webhooks
  - real-time notifications
  - webhook events
  - webhook signature
  - webhook debugging
  - webhook testing
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Webhooks

EmailEngine sends an HTTP `POST` request with a JSON body to your application when something happens in a connected account: a message arrives, a queued message is delivered or bounces, a folder appears, a login starts to fail. Your application does not have to poll for changes.

Deliveries are queued rather than sent inline with the mail operation that produced them, so a slow endpoint delays webhooks but never syncing.

## Setting Up Webhooks

### 1. Configure the Webhook URL

**In the admin interface:**

1. Go to **Configuration > Webhooks** and switch on **Send webhooks**
2. In the **Default webhook** card, enter the **Webhook URL**, for example `https://your-app.com/webhooks/emailengine`
3. Under **Events**, check **All events**, or open a category and pick events. Each event has a short name, such as **New email** for `messageNew`; hovering it shows the API name. Two names look alike: **Message bounced** is `messageFailed`, EmailEngine giving up on a queued message, and **Bounce received** is `messageBounce`, a bounce arriving in the mailbox. With nothing selected the default webhook receives nothing
4. Optionally adjust **Payload contents**: which email headers, how much of the text, and whether attachments and calendar invites are included
5. Click **Save changes**

![The Webhooks settings page: the Send webhooks switch, the Default webhook card with its URL, and the event picker](/img/screenshots/webhooks/webhook-settings.png)
_**Configuration > Webhooks**: the switch, the default target and its events_

**Over the API,** the same values are [settings](/docs/configuration/settings#webhooks), written with [`POST /v1/settings`](/docs/api/post-v-1-settings):

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks/emailengine",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageSent", "messageFailed", "messageBounce"]
  }'
```

:::warning[`webhookEvents` is an allowlist with no default]
Nothing is delivered to the default webhook unless `webhookEvents` names the event, and an unset `webhookEvents` names nothing. `["*"]` allows every event, including event types added in later versions. This is the first thing to check when a correctly configured URL receives nothing.
:::

### 2. Create a Webhook Handler {#create-a-webhook-handler}

A receiver has four jobs, in this order:

1. **Verify the signature** over the raw body, before parsing anything
2. **Deduplicate** on the `X-EE-Wh-Event-Id` header, because a retried delivery repeats an event you may already have handled
3. **Acknowledge with a `2xx` status** once the payload is stored. A delivery that is not answered within 30 seconds counts as failed
4. **Do the work afterwards**, outside the request, so that a slow database never turns into a retry

The examples below use `store` and `queue` as stand-ins for your own storage and job queue. `SERVICE_SECRET` is the [service secret](#verify-webhook-authenticity) of the EmailEngine instance.

<Tabs groupId="code-examples">
<TabItem value="nodejs" label="Node.js" default>

```javascript
const crypto = require('crypto');
const express = require('express');

const app = express();
const SECRET = process.env.SERVICE_SECRET;

function verifySignature(rawBody, signature) {
  const digest = crypto.createHmac('sha256', SECRET).update(rawBody).digest('base64url');
  const expected = Buffer.from(digest);
  const given = Buffer.from(signature || '');
  return given.length === expected.length && crypto.timingSafeEqual(expected, given);
}

// express.raw keeps the exact bytes that were signed
const rawBody = express.raw({ type: 'application/json', limit: '20mb' });

app.post('/webhooks/emailengine', rawBody, async (req, res) => {
  if (!verifySignature(req.body, req.get('X-EE-Wh-Signature'))) {
    return res.sendStatus(401);
  }

  const event = JSON.parse(req.body);

  // Store first, then acknowledge. false means the event is already there
  const isNew = await store.insertIfAbsent(req.get('X-EE-Wh-Event-Id'), event);
  res.sendStatus(200);

  if (isNew) {
    queue.push(event);
  }
});

app.listen(3000);
```

</TabItem>
<TabItem value="python" label="Python">

```python
import base64
import hashlib
import hmac
import os

from flask import Flask, request

app = Flask(__name__)
SECRET = os.environ['SERVICE_SECRET'].encode()


def verify_signature(raw_body, signature):
    digest = hmac.new(SECRET, raw_body, hashlib.sha256).digest()
    expected = base64.urlsafe_b64encode(digest).rstrip(b'=')
    return hmac.compare_digest(expected, (signature or '').encode())


@app.route('/webhooks/emailengine', methods=['POST'])
def webhook_handler():
    # get_data() returns the exact bytes that were signed
    if not verify_signature(request.get_data(), request.headers.get('X-EE-Wh-Signature')):
        return '', 401

    event = request.get_json()

    # False means the event is already there
    if store.insert_if_absent(request.headers.get('X-EE-Wh-Event-Id'), event):
        queue.push(event)

    return '', 200
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

$rawBody = file_get_contents('php://input');
$given = $_SERVER['HTTP_X_EE_WH_SIGNATURE'] ?? '';

$digest = hash_hmac('sha256', $rawBody, getenv('SERVICE_SECRET'), true);
$expected = rtrim(strtr(base64_encode($digest), '+/', '-_'), '=');

if (!hash_equals($expected, $given)) {
    http_response_code(401);
    exit;
}

$event = json_decode($rawBody, true);

// false means the event is already there
if ($store->insertIfAbsent($_SERVER['HTTP_X_EE_WH_EVENT_ID'] ?? null, $event)) {
    $queue->push($event);
}

http_response_code(200);
```

</TabItem>
</Tabs>

The `limit` in the Node.js example matters: Express refuses a body over 100 KB by default, and a `messageNew` payload can carry megabytes of text and attachments. Other servers have a limit of their own to raise.

Use durable storage with a unique constraint on the event ID for the second step. A set kept in memory is lost on a restart and is not shared between processes. The event ID stays the same across retries, while a key built from the event type and the message ID also matches events that are distinct, such as a message flagged twice.

Once the payload is on your queue, branch on `event` and ignore the types you do not use. New event types are added in EmailEngine releases, and a receiver that fails on an unknown type starts failing after an upgrade.

### 3. Send a Test Webhook {#send-a-test-webhook}

In the **Default webhook** card, pick what to send in **Test with** and click **Send test webhook**. The page reports whether the endpoint answered with a `2xx` status, and why not when it did not. The test goes to the URL and the custom headers as the form shows them, saved or not, and to that URL only.

- **a connection test** posts an event named `test`, which proves that the URL is reachable and that the signature verifies
- any other choice, such as **messageNew**, posts a sample of that event (since v2.97.0), so you can check that the receiver handles the payload it was written for. A sample is made-up data: it carries `"test": true` in the body and names the account `sample-account`, so nothing in it can be fetched through the API

The same test over the API is [`POST /v1/webhooks/test`](/docs/api/post-v-1-webhooks-test) (since v2.86.0), described under [Test the Default Webhook](/docs/api-reference/webhooks-api#test-the-default-webhook).

## Where an Event Is Delivered {#where-an-event-is-delivered}

An event can have more than one destination:

| Target | Receives | Set with |
| --- | --- | --- |
| **Default webhook** | The events `webhookEvents` allows, from every account that has no URL of its own | The `webhooks` setting, **Webhook URL** on **Configuration > Webhooks** |
| **Account webhook** | The events `webhookEvents` allows, from that one account. It replaces the default webhook for the account | `webhooks` in the account data, **Webhook URL** on the account's edit page |
| **[Webhook routes](/docs/webhooks/webhook-routing)** | The events the route's own filter selects, in addition to the delivery above. `webhookEvents` does not apply | **Integrations > Webhook Routes**, or [the API](/docs/api-reference/webhooks-api#webhook-routes) |

While **Send webhooks** (`webhooksEnabled`) is off, none of them receives anything. Events that happen in the meantime are not stored for later.

To give an account its own URL, set `webhooks` with the [Update Account API](/docs/api/put-v-1-account-account). An empty string removes it, and the account's events go to the default webhook again:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "webhooks": "https://customer-a.example.com/webhooks" }'
```

Use a route instead when a customer has several accounts, when the receiver needs only some events or fields, or when it expects a body of its own, such as a Slack message.

## Delivery and Retries

Each delivery is a job in the webhooks queue.

| Behavior | Value |
|----------|-------|
| Success | Any `2xx` response |
| Retried | Every other outcome: a `4xx` or `5xx` response, a refused or dropped connection, a TLS failure, a timeout. A `4xx` is retried on purpose, so that an endpoint whose path or credentials are being fixed still receives the event once it is |
| Not retried | A destination refused by the [egress policy](#blocked-destinations-and-redirects) (`EEGRESSBLOCKED`) and an endpoint that answers with a redirect (`EREDIRECTNOTFOLLOWED`). Retrying could not change either, so the delivery fails for good at once |
| Attempts | 10, counting the first. Set with the `webhooksDeliveryAttempts` setting (1 to 100) |
| Backoff | Exponential, the delay doubling with every attempt, starting at 5 seconds, each one shortened by up to 20% at random. Set the first delay with the `webhooksRetryDelay` setting, in milliseconds (1000 to 3600000) |
| Per-attempt timeout | 30 seconds, configurable with `EENGINE_WEBHOOK_TIMEOUT` |
| After the last attempt | The delivery moves to the **Failed** tab of the webhooks queue, from where it can be retried. The last 500 failures are kept for 7 days (the `queueKeepFailed` and `queueKeepFailedAge` settings, or `EENGINE_QUEUE_KEEP_FAILED` and `EENGINE_QUEUE_KEEP_FAILED_AGE`) |

`webhooksDeliveryAttempts` and `webhooksRetryDelay` are under **Delivery retries** on **Configuration > Webhooks**, where the delay is entered in seconds. They apply to every webhook target, routes included, and to events queued after the change, never to deliveries already waiting. Both settings were added in v2.86.0; earlier releases always used 10 attempts and a 5 second first delay.

### Pauses for a Slow or Busy Receiver {#pauses-for-a-slow-or-busy-receiver}

In two cases EmailEngine pauses every delivery to the receiver's origin (scheme, host and port), whichever account, route or path it is for. The deliveries wait as delayed jobs, and the wait does not spend an attempt.

| Cause | Pause |
| --- | --- |
| **The receiver is slow**: an attempt timed out, or took at least half the timeout, whatever the answer (since v2.84.2) | Twice the timeout, so 1 minute by default |
| **The receiver asks for it**: a `429` or `503` response with a `Retry-After` header, either a number of seconds or an HTTP date (since v2.97.0) | As long as the header says. The answered attempt itself still counts as a failed one |

A pause lasts at most 5 minutes, also when `Retry-After` names a longer time. A refused connection, or a name that does not resolve, fails at once and causes no pause.

## Webhook HTTP Headers

| Header | Description |
|--------|-------------|
| `X-EE-Wh-Event-Id` | Unique identifier for the event, the same on every retry. Use it for deduplication. A [webhook route](/docs/webhooks/webhook-routing#choosing-what-to-send) that sends selected fields or a body of its own carries it only when it names `eventId` |
| `X-EE-Wh-Signature` | HMAC-SHA256 signature of the request body, base64url encoded. Always sent, see [Verify Webhook Authenticity](#verify-webhook-authenticity) |
| `X-EE-Wh-Id` | Queue job ID of this delivery, the same on every retry. Identifies the job in **System > Queues** |
| `X-EE-Wh-Attempts-Made` | How many attempts have already been made for this delivery. `0` on the first attempt |
| `X-EE-Wh-Queued-Time` | Time since the event was queued, in whole seconds, for example `3s` |
| `X-EE-Wh-Custom-Route` | ID of the [webhook route](/docs/webhooks/webhook-routing) that produced this delivery. Only on route deliveries |
| `User-Agent` | `emailengine-app/<version> (+https://emailengine.app/)` |
| `Content-Type` | Always `application/json` |
| `Authorization` | `Basic` credentials, when the webhook URL embeds a user name and password. They are taken out of the URL and moved into this header. Percent-encoded characters are decoded first (v2.79.8; earlier releases sent them encoded) |

A test delivery carries the signature and the custom headers, but none of the other `X-EE-Wh-*` headers.

### Custom Request Headers (webhooksCustomHeaders)

`webhooksCustomHeaders` adds headers to every request sent to the default webhook, for example a token your endpoint checks. In the admin interface it is the **Custom headers** card on **Configuration > Webhooks**, one `Header-Name: value` per line.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooksCustomHeaders": [
      { "key": "Authorization", "value": "Bearer my-endpoint-token" },
      { "key": "X-Tenant", "value": "acme" }
    ]
  }'
```

An account and a webhook route can have header lists of their own. Which lists travel with a delivery depends on the URL it goes to, so that a credential meant for one receiver is not sent to another:

| Delivery goes to | Custom headers sent |
|------------------|--------------|
| The default webhook | `webhooksCustomHeaders`, then the account's own `webhooksCustomHeaders`, which overwrites a header of the same name. The account's list is left out while the URL is one [a restricted access token set](/docs/api-reference/webhooks-api#changing-the-global-target) (since v2.99.0) |
| An account's own webhook URL | The account's own `webhooksCustomHeaders` only (since v2.83.0; earlier releases also sent the global list) |
| A webhook route | The route's own list only (since v2.82.0; earlier releases added the account's list) |

A header list cannot set `Host`, `Content-Length`, `Transfer-Encoding`, `Connection`, `Expect`, `TE`, `Upgrade` or any `X-EE-Wh-*` header; such entries are ignored.

## Webhook Events

Every event name EmailEngine can send is listed, with its payload, on the [Webhook Events Reference](/docs/reference/webhook-events). The events fall into the same categories the event pickers in the admin interface use, and each event has its own page:

| Group | Events | Sent when |
| --- | --- | --- |
| Messages | [messageNew](/docs/webhooks/messagenew), [messageDeleted](/docs/webhooks/messagedeleted), [messageUpdated](/docs/webhooks/messageupdated), [messageMissing](/docs/webhooks/messagemissing) | A message in a synced folder arrives, is removed, changes flags or labels, or cannot be fetched |
| Sending | [messageSent](/docs/webhooks/messagesent), [messageDeliveryError](/docs/webhooks/messagedeliveryerror), [messageFailed](/docs/webhooks/messagefailed), [messageBounce](/docs/webhooks/messagebounce), [messageComplaint](/docs/webhooks/messagecomplaint) | A queued message is accepted, an SMTP attempt fails, EmailEngine gives up on a message, or a bounce or feedback-loop report arrives |
| Folders | [mailboxNew](/docs/webhooks/mailboxnew), [mailboxDeleted](/docs/webhooks/mailboxdeleted), [mailboxReset](/docs/webhooks/mailboxreset) | A folder appears, disappears, or has to be re-indexed |
| Account and connection | [accountAdded](/docs/webhooks/accountadded), [accountInitialized](/docs/webhooks/accountinitialized), [accountDeleted](/docs/webhooks/accountdeleted), [authenticationSuccess](/docs/webhooks/authenticationsuccess), [authenticationError](/docs/webhooks/authenticationerror), [connectError](/docs/webhooks/connecterror) | An account is registered, finishes its first sync, is removed, or its login or connection succeeds or fails |
| Tracking and lists | [trackOpen](/docs/webhooks/trackopen), [trackClick](/docs/webhooks/trackclick), [listUnsubscribe](/docs/webhooks/listunsubscribe), [listSubscribe](/docs/webhooks/listsubscribe) | A recipient opens a tracked message, clicks a tracked link, or unsubscribes from or re-subscribes to a list |
| Exports | [exportCompleted](/docs/webhooks/exportcompleted), [exportFailed](/docs/webhooks/exportfailed) | A bulk export finishes or fails |
| OAuth2 apps | [oauthSecretExpiring](/docs/webhooks/oauthsecretexpiring) | The client secret of a Microsoft OAuth2 app expires within 30 days, within 7 days, or has expired. Since v2.96.0. `account` is `null`, and the event never goes to a webhook URL set on an account |
| Calendars, Contacts, Tasks, Calendar and contact sync | See [Calendar, contact and task webhooks](/docs/calendars-contacts/webhooks) | A calendar event, contact or task changes, or its sync stops, on accounts that sync them. Since v2.93.0 |

### Inbox-Only Webhooks (inboxNewOnly)

By default `messageNew` is sent for a new message in any monitored folder, the Sent folder included. With the `inboxNewOnly` setting on, the default webhook and account webhooks receive it only for messages that arrive in the Inbox. In the admin interface this is the **Inbox only** checkbox under **New email**.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "inboxNewOnly": true }'
```

Other events are not affected, and neither are [webhook routes](/docs/webhooks/webhook-routing), which select folders with their own filter.

## Webhook Security

### Use HTTPS

A webhook payload carries subjects, addresses, and, with `notifyText` on, message bodies. Use an `https:` target so that the content, and any credentials in the URL or in custom headers, cannot be read in transit.

### Verify Webhook Authenticity

Every webhook is signed. `X-EE-Wh-Signature` is the HMAC-SHA256 of the raw request body, keyed with the `serviceSecret` setting and encoded as base64url without padding. A signature that verifies proves that the request came from your EmailEngine instance and was not altered on the way. A source address check or a secret in a custom header says nothing about the content.

- **The key** is generated when EmailEngine first needs it. Read it as **Service secret** in the **Secrets and encryption** card on **Configuration > Security**, or set a value of your own there or with [`POST /v1/settings`](/docs/api/post-v-1-settings).
- **The input** is the exact bytes received. Parsing the JSON and serializing it again produces different bytes, and the signature then does not match.
- **The comparison** should run in constant time, as `crypto.timingSafeEqual`, `hmac.compare_digest` and `hash_equals` do.

[Create a Webhook Handler](#create-a-webhook-handler) has complete examples for Node.js, Python and PHP.

## Testing Webhooks

Before a receiver exists, point EmailEngine at an inspector that shows every request it gets, such as [webhook.site](https://webhook.site/), and [send a test webhook](#send-a-test-webhook) or cause a real event by sending a message to a connected account. A public inspector sees whatever the payload holds, so use a test mailbox with it.

To reach a receiver on your own machine, expose it with a tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

Use the `https://` address the tunnel prints, with the path of your handler appended, as the webhook URL.

### Tailing Webhooks to a Log File

To watch webhooks over a longer time on your own server, log them to a file and tail it. This logger does not verify signatures, so keep it off a public address.

**Step 1: Create log file**

```bash
sudo touch /var/log/emailengine-webhooks.log
sudo chown www-data /var/log/emailengine-webhooks.log  # Adjust user as needed
```

**Step 2: Create PHP webhook logger**

```php
<?php
// webhook-logger.php

$logFile = '/var/log/emailengine-webhooks.log';

// Read webhook payload
$payload = file_get_contents('php://input');
$headers = getallheaders();

// Create log entry
$logEntry = [
    'timestamp' => date('c'),
    'method' => $_SERVER['REQUEST_METHOD'],
    'headers' => $headers,
    'request' => json_decode($payload, true)
];

// Append to log file
file_put_contents($logFile, json_encode($logEntry) . "\n", FILE_APPEND);

// Respond
http_response_code(200);
header('Content-Type: application/json');
echo json_encode(['success' => true]);
?>
```

**Step 3: Tail the log with jq**

```bash
# Install jq if needed
sudo apt update && sudo apt install -y jq

# Tail and pretty-print webhooks
tail -f /var/log/emailengine-webhooks.log | jq
```

## Debugging Webhooks

When an expected webhook does not arrive, first find out how far it got:

| What you see | Where to look |
| --- | --- |
| A webhook error on **Configuration > Webhooks**, the account page or the route's page | The delivery was attempted and failed: [Inspect Failed Deliveries](#inspect-failed-deliveries) |
| Jobs under **Waiting** or **Delayed** in the webhooks queue | The delivery has not been made yet: [Monitor the Webhook Queue](#monitor-the-webhook-queue) |
| Neither | The event was not produced, or nothing selected it: [Verify Event Generation](#verify-event-generation) |

The last failure of each target is stored as its webhook error: the event, the error message and code, the HTTP status, the URL and the time. The next successful delivery to the same target clears it. A route's error is also in `webhookErrorFlag` of the [route listing](/docs/api-reference/webhooks-api#list-webhook-routes), and the code and status of the default webhook's last error are in [`GET /v1/instance/health`](/docs/api/get-v-1-instance-health) (since v2.99.0).

### Monitor the Webhook Queue {#monitor-the-webhook-queue}

Go to **System > Queues** and open **Webhooks**:

| Tab | Holds |
| --- | --- |
| **Waiting** | Deliveries waiting for a free worker, or for a paused queue to resume |
| **Active** | Deliveries being posted now |
| **Delayed** | Deliveries waiting for their next attempt, or for a [pause](#pauses-for-a-slow-or-busy-receiver) to end |
| **Failed** | Deliveries that were given up on: every attempt is spent, or the failure was final |
| **Completed** | Deliveries the endpoint answered with `2xx`, and events dropped before delivery because no target was set or because a setting changed after they were queued |

Failed deliveries are kept by default. Completed ones are not: to keep them, go to **Configuration > General** and set **Completed job history limit** to, for example, 100. See [Queue Management](/docs/advanced/queue-management#enable-job-retention).

Over the API, [`GET /v1/webhooks/queued`](/docs/api-reference/webhooks-api#list-queued-deliveries) lists the deliveries that have not been made yet (since v2.99.0).

### Inspect Failed Deliveries {#inspect-failed-deliveries}

Open a failed delivery in the queue to see what failed in plain words, such as "The endpoint answered 500", the target, account and event it was for, the attempts made, and, under **Raw queue record**, the payload. A failed delivery can be retried from the same page with a fresh set of attempts. Over the API, use [`GET /v1/webhooks/failed`](/docs/api-reference/webhooks-api#failed-deliveries) and its retry endpoint.

| Failure | Meaning |
| --- | --- |
| A `4xx` status | Your endpoint rejected the request. Check the path, the authentication headers and the signature check |
| A `5xx` status | Your endpoint failed while handling the request |
| `ETIMEDOUT` | The endpoint did not finish answering within the timeout, 30 seconds by default |
| `ECONNREFUSED`, `ENOTFOUND` and other socket errors | The host refuses the connection, does not resolve or is not reachable from the EmailEngine server. Check DNS and firewall rules, and try the URL with `curl` from that server |
| A certificate error | The endpoint's TLS certificate did not validate |
| `EEGRESSBLOCKED`, `EREDIRECTNOTFOLLOWED` | EmailEngine refused the destination, see below |

The body of your endpoint's response is read and discarded, so it is not in the record.

![The page of a failed webhook delivery: the endpoint answered 500, the event, the account, the target and the number of attempts, and a Retry button](/img/screenshots/webhooks/webhook-failed-delivery.png)

#### Blocked destinations and redirects

Two refusals come from EmailEngine rather than from the network:

| Error code | Meaning | Fix |
|------------|---------|-----|
| `EEGRESSBLOCKED` | The destination resolves to an address the egress policy blocks. By default that is the link-local range, where cloud instance metadata services live | Point the webhook at an address the policy allows, or change `EENGINE_WEBHOOK_EGRESS_POLICY` |
| `EREDIRECTNOTFOLLOWED` | The endpoint answered with a redirect. Since v2.75.0 redirects are refused rather than followed, because a permitted host could redirect to a blocked one | Use the endpoint's final URL as the webhook URL |

Both fail the delivery at once, without retries, and both apply to test webhooks as well. `EENGINE_WEBHOOK_EGRESS_POLICY=off` switches the check off and follows redirects again. A target set with a [restricted access token](/docs/webhooks/webhook-routing#restricted-credentials) never follows a redirect, whatever the policy.

See [Webhook Delivery settings](/docs/configuration/environment-variables#webhook-delivery) for the available policies.

### Verify Event Generation {#verify-event-generation}

If nothing was queued, check these in order:

1. **Send webhooks** is switched on, and the event is selected under **Events** (the `webhookEvents` setting) or by a route
2. The **Webhook routing** card on the account's page names the target you expect. An account with a webhook URL of its own does not use the default one
3. For `messageNew`: the message arrived in a folder EmailEngine monitors, and **Inbox only** does not rule that folder out. Check that the API sees it:

   ```bash
   curl "https://emailengine.example.com/v1/account/user123/messages?path=INBOX" \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
   ```

4. The account is connected. An account in an error state reports nothing until it recovers

A message in the Inbox of an IMAP account is normally reported within seconds. Other IMAP folders are checked periodically, every 15 minutes by default, unless they are [sub-connections](/docs/accounts/managing-accounts#enable-sub-connections).

### Accounts on the Gmail API and Microsoft Graph {#accounts-on-the-gmail-api-and-microsoft-graph}

These accounts learn about changes from the provider, so a problem with the change notifications delays or stops their webhooks.

#### Gmail API + Cloud Pub/Sub

A Gmail API application either receives changes in real time through a Cloud Pub/Sub application, or, without one, checks for changes about every 10 minutes, so webhooks arrive up to 10 minutes late. To check the real-time path:

1. Go to **Integrations > OAuth2 Apps**
2. Open the Gmail API application and check the **Change notifications** card: **Mode** should read **Real time with Cloud Pub/Sub**, and the linked Pub/Sub app should show no problem
3. Open the linked Pub/Sub application and verify that the **Pub/Sub topic** card shows **Created** for:
   - Topic
   - Subscription
   - Gmail publisher
4. On the account's page, **Change subscription** should be **Active**

If something is not created:
- The service account lacks the `Pub/Sub Admin` role in the project
- The Pub/Sub API is not enabled
- The Pub/Sub app and the Gmail API app are in different Google Cloud projects
- Invalid credentials

#### Microsoft Graph API

Microsoft Graph posts change notifications to EmailEngine, so these URLs have to be reachable from the internet over HTTPS with a valid certificate:

```text
https://emailengine.example.com/oauth/msg/lifecycle
https://emailengine.example.com/oauth/msg/notification
```

On the account's page, **Change subscription** should be **Created**, with an expiration date in the future. If it is not, check that the [service URL](/docs/configuration/settings) is the public address of the instance and that the OAuth2 application has the scopes it needs. While the subscription is in an error state, new messages are still found by a periodic check, but changes to existing messages and deletions are not reported.

## See Also

- [Webhook events reference](/docs/reference/webhook-events) - Every event and the fields it carries
- [Webhook routes](/docs/webhooks/webhook-routing) - Sending selected events to targets of their own, in the shape the receiver expects
- [Webhooks API](/docs/api-reference/webhooks-api) - The endpoints for targets, routes, tests and queued or failed deliveries
- [Low-code integrations](/docs/integrations/low-code) - Posting events to Slack, Discord, Zapier, Make and n8n through routes
- [Queue management](/docs/advanced/queue-management) - Pausing, retrying and cleaning the queues
