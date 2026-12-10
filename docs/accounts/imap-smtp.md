---
title: Generic IMAP/SMTP Accounts
sidebar_position: 3
description: Setting up email accounts using standard IMAP and SMTP protocols
---

# Generic IMAP/SMTP Accounts

This guide covers setting up email accounts using standard IMAP and SMTP protocols. This method works with virtually any email provider that supports these protocols, including self-hosted mail servers, regional providers, and services not covered by specific OAuth2 integrations.

:::warning[Credential Storage]
When you add IMAP/SMTP accounts, EmailEngine stores the provided passwords in Redis. By default, these are stored in cleartext. For production deployments, configure `EENGINE_SECRET` to enable encryption **before** adding accounts. [Learn more](/docs/support/security-faq)
:::

## Overview

IMAP (Internet Message Access Protocol) and SMTP (Simple Mail Transfer Protocol) are the standard protocols for email:

- **IMAP**: Used for reading and managing emails
- **SMTP**: Used for sending emails

Unlike OAuth2-based setups, IMAP/SMTP accounts require direct credentials (username and password or app-specific passwords).

## When to Use IMAP/SMTP

**Best for:**

- Email providers without OAuth2 support
- Self-hosted mail servers
- Regional email providers
- Quick testing and development
- Legacy systems

**Advantages:**

- Universal compatibility
- Immediate setup (no OAuth2 app configuration)
- Works with virtually any provider
- Simple authentication

**Disadvantages:**

- Requires storing passwords
- May not work with accounts that have 2FA without app passwords
- Some providers (Gmail, Outlook) may block standard authentication

## Supported Providers

EmailEngine's IMAP/SMTP support works with hundreds of providers. Here are common examples:

### Major Providers with App Passwords

**Gmail:**

- Requires app-specific password if 2FA is enabled
- See [Gmail IMAP guide](./gmail/gmail-imap) for OAuth2 alternative

**Outlook.com / Hotmail.com / Live.com:**

- **OAuth2 required** - Microsoft has disabled regular password authentication
- Use [Outlook OAuth2 guide](./microsoft-365/outlook-365) to set up OAuth2 for IMAP/SMTP

**Yahoo Mail:**

