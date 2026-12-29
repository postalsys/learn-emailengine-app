---
title: AI Agent Reference
sidebar_position: 6
description: Quick reference for AI coding assistants building EmailEngine integrations
---

# EmailEngine AI Agent Reference

This page is a condensed overview of the EmailEngine API for AI coding assistants: every endpoint, the webhook events, the MCP tools, error codes, and request examples to adapt. For the other resources written for coding agents (the EmailEngine Agent Skill, `/llms.txt`, `/llms-full.txt` and `/capabilities.json`), see [Resources for Coding Agents](/docs/reference/agent-skill).

## What EmailEngine Does

EmailEngine is a **self-hosted email API gateway** that provides REST API access to email accounts via:
- IMAP/SMTP protocols
- Gmail API (native)
- Microsoft Graph API (native)
- OAuth2 authentication

Since 2.93.0 it also serves the calendars, contacts and tasks of those accounts (Microsoft Graph, the Google APIs, or CalDAV and CardDAV for IMAP accounts), with sync webhooks. See [Calendars, Contacts and Tasks](/docs/calendars-contacts).

**Key value proposition:** Instead of dealing with IMAP/SMTP protocols directly, developers interact with a single REST API. EmailEngine handles connection management, authentication, synchronization, and real-time notifications via webhooks.

## Quick Facts

| Aspect | Details |
|--------|---------|
| Reference version | EmailEngine 2.100.0 (the OpenAPI spec this page is checked against) |
| API Style | RESTful JSON |
| Authentication | Bearer token (`Authorization: Bearer TOKEN`) |
| Base URL | `https://emailengine.example.com/v1` (a fresh local install listens on `http://127.0.0.1:3000`) |
| Webhooks | HTTP POST to configured endpoint |
| Data Storage | Redis (credentials encrypted with `EENGINE_SECRET`) |
| Message Storage | None - fetched from mail server on demand |
| Admin Auth | Password + TOTP, passkeys (WebAuthn), SSO (OpenID Connect, Okta) |
| AI Agents | MCP server at `POST /mcp`, off by default. Token scopes `mcp` (mail tools, and the calendar, contacts and tasks tools) and `mcp-manage` (instance management tools), see [MCP](/docs/mcp) |
| Calendars, contacts, tasks | `/v1/account/{account}/calendars`, `/events`, `/addressbooks`, `/contacts/search`, `/tasklists` and below, since 2.93.0. On by default; `EENGINE_CALENDAR_CONTACTS_ENABLED=false` leaves them out |

## Core Capabilities Matrix

| Capability | Endpoint | Key Parameters |
|------------|----------|----------------|
| **Register account** | `POST /v1/account` | `account`, `imap`, `smtp`, or `oauth2` |
| **List accounts** | `GET /v1/accounts` | `page`, `pageSize`, `state`, `type`, `domain`, `query` |
| **Get account** | `GET /v1/account/{account}` | - |
| **Update account** | `PUT /v1/account/{account}` | Partial updates supported |
| **Delete account** | `DELETE /v1/account/{account}` | optional `?revoke=true` to also revoke the OAuth2 grant, or `?revoke=required` to delete only once the grant is revoked (`RevocationNotConfirmed` otherwise, since 2.87.0); the outcome is reported under `revocation` |
| **Reconnect account** | `PUT /v1/account/{account}/reconnect` | `reconnect: true`; answers `{"reconnect": false}` when syncing was switched off after repeated authentication failures |
| **Resume account** | `PUT /v1/account/{account}/resume` | No body. Lifts the switch-off after repeated authentication failures and reconnects; `409` `NotSwitchedOff` when there is none (since 2.85.0) |
| **Send email** | `POST /v1/account/{account}/submit` | `to`, `subject`, `text`/`html` |
| **Send stored draft** | `POST /v1/account/{account}/message/{message}/submit` | optional delivery options |
| **List messages** | `GET /v1/account/{account}/messages` | `path`, `page`, `pageSize` (Gmail API accounts return at most 50 per page, 200 with `compact`), `compact` (short entries, since 2.92.0; `hasAttachments` instead of the attachment list since 2.100.0, a third of the Gmail API quota) |
| **Get message** | `GET /v1/account/{account}/message/{message}` | `textType` (`plain`, `html`, `*`, and since 2.97.0 `markdown`: one Markdown rendering in `text.markdown`), `webSafeHtml` (sanitized HTML; turns on `preProcessHtml` and `embedAttachedImages` unless `embedAttachedImages=false`), `newContentOnly` (drops quoted history and signatures from the rendered body, since 2.97.0) |
| **Get message text** | `GET /v1/account/{account}/text/{text}` | `textType`, `maxBytes`, `webSafeHtml` (returns a single sanitized HTML rendering), `newContentOnly` |
| **Search messages** | `POST /v1/account/{account}/search` | `path` query parameter (required), `search` object in the body, `compact` query parameter (since 2.92.0) |
| **Get conversation** | `GET /v1/account/{account}/thread/{thread}` | `threadId` in the path; optional `path`, `limit` (1-100), `compact`. Oldest first (since 2.92.0) |
| **Update message** | `PUT /v1/account/{account}/message/{message}` | `flags` and `labels`, each `{ add, delete, set }` |
| **Delete message** | `DELETE /v1/account/{account}/message/{message}` | - |
| **Move message** | `PUT /v1/account/{account}/message/{message}/move` | `path` (destination) |
| **Download attachment** | `GET /v1/account/{account}/attachment/{attachment}` | - |
| **List mailboxes** | `GET /v1/account/{account}/mailboxes` | - |
| **Create mailbox** | `POST /v1/account/{account}/mailbox` | `path` |
| **Delete mailbox** | `DELETE /v1/account/{account}/mailbox` | `path` |
| **Configure webhooks** | `POST /v1/settings` | `webhooks`, `webhookEvents` |
| **Manage templates** | `POST /v1/templates/template` | `name`, `content`, `format` |
| **View outbox** | `GET /v1/outbox` | `state` (`delayed`, `waiting`, `active`, `failed`) and `account` filters, and `GET /v1/account/{account}/outbox` for an account-bound token (all since 2.86.0) |
| **Cancel queued email** | `DELETE /v1/outbox/{queueId}` | - |
| **Retry failed email** | `POST /v1/outbox/{queueId}/retry` | No body. Only while the failed message's content is still kept; `409` `NotFailed` or `ContentGone` otherwise (since 2.84.0) |
| **Send scheduled email now** | `POST /v1/outbox/{queueId}/promote` | No body. `409` `NotDelayed` when the message is not delayed (since 2.84.0) |
| **Replay failed webhook** | `POST /v1/webhooks/failed/{delivery}/retry` | Delivery ID from `GET /v1/webhooks/failed` (since 2.86.0) |
| **Generate auth form** | `POST /v1/authentication/form` | `account`, `redirectUrl`, optional `skipServerSettings`. `409` `MissingServiceURLSetup` while `serviceUrl` is unset |
| **Read meeting invitations** | `GET /v1/account/{account}/message/{message}/invitations` | Returns `invitations` from the message's calendar parts (since 2.93.0) |
| **Answer a meeting invitation** | `POST /v1/account/{account}/message/{message}/rsvp` | `status` (`accepted`, `tentative`, `declined`), optional `comment`, `uid`, `attachment`. A send: answered in the calendar when the account has calendar access (`calendarUpdated: true`), otherwise queued as an iCalendar email (`queueId`) (since 2.93.0) |
| **List events** | `GET /v1/account/{account}/events` | `start`, `end` (required window), `calendars`, `q`, `expand`, paging (since 2.93.0) |
| **Create event** | `POST /v1/account/{account}/calendar/{calendar}/event` | `start` (required), `end`, `title`, `attendees`, `notify` (`all`, `external`, `none`); `primary` names the default calendar (since 2.93.0) |
| **Check free/busy** | `POST /v1/account/{account}/freebusy` | `start`, `end`, `addresses` (since 2.93.0) |
| **Search contacts** | `GET /v1/account/{account}/contacts/search` | `q` (since 2.93.0) |
| **Create task** | `POST /v1/account/{account}/tasklist/{taskList}/task` | `title` (required), `notes`, `status`, `due`, `priority` (since 2.93.0) |

## Complete API Endpoints

### Account Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/account` | Register new email account |
| `GET` | `/v1/accounts` | List all accounts (paginated) |
| `GET` | `/v1/account/{account}` | Get account details and status |
| `PUT` | `/v1/account/{account}` | Update account configuration |
| `DELETE` | `/v1/account/{account}` | Delete account |
| `PUT` | `/v1/account/{account}/reconnect` | Force reconnection |
| `PUT` | `/v1/account/{account}/resume` | Resume an account switched off after authentication failures |
| `PUT` | `/v1/account/{account}/flush` | Reset sync state, re-index |
| `PUT` | `/v1/account/{account}/sync` | Trigger immediate sync |
| `GET` | `/v1/account/{account}/calendar-contacts` | Calendar, contacts and tasks status: backend, access and sync state (since 2.93.0) |
| `GET` | `/v1/account/{account}/oauth-token` | Get current OAuth2 access token |
| `POST` | `/v1/verifyAccount` | Test account credentials |
| `POST` | `/v1/authentication/form` | Generate hosted auth form URL |
| `GET` | `/v1/autoconfig` | Auto-detect IMAP/SMTP settings. Anonymous, `diagnostics` permission group |
| `POST` | `/v1/autoconfig` | Auto-detect IMAP/SMTP settings, offering credentials to a server that refuses anonymous autodiscovery such as hosted Exchange. `provisioning` permission group, since v2.81.0 |
| `GET` | `/v1/account/{account}/server-signatures` | List server signatures for account |

