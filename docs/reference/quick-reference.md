---
title: Quick Reference
sidebar_position: 11
description: Quick reference cards for EmailEngine API endpoints, webhook events, environment variables, and error codes
---

# Quick Reference

Lookup tables for webhook events, API endpoints, environment variables, statuses and mail server settings. Each section links to the page with the details.

## Webhook Events Summary

| Event | Description | When Triggered |
|-------|-------------|----------------|
| `messageNew` | New email received | Email arrives in any folder |
| `messageDeleted` | Email deleted | A message previously seen in a folder is no longer there (deleted or moved) |
| `messageUpdated` | Email flags changed | Read/unread, flagged, labels modified |
| `messageSent` | Email accepted | A queued email is accepted by the outgoing mail server |
| `messageFailed` | Email send failed | Every delivery attempt failed, or the server rejected the email permanently |
| `messageBounce` | Bounce notification | Bounce report received |
| `messageDeliveryError` | Delivery attempt failed | The mail server or provider refused one attempt, retried or not |
| `messageComplaint` | Spam complaint | Abuse report (ARF) received |
| `messageMissing` | Message not found | A new message was reported but could not be fetched |
| `accountAdded` | Account registered | A new account ID is registered, over the API, the hosted form or the admin interface |
| `accountDeleted` | Account removed | Account deleted from EmailEngine |
| `accountInitialized` | Account ready | Account fully initialized and synced |
| `authenticationError` | Auth failed | Invalid credentials or expired token |
| `authenticationSuccess` | Auth succeeded | Successfully authenticated |
| `connectError` | Connection error | Network or protocol error |
| `mailboxNew` | Mailbox created | New folder detected |
| `mailboxDeleted` | Mailbox removed | Folder deleted |
| `mailboxReset` | Mailbox reset | Stored message IDs for a folder are no longer valid (UIDVALIDITY changed or the index was rebuilt) |
| `trackOpen` | Email opened | Tracking pixel loaded |
| `trackClick` | Link clicked | Tracked link accessed |
| `listUnsubscribe` | Unsubscribe request | User unsubscribed via List-Unsubscribe |
| `listSubscribe` | Subscribe request | User re-subscribed to a list |
| `exportCompleted` | Export finished | A mailbox export job completed successfully |
| `exportFailed` | Export failed | A mailbox export job stopped with an error |
| `oauthSecretExpiring` | Client secret expiring | A Microsoft OAuth2 app's client secret expires within 30 days, within 7 days, or has expired; `account` is `null` (since v2.96.0) |
| `calendarEventNew`, `calendarEventUpdated`, `calendarEventDeleted` | Calendar event changed | An event was created, changed or deleted at the provider |
| `calendarNew`, `calendarDeleted`, `calendarReset` | Calendar changed | A calendar was added, removed, or synced again from the start |
| `contactNew`, `contactUpdated`, `contactDeleted` | Contact changed | A contact was created, changed or deleted |
| `addressBookNew`, `addressBookDeleted`, `addressBookReset` | Address book changed | An address book was added, removed, or synced again from the start |
| `taskNew`, `taskUpdated`, `taskDeleted` | Task changed | A task was created, changed or deleted |
| `taskListNew`, `taskListDeleted`, `taskListReset` | Task list changed | A task list was added, removed, or synced again from the start |
| `accountScopesMissing` | Calendar access missing | Sync is on, but the account's authorization lacks the access it needs |
| `pimSyncError` | Calendar sync stopped | Calendar, contacts or tasks sync stopped for the account |

The calendar, contacts and tasks events exist since v2.93.0, while that feature is on. See [Webhook Events Reference](/docs/reference/webhook-events) for complete payload documentation.

## API Endpoints Summary

### Account Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/account` | Register new account |
| `GET` | `/v1/account/{account}` | Get account details |
| `PUT` | `/v1/account/{account}` | Update account |
| `DELETE` | `/v1/account/{account}` | Delete account |
| `GET` | `/v1/accounts` | List all accounts |
| `PUT` | `/v1/account/{account}/reconnect` | Force reconnect |
| `PUT` | `/v1/account/{account}/sync` | Sync now |
| `PUT` | `/v1/account/{account}/resume` | Resume an account switched off after authentication failures |