- Requires app-specific password
- Generate at [Yahoo Account Security](https://login.yahoo.com/account/security)

**iCloud Mail:**

- Requires app-specific password
- Generate at [Apple ID Account](https://appleid.apple.com/)

### Self-Hosted Servers

IMAP/SMTP works with any standard-compliant mail server:

- **Postfix + Dovecot**
- **Microsoft Exchange**
- **Zimbra**
- **MDaemon**
- **MailEnable**
- **hMailServer**
- _etc._

## Server Settings Auto-Detection

EmailEngine can **automatically detect IMAP/SMTP server settings** for most email providers.

### Via Hosted Authentication Form

When users add accounts through the [hosted authentication form](/docs/accounts/hosted-authentication), EmailEngine attempts to automatically detect the correct server settings based on the email address. In most cases, users only need to enter their email and password. For self-hosted servers or less common providers where auto-detection fails, manual server configuration is required. Since v2.81.0 a setup link minted through the API skips the settings review page whenever the discovered settings verify against the password the user entered; send [`skipServerSettings: false`](/docs/accounts/hosted-authentication#skipping-the-server-settings-step) to always show that page.

### Via API

Use the [autoconfig endpoint](/docs/api/get-v-1-autoconfig) to detect server settings programmatically:

```bash
curl "https://emailengine.example.com/v1/autoconfig?email=user@example.com" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The response includes the detected IMAP and SMTP settings:

```json
{
  "imap": {
    "host": "imap.example.com",
    "port": 993,
    "secure": true
  },
  "smtp": {
    "host": "smtp.example.com",
    "port": 587,
    "secure": false
  }
}
```

You can then use these settings when [registering an account](/docs/api/post-v-1-account).

Depending on what was found, the response can also carry:

- `appPassword` - `{ required, provider, instructions }` when the provider is known to need an app password instead of the account password
- `provider` - `gmail` or `outlook` when the address or its domain identifies a mailbox that signs in through that OAuth2 provider (Gmail and Google Workspace, Outlook.com and Microsoft 365). It matches the `provider` of an [OAuth2 application](/docs/accounts/oauth2-setup), so a setup flow can offer that sign-in instead of asking for a password. Absent when unknown
- `dav` - `{ caldavUrl, carddavUrl }` when the domain's autoconfig document names CalDAV or CardDAV servers. See [CalDAV and CardDAV accounts](/docs/calendars-contacts/caldav-carddav)

#### Servers That Refuse Anonymous Autodiscovery

`GET /v1/autoconfig` takes the address in a query string, so it never carries a password and always asks anonymously. Hosted Exchange refuses anonymous autodiscovery: it answers with a `401` and a Basic authentication challenge, so an Exchange domain resolves to nothing on the GET.

`POST /v1/autoconfig` (since v2.81.0) takes the same address in a request body, along with credentials to offer if the autodiscovery server asks for them:

```bash
curl -X POST "https://emailengine.example.com/v1/autoconfig" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "auth": {
      "pass": "verysecret"
    }
  }'
```

`auth.pass` is required within the `auth` object; `auth.user` is optional and defaults to the email address. Omit `auth` entirely and the endpoint behaves like the GET.

The response is the same shape both endpoints return:

```json
{
  "imap": {
    "host": "ex1.mail.example.net",
    "port": 993,
    "secure": true
  },
  "smtp": {
    "host": "ex1.mail.example.net",
    "port": 587,
    "secure": false
  },
  "_source": "autodiscover"
}
```

`_source` names the resolver that answered: `mx` for a provider recognized from the domain's MX records, `srv` for DNS SRV records, `well-known`, `autoconfig` and `mozilla` for an autoconfig XML file found at the domain's `.well-known` path, at its `autoconfig.` subdomain or in the Mozilla ISPDB, and `autodiscover` for Exchange.

When none of those answer, EmailEngine works from what the domain's DNS does publish, and `_source` names that step:

| `_source` | How the settings were found |
|-----------|-----------------------------|
| `microsoft365` | `autodiscover.<domain>` is a CNAME to `autodiscover.outlook.com` (Microsoft 365 behind a mail filter), or, as a last resort, the domain's SPF record includes `spf.protection.outlook.com`. Returns the Microsoft 365 servers with `provider: "outlook"` |
| `mozilla-mx` | The Mozilla ISPDB lists one of the domains the MX host sits under (for example `mail.example.net` for `mx1.mail.example.net`) |
| `probe` | A TLS connection to the likely hosts (the MX host, `imap.` and `mail.` of the domain, and similar) found a server with a certificate valid for its name. The result is IMAP on port 993 and SMTP on port 465, both with implicit TLS. The probe reads the server greeting only and never logs in |

An Exchange autodiscovery host that asks for a password stops this stage without a guess, so for such a domain use the POST with credentials. An `auth` object carrying a `user` is included only when the server named the login to use, which the legacy Exchange endpoint does and the SOAP one does not; fall back to the email address when it is absent.

An address whose domain describes no mail server returns `{"imap": false, "smtp": false, "_source": "unknown"}`. That is a normal answer, not an error.

:::info[Where the password is sent]
The password is offered only to the autodiscovery host named by the address domain's own DNS records, and only after that host has refused an anonymous request with a Basic challenge over HTTPS. A server that answers some other way - a parking page returning `404`, a CDN answering `200`, or a host offering only NTLM - never receives it. The credentials are used for the autodiscovery lookup alone and are not stored.
:::

Because it relays a supplied credential, `POST /v1/autoconfig` belongs to the `provisioning` permission group rather than the `diagnostics` group that covers the GET. An access token restricted to `diagnostics` can call the GET but not the POST.

:::warning[Outlook.com / Hotmail.com / Live.com]
Microsoft has **disabled regular password authentication** for consumer accounts. You must use OAuth2 authentication. See the [Outlook OAuth2 guide](./microsoft-365/outlook-365) for setup instructions.
:::

:::info[Understanding the "secure" Setting]
The `secure` setting controls how TLS is established:

- **`secure: true`** (ports 993/465) - TLS is used from the start of the connection (implicit TLS)
- **`secure: false`** (ports 143/587) - The connection starts unencrypted and EmailEngine upgrades it with STARTTLS before logging in. If the server does not offer STARTTLS, the connection fails rather than continuing unencrypted

Setting `secure: false` does **not** mean the connection is unencrypted. Both settings use TLS by default - the difference is only in how TLS is negotiated. See [STARTTLS](#starttls) for the `requireTLS` opt-out.
:::

## Authentication Methods

### Standard Password

For providers that allow it, use your regular account password.

```json
{
  "account": "user123",
  "name": "John Doe",
  "email": "john@example.com",
  "imap": {
    "host": "imap.example.com",
    "port": 993,
    "secure": true,
    "auth": {
      "user": "john@example.com",
      "pass": "your-password"
    }
  },
  "smtp": {
    "host": "smtp.example.com",
    "port": 587,
    "secure": false,
    "auth": {
      "user": "john@example.com",
      "pass": "your-password"
    }
  }
}
```

### App-Specific Passwords

For providers requiring app passwords (Gmail, Yahoo, iCloud, AOL):

1. Enable 2FA on your account if not already enabled
2. Generate an app-specific password from your account settings
3. Use this app password instead of your main password

```json
{
  "account": "user123",
  "name": "John Doe",
  "email": "john@gmail.com",
  "imap": {
    "host": "imap.gmail.com",
    "port": 993,
    "secure": true,
    "auth": {
      "user": "john@gmail.com",
      "pass": "abcd efgh ijkl mnop"
    }
  },
  "smtp": {
    "host": "smtp.gmail.com",
    "port": 587,
    "secure": false,
    "auth": {
      "user": "john@gmail.com",
      "pass": "abcd efgh ijkl mnop"
    }
  }
}
```

### Different IMAP and SMTP Credentials

Some providers use different credentials for IMAP and SMTP:

```json
{
  "account": "user123",
  "imap": {
    "auth": {
      "user": "john@example.com",
      "pass": "imap-password"
    }
  },
  "smtp": {
    "auth": {
      "user": "john@example.com",
      "pass": "smtp-password"
    }
  }
}
```

## SSL/TLS Configuration

### Port and Security Options

**Port 993 with SSL/TLS (IMAP):**

```json
{
  "imap": {
    "port": 993,
    "secure": true
  }
}
```

**Port 143 with STARTTLS (IMAP):**

```json
{
  "imap": {
    "port": 143,
    "secure": false
  }
}
```

**Port 465 with SSL/TLS (SMTP):**

```json
{
  "smtp": {
    "port": 465,
    "secure": true
  }
}
```

**Port 587 with STARTTLS (SMTP):**

```json
{
  "smtp": {
    "port": 587,
    "secure": false
  }
}
```

### STARTTLS {#starttls}

A connection with `secure: false` starts in cleartext and has to be upgraded with STARTTLS before anything sensitive is sent. EmailEngine requires that upgrade by default: if the server does not offer STARTTLS, or the upgrade fails, the connection fails. It never falls back to cleartext, so the login and message content are not sent unencrypted. Without this, an attacker on the network path could remove the STARTTLS offer from the server's greeting and receive the password in cleartext.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `imap.requireTLS` | boolean | `true` | Require STARTTLS on an IMAP connection with `secure: false`. Set to `false` to continue in cleartext when the server does not offer STARTTLS |
| `smtp.requireTLS` | boolean | `true` | The same for the SMTP connection |

An account with no stored `requireTLS` value has STARTTLS required. The field has no effect when `secure` is `true`, because that connection is encrypted from the start. The same rule applies to the [verify account](/docs/api/post-v-1-verifyaccount) check and to [SMTP gateways](/docs/sending/smtp-gateways#the-gateway-record).

`requireTLS: false` is for a server on a trusted network that has no TLS at all. With it, the connection still upgrades when the server offers STARTTLS, and continues in cleartext, login included, when it does not:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "requireTLS": false
    },
    "smtp": {
      "partial": true,
      "requireTLS": false
    }
  }'
```

In the admin interface, the same switch is the **Require STARTTLS** checkbox in the IMAP and SMTP sections of the account's edit page.

When STARTTLS is required and the server does not offer it, an IMAP connection fails with `Server does not support STARTTLS` and the account moves to the `connectError` state. An SMTP delivery fails with an `ETLS` error, for example `Error upgrading connection with STARTTLS`. See [STARTTLS Not Available](./troubleshooting#starttls-not-available).

:::note[Changed in v2.84.2]
Before v2.84.2, STARTTLS was opportunistic: EmailEngine upgraded when the server offered it and otherwise continued in cleartext. An account connecting to a server without TLS on a `secure: false` port worked before the upgrade and fails after it, until `requireTLS: false` is set for it.
:::

### Self-Signed Certificates

For development or self-hosted servers with self-signed certificates, you can disable certificate verification.

**Per-account setting:**

Set `tls.rejectUnauthorized: false` when registering the account:

```json
{
  "imap": {
    "host": "mail.example.com",
    "port": 993,
    "secure": true,
    "tls": {
      "rejectUnauthorized": false
    }
  },
  "smtp": {
    "host": "mail.example.com",
    "port": 587,
    "secure": false,
    "tls": {
      "rejectUnauthorized": false
    }
  }
}
```

**Global setting for all accounts:**

To disable certificate verification for all IMAP/SMTP connections, set the `ignoreMailCertErrors` setting:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "ignoreMailCertErrors": true
  }'
```

Or via environment variable: `EENGINE_SETTINGS='{"ignoreMailCertErrors": true}'`

In the admin interface, the global switch is **Allow insecure email certificates** under **Configuration > Security**, and the per-account override is the **Allow invalid certificates** checkbox in the IMAP and SMTP sections of the account's edit page.

:::warning[Security Warning]
Only disable certificate verification for development/testing. In production, use proper SSL/TLS certificates (e.g., from Let's Encrypt).
:::

## Adding Accounts via API

### Basic IMAP/SMTP Account

Add accounts using the [Register Account API endpoint](/docs/api/post-v-1-account):

```bash
curl -X POST https://emailengine.example.com/v1/account \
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
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    }
  }'
