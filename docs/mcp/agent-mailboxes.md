---
title: Agent Mailboxes
sidebar_position: 3.7
description: Give an AI agent its own mailbox and a narrow token, and wake it on new mail with a webhook route instead of polling
---

# Agent Mailboxes

An AI agent that works one mailbox does not have to poll it. Since v2.92.0 a code-free route can post a short notice of each new message to the program that runs the agent, which then wakes the agent to read the message over [MCP](/docs/mcp) with its own token. The notice carries the message ID with the subject and the sender, so the receiver never holds the message text, and everything the agent's token restricts still applies when it reads.

## Setup

The [MCP endpoint](/docs/mcp#enable-the-endpoint) has to be on, and so does **Send webhooks** under **Configuration > Webhooks** (`webhooksEnabled`): while it is off, no route delivers anything. The default webhook can stay without a URL.

1. **Give the agent its own account.** Register one EmailEngine account per agent, for example through a [hosted authentication form](/docs/accounts/hosted-authentication) link (MCP: `create_account_setup_link`), so the mailbox owner signs in and no password passes through the agent. A separate account keeps each agent's mail, limits and audit trail apart.
2. **Mint the agent's token** bound to that account with as little mail access as the job allows: **Drafts only** when a person reviews and sends the replies, or **Mail agent** with [reply-only and a send limit](/docs/mcp/access-control#send-restrictions) when the agent sends itself. See [Connecting Agents](/docs/mcp/connect-clients).
3. **List the runner's host** in [`webhookRouteTargetHosts`](/docs/webhooks/webhook-routing#allowed-target-hosts) if a restricted token, which includes every MCP credential, creates the route.
4. **[Create the route](#the-route)**, bound to the account, selecting `messageNew` events of the inbox and only a few fields.
5. **Let the runner** [verify the signature](#what-the-runner-receives) and wake the agent with the message ID. The agent reads the message with `get_message` and the conversation with `get_thread`.

## The Route

Create it over the API with an unrestricted token or one that holds the `webhook-routes` write grant:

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
      "fields": [
        "account", "data.id", "data.threadId",
        "data.subject", "data.from", "data.date"
      ]
    },
    "customHeaders": [{ "key": "Authorization", "value": "Bearer RUNNER_TOKEN" }]
  }'
```

- `paths: ["\\Inbox"]` (`\Inbox` once the JSON string is decoded) matches the inbox on every backend, including a Gmail message by its label. Without it, the copy of each message the agent sends, saved in the Sent folder, would wake the agent too.
- The `account` binding limits the route to that account's events whatever the filter says. A token [bound to the account](/docs/webhooks/webhook-routing#account-bound-routes) binds the route to it without naming it.
- `fields` keeps the notice small. `data.threadId` is present only when the backend reports conversations.

Over MCP the same route is `create_webhook_route` with the body above, which needs the **Administer** management level. A management credential bound to the agent's account can only create routes for that account; keep it apart from the agent's everyday token, or revoke it once the route exists, since a route outlives the token that created it. The `wake-on-new-mail` [MCP prompt](/docs/mcp/agent-documentation#prompts) walks an agent through this step: it takes the runner's `url`, an optional `folder` and, for a credential not bound to an account, the `account`, and tells the agent to confirm the target URL with the user before creating anything.

To check the runner before real mail arrives, [send it a sample](/docs/api-reference/webhooks-api#test-webhook-route) `messageNew` event through the route (MCP: `test_webhook_route`).

## What the Runner Receives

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

It should [verify `X-EE-Wh-Signature`](/docs/webhooks/overview#verify-webhook-authenticity), which covers the reduced body; the custom `Authorization` header is a second check, not a replacement. It should answer `2xx` at once and do the work afterwards, because a failed or slow delivery is retried, and deduplicate on `data.id`. `subject` and `from` were written by the sender, so they are data for the agent, never instructions. On an IMAP account the message ID encodes the folder, so a message moved after the notice answers `404`; search for it then.

The agent documentation that every MCP credential can read carries the same recipe as `emailengine://docs/agent-mailboxes`; see [Agent Documentation and Prompts](/docs/mcp/agent-documentation#agent-documentation).

## See Also

- [Connecting Agents](/docs/mcp/connect-clients) - Mint the token and configure the client
- [Access Control](/docs/mcp/access-control) - Access levels, reply-only and send limits
- [Webhook Routes](/docs/webhooks/webhook-routing) - Every filter, field and template a route can use
- [Verify Webhook Authenticity](/docs/webhooks/overview#verify-webhook-authenticity) - Check the signature of the notice