### Message Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/messages` | List messages in mailbox |
| `GET` | `/v1/account/{account}/message/{message}` | Get message details |
| `GET` | `/v1/account/{account}/message/{message}/source` | Get raw RFC822 source |
| `PUT` | `/v1/account/{account}/message/{message}` | Update flags/labels |
| `DELETE` | `/v1/account/{account}/message/{message}` | Delete message |
| `PUT` | `/v1/account/{account}/message/{message}/move` | Move to another mailbox |
| `POST` | `/v1/account/{account}/message` | Upload message to mailbox |
| `POST` | `/v1/account/{account}/search` | Search messages |
| `GET` | `/v1/account/{account}/thread/{thread}` | Messages of one conversation, oldest first (since 2.92.0) |
| `GET` | `/v1/account/{account}/text/{text}` | Get message text part |
| `GET` | `/v1/account/{account}/message/{message}/invitations` | Meeting invitations the message carries (since 2.93.0) |
| `GET` | `/v1/account/{account}/attachment/{attachment}` | Download attachment |

### Bulk Message Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `PUT` | `/v1/account/{account}/messages` | Update flags or labels on every message matching a search |
| `PUT` | `/v1/account/{account}/messages/move` | Move multiple messages |
| `PUT` | `/v1/account/{account}/messages/delete` | Delete multiple messages |

### Export Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/account/{account}/export` | Create new bulk message export |
| `GET` | `/v1/account/{account}/exports` | List account exports (paginated) |
| `GET` | `/v1/account/{account}/export/{exportId}` | Get export status and details |
| `GET` | `/v1/account/{account}/export/{exportId}/download` | Download completed export file |
| `DELETE` | `/v1/account/{account}/export/{exportId}` | Cancel or delete export |

### Mailbox Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/mailboxes` | List all mailboxes/folders |
| `POST` | `/v1/account/{account}/mailbox` | Create mailbox |
| `PUT` | `/v1/account/{account}/mailbox` | Rename mailbox |
| `DELETE` | `/v1/account/{account}/mailbox` | Delete mailbox |

### Sending Emails

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/account/{account}/submit` | Send/queue email |
| `POST` | `/v1/account/{account}/message/{message}/submit` | Send a stored draft by message ID |
| `POST` | `/v1/account/{account}/message/{message}/rsvp` | Answer a meeting invitation received by email (since 2.93.0) |
| `GET` | `/v1/outbox` | List queued emails; filter with `state` and `account` |
| `GET` | `/v1/outbox/{queueId}` | Get queued email details |
| `DELETE` | `/v1/outbox/{queueId}` | Cancel queued email, removing its stored content |
| `POST` | `/v1/outbox/{queueId}/retry` | Retry a failed email with a fresh set of delivery attempts, while its content is still kept (since 2.84.0) |
| `POST` | `/v1/outbox/{queueId}/promote` | Send a delayed email now (since 2.84.0) |
| `GET` | `/v1/account/{account}/outbox` | List one account's queued emails, reachable with an account-bound token (since 2.86.0) |
| `GET` | `/v1/account/{account}/outbox/{queueId}` | Get one of the account's queued emails (since 2.86.0) |
| `DELETE` | `/v1/account/{account}/outbox/{queueId}` | Cancel one of the account's queued emails (since 2.86.0) |
| `POST` | `/v1/account/{account}/outbox/{queueId}/retry` | Retry, scoped to the account (since 2.86.0) |
| `POST` | `/v1/account/{account}/outbox/{queueId}/promote` | Send now, scoped to the account (since 2.86.0) |

### Calendars, Contacts and Tasks

Since 2.93.0. `primary` names the default calendar, address book or task list. Permission groups `calendar`, `contacts`, `tasks`, which a token's `permissions` record has to name. Details: [Calendars, Contacts and Tasks](/docs/calendars-contacts).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/calendars` | List calendars |
| `POST` | `/v1/account/{account}/calendars` | Create a calendar |
| `GET` | `/v1/account/{account}/calendar/{calendar}` | Get a calendar |
| `PUT` | `/v1/account/{account}/calendar/{calendar}` | Update a calendar |
| `DELETE` | `/v1/account/{account}/calendar/{calendar}` | Delete a calendar |
| `GET` | `/v1/account/{account}/events` | List events of every calendar in a window |
| `GET` | `/v1/account/{account}/calendar/{calendar}/events` | List events of one calendar |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event` | Create an event |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event/import` | Import an event from iCalendar |
| `GET` | `/v1/account/{account}/calendar/{calendar}/event/{event}` | Get an event |
| `PUT` | `/v1/account/{account}/calendar/{calendar}/event/{event}` | Update an event |
| `DELETE` | `/v1/account/{account}/calendar/{calendar}/event/{event}` | Delete or cancel an event |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event/{event}/rsvp` | Answer an event invitation |
| `GET` | `/v1/account/{account}/calendar/{calendar}/event/{event}/ics` | Download an event as iCalendar |
| `GET` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachments` | List event attachments |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachments` | Add an event attachment |
| `GET` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachment/{attachment}` | Download an event attachment |
| `DELETE` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachment/{attachment}` | Delete an event attachment |
| `POST` | `/v1/account/{account}/freebusy` | Check free/busy |
| `GET` | `/v1/account/{account}/addressbooks` | List address books |
| `POST` | `/v1/account/{account}/addressbooks` | Create an address book |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}` | Get an address book |
| `PUT` | `/v1/account/{account}/addressbook/{addressBook}` | Rename an address book |
| `DELETE` | `/v1/account/{account}/addressbook/{addressBook}` | Delete an address book |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contacts` | List contacts |
| `GET` | `/v1/account/{account}/contacts/search` | Search contacts in every address book |
| `POST` | `/v1/account/{account}/addressbook/{addressBook}/contact` | Create a contact |
| `POST` | `/v1/account/{account}/addressbook/{addressBook}/contacts/import` | Import contacts from vCard |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}` | Get a contact |
| `PUT` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}` | Update a contact |
| `DELETE` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}` | Delete a contact |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/vcf` | Download a contact as vCard |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/photo` | Download a contact photo |
| `PUT` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/photo` | Set a contact photo |
| `DELETE` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/photo` | Remove a contact photo |
| `GET` | `/v1/account/{account}/tasklists` | List task lists |
| `POST` | `/v1/account/{account}/tasklists` | Create a task list |
| `GET` | `/v1/account/{account}/tasklist/{taskList}` | Get a task list |
| `PUT` | `/v1/account/{account}/tasklist/{taskList}` | Rename a task list |
| `DELETE` | `/v1/account/{account}/tasklist/{taskList}` | Delete a task list |
| `GET` | `/v1/account/{account}/tasklist/{taskList}/tasks` | List tasks |
| `POST` | `/v1/account/{account}/tasklist/{taskList}/task` | Create a task |
| `GET` | `/v1/account/{account}/tasklist/{taskList}/task/{task}` | Get a task |
| `PUT` | `/v1/account/{account}/tasklist/{taskList}/task/{task}` | Change a task |
| `DELETE` | `/v1/account/{account}/tasklist/{taskList}/task/{task}` | Delete a task |

Account fields `calendarSync`, `contactSync`, `taskSync` switch the sync webhooks per account; `dav` holds an IMAP account's CalDAV and CardDAV settings. Creating, changing, answering or cancelling an event with attendees emails them, as a calendar client would.

### Templates

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/templates` | List all templates |
| `POST` | `/v1/templates/template` | Create template |
| `GET` | `/v1/templates/template/{template}` | Get template |
| `PUT` | `/v1/templates/template/{template}` | Update template |
| `DELETE` | `/v1/templates/template/{template}` | Delete template |
| `DELETE` | `/v1/templates/account/{account}` | Delete all templates for an account |

### Settings & Configuration

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/settings` | Read settings, each named as a query parameter (`?webhooksEnabled=true`) |
| `POST` | `/v1/settings` | Update settings |
| `GET` | `/v1/settings/queue/{queue}` | Whether the `notify` or `submit` queue is paused, and its job counts |
| `POST` | `/v1/settings/aiFilter/check` | Whether the stored `openAiPreProcessingFilter` selects an email, given as `message`. Nothing is sent to the AI provider (since 2.99.0) |
| `PUT` | `/v1/settings/queue/{queue}` | Pause or resume a queue |

