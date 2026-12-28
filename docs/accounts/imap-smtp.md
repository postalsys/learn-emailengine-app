---
title: Generic IMAP/SMTP Accounts
sidebar_position: 3
description: Setting up email accounts using standard IMAP and SMTP protocols
---

# Generic IMAP/SMTP Accounts

This page covers accounts that connect with a username and a password over IMAP (for reading) and SMTP (for sending). They work with any standard mail server, from a self-hosted Dovecot to most of the large providers. It also documents the connection settings that OAuth2 accounts share, such as the proxy and the IDLE interval.

Two providers are different:

- **Outlook.com, Hotmail and Microsoft 365** do not accept a password over IMAP. Use [OAuth2](./microsoft-365/outlook-365)
- **Gmail** accepts only an app password. For the mailboxes of other people, use [OAuth2](./gmail/gmail-imap)

:::warning[Credential storage]
EmailEngine stores the passwords in Redis, in cleartext unless `EENGINE_SECRET` is set. Set it before you add accounts to a production instance. See [Encryption](/docs/deployment/encryption).
:::

## Adding an Account

Register the account with [`POST /v1/account`](/docs/api/post-v-1-account):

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
        "pass": "password123"
      }
    },
    "smtp": {
      "host": "smtp.example.com",
      "port": 465,
      "secure": true,
      "auth": {
        "user": "john@example.com",
        "pass": "password123"
      }
    }
  }'
```

Leave out `smtp` for an account that only reads, or `imap` for a [send-only account](#send-only-accounts). The credentials are not checked by this request; [verify them first](/docs/accounts/managing-accounts#verifying-credentials) if you need the answer at once.

To have users enter their own password instead, send them to the [hosted authentication form](/docs/accounts/hosted-authentication).

### Connection Settings

These fields go into the `imap` and `smtp` objects. The generated [API reference](/docs/api/post-v-1-account) lists all of them:

| Field | Object | Default | Description |
|-------|--------|---------|-------------|
| `host`, `port` | both | required | The server to connect to |
| `secure` | both | `false` | `true` for TLS from the start (ports 993 and 465), `false` for [STARTTLS](#starttls) (ports 143 and 587) |
| `requireTLS` | both | `true` | Fail when the server does not offer [STARTTLS](#starttls) |
| `auth.user`, `auth.pass` | both | | The login. The IMAP and the SMTP login can differ |
| `useAuthServer` | both | `false` | Ask an [authentication server](/docs/accounts/authentication-server) for the login instead of storing it |
| `tls` | both | | TLS options, such as `rejectUnauthorized`, `ca`, `servername` and `minVersion`. See [Self-Signed Certificates](#self-signed-certificates) |
| `disabled` | `imap` | `false` | Switches [syncing off](/docs/accounts/managing-accounts#disable-account) |
| `resyncDelay` | `imap` | `900` | Seconds between [full syncs](#resync-delay) |
| `maxIdleTime` | `imap` | | The [IDLE restart interval](#idle-restart-interval) in milliseconds |
| `disableIMAP4rev2` | `imap` | `false` | Stay on [IMAP4rev1](#disabling-imap4rev2) |
| `sentMailPath` and four others | `imap` | | [Special folder paths](#custom-special-folder-paths) |

### App Passwords

Many providers refuse the regular password over IMAP and SMTP, either for every mailbox or once two-step verification is on. They let the user create a separate password for mail programs, usually called an app password, in the security settings of the account. Send that one as `auth.pass`, for both `imap` and `smtp`.

[`GET /v1/autoconfig`](#app-password-requirements) tells which kind of password a provider wants, and links to the provider's own instructions. For example: [Gmail](https://support.google.com/accounts/answer/185833), [Yahoo](https://help.yahoo.com/kb/SLN15241.html), [iCloud](https://support.apple.com/en-us/102654), [AOL](https://help.aol.com/articles/create-and-manage-app-password).

## Server Settings Auto-Detection

EmailEngine can find the IMAP and SMTP servers of an email address for most providers.

### Via Hosted Authentication Form

When users add accounts through the [hosted authentication form](/docs/accounts/hosted-authentication), EmailEngine looks up the servers of the address itself. Users enter only their email address and password, unless the settings cannot be found or [do not work](/docs/accounts/hosted-authentication#skipping-the-server-settings-step).

### Via API

[`GET /v1/autoconfig`](/docs/api/get-v-1-autoconfig) returns the settings of an address:

```bash
curl "https://emailengine.example.com/v1/autoconfig?email=user@example.com" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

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

