---
title: Compliance and Data Handling
sidebar_position: 10
description: Data storage practices, GDPR compliance, and Google OAuth verification guidance
---

# Compliance and Data Handling

This page documents what data EmailEngine stores, how it handles sensitive information, and guidance for compliance requirements including GDPR and Google OAuth verification.

## Data Storage Overview

### What EmailEngine Stores

EmailEngine stores the following data in [Redis](/docs/configuration/redis):

| Data Category | Examples | Encrypted* | Retention |
|--------------|----------|-----------|-----------|
| **Account credentials** | IMAP/SMTP passwords, OAuth tokens | Yes | Until account deleted |
| **Account metadata** | Email address, account ID, connection state | No | Until account deleted |
| **Message index** | Message UIDs, flags, email IDs, labels, folder structure | No | Until account deleted or [flushed](/docs/api/put-v-1-account-account-flush) |
| **OAuth2 applications** | Client IDs, client secrets, service account keys | Secrets and keys yes, client IDs no | Until removed |
| **Application settings** | Webhook URLs, [API tokens](/docs/api-reference/access-tokens) | No | Persistent |
| **Queue jobs** | Pending emails, webhook deliveries | No | Until delivered; jobs that failed every attempt are kept for 7 days, at least the newest 500 per queue, and the raw content of the newest 100 failed messages (up to 100MB in total) is kept so they can be retried |
| **Calendar, contact and task index** | Item IDs and versions, used to detect changes | No | Until account deleted. Item content is read from the provider and not stored; see [Calendars, contacts and tasks](/docs/calendars-contacts) |
| **Logs** | Connection events, errors | No | [Configurable](/docs/advanced/logging) (off by default; 10,000 entries per account when enabled) |

\* Encryption requires [`EENGINE_SECRET`](/docs/deployment/encryption) to be configured. Without it, all data is stored in cleartext.

Queue job entries are the one place message-derived data can linger. A completed job is removed as soon as it finishes unless the **Completed job history limit** setting (**Configuration** > **General**) keeps a bounded number for debugging. Failed jobs are kept by default, at least the newest 500 per queue for 7 days, and a failed webhook entry carries the payload it tried to deliver. A failed outgoing message also keeps its raw content, for the newest 100 failed messages and up to 100MB in total, so it can be retried from the queue browser. On a deployment with strict retention rules, lower these on **Configuration** > **General** (**Failed job limit**, **Failed job retention (days)**, **Retryable failed messages**, **Retryable message content (MB)**; the `queueKeepFailed`, `queueKeepFailedAge`, `queueKeepFailedContent` and `queueKeepFailedContentSize` settings) or pin them with `EENGINE_QUEUE_KEEP_FAILED`, `EENGINE_QUEUE_KEEP_FAILED_AGE`, `EENGINE_QUEUE_KEEP_FAILED_CONTENT` and `EENGINE_QUEUE_KEEP_FAILED_CONTENT_SIZE`, which take precedence over the settings. `0` retryable messages keeps no content. See [Queue Management](/docs/advanced/queue-management).

API access tokens are a special case: they are never stored in recoverable form. Only a SHA-256 hash of each token is kept, so a token cannot be read back after it is created (whether or not `EENGINE_SECRET` is set).

### What EmailEngine Does NOT Store

- **Email content** - Message bodies are fetched on-demand from the mail server and not cached
- **Attachments** - Retrieved directly from mail server when requested
- **Email headers** - Only specific headers included in webhooks (configurable)
- **Historical message content** - No email archive or backup functionality
- **User browsing data** - No cookies or tracking outside admin interface session

:::note[AI processing]
The list above reflects EmailEngine's default behavior. One optional feature changes what leaves the instance, and it is not enabled unless you configure it:

- **AI processing** (disabled by default) sends message content - subject and body - to your configured LLM provider (OpenAI by default) to generate summaries.

Releases before v2.82.0 also offered the Document Store, an Elasticsearch-backed index that persisted full message bodies, all headers, attachment content, text previews and AI output. It was removed in EmailEngine v2.82.0.
:::

### No Developer Access

EmailEngine is fully self-hosted. EmailEngine developers have no access to your instance, data, or credentials. There is no remote management or backdoor access.

**Outbound connections:** EmailEngine makes limited outbound requests for operational purposes:

- `postalsys.com` - License validation for subscription licenses, including the Developer plan and Starter keys. The validation request, at most daily, sends your license key, a stable instance ID, and an anonymized feature beacon (described below). An active trial checks in once a day with the beacon only (since v2.94.0). In v2.94.0 and v2.95.x an instance with no license or a trial also asked which plans it was offered when an admin opened the License page, at most once a day; since v2.96.0 it makes no such request. Perpetual licenses are verified offline and never make a request. See [What a Licensed Instance Sends Home](/docs/licensing#what-a-licensed-instance-sends-home).
- `api.github.com` - Version update checks (optional, for admin dashboard notifications). Nothing is sent beyond a standard User-Agent header. Disable with `EENGINE_UPDATE_CHECK_DISABLED=true` (since EmailEngine v2.76.0).
- `sentry.emailengine.dev` - Error reports, only while the `sentryEnabled` setting is on (described below). Reports go to this instance, run by the EmailEngine developers, unless `sentryDsn` or the `SENTRY_DSN` environment variable names your own Sentry server.

None of these requests includes email content, message headers, or credentials. See [Outbound Connection Whitelist](/docs/deployment/security#outbound-connection-whitelist) for the complete list of external domains, including those used by optional features such as OAuth2 providers, AI processing, and account autodiscovery.

**Error reporting (Sentry):** Off by default, with one exception: activating a trial license switches `sentryEnabled` on (since EmailEngine v2.79.0), so that failures on evaluation instances reach the developers. The trial default lasts only while you have never set `sentryEnabled` yourself; activating a full license or removing the license switches it back off, and any explicit write to the setting (the **Configuration** > **Logging** page, `POST /v1/settings`, or `EENGINE_SETTINGS`) makes your choice permanent. A report carries the exception message and stack trace, the EmailEngine version and worker name, the instance ID and license key, the ID of the account the error concerned when there is one, and a few fields of context such as the log message and the mailbox path involved. It does not carry message content or credentials. To keep reports in-house, set `sentryDsn` to your own server; setting the `SENTRY_DSN` environment variable pins that choice and makes the runtime settings irrelevant. A [Developer plan](/docs/licensing#limited-licenses-developer-plan-and-starter) key requires error reports and overrides all of this: reports go to the developers' Sentry, with email addresses and message content removed, whatever the settings and `SENTRY_DSN` say.

**Anonymized feature beacon:** The license validation request includes a compact, anonymized snapshot of how the instance is configured - which features are enabled (for example webhooks, OAuth2 providers, or AI processing), coarse magnitude tiers (buckets, not exact counts) for accounts and other entities, the list of mail providers in use, and runtime context such as the Node.js version and CPU architecture. It never includes email content, email addresses, URLs, credentials, or other personal data. Set `EENGINE_BEACON_DISABLED=true` to disable it, which also stops a trial's daily check-in (and, in v2.94.0 and v2.95.x, the plan offers request). Developer plan and Starter keys require the beacon and ignore the variable.

### Data Flow

```mermaid
flowchart LR
    subgraph Your Infrastructure
        EE[EmailEngine]
        Redis[(Redis)]
    end

    subgraph External
        IMAP[Mail Server<br/>IMAP/SMTP]
        Webhook[Your Webhook<br/>Endpoint]
    end

    IMAP <-->|Credentials stored| EE
    EE <-->|All data| Redis
    EE -->|Event notifications| Webhook
```

1. **Credentials** flow from user to EmailEngine to Redis (encrypted)
2. **Email content** flows from mail server through EmailEngine to your application (not stored)
3. **[Webhook](/docs/webhooks/overview) payloads** contain metadata and optionally message content (sent to your endpoint)

## Encryption

EmailEngine supports **AES-256-GCM** field-level encryption for all sensitive data.

**Encrypted when [`EENGINE_SECRET`](/docs/deployment/encryption) is set:**
- IMAP/SMTP passwords, and the CalDAV/CardDAV password of an account
- OAuth access and refresh tokens
- OAuth2 application client secrets and service account keys
- Secrets held in settings, such as the SMTP server password and the OpenAI API key

**Not encrypted:**
- Account IDs and email addresses
- Message UIDs and folder names
- Application settings (URLs, toggles, webhook routing rules)

See [Secret Encryption](/docs/deployment/encryption) for setup instructions.

## GDPR Compliance

EmailEngine provides API endpoints to support GDPR data subject rights:

### Right to Access (Data Export)

Retrieve all stored data for an account:

```bash
# Get account information
curl -X GET "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

See [Get Account](/docs/api/get-v-1-account-account) API reference. The response includes all stored account data, connection state, and settings.

### Right to Erasure (Deletion)

Delete an account and all associated data:

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

See [Delete Account](/docs/api/delete-v-1-account-account) API reference. This removes:
- Account credentials
- OAuth tokens
- Message index
- Connection state
- Queue jobs for this account

:::note
Deletion removes data from EmailEngine only. Emails remain on the mail server.
:::

### Right to Rectification

Update account information:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Name",
    "email": "new-email@example.com"
  }'
```

See [Update Account](/docs/api/put-v-1-account-account) API reference.

### Data Portability

Account data can be exported via the API and imported to another EmailEngine instance using the same account creation endpoints.

## Google OAuth Verification

If your application uses Gmail OAuth and will be used by external users (not just within your Google Workspace organization), you need Google verification.

### When Verification is Required

| Scenario | Verification Required |
|----------|----------------------|
| Internal app (same Google Workspace domain) | No |
| External app, under 100 users | Limited (unverified warning shown) |
| External app, over 100 users | Yes |
| Using restricted scopes (gmail.modify, mail.google.com) | Yes, with security assessment |

### Data Handling Documentation

Google requires documentation of your data handling practices. Key points for EmailEngine deployments:

**What data is accessed:**
- Email metadata (subject, sender, recipients, dates)
- Email content (when fetched via API or webhooks)
- Folder/label structure

**How data is used:**
- Document your specific use case (CRM sync, support tickets, automation, etc.)

**Where data is stored:**
- Self-hosted Redis instance (specify your hosting location)
- Credentials encrypted with AES-256-GCM

**Data retention:**
- Credentials: Until account deleted
- Email content: Not stored (fetched on demand)
- Logs: Configurable retention

**Who has access:**
- Only your application via API tokens
- No third-party access
- No EmailEngine developer access (self-hosted)

### Security Assessment

For restricted scopes, Google requires an independent third-party security assessment. Prepare by:

1. **Enable encryption** - Set [`EENGINE_SECRET`](/docs/deployment/encryption) for all credential encryption
2. **Secure Redis** - [Authentication, network isolation](/docs/configuration/redis), TLS if remote
3. **Use HTTPS** - TLS for all API and webhook traffic
4. **Implement access controls** - [API tokens](/docs/api-reference/access-tokens), an [admin password with a second factor](/docs/deployment/admin-authentication), [IP restrictions](/docs/deployment/security#admin-interface-access-control)
5. **Enable logging** - For audit trail

See [Security Best Practices](/docs/deployment/security) for detailed configuration.

### Scope Justification

Document why your application needs each OAuth scope:

| Scope | Use Case Example |
|-------|-----------------|
| `gmail.readonly` | Read emails for CRM integration, support ticket creation |
| `gmail.modify` | Mark emails as read, apply labels, move messages |
| `gmail.send` | Send emails on behalf of user |
| `mail.google.com` | Full mailbox access; this is the scope IMAP and SMTP with OAuth2 require |

:::tip[Minimize Scopes]
Request only the scopes your application needs. Broader scopes require more justification and stricter security review.
:::

## Compliance Certifications

Since EmailEngine is self-hosted software, compliance certifications (SOC 2, ISO 27001, HIPAA) apply to **your deployment**, not to EmailEngine itself.

### Your Responsibilities

| Requirement | How EmailEngine Helps |
|-------------|----------------------|
| Encryption at rest | AES-256-GCM field encryption |
| Encryption in transit | TLS support for all connections |
| FIPS 140 | Only FIPS-approved algorithms, through the host's validated OpenSSL module on npm and source installations; see [FIPS Mode](/docs/deployment/fips-mode) |
| Access control | API tokens, admin authentication, IP restrictions |
| Audit logging | Structured JSON logs, configurable retention |
| Data deletion | API endpoints for complete account removal |
| Data residency | Self-hosted in your chosen location |

### Audit Support

For compliance audits, EmailEngine provides:

- **Structured logs** - JSON format on stdout, compatible with SIEM systems
- **Token usage records** - Each access token records when it was last used and from where, visible under **Integrations** > **Access Tokens** in the admin interface. With the **Access token audit log** setting (`tokenAuditLog`, **Configuration** > **Security**, off by default) each token also keeps a log of its requests; see [Audit Log](/docs/api-reference/access-tokens#audit-log)
- **Per-account connection logs** - IMAP session logs, when enabled for an account
- **Account activity** - Connection states and sync state, via the API and the admin interface
- **Dependency inventory** - An SPDX software bill of materials for the running build

Configure log retention and forwarding in [Logging](/docs/advanced/logging).

The bill of materials names every package the instance runs and the version of each, which is what a vulnerability review asks for. It is generated at build time, so it describes the release, not a live scan. Two routes serve the same file:

- **From the admin interface:** open the **Legal Information** page (linked from the footer of every admin page as "License and terms") and click **Software Bill of Materials (SBOM)**. This downloads `/admin/legal/sbom.json` with the admin session and honors the [`EENGINE_ADMIN_ACCESS_ADDRESSES`](/docs/deployment/security#admin-interface-access-control) allowlist like the rest of `/admin`. Added in EmailEngine v2.79.4.
- **With an access token:** `GET /sbom.json`, outside the versioned API and outside the OpenAPI spec:

```bash
curl "https://emailengine.example.com/sbom.json" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -o sbom.json
```

The inventory is instance-wide rather than tied to an account, so this request needs an [access token](/docs/api-reference/access-tokens) with the full `api` scope. Account-bound and permission-restricted tokens are refused. The route has required a token since v2.79.2; earlier releases served it without authentication.

## See Also

- [Security Best Practices](/docs/deployment/security) - Production security configuration
- [Admin Authentication](/docs/deployment/admin-authentication) - Password, second factor, passkeys and SSO for the admin interface
- [Secret Encryption](/docs/deployment/encryption) - Enable field-level encryption
- [FIPS Mode](/docs/deployment/fips-mode) - Running on a host whose OpenSSL only allows FIPS-approved algorithms
- [Gmail OAuth2 Setup](/docs/accounts/gmail/gmail-imap) - Configure Gmail access
- [Managing Accounts](/docs/accounts/managing-accounts) - Account lifecycle management