### Webhooks

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/webhookRoutes` | List webhook routes |
| `GET` | `/v1/webhookRoutes/webhookRoute/{webhookRoute}` | Get a webhook route |
| `POST` | `/v1/webhookRoutes` | Create a webhook route: `name`, `targetUrl`, and either `filter` (code-free: `events`, `accounts`, `paths`, `conditions`, and `fields` or `template`) or `content` scripts, which are deprecated and stop running after 2027-07-01 (since 2.92.0) |
| `PUT` | `/v1/webhookRoutes/webhookRoute/{webhookRoute}` | Change a webhook route; only the fields sent change (since 2.92.0) |
| `POST` | `/v1/webhookRoutes/webhookRoute/{webhookRoute}/test` | Post a signed `test` event, or with `event` a sample of a real event (since 2.97.0), to the route's target (since 2.92.0) |
| `POST` | `/v1/webhookRoutes/webhookRoute/{webhookRoute}/check` | Whether the route's stored filter selects an event, given as `event` (a sample) or `payload`; `matches`, `reason` or `body`. Nothing is delivered (since 2.99.0) |
| `DELETE` | `/v1/webhookRoutes/webhookRoute/{webhookRoute}` | Delete a webhook route (since 2.92.0) |
| `PUT` | `/v1/webhooks/target` | Set the global webhook target, `targetUrl`. Permission group `webhook-target`. A restricted token: only https hosts in `webhookRouteTargetHosts`, refused while global custom headers are set (`CustomHeadersSet`) (since 2.99.0) |
| `POST` | `/v1/webhooks/test` | Send a signed `test` event, or with `event` a sample of a real event (since 2.97.0), to the global webhook target, or to a route's target with `webhookRoute`, and report whether it was accepted (since 2.86.0) |
| `GET` | `/v1/webhooks/queued` | List deliveries not made yet, one `state` at a time: `waiting` (default), `delayed`, `active`; `account` and `webhookRoute` filter (since 2.99.0) |
| `GET` | `/v1/account/{account}/webhooks/queued` | The same for one account (since 2.99.0) |
| `GET` | `/v1/webhooks/failed` | List webhook deliveries that failed for good, most recent first; `account` filters (since 2.86.0) |
| `POST` | `/v1/webhooks/failed/{delivery}/retry` | Queue a failed delivery again with a fresh set of attempts, same target and payload (since 2.86.0) |
| `DELETE` | `/v1/webhooks/failed/{delivery}` | Remove a failed delivery (since 2.86.0) |
| `GET` | `/v1/account/{account}/webhooks/failed` | List one account's failed deliveries (since 2.86.0) |
| `POST` | `/v1/account/{account}/webhooks/failed/{delivery}/retry` | Retry, scoped to the account (since 2.86.0) |
| `DELETE` | `/v1/account/{account}/webhooks/failed/{delivery}` | Remove, scoped to the account (since 2.86.0) |

Since 2.92.0 webhook routes can be written through the API (before that, only in the dashboard). Writing needs the `webhook-routes` permission group, which a token record has to name. Only an unrestricted API token (no `permissions`, no account binding, no MCP scope) may write `content` scripts; every other token writes the code-free `filter`, may target only https hosts listed in the privileged `webhookRouteTargetHosts` setting (empty by default), cannot target the instance itself, and is capped at 50 routes per account-bound token and 500 restricted routes per instance. An account-bound token's routes are bound to its account and deliver only its events. Routes report `createdBy`/`updatedBy` (token id or `admin`). Route scripts (`content.fn`, `content.map`) are deprecated and stop running after 2027-07-01; the filter's `conditions` (`{ field, op, values, caseSensitive }`, ops `equals`, `notEquals`, `contains`, `notContains`, `startsWith`, `endsWith`, `exists`, `notExists`, all must hold, case ignored by default) replace a filter script, and `fields` or a `template` (a JSON object whose strings hold `{{path|path|"default"}}` placeholders, and since 2.96.1 an optional trailing `|truncate:N`) replace a map script. Low-code recipes (Slack, Discord, Zapier, Make, n8n): https://learn.emailengine.app/docs/integrations/low-code. Webhook delivery itself is configured via `POST /v1/settings` (`webhooks`, `webhooksEnabled`, `webhookEvents`).

### OAuth2 Applications

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/oauth2` | List OAuth2 apps |
| `POST` | `/v1/oauth2` | Register OAuth2 app |
| `GET` | `/v1/oauth2/{app}` | Get OAuth2 app. Microsoft apps carry `secretExpiry` (`expiresAt`, `daysLeft`, `level`, `source`, `status`, `reason`) since 2.96.0 |
| `PUT` | `/v1/oauth2/{app}` | Update OAuth2 app. `clientSecretExpiresAt` sets the client secret expiry by hand for a Microsoft app whose date EmailEngine cannot read (since 2.96.0) |
| `DELETE` | `/v1/oauth2/{app}` | Delete OAuth2 app |
| `POST` | `/v1/oauth2/{app}/verify` | Verify OAuth2 app setup (read-only diagnostic) |

### SMTP Gateway

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/gateways` | List SMTP gateways |
| `POST` | `/v1/gateway` | Register gateway |
| `GET` | `/v1/gateway/{gateway}` | Get gateway |
| `PUT` | `/v1/gateway/edit/{gateway}` | Update gateway |
| `DELETE` | `/v1/gateway/{gateway}` | Delete gateway |
| `POST` | `/v1/gateway/{gateway}/verify` | Connect and authenticate with the stored settings; sends and stores nothing (since 2.86.0) |

### Access Tokens

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/tokens` | List tokens, each with `id`, the SHA-256 hash identifying it. Add `?account={account}` to narrow it to one account |
| `POST` | `/v1/tokens` | Create token. `restrictions` takes `addresses`, `referrers`, `rateLimit` and, since 2.92.0, `replyOnly` and `sendRateLimit` (`maxMessages`, `timeWindow`) |
| `GET` | `/v1/tokens/{token}` | Get one token's metadata |
| `GET` | `/v1/tokens/{token}/log` | Read the token's audit log (`page`, `pageSize` up to 200), while the `tokenAuditLog` setting is on. Retention: `tokenLogEntries` (1000) and `tokenLogAge` (7 days), overridden by `EENGINE_TOKEN_LOG_ENTRIES` and `EENGINE_TOKEN_LOG_AGE` |
| `DELETE` | `/v1/tokens/{token}` | Delete token (accepts the token value or its `id` hash) |

Send restrictions (since 2.92.0) apply to every sending route (`/submit`, draft submit, delivery test, and since 2.93.0 the invitation `rsvp`), so to the MCP send tools too; an outbox retry or send-now counts one message against `sendRateLimit`. `replyOnly`: a send must be `reference.message` with `action` `reply` or `reply-all` and no `to`, `cc`, `bcc`, `replyTo`, `envelope`, `headers`, `attachments`, `mailMerge`, `template` or `raw`; draft submit, invitation answers, delivery tests and storing a message (`POST /v1/account/{account}/message`, MCP `create_draft`) are refused (403 `ReplyOnly`, with `field` when a field caused it); the token cannot log in to the SMTP server or the IMAP proxy, or be minted with the `smtp` or `imap-proxy` scope. `sendRateLimit` counts messages (one per mail merge entry, none for `dryRun`), refuses over the limit with 429 `SendRateLimited` plus `ttl` and `Retry-After`, and 451 on the SMTP server. A restricted token can only mint tokens that keep its send restrictions.

### Blocklists

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/blocklists` | List blocklists |
| `GET` | `/v1/blocklist/{listId}` | Get blocklist entries |
| `POST` | `/v1/blocklist/{listId}` | Add to blocklist |
| `DELETE` | `/v1/blocklist/{listId}` | Remove from blocklist |
| `DELETE` | `/v1/blocklists/{listId}` | Delete a whole blocklist with every address on it (since 2.86.0) |

### Monitoring & Stats

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/stats` | Get usage statistics |
| `GET` | `/v1/instance/health` | What needs attention: `status` (`ok`, `warning`, `error`), `issues`, and the state of license, workers, queues, webhooks, AI processing, servers, TLS and OAuth2 apps. Answers 200 whatever the status (since 2.99.0) |
| `GET` | `/v1/logs/{account}` | Get account logs |
| `DELETE` | `/v1/logs/{account}` | Clear the account's stored logs; logging continues (since 2.86.0) |
| `GET` | `/v1/changes` | Server-Sent Events stream of account state changes, not a list |
| `GET` | `/v1/license` | Get license info |
| `POST` | `/v1/license` | Register a license key |
| `DELETE` | `/v1/license` | Remove the license key |
| `GET` | `/v1/pubsub/status` | List Pub/Sub subscription status |

### Deliverability Testing

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/delivery-test/account/{account}` | Start delivery test |
| `GET` | `/v1/delivery-test/check/{deliveryTest}` | Check test results |

## MCP Endpoint (AI Agents)

EmailEngine also serves the Model Context Protocol, so an AI agent can call a curated tool set instead of the REST API. Off by default; an admin enables it under Configuration > MCP (`mcpEnabled` setting). Full docs: [MCP for AI Agents](/docs/mcp).

Not to be confused with the public documentation MCP server at `https://mcp.emailengine.app` (no authentication, read-only): its tools `search_docs`, `read_page`, `get_api_operation`, `search_changelog`, `search_code` and `read_source` search this documentation, the OpenAPI spec and the source of the latest release. See [Documentation MCP Server](/docs/mcp/documentation-server).