`PUT /v1/account/{account}/reconnect` answers `{"reconnect": false}` for an account whose syncing was switched off after repeated authentication failures (`authFailureDisabledAt` is set). Supplying working credentials, or `PUT /v1/account/{account}/resume`, lifts that; a reconnect request does not.

### Message Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/messages` | List messages |
| `GET` | `/v1/account/{account}/message/{message}` | Get message details, and the body with `textType` (`plain`, `html`, `*` or `markdown`) |
| `GET` | `/v1/account/{account}/text/{text}` | Get the body of a message on its own |
| `GET` | `/v1/account/{account}/message/{message}/source` | Get raw email |
| `DELETE` | `/v1/account/{account}/message/{message}` | Delete message |
| `PUT` | `/v1/account/{account}/message/{message}` | Update flags and labels |
| `PUT` | `/v1/account/{account}/message/{message}/move` | Move message |
| `POST` | `/v1/account/{account}/message` | Upload a message or store a draft |
| `POST` | `/v1/account/{account}/search` | Search messages |
| `GET` | `/v1/account/{account}/thread/{thread}` | Get a whole conversation |
| `GET` | `/v1/account/{account}/message/{message}/invitations` | Read the meeting invitations a message carries |

### Sending Emails

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/account/{account}/submit` | Send email |
| `POST` | `/v1/account/{account}/message/{message}/submit` | Send a stored draft |
| `POST` | `/v1/account/{account}/message/{message}/rsvp` | Answer a meeting invitation received by email |
| `GET` | `/v1/outbox` | List queued emails |
| `GET` | `/v1/outbox/{queueId}` | Get queued email |
| `DELETE` | `/v1/outbox/{queueId}` | Cancel queued email |
| `POST` | `/v1/outbox/{queueId}/retry` | Retry a failed email |
| `POST` | `/v1/outbox/{queueId}/promote` | Send a delayed email now |

### Mailbox Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/mailboxes` | List mailboxes |
| `POST` | `/v1/account/{account}/mailbox` | Create mailbox |
| `PUT` | `/v1/account/{account}/mailbox` | Rename mailbox |
| `DELETE` | `/v1/account/{account}/mailbox` | Delete mailbox |

