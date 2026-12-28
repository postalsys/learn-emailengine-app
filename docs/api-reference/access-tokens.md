---
title: Access Tokens
description: Creating EmailEngine access tokens, their scopes, permissions and restrictions, and how to review, audit and revoke them
sidebar_position: 2
---

# Access Tokens

Every request to the EmailEngine API is authenticated with an access token, a string of 64 hexadecimal characters:

```http
Authorization: Bearer f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc
```

What a token may do is decided by four things, and a request has to pass all of them. A token can also have an expiry date.

| Part | Decides |
|------|---------|
| [Scopes](#token-scopes) | Which interface the token opens: the REST API, the MCP endpoint, the SMTP server, the IMAP proxy or the metrics |
| [Account binding](#token-types) | Whether it reaches every account, or one |
| [Permissions](#permissions) | Which operations it may perform, on which kinds of data |
| [Restrictions](#token-restrictions) | From where and how often it may be used, and what it may send |

## Token ID

EmailEngine stores only the SHA-256 hash of each token, never the token value itself. This hash is the token's stable identifier:

- Returned as the `id` field by `GET /v1/tokens` (add `?account={account}` to list one account's tokens)
- Shown in the token list of the admin interface as the "Token ID" (first 8 characters, full hash on hover)
- Included in log entries, so API requests can be correlated to the token that made them

The token value cannot be recovered from the `id`. `DELETE /v1/tokens/{token}` accepts either the original token value or the token `id`.

## Token Types

### System-Wide Tokens

A system-wide token reaches every account and every endpoint, unless a `permissions` record narrows it. Use one for administration: registering accounts, changing settings, and work that spans accounts. Create it in the admin interface or with the CLI. The API mints a system-wide token only with a `permissions` record.

### Account-Specific Tokens

An account-specific token is bound to one account, and a request that names another account is refused with `403` and `Unauthorized account`. Use one for each user of a multi-tenant application, and for third-party integrations. Create it in the admin interface, with the `-a` option of the CLI, or over the API with an `account` field.

A bound token reaches the endpoints that have `{account}` in their path. Of the other endpoints it reaches these, held to its own account:

- the [templates](/docs/sending/templates) of the account
- the [webhook routes](/docs/webhooks/webhook-routing#restricted-credentials) bound to the account
- `GET /v1/tokens?account={account}`, the list of tokens bound to the account

It cannot create tokens. Many instance-wide endpoints have a form with the account in the path, such as `/v1/account/{account}/outbox`.

## Creating Tokens

| Method | Use it for |
|--------|------------|
| [Admin interface](#in-the-admin-interface) | Creating a token by hand, with every option |
| [CLI](#on-the-command-line) | Scripts and deployments, before the API has a token to be called with |
| [API](#over-the-api) | Applications that mint a narrowed token for each user or integration |

### In the admin interface

1. Open **Integrations** > **Access Tokens** and click **Create access token**
2. Enter a **Description** that names the application, and pick an **Account** to bind the token to one
3. Choose when it **Expires**, and tick the **Allowed scopes**
4. To narrow it, tick **Restrict what this token can do** and pick a preset or the exact [permissions](#permissions)
5. When the token can send email, optionally turn on the **Sending safeguards**, see [Send restrictions](#send-restrictions)
6. Click **Create access token** at the bottom of the form, and copy the token from the dialog that opens. It is shown only once

The form starts with only the **API** scope ticked (since v2.92.0; earlier versions started with **All scopes**). The **Expires** field offers **Never** (the default), 30 days, 90 days, 1 year or a custom date, and a custom date expires at the end of that day (UTC). The **Sending safeguards** box appears while the chosen scopes and permissions can send: over SMTP, or through a `send` grant on `submit`. **Reply-only** is unavailable while the SMTP scope is ticked, directly or through **All scopes**. A token with **Reply-only** and the **IMAP Proxy** scope is refused when the form is submitted.

![The new token form with a description, a 90-day expiry, the API scope and a send limit](/img/screenshots/token-new-form.png)
_The token form takes a description, an optional account binding and the allowed scopes, and can narrow what the token may do. The generated token value is shown only once_

### On the command line

```bash
# A system-wide token with every scope
emailengine tokens issue \
  -d "My admin token" \
  -s "*" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# An API token bound to one account
emailengine tokens issue \
  -d "User token" \
  -s "api" \
  -a "user123" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

The command prints the token. Without `-s` it issues a `*` token, and without `-d` the description is `Generated at <timestamp>`. See the [CLI](/docs/configuration/cli#issue-token) page for the options, and [Prepared Tokens](/docs/configuration/prepared-settings/tokens) for loading a token into a new instance at startup.

### Over the API

[`POST /v1/tokens`](/docs/api/post-v-1-tokens) mints narrowed tokens only: the request has to bind the token to an `account` or carry a `permissions` record. A token that reaches every account and endpoint comes from the admin interface or the CLI.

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

```json
{
  "token": "f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc",
  "id": "1bc12baf7f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe4d2e9f5d5e1a"
}
```

The token value is returned once and stored hashed. The `id` is what the listings report afterwards.

| Field | Type | Description |
|-------|------|-------------|
| `description` (required) | string | Token description |
| `scopes` (required) | array | One or more of `api`, `smtp`, `imap-proxy`, `mcp` and `mcp-manage` |
| `account` | string | Account ID to bind the token to. Required without `permissions` |
| `permissions` | object | `actions` and `groups` allowlists, or a `grants` pair list, see [Permissions](#permissions). Required without `account` |
| `restrictions` | object | Address, referrer and rate limits, and the send restrictions, see [Token Restrictions](#token-restrictions) |
| `expires` | date-time | When the token stops working. Omit for a token that never expires. The record of an expired token is removed the next time the token is presented or listed |
| `metadata` | string | Arbitrary JSON, stored with the token and returned by `GET /v1/tokens/{token}` |

**Who may mint.** The calling token has to be system-wide, have the `*` or `api` scope, and carry no `permissions` record, since token creation is in the never-grantable `admin` group. A request made while API authentication is switched off is refused too.

**No wider than the caller.** The new token inherits nothing from the calling token, and cannot be less restricted than it. When the calling token carries an address allowlist, a referrer allowlist, a rate limit, an expiry or (since v2.92.0) a send restriction, the request has to repeat each of them at least as narrowly. A request that would widen any of them is refused with `403` and the code `MintWidensRestrictions`. Since v2.82.0; earlier releases minted the token as requested.

:::note[Deprecated paths]
EmailEngine 2.79.0 renamed the token endpoints. `POST /v1/token`, `DELETE /v1/token/{token}` and `GET /v1/tokens/account/{account}` still answer, with the same handlers as `POST /v1/tokens`, `DELETE /v1/tokens/{token}` and `GET /v1/tokens?account=user123`, so existing integrations keep working, but they are left out of the OpenAPI document and the API reference. Use the new paths.
:::

## Token Scopes

Scopes define what a token can access:

| Scope | Opens | Issued from |
|-------|-------|-------------|
| `*` | Everything | Admin interface, CLI |
| `api` | The REST API, and the [MCP endpoint](/docs/mcp). Not `/metrics` | Admin interface, CLI, API |
| `metrics` | The [Prometheus metrics](/docs/advanced/monitoring) at `/metrics` | Admin interface, CLI |
| `smtp` | The [SMTP server](/docs/sending/smtp-interface) | Admin interface, CLI, API |
| `imap-proxy` | The [IMAP proxy](/docs/receiving/imap-proxy-server) | Admin interface, CLI, API |
| `mcp` | The mail, calendar, contacts and tasks tools at `/mcp`, and nothing on the REST API | Admin interface, CLI, API |
| `mcp-manage` | The instance management tools at `/mcp`, and nothing on the REST API. Since v2.80.1 | Admin interface, CLI, API |

A token can have several scopes, for example `["api", "smtp"]`. The CLI issues the MCP scopes only with an access level (`mcp:read`, `mcp-manage:observe` and so on, since v2.82.1), see [Connecting Agents](/docs/mcp/connect-clients#3-minting-the-token-outside-the-admin-interface).

Inside MCP each scope admits only the operations its own tools wrap, whatever the `permissions` record says. Neither MCP scope can mint a token or read a stored credential. See [MCP Access Control](/docs/mcp/access-control).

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

Two payload rules sit under the groups. A narrowed token that holds `settings` is still refused on `GET` and `POST /v1/settings` when the request names a privileged key: operator scripts, the link signing secret, the authentication server, proxy trust and local addresses, proxies, the built-in listeners, TLS certificates and provisioning, the service URL, mail certificate checking, the AI key and endpoint, the global webhook target and its custom headers, the webhook route target hosts, hosted page markup, the MCP and audit switches, admin session binding, and error reporting. The whole request answers `403` with a message naming the keys, rather than being applied minus them. And `proxy` in a submit, account or gateway payload is refused to any narrowed token, because it decides which host the stored credential is sent to.

A token that may not read the global webhook target does not learn its host from a failure either: since 2.99.0, a failed test, or a queued or failed delivery of the default webhook, gives such a token the HTTP status or the error code in place of the full message.

A request refused by the record answers `403 Forbidden` with the message `Unauthorized permission`, and `requiredPermission` in the body names the `action` and `group` that were missing. The [audit log](#audit-log) records why: `action` or `group` for the two-axis form, `grant` for the pair form, `restricted` for the `admin` group.

The admin token form offers presets that fill in a two-axis record: **Read only** (`read` on `account`, `mailbox`, `message`, `outbox` and `diagnostics`), **Mail agent** (`read`, `write` and `send` on `account`, `mailbox`, `message`, `submit` and `outbox`), **Send only** (`read` and `send` on `submit` and `outbox`) and **Everything allowed** (every action on every grantable group). The [MCP access levels](/docs/mcp/access-control#access-levels) are `grants` records listing the pairs of the approved levels.

![The Access level card with Restrict what this token can do selected and the Read only preset filled in](/img/screenshots/token-permissions-editor.png)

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

On **Integrations** > **Access Tokens**, open the menu at the end of the token's row and choose **Delete**. Every client using the token is refused from the next request.

The token's name opens a detail page (since v2.92.0): its scopes, account binding, permissions, every restriction, expiry, when and from where it was last used, its [audit log](#audit-log), and the webhook routes it created through the API. An expired token's page stays reachable, so you can see why a credential stopped working. **Delete token** on that page revokes it.

To revoke several at once, tick them and choose **Delete** in the bar at the bottom of the window (since v2.91.1). The **Bound to** and **Scope** filters above the list narrow it to one account's tokens or to tokens with a given scope.

![The Access Tokens page listing tokens with their scopes, expiry and last use](/img/screenshots/tokens-list.png)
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

![The Activity card of a token listing its requests, each with time, account, client address and result; one was refused](/img/screenshots/token-audit-log.png)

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

A denied entry shows an integration reaching for something its token was never granted.

## Disabling Authentication (Development Only)

:::danger[Development only]
Disabling authentication removes all API access control. Use it on a local instance with test accounts, and re-enable it before the instance is reachable by anyone else.
:::

To call the API without a token, untick **Require API authentication** under **Configuration** > **Security** and save the page.

API calls then work without an `Authorization` header, on every endpoint except `POST /v1/tokens`, which refuses to mint a token for an unauthenticated caller. `EENGINE_REQUIRE_API_AUTH=false` does the same as an environment variable.

## Token Restrictions

Restrictions limit from which addresses and pages a token is used, how many requests it may make, and since v2.92.0 what and how much it may send.

Set them in the `restrictions` object when you create the token. A request has to pass every restriction the token has:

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

| `maxRequests` | `timeWindow` | Limit |
|---------------|--------------|-------|
| `20` | `2` | 20 requests in 2 seconds, against bursts |
| `100` | `60` | 100 requests per minute |
| `1000` | `3600` | 1,000 requests per hour |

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