| Aspect | Details |
|--------|---------|
| Endpoint | `POST /mcp` |
| Transport | Streamable HTTP, JSON-RPC 2.0, stateless (no session id) |
| Protocol revisions | `2026-07-28` (modern, per-request `_meta` plus mirrored headers), `2025-11-25` and `2025-06-18` (legacy `initialize` handshake) |
| Authentication | `Authorization: Bearer <token>`. Prefer a token with the `mcp` scope (mail tools), the `mcp-manage` scope (instance management tools) or both; either opens this endpoint only and is refused by `/v1` |
| Methods | `initialize`, `server/discover`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `resources/templates/list`, `prompts/list`, `prompts/get`, `subscriptions/listen` |
| Resources | `emailengine://account/{account}` per connected account, then `emailengine://docs/{slug}` agent documents (`getting-started`, `search`, `sending`, `webhooks`, `webhook-routes`, `agent-mailboxes`, `calendar`, `backends`, `admin-tasks`, `errors`, since 2.92.0; `calendar` since 2.93.0, `admin-tasks` since 2.99.0) |
| Prompts | `triage-inbox`, `draft-reply`, `diagnose-account`, `add-mailbox`, `wake-on-new-mail`, each listed only for a credential offered every tool it needs (since 2.92.0) |
| OAuth | `mcpOAuthEnabled` plus a Service URL adds dynamic client registration and an authorization code + PKCE flow for web connectors |

Every tool call is dispatched as the equivalent REST request with the caller's own credential, so scopes, permission narrowing, account binding, IP and referrer restrictions, rate limits, send restrictions and the audit log all apply unchanged. On the `2026-07-28` revision, a `tools/call` of a sending tool whose `_meta` declares form elicitation first answers `resultType: "input_required"` with an `elicitation/create` form (`confirm_send`) and a signed `requestState`; the client retries with `inputResponses` and the state, and only `accept` with `confirm: true` sends (since 2.92.0). `tools/list` is filtered per credential, and a token bound to one account gets tools with no `account` argument (the binding is applied on dispatch).

Every credential is also offered `search_docs` (since 2.92.0), a builtin tool that wraps no route and searches the agent documents above; a failed tool result ends with a pointer to the matching document. See [Agent Documentation and Prompts](/docs/mcp/agent-documentation). The instance's `search_docs` is not the one on the public documentation server.

Tool schemas are narrower than the endpoints they wrap: operator-level fields are hidden (`send_message` has no `gateway`, `envelope`, `headers`, `raw`, tracking or `mailMerge`), rendering options are pinned, and every paged listing caps `pageSize` at 100. `list_messages`, `search_messages` and `get_thread` always return the short `compact=true` entry form. `get_message` returns the body inline as Markdown in `text.markdown` (32768-byte budget, `text.hasMore` when longer); `get_message_text` returns it in `markdown` with a 65536-byte budget. `newContentOnly` on either leaves out quoted history, signatures and disclaimers. Before 2.97.0 both returned sanitized HTML. A tool result is truncated above 128 KB.

### MCP Tools

Each tool wraps one REST operation and inherits its permission grant. The mail tools and the calendar, contacts and tasks tools are admitted by the `mcp` scope, the management tools by `mcp-manage`; `list_accounts`, `get_account`, `get_server_signatures`, `get_outbox`, `get_queued_message`, `list_templates` and `get_template` are in both tables.

**Mail tools** (`mcp` scope)

| Tool | Behavior | Wraps |
|------|----------|-------|
| `list_accounts` | read-only | `GET /v1/accounts` |
| `get_account` | read-only | `GET /v1/account/{account}` |
| `get_server_signatures` | read-only | `GET /v1/account/{account}/server-signatures` (since 2.86.0) |
| `list_mailboxes` | read-only | `GET /v1/account/{account}/mailboxes` |
| `create_mailbox` | write | `POST /v1/account/{account}/mailbox` |
| `update_mailbox` | write | `PUT /v1/account/{account}/mailbox` |
| `delete_mailbox` | destructive | `DELETE /v1/account/{account}/mailbox` |
| `list_messages` | read-only | `GET /v1/account/{account}/messages` |
| `search_messages` | read-only | `POST /v1/account/{account}/search` |
| `get_thread` | read-only | `GET /v1/account/{account}/thread/{thread}` (since 2.92.0) |
| `get_message` | read-only | `GET /v1/account/{account}/message/{message}` (body inline) |
| `get_message_text` | read-only | `GET /v1/account/{account}/text/{text}` |
| `get_message_source` | read-only | `GET /v1/account/{account}/message/{message}/source` (since 2.86.0) |
| `get_attachment` | read-only | `GET /v1/account/{account}/attachment/{attachment}` |
| `get_message_invitations` | read-only | `GET /v1/account/{account}/message/{message}/invitations` (since 2.93.0) |
| `update_message` | write | `PUT /v1/account/{account}/message/{message}` |
| `move_message` | write | `PUT /v1/account/{account}/message/{message}/move` |
| `delete_message` | destructive | `DELETE /v1/account/{account}/message/{message}` |
| `update_messages` | write | `PUT /v1/account/{account}/messages` |
| `move_messages` | write | `PUT /v1/account/{account}/messages/move` (`source` is the folder searched, `path` the target) |
| `delete_messages` | destructive | `PUT /v1/account/{account}/messages/delete` |
| `create_draft` | write | `POST /v1/account/{account}/message` |
| `send_message` | sends email | `POST /v1/account/{account}/submit` |
| `send_draft` | sends email | `POST /v1/account/{account}/message/{message}/submit` |
| `respond_to_invitation` | sends email | `POST /v1/account/{account}/message/{message}/rsvp` (since 2.93.0) |
| `create_delivery_test` | sends email | `POST /v1/delivery-test/account/{account}` |
| `get_outbox` | read-only | `GET /v1/outbox` |
| `get_queued_message` | read-only | `GET /v1/outbox/{queueId}` |
| `list_templates` | read-only | `GET /v1/templates` |
| `get_template` | read-only | `GET /v1/templates/template/{template}` |

**Calendar, contacts and tasks tools** (`mcp` scope, own access section, since 2.93.0, while the feature is on)

| Tool | Behavior | Wraps |
|------|----------|-------|
| `list_calendars` | read-only | `GET /v1/account/{account}/calendars` |
| `list_events` | read-only | `GET /v1/account/{account}/events` |
| `get_event` | read-only | `GET /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `create_event` | write, emails attendees | `POST /v1/account/{account}/calendar/{calendar}/event` |
| `update_event` | write, emails attendees | `PUT /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `delete_event` | destructive | `DELETE /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `respond_to_event` | write, emails the organizer | `POST /v1/account/{account}/calendar/{calendar}/event/{event}/rsvp` |
| `get_free_busy` | read-only | `POST /v1/account/{account}/freebusy` |
| `list_address_books` | read-only | `GET /v1/account/{account}/addressbooks` |
| `list_contacts` | read-only | `GET /v1/account/{account}/addressbook/{addressBook}/contacts` |
| `search_contacts` | read-only | `GET /v1/account/{account}/contacts/search` |
| `get_contact` | read-only | `GET /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `create_contact` | write | `POST /v1/account/{account}/addressbook/{addressBook}/contact` |
| `update_contact` | write | `PUT /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `delete_contact` | destructive | `DELETE /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `list_task_lists` | read-only | `GET /v1/account/{account}/tasklists` |
| `list_tasks` | read-only | `GET /v1/account/{account}/tasklist/{taskList}/tasks` |
| `get_task` | read-only | `GET /v1/account/{account}/tasklist/{taskList}/task/{task}` |
| `create_task` | write | `POST /v1/account/{account}/tasklist/{taskList}/task` |
| `update_task` | write | `PUT /v1/account/{account}/tasklist/{taskList}/task/{task}` |
| `delete_task` | destructive | `DELETE /v1/account/{account}/tasklist/{taskList}/task/{task}` |

**Instance management tools** (`mcp-manage` scope, since 2.80.1)