```

### IMAP-Only Account

For read-only access without sending capability:

```bash
curl -X POST https://emailengine.example.com/v1/account \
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
    }
  }'
```

### SMTP-Only Account (Send-Only)

For send-only access without IMAP:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@example.com",
    "smtp": {
      "host": "smtp.example.com",
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    }
  }'
```

## Send-Only Accounts

EmailEngine supports send-only accounts that can submit emails but cannot read or sync messages. This is useful for:

- Transactional email systems that only send notifications
- SMTP relay configurations
- Applications with limited OAuth2 scopes (e.g., `gmail.send` only)
- Accounts where IMAP access is not needed or not available

### Types of Send-Only Accounts

EmailEngine detects and handles three types of send-only configurations:

**1. SMTP-Only (No IMAP Configured)**

The simplest form - an account with only SMTP credentials and no IMAP section:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "smtp-only-account",
    "name": "Notification Sender",
    "email": "notifications@example.com",
    "smtp": {
      "host": "smtp.example.com",
      "port": 587,
      "secure": false,
      "auth": {
        "user": "notifications@example.com",
        "pass": "password"
      }
    }
  }'
```

**2. IMAP Explicitly Disabled**

An account with IMAP credentials but explicitly disabled:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "imap-disabled-account",
    "name": "John Doe",
    "email": "john@example.com",
    "imap": {
      "host": "imap.example.com",
      "port": 993,
      "secure": true,
      "disabled": true,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    },
    "smtp": {
      "host": "smtp.example.com",
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    }
  }'
```