### Attachments

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/attachment/{attachment}` | Download attachment |

### Calendars, Contacts and Tasks

Since v2.93.0, for accounts that have them (Microsoft 365, Google, and IMAP accounts with CalDAV and CardDAV). `primary` names the default calendar, address book or task list. See [Calendars, Contacts and Tasks](/docs/calendars-contacts).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/v1/account/{account}/calendar-contacts` | Which backend serves the account, its calendar, contacts and tasks access, and the sync status |
| `GET`, `POST` | `/v1/account/{account}/calendars` | List calendars, create a calendar |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/calendar/{calendar}` | Get, update or delete a calendar |
| `GET` | `/v1/account/{account}/events` | List events of every calendar in a time window |
| `GET` | `/v1/account/{account}/calendar/{calendar}/events` | List events of one calendar |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event` | Create an event |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event/import` | Import an event from iCalendar |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/calendar/{calendar}/event/{event}` | Get, update or delete an event |
| `POST` | `/v1/account/{account}/calendar/{calendar}/event/{event}/rsvp` | Answer an event invitation |
| `GET` | `/v1/account/{account}/calendar/{calendar}/event/{event}/ics` | Download an event as iCalendar |
| `GET`, `POST` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachments` | List or add event attachments |
| `GET`, `DELETE` | `/v1/account/{account}/calendar/{calendar}/event/{event}/attachment/{attachment}` | Download or delete an event attachment |
| `POST` | `/v1/account/{account}/freebusy` | Check free/busy |
| `GET`, `POST` | `/v1/account/{account}/addressbooks` | List address books, create one |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/addressbook/{addressBook}` | Get, rename or delete an address book |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contacts` | List contacts |
| `GET` | `/v1/account/{account}/contacts/search` | Search contacts in every address book |
| `POST` | `/v1/account/{account}/addressbook/{addressBook}/contact` | Create a contact |
| `POST` | `/v1/account/{account}/addressbook/{addressBook}/contacts/import` | Import contacts from vCard |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}` | Get, update or delete a contact |
| `GET` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/vcf` | Download a contact as vCard |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/addressbook/{addressBook}/contact/{contact}/photo` | Download, set or remove a contact photo |
| `GET`, `POST` | `/v1/account/{account}/tasklists` | List task lists, create one |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/tasklist/{taskList}` | Get, rename or delete a task list |
| `GET` | `/v1/account/{account}/tasklist/{taskList}/tasks` | List tasks |
| `POST` | `/v1/account/{account}/tasklist/{taskList}/task` | Create a task |
| `GET`, `PUT`, `DELETE` | `/v1/account/{account}/tasklist/{taskList}/task/{task}` | Get, change or delete a task |

### Settings, Webhooks and Monitoring

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`, `POST` | `/v1/settings` | Read or change instance settings |
| `PUT` | `/v1/webhooks/target` | Set the global webhook target (since v2.99.0) |
| `POST` | `/v1/webhooks/test` | Send a test event to the global target or a webhook route |
| `GET` | `/v1/webhooks/queued` | List deliveries that have not been made yet (since v2.99.0) |
| `GET` | `/v1/webhooks/failed` | List deliveries that failed for good |
| `POST` | `/v1/webhooks/failed/{delivery}/retry` | Send a failed delivery again |
| `GET` | `/v1/instance/health` | What needs attention on the instance (since v2.99.0) |
| `GET` | `/v1/stats` | Version, license, account and queue counters |
| `GET` | `/v1/logs/{account}` | Stored log of one account |

See [Webhooks API](/docs/api-reference/webhooks-api) and [Monitoring](/docs/advanced/monitoring). The [full reference](/docs/api/emailengine-api) lists every endpoint.

### MCP (AI Agents)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/mcp` | [MCP endpoint](/docs/mcp): JSON-RPC tool calls. Off by default (`mcpEnabled` setting) |
| `POST` | `/mcp/oauth/register` | Dynamic client registration, when OAuth sign-in is enabled |
| `POST` | `/mcp/oauth/token` | OAuth token endpoint |
| `GET` | `/.well-known/oauth-protected-resource/mcp` | Protected resource metadata |
| `GET` | `/.well-known/oauth-authorization-server` | Authorization server metadata |

## Environment Variables

### Strongly Recommended

| Variable | Description | Example |
|----------|-------------|---------|
| `EENGINE_REDIS` | Redis connection URL (defaults to `redis://127.0.0.1:6379/8` if not set) | `redis://localhost:6379/8` |
| `EENGINE_SECRET` | Encryption secret (32+ chars) - optional, but stored credentials are not encrypted without it | `openssl rand -hex 32` |

### Server Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `EENGINE_PORT` | `3000` | HTTP API port |
| `EENGINE_HOST` | `127.0.0.1` | Bind address |
| `EENGINE_WORKERS` | `4` | Account worker threads (IMAP, Gmail API, Outlook/Graph) |
| `EENGINE_LOG_LEVEL` | `trace` | Log level (trace/debug/info/warn/error) |

### Behavior Toggles

| Variable | Default | Description |
|----------|---------|-------------|
| `EENGINE_DISABLE_SETUP_WARNINGS` | `false` | Disable admin password warnings |
| `EENGINE_REQUIRE_API_AUTH` | `true` | Require API authentication |
| `EENGINE_LOG_RAW` | `false` | Log the IMAP conversation byte for byte, message content included. Credentials stay masked. Debug only |
| `EENGINE_MCP_ENABLED` | `true` | Register the [MCP endpoint](/docs/mcp) routes (the `mcpEnabled` setting is the on switch) |
| `EENGINE_CALENDAR_CONTACTS_ENABLED` | `true` | Register the calendar, contacts and tasks routes, fields, webhook events and MCP tools. `false` leaves the feature out |

