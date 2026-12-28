---
title: Model Context Protocol (MCP)
sidebar_label: Overview
sidebar_position: 1
description: Let AI agents read, search, organize and send email through EmailEngine over the Model Context Protocol
---

# Model Context Protocol (MCP)

EmailEngine ships an MCP server. Point an AI agent at `POST /mcp`, hand it an access token, and the agent can list mailboxes, search and read messages, file them, draft replies and send mail through the email accounts you have already connected, and, where the account has them, work with its calendars, contacts and tasks. With a management credential it can also operate the instance itself: add, reconnect and resume accounts, change settings, manage OAuth2 applications, gateways and templates, and inspect tokens, logs and the license.

[MCP](https://modelcontextprotocol.io/) is the protocol AI clients use to discover and call external tools. EmailEngine implements the server half of it, so any MCP-capable client - a desktop assistant, a coding agent, a web connector, your own application built on an agent framework - can work with email without you writing an integration for each one.

:::tip[Looking for help with EmailEngine itself?]
To let an agent search this documentation, the API reference and the EmailEngine source while it helps you set up an instance, connect the public [Documentation MCP Server](/docs/mcp/documentation-server) at `https://mcp.emailengine.app`. It needs no token and is separate from the endpoint described on this page. The endpoint on your instance carries a smaller set of its own, the [agent documentation](/docs/mcp/agent-documentation), written for an agent that uses the tools.
:::

## What an agent can do

The endpoint exposes two curated tool sets, each behind its own token scope. The **mail tools** work with the contents of the accounts registered on the instance:

| Area | Tools |
|------|-------|
| Accounts | `list_accounts`, `get_account`, `get_server_signatures` |
| Folders | `list_mailboxes`, `create_mailbox`, `update_mailbox`, `delete_mailbox` |
| Reading | `list_messages`, `search_messages`, `get_thread`, `get_message`, `get_message_text`, `get_message_source`, `get_attachment`, `get_message_invitations` |
| Organizing | `update_message`, `move_message`, `delete_message`, `update_messages`, `move_messages`, `delete_messages` |
| Writing | `create_draft`, `send_message`, `send_draft`, `respond_to_invitation`, `create_delivery_test` |
| Sending queue and templates | `get_outbox`, `get_queued_message`, `list_templates`, `get_template` |

The same `mcp` scope also carries the **calendar, contacts and tasks tools**, which a token is granted in a section of its own, so an agent can be given mail without a calendar or the other way round:

| Area | Tools |
|------|-------|
| Calendars | `list_calendars`, `list_events`, `get_event`, `create_event`, `update_event`, `delete_event`, `respond_to_event`, `get_free_busy` |
| Contacts | `list_address_books`, `list_contacts`, `search_contacts`, `get_contact`, `create_contact`, `update_contact`, `delete_contact` |
| Tasks | `list_task_lists`, `list_tasks`, `get_task`, `create_task`, `update_task`, `delete_task` |

They are present while the calendar, contacts and tasks feature is on (the default; `EENGINE_CALENDAR_CONTACTS_ENABLED=false` leaves them out). See [Calendars, Contacts and Tasks](/docs/calendars-contacts) for which accounts have them.

The **management tools** operate the instance, and a token needs the `mcp-manage` scope to be offered any of them:

| Area | Tools |
|------|-------|
| Accounts | `create_account`, `update_account`, `delete_account`, `reconnect_account`, `resume_account`, `sync_account`, `flush_account`, `get_account_logs`, `create_account_setup_link`, `verify_account_settings`, `autodiscover_settings` |
| Settings and queues | `get_settings`, `update_settings`, `check_ai_filter`, `get_queue`, `set_queue_state`, `cancel_queued_message`, `retry_queued_message`, `send_queued_message_now` |
| OAuth2 applications | `list_oauth2_apps`, `get_oauth2_app`, `create_oauth2_app`, `update_oauth2_app`, `delete_oauth2_app`, `verify_oauth2_app`, `get_pubsub_status` |
| SMTP gateways | `list_gateways`, `get_gateway`, `create_gateway`, `update_gateway`, `delete_gateway`, `verify_gateway` |
| Templates | `create_template`, `update_template`, `delete_template`, `delete_account_templates` |
| Suppression lists | `list_blocklists`, `get_blocklist`, `add_to_blocklist`, `remove_from_blocklist`, `delete_blocklist` |
| Webhook routes and target | `list_webhook_routes`, `get_webhook_route`, `create_webhook_route`, `update_webhook_route`, `test_webhook_route`, `check_webhook_route`, `delete_webhook_route`, `set_webhook_target`, `test_webhook_target` |
| Webhook deliveries | `list_queued_webhooks`, `list_failed_webhooks`, `retry_failed_webhook`, `remove_failed_webhook` |
| Access tokens, license, diagnostics | `list_tokens`, `get_token`, `get_token_log`, `revoke_token`, `get_license`, `set_license`, `get_instance_health`, `get_instance_stats`, `check_delivery_test` |

Nothing in either set mints a token or reads a stored credential; see [What an MCP credential can never do](/docs/mcp/access-control#what-an-mcp-credential-can-never-do).

Besides the tools, the endpoint serves:

- **Resources.** Each connected account is published as `emailengine://account/{account}`, so clients that browse resources can see what the credential reaches without calling a tool.
- **Agent documentation.** Every credential, whatever its scopes, is offered documentation written for agents, as `emailengine://docs/` resources and through the `search_docs` tool.
- **Prompts.** Ready-made workflows (`triage-inbox`, `draft-reply`, `diagnose-account`, `add-mailbox`, `wake-on-new-mail`), each offered to the credentials that hold the tools it needs.

The [Tools Reference](/docs/mcp/tools) has the arguments, results and REST endpoint of each tool, and [Agent Documentation and Prompts](/docs/mcp/agent-documentation) covers the other two. To give an agent a mailbox of its own and wake it when mail arrives, see [Agent Mailboxes](/docs/mcp/agent-mailboxes).

## How it works

An MCP tool call is an EmailEngine API request. The endpoint parses JSON-RPC, resolves the named tool to the route it wraps, and dispatches that route in-process with the caller's own credential:

```mermaid
graph LR
    Agent[AI agent<br/>MCP client] -->|JSON-RPC over HTTPS| MCP[POST /mcp]
    MCP -->|same token, same checks| REST["REST route<br/>for example GET /v1/account/{account}/messages"]
    REST --> Mail[IMAP / Gmail API / MS Graph]

    style Agent fill:#e1f5ff
    style MCP fill:#fff4e5
    style REST fill:#e8f5e9
```

This has four consequences:

- **Nothing bypasses REST enforcement.** Scopes, permission narrowing, account binding, IP and referrer restrictions, rate limits and the token audit log all apply to a tool call exactly as they apply to the equivalent REST call.
- **The agent never receives mail credentials.** IMAP passwords and OAuth2 refresh tokens stay in EmailEngine. The agent holds an EmailEngine access token, which you can narrow and revoke at any time.
- **The tool list is per credential.** `tools/list` only advertises tools the calling token can actually use: a token holding one MCP scope is not offered the other scope's tools, a narrowed token loses the tools its record refuses, and an agent does not plan around a call that would come back as a 403. A token bound to one account gets simpler tools too: they stop asking which account to act on.
- **Bodies arrive ready to read.** Since v2.97.0 message text comes back as Markdown, with hidden text and tracking images left out, and the agent can ask for only what the sender wrote this time, without the quoted thread and signature. See [Message bodies](/docs/mcp/tools#message-bodies).

## MCP or the REST API?

Both surfaces reach the same mailboxes, through the same enforcement. They answer different questions.

| | MCP | [REST API](/docs/api-reference) |
|---|---|---|
| Caller | An AI agent deciding what to call | Code you wrote, calling what you decided |
| Surface | Two curated tool sets, one for mail and one for the instance | Every endpoint |
| Discovery | The client fetches the tool list and schemas | You read the docs and write the calls |
| Best for | Assistants, inbox triage, drafting, ad-hoc questions about a mailbox | Applications, sync pipelines, transactional sending |

Build a product feature on the REST API. Use MCP when the caller is a model that has to choose the operation itself.

## Requirements

- **A connected account**, for an agent that works with mail. See [Adding Email Accounts](/docs/accounts). An agent with a management level can also [add accounts itself](/docs/mcp/tools#typical-agent-workflows).
- **HTTPS for anything not on localhost.** MCP clients send a bearer token on every request, and hosted connectors will not accept a plain HTTP endpoint. Put EmailEngine behind [a TLS-terminating proxy](/docs/deployment/nginx-proxy).
- **A Service URL** (**Configuration** > **General**) if you plan to use OAuth sign-in. The OAuth metadata has to publish a fixed public address, which a request-derived one cannot provide.

Google has rules of its own for AI agents that work with Gmail API accounts, from 1 February 2027. See [Google's AI Rules and API Quotas](/docs/accounts/gmail/google-ai-rules).

## Enable the endpoint

MCP is behind two switches, and both have to be on.

### 1. The deployment gate

`EENGINE_MCP_ENABLED` decides whether the `/mcp` routes are registered at all. It defaults to `true`, so there is usually nothing to do here. Set it to `false` to leave MCP out of an instance entirely - the routes then do not exist and the settings below have no effect:

```bash
EENGINE_MCP_ENABLED=false
```

The equivalent config file setting is `[mcp] enabled = false`, and the CLI flag is `--mcp.enabled=false`. Changing it requires a restart.

### 2. The runtime setting

`mcpEnabled` turns the endpoint on. It is **off** by default. In the admin interface, open **Configuration** > **MCP**, tick **Enable the MCP endpoint** in the **Endpoint** card and save:

![The Endpoint card with the MCP endpoint and the OAuth sign-in of web connectors switched on](/img/screenshots/mcp-settings.png)
_The Endpoint card: the endpoint switch, and the OAuth sign-in switch used by web connectors_

The same setting over the API:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer $EE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "mcpEnabled": true }'
```

Or as [prepared settings](/docs/configuration/prepared-settings) at startup:

```bash
EENGINE_SETTINGS='{"mcpEnabled":true}'
```

The second checkbox, **Let web connectors sign in with OAuth** (the `mcpOAuthEnabled` setting), is only needed for clients that cannot be configured with a token you paste in. See [Connecting Agents](/docs/mcp/connect-clients#web-connectors-oauth-sign-in).

Both switches are among the settings a narrowed token may never read or write, so an agent connected over MCP cannot turn the endpoint or OAuth sign-in on for itself, whatever its management level.

While the endpoint is off, every request to it answers `404` with a message naming the switch:

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "MCP support is not enabled on this instance. An admin can turn it on under Configuration > MCP, or by setting mcpEnabled"
}
```

## Check that it works

Ask for the tool catalog the way a client would, with any access token that opens the endpoint:

```bash
curl -X POST "https://emailengine.example.com/mcp" \
  -H "Authorization: Bearer $EE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }'
```

The response lists the tools this token can call, with their descriptions and argument schemas. If it lists fewer than you expect, see [What a credential sees](/docs/mcp/access-control#what-a-credential-sees). The endpoint is not part of the [OpenAPI document](/docs/api-reference/openapi-spec).

## Version history

| Version | Change |
|---------|--------|
| v2.79.2 | MCP support, with the mail tools |
| v2.80.1 | The management tools and the `mcp-manage` scope |
| v2.92.0 | Agent documentation, prompts, send restrictions and the Drafts only level. MCP support is no longer labeled beta |
| v2.93.0 | Meeting invitations, calendars, contacts and tasks |
| v2.97.0 | Message bodies as Markdown |
| v2.99.0 | Instance health, queued webhook deliveries, webhook filter checks, and the global webhook target |

The [Tools Reference](/docs/mcp/tools#version-history) lists the version each tool was added in.

## See Also

- [Connecting Agents](/docs/mcp/connect-clients) - generate a token, paste the configuration into a client, or let a web connector sign itself in
- [Tools Reference](/docs/mcp/tools) - every tool, its arguments and what it returns
- [Access Control](/docs/mcp/access-control) - scopes, access levels, account binding and what an agent can never reach
- [Protocol Reference](/docs/mcp/protocol) - protocol revisions, methods, error codes and the OAuth endpoints, for client developers
- [Resources for Coding Agents](/docs/reference/agent-skill) - the EmailEngine Agent Skill and `llms.txt`, for an agent writing code against EmailEngine
- [Email MCP server](https://emailengine.app/email-mcp-server) - what agents can do with a mailbox and when another tool fits better, for deciding rather than setting up
- [AI Processing](/docs/receiving/ai-processing) - EmailEngine's built-in AI processing of incoming mail, which is a different feature