This is useful when you have full credentials but want to limit EmailEngine to sending only.

EmailEngine sets the same flag on its own when an account keeps failing authentication for three days. The account object's `authFailureDisabledAt` field (since v2.79.4) is a timestamp in that case and `null` when the operator disabled IMAP, so the two are distinguishable. In v2.79.4 such an account is reported as send-only everywhere; in v2.79.5 the accounts listing and the admin interface keep its own type, because a switch-off is a fault rather than a configuration, while `GET /v1/account/{account}` still answers `sending` with `sendOnly: true`. `authFailureDisabledAt` is unambiguous on both. See [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

**3. OAuth2 with Send-Only Scopes**

OAuth2 accounts authenticated with only send scopes are automatically detected as send-only:

**Gmail with `gmail.send` scope only:**

When a Gmail OAuth2 application is configured with only the `gmail.send` scope (without `gmail.modify`, `gmail.readonly`, or `mail.google.com`), accounts using that application are treated as send-only.

**Outlook with `Mail.Send` scope only:**

Similarly, Outlook OAuth2 applications with only `Mail.Send` (without `Mail.Read`, `Mail.ReadWrite`, or IMAP scopes) result in send-only accounts.

EmailEngine automatically detects these scope configurations and marks accounts as send-only.

### Send-Only Account Behavior