### Pre-configured Settings

| Variable | Description |
|----------|-------------|
| `EENGINE_SETTINGS` | JSON string of runtime settings (webhooks, serviceUrl, etc.) |
| `EENGINE_PREPARED_LICENSE` | License key |
| `EENGINE_PREPARED_TOKEN` | Pre-configured API token (exported hash) |
| `EENGINE_PREPARED_PASSWORD` | Pre-configured admin password (hash) |

:::info[OAuth2 and Webhooks]
OAuth2 applications and webhooks are configured via the [Settings API](/docs/api/post-v-1-settings) or web interface, not environment variables. Use `EENGINE_SETTINGS` to pre-configure them at startup.
:::

See [Environment Variables](/docs/configuration/environment-variables) for complete list.

## Statuses

### HTTP Status Codes

| Code | Meaning | Common Cause |
|------|---------|--------------|
| `200` | Success | Request completed |
| `400` | Bad Request | Invalid parameters (`fields` names them), or an OAuth2 user already bound to another account (`AccountAlreadyExists`) |
| `401` | Unauthorized | Missing, unknown or expired token |
| `403` | Forbidden | The token's scope, account binding, `permissions` record, address allowlist or referrer allowlist refused the request, or the instance has no valid license (`LicenseRequired`) |
| `404` | Not Found | Account, message, folder, calendar, event, contact or task does not exist, or the account has no SMTP configuration (`SMTPUnavailable`) |
| `409` | Conflict | The entity is not in a state that allows the action, for example retrying a queued message that has not failed (`NotFailed`) |
| `413` | Payload Too Large | The request body or the message exceeds a size limit |
| `422` | Unprocessable Entity | The request is valid but the account cannot satisfy it, such as a label search on a non-Gmail mailbox |
| `429` | Too Many Requests | Rate limited. The body carries `ttl` seconds |
| `500` | Server Error | Internal error |
| `502` | Bad Gateway | The mail server or provider gave an unusable answer |
| `503` | Service Unavailable | The account is not connected: still initializing, failing authentication, unreachable, or not syncing (the body carries `state` and a `code`) |
| `504` | Gateway Timeout | A worker thread did not answer within `EENGINE_TIMEOUT` (`Timeout`) |

See [Error Codes](/docs/api-reference/error-codes) for the `code` values.

### Account Connection States

| State | Description | Action |
|-------|-------------|--------|
| `init` | Registered, not connected yet | Wait |
| `unset` | Not syncing: no IMAP or OAuth2 configuration is set, or syncing was switched off, by the operator (`imap.disabled`) or automatically after repeated authentication failures (`authFailureDisabledAt` is set) | Add connection settings, or supply working credentials to lift an automatic switch-off |
| `connecting` | Establishing connection | Wait for completion |
| `syncing` | Sync in progress | Wait for completion |
| `connected` | Connected and watching for changes | Normal operation |
| `disconnected` | Connection dropped | Retried automatically with backoff |
| `connectError` | Network or TLS failure | Check server availability |
| `authenticationError` | Credentials rejected | Update credentials or re-authenticate |
| `paused` | Paused on the server (since v2.100.0), or a flush is running; no connection is maintained | `emailengine accounts start`, or wait for the flush |

### Webhook Delivery Status

Webhook deliveries are BullMQ jobs and use BullMQ state names:

| Status | Description |
|--------|-------------|
| `waiting` | Waiting to send |
| `delayed` | Scheduled for a later attempt (e.g. retry backoff) |
| `active` | Currently sending |
| `completed` | Successfully delivered |
| `failed` | Every attempt failed. Kept for inspection, bounded by `EENGINE_QUEUE_KEEP_FAILED` (500 per queue) and `EENGINE_QUEUE_KEEP_FAILED_AGE` (7 days) |

## IMAP/SMTP Server Settings

### Gmail

| Setting | Value |
|---------|-------|
| IMAP Server | `imap.gmail.com` |
| IMAP Port | `993` (SSL) |
| SMTP Server | `smtp.gmail.com` |
| SMTP Port | `587` (STARTTLS) or `465` (SSL) |