| Tool | Behavior | Wraps |
|------|----------|-------|
| `create_account` | write | `POST /v1/account` |
| `update_account` | write | `PUT /v1/account/{account}` |
| `delete_account` | destructive | `DELETE /v1/account/{account}` |
| `reconnect_account` | write | `PUT /v1/account/{account}/reconnect` |
| `resume_account` | write | `PUT /v1/account/{account}/resume` |
| `sync_account` | write | `PUT /v1/account/{account}/sync` |
| `flush_account` | destructive | `PUT /v1/account/{account}/flush` |
| `create_account_setup_link` | write | `POST /v1/authentication/form` |
| `verify_account_settings` | read-only, connects to the named host | `POST /v1/verifyAccount` |
| `autodiscover_settings` | read-only | `GET /v1/autoconfig` |
| `get_account_logs` | read-only | `GET /v1/logs/{account}` |
| `get_settings` | read-only | `GET /v1/settings` (privileged keys hidden) |
| `update_settings` | write | `POST /v1/settings` (privileged keys hidden) |
| `get_queue` | read-only | `GET /v1/settings/queue/{queue}` |
| `set_queue_state` | write | `PUT /v1/settings/queue/{queue}` |
| `cancel_queued_message` | destructive | `DELETE /v1/outbox/{queueId}` |
| `retry_queued_message` | write | `POST /v1/outbox/{queueId}/retry` (since 2.84.0) |
| `send_queued_message_now` | write | `POST /v1/outbox/{queueId}/promote` (since 2.84.0) |
| `list_oauth2_apps` | read-only | `GET /v1/oauth2` |
| `get_oauth2_app` | read-only | `GET /v1/oauth2/{app}` |
| `create_oauth2_app` | write | `POST /v1/oauth2` |
| `update_oauth2_app` | write | `PUT /v1/oauth2/{app}` |
| `delete_oauth2_app` | destructive | `DELETE /v1/oauth2/{app}` |
| `verify_oauth2_app` | read-only | `POST /v1/oauth2/{app}/verify` |
| `list_gateways` | read-only | `GET /v1/gateways` |
| `get_gateway` | read-only | `GET /v1/gateway/{gateway}` |
| `create_gateway` | write | `POST /v1/gateway` |
| `update_gateway` | write | `PUT /v1/gateway/edit/{gateway}` |
| `delete_gateway` | destructive | `DELETE /v1/gateway/{gateway}` |
| `verify_gateway` | read-only | `POST /v1/gateway/{gateway}/verify` (since 2.86.0) |
| `list_tokens` | read-only | `GET /v1/tokens` |
| `get_token` | read-only | `GET /v1/tokens/{token}` |
| `get_token_log` | read-only | `GET /v1/tokens/{token}/log` |
| `revoke_token` | destructive | `DELETE /v1/tokens/{token}` |
| `get_license` | read-only | `GET /v1/license` |
| `set_license` | write | `POST /v1/license` |
| `create_template` | write | `POST /v1/templates/template` |
| `update_template` | write | `PUT /v1/templates/template/{template}` |
| `delete_template` | destructive | `DELETE /v1/templates/template/{template}` |
| `delete_account_templates` | destructive | `DELETE /v1/templates/account/{account}` |
| `list_blocklists` | read-only | `GET /v1/blocklists` |
| `get_blocklist` | read-only | `GET /v1/blocklist/{listId}` |
| `add_to_blocklist` | write | `POST /v1/blocklist/{listId}` |
| `remove_from_blocklist` | destructive | `DELETE /v1/blocklist/{listId}` |
| `delete_blocklist` | destructive | `DELETE /v1/blocklists/{listId}` (since 2.86.0) |
| `list_webhook_routes` | read-only | `GET /v1/webhookRoutes` |
| `get_webhook_route` | read-only | `GET /v1/webhookRoutes/webhookRoute/{webhookRoute}` |
| `create_webhook_route` | write, open-world | `POST /v1/webhookRoutes` (since 2.92.0, Administer only, no `content`) |
| `update_webhook_route` | write, open-world | `PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}` (since 2.92.0, Administer only, no `content`) |
| `test_webhook_route` | write, open-world | `POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test` (since 2.92.0, Administer only) |
| `delete_webhook_route` | destructive | `DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}` (since 2.92.0, Administer only) |
| `check_webhook_route` | read-only | `POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check` (since 2.99.0) |
| `set_webhook_target` | write, open-world | `PUT /v1/webhooks/target` (since 2.99.0, Administer only) |
| `test_webhook_target` | write, open-world | `POST /v1/webhooks/test` (since 2.99.0, Operate and Administer) |
| `list_queued_webhooks` | read-only | `GET /v1/webhooks/queued` (since 2.99.0) |
| `list_failed_webhooks` | read-only | `GET /v1/webhooks/failed` (since 2.86.0) |
| `retry_failed_webhook` | write | `POST /v1/webhooks/failed/{delivery}/retry` (since 2.86.0) |
| `remove_failed_webhook` | destructive | `DELETE /v1/webhooks/failed/{delivery}` (since 2.86.0) |
| `get_instance_stats` | read-only | `GET /v1/stats` |
| `get_instance_health` | read-only | `GET /v1/instance/health` (since 2.99.0) |
| `check_ai_filter` | read-only | `POST /v1/settings/aiFilter/check` (since 2.99.0) |
| `get_pubsub_status` | read-only | `GET /v1/pubsub/status` |
| `check_delivery_test` | read-only | `GET /v1/delivery-test/check/{deliveryTest}` |

No tool mints a token, reads an account's live OAuth2 access token, removes the license, exports a mailbox or subscribes to the change stream.

### MCP Access Levels

A token minted for an agent is narrowed per section, and every section can be declined. The consent page, the admin generator and the token form all mint the same records: `permissions.grants` listing the exact (action, group) pairs of the approved levels, so a consent never grows to include a tool shipped later.

| Section | Scope | Level | Grants |
|---------|-------|-------|--------|
| Instance management | `mcp-manage` | Observe (default) | `read` on `account`, `settings`, `oauth2`, `license`, `token`, `gateway`, `webhook`, `blocklist`, `template`, `outbox`, `diagnostics`, `logs` and `webhook-deliveries` |
| | | Operate | Observe, plus `read` on `provisioning` and `write` on `account`, `settings`, `oauth2`, `license`, `provisioning`, `blocklist`, `template`, `outbox` and `webhook-deliveries`, and on `webhook` (since 2.99.0) |
| | | Administer | Operate, plus `destructive` on `account`, `oauth2`, `token`, `gateway`, `blocklist`, `template`, `outbox` and `webhook-deliveries`, `write` and `destructive` on `webhook-routes` (since 2.92.0), and `write` on `webhook-target` (since 2.99.0) |
| Email access | `mcp` | None (default) | No mail tools |
| | | Read-only | `read` on `account`, `mailbox`, `message`, `outbox` and `template` |
| | | Drafts only (since 2.92.0) | Read-only, plus `write` on `mailbox` and `message`: `create_draft`, no sending or deleting |
| | | Mail agent | Read-only, plus `write` on `mailbox` and `message` and `send` on `submit` |
| | | Full access | Mail agent, plus `destructive` on `mailbox` and `message` |
| Calendars, contacts and tasks (since 2.93.0) | `mcp` | None (default) | No calendar, contacts or tasks tools |
| | | Read-only | `read` on `account`, `calendar`, `contacts` and `tasks` |
| | | Calendar assistant | Read-only, plus `write` on `calendar`, `contacts` and `tasks` |
| | | Full access | Calendar assistant, plus `destructive` on `calendar`, `contacts` and `tasks` |

A level that can send (Mail agent, Full access) is offered the send restrictions (reply-only, send limit, 20 per hour prefilled) on all three minting pages. The `webhook-routes` and `webhook-target` writes and the `webhook` write (the test event) are admitted to an `mcp-manage` token, and the `calendar`, `contacts` and `tasks` pairs to an `mcp` token, only when its permissions record names them, never to one without a record. The CLI mints the management and email sections only.

Bind an agent token to one account whenever possible - a bound credential loses every tool that takes no `account` argument (the instance-wide listings and the management tools), reaches nothing else, and its remaining tools drop the `account` argument.

Replies and forwards go through the `reference` block on `send_message` and `create_draft`: `{message, action: reply|reply-all|forward, inline, forwardAttachments}`. EmailEngine derives the subject, the recipients and the threading headers from the referenced message.

## Webhook Events

### Message Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `messageNew` | New email received | `data.id`, `data.from`, `data.to`, `data.subject`, `data.text` |
| `messageDeleted` | Email deleted | `data.id` |
| `messageUpdated` | Flags/labels changed | `data.id`, `data.changes` |
| `messageMissing` | Message not found | `data.id` |

### Delivery Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `messageSent` | The outgoing mail server or provider accepted the email | `data.messageId`, `data.response` |
| `messageDeliveryError` | Delivery attempt failed | `data.error`, `data.job.attemptsMade` |
| `messageFailed` | Delivery permanently failed | `data.error`, `data.messageId` |
| `messageBounce` | Bounce notification received | `data.recipient`, `data.bounceMessage` |
| `messageComplaint` | Spam complaint (ARF) | `data.complaintMessage`, `data.arf`, `data.headers` |

### Account Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `accountAdded` | Account registered | `account` |
| `accountDeleted` | Account removed | `account` |
| `accountInitialized` | Account ready, first sync done | `account`, `data.initialized` |
| `authenticationError` | Auth failed | `account`, `data.response` |
| `authenticationSuccess` | Auth succeeded | `account` |
| `connectError` | Connection failed | `account`, `data.response` |

### Mailbox Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `mailboxNew` | Folder created | `data.path` |
| `mailboxDeleted` | Folder deleted | `data.path` |
| `mailboxReset` | Stored message IDs for the folder are no longer valid | `data.path`, `data.reason` |

### Tracking Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `trackOpen` | Email opened | `data.messageId`, `data.remoteAddress`, `data.userAgent` |
| `trackClick` | Link clicked | `data.messageId`, `data.url` |
| `listUnsubscribe` | User unsubscribed | `data.recipient` |
| `listSubscribe` | User re-subscribed | `data.recipient` |

### Export Events

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `exportCompleted` | Export finished successfully | `data.exportId`, `data.messagesExported`, `data.bytesWritten` |
| `exportFailed` | Export failed | `data.exportId`, `data.error` |

### OAuth2 App Events

Since 2.96.0. About an OAuth2 app, not an account: `account` is `null`, and the event goes only to the global webhook URL and to webhook routes not bound to an account.

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `oauthSecretExpiring` | A Microsoft OAuth2 app's client secret expires within 30 days, within 7 days, or has expired; sent once per secret at each | `data.app`, `data.expiresAt`, `data.daysLeft`, `data.level` (`warning`, `danger`, `expired`), `data.source` (`graph`, `manual`) |

### Calendar, Contacts and Tasks Events