Send-only accounts have these characteristics:

| Feature | Behavior |
|---------|----------|
| **Sending emails** | Fully supported |
| **IMAP sync** | Disabled (no connection established) |
| **Webhooks for new messages** | Not available |
| **Message search** | Not available |
| **Attachment downloads** | Not available |
| **Account state** | `unset`, since nothing is syncing |
| **Account type in API** | `sending` for an SMTP-only account; an OAuth2 account keeps `gmail` or `outlook` |
| **`sendOnly` flag** | Set to `true` in account info |

### Checking if an Account is Send-Only

The account info endpoint indicates send-only status:

```bash
curl "https://emailengine.example.com/v1/account/smtp-only-account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Response for send-only accounts:

```json
{
  "account": "smtp-only-account",
  "name": "Notification Sender",
  "email": "notifications@example.com",
  "type": "sending",
  "sendOnly": true,
  "state": "unset",
  "smtp": {
    "host": "smtp.example.com",
    "port": 587,
    "secure": false
  }
}
```

### Use Cases for Send-Only Accounts

**Transactional Email:**

Applications that send notifications, receipts, or alerts without needing to read responses:

```bash
curl -X POST https://emailengine.example.com/v1/account/notifications/submit \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "from": {"name": "MyApp", "address": "notifications@example.com"},
    "to": [{"address": "user@customer.com"}],
    "subject": "Your order has shipped",
    "text": "Your order #12345 has been shipped and will arrive in 2-3 days."
  }'
```

**SMTP Relay:**

Using EmailEngine as an SMTP submission layer for existing applications that don't need inbox access.

**Limited OAuth2 Scopes:**

When Google or Microsoft only approves limited scopes during app verification, you can still use EmailEngine for sending while using another solution for reading emails.

## Adding Accounts via Hosted Authentication Form

Users can add their own accounts through EmailEngine's web interface:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "john@example.com",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

EmailEngine generates a form URL. On the IMAP path of that form the user:

1. Enters a name, the email address and the password
2. Waits while EmailEngine discovers the server settings for the address and, when both IMAP and SMTP were found, verifies them with that password
3. Reviews the IMAP and SMTP settings and tests the connection, a step that is skipped when the discovered settings verified (unless the link was created with `skipServerSettings: false`)

When autodiscovery reports that the address signs in through Google or Microsoft and an OAuth2 application for that provider is enabled for the form, the form offers that sign-in, with a choice to continue over IMAP with a password, before asking for server settings. A link created with `type: "imap"` skips that offer.

[Learn more about hosted authentication →](/docs/accounts/hosted-authentication)

## Testing Connection

Before adding an account, verify credentials work:

```bash
curl -X POST https://emailengine.example.com/v1/verifyAccount \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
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
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password"
      }
    }
  }'
