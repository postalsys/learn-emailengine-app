---
title: Account Management
sidebar_position: 1
description: Choose how EmailEngine connects to a mailbox, and find the page for each account task
---

# Account Management

EmailEngine connects to a mailbox over IMAP and SMTP, or through the provider's own API (Gmail API, Microsoft Graph). This page helps you choose the connection for an account and says where each account topic is documented.

## Choosing a Connection

```mermaid
graph LR
    Start{Which provider?}
    Start -->|Gmail or Google Workspace| G1{Whose mailboxes?}
    Start -->|Microsoft 365 or Outlook| M1{Interactive login<br/>possible?}
    Start -->|Mail.ru| MR{Own mailbox,<br/>or your users'?}
    Start -->|Anything else| OtherIMAP[IMAP and SMTP<br/>with the password<br/>the provider asks for]

    MR -->|Own mailbox| OtherIMAP
    MR -->|Users' mailboxes| MailRuOAuth2[Mail.ru OAuth2 over IMAP]

    G1 -->|Own mailbox| GmailIMAPApp[IMAP with an app password]
    G1 -->|Every mailbox of a<br/>Workspace domain| GService[Google service account]
    G1 -->|Users' mailboxes| G2{Can Google verify<br/>your OAuth app for<br/>the full mail scope?}
    G2 -->|Yes| GmailOAuth2[Gmail OAuth2 over IMAP]
    G2 -->|No, only narrow scopes| GmailAPI[Gmail API]

    M1 -->|No, unattended service| AppAccess[Application access<br/>client credentials]
    M1 -->|Yes| M2{Shared mailboxes or<br/>Microsoft-only features?}
    M2 -->|Yes| GraphAPI[Microsoft Graph API]
    M2 -->|No| OutlookOAuth2[Outlook OAuth2 over IMAP]
```

| Connection | Accounts | Who grants access | Setup guide |
|------------|----------|-------------------|-------------|
| IMAP and SMTP with a password | Any IMAP server, except Microsoft-hosted mailboxes. Many large providers require an app password | The mailbox owner, by giving the password | [IMAP/SMTP accounts](/docs/accounts/imap-smtp) |
| OAuth2 over IMAP and SMTP | Gmail and Google Workspace, Outlook.com and Microsoft 365, Mail.ru | Each user, on the provider's consent screen | [Gmail](/docs/accounts/gmail/gmail-imap), [Microsoft](/docs/accounts/microsoft-365/outlook-365), [Mail.ru](/docs/accounts/mail-ru) |
| Gmail API | Gmail and Google Workspace | Each user, on Google's consent screen | [Gmail API](/docs/accounts/gmail/gmail-api) |
| Microsoft Graph API | Outlook.com and Microsoft 365 | Each user, on Microsoft's consent screen | [Delegated access](/docs/accounts/microsoft-365/outlook-365#choosing-imapsmtp-vs-ms-graph-api) |
| Google service account, over IMAP and SMTP or the Gmail API | Every mailbox of a Google Workspace domain | A Workspace administrator, through domain-wide delegation | [Google Service Accounts](/docs/accounts/gmail/google-service-accounts) |
| Microsoft application access, over Microsoft Graph | Every mailbox of a Microsoft 365 organization | A Microsoft Entra administrator, through admin consent | [Outlook Application Access](/docs/accounts/microsoft-365/outlook-client-credentials) |

### What the Choice Changes

**IMAP and SMTP with a password** needs no application registered at the provider, so an account can be added at once. EmailEngine has to store the password, or ask an [authentication server](/docs/accounts/authentication-server) for it. Microsoft no longer accepts a password over IMAP for the mailboxes it hosts, and Google accepts only an app password.

**OAuth2** stores tokens instead of a password, and works for accounts with two-step verification. You register an OAuth2 application with the provider first, and Google requires a verification of the application before it can be offered to the public. See [OAuth2 Setup](/docs/accounts/oauth2-setup).

**The provider APIs** hold no IMAP connection open, so the connection limits of IMAP do not apply:

- **Gmail API** can run on narrow scopes such as `gmail.readonly` or `gmail.modify`, while IMAP and SMTP always need the full `https://mail.google.com/` scope. Google may allow only narrow scopes when it verifies an application, and then the Gmail API is the only choice. Real-time change notifications need a [Cloud Pub/Sub app](/docs/accounts/gmail/gmail-pubsub) in the same Google Cloud project; without one, changes are checked about every 10 minutes. Listing messages is slower than over IMAP, because the details of each message are requested separately
- **Microsoft Graph** needs two endpoints of the EmailEngine instance to be reachable over public HTTPS for its change notifications, and its [search](/docs/receiving/searching) supports fewer criteria than IMAP. Mail access can be narrowed to read-only or send-only

**Service accounts and application access** need no sign-in by the mailbox owner, which suits helpdesk, compliance and other unattended services. Neither works for personal Gmail or Outlook.com accounts.

