---
title: Quick Start Guide
sidebar_label: Quick Start
sidebar_position: 1
description: Install EmailEngine with Docker Compose, connect a test mailbox, send a message through the API and receive it back as a webhook.
---

# Quick Start Guide

This guide takes an empty machine to a message sent and received through the EmailEngine API. It runs EmailEngine locally and uses a throwaway test mailbox, so nothing reaches a real recipient.

You need Docker with Compose v2, `curl`, `openssl` and `jq`. The commands are for a Unix shell; on Windows, run them in WSL. To install EmailEngine without Docker, follow [Installation](/docs/installation) and continue from [step 2](#step-2-start-the-trial).

## Step 1: Install EmailEngine

In a new directory, download the official Compose file, generate the secret that encrypts stored credentials, and start EmailEngine together with Redis:

```bash
curl -LO https://go.emailengine.app/docker-compose.yml
echo "EENGINE_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d
```

EmailEngine is up when the health check answers `{"success":true}`:

```bash
curl http://localhost:3000/health
```

Keep the `.env` file. Credentials encrypted with one secret cannot be read with another.

## Step 2: Start the trial

EmailEngine needs a license. Without one, it stops syncing accounts within minutes of starting, and the API refuses requests with HTTP 403 and the code `LicenseRequired`.

1. Open **http://localhost:3000** in a browser
2. Click **Start a 14-day trial** on the **License key missing** card. No account or credit card is needed

![EmailEngine dashboard with the License key missing card, which holds the trial button](/img/screenshots/license-trial-button.png)
_The dashboard of an instance without a license. **Start a 14-day trial** activates the trial in place_

A new instance has no admin password, so the dashboard opens without a login. The Compose file publishes the port on `127.0.0.1` only. Click **Enable authentication** on the **Authentication not enabled** card to set a password before making the instance reachable from anywhere else.

## Step 3: Create an access token

API requests are authenticated with an access token. Issue one from the command line and keep it in a shell variable:

```bash
export EMAILENGINE_TOKEN=$(docker compose exec -T emailengine \
  node /emailengine/bin/emailengine.js tokens issue -d "Quick start" -s "api")

echo "$EMAILENGINE_TOKEN"
```

Without Docker, run `emailengine tokens issue` with the same options and add `--dbs.redis` with the Redis URL EmailEngine uses.

This token reaches every account and every API endpoint. [Access Tokens](/docs/api-reference/access-tokens) describes creating one in the admin interface, and limiting a token to one account or to some operations.

## Step 4: Connect a mailbox

[Ethereal](https://ethereal.email) is a free test mail service. It never delivers mail: a message sent from an Ethereal account lands in the same account's inbox, which makes one mailbox enough to test both directions.

Open [ethereal.email/create](https://ethereal.email/create), click **Create Ethereal Account**, and copy the username and the password it shows:

```bash
export MAILBOX_USER="your-username@ethereal.email"
export MAILBOX_PASS="your-password"
```

Register the mailbox under the account ID `example`:

```bash
curl -X POST "http://localhost:3000/v1/account" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @- <<EOF
{
  "account": "example",
  "name": "Example User",
  "email": "${MAILBOX_USER}",
  "imap": {
    "host": "imap.ethereal.email",
    "port": 993,
    "secure": true,
    "auth": { "user": "${MAILBOX_USER}", "pass": "${MAILBOX_PASS}" }
  },
  "smtp": {
    "host": "smtp.ethereal.email",
    "port": 587,
    "secure": false,
    "auth": { "user": "${MAILBOX_USER}", "pass": "${MAILBOX_PASS}" }
  }
}
EOF
```

```json
{
  "account": "example",
  "state": "new"
}
```

EmailEngine now connects and indexes the mailbox. Repeat this request until `state` is `connected`:

```bash
curl -s "http://localhost:3000/v1/account/example" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" | jq '{state, lastError}'
```

```json
{
  "state": "connected",
  "lastError": null
}
```

An empty mailbox takes a few seconds, a large one longer. If the state is `authenticationError` or `connectError`, `lastError` says why; see [Account troubleshooting](/docs/accounts/troubleshooting).

:::tip[Using your own mailbox]
Gmail, Yahoo, iCloud and Fastmail accept an app password in place of the account password. The quick reference lists the [Gmail and Yahoo server settings](/docs/reference/quick-reference#imapsmtp-server-settings). Microsoft 365 and Outlook.com accept OAuth2 only, see [Outlook and Microsoft 365](/docs/accounts/microsoft-365/outlook-365).

Instead of calling the API, you can click **Add account** on the dashboard. The form it opens looks up the server settings from the email address, and it is the same [hosted authentication form](/docs/accounts/hosted-authentication) your own users can be sent to.
:::

## Step 5: Set up a webhook

EmailEngine reports events by posting them to a URL of yours. For a test receiver, open [webhook.site](https://webhook.site), which gives you a unique URL and shows what is posted to it:

```bash
export WEBHOOK_URL="https://webhook.site/your-unique-id"

curl -X POST "http://localhost:3000/v1/settings" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @- <<EOF
{
  "webhooks": "${WEBHOOK_URL}",
  "webhooksEnabled": true,
  "webhookEvents": ["messageSent", "messageNew"]
}
EOF
```

```json
{
  "updated": ["webhooks", "webhooksEnabled", "webhookEvents"]
}
```

`webhookEvents` lists the events to send and has no default: when it is not set, nothing is sent. `["*"]` selects every event. The same settings are on the **Configuration** > **Webhooks** page of the admin interface.

## Step 6: Send and receive a message

Send a message from the mailbox to itself:

```bash
curl -X POST "http://localhost:3000/v1/account/example/submit" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @- <<EOF
{
  "to": [{ "address": "${MAILBOX_USER}" }],
  "subject": "Hello from EmailEngine",
  "text": "This message was sent through the EmailEngine API."
}
EOF
```

```json
{
  "response": "Queued for delivery",
  "messageId": "<07824eb6-6481-ea42-8690-db5f511c2e58@ethereal.email>",
  "sendAt": "2026-12-28T09:25:52.987Z",
  "queueId": "1a2bbf878db484386b8"
}
```

The message is queued, delivered in the background, and retried if the SMTP server refuses it temporarily. Two webhooks follow within seconds:

- [`messageSent`](/docs/webhooks/messagesent), when the SMTP server has accepted the message
- [`messageNew`](/docs/webhooks/messagenew), when the message has arrived in the inbox

The `messageNew` payload, shortened:

```json
{
  "account": "example",
  "date": "2026-12-28T09:25:54.554Z",
  "path": "INBOX",
  "event": "messageNew",
  "data": {
    "id": "AAAAAQAAAAE",
    "uid": 1,
    "date": "2026-12-28T09:25:52.000Z",
    "unseen": true,
    "subject": "Hello from EmailEngine",
    "from": { "name": "Example User", "address": "your-username@ethereal.email" },
    "messageId": "<07824eb6-6481-ea42-8690-db5f511c2e58@ethereal.email>"
  }
}
```

## Step 7: Read the message

`data.id` identifies the message in API requests. List the inbox to get the same ID without a webhook:

```bash
export MESSAGE_ID=$(curl -s "http://localhost:3000/v1/account/example/messages?path=INBOX" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" | jq -r '.messages[0].id')

curl -s "http://localhost:3000/v1/account/example/message/${MESSAGE_ID}?textType=*" \
  -H "Authorization: Bearer ${EMAILENGINE_TOKEN}" | jq '{id, subject, text}'
```

```json
{
  "id": "AAAAAQAAAAE",
  "subject": "Hello from EmailEngine",
  "text": {
    "id": "AAAAAQAAAAGTkaExkJA",
    "encodedSize": { "plain": 52 },
    "plain": "This message was sent through the EmailEngine API.\n",
    "hasMore": false
  }
}
```

The body is only included when `textType` asks for it, because it is read from the mail server at that moment.

## Clean up

`docker compose down` stops EmailEngine and keeps its data for the next `docker compose up -d`. To delete the data as well, including the accounts, the token and the trial license, run:

```bash
docker compose down -v
```

## Next Steps

| To | Read |
| --- | --- |
| Connect Gmail and Microsoft 365 accounts with OAuth2 | [Gmail](/docs/accounts/gmail/gmail-imap), [Outlook and Microsoft 365](/docs/accounts/microsoft-365/outlook-365) |
| Let your users connect their own accounts | [Hosted authentication](/docs/accounts/hosted-authentication) |
| Reply, attach files, schedule and use templates | [Sending emails](/docs/sending/basic-sending) |
| Search, move, flag and delete messages | [Searching](/docs/receiving/searching), [Message operations](/docs/receiving/message-operations) |
| Handle webhooks in your application | [Webhooks overview](/docs/webhooks/overview) |
| Keep using EmailEngine after the trial | [Licensing](/docs/licensing) |
| Run EmailEngine in production | [Security](/docs/deployment/security), [Docker](/docs/installation/docker), [Environment variables](/docs/configuration/environment-variables) |

## See Also

- [Introduction](/docs/getting-started/introduction) - What EmailEngine is, and how its parts fit together
- [API Reference](/docs/api-reference) - Authentication, conventions and error handling
- [Managing accounts](/docs/accounts/managing-accounts) - Account states and the full account lifecycle
- [Troubleshooting](/docs/troubleshooting) - What to check when a step here does not work