```

Response if successful:

```json
{
  "imap": {
    "success": true
  },
  "smtp": {
    "success": true
  }
}
```

## Advanced Configuration

### Custom Special Folder Paths {#custom-special-folder-paths}

EmailEngine works out which folder is Sent, Drafts, Junk, Trash, and Archive from three sources, in this order:

1. **Paths you set** (`specialUseSource: "user"`) - what this section is about, and what wins over everything else
2. **The server's SPECIAL-USE flags** (`specialUseSource: "extension"`) - the folder attributes an IMAP server advertises
3. **Folder names** (`specialUseSource: "name"`) - a guess from common names, used only when the first two say nothing

The [mailbox listing](/docs/api/get-v-1-account-account-mailboxes) reports `specialUseSource` per folder, so you can see which of the three decided a given folder before overriding anything.

Auto-detection can miss when:

- The server doesn't support the SPECIAL-USE extension and uses a folder name that EmailEngine's heuristics don't recognize
- The server uses localized folder names (e.g., Microsoft 365 over IMAP without SPECIAL-USE support may use language-specific names)
- A mail client created a folder at a different path than the server default

**Available folder path overrides:**

| Field | Purpose | Common Names |
|-------|---------|-------------|
| `sentMailPath` | Sent messages | `Sent`, `Sent Items`, `Sent Messages`, `[Gmail]/Sent Mail` |
| `draftsMailPath` | Draft messages | `Drafts`, `Draft` |
| `junkMailPath` | Spam/junk messages | `Junk`, `Spam`, `Junk E-mail`, `[Gmail]/Spam` |
| `trashMailPath` | Deleted messages | `Trash`, `Deleted Items`, `Deleted Messages`, `[Gmail]/Trash` |
| `archiveMailPath` | Archived messages | `Archive`, `Archives`, `[Gmail]/All Mail` |

Set any combination of these fields inside the `imap` object when registering or updating an account:

```json
{
  "imap": {
    "partial": true,
    "sentMailPath": "Sent Items",
    "draftsMailPath": "Drafts",
    "junkMailPath": "Junk E-mail",
    "trashMailPath": "Deleted Items",
    "archiveMailPath": "Archive"
  }
}
```

`partial` is what makes this an update rather than a replacement. Leave it out when registering a new account, where the whole `imap` object is being written anyway.

Set a field to `null` to revert to auto-detection:

```json
{
  "imap": {
    "partial": true,
    "sentMailPath": null
  }
}
```

The account edit form in the admin interface offers all five fields since v2.82.1, and the account page lists the ones that are set. Earlier versions offered only the Sent folder, and saving the form for an account whose IMAP section was hidden, for example after a rename, cleared a Sent folder override set over the API.

### Resync Delay

EmailEngine performs a full mailbox resynchronization at regular intervals to ensure no messages are missed due to connection issues or IMAP protocol quirks. Between resyncs, real-time updates are handled via IMAP IDLE or periodic polling.

The default resync interval is 15 minutes (900 seconds). You can adjust this per account:

```json
{
  "imap": {
    "resyncDelay": 900
  }
}
```

| Value | Behavior |
|-------|----------|
| Lower (e.g., 300) | More frequent syncs, higher server load, fewer missed messages |
| Higher (e.g., 1800) | Less frequent syncs, lower server load, potential for briefly missed messages |

For most use cases, the default 15-minute interval provides a good balance.

### IDLE Restart Interval {#idle-restart-interval}

EmailEngine keeps one connection per account in IMAP IDLE so new messages arrive in real time. Some servers, or a proxy, load balancer or firewall in front of them, close a connection that has been idle for a few minutes, usually without sending `BYE` first. The account then reconnects every few minutes, and each drop shows up as a disconnect in the logs.

Set `imap.maxIdleTime` (in milliseconds) to a value below that limit. EmailEngine then ends IDLE and starts it again that often, so the connection never looks idle:

```json
{
  "imap": {
    "maxIdleTime": 120000
  }
}
```

For example, if the server drops IDLE connections after about four and a half minutes, 120000 (two minutes) keeps the connection open. On servers that do not support IDLE, the same value caps how often EmailEngine polls the mailbox instead.

| Value | Behavior |
|-------|----------|
| Unset (default) | IDLE runs until the server or EmailEngine needs to end it |
| 10000 to 1800000 | IDLE is restarted after this many milliseconds |

To change it on an existing account, send a partial update. Changing the value reconnects the account:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"imap": {"partial": true, "maxIdleTime": 120000}}'
```