Since 2.93.0, while the feature is on and the account syncs that kind of data. Full table: [Webhook Events Reference](/docs/reference/webhook-events#calendars-contacts-and-tasks).

| Event | Description | Key Payload Fields |
|-------|-------------|-------------------|
| `calendarEventNew`, `calendarEventUpdated` | Event created or changed | The event, `data.calendar` |
| `calendarEventDeleted` | Event or one occurrence deleted | `data.id`, `data.calendar` |
| `calendarNew`, `calendarDeleted`, `calendarReset` | Calendar added, removed or resynced | `data.calendar` |
| `contactNew`, `contactUpdated` | Contact created or changed | The contact, `data.addressBook` |
| `contactDeleted` | Contact deleted | `data.id`, `data.addressBook` |
| `addressBookNew`, `addressBookDeleted`, `addressBookReset` | Address book added, removed or resynced | `data.addressBook` |
| `taskNew`, `taskUpdated` | Task created or changed | The task, `data.taskList` |
| `taskDeleted` | Task deleted | `data.id`, `data.taskList` |
| `taskListNew`, `taskListDeleted`, `taskListReset` | Task list added, removed or resynced | `data.taskList` |
| `accountScopesMissing` | Sync is on but the authorization lacks the access | `data.feature` |
| `pimSyncError` | Sync stopped for the account | `data.feature`, `data.code`, `data.error` |

## Common Patterns

### Pattern 1: Register an IMAP/SMTP Account

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@example.com",
    "imap": {
      "host": "imap.example.com",
      "port": 993,
      "secure": true,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    },
    "smtp": {
      "host": "smtp.example.com",
      "port": 465,
      "secure": true,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    }
  }'
```

With `secure: false` (ports 143 and 587) the connection must upgrade with STARTTLS or it fails. `imap.requireTLS: false` and `smtp.requireTLS: false` allow cleartext for a server that has no TLS at all; see [STARTTLS](/docs/accounts/imap-smtp#starttls).

### Pattern 2: Register OAuth2 Account (Gmail/Outlook/Mail.ru)

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@gmail.com",
    "oauth2": {
      "provider": "OAUTH_APP_ID",
      "refreshToken": "REFRESH_TOKEN",
      "auth": {
        "user": "john@gmail.com"
      }
    }
  }'
```

### Pattern 3: Send a Simple Email

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{"address": "recipient@example.com", "name": "Recipient"}],
    "subject": "Hello",
    "text": "Plain text body",
    "html": "<p>HTML body</p>"
  }'
```

### Pattern 4: Send Email with Attachments

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{"address": "recipient@example.com"}],
    "subject": "Document attached",
    "text": "Please find the document attached.",
    "attachments": [
      {
        "filename": "document.pdf",
        "content": "JVBERi0xLjQKJcfsj6IK",
        "contentType": "application/pdf"
      }
    ]
  }'
```

### Pattern 5: Reply to an Email

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{"address": "original-sender@example.com"}],
    "subject": "Re: Original Subject",
    "text": "My reply",
    "reference": {
      "message": "ORIGINAL_MESSAGE_ID",
      "action": "reply"
    }
  }'
```

### Pattern 6: Forward an Email

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{"address": "forward-to@example.com"}],
    "subject": "Fwd: Original Subject",
    "text": "Forwarding this email",
    "reference": {
      "message": "ORIGINAL_MESSAGE_ID",
      "action": "forward"
    }
  }'
```

### Pattern 7: Search Messages

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "search": {
      "from": "sender@example.com",
      "subject": "invoice",
      "unseen": true,
      "since": "2024-01-01"
    }
  }'
```

### Pattern 8: Configure Webhooks

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageSent", "messageFailed"]
  }'
```

### Pattern 9: Handle Webhook (Node.js)

```javascript
const crypto = require('crypto');
const express = require('express');
const app = express();

// The signature covers the exact bytes received, so read the raw body.
// The limit has to fit message text and attachments; the default is 100 KB
app.post('/webhooks', express.raw({ type: 'application/json', limit: '20mb' }), (req, res) => {
  // SERVICE_SECRET is the serviceSecret setting of the instance
  const expected = Buffer.from(
    crypto.createHmac('sha256', process.env.SERVICE_SECRET).update(req.body).digest('base64url')
  );
  const given = Buffer.from(req.get('X-EE-Wh-Signature') || '');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return res.sendStatus(401);
  }

  const { event, account, data } = JSON.parse(req.body);
  switch (event) {
    case 'messageNew':
      // New email: data.id, data.from, data.to, data.subject
      break;
    case 'messageSent':
      // Accepted by the mail server: data.messageId, data.queueId
      break;
    case 'messageFailed':
      // EmailEngine gave up: data.error, data.queueId
      break;
  }

  // Answer once the event is stored or queued: anything else than 2xx, or no answer within
  // 30 seconds, is retried. Deduplicate on the X-EE-Wh-Event-Id header, the same on every retry
  res.sendStatus(200);
});
```