### Outlook / Microsoft 365

| Setting | Value |
|---------|-------|
| IMAP Server | `outlook.office365.com` |
| IMAP Port | `993` (SSL) |
| SMTP Server | `smtp.office365.com` |
| SMTP Port | `587` (STARTTLS) |

### Yahoo Mail

| Setting | Value |
|---------|-------|
| IMAP Server | `imap.mail.yahoo.com` |
| IMAP Port | `993` (SSL) |
| SMTP Server | `smtp.mail.yahoo.com` |
| SMTP Port | `587` (STARTTLS) |

## OAuth2 Scopes

### Gmail

| Scope | Access Level |
|-------|--------------|
| `https://mail.google.com/` | Full access (IMAP/SMTP) |
| `https://www.googleapis.com/auth/gmail.readonly` | Read-only (API only) |
| `https://www.googleapis.com/auth/gmail.modify` | Read/write (API only) |
| `https://www.googleapis.com/auth/gmail.send` | Send only (API only) |

### Microsoft / Outlook

| Scope | Access Level |
|-------|--------------|
| `https://outlook.office.com/IMAP.AccessAsUser.All` | Full IMAP access |
| `https://outlook.office.com/SMTP.Send` | SMTP send access |
| `offline_access` | Refresh token support |

## Special Folder Paths

Folder names are the server's own and vary; the right-hand columns are the names these providers commonly use. The special-use path on the left resolves to whatever the server reports, so prefer it in requests.

| Logical Path | Gmail | Outlook | Standard IMAP |
|--------------|-------|---------|---------------|
| `\Inbox` | `INBOX` | `Inbox` | `INBOX` |
| `\Sent` | `[Gmail]/Sent Mail` | `Sent Items` | `Sent` |
| `\Drafts` | `[Gmail]/Drafts` | `Drafts` | `Drafts` |
| `\Trash` | `[Gmail]/Trash` | `Deleted Items` | `Trash` |
| `\Junk` | `[Gmail]/Spam` | `Junk Email` | `Junk` |
| `\Archive` | none (`[Gmail]/All Mail` is `\All`) | `Archive` | `Archive` |

## Docker Quick Commands

```bash
# Start with Docker Compose
docker compose up -d

# View logs
docker compose logs -f emailengine

# Stop services
docker compose down

# Update to latest
docker compose pull && docker compose up -d

# Check health
curl https://emailengine.example.com/health
```

## API Authentication

```bash
# Using Bearer token
curl -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  https://emailengine.example.com/v1/accounts

# Using query parameter
curl "https://emailengine.example.com/v1/accounts?access_token=YOUR_ACCESS_TOKEN"
```

## Common API Examples

### Register Account (OAuth2)

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "Example User",
    "email": "user@gmail.com",
    "oauth2": {
      "provider": "OAUTH_APP_ID",
      "refreshToken": "REFRESH_TOKEN",
      "auth": {"user": "user@gmail.com"}
    }
  }'
```

### Send Email

```bash
curl -X POST https://emailengine.example.com/v1/account/user123/submit \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{"address": "recipient@example.com"}],
    "subject": "Hello",
    "text": "Hello World"
  }'
```

### Search Messages

Search is a `POST` request - the search criteria go in the JSON body, and the mailbox path is passed as the `path` query parameter:

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "search": {
      "subject": "invoice"
    }
  }'
```

### Configure Webhooks

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageSent"]
  }'
```

Delivery only starts once `webhooksEnabled` is `true`, and `webhookEvents` is an allowlist. Use `["*"]` to receive every event.

## See Also

- [API Reference Overview](/docs/api-reference) - Authentication, conventions, and error handling
- [Environment Variables](/docs/configuration/environment-variables) - The complete configuration reference
- [Webhook Events Reference](/docs/reference/webhook-events) - Full payloads for every event
- [Error Codes](/docs/api-reference/error-codes) - Every error code and how to respond to it
- [Glossary](/docs/reference/glossary) - Terms used throughout the documentation
