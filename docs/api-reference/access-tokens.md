---
title: Access Tokens
description: Complete guide to managing API access tokens in EmailEngine
sidebar_position: 2
---

# Access Tokens

Access tokens are required to authenticate all API requests to EmailEngine. This guide covers token types, creation methods, security best practices, and management strategies.

## Overview

### What are Access Tokens

Access tokens are 64-character hexadecimal strings that authenticate API requests. EmailEngine supports two types of tokens:

1. **System-wide tokens**: Full access to all EmailEngine endpoints and all accounts
2. **Account-specific tokens**: Restricted to operations on a single account

Either kind can additionally carry a [`permissions` record](#permissions) that narrows what it may do. A system-wide token minted over the API must carry one.

### Token Format

All tokens are 64-character hexadecimal strings (32 bytes):

```
f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc
```

### Token ID

EmailEngine stores only the SHA-256 hash of each token, never the token value itself. This hash is the token's stable identifier:

- Returned as the `id` field by `GET /v1/tokens` (add `?account={account}` to list one account's tokens)
- Shown in the admin UI access tokens list as the "Token ID" column (first 8 hex characters, full hash on hover)
- Included in log entries, so API requests can be correlated to the token that made them

The token value cannot be recovered from the `id`. `DELETE /v1/tokens/{token}` accepts either the original token value or the token `id`.

## Token Types

### System-Wide Tokens

**Created via:**

- Web interface (Integrations > Access Tokens)
- CLI: `emailengine tokens issue`
- API: `POST /v1/tokens` without an `account`, which then requires a `permissions` record

**Characteristics:**

- Access all accounts
- Access all API endpoints, unless narrowed by `permissions`
- Can create other tokens, unless narrowed by `permissions`
- Can optionally be scoped to specific account using `-a` flag in CLI
- Recommended for administrative tasks

**Example use cases:**

- Account management (create, update, delete accounts)
- System configuration
- Multi-account operations
- Administrative automation

### Account-Specific Tokens

**Created via:**

- API: `POST /v1/tokens` (with an `account` field)

**Characteristics:**

- Bound to single account
- Can only access that account's data
- Cannot create other tokens
- Cannot access system-wide endpoints: any route that has no `{account}` in its path is refused with `403 Unauthorized account`
- Recommended for user-facing applications

**Example use cases:**

- Per-user API access in multi-tenant applications
- Limited scope for third-party integrations
- Security-sensitive deployments

**Important:** A token minted over the API must be narrowed: either bind it to an `account`, or send a `permissions` record. The API declines to mint an instance-wide token that can reach every account and every endpoint - create those in the web interface or with the CLI.

## Creating Tokens

### Method 1: Web Interface

**Best for:** Manual token creation, administrative tokens

1. Log in to EmailEngine web interface
2. Navigate to **Integrations** > **Access Tokens**
3. Click **Create access token**
4. Enter a description, optionally bind the token to an account, choose when it **Expires**, select scopes, and narrow it with **Restrict what this token can do** if needed
5. When the token can send email, optionally turn on the **Sending safeguards**, see [Send restrictions](#send-restrictions)
6. Click **Create access token** at the bottom of the form
7. Copy the token from the dialog that opens (shown only once)

Since v2.92.0 the form starts with only the **API** scope ticked; earlier versions started with **All scopes**. The **Expires** field offers **Never** (the default), 30 days, 90 days, 1 year or a custom date, and a custom date expires at the end of that day (UTC). The **Sending safeguards** box appears while the chosen scopes and permissions can send: over SMTP, or through a `send` grant on `submit`. **Reply-only** is unavailable while the SMTP scope is ticked, directly or through **All scopes**. A token with **Reply-only** and the **IMAP Proxy** scope is refused when the form is submitted.

![Create token form](/img/screenshots/token-new-form.png)
_The token form takes a description, an optional account binding and the allowed scopes, and can narrow what the token may do. The generated token value is shown only once_

**Pros:**

- Simple and intuitive
- Visual scope selection
- Immediate feedback

**Cons:**

- Requires manual interaction
- Not suitable for automation

### Method 2: CLI

**Best for:** Automation, CI/CD, Docker deployments, infrastructure-as-code

The EmailEngine CLI provides commands to generate, export, import, and manage tokens programmatically. This is particularly useful for automated deployments and prepared token configuration.

:::tip[CLI Documentation]
For complete CLI usage, installation, and configuration options, see the [Command Line Interface (CLI)](/docs/configuration/cli) documentation.
:::

**Generate system-wide token:**

```bash
emailengine tokens issue \
  -d "My admin token" \
  -s "*" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Generate account-specific token:**

```bash
emailengine tokens issue \
  -d "User token" \
  -s "api" \
  -a "user123" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:**

```
f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc
```

Without `-s` the CLI issues a `*` token, and without `-d` the description is `Generated at <timestamp>`.

For detailed CLI usage, export/import workflows, and prepared token configuration for automated deployments, see [Prepared Tokens](/docs/configuration/prepared-settings/tokens).

### Method 3: API

**Best for:** Programmatic token creation, multi-tenant applications

**Endpoint:** `POST /v1/tokens`

[Detailed API reference →](/docs/api/post-v-1-tokens)

**Authentication:** Requires an instance-wide token with the `*` or `api` scope and no `permissions` record. Token provisioning is in the never-grantable `admin` group, so an account-bound token is refused (the route has no `{account}` parameter) and a narrowed token is refused whatever it lists. A request made while API authentication is switched off is refused too, since nothing could ever revoke a token handed to an anonymous caller.

The new token can also not be less restricted than the token minting it. When the calling token carries an address allowlist, a referrer allowlist, a rate limit or an expiry, the request has to repeat each of them at least as narrowly: `restrictions.addresses` within the caller's allowlist, `restrictions.referrers` as a subset of the caller's list, a `rateLimit` no higher, and an `expires` no later. A request that would widen any of them is refused with `403` and the code `MintWidensRestrictions`. Since EmailEngine 2.82.0; earlier releases minted the token as requested.

```bash
curl -X POST https://emailengine.example.com/v1/tokens \
  -H "Authorization: Bearer EXISTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "description": "User API token",
    "scopes": ["api"]
  }'
```

A token that is limited to sending replies or has a send limit can likewise only mint tokens that keep them: `restrictions.replyOnly` has to be set again, and `restrictions.sendRateLimit` has to allow no more messages per window than the caller's own and no higher rate. Since v2.92.0.

**Fields:**

- `description` (string, required): Token description
- `scopes` (array): Token scopes, default `["api"]`. One or more of `api`, `smtp`, `imap-proxy`, `mcp` and `mcp-manage`
- `account` (string): Account ID this token is bound to
- `permissions` (object): `actions` and `groups` allowlists, or a `grants` pair list, see [Permissions](#permissions)
- `restrictions` (object): IP, referrer and rate limits, and since v2.92.0 the send restrictions `replyOnly` and `sendRateLimit`, see [Token Restrictions](#token-restrictions). A token with `replyOnly` and the `smtp` or `imap-proxy` scope (or `*`) is refused with `400`, because neither the SMTP server nor the IMAP proxy admits a reply-only token
- `metadata` (string): Arbitrary JSON, stored with the token and returned by `GET /v1/tokens/{token}`
- `expires` (date-time): When the token stops working. Omit for a token that never expires. An expired token is refused and its record is removed the next time it is presented or listed

Either `account` or `permissions` has to be present.

**Response:**

```json
{
  "token": "f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc",
  "id": "1bc12baf7f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe4d2e9f5d5e1a"
}
```

**Important notes:**

- The token value is returned once and stored hashed. The `id` is what the listings report afterwards
- An unbound token must carry a `permissions` record; without one the request is refused
- You need an existing instance-wide token that is not narrowed to mint tokens, and the new token inherits no restriction from it: every limit has to be repeated in the request

:::note[Deprecated paths]
EmailEngine 2.79.0 renamed the token endpoints. `POST /v1/token`, `DELETE /v1/token/{token}` and `GET /v1/tokens/account/{account}` still answer, with the same handlers as `POST /v1/tokens`, `DELETE /v1/tokens/{token}` and `GET /v1/tokens?account=user123`, so existing integrations keep working, but they are left out of the OpenAPI document and the API reference. Use the new paths.
:::

## Token Scopes

Scopes define what a token can access:

| Scope        | Description     | Access                            | Available via           |
| ------------ | --------------- | --------------------------------- | ----------------------- |
| `*`          | Full access     | All API endpoints, all operations | Web UI, CLI only        |
| `api`        | API access only | Standard API calls, no metrics    | Web UI, CLI, API        |
| `metrics`    | Metrics only    | Prometheus metrics endpoint only  | Web UI, CLI only        |
| `smtp`       | SMTP proxy      | SMTP gateway access               | Web UI, CLI, API        |
| `imap-proxy` | IMAP proxy      | IMAP proxy access                 | Web UI, CLI, API        |
| `mcp`        | MCP mail tools  | The mail tools at `/mcp`, and nothing on the REST API | Web UI, CLI, API |
| `mcp-manage` | MCP management tools | The instance management tools at `/mcp`, and nothing on the REST API. Since 2.80.1 | Web UI, CLI, API |

:::info[API Scope Limitations]
When creating tokens via the `POST /v1/tokens` API endpoint, only the `api`, `smtp`, `imap-proxy`, `mcp` and `mcp-manage` scopes are available. The `*` (full access) and `metrics` scopes can only be assigned through the Web UI or CLI. The CLI issues the MCP scopes only with an access level (`mcp:read`, `mcp-manage:observe` and so on, since v2.82.1), see [Connecting Agents](/docs/mcp/connect-clients#3-minting-the-token-outside-the-admin-interface).
:::

:::note[The MCP scopes are surface-bound]
A token carrying `mcp` or `mcp-manage` opens the [MCP endpoint](/docs/mcp) and is refused by `/v1` with an "Unauthorized scope" error. Inside MCP each scope admits only the operations its own tools wrap. `mcp` covers the mail tools: reading accounts, folders, messages, the sending queue and templates, modifying and deleting messages and folders, and sending mail; since v2.93.0 it also covers the calendar, contacts and tasks tools, which a token reaches only when its `permissions` record names the `calendar`, `contacts` or `tasks` group. `mcp-manage` covers the instance management tools: accounts, settings, OAuth2 applications, gateways, tokens, the license, blocklists, templates, webhook routes, the queues, logs and statistics. Neither can mint a token or read a stored credential. See [MCP Access Control](/docs/mcp/access-control).
:::

**Multiple scopes:**

```json
{
  "scopes": ["api", "smtp"]
}
```

**Default scope:** `["api"]` over the API, `["*"]` from the CLI.

The `smtp`, `imap-proxy` and `metrics` scopes are checked once, at login, and then hand over a session. A token that also carries a `permissions` record is admitted to them only if the record covers everything that session could do: `send` on `submit` for SMTP, `read` on `diagnostics` for metrics, and for the IMAP proxy `read`, `write` and `destructive` on `message` plus `write` and `destructive` on `mailbox`, because a proxied IMAP session can delete and expunge. The two MCP scopes are checked per request instead: a tool call goes through when any one pair in the scope's table covers the route it dispatches, so a record that leaves a single pair allowed still yields a usable token. The token form warns when a chosen scope would be unusable with the record.

## Permissions

A `permissions` record narrows a token below its scope. It only ever subtracts: no value in it grants anything the token's scope and account binding do not already allow. It is written in one of two forms.

**Two axes** (since EmailEngine 2.79.0). `actions` says what the token may do and `groups` what it may touch. Both are allowlists and both apply together, so an operation is allowed only when its action is in `actions` and its group is in `groups`:

```json
{
  "description": "Read-only mail access",
  "scopes": ["api"],
  "permissions": {
    "actions": ["read"],
    "groups": ["account", "mailbox", "message"]
  }
}
```

Omit `actions` to allow every action. Omit `groups` to allow the thirteen groups that existed when this form shipped (`account`, `mailbox`, `message`, `submit`, `outbox`, `export`, `template`, `blocklist`, `webhook`, `gateway`, `events`, `diagnostics` and `logs`). The groups added later, the five instance groups of 2.80.1, `webhook-deliveries` of 2.86.0, `webhook-routes` of 2.92.0, `calendar`, `contacts` and `tasks` of 2.93.0 and `webhook-target` of 2.99.0, are not implied by an absent `groups` axis and have to be named, so a record written for 2.79 keeps exactly the reach it had.

**Exact pairs** (since EmailEngine 2.80.1). `grants` lists the (action, group) pairs the token may perform, for a narrowing the two axes cannot express, such as reading one section while writing another. It stands alone: a record that sets `grants` beside `actions` or `groups` is refused.

```json
{
  "description": "Reads mail, manages templates",
  "scopes": ["api"],
  "permissions": {
    "grants": [
      { "action": "read", "group": "mailbox" },
      { "action": "read", "group": "message" },
      { "action": "write", "group": "template" }
    ]
  }
}
```

`POST /v1/tokens` refuses an empty record, an empty array and a value outside the vocabulary, because a record that lists nothing allows nothing. A record that reaches a token another way, such as a [prepared token](/docs/configuration/prepared-settings/tokens), and cannot be read denies every request (`malformed` in the audit log) rather than being ignored.

**Actions**, one per operation:

| Action | Allows |
|--------|--------|
| `read` | Read data without changing anything |
| `write` | Create or modify data |
| `send` | Hand a message to a mail server, so it reaches real recipients |
| `destructive` | Call the endpoints that remove data. Deleting a message is a move to Trash, which a `write` grant can perform directly, so withholding this narrows the endpoints rather than the outcome for mail |

**Groups**, one per operation:

| Group | Covers |
|-------|--------|
| `account` | Reading accounts and operating on their connection state: list, get, delete, reconnect, sync, flush, server signatures. Creating an account and editing its configuration are `provisioning` |
| `mailbox` | Create, rename, delete and list mailbox folders |
| `message` | Read, modify, move and delete messages, including bulk actions and search, and since 2.93.0 read the meeting invitations a message carries |
| `submit` | Send email, including scheduled sends and the delivery test, and since 2.93.0 answering a meeting invitation by email (`POST /v1/account/{account}/message/{message}/rsvp`). A send may reference a stored message to forward it, so this also reads the message it names |
| `outbox` | Inspect and cancel queued outbound messages, and since 2.84.0 retry a failed one or send a delayed one now |
| `export` | Bulk export an account. One call archives every folder, so this is separate from message access |
| `template` | Manage stored email templates |
| `blocklist` | Manage suppression lists |
| `webhook` | Read webhook route definitions, since 2.86.0 send a test event to a configured target (`POST /v1/webhooks/test`), and since 2.99.0 check whether a route's filter selects an event. Creating or changing a route is `webhook-routes` |
| `gateway` | Read, verify and delete SMTP gateways. Creating or editing one is `provisioning`, because it can redirect where stored relay credentials are sent |
| `events` | Subscribe to the instance-wide change stream, which covers every account |
| `diagnostics` | Read statistics, service status and since 2.99.0 the [instance health](/docs/advanced/monitoring#instance-health), the delivery test result, the Pub/Sub status, credential-free autodiscovery (`GET /v1/autoconfig`) and `/metrics` |
| `logs` | Read, and since 2.86.0 clear, the per-account stored log. Entries are the protocol or API trace, so they include folder names and message subjects |
| `webhook-deliveries` | List, retry and remove webhook deliveries that failed for good, and since 2.99.0 list those still in the queue. A retry sends the stored payload, message content included, to the target it was queued for. Since 2.86.0 |
| `webhook-routes` | Create, change, test and delete custom webhook routes (`POST /v1/webhookRoutes`, `PUT` and `DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}`, `POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`). A route sends events, message text included, to the URL it names. A token with a `permissions` record or an account binding writes the code-free filter only, never scripts, and only to hosts the `webhookRouteTargetHosts` setting lists; see [Custom webhook routes](/docs/webhooks/webhook-routing#restricted-credentials). Since 2.92.0 |
| `webhook-target` | Move the global webhook target (`PUT /v1/webhooks/target`), which receives the events of every account, message text included. Only to hosts the `webhookRouteTargetHosts` setting lists, and not while custom headers are set for the target; see [Changing the Global Target](/docs/api-reference/webhooks-api#changing-the-global-target). Since 2.99.0 |
| `settings` | Read and change instance settings and pause or resume the queues. The privileged keys below, the global webhook target among them, are refused. Since 2.80.1 |
| `oauth2` | Manage OAuth2 applications. Secrets are write-only, and a change can move where the provider sends authorization codes. Since 2.80.1 |
| `license` | Read, apply and remove the license key. Since 2.80.1 |
| `token` | List, inspect and revoke access tokens and read their audit logs. Cannot create tokens. Since 2.80.1 |
| `calendar` | Read, create, change and delete calendars and events, answer event invitations, event attachments, and free/busy. A write can email the attendees of an event, as the provider sends the invitations. Present while the calendar, contacts and tasks feature is on. Since 2.93.0 |
| `contacts` | Read, create, change and delete address books and contacts, including vCard import and contact photos. Since 2.93.0 |
| `tasks` | Read, create, change and delete task lists and tasks. Since 2.93.0 |
| `provisioning` | Add and reconfigure accounts and SMTP gateways, including where they connect (`POST /v1/account`, `PUT /v1/account/{account}`, `POST /v1/gateway`, `PUT /v1/gateway/edit/{gateway}`), mint a hosted authentication link, verify credentials, and autodiscovery with credentials (`POST /v1/autoconfig`). A stored credential is sent to whatever host the record names after the change. Since 2.80.1 |

Every operation in the [API reference](/docs/api/emailengine-api) publishes the action and group it requires as `x-ee-action` and `x-ee-group`, so the reference and the enforcement cannot disagree.

Two operations stay in an `admin` group that no record may name: `POST /v1/tokens`, which mints a token, and `GET /v1/account/{account}/oauth-token`, which returns the account's live provider access token. A token with any `permissions` record, whatever it lists, is refused on both. That is what keeps a narrowed token from widening itself. Before 2.80.1 the `admin` group also held the settings, OAuth2 application, license, token and provisioning operations; they are grantable since, each in its own group.

Two payload rules sit under the groups. A narrowed token that holds `settings` is still refused on `GET` and `POST /v1/settings` when the request names a privileged key: operator scripts, the link signing secret, the authentication server, proxy trust and local addresses, proxies, the built-in listeners, TLS certificates and provisioning, the service URL, mail certificate checking, the AI key and endpoint, the global webhook target and its custom headers, the webhook route target hosts, hosted page markup, the MCP and audit switches, and error reporting. The whole request answers `403` with a message naming the keys, rather than being applied minus them. And `proxy` in a submit, account or gateway payload is refused to any narrowed token, because it decides which host the stored credential is sent to.

A token that may not read the global webhook target does not learn its host from a failure either: since 2.99.0, a failed test, or a queued or failed delivery of the default webhook, gives such a token the HTTP status or the error code in place of the full message.

A request refused by the record answers `403 Forbidden` with the message `Unauthorized permission`. The [audit log](#audit-log) records why: `action` or `group` for the two-axis form, `grant` for the pair form, `restricted` for the `admin` group.

The admin token form offers presets that fill in a two-axis record: **Read only** (`read` on `account`, `mailbox`, `message`, `outbox` and `diagnostics`), **Mail agent** (`read`, `write` and `send` on `account`, `mailbox`, `message`, `submit` and `outbox`), **Send only** (`read` and `send` on `submit` and `outbox`) and **Everything allowed** (every action on every grantable group). The [MCP access levels](/docs/mcp/access-control#access-levels) are `grants` records listing the pairs of the approved levels.

## Token Management

### Export and Import Tokens

You can export tokens for backup or to transfer them between EmailEngine instances. Exported tokens can also be used as prepared tokens for automated deployments.

**Important:** Exported tokens are data structures containing the token hash, NOT the actual token value. The exported data CANNOT be used directly as an API token. Only the original token value generated during creation can be used for API authentication.

```bash
# Export a token (exports token metadata and hash)
emailengine tokens export -t TOKEN_VALUE

# Import a previously exported token
emailengine tokens import -t EXPORTED_DATA
```

For complete export/import workflows and prepared token configuration, see [Prepared Tokens](/docs/configuration/prepared-settings/tokens).

### Revoking Tokens

**Via web interface:**

1. Navigate to **Integrations** > **Access Tokens**
2. Find the token to revoke
3. Click **Delete**
4. Confirm deletion

Since v2.92.0 the list shows when each token was created and marks tokens that carry send restrictions, and the token's name opens a detail page: its scopes, account binding, permissions, every restriction, expiry, when and from where it was last used, its [audit log](#audit-log), and the webhook routes it created through the API. An expired token's page stays reachable, so you can see why a credential stopped working. **Delete token** on that page revokes it.

From v2.91.1, to revoke several at once, tick them and choose **Delete** in the bar at the bottom of the window. The dialog lists the tokens, asks you to type "delete", and reports each one as it goes. The **Bound to** and **Scope** filters above the list narrow it to one account's tokens or to tokens with a given scope.

![Access token list](/img/screenshots/tokens-list.png)
_The Access Tokens page lists active tokens with their descriptions and scopes_

**Via API:**

```bash
curl -X DELETE https://emailengine.example.com/v1/tokens/TOKEN_VALUE_OR_ID \
  -H "Authorization: Bearer ADMIN_TOKEN"
```

The path parameter accepts either the original token value or the token `id` (the SHA-256 hash shown by the token listing endpoints), so tokens can be revoked even if the original value is no longer available.

[Detailed API reference →](/docs/api/delete-v-1-tokens-token)

:::note[CLI Token Deletion]
The CLI does not have a `tokens delete` command. To delete tokens programmatically, use the API endpoint above or the web interface.
:::

### Audit Log

EmailEngine can record what each token actually did. It is off by default: turn on **Access token audit log** in the **Access control** card of **Configuration** > **Security** (the `tokenAuditLog` setting), after which every request a token makes is recorded, refusals included.

```bash
curl "https://emailengine.example.com/v1/tokens/TOKEN_VALUE_OR_ID/log?page=0&pageSize=20" \
  -H "Authorization: Bearer ADMIN_TOKEN"
```

[`GET /v1/tokens/{token}/log`](/docs/api/get-v-1-tokens-token-log) takes the token value or its `id`, and pages with `page` (zero-indexed) and `pageSize` (default 20, at most 200). The response carries `token` (the id), `total`, `page`, `pages` and the `entries`. A management agent reads the same log with the MCP tool `get_token_log`.

Since v2.92.0 the same entries are shown on the token's detail page in the admin interface, newest first. Entries recorded while the log was on stay readable after it is turned off.

![A token's detail page with its Activity list of recorded requests, each with time, account, client address and result](/img/screenshots/token-audit-log.png)

Each entry names the moment, the client address, the request, and what happened to it:

| Field | Meaning |
|-------|---------|
| `time` | When the request arrived |
| `ip` | The client address, resolved through the proxy configuration if there is one |
| `method`, `path` | The API operation, as the route pattern: `get` and `/v1/account/{account}/messages`. For SMTP and the IMAP proxy, `method` is the surface name instead |
| `action`, `group` | The permission the operation resolved to |
| `account` | The account the request named, when it named one |
| `status` | `allowed` or `denied` |
| `reason` | Why a denied request was refused: `scope`, `account`, `address`, `referrer` or `rateLimit` for a token-level refusal, `action`, `group`, `grant` or `restricted` when the `permissions` record refused it, `malformed` or `unclassified` when the record or the route could not be read, and `username` or `ip` when the SMTP server or the IMAP proxy refused the login, and since v2.92.0 `replyOnly` when the SMTP server or the IMAP proxy refused a reply-only token. `null` when allowed |

Retention is bounded per token by two limits, whichever is reached first:

| Limit | Setting | Environment variable | Default |
|-------|---------|----------------------|---------|
| Requests kept per token | `tokenLogEntries` | [`EENGINE_TOKEN_LOG_ENTRIES`](/docs/configuration/environment-variables#security--access-control) | 1000 |
| How long a log survives the token's last use, in seconds | `tokenLogAge` | [`EENGINE_TOKEN_LOG_AGE`](/docs/configuration/environment-variables#security--access-control) | 604800 (7 days) |

Since v2.86.0 both are also settings, shown under the audit log switch on the Security page (**Requests kept per token** and **Log retention after last use (days)**). The environment variable wins over the setting when it is set, and the page then flags the field and does not save it. Every write trims the log, so these bound its whole storage cost: a full log of typical entries is roughly 170KB of Redis per token, and it is the number of tokens that scales it, not the request volume. Both limits are privileged settings, so a narrowed token cannot shrink the audit trail its own requests land in.

A denied entry is the useful half: it shows an integration reaching for something its token was never granted, which is what a narrowed token is supposed to surface.

## Disabling Authentication (Development Only)

:::danger[Development only]
Disabling authentication removes all API access control. Use it on a local instance with test accounts, and re-enable it before the instance is reachable by anyone else.
:::

You can disable the access token requirement for development purposes:

1. Log in to EmailEngine web interface
2. Navigate to **Configuration** > **Security**
3. Uncheck **Require API authentication**
4. Save the page

**When disabled:**
- API calls work without `Authorization` header
- No token validation is performed
- All endpoints are accessible without authentication, except `POST /v1/tokens`, which refuses to mint a token for an unauthenticated caller
- No access control or user tracking

**Example:**
```bash
# With authentication disabled
curl https://emailengine.example.com/v1/accounts
# Works without Bearer token
```

**Use cases:**
- Local development without tokens
- Quick testing and debugging
- Development environment setup
- Learning the API

**Before going to production:**
1. Re-enable **Require API authentication**
2. Create proper access tokens
3. Remove any unauthenticated API calls from your code
4. Test with authentication enabled

## Token Restrictions

Access tokens can be configured with security restrictions to limit their usage by IP address, HTTP referrer, and rate limits, and since v2.92.0 to limit what and how much they send. These restrictions provide additional security layers for tokens used in different environments.

### Configuration Options

Token restrictions are configured when creating a token via the API:

```bash
curl -X POST https://emailengine.example.com/v1/tokens \
  -H "Authorization: Bearer EXISTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "description": "Restricted API token",
    "scopes": ["api"],
    "restrictions": {
      "addresses": ["192.168.1.0/24", "10.0.0.5"],
      "referrers": ["https://myapp.com/*", "*.example.org/*"],
      "rateLimit": {
        "maxRequests": 100,
        "timeWindow": 60
      }
    }
  }'
```

### IP Address Allowlist

Restrict token usage to specific IP addresses or CIDR ranges:

```json
{
  "restrictions": {
    "addresses": ["1.2.3.4", "5.6.7.8", "192.168.0.0/16", "10.0.0.0/8"]
  }
}
```

**Supported formats:**

- Single IPv4 addresses: `"192.168.1.100"`
- Single IPv6 addresses: `"2001:db8::1"`
- CIDR ranges: `"192.168.0.0/24"`, `"10.0.0.0/8"`

Requests from IP addresses not in the allowlist are rejected with `403 Forbidden` and the message `Unauthorized address`. The address is the one the [proxy configuration](/docs/deployment/nginx-proxy) resolves, so behind a reverse proxy the trusted `X-Forwarded-For` value is what gets matched.

### HTTP Referrer Patterns

Restrict token usage based on the HTTP `Referer` header. This is useful for tokens used in browser-based applications:

```json
{
  "restrictions": {
    "referrers": ["*web.domain.org/*", "*.domain.org/*", "https://domain.org/*"]
  }
}
```

**Pattern syntax:**

- `*` matches any sequence of characters
- Patterns are matched against the full referrer URL
- Multiple patterns can be specified (any match allows the request)

**Use cases:**

- Restrict tokens to specific web applications
- Prevent token misuse if leaked
- Enforce origin-based access control

A request whose `Referer` header matches none of the patterns is rejected with `403 Forbidden` and the message `Unauthorized referrer`.

:::warning[Referrer Limitations]
HTTP referrer restrictions can be bypassed by clients that do not send the `Referer` header or forge it. Use this as an additional layer of security, not as the sole protection mechanism.
:::

### Rate Limiting

Limit the number of API requests a token can make within a time window:

```json
{
  "restrictions": {
    "rateLimit": {
      "maxRequests": 100,
      "timeWindow": 60
    }
  }
}
```

**Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `maxRequests` | integer | Maximum number of requests allowed in the time window |
| `timeWindow` | integer | Time window duration in seconds |

**Example configurations:**

```javascript
// 20 requests per 2 seconds (burst protection)
{ "maxRequests": 20, "timeWindow": 2 }

// 1000 requests per hour (daily limit)
{ "maxRequests": 1000, "timeWindow": 3600 }

// 100 requests per minute (standard rate limit)
{ "maxRequests": 100, "timeWindow": 60 }
```

When the rate limit is exceeded, requests are rejected with `429 Too Many Requests`. The body carries `ttl`, the number of seconds until the window resets, and the response sets `X-RateLimit-Limit`, `X-RateLimit-Reset` and, since 2.79.8, `Retry-After` with the same number of seconds. Requests that are within the limit carry `X-RateLimit-Limit` and `X-RateLimit-Reset` plus `X-RateLimit-Remaining`.

```json
{
  "statusCode": 429,
  "error": "Too Many Requests",
  "message": "Rate limit exceeded",
  "ttl": 42
}
```

### Send Restrictions

Since v2.92.0 two restrictions govern what a token may send rather than which requests it may make. They were added for AI agents, which read text written by strangers and can be talked into sending mail, but they work on any token.

```json
{
  "restrictions": {
    "replyOnly": true,
    "sendRateLimit": {
      "maxMessages": 20,
      "timeWindow": 3600
    }
  }
}
```

Both are enforced on every API route that sends: [`POST /v1/account/{account}/submit`](/docs/api/post-v-1-account-account-submit), [`POST /v1/account/{account}/message/{message}/submit`](/docs/api/post-v-1-account-account-message-message-submit) (sending a stored draft), [`POST /v1/delivery-test/account/{account}`](/docs/api/post-v-1-deliverytest-account-account) and, since v2.93.0, `POST /v1/account/{account}/message/{message}/rsvp` (answering a meeting invitation by email). The [MCP](/docs/mcp) send tools dispatch through those routes, so the same rules hold there. The send limit also counts one message for each retry of a failed queued message and each delayed message sent now (`POST /v1/outbox/{queueId}/retry` and `/promote`), and applies on the [SMTP interface](/docs/sending/smtp-interface).

#### Reply-only

`replyOnly: true` limits the token to answering stored messages. The recipients and threading come from the message being answered. A submission has to:

- set `reference.message` to the id of a stored message, and `reference.action` to `reply` or `reply-all` (an absent `action` is a reply)
- leave out `to`, `cc`, `bcc`, `replyTo`, `envelope`, `headers`, `attachments`, `mailMerge`, `template` and `raw`. Custom headers are refused as a whole, because a header name such as `"Bcc "` is normalized into a real recipient header
- not set `reference.forwardAttachments` or `reference.ignoreMissing`

`subject`, `text`, `html`, `from`, `reference.inline` and `sendAt` are allowed. Sending a stored draft, answering a meeting invitation and starting a delivery test are refused outright, since none of them is a reply to a stored message. Storing a message with [`POST /v1/account/{account}/message`](/docs/api/post-v-1-account-account-message), which the MCP tool `create_draft` wraps, is refused as well: a reply takes its recipients from the message it answers, so a stored message with a `From` and `Cc` of the token's choosing would let a reply-all pick its recipients after all. A refused request answers `403` with the code `ReplyOnly`, and a refused field is named in `field`:

```json
{
  "statusCode": 403,
  "error": "Forbidden",
  "message": "This token can only send replies to stored messages: \"to\" is not allowed. The recipients come from the referenced message.",
  "code": "ReplyOnly",
  "field": "to"
}
```

A reply-only token cannot log in to the [SMTP interface](/docs/sending/smtp-interface), because an SMTP submission names its own recipients, or to the [IMAP proxy](/docs/receiving/imap-proxy-server), because an `APPEND` there stores a message just as the API route does. Either login fails with `Access denied, this token can only send replies through the API`. For the same reason, minting a reply-only token with the `smtp` or `imap-proxy` scope is refused.

#### Send limit

`sendRateLimit` caps the number of messages the token may submit in a time window:

| Parameter | Type | Description |
|-----------|------|-------------|
| `maxMessages` | integer | Maximum messages in the window, 1 to 1000000 |
| `timeWindow` | integer | Window length in seconds, 1 to 31622400 (366 days) |

It counts messages, not requests: a [mail merge](/docs/sending/mail-merge) counts one per entry, a `dryRun` counts nothing, and a request that passes validation and then fails, for example because the referenced message no longer exists, gives its units back. A request that does not fit in what is left of the window is refused whole, without using any of it. The answer is `429` with the code `SendRateLimited`, the seconds until the window resets in `ttl`, and the same number in a `Retry-After` header. Nothing is queued.

```json
{
  "statusCode": 429,
  "error": "Too Many Requests",
  "message": "Send limit reached: this token may submit 20 messages per hour. Try again in 1260 seconds",
  "code": "SendRateLimited",
  "ttl": 1260
}
```

A mail merge with more entries than `maxMessages` can never fit, and its message reads `Send limit exceeded` instead.

On the SMTP interface every accepted message counts one, and a message over the limit is refused with the temporary SMTP code `451`, so the client retries later. Sessions authenticated with the shared SMTP password rather than a token are not counted. The limit is read from the token record for every message, so a change takes effect within an open session.

The send limit is separate from `rateLimit`: a send is one request against `rateLimit` and one or more messages against `sendRateLimit`, and both have to allow it.

### Combining Restrictions

All restriction types can be combined. A request must satisfy ALL configured restrictions:

```bash
curl -X POST https://emailengine.example.com/v1/tokens \
  -H "Authorization: Bearer EXISTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "description": "Fully restricted frontend token",
    "scopes": ["api"],
    "restrictions": {
      "addresses": ["203.0.113.0/24"],
      "referrers": ["https://app.example.com/*"],
      "rateLimit": {
        "maxRequests": 50,
        "timeWindow": 60
      }
    }
  }'
```

### Disabling Restrictions

Set any restriction to `false` to disable it:

```json
{
  "restrictions": {
    "addresses": false,
    "referrers": false,
    "rateLimit": false,
    "sendRateLimit": false,
    "replyOnly": false
  }
}
```

Or omit the `restrictions` object entirely to create an unrestricted token.

## See Also

- [Command Line Interface (CLI)](/docs/configuration/cli) - Complete CLI reference for token management and administration
- [Prepared Tokens](/docs/configuration/prepared-settings/tokens) - CLI commands, export/import, and automated deployment configuration
- [API Authentication](/docs/api-reference#authentication) - Using tokens in API requests
- [Account Management API](/docs/api-reference/accounts-api) - Managing email accounts with tokens
- [Security Best Practices](/docs/deployment/security) - General security guidelines for EmailEngine deployment