The `imap` and `smtp` objects can be used as they are when [registering an account](#adding-an-account), with `auth` added.

Depending on what was found, the response can also carry:

- `appPassword` - which password the provider wants, when EmailEngine knows the provider. See [App Password Requirements](#app-password-requirements)
- `provider` - `gmail` or `outlook` when the address or its domain identifies a mailbox that signs in through that OAuth2 provider (Gmail and Google Workspace, Outlook.com and Microsoft 365). It matches the `provider` of an [OAuth2 application](/docs/accounts/oauth2-setup), so a setup flow can offer that sign-in instead of asking for a password. Absent when unknown
- `dav` - `{ caldavUrl, carddavUrl }` when the domain's autoconfig document names CalDAV or CardDAV servers. See [CalDAV and CardDAV accounts](/docs/calendars-contacts/caldav-carddav)

#### App Password Requirements {#app-password-requirements}

EmailEngine knows what the large providers say about passwords in their own help pages. `appPassword` returns it, so an account setup form of your own can ask for the right one:

```json
{
  "imap": {
    "host": "imap.mail.att.net",
    "port": 993,
    "secure": true,
    "auth": {
      "user": "user@att.net"
    }
  },
  "smtp": {
    "host": "outbound.att.net",
    "port": 465,
    "secure": true,
    "auth": {
      "user": "user@att.net"
    }
  },
  "_source": "mozilla",
  "appPassword": {
    "required": true,
    "provider": "AT&T",
    "credential": "Secure mail key",
    "instructions": "https://www.att.com/support/article/email-support/KM1240308/"
  }
}
```

| Field | Description |
|-------|-------------|
| `required` | `true` when the regular password never works. `false` when only some mailboxes of the provider need another one, usually those with two-step verification |
| `provider` | Name of the provider |
| `credential` | The provider's own name for the password, in the provider's language. Present only when it is not called an app password. Since v2.99.0 |
| `warning` | Why no password the user can create would work, for example for Proton Mail or a Microsoft mailbox. Present only for such providers |
| `instructions` | URL of the provider's help page |

The object is absent when the provider is unknown, which does not mean that the regular password works. v2.99.0 extended the list from a handful of providers to several dozen, and added `required: false`.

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

An Exchange autodiscovery host that asks for a password stops this stage without a guess, so for such a domain use the POST with credentials.

The `imap` and `smtp` objects carry `auth.user` when the source names the login to use. Use the email address when it is absent.

An address whose domain describes no mail server returns `{"imap": false, "smtp": false, "_source": "unknown"}`. That is a normal answer, not an error.

:::info[Where the password is sent]
The password is offered only to the autodiscovery host named by the address domain's own DNS records, and only after that host has refused an anonymous request with a Basic challenge over HTTPS. A server that answers some other way - a parking page returning `404`, a CDN answering `200`, or a host offering only NTLM - never receives it. The credentials are used for the autodiscovery lookup alone and are not stored.
:::

Because it relays a supplied credential, `POST /v1/autoconfig` belongs to the `provisioning` permission group rather than the `diagnostics` group that covers the GET. An access token restricted to `diagnostics` can call the GET but not the POST.

## SSL/TLS Configuration

### Port and Security Options

`secure` says how TLS is set up, not whether it is used:

| Protocol | Port | `secure` | TLS |
|----------|------|----------|-----|
| IMAP | 993 | `true` | From the start of the connection |
| IMAP | 143 | `false` | Upgraded with STARTTLS before the login |
| SMTP | 465 | `true` | From the start of the connection |
| SMTP | 587 | `false` | Upgraded with STARTTLS before the login |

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

A server whose certificate was issued by a private CA keeps certificate verification when you give EmailEngine that CA, in PEM format, as `tls.ca` in the `imap` and `smtp` objects. For a self-signed certificate, verification has to be switched off.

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
Without verification EmailEngine cannot tell the mail server from somebody who intercepts the connection. In production, use a certificate from a public CA, or `tls.ca`.
:::

## Send-Only Accounts

A send-only account submits messages and syncs nothing. There are three kinds:

**1. No IMAP configured**

Register the account with an `smtp` object only:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "notifications",
    "name": "Notification Sender",
    "email": "notifications@example.com",
    "smtp": {
      "host": "smtp.example.com",
      "port": 465,
      "secure": true,
      "auth": {
        "user": "notifications@example.com",
        "pass": "password123"
      }
    }
  }'
```

**2. IMAP switched off**

An account with IMAP settings and `"disabled": true` in the `imap` object. The settings are kept, so syncing can be [switched on later](/docs/accounts/managing-accounts#enable-account).

EmailEngine sets the same flag itself when an account keeps failing authentication. Such an account is not send-only but broken: it keeps its own `type`, and `authFailureDisabledAt` holds a timestamp. See [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

**3. OAuth2 with Send-Only Scopes**

An OAuth2 account whose grant allows sending but not reading is treated as send-only:

| Provider | Send scope | Scopes that allow reading, and end send-only mode |
|----------|------------|--------------------------------------------------|
| Gmail | `gmail.send` | `gmail.modify`, `gmail.readonly`, `https://mail.google.com/` |
| Outlook | `Mail.Send` | `Mail.Read`, `Mail.ReadWrite` |

In EmailEngine, choose the **Send only** level for **Mail** on the [OAuth2 app form](/docs/accounts/oauth2-setup#configuration-in-emailengine).

### Send-Only Account Behavior

| | Send-only account |
|---|---|
| Submitting messages | Works as for any other account |
| Reading, searching, downloading attachments | Not possible. Without IMAP the API answers HTTP 503 with the code `NotSyncing`; for a send-only OAuth2 account the provider refuses the request |
| Webhooks | Delivery events such as [`messageSent`](/docs/webhooks/messagesent), but no events about mailbox changes, so no bounces or replies either |
| `state` | `unset` without IMAP, because nothing syncs. An OAuth2 account of a provider API still reports `connected` |

### Checking if an Account Is Send-Only

[`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) returns `sendOnly: true`. The `type` is `sending` for an account without IMAP, while an OAuth2 account keeps `gmail` or `outlook`:

```json
{
  "account": "notifications",
  "name": "Notification Sender",
  "email": "notifications@example.com",
  "type": "sending",
  "sendOnly": true,
  "state": "unset",
  "smtp": {
    "host": "smtp.example.com",
    "port": 465,
    "secure": true,
    "auth": {
      "user": "notifications@example.com",
      "pass": "******"
    }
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

- The server does not support the SPECIAL-USE extension and uses a folder name EmailEngine does not recognize, for example a localized one
- A mail client created a folder at a different path than the server default

| Field | Folder for | Common names |
|-------|------------|--------------|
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

In the admin interface, the fields are under **Special folders** on the account's edit page (all five since v2.82.1, only the Sent folder before).

### Resync Delay

New messages in the main mailbox arrive in real time over IMAP IDLE, or by polling on servers without it. The other folders are compared with the server on a periodic full sync, every 15 minutes by default. `imap.resyncDelay` sets the interval in seconds:

```json
{
  "imap": {
    "partial": true,
    "resyncDelay": 300
  }
}
```

A lower value finds changes in the other folders sooner and costs more requests on every sync. To watch a few folders in real time instead, use [sub-connections](/docs/accounts/managing-accounts#enable-sub-connections). In the admin interface the field is **Resync interval (seconds)**.

### IDLE Restart Interval {#idle-restart-interval}

EmailEngine keeps one connection per account in IMAP IDLE so new messages arrive in real time. Some servers, or a proxy, load balancer or firewall in front of them, close a connection that has been idle for a few minutes, usually without sending `BYE` first. The account then reconnects every few minutes, and each drop shows up in the logs.

Restarting IDLE before that limit keeps the connection open. EmailEngine picks the interval from the first of these that applies:

| Order | Source | Interval |
|-------|--------|----------|
| 1 | `imap.maxIdleTime` on the account | The value you set |
| 2 | What the account learned from its own dropped connections (since v2.86.0) | About 60% of the idle time after which the server closed the connection twice within an hour |
| 3 | A built-in value for providers known to need it | 3 minutes for Yahoo, 55 seconds for Rambler and 163.com, 18 seconds for TransIP |
| 4 | None of these | IDLE runs until the server or EmailEngine ends it |

A learned interval never makes a built-in one longer. It is logged as `Learned an IDLE restart interval for the account`, grows again after a run of long connections, and is forgotten when EmailEngine restarts. Up to v2.96.0 all accounts on the same mail server shared one learned interval; since v2.96.1 every account learns its own.

In most cases there is nothing to configure. Set `maxIdleTime`, in milliseconds from 10000 to 1800000, when you know the limit of the server. If it closes idle connections after about four and a half minutes, two minutes is a safe choice:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"imap": {"partial": true, "maxIdleTime": 120000}}'
```

A changed value reconnects the account, and `null` removes it. On a server without IDLE, the interval limits how long EmailEngine waits between two polls instead. The setting also applies to OAuth2 accounts that use IMAP. In the admin interface the field is **IDLE restart interval (seconds)**, in seconds rather than milliseconds. Available since v2.84.0.

#### Coremail Servers

Coremail runs 163.com, 126.com and 188.com, and many companies and universities in China host it themselves. Most installations do not support IDLE and ignore the command that usually keeps a connection alive. Since v2.99.0 EmailEngine recognizes the software by what the server says about itself and polls it every 55 seconds. Before, only hosts under 163.com were polled that way.

### Disabling IMAP4rev2 {#disabling-imap4rev2}

EmailEngine uses IMAP4rev2 when the server advertises it. A few servers advertise the capability but break when it is actually used - on some Exchange servers the connection setup fails. Set `imap.disableIMAP4rev2` to keep the account on IMAP4rev1 without giving up the other extensions EmailEngine negotiates:

```json
{
  "imap": {
    "partial": true,
    "disableIMAP4rev2": true
  }
}
```

In the admin interface it is the **Disable IMAP4rev2** checkbox on the account's edit page.

:::note[Password accounts only]
This option applies to accounts using regular password authentication. OAuth2 accounts build their connection settings from the provider configuration, so the field is ignored there.
:::

Available since EmailEngine v2.74.0.

### Proxy Configuration

EmailEngine can send its outbound connections through a SOCKS or HTTP proxy, for the whole instance or for one account.

**For one account**, set `proxy` on the account, not inside the `imap` or `smtp` object:

```json
{
  "proxy": "socks5://proxy.example.com:1080"
}
```

It replaces the instance-wide proxy for that account. Send it with `POST /v1/account` when registering the account, or with `PUT /v1/account/{account}` later. In the admin interface it is the **Proxy URL** field under **Advanced settings** on the account's edit page.

**For the whole instance**, use the settings API, or **Configuration** > **Network** in the admin interface:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "proxyEnabled": true,
    "proxyUrl": "socks5://proxy.example.com:1080"
  }'
```

The URL can start with `socks5://`, `socks4://`, `socks4a://`, `socks://`, `http://` or `https://`, and can carry a username and a password.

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

The environment variables override the dedicated HTTP proxy settings, not the global proxy. `EENGINE_HTTP_PROXY_URL` on its own has no effect unless the HTTP proxy is also enabled, by the setting or by `EENGINE_HTTP_PROXY_ENABLED`.

Setting `EENGINE_HTTP_PROXY_ENABLED=false` is how you keep mail traffic on the global proxy while HTTP requests go out directly.

#### What the per-account proxy covers

The account-level `proxy` field carries every outbound connection EmailEngine makes for that account, and replaces the global and HTTP proxy settings for it:

- IMAP and SMTP sessions with the mail server
- Gmail API and Microsoft Graph API requests
- The account's OAuth2 token requests: the authorization code exchange when the account is added, token refreshes, client credentials tokens for Microsoft 365 application access, and revoking the grant when the account is deleted. This includes OAuth2 accounts that connect over IMAP and SMTP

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
