---
title: Compliance and Data Handling
sidebar_position: 10
description: What EmailEngine stores and for how long, what it sends out, how to answer GDPR requests, and what to say in Google OAuth verification and vendor reviews
---

# Compliance and Data Handling

EmailEngine is self-hosted. It stores its data in your Redis database, and its developers have no access to your instance. This page lists what is stored, what leaves the instance, and how to answer the questions that privacy laws, Google's OAuth verification, and vendor reviews ask.

## Data Storage Overview

### What EmailEngine Stores

Everything is in [Redis](/docs/configuration/redis), except for export files:

| Data | Examples | Encrypted* | Kept |
|------|----------|------------|------|
| Account credentials | IMAP, SMTP, CalDAV and CardDAV passwords, OAuth2 tokens | Yes | Until the account is deleted |
| Account details | Account ID, name, email address, server settings, connection state | No | Until the account is deleted |
| Message index | UIDs, flags, labels, and IDs of messages, folder names | No | Until the account is deleted or [flushed](/docs/api/put-v-1-account-account-flush) |
| Calendar, contact and task index | IDs and versions of items, to detect changes | No | Until the account is deleted |
| Messages being sent | The complete message | No | Until it is sent. See [Queues](#queues) for failed ones |
| Webhooks being delivered | The payload, with message text if you turned that on | No | Until it is delivered. See [Queues](#queues) for failed ones |
| Exports | Complete messages, in a file on disk | Yes | 24 hours by default, see [Exporting](/docs/receiving/exporting) |
| Suppression lists | Addresses that unsubscribed or that you added | No | Until removed |
| Templates | Subject and content | No | Until deleted |
| OAuth2 applications, gateways, webhook routes | Client secrets, passwords, target URLs | Secrets, passwords and URLs yes, names and client IDs no | Until deleted |
| Settings | Options and credentials of the instance | Credentials yes, the rest no | Permanently |
| Access tokens | SHA-256 hash of the token, description, last use | Hashed | Until deleted or expired |
| Account logs | Protocol log with folder names and message subjects. [Off by default](/docs/advanced/logging#per-account-logs) | No | The newest 10,000 entries per account by default |

\* With [`EENGINE_SECRET`](/docs/deployment/encryption) set. Without it, everything except access tokens is stored in cleartext.

### What EmailEngine Does Not Store

Message bodies, attachments, and the content of calendars and contacts are not stored. EmailEngine reads them from the mail server or the provider when you request them, or when it builds a webhook, and passes them on. The exceptions are the queues and exports in the table above. There is no archive of processed messages.

Up to v2.81, the optional Document Store kept a copy of all messages in Elasticsearch. It was removed in v2.82.0.

### Queues

A job that succeeded is deleted at once. A job that failed every attempt is kept, so that you can look into it and retry it:

- Failed webhooks, with the payload, for 7 days, and at least the newest 500
- Failed outgoing messages, in the same way. The newest 100 keep the complete message, up to 100 MB in total

To keep less, change these fields under **Configuration** > **General**, or set the environment variable, which takes precedence:

| Field | Environment variable |
|-------|----------------------|
| **Completed job history limit** | - |
| **Failed job limit** | `EENGINE_QUEUE_KEEP_FAILED` |
| **Failed job retention (days)** | `EENGINE_QUEUE_KEEP_FAILED_AGE` |
| **Retryable failed messages** | `EENGINE_QUEUE_KEEP_FAILED_CONTENT` |
| **Retryable message content (MB)** | `EENGINE_QUEUE_KEEP_FAILED_CONTENT_SIZE` |

`0` retryable messages keeps no message content. See [Queue Management](/docs/advanced/queue-management).

## What Leaves the Instance

### No Developer Access

The EmailEngine developers cannot reach your instance, your data, or your credentials. There is no remote management. EmailEngine makes these requests to services of the developers and to GitHub:

| Destination | Content | How to turn it off |
|-------------|---------|--------------------|
| `postalsys.com` | License check: license key, version, server ID, and an anonymized usage report | `EENGINE_BEACON_DISABLED=true` removes the usage report, except with a Developer plan or Starter key |
| `sentry.emailengine.dev` | Error reports, see below | Turn off error reporting, or send the reports to your own server |
| `api.github.com` | A request for the latest version. No data about the instance | `EENGINE_UPDATE_CHECK_DISABLED=true` (since v2.76.0) |

None of them contains email content or credentials.

**The usage report** says which features are switched on, which mail providers are in use, rough size ranges instead of counts, and facts such as the Node.js version. How often it is sent, and with which license, is under [What a Licensed Instance Sends Home](/docs/licensing#what-a-licensed-instance-sends-home).

**Error reports** are off by default, except on a trial license, which turns them on (since v2.79.0). A report contains the error message and stack trace, the version, the instance ID and license key, and, if known, the account ID and folder the error concerned. Any choice you make under **Configuration** > **Logging** overrides the trial default, and `SENTRY_DSN` sends the reports to a server of your own. Only a [Developer plan](/docs/licensing#developer-plan) key always reports to the developers, with email addresses and message content removed. See [Error Reporting](/docs/advanced/logging#error-reporting-sentry).

### Services You Connect

```mermaid
flowchart LR
    subgraph Your infrastructure
        App[Your application]
        EE[EmailEngine]
        Redis[(Redis)]
    end
    Mail[Mail servers and<br/>provider APIs]
    AI[AI provider<br/>only if turned on]

    Mail <-->|Messages, on request| EE
    EE <-->|Index, credentials, queues| Redis
    EE -->|Webhooks and<br/>API responses| App
    EE -.->|Message text| AI
```

- **Webhooks** go to the address you set. By default they carry details such as the sender, recipients, and subject of a message, but not its text; see [Webhooks](/docs/webhooks/overview)
- **[AI processing](/docs/receiving/ai-processing#privacy-and-compliance)**, off by default, sends the sender, subject, headers, and text of messages to the provider you configure, which is OpenAI unless you change it

[Outbound Connection Whitelist](/docs/deployment/security#outbound-connection-whitelist) lists every host EmailEngine connects to.

## GDPR Compliance

### Access and Portability

[Get account](/docs/api/get-v-1-account-account) returns the details and settings of an account:

```bash
curl "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Credentials are left out of the response. The messages themselves are in the mailbox of the person, not in EmailEngine; an [export](/docs/receiving/exporting) collects them in a file.

### Rectification

[Update account](/docs/api/put-v-1-account-account) changes the stored details:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Name",
    "email": "new-email@example.com"
  }'
```

### Erasure

[Delete account](/docs/api/delete-v-1-account-account) removes an account from EmailEngine. `revoke=required` also withdraws the OAuth2 grant at Google or Mail.ru first; see [Revoking the OAuth2 Grant](/docs/accounts/managing-accounts#revoking-the-oauth2-grant):

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/user123?revoke=required" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

This deletes the credentials, the account details, the message index, queued messages, account logs, templates, exports, and the access tokens of the account. Not deleted are:

- Webhook deliveries that already failed for good. They expire after 7 days by default; see [Queues](#queues)
- Addresses on [suppression lists](/docs/sending/deliverability/suppression-lists), which belong to the instance
- Backups of Redis, and copies of the application log
- The messages in the mailbox, which EmailEngine does not touch

## Google OAuth Verification

Google reviews applications that access Gmail before people outside your organization can use them without a warning. Which review applies depends on the application:

| Application | Verification |
|-------------|--------------|
| Internal, used only in your own Google Workspace | Not needed |
| External, in testing | Not needed, but limited to 100 test users, whose sign-in expires after 7 days |
| External, in production, with sensitive scopes such as `gmail.send` | Needed |
| External, in production, with restricted scopes such as `gmail.readonly`, `gmail.modify` or `https://mail.google.com/` | Needed, with a yearly security assessment by a third party |

[Gmail API Scopes](/docs/accounts/gmail/gmail-api-scopes) explains the scopes. Request only the ones you need, because broader ones are harder to justify. IMAP and SMTP access always needs the restricted `https://mail.google.com/`.

### Answers About Data Handling

For the questionnaire, these statements describe an EmailEngine deployment. Add your own purpose, hosting location, and any storage in your own application:

| Question | Answer |
|----------|--------|
| Which data is accessed? | Messages with headers and attachments, labels, and, if turned on, calendars and contacts |
| Where is it stored? | On your own infrastructure. EmailEngine keeps an index of message IDs and flags, not the messages |
| Is it encrypted? | Credentials with AES-256-GCM. Connections to Google use TLS |
| How long is it kept? | Credentials and index until the account is deleted. Message content only in the [queues and exports](#what-emailengine-stores) |
| Who has access? | Your application, with access tokens. EmailEngine's developers have none |
| Is it shared with third parties? | Not by EmailEngine, unless you turn on AI processing |

### Security Assessment

The assessment covers your whole application. For the EmailEngine part, follow the [security checklist](/docs/deployment/security#security-checklist). The points that assessors ask about most are encryption of credentials, authentication of the admin interface, network access to Redis, and audit logs.

## Certifications and Audits {#compliance-certifications}

Certifications such as SOC 2, ISO 27001 or HIPAA apply to **your deployment**, not to EmailEngine. This is what it contributes:

| Requirement | In EmailEngine |
|-------------|----------------|
| Encryption at rest | AES-256-GCM for [credentials](/docs/deployment/encryption). Encrypt the disk of the Redis server to cover the rest |
| Encryption in transit | TLS to mail servers, webhooks, and Redis, and [HTTPS](/docs/deployment/nginx-proxy) for the API |
| FIPS 140 | Approved algorithms through the OpenSSL of the host, on source and npm installations; see [FIPS Mode](/docs/deployment/fips-mode) |
| Access control | [Access tokens](/docs/api-reference/access-tokens) with permissions, [admin login](/docs/deployment/admin-authentication) with a second factor or SSO, address allowlists |
| Deletion | [Delete account](#erasure) |
| Data residency | Your own hosting |

### Audit Support

- **Logins to the admin interface** are in the application log; see [Audit Logging](/docs/deployment/admin-authentication#audit-logging)
- **API requests by access token** are recorded if you turn on **Access token audit log** under **Configuration** > **Security**; see [Audit Log](/docs/api-reference/access-tokens#audit-log). Without it, the **Access Tokens** page shows when and from where each token was last used
- **Everything else** is in the application log, one JSON object per line, which you can [forward](/docs/advanced/logging#log-aggregation) to a SIEM

### Software Bill of Materials

EmailEngine carries an SPDX bill of materials that names every package in the release and its version. Get it in one of these ways:

- **In the admin interface**, open **License and terms** in the footer and click **Software Bill of Materials (SBOM)** (since v2.79.4)
- **With an access token** that has the `api` scope and is neither bound to an account nor restricted:

  ```bash
  curl "https://emailengine.example.com/sbom.json" \
    -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
    -o sbom.json
  ```

## See Also

- [Security Best Practices](/docs/deployment/security) - Locking down a production instance
- [Secret Encryption](/docs/deployment/encryption) - Which values are encrypted, and how to turn it on
- [Admin Authentication](/docs/deployment/admin-authentication) - Second factor, passkeys, SSO, and the login audit log
- [Google Cloud Setup](/docs/accounts/gmail/google-cloud-setup) - The OAuth consent screen and publishing status
- [Security FAQ](/docs/support/security-faq) - Short answers for a vendor review