Send `"maxIdleTime": null` to go back to the default. In the admin interface the same option is the "IDLE restart interval (seconds)" field on the account edit page, which takes seconds rather than milliseconds.

A few providers (Yahoo, Rambler, 163.com) already get a built-in restart interval; a value set on the account takes precedence over it. The option also applies to accounts that authenticate with OAuth2.

Available since EmailEngine v2.84.0.

### Disabling IMAP4rev2 {#disabling-imap4rev2}

EmailEngine uses IMAP4rev2 when the server advertises it. A few servers advertise the capability but break when it is actually used - this has been seen on Exchange, where connection setup fails. Set `imap.disableIMAP4rev2` to keep the account on IMAP4rev1 without giving up the other extensions EmailEngine negotiates:

```json
{
  "imap": {
    "disableIMAP4rev2": true
  }
}
```

In the admin interface the same option is the "Disable IMAP4rev2" checkbox on the account edit page, alongside "Allow invalid certificates" for the per-account `tls.rejectUnauthorized` override.

:::note[Password accounts only]
This option applies to accounts using regular password authentication. OAuth2 accounts build their connection settings from the provider configuration, so the field is ignored there.
:::

Available since EmailEngine v2.74.0.

### Path Filtering

Sync only specific folders:

```json
{
  "path": ["INBOX", "\\Sent", "\\Drafts", "Important"]
}
```