## How Credentials Are Stored

EmailEngine stores account credentials in Redis: IMAP and SMTP passwords, OAuth2 access and refresh tokens, and the client secrets and service account keys of OAuth2 applications. The content of synced messages is not stored there. EmailEngine fetches messages from the mail server on demand and keeps only the metadata it needs for syncing.

Without `EENGINE_SECRET` these credentials are stored in cleartext. With it, EmailEngine encrypts them with AES-256-GCM before writing them to Redis. Set it before adding accounts to a production instance. Generate the value once and keep it, for example in an `.env` file or a secrets manager, because every start needs the same one:

```bash
echo "EENGINE_SECRET=$(openssl rand -hex 32)" >> .env
```

:::danger[Keep a copy of the secret]
Credentials encrypted with a lost `EENGINE_SECRET` cannot be recovered, and every account has to be authenticated again. Include the secret in your backups.
:::

See [Encryption](/docs/deployment/encryption) for enabling it on an instance that already has accounts, and the [Security FAQ](/docs/support/security-faq) for what else is stored.

## Account Management Tasks

The lifecycle of a registered account, from registration to deletion, is on [Managing Accounts](/docs/accounts/managing-accounts). In short:

- **Adding accounts** - register through [`POST /v1/account`](/docs/api/post-v-1-account) with the credentials in the body, through a [hosted authentication form](/docs/accounts/hosted-authentication) that collects them from the user, or in the admin interface under **Accounts** > **Add account**, which opens the same hosted form. A [limited license](/docs/licensing#limited-licenses-developer-plan-and-starter) (Developer plan or Starter) caps the number of accounts. See [Adding accounts](/docs/accounts/managing-accounts#adding-accounts).
- **Updating accounts** - [`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account) changes the stored settings. The `imap`, `smtp` and `oauth2` objects are replaced whole unless they carry `"partial": true`. See [Updating accounts](/docs/accounts/managing-accounts#updating-accounts).
- **Account states** - what `init`, `connecting`, `syncing`, `connected`, `disconnected`, `authenticationError`, `connectError`, `paused` and `unset` mean, and what to do about each, is in [Account states](/docs/accounts/managing-accounts#account-states).
- **Reconnecting** - [`PUT /v1/account/{account}/reconnect`](/docs/api/put-v-1-account-account-reconnect) with `{"reconnect": true}`. See [Reconnecting accounts](/docs/accounts/managing-accounts#reconnecting-accounts).
- **Flushing** - [`PUT /v1/account/{account}/flush`](/docs/api/put-v-1-account-account-flush) rebuilds the index, optionally with a `notifyFrom` cutoff for webhooks and a different `imapIndexer`. See [Flushing accounts](/docs/accounts/managing-accounts#flushing-accounts).
- **Deleting** - [`DELETE /v1/account/{account}`](/docs/api/delete-v-1-account-account) removes the account and closes its connections; the mailbox itself is untouched. See [Deleting accounts](/docs/accounts/managing-accounts#deleting-accounts).

## More Account Topics

| Topic | What it covers |
|-------|----------------|
| [Sub-connections](/docs/accounts/managing-accounts#enable-sub-connections) | Watching more folders than the INBOX of an IMAP account in real time |
| [Path filtering](/docs/accounts/managing-accounts#configure-path-filtering) | Syncing only some of the folders |
| [Special folder paths](/docs/accounts/imap-smtp#custom-special-folder-paths) | Overriding the folder EmailEngine uses as Sent, Drafts, Junk, Trash or Archive |
| [IMAP indexers](/docs/accounts/imap-indexers) | Trading change detection for less Redis memory |
| [Send-only accounts](/docs/accounts/imap-smtp#send-only-accounts) | Accounts that send through SMTP or a provider API and sync nothing |
| [Shared mailboxes](/docs/accounts/microsoft-365/shared-mailboxes) | Microsoft 365 mailboxes that a user reaches with their own sign-in |
| [Authentication server](/docs/accounts/authentication-server) | Keeping the credentials in your own application, and handing them to EmailEngine on demand |
| [OAuth2 tokens](/docs/accounts/oauth2-token-management) | How tokens are renewed, and using them with other Google and Microsoft APIs |
| [Calendars, contacts and tasks](/docs/calendars-contacts) | Reading and writing them for Google, Microsoft and CalDAV/CardDAV accounts |

## See Also

- [Managing accounts](/docs/accounts/managing-accounts) - The lifecycle: update, pause, reconnect, delete
- [Hosted authentication](/docs/accounts/hosted-authentication) - Letting EmailEngine collect the credentials
- [OAuth2 setup](/docs/accounts/oauth2-setup) - Registering the provider application for OAuth2 accounts
- [Troubleshooting accounts](/docs/accounts/troubleshooting) - Connection and authentication failures
- [Webhooks overview](/docs/webhooks/overview) - The events an account emits once it is connected
