---
title: Settings Reference
description: Reference of the runtime settings EmailEngine stores in Redis, how they are read and written through the API, and how they relate to startup configuration
sidebar_position: 3
---

# Settings Reference

EmailEngine is configured in two places. Startup configuration is read from the environment, the command line or a TOML file when the process starts, and changing it needs a restart. Runtime settings live in Redis, are written through `POST /v1/settings` or the admin interface, and take effect without one.

This page is the reference for the runtime settings, and for how the two halves fit together. Every startup variable is documented in [Environment Variables](/docs/configuration/environment-variables), which also gives the command-line argument and configuration-file key each one corresponds to.

## Configuration Types

### Startup Configuration

Loaded at startup. Requires a restart to apply changes.

- HTTP host and port, worker counts, Redis connection
- The encryption secret and the prepared license, token and password
- Log level and raw protocol logging
- TLS material for the listeners EmailEngine runs itself
- Feature gates such as the MCP routes

Some of these variables only seed a runtime setting the first time an instance starts, after which the stored setting is what counts. Each one says so where it is documented.

### Runtime Configuration

Stored in Redis. Changed through the settings API or the web interface without a restart.

- Service URL and the webhook target, events and payload contents
- Sending limits, tracking, and the local addresses and proxies used for mail connections
- The built-in SMTP server and IMAP proxy
- Locale, timezone and hosted-page branding
- OAuth2 applications, which are a separate API resource rather than settings keys

## Startup Configuration Reference

Startup variables are documented on one page, [Environment Variables](/docs/configuration/environment-variables). It is organized by topic:

| Topic | Section |
|-------|---------|
| Host, port and reverse proxy handling | [Server and Connection](/docs/configuration/environment-variables#server--connection), [Reverse Proxy Mode](/docs/configuration/environment-variables#reverse-proxy-mode), [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses) |
| Redis connection and key prefix | [Redis](/docs/configuration/environment-variables#redis) |
| Timeouts, batch sizes and the authentication-failure window | [Email Protocol Settings](/docs/configuration/environment-variables#email-protocol-settings), [Max IMAP Auth Failure Time](/docs/configuration/environment-variables#max-imap-auth-failure-time) |
| Worker counts and queue concurrency | [Worker Threads](/docs/configuration/environment-variables#worker-threads), [Queue Management](/docs/configuration/environment-variables#queue-management) |
| Webhook delivery timeout and egress policy | [Webhook Delivery](/docs/configuration/environment-variables#webhook-delivery) |
| The encryption secret, admin allowlist, API auth and token audit retention | [Security and Access Control](/docs/configuration/environment-variables#security--access-control) |
| TLS for the API, SMTP and IMAP proxy listeners | [TLS Configuration](/docs/configuration/environment-variables#tls-configuration) |
| Single sign-on through OIDC or Okta | [Single Sign-On](/docs/configuration/environment-variables#single-sign-on-sso) |
| CORS, raw logging, feature gates and the update check | [Advanced Settings](/docs/configuration/environment-variables#advanced-settings), [Cross-Origin Requests](/docs/configuration/environment-variables#cors-configuration) |
| Prepared settings, token, password and license | [Prepared Configuration](/docs/configuration/environment-variables#prepared-configuration) |
| Log level and Sentry error reporting | [Logging and Monitoring](/docs/configuration/environment-variables#logging--monitoring) |
| The calendars, contacts and tasks switch and sync intervals | [Calendars, Contacts and Tasks](/docs/configuration/environment-variables#calendars-contacts-and-tasks) |
| Extra trusted certificate authorities | [Additional Trusted Certificate Authorities](/docs/configuration/environment-variables#additional-trusted-certificate-authorities) |
| Shortened timers and endpoint overrides for test suites | [Test Suite Overrides](/docs/configuration/environment-variables#test-suite-overrides) |

Command-line and configuration-file equivalents are in the same place, under [Environment Variable to CLI Mapping](/docs/configuration/environment-variables#environment-variable-to-cli-mapping), and the full argument list is in the [CLI reference](/docs/configuration/cli#all-server-arguments).

## Reading and Writing Runtime Settings

`POST /v1/settings` takes an object of the keys to change and answers with the list of keys it wrote:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhooks",
    "webhooksEnabled": true,
    "webhookEvents": ["messageNew", "messageDeleted", "authenticationError"]
  }'
```

```json
{
  "updated": ["webhooks", "webhooksEnabled", "webhookEvents"]
}
```

Keys left out of the request keep their stored values. Reading them back is the reverse: `GET /v1/settings` returns only the keys you ask for, each named as a query parameter set to `true`.

```bash
curl "https://emailengine.example.com/v1/settings?webhooks=true&webhooksEnabled=true" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

A read does not return credentials. The user information in a proxy, webhook or authentication server URL (the last since v2.82.0) and the values of custom webhook headers come back as `******`, and the encrypted keys come back as booleans saying whether a value is stored. That matters for a read-modify-write round trip: `POST /v1/settings` skips a masked value when it matches the stored one and refuses it otherwise, so send the real credential or leave the key out.

The same values are edited under **Configuration** in the admin interface, and can be provisioned with the `EENGINE_SETTINGS` environment variable:

```bash
EENGINE_SETTINGS='{"serviceUrl":"https://emailengine.example.com","webhooks":"https://your-app.com/webhooks","webhooksEnabled":true,"webhookEvents":["*"]}'
```

`EENGINE_SETTINGS` is validated against the settings schema at startup. A value that fails validation stops EmailEngine from starting, and an unknown key is dropped and logged as an error, so a typo does not pass unnoticed. Its keys are written again on every start, so a value saved for one of them in the admin interface reverts at the next restart; the settings pages mark those fields. See [Prepared Settings](/docs/configuration/prepared-settings) for the full provisioning workflow.

### Settings a Narrowed Token Cannot Touch

Since v2.80.1 the settings endpoints are grantable to a token with a `permissions` record (the `settings` group, see [Access Tokens](/docs/api-reference/access-tokens#permissions)), but such a token cannot read or write the keys that would make a settings editor more than that. A request that names one of them, on `GET /v1/settings` or `POST /v1/settings`, is refused whole with `403` and the message `A token with restricted permissions can not change <keys>` (or `read <keys>`), rather than answered minus the privileged keys. The MCP settings tools leave the same keys out of their schemas.

The privileged keys, by the reason they are on the list:

| Reason | Keys |
|--------|------|
| Operator code run inside the instance | `openAiPreProcessingFn`, `scriptEnv` |
| The link signing secret | `serviceSecret` |
| The authentication server | `authServer` |
| Proxy trust and local addresses | `enableApiProxy`, `localAddresses` |
| Proxies every connection goes through | `proxyEnabled`, `proxyUrl`, `httpProxyEnabled`, `httpProxyUrl` |
| The built-in listeners | `smtpServerEnabled`, `smtpServerHost`, `smtpServerPort`, `smtpServerAuthEnabled`, `smtpServerPassword`, `smtpServerProxy`, `smtpServerTLSEnabled`, `imapProxyServerEnabled`, `imapProxyServerHost`, `imapProxyServerPort`, `imapProxyServerPassword`, `imapProxyServerProxy`, `imapProxyServerTLSEnabled` |
| TLS certificates and provisioning | `apiTLSCertificate`, `smtpServerTLSCertificate`, `imapProxyServerTLSCertificate`, `tlsProvisioning`, `tlsHostnames` |
| The service URL | `serviceUrl` |
| Mail certificate checking | `ignoreMailCertErrors` |
| The AI key and endpoint | `openAiAPIKey`, `openAiAPIUrl` |
| The webhook target and its custom headers | `webhooks`, `webhooksCustomHeaders` |
| The webhook route target hosts (since v2.92.0) | `webhookRouteTargetHosts` |
| Hosted page markup | `templateHeader`, `templateHtmlHead` |
| The MCP and audit switches | `mcpEnabled`, `mcpOAuthEnabled`, `tokenAuditLog`, `tokenLogEntries`, `tokenLogAge` |
| Admin session binding | `dbscEnabled` |
| Error reporting | `sentryEnabled`, `sentryDsn` |

A token with no `permissions` record is not affected.

## Runtime Settings Reference

Every key `POST /v1/settings` accepts, as listed in the [OpenAPI spec](/docs/api/post-v-1-settings). Values live in Redis; `GET /v1/settings?webhooks=true` reads them back by name. Type and default are what the source applies when the key is unset.

### Webhooks

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `webhooksEnabled` | boolean | off | Enable webhook delivery for all accounts |
| `webhooks` | string | unset | Target URL for webhook POST requests |
| `webhookEvents` | array of strings | unset (nothing is delivered) | Allowlist of event names; `["*"]` delivers every event |
| `webhooksCustomHeaders` | array of `{key, value}` | unset | Extra HTTP headers sent with every webhook |
| `webhookRouteTargetHosts` | array of strings | unset (none allowed) | Hosts that [webhook routes](/docs/webhooks/webhook-routing#allowed-target-hosts) written by a restricted access token may target, over https: `host`, `host:port` or `*.example.com`. Up to 100. Does not limit the admin interface or unrestricted tokens (since v2.92.0) |
| `webhooksDeliveryAttempts` | integer, 1 to 100 | `10` | Attempts a webhook delivery gets, the first included, before it is given up on. Applies to events queued after the change (since v2.86.0) |
| `webhooksRetryDelay` | integer, 1000 to 3600000 | `5000` | Delay before the first retry of a failed delivery, in milliseconds. It doubles with every attempt after that. Applies to events queued after the change (since v2.86.0) |
| `notifyHeaders` | array of strings | unset | Email headers to include in webhook payloads. Listing `OTP-Token` (or `*`) also adds the `otp` field, the one-time passcode, to `messageNew` payloads (since v2.87.0) |
| `notifyText` | boolean | `true` | Include message text in webhook payloads |
| `notifyTextSize` | integer | `2097152` | Maximum text size in webhook payloads, in bytes |
| `notifyWebSafeHtml` | boolean | off | Replace the HTML body with a [web-safe](/docs/receiving/web-safe-html) rendering |
| `disableThreadCollapse` | boolean | off | Stop web-safe HTML, in webhooks and in message responses that ask for it, from folding quoted thread history into a collapsed block. `EENGINE_DISABLE_THREAD_COLLAPSE` overrides it (setting since v2.86.0) |
| `notifyAttachments` | boolean | off | Include attachment content in webhook payloads |
| `notifyAttachmentSize` | integer | unset (no limit) | Skip attachments larger than this many bytes |
| `notifyCalendarEvents` | boolean | off | Include parsed calendar events in webhook payloads |
| `inboxNewOnly` | boolean | off | Send `messageNew` only for messages arriving in the Inbox |

`webhookEvents` is an allowlist with no default, so an instance with `webhooksEnabled` on and no event list delivers nothing. Since v2.85.0, an event that `webhooksEnabled`, `webhookEvents` or `inboxNewOnly` rules out is not queued at all (custom webhook routes still receive events the allowlist excludes); the message content behind a `messageNew` is still fetched first. The `notify*` keys decide how large a payload gets: a `messageNew` body carries up to `notifyTextSize` bytes of message text, and attachment content is base64, so it arrives about a third larger than the file. Per-account webhook routes and the full event list are covered in [Webhooks](/docs/webhooks/overview); the delivery timeout and the egress policy are startup variables, under [Webhook Delivery](/docs/configuration/environment-variables#webhook-delivery).

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "notifyText": true,
    "notifyTextSize": 50000,
    "notifyAttachments": true,
    "notifyAttachmentSize": 1048576,
    "notifyCalendarEvents": true,
    "notifyHeaders": ["List-Unsubscribe", "X-Mailer"]
  }'
```

### Service

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `serviceUrl` | string | unset | Public base URL of this instance. Only the origin is stored; a path is dropped |
| `notificationBaseUrl` | string | falls back to `serviceUrl` | Public callback URL for provider push notifications |
| `serviceSecret` | string | random, generated at first start | HMAC key for webhook signatures and signed links. A blank value is ignored rather than stored |
| `authServer` | string | unset | External authentication server that returns account credentials on demand |
| `tokenAuditLog` | boolean | off | Record every request each access token makes |
| `tokenLogEntries` | integer, 1 to 1000000 | `1000` | Requests kept per access token in the audit log. `EENGINE_TOKEN_LOG_ENTRIES` overrides it (setting since v2.86.0) |
| `tokenLogAge` | integer (seconds) | `604800` (7 days) | How long a token's audit log survives its last use. `EENGINE_TOKEN_LOG_AGE` overrides it (setting since v2.86.0) |
| `dbscEnabled` | boolean | off | Bind admin sessions to the signing-in device in browsers that support it. Needs an `https` `serviceUrl`. See [Device-Bound Sessions](/docs/deployment/admin-authentication#device-bound-sessions-beta). Since v2.87.2 |
| `enableApiProxy` | boolean | on, unless `EENGINE_API_PROXY` says otherwise | Trust `X-Forwarded-*` headers from a reverse proxy |
| `locale` | `en`, `et`, `fr`, `de`, `pl`, `ja`, `nl`, `sv`, `es`, `it`, `tr`, `fi`, `lv`, `lt` | `en` | Default language of the hosted pages. `sv`, `es`, `it` and `tr` since v2.81.0, `fi`, `lv` and `lt` since v2.95.0. See [Translations](/docs/configuration/translations) |
| `timezone` | string | unset | Default timezone for date display, as an IANA identifier |
| `pageBrandName` | string | unset | Brand name in page titles |
| `templateHeader` | string | unset | HTML injected at the top of hosted pages |
| `templateHtmlHead` | string | unset | HTML injected into the `<head>` of hosted pages |
| `scriptEnv` | string (JSON object) | `{}` | Values the deprecated webhook route and AI filter scripts read as `env`. The [event filter](/docs/webhooks/webhook-routing#event-filter) that replaces them runs no code and does not use it |
| `logs` | object `{all, maxLogLines}` | `{"all": false, "maxLogLines": 10000}` | Per-account protocol logging |
| `sentryEnabled` | boolean | off; on while a trial license is active and the operator has not set it | Report unhandled errors to Sentry. Ignored when `SENTRY_DSN` is set in the environment, and while a [Developer plan](/docs/licensing#limited-licenses-developer-plan-and-starter) key is registered, which always reports to the EmailEngine developers' Sentry |
| `sentryDsn` | string | unset (the EmailEngine developers' instance) | Sentry DSN to report to. Ignored under a Developer plan key |
| `mcpEnabled` | boolean | off | Serve the [MCP endpoint](/docs/mcp) at `/mcp` |
| `mcpOAuthEnabled` | boolean | off | Run the built-in OAuth 2.1 authorization server for MCP clients |

#### Service URL

`serviceUrl` is the public base URL every generated link is built from: OAuth2 redirect URIs, hosted authentication forms, tracking and unsubscribe links, and the MCP OAuth discovery documents. It has no environment variable of its own, so on a fresh instance it is set through the API, through `EENGINE_SETTINGS`, or under **Configuration** > **General**.

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"serviceUrl": "https://emailengine.example.com"}'
```

#### Access Token Audit Log

`tokenAuditLog` records every request each access token makes, allowed and denied alike, readable with [`GET /v1/tokens/{token}/log`](/docs/api-reference/access-tokens#audit-log). Entries exist only from the moment it is switched on, so turning it on after an incident recovers nothing.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"tokenAuditLog": true}'
```

Retention per token is bounded by `tokenLogEntries` (1000 requests) and `tokenLogAge` (7 days after the last use), whichever is reached first. A full log of typical entries is roughly 170 KB of Redis per token. Both are edited under **Configuration** > **Security**, and `EENGINE_TOKEN_LOG_ENTRIES` and `EENGINE_TOKEN_LOG_AGE` override them (see [Settings an Environment Variable Overrides](#settings-an-environment-variable-overrides)).

#### MCP Endpoint

Serving the [Model Context Protocol](/docs/mcp) at `/mcp` takes two switches, and both have to be on.

`EENGINE_MCP_ENABLED` is the deployment gate, and it defaults to `true`. Setting it to `false` means the `/mcp` routes, the OAuth endpoints and the MCP configuration page are never registered, and `mcpEnabled` has no effect. It is a startup variable, so a change needs a restart.

`mcpEnabled` is the runtime switch, off by default and changed under **Configuration** > **MCP**. While it is off, every request to `/mcp` answers `404`.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mcpEnabled": true}'
```

`mcpOAuthEnabled` runs the built-in OAuth 2.1 authorization server used by MCP clients that cannot be configured with a static access token, such as web connectors. It requires `mcpEnabled` and a configured `serviceUrl`; without both, the OAuth discovery endpoints answer `404`.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mcpOAuthEnabled": true, "serviceUrl": "https://emailengine.example.com"}'
```

#### Branding of Hosted Pages

`templateHeader` and `templateHtmlHead` inject HTML into the hosted authentication forms and the other hosted pages, for a header of your own, a stylesheet or an analytics snippet. Each accepts up to 1 MB. `pageBrandName` replaces the product name in page titles. All three are edited under **Configuration** > **Branding**. `locale` and `timezone` set the language and the timezone dates are rendered in, and live under **Configuration** > **General**.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "locale": "en",
    "timezone": "America/New_York",
    "pageBrandName": "My Company"
  }'
```

### Mail Handling

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `imapIndexer` | `full` or `fast` | `full` | How much of a mailbox to track per sync; `fast` misses deletions and flag changes |
| `resolveGmailCategories` | boolean | off | Detect Gmail category tabs for IMAP connections |
| `ignoreMailCertErrors` | boolean | off | Accept invalid TLS certificates from mail servers |
| `trackOpens` | boolean | off | Insert a tracking pixel into outgoing HTML |
| `trackClicks` | boolean | off | Rewrite links in outgoing HTML for click tracking |
| `trackSentMessages` | boolean | off | Deprecated, use `trackClicks` and `trackOpens`. While it is on, open and click tracking default to on for a message that does not set them |
| `smtpEhloName` | string | system hostname | Hostname for SMTP EHLO/HELO |
| `deliveryAttempts` | integer | `10` | Delivery attempts before a queued message is marked failed |
| `queueKeep` | integer | `0`, or `EENGINE_QUEUE_REMOVE_AFTER` | Completed queue entries to keep. A value above `queueKeepFailed` raises the failed-entry count too |
| `queueKeepFailed` | integer, at least 1 | `500` | Failed entries kept per queue, at least. `EENGINE_QUEUE_KEEP_FAILED` overrides it (setting since v2.86.0) |
| `queueKeepFailedAge` | integer (seconds) | `604800` (7 days) | How long failed entries are kept. `EENGINE_QUEUE_KEEP_FAILED_AGE` overrides it (setting since v2.86.0) |
| `queueKeepFailedContent` | integer | `100` | How many of the most recent failed messages keep their content so they can be retried; `0` keeps none. `EENGINE_QUEUE_KEEP_FAILED_CONTENT` overrides it (setting since v2.86.0) |
| `queueKeepFailedContentSize` | integer (bytes) | `104857600` (100 MB) | Total size of the kept failed-message content; `0` keeps none. `EENGINE_QUEUE_KEEP_FAILED_CONTENT_SIZE` overrides it (setting since v2.86.0) |
| `imapStrategy` | `default`, `dedicated`, `random` | `default` | How mailbox access picks a local address: IMAP sessions, Gmail API and Microsoft Graph requests, and OAuth2 token requests. Labelled **Mailbox access** in the admin UI |
| `smtpStrategy` | `default`, `dedicated`, `random` | `default` | How sending over SMTP picks a local address. Labelled **Sending over SMTP** in the admin UI |
| `localAddresses` | array of IP strings | unset | Local addresses available to the strategies above |
| `proxyEnabled` | boolean | off | Route every outbound connection through a proxy: IMAP and SMTP sessions, and, since v2.79.9, HTTP requests too |
| `proxyUrl` | string | unset | Proxy URL, for example `socks5://proxy.example.com:1080` |
| `httpProxyEnabled` | boolean | off, or `EENGINE_HTTP_PROXY_ENABLED` | Send outbound HTTP requests (webhooks, OAuth2, provider APIs) through a proxy of their own instead of `proxyUrl` |
| `httpProxyUrl` | string | unset, or `EENGINE_HTTP_PROXY_URL` | HTTP proxy URL, used in place of `proxyUrl` for HTTP requests |
| `gmailSubscriptionTtl` | integer (days) | unset (Google default, 31 days) | Gmail Pub/Sub subscription inactivity expiry; `0` never expires |
| `imapClientName` | string | unset | Client name advertised through the IMAP ID extension |
| `imapClientVersion` | string | unset | Client version advertised through IMAP ID |
| `imapClientVendor` | string | unset | Vendor advertised through IMAP ID |
| `imapClientSupportUrl` | string | unset | Support URL advertised through IMAP ID |

#### Gmail Pub/Sub Subscription TTL

`gmailSubscriptionTtl` controls how long a Gmail Pub/Sub subscription survives without activity before Google deletes it. It is also editable at **Integrations** > **OAuth2 Apps** > **Gmail subscriptions**, as **Subscription TTL**.

| Value | Behavior |
|-------|----------|
| Unset | Google default, 31 days |
| `0` | Never expires |
| `1` to `365` | Custom TTL in days |

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"gmailSubscriptionTtl": 0}'
```

A change takes effect when a subscription is next created or updated, not immediately. See [Gmail Pub/Sub Integration](/docs/accounts/gmail/gmail-pubsub#subscription-expiration-ttl).

#### IMAP ID Extension

The four `imapClient*` keys fill in the IMAP ID response ([RFC 2971](https://tools.ietf.org/html/rfc2971)) EmailEngine sends to mail servers. Some servers adjust rate limits, feature availability or logging based on what the client reports.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imapClientName": "EmailEngine",
    "imapClientVersion": "2.79.4",
    "imapClientVendor": "Postal Systems"
  }'
```

### AI Processing

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `generateEmailSummary` | boolean | off | Generate a summary for each incoming message. Turning it on also turns `notifyText` on |
| `openAiAPIKey` | string | unset | OpenAI API key |
| `openAiModel` | string | `gpt-6-luna` | Model name |
| `openAiAPIUrl` | string | `https://api.openai.com` | API base URL |
| `openAiTemperature` | number | unset | Sampling temperature. Not sent to a reasoning model while it reasons |
| `openAiTopP` | number | unset | Nucleus sampling parameter. Not sent to a reasoning model while it reasons |
| `openAiReasoningEffort` | string | unset | Reasoning effort for reasoning models (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`). Unset sends `low` to a reasoning model and nothing to any other |
| `openAiMaxTokens` | number | 30000 | Token budget for the prompt, the instructions and the email together |
| `openAiPrompt` | string | unset | Instructions for the AI, sent as the system message. Unset means the built-in instructions |
| `openAiPreProcessingFilter` | object or `null` | unset | Which new messages are processed: accounts, folders and conditions, without code. Unset means every Inbox message. An empty filter is stored as `null`. Since v2.92.0 |
| `openAiPreProcessingFn` | string | unset | Deprecated since v2.92.0: the script stops running after 2027-07-01. JavaScript filter deciding which messages are processed. Not run while `openAiPreProcessingFilter` is set |
| `openAiGenerateEmbeddings` | boolean | off | Removed in v2.82.0. Still accepted, has no effect |
| `generateRiskAssessment` | any | unset | Removed. Still accepted and dropped, has no effect |

`POST /v1/settings` refuses a request that sets both `openAiPreProcessingFilter` and `openAiPreProcessingFn`, and it refuses a filter from a token with a `permissions` record while a script is stored, because the script is a privileged setting and the filter would override it. The **Configuration** > **AI processing** page saves one or the other, and offers the script editor only while a script is stored.

`openAiAPIUrl` points these calls at an OpenAI-compatible service other than OpenAI itself, and it has to include whatever path prefix that service mounts its API under. For Azure OpenAI that means `https://<your-resource>.openai.azure.com/openai/v1`, not the bare host. See [AI and ChatGPT integration](/docs/receiving/ai-processing) for what the generated fields contain and where they appear.

The Document Store settings (`documentStoreUrl`, `documentStoreIndex`, `documentStoreAuthEnabled`, `documentStoreUsername`, `documentStorePassword`, `documentStoreGenerateEmbeddings`, `documentStorePreProcessingEnabled` and the chat model) were removed with the feature in v2.82.0. A request that still names one of them is refused as an unknown key with `400`. The one exception is `documentStoreEnabled`, which is accepted so that an upgraded instance can clear the notice the stored value keeps showing on the admin pages: send `{"documentStoreEnabled": false}`.

### Calendars, Contacts and Tasks

Present only while `EENGINE_CALENDAR_CONTACTS_ENABLED` is not `false`; with the feature switched off these keys are unknown and refused. They have no admin page and are set through the API or `EENGINE_SETTINGS`. Since v2.93.0. See [Calendars, Contacts and Tasks](/docs/calendars-contacts).

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `calendarSyncDefault` | boolean | `false` | Sync the calendars of a new account that does not set `calendarSync` itself |
| `contactSyncDefault` | boolean | `false` | Sync the contacts of a new account that does not set `contactSync` itself |
| `taskSyncDefault` | boolean | `false` | Sync the tasks of a new account that does not set `taskSync` itself |
| `calendarSyncInterval` | integer, 60 to 86400 (seconds) | `300` | Time between calendar sync rounds of an account whose calendars have no push notifications. `EENGINE_CALENDAR_SYNC_INTERVAL` overrides it |
| `contactSyncInterval` | integer, 60 to 86400 (seconds) | `900` | Time between contacts sync rounds. Google and CardDAV contacts have no push notifications. `EENGINE_CONTACT_SYNC_INTERVAL` overrides it |
| `pimIndexLimit` | integer, 100 to 10000000 | `50000` | The most events, or contacts, the sync index of one account may hold. Past it, that feature stops syncing for the account |

### Built-in SMTP Server and IMAP Proxy

Seeded from the matching `EENGINE_SMTP_*` and `EENGINE_IMAP_PROXY_*` variables at first start; afterwards the settings are what count.

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `smtpServerEnabled` | boolean | `false` | Run the SMTP submission server |
| `smtpServerPort` | integer | `2525` | Listening port |
| `smtpServerHost` | string | `127.0.0.1` | Bind address; empty means all interfaces |
| `smtpServerProxy` | boolean | `false` | Accept the HAProxy PROXY protocol |
| `smtpServerAuthEnabled` | boolean | `true` | Require SMTP authentication |
| `smtpServerPassword` | string | `null` | Shared password; `null` accepts access tokens with the `smtp` scope instead |
| `smtpServerTLSEnabled` | boolean | off | Serve implicit TLS. `STARTTLS` is disabled in both modes |
| `imapProxyServerEnabled` | boolean | `false` | Run the IMAP proxy |
| `imapProxyServerPort` | integer | `2993` | Listening port |
| `imapProxyServerHost` | string | `127.0.0.1` | Bind address |
| `imapProxyServerProxy` | boolean | `false` | Accept the HAProxy PROXY protocol |
| `imapProxyServerPassword` | string | `null` | Shared password; `null` accepts access tokens with the `imap-proxy` scope |
| `imapProxyServerTLSEnabled` | boolean | off | Serve implicit TLS rather than plaintext |

The maximum message size the SMTP server accepts is a startup variable rather than a setting, `EENGINE_MAX_SMTP_MESSAGE_SIZE`, 25 MB by default. The two settings above only decide whether each listener speaks TLS; which certificate it presents is decided by the settings in the next section. See [SMTP Interface](/docs/sending/smtp-interface) and [Proxying Connections](/docs/receiving/imap-proxy-server).

### TLS Certificates

Certificates for the listeners EmailEngine runs itself: the SMTP server, the IMAP proxy, and the API when `EENGINE_API_TLS` is on.

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `tlsProvisioning` | string | `acme` | Which certificate sources are served. `acme` orders from Let's Encrypt and also serves an uploaded certificate, `manual` serves only an uploaded one, `self-signed` serves neither |
| `tlsHostnames` | array of strings | `[]` | Names to hold certificates for beyond the Service URL hostname. Each gets its own certificate, served by SNI |
| `apiTLSCertificate` | string | `auto` | The certificate the API listener presents by default: to a client that names no host, and for every name it covers. `auto`, `manual`, `self-signed`, `acme:<hostname>`, or `env:api` / `env:smtp` / `env:imapProxy` |
| `smtpServerTLSCertificate` | string | `auto` | The same for the SMTP server |
| `imapProxyServerTLSCertificate` | string | `auto` | The same for the IMAP proxy |

An uploaded certificate is installed through the admin interface rather than a setting. `auto` presents the listener's own `EENGINE_*_TLS_` material when it is set and otherwise the certificate for the Service URL hostname. See [TLS Certificates](/docs/deployment/tls-certificates#default-certificate-per-listener).

### Exports

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `exportMaxConcurrent` | integer | `2` | Concurrent exports per account |
| `exportMaxGlobalConcurrent` | integer | `8` | Concurrent exports across the instance |
| `gmailExportBatchSize` | integer | `10` (max 50) | Parallel message fetches per Gmail export |
| `outlookExportBatchSize` | integer | `20` (max 20) | Messages per MS Graph batch request |
| `exportMaxMessages` | integer | `500000` | Messages per export |
| `exportMaxSize` | integer | `10737418240` | Export file size limit, in bytes |
| `exportMaxMessageSize` | integer | `52428800` | Largest message, and largest single attachment, an export with `includeAttachments` takes in, in bytes. A larger message is skipped and a larger attachment is left out with an error. Settable since v2.82.1 |
| `exportMaxAge` | integer | `86400000` | How long a finished export file is kept, in milliseconds, at least `60000`. Takes precedence over `EENGINE_EXPORT_MAX_AGE`. Settable since v2.82.1 |

Before v2.82.1, `exportMaxMessageSize` and `exportMaxAge` were read but not declared, so neither `POST /v1/settings` nor the admin interface could set them and the defaults always applied.

Where export files are written and how long a single job may run are startup variables: `EENGINE_EXPORT_PATH` and `EENGINE_EXPORT_TIMEOUT`. `EENGINE_EXPORT_MAX_AGE` sets the retention when the `exportMaxAge` setting is empty. See [Exporting Messages](/docs/receiving/exporting).

## Settings an Environment Variable Overrides

Some limits that were once environment-only are settings as well, so an operator without access to the process environment can change them. For these keys the environment variable wins over the stored setting, and the setting wins over the default:

| Setting | Environment variable | Default |
|---------|----------------------|---------|
| `disableThreadCollapse` | `EENGINE_DISABLE_THREAD_COLLAPSE` | `false` |
| `queueKeepFailed` | `EENGINE_QUEUE_KEEP_FAILED` | `500` |
| `queueKeepFailedAge` | `EENGINE_QUEUE_KEEP_FAILED_AGE` | `604800` |
| `queueKeepFailedContent` | `EENGINE_QUEUE_KEEP_FAILED_CONTENT` | `100` |
| `queueKeepFailedContentSize` | `EENGINE_QUEUE_KEEP_FAILED_CONTENT_SIZE` | `104857600` |
| `tokenLogEntries` | `EENGINE_TOKEN_LOG_ENTRIES` | `1000` |
| `tokenLogAge` | `EENGINE_TOKEN_LOG_AGE` | `604800` |
| `calendarSyncInterval` | `EENGINE_CALENDAR_SYNC_INTERVAL` | `300` |
| `contactSyncInterval` | `EENGINE_CONTACT_SYNC_INTERVAL` | `900` |

An environment value that does not parse is ignored, and the setting applies. The resolved values are read through a cache of about ten seconds per process, so a saved change takes effect within that window. The settings pages mark a field whose variable is set and do not save a value for it, so the pinned environment value is never copied into a setting that would outlive the variable. For the first seven, sending `null` through `POST /v1/settings` clears a stored value. Those seven became settings in v2.86.0, the two sync intervals arrived with calendars and contacts in v2.93.0.

## OAuth2 Applications

OAuth2 applications for Gmail, Outlook and Mail.ru are runtime configuration, but they are their own API resource rather than settings keys. Register one with [`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2), or in the admin interface at **Integrations** > **OAuth2 Apps** > **Create OAuth2 app**.

**Providers:** `gmail` (three-legged OAuth2 with user consent), `gmailService` (Gmail service account, two-legged), `outlook` (Microsoft 365 delegated access), `outlookService` (Microsoft 365 client credentials, application access), and `mailRu`.

```bash
curl -X POST https://emailengine.example.com/v1/oauth2 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail",
    "provider": "gmail",
    "clientId": "123456789.apps.googleusercontent.com",
    "clientSecret": "GOCSPX-xxxxxxxxxxxxx",
    "baseScopes": "imap",
    "enabled": true
  }'
```

```bash
curl -X POST https://emailengine.example.com/v1/oauth2 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Outlook",
    "provider": "outlook",
    "clientId": "12345678-1234-1234-1234-123456789012",
    "clientSecret": "your-azure-secret",
    "authority": "common",
    "enabled": true
  }'
```

```bash
curl -X POST https://emailengine.example.com/v1/oauth2 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail Service Account",
    "provider": "gmailService",
    "serviceClient": "123456789012345678901",
    "serviceClientEmail": "myapp@project-123.iam.gserviceaccount.com",
    "serviceKey": "-----BEGIN PRIVATE KEY-----\nMIIEv...\n-----END PRIVATE KEY-----",
    "enabled": true
  }'
```

**Key fields:**

- `name` - Display name for the application
- `provider` - One of `gmail`, `gmailService`, `outlook`, `outlookService`, `mailRu`
- `clientId` and `clientSecret` - OAuth2 credentials for three-legged applications
- `serviceClient`, `serviceClientEmail` and `serviceKey` - Service account credentials for `gmailService`
- `authority` - Microsoft tenant: `common`, `organizations`, `consumers`, or a tenant ID
- `baseScopes` - Connection type: `imap`, `api`, or `pubsub`
- `enabled` - Whether the application is active

The rest of the resource is in the generated reference: [list](/docs/api/get-v-1-oauth-2), [register](/docs/api/post-v-1-oauth-2), [get](/docs/api/get-v-1-oauth-2-app), [update](/docs/api/put-v-1-oauth-2-app) and [delete](/docs/api/delete-v-1-oauth-2-app). For the provider-side setup, see [Gmail OAuth2 Setup](/docs/accounts/gmail/gmail-imap) and [Outlook OAuth2 Setup](/docs/accounts/microsoft-365/outlook-365).

## Configuration Files and Precedence

Startup configuration can also come from a TOML file given with `--config` or `NODE_CONFIG_PATH`; the file format and every key it accepts are on the [CLI reference](/docs/configuration/cli#configuration-files). When the same startup key is set in more than one place, [Configuration Precedence](/docs/configuration#configuration-precedence) says which one wins.

Runtime settings are not part of that order. They are stored in Redis and read from there, so a variable that seeds one (such as `EENGINE_SMTP_ENABLED`) has an effect only on the first start, before a stored value exists. Two exceptions: `EENGINE_SETTINGS` writes its keys on every start, and the [overridable settings](#settings-an-environment-variable-overrides) are resolved with the environment variable first on every read.

## See Also

- [Environment Variables](/docs/configuration/environment-variables) - Every startup variable, with its CLI argument and configuration-file key
- [Settings API](/docs/api/post-v-1-settings) - The generated reference for the settings request and response shapes
- [Prepared Settings](/docs/configuration/prepared-settings) - Provisioning these settings at first start with `EENGINE_SETTINGS`
- [Security Best Practices](/docs/deployment/security) - Secrets, proxies and access control
- [Monitoring](/docs/advanced/monitoring) - The health, stats and Prometheus endpoints, which are not configurable