[Learn more about limiting indexed folders →](/docs/advanced/performance-tuning#limiting-indexed-folders)

### Sub-Connections

Monitor additional folders in real-time:

```json
{
  "subconnections": ["\\Sent", "Important"]
}
```

[Learn more about sub-connections →](/docs/advanced/performance-tuning#sub-connections-for-selected-folders)

### Proxy Configuration

Route EmailEngine's outbound connections through a SOCKS or HTTP proxy server.

**Per-account proxy:**

Set the `proxy` field at the account level (not inside imap/smtp objects):

```json
{
  "account": "example",
  "proxy": "socks5://proxy.example.com:1080",
  "imap": {
    "host": "imap.example.com",
    "port": 993,
    "secure": true,
    "auth": {
      "user": "user@example.com",
      "pass": "password"
    }
  },
  "smtp": {
    "host": "smtp.example.com",
    "port": 587,
    "secure": false,
    "auth": {
      "user": "user@example.com",
      "pass": "password"
    }
  }
}
```

**Global proxy:**

Configure a default proxy via the settings API:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "proxyEnabled": true,
    "proxyUrl": "socks5://proxy.example.com:1080"
  }'
```

**Supported proxy protocols:**

- `socks5://` - SOCKS5 proxy (recommended)
- `socks4://` - SOCKS4 proxy
- `socks4a://` - SOCKS4a proxy
- `socks://` - Generic SOCKS proxy
- `http://` - HTTP proxy
- `https://` - HTTPS proxy

Per-account proxy settings override the global proxy setting.

#### What the global proxy covers

Since v2.79.9, `proxyEnabled` and `proxyUrl` apply to everything EmailEngine sends out:

- IMAP and SMTP sessions with mail servers
- Gmail API and Microsoft Graph API requests
- OAuth2 authorization and token requests
- Webhook deliveries
- Autodiscovery lookups for `GET` and `POST /v1/autoconfig` and the hosted authentication form, including the connection probe described in [Servers That Refuse Anonymous Autodiscovery](#servers-that-refuse-anonymous-autodiscovery)
- Requests to a configured [authentication server](/docs/accounts/authentication-server)
- EmailEngine's own requests: license validation, update checks, ACME certificate issuance and renewal, OpenAI requests, and error reports to Sentry

Up to v2.79.8 the setting reached IMAP and SMTP sockets only, and HTTP traffic needed the separate settings described below. An instance that already sets both keeps working unchanged.

#### Using a different proxy for HTTP

`httpProxyEnabled` and `httpProxyUrl` route HTTP and HTTPS requests through a proxy of their own, leaving IMAP and SMTP on `proxyUrl`. Use them when the two kinds of traffic take different paths out of your network:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "proxyEnabled": true,
    "proxyUrl": "socks5://mail-proxy.example.com:1080",
    "httpProxyEnabled": true,
    "httpProxyUrl": "http://http-proxy.example.com:3128"
  }'
```

EmailEngine picks the proxy for an HTTP request in this order:

| Order | Source | Applies when |
|-------|--------|--------------|
| 1 | `EENGINE_HTTP_PROXY_ENABLED=false` | The variable is set to a false value. HTTP proxying is off, the global proxy included |
| 2 | `httpProxyEnabled` and `httpProxyUrl` | Both a flag and a URL are set. `EENGINE_HTTP_PROXY_ENABLED` and `EENGINE_HTTP_PROXY_URL` replace the stored values when present |
| 3 | `proxyEnabled` and `proxyUrl` | Both a flag and a URL are set, and no HTTP proxy applied above |
| 4 | No proxy | Neither pair is complete |

Note that the environment variables override the dedicated HTTP proxy settings, not the global proxy. `EENGINE_HTTP_PROXY_URL` on its own has no effect unless the HTTP proxy is also enabled, by the setting or by `EENGINE_HTTP_PROXY_ENABLED`.

Setting `EENGINE_HTTP_PROXY_ENABLED=false` is how you keep mail traffic on the global proxy while HTTP requests go out directly.

#### What the per-account proxy covers

The account-level `proxy` field carries every outbound connection EmailEngine makes for that account, and replaces the global and HTTP proxy settings for it:

- IMAP and SMTP sessions with the mail server
- Gmail API and Microsoft Graph API requests
- The account's OAuth2 token requests: the authorization code exchange when the account is added, token refreshes, client credentials tokens for Microsoft 365 application access, and revoking the grant when the account is deleted. This includes OAuth2 accounts that connect over IMAP and SMTP

This lets you spread API accounts across several egress addresses the same way as IMAP accounts, with each account sticking to its proxy. Set the field when creating the account, or later with `PUT /v1/account/{account}`:

```json
{
  "proxy": "socks5://proxy-2.example.com:1080"
}
```

A changed proxy is used from the next connection. Request a reconnect with [`PUT /v1/account/{account}/reconnect`](/docs/api/put-v-1-account-account-reconnect) to apply it right away. For an account added through OAuth2 authorization, a `proxy` given in the `POST /v1/account` request also carries the code exchange and profile lookups that complete the setup.

A Microsoft 365 mailbox that is accessed through another account's token (a delegated or shared mailbox) uses the proxy of the account that owns the token, so its API requests and token refreshes leave the same way.

Requests made for the OAuth2 application rather than for one account, such as setting up the Gmail Pub/Sub topic and subscription, keep using the global or HTTP proxy setting.

Without a proxy of its own, an account's connections can still be bound to a specific local IP address of the server. See [Local IP Address Binding](/docs/configuration/local-addresses).

A token with restricted permissions cannot set `proxy`, because the proxy receives the connections that carry the account's credentials.

:::note[Standard proxy variables are ignored]
EmailEngine does not read the conventional `HTTP_PROXY`, `HTTPS_PROXY` or `NO_PROXY` environment variables. Configure the settings above instead.
:::

For environments with strict outbound firewalls, see [Outbound Connection Whitelist](/docs/deployment/security#outbound-connection-whitelist) for a list of domains that EmailEngine needs to reach.

## See Also

- [Managing accounts](/docs/accounts/managing-accounts) - Updating, pausing, and deleting an account once it exists
- [Hosted authentication](/docs/accounts/hosted-authentication) - Letting the user enter their own server settings
- [IMAP indexers](/docs/accounts/imap-indexers) - How EmailEngine detects change in a mailbox
- [Local IP address binding](/docs/configuration/local-addresses) - Choosing the source address of an account's connections
- [Troubleshooting accounts](/docs/accounts/troubleshooting) - When a connection or login fails