Full receiver examples: [Create a Webhook Handler](/docs/webhooks/overview#create-a-webhook-handler).

### Pattern 10: List and Paginate Messages

```bash
# First page (20 messages)
curl "https://emailengine.example.com/v1/account/user123/messages?path=INBOX&pageSize=20" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# Next page: nextPageCursor of the previous response, until it is null
curl "https://emailengine.example.com/v1/account/user123/messages?path=INBOX&pageSize=20&cursor=NEXT_PAGE_CURSOR" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Cursors work on every account type. A zero-based `page` parameter works on IMAP accounts only.

### Pattern 11: Mail Merge (Bulk Personalized Emails)

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "subject": "Hello {{params.name}}",
    "html": "<p>Dear {{params.name}}, your order #{{params.orderId}} is ready.</p>",
    "mailMerge": [
      {
        "to": {"address": "alice@example.com"},
        "params": {"name": "Alice", "orderId": "1001"}
      },
      {
        "to": {"address": "bob@example.com"},
        "params": {"name": "Bob", "orderId": "1002"}
      }
    ]
  }'
```

`to` of an entry is one address object, not a list. See [Mail Merge](/docs/sending/mail-merge).

### Pattern 12: Generate Hosted Authentication Form

```bash
# Generate form URL
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "new-user",
    "name": "New User",
    "redirectUrl": "https://your-app.com/settings"
  }'

# Response: {"url": "https://emailengine.example.com/accounts/new?data=..."}
# Redirect user to this URL to complete authentication

# Add "expectedEmail" to reject the setup unless the user authenticates as that
# address. Stored on the account, so it also covers later links that omit it.
# Comparison is exact apart from case, so Gmail dot/googlemail/+tag variants
# are rejected - pass the address exactly as the provider reports it.
# A rejected setup is NOT redirected to redirectUrl: EmailEngine shows the user
# both addresses and a button to retry. Only success redirects.
# Clear it with PUT /v1/account/{account} {"expectedEmail": null}
```

## Account Types

| Type | Value | Description | Requirements |
|------|-------|-------------|--------------|
| IMAP/SMTP | `imap` | Standard email protocol | Host, port, credentials |
| Gmail OAuth2 | `gmail` | Gmail via OAuth2 + IMAP | OAuth2 app, refresh token |
| Gmail API | `gmail` | Gmail native API | OAuth2 app; Cloud Pub/Sub for real-time changes, polled about every 10 minutes without it |
| Gmail Service Account | `gmailService` | Google Workspace domain-wide | Service account key |
| Outlook OAuth2 | `outlook` | Microsoft via OAuth2 | Azure AD app, refresh token |
| MS Graph API | `outlook` | Microsoft native API | Azure AD app, graph subscription |
| Outlook Application Access | `outlookService` | Microsoft 365 via client credentials | Azure AD app, tenant ID |
| Mail.ru OAuth2 | `mailRu` | Mail.ru via OAuth2 + IMAP | OAuth2 app, refresh token |

The `type` field in an account response is derived, not stored. A Microsoft 365 shared mailbox (`oauth2.auth.delegatedUser`, optionally with another account's credentials through `oauth2.auth.delegatedAccount`) has the type of its OAuth2 app. Besides the values above, `type` can be `sending` (SMTP-only account, no IMAP or OAuth2 configuration), `oauth2` (the account references an OAuth2 application that no longer exists), and, for old records with a `delegatedAccount` and no `oauth2.provider`, `delegated`, or `invalid` when the other account cannot be resolved. A request cannot ask for these four.

## Account States

| State | Description | Next Steps |
|-------|-------------|------------|
| `init` | Being initialized | Wait |
| `connecting` | Establishing connection | Wait |
| `syncing` | Initial or periodic sync in progress | Wait |
| `connected` | Active and operational | Ready for API calls |
| `disconnected` | Connection lost | Will auto-reconnect |
| `authenticationError` | Credentials rejected | Update credentials or re-authorize |
| `connectError` | Network/server error | Check connectivity |
| `paused` | Paused by the operator on the server, for example after an import (since 2.100.0), or a flush is running | The operator runs `emailengine accounts start`; there is no API request for it |
| `unset` | Not syncing: no IMAP or OAuth2 configuration is set, or syncing was switched off, by the operator (`imap.disabled`) or automatically after repeated authentication failures (`authFailureDisabledAt` is set) | Finish setup, or supply working credentials to lift an automatic switch-off |

## Account Object

`GET /v1/account/{account}` returns these fields. `GET /v1/accounts` returns a subset per entry: `account`, `name`, `email`, `type`, `app`, `state`, `webhooks`, `proxy`, `smtpEhloName`, `counters`, `syncTime`, `authFailureDisabledAt`, `lastError` and, for delegated accounts, `delegationError`.

| Field | Type | Description |
|-------|------|-------------|
| `account` | string | Account ID |
| `name`, `email` | string | Display name and default address |
| `state` | string | One of the states above |
| `type` | string | `imap`, `gmail`, `gmailService`, `outlook`, `outlookService`, `mailRu`, `oauth2`, `delegated`, `sending` or `invalid` |
| `app` | string | OAuth2 application ID, for OAuth2 accounts |
| `imap` | object | Stored IMAP settings with the password masked. `imap.disabled: true` means syncing is switched off |
| `smtp` | object | Stored SMTP settings with the password masked |
| `oauth2` | object | OAuth2 grant details (provider, user, scopes, token expiry), no secrets |
| `authFailureDisabledAt` | string or null | Read-only. When the authentication-failure safety net switched syncing off, or `null`. `imap.disabled` is also the operator's own send-only switch, so this is what tells an automatic disable from a deliberate one. Supplying working credentials (re-authorize an OAuth2 account, or save new IMAP settings) lifts it |
| `sendOnly` | boolean | The account sends mail but does not sync a mailbox |
| `lastError` | object | Most recent error (`response`, `serverResponseCode`) |
| `syncTime` | string | Last sync time (IMAP accounts) |
| `connections` | integer | Open IMAP connections (IMAP accounts) |
| `counters` | object | Event counters |
| `quota` | object or `false` | Mailbox quota, only with `?quota=true`. `false` when the server reports none and for Gmail API and MS Graph accounts |
| `webhooks` | string | Account-specific webhook URL |
| `notifyFrom` | string or null | Only send webhooks for messages received after this date |
| `subconnections`, `path` | array | Extra folders watched in real time, and the folders synced at all |

Since 2.79.4 both re-authorization through the hosted form and `PUT /v1/account/{account}` with working credentials clear `authFailureDisabledAt` and reconnect the account.

## Error Handling

### HTTP Status Codes

| Code | Meaning | Action |
|------|---------|--------|
| `200` | Success | - |
| `400` | Bad Request | Check request parameters |
| `401` | Unauthorized | Verify API token |
| `403` | Forbidden | Check token permissions |
| `404` | Not Found | Verify account/message ID |
| `409` | Conflict | The entity is not in a state that allows the action; `code` says why |
| `413` | Payload Too Large | Reduce the message size |
| `422` | Unprocessable Entity | The account's backend cannot do this (for example a label filter on a non-Gmail IMAP account). Do not retry |
| `429` | Rate Limited | Retry after `ttl` seconds from the body |
| `500` | Server Error | Retry after delay |
| `502` | Bad Gateway | The mail server or provider gave an unusable answer |
| `503` | Unavailable | The account is not connected; the body carries `state` and a `code` |
| `504` | Gateway Timeout | A worker thread did not answer within `EENGINE_TIMEOUT` |

### Error Response Format

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "Requested message was not found",
  "code": "MessageNotFound"
}
```

`error` carries the HTTP status phrase, not the explanation. Read `message`. Every response also has an `X-Request-Id` header, the `req.id` of its log records (since 2.97.0).

### Common Error Codes

| Code | Description |
|------|-------------|
| `MessageNotFound` | 404, message does not exist |
| `FolderNotFound` | 404, mailbox path does not exist |
| `AllMailNotAvailable` | 404, `\All` listed or searched on an IMAP account without an All Mail folder; read one folder at a time (since 2.92.0) |
| `NotFound` | 404, the account, template, webhook route, OAuth2 app, queued email or other entity does not exist. The default for a 404 without a code of its own (since 2.86.0) |
| `GatewayNotFound` | 404, the SMTP gateway does not exist |
| `UnknownToken`, `ExpiredToken`, `InvalidToken` | 401, the access token does not exist, has expired or is malformed (since 2.79.8) |
| `EENVELOPE` | 400, a submission has an address that cannot be written into a message; `message` names it (since 2.99.0) |
| `CustomHeadersSet` | 403, a restricted token changed the global webhook target while custom headers are set for it (since 2.99.0) |
| `SMTPUnavailable` | 404, the account has no SMTP or OAuth2 configuration to send with |
| `AccountAlreadyExists` | 400, the OAuth2 user is already bound to another account under the same OAuth2 application (re-registering an account ID is an update, not an error) |
| `ReplyOnly` | 403, a reply-only token sent something other than a plain reply; `field` names what to drop (since 2.92.0) |
| `SendRateLimited` | 429, the token's send limit is used up; nothing was queued, retry after `ttl` (since 2.92.0) |
| `ScriptsNotAllowed`, `ScriptedRouteLocked`, `TargetHostNotAllowed`, `SelfTarget`, `RouteLimitReached`, `AccountMismatch` | 403, a restricted token's webhook route write was refused (since 2.92.0). `TargetHostNotAllowed` and `SelfTarget` also refuse a global webhook target (since 2.99.0) |
| `FilterAccountMismatch` | 400, a bound webhook route's `filter.accounts` names another account (since 2.92.0) |
| `MissingServerExtension` | 422, the IMAP server lacks an extension the request needs |
| `NotFailed`, `NotDelayed`, `ContentGone` | 409, a queued email or webhook delivery is not in the state a retry or send-now needs, or a failed email's content is gone (resubmit it) |
| `NotSwitchedOff` | 409, `PUT /v1/account/{account}/resume` on an account EmailEngine did not switch off |
| `MissingServiceURLSetup` | 409, a hosted form link requested while `serviceUrl` is unset (since 2.92.0; 500 before) |
| `LicenseRequired` | 403, the instance has no valid license key (since 2.92.0) |
| `EAccountLimit` | 403, a limited license's account cap refuses a new account, or the account is held above the cap (since 2.94.0) |
| `CalendarNotFound`, `EventNotFound`, `AddressBookNotFound`, `ContactNotFound`, `TaskListNotFound`, `TaskNotFound` | 404, the calendar, contacts or tasks item does not exist (since 2.93.0) |
| `CalendarAccessMissing`, `ContactsAccessMissing`, `TasksAccessMissing`, `ReadOnlyAccess` | 403, the account's authorization lacks that access, or allows reading only (since 2.93.0) |
| `InvitationNotFound` | 404, the message carries no matching meeting invitation (since 2.93.0) |
| `RevocationNotConfirmed` | 409 or 502, `DELETE /v1/account/{account}?revoke=required` and the grant was not revoked; the account is kept. 502 can be retried (since 2.87.0) |
| `NotYetConnected` | 503, the account has not connected yet |
| `AuthenticationFails` | 503, the account's credentials are rejected |
| `ConnectionError` | 503, the mail server cannot be reached |
| `NotSyncing` | 503, syncing is switched off for the account (state `unset`) |
| `AccountPaused` | 503, the operator paused the account on the server; submissions are refused too (since 2.100.0) |
| `IMAPUnavailable` | 503, the account's IMAP connection is not up right now |
| `Timeout` | 504, a worker thread did not answer in time |

Validation failures are a `400` with `message: "Invalid input"`, a `fields` array and no `code`. A `401` without any token, and the `403` answers for a missing scope (`requestedScope`), permission (`requiredPermission`) or account binding, carry no `code` either.

## Decision Trees

### Choosing Account Type

```mermaid
flowchart TD
    A[Email Provider?] --> B{Gmail personal?}
    B -->|Yes| C[Gmail OAuth2<br/>IMAP or API]
    B -->|No| D{Google Workspace<br/>domain-wide?}
    D -->|Yes| E[Service Account]
    D -->|No| F{Microsoft 365 /<br/>Outlook.com?}
    F -->|Yes| G[Outlook OAuth2<br/>IMAP or MS Graph]
    F -->|No| H{Yahoo / AOL /<br/>Verizon?}
    H -->|Yes| I[IMAP/SMTP<br/>with app password]
    H -->|No| J[IMAP/SMTP<br/>with credentials]
```

### Gmail API vs Gmail IMAP

```mermaid
flowchart TD
    A[Gmail Account Setup] --> B{Need limited OAuth2 scopes?<br/>gmail.readonly, gmail.modify}
    B -->|Yes| C[Gmail API<br/>required for limited scopes]
    B -->|No| D{Need maximum<br/>listing performance?}
    D -->|Yes| E[Gmail IMAP<br/>faster listing]
    D -->|No| F{Need real-time<br/>push notifications?}
    F -->|Yes| G[Gmail API<br/>uses Cloud Pub/Sub]
    F -->|No| H[Either works<br/>Gmail API recommended]
```

### MS Graph vs Outlook IMAP

```mermaid
flowchart TD
    A[Microsoft Account Setup] --> AA{Need app-level access<br/>without user login?}
    AA -->|Yes| AB[outlookService<br/>Client Credentials]
    AA -->|No| B{Need shared<br/>mailbox access?}
    B -->|Yes| C[MS Graph API]
    B -->|No| D{Need advanced search?}
    D -->|Yes| E[Outlook IMAP<br/>Graph has limited search]
    D -->|No| F{Outlook.com /<br/>Hotmail?}
    F -->|Yes| G[Either works<br/>MS Graph recommended]
    F -->|No| H[MS Graph API<br/>recommended]
```

## Key Settings (via POST /v1/settings)

| Setting | Type | Description |
|---------|------|-------------|
| `webhooks` | string | Webhook URL |
| `webhooksEnabled` | boolean | Enable webhook delivery |
| `webhookEvents` | array | Event types to trigger |
| `webhookRouteTargetHosts` | array | Hosts (`host`, `host:port`, `*.example.com`) that webhook routes written by restricted tokens may target over https; privileged, empty by default (since 2.92.0) |
| `inboxNewOnly` | boolean | Only trigger `messageNew` for Inbox folder |
| `serviceUrl` | string | Public URL of EmailEngine instance |
| `serviceSecret` | string | HMAC secret for webhook signature verification |
| `resolveGmailCategories` | boolean | Detect Gmail tabs (Primary, Social, etc.) for IMAP |
| `smtpEhloName` | string | Custom EHLO hostname for SMTP connections |
| `ignoreMailCertErrors` | boolean | Accept invalid TLS certificates |
| `trackOpens` | boolean | Enable email open tracking |
| `trackClicks` | boolean | Enable click tracking |
| `imapIndexer` | string | Indexing strategy: `full` or `fast` |
| `scriptEnv` | string | JSON values the deprecated route and AI filter scripts read as `env` |
| `httpProxyEnabled` | boolean | Route outbound HTTP/HTTPS requests through proxy |
| `httpProxyUrl` | string | HTTP/SOCKS proxy URL for outbound requests |
| `pageBrandName` | string | Custom brand name displayed in page titles |
| `notifyText` | boolean | Include text content in `messageNew` webhook payloads |
| `notifyMarkdown` | boolean | Add a Markdown rendering of the body as `text.markdown`. Needs `notifyText` (since 2.97.0) |
| `notifyNewContentOnly` | boolean | Leave quoted history, signatures and disclaimers out of the web-safe HTML and the Markdown, and report it in `text.removed`. Needs `notifyText` (since 2.97.0) |
| `notifyTextSize` | number | Max text size in webhook payloads (bytes) |
| `notifyAttachments` | boolean | Include attachments in webhook payloads |
| `notifyAttachmentSize` | number | Max attachment size in webhook payloads (bytes) |
| `notifyCalendarEvents` | boolean | Include calendar events in webhook payloads |
| `tokenAuditLog` | boolean | Record each access token's requests, read with `GET /v1/tokens/{token}/log`. Privileged, off by default |
| `pimIndexLimit` | number | Most events or contacts one account's calendar or contacts sync index may hold (default 50000); past it that sync stops with `pimSyncError` (since 2.93.0) |
| `calendarSyncInterval`, `contactSyncInterval` | number | Seconds between calendar (default 300) and contacts and tasks (default 900) sync rounds where the provider has no push notifications (since 2.93.0) |
| `notifyWebSafeHtml` | boolean | Replace the HTML body in webhook payloads with a web-safe version (sanitized, inline images embedded, quoted thread history folded into `<details class="ee-collapsed-thread">`) |
| `locale` | string | UI language/locale |
| `timezone` | string | Default timezone (IANA identifier) |
| `templateHeader` | string | Custom HTML header for hosted pages |
| `templateHtmlHead` | string | Custom HTML for page head section |
| `imapClientName` | string | IMAP ID extension client name |
| `imapClientVersion` | string | IMAP ID extension version |
| `imapClientVendor` | string | IMAP ID extension vendor |
| `imapClientSupportUrl` | string | IMAP ID extension support URL |

## Per-Account IMAP Settings

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `disabled` | boolean | `false` | Disable IMAP (send-only mode). Also set automatically by the authentication-failure safety net; `authFailureDisabledAt` tells the two apart |
| `resyncDelay` | number | `900` | Seconds between full mailbox resyncs |
| `maxIdleTime` | number | unset | Milliseconds after which IDLE is restarted (10000 to 1800000), for servers that drop idle connections. Since v2.84.0 |
| `sentMailPath` | string | auto | Custom Sent folder path |
| `draftsMailPath` | string | auto | Custom Drafts folder path |
| `junkMailPath` | string | auto | Custom Junk folder path |
| `trashMailPath` | string | auto | Custom Trash folder path |
| `archiveMailPath` | string | auto | Custom Archive folder path |
| `useAuthServer` | boolean | `false` | Fetch credentials from external auth server |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `EENGINE_REDIS` | No | Redis URL (default: `redis://127.0.0.1:6379/8`) |
| `EENGINE_SECRET` | Prod | Encryption key for credentials (32+ hex chars) |
| `EENGINE_PORT` | No | API port (default: 3000) |
| `EENGINE_HOST` | No | Bind address (default: 127.0.0.1) |
| `EENGINE_WORKERS` | No | Account worker count - IMAP, Gmail API, Outlook/Graph (default: 4) |
| `EENGINE_WORKERS_API` | No | API/HTTP worker count (default: 1); values >1 need SO_REUSEPORT (Linux, Node.js 23.1+) |
| `EENGINE_WORKERS_WEBHOOKS` | No | Webhook worker count (default: 1) |
| `EENGINE_WORKERS_SUBMIT` | No | Submit worker count (default: 1) |
| `EENGINE_WORKERS_EXPORT` | No | Export worker count (default: 1) |
| `EENGINE_LOG_LEVEL` | No | Log level (trace/debug/info/warn/error) |
| `EENGINE_CORS_MAX_AGE` | No | CORS preflight cache duration in seconds (default: 60) |
| `EENGINE_HTTP_PROXY_ENABLED` | No | Enable HTTP proxy for outbound requests |
| `EENGINE_HTTP_PROXY_URL` | No | HTTP/SOCKS proxy URL for outbound requests |
| `EENGINE_MCP_ENABLED` | No | Register the MCP routes (default: true); the `mcpEnabled` setting turns the endpoint on |
| `EENGINE_CALENDAR_CONTACTS_ENABLED` | No | Register the calendar, contacts and tasks routes, fields, webhook events and MCP tools (default: true) |
| `EENGINE_TOKEN_LOG_ENTRIES`, `EENGINE_TOKEN_LOG_AGE` | No | Token audit log retention per token: entries (default 1000) and seconds after last use (default 604800); override the `tokenLogEntries` and `tokenLogAge` settings |

## Submit API Key Parameters

The `POST /v1/account/{account}/submit` endpoint accepts these key parameters:

| Parameter | Type | Description |
|-----------|------|-------------|
| `to` | array | Recipients `[{address, name}]`. Can be omitted when derived from `reference` or supplied per `mailMerge` entry |
| `cc` | array | CC recipients |
| `bcc` | array | BCC recipients |
| `subject` | string | Email subject |
| `text` | string | Plain text body |
| `html` | string | HTML body |
| `from` | object | Override sender `{address, name}` |
| `replyTo` | array | Reply-To addresses `[{address, name}]` |
| `attachments` | array | Attachments `[{filename, content, contentType}]` |
| `headers` | object | Custom headers |
| `reference` | object | For replies/forwards `{message, action}` |
| `template` | string | Template ID to use |
| `mailMerge` | array | Bulk send with personalization |
| `sendAt` | string | Schedule sending (ISO 8601) |
| `trackOpens` | boolean | Enable open tracking |
| `trackClicks` | boolean | Enable click tracking |
| `copy` | boolean | Save to Sent folder; unset follows the account's `copy` setting. SMTP deliveries only |
| `dryRun` | boolean | Preview without sending |
| `gateway` | string | Use specific SMTP gateway |
| `deliveryAttempts` | number | Max retry attempts |
| `otp` | object | One-time passcode `{code, origin}`, sent as an `OTP-Token` header. Not with `useStructuredFormat`. Experimental, since 2.87.0 |

To send an email that already exists as a draft, use `POST /v1/account/{account}/message/{message}/submit` with the draft's message ID instead of composing content. The optional body accepts the delivery options above (`envelope`, `copy`, `sentMailPath`, `sendAt`, `deliveryAttempts`, `gateway`, `dsn`, `proxy`, `localAddress`) but no content fields - the draft is sent as stored. Gmail and MS Graph accounts send it with the provider's native draft-send call; the draft is removed after sending on all account types.

## Search Parameters

The `POST /v1/account/{account}/search` endpoint searches one folder, named by the required `path` query parameter (`\All` covers the whole account on Gmail API and MS Graph accounts, and on IMAP accounts with an All Mail folder), and accepts these criteria in the `search` object of the body:

| Parameter | Type | Description |
|-----------|------|-------------|
| `from` | string | Sender address/name |
| `to` | string | Recipient address/name |
| `subject` | string | Subject contains |
| `body` | string | Body contains |
| `unseen` | boolean | Unread only |
| `flagged` | boolean | Starred/flagged only |
| `since` | string | After date (YYYY-MM-DD) |
| `before` | string | Before date (YYYY-MM-DD) |
| `header` | object | Custom header match |
| `emailId` | string | Specific message ID |
| `threadId` | string | Specific thread ID |
| `labels` | object | `{ "has": [...], "not": [...] }` - filter by Gmail labels or Outlook categories. `has` matches messages with ALL listed labels, `not` excludes messages with ANY of them. Gmail and MS Graph accounts only; returns HTTP 422 if the account cannot satisfy the filter |

## See Also

- [Full API Reference](/docs/api/emailengine-api) - Auto-generated OpenAPI documentation
- [OpenAPI Specification](/docs/api-reference/openapi-spec) - Download the raw spec or generate a client
- [Webhook Events Reference](/docs/reference/webhook-events) - Complete webhook payload docs
- [Quick Reference](/docs/reference/quick-reference) - Tables for common lookups
- [MCP for AI Agents](/docs/mcp) - Tool set, access control and protocol details for agent access
- [Resources for Coding Agents](/docs/reference/agent-skill) - The EmailEngine Agent Skill, `llms.txt` and `capabilities.json`
