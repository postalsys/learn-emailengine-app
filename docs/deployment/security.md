---
title: Security Best Practices
description: What to lock down before an EmailEngine instance faces the network - firewall, admin access, access tokens, encryption, Redis, outbound connections, and Node.js updates
sidebar_position: 10
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Production Security Guide

EmailEngine holds the credentials of every connected mailbox. This page lists what to lock down before an instance faces the network. The [checklist](#security-checklist) sums it up.

The four that matter most:

1. **Set an admin password.** Without one, anyone who can reach the port gets the admin interface
2. **Set `EENGINE_SECRET`.** Without it, passwords and tokens are stored in Redis unencrypted
3. **Keep the API and Redis off the public internet**
4. **Give each application its own access token**, limited to what it needs

## Network Security

### Inbound Connections

EmailEngine listens on `127.0.0.1:3000` unless `EENGINE_HOST` says otherwise, so on a single host only the reverse proxy reaches it. Allow the proxy through the firewall and nothing else:

<Tabs>
<TabItem value="ufw" label="Ubuntu / Debian" default>

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp      # Redirect to HTTPS, and Let's Encrypt validation
sudo ufw allow 443/tcp
sudo ufw enable
```

</TabItem>
<TabItem value="firewalld" label="RHEL / Fedora">

```bash
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload
```

</TabItem>
</Tabs>

:::warning[Docker bypasses ufw]
The Docker image listens on all interfaces of the container, and Docker opens a published port in the firewall itself. Publish it on the loopback address, as in `-p 127.0.0.1:3000:3000`. The [official Compose file](/docs/installation/docker) does so.
:::

The API is meant to be called by your own backend, not by browsers or mobile apps. If nothing outside your network calls it, do not expose `/v1/` at all. These paths do need to be public, if you use the feature:

| Path | Needed for |
|------|------------|
| `/accounts/new` and below, `/static/` | [Hosted authentication form](/docs/accounts/hosted-authentication) |
| `/oauth` | OAuth2 redirects, which open in the browser of the user |
| `/oauth/msg/notification`, `/oauth/msg/lifecycle` | Notifications from Microsoft Graph |
| `/open.gif`, `/redirect`, `/unsubscribe` | Open and click tracking, and unsubscribe links |
| `/mcp` and below, `/.well-known/oauth-*`, `/admin/mcp/authorize` | [AI agents](/docs/mcp) that connect from outside |

If only Microsoft needs to reach EmailEngine from outside, you can give it a hostname of its own. Set `notificationBaseUrl` through the [settings API](/docs/api/post-v-1-settings) to, for example, `https://webhooks.example.com`, and forward only `/oauth/msg/` on that hostname to EmailEngine. Everything else keeps using the Service URL.

### Outbound Connection Whitelist

If your firewall restricts outbound connections, allow the hosts in the following tables, on port 443. HTTP requests can also go through a [proxy](/docs/accounts/imap-smtp#using-a-different-proxy-for-http) instead.

**Every instance:**

| Host | Purpose |
|------|---------|
| `postalsys.com` | License validation and trials. A Developer plan or Starter key pauses the instance after 14 days without a successful check |
| `api.github.com` | Checks for new releases. Not needed with `EENGINE_UPDATE_CHECK_DISABLED=true` (since v2.76.0) |
| `sentry.emailengine.dev` | [Error reports](/docs/advanced/logging#error-reporting-sentry). Only while they are turned on without a DSN of your own. A trial license turns them on, and a Developer plan key always does |

**Google accounts:**

| Host | Purpose |
|------|---------|
| `oauth2.googleapis.com` | OAuth2 tokens |
| `www.googleapis.com` | User profile after sign-in, and Google Calendar |
| `gmail.googleapis.com` | Gmail API |
| `pubsub.googleapis.com` | Gmail push notifications |
| `people.googleapis.com`, `tasks.googleapis.com` | Google Contacts and Google Tasks |
| `iamcredentials.googleapis.com` | Service accounts with workload identity federation. The token endpoint in the credential configuration, usually `sts.googleapis.com`, is needed as well |

**Microsoft accounts:**

| Cloud | OAuth2 tokens | Microsoft Graph |
|-------|---------------|-----------------|
| Global | `login.microsoftonline.com` | `graph.microsoft.com` |
| US Government, GCC High | `login.microsoftonline.us` | `graph.microsoft.us` |
| US Government, DoD | `login.microsoftonline.us` | `dod-graph.microsoft.us` |
| China (21Vianet) | `login.chinacloudapi.cn` | `microsoftgraph.chinacloudapi.cn` |

**Optional features and other providers:**

| Host | Purpose |
|------|---------|
| Your mail servers | IMAP and SMTP, usually on ports 993, 465 and 587. For OAuth2 accounts without the API, these are `imap.gmail.com`, `smtp.gmail.com`, `outlook.office365.com` and `smtp.office365.com` |
| Your CalDAV and CardDAV servers | [Calendars and contacts](/docs/calendars-contacts/caldav-carddav) of IMAP accounts |
| Your webhook targets | Webhook delivery |
| `api.openai.com`, or the server you configured | [AI processing](/docs/receiving/ai-processing) |
| `oauth.mail.ru`, `o2.mail.ru` | Mail.ru OAuth2. The second one revokes grants (since v2.98.0) |
| `autoconfig.thunderbird.net`, and hosts under the domain of the email address | Detection of IMAP and SMTP settings |
| `acme-v02.api.letsencrypt.org` | [Certificates](/docs/deployment/tls-certificates) EmailEngine orders itself |
| `api.nodemailer.com` | [Delivery tests](/docs/sending/deliverability/email-authentication-testing) |
| Your identity provider | [Single sign-on](/docs/deployment/admin-authentication#single-sign-on-sso) for admins |

### Destinations EmailEngine Refuses to Reach

Webhooks and the detection of mail server settings connect to addresses that a caller supplies. `EENGINE_WEBHOOK_EGRESS_POLICY` keeps them away from your internal network:

| Value | Refused destinations |
|-------|----------------------|
| `link-local` (default) | Link-local addresses, where cloud providers serve instance metadata |
| `private` | Link-local, private (RFC 1918), loopback, carrier-grade NAT, and IPv6 unique-local addresses |
| `off` | None |

Set it to `private` if your webhook receivers have public addresses. EmailEngine checks the URL and then the address it really connects to, so a hostname that resolves to a refused address is refused too. Behind an outbound proxy, only the URL is checked. See [Webhook Delivery](/docs/configuration/environment-variables#webhook-delivery).

## Admin Interface {#admin-password-and-api-authentication}

Set the password, and add a passkey or a TOTP code, or put the admin interface behind single sign-on. [Admin Authentication](/docs/deployment/admin-authentication) describes all of them, along with the audit log.

### Admin Interface Access Control

`EENGINE_ADMIN_ACCESS_ADDRESSES` lists the addresses that may open `/admin`, as IP addresses and CIDR ranges:

```bash
# Office network and VPN
EENGINE_ADMIN_ACCESS_ADDRESSES=203.0.113.0/24,10.8.0.0/24
```

Anyone else gets a `403` page, and EmailEngine logs `Blocked access from unlisted IP address` with the address. API requests with an access token are not affected. The variable is read at startup, and **Configuration** > **Security** shows whether it is set, as **Admin IP restrictions**.

:::warning[Behind a reverse proxy]
The list is compared with the address in the `X-Forwarded-For` header. Set `EENGINE_API_PROXY_ADDRESSES` to your proxy. Without it, a client that reaches the port directly can put any address in that header and pass the check. See [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses).
:::

The proxy can enforce the same list, as a second layer. For Nginx, see [Restrict Access](/docs/deployment/nginx-proxy#restrict-access). For Caddy:

```text
emailengine.example.com {
    @blocked_admin {
        path /admin /admin/*
        not remote_ip 203.0.113.0/24 10.8.0.0/24
    }
    respond @blocked_admin 403

    reverse_proxy localhost:3000
}
```

## API Access

### Access Tokens

API requests need an access token. Leave **Require API authentication** under **Configuration** > **Security** checked: without it, everyone who can reach the port can use the API. Unchecking it, or starting a new instance with `EENGINE_REQUIRE_API_AUTH=false`, is meant for [local development](/docs/api-reference/access-tokens#disabling-authentication-development-only).

![The Access control card of the Security page, with Require API authentication, admin IP restrictions, device-bound sessions, OAuth2 token access and the access token audit log](/img/screenshots/security-access-control.png)

Issue one token per application, and limit it when you create it under **Integrations** > **Access Tokens**, with the [API](/docs/api/post-v-1-tokens), or with the [CLI](/docs/configuration/cli#issue-token):

| Limit | Effect |
|-------|--------|
| [Scope](/docs/api-reference/access-tokens#token-scopes) | The interfaces the token opens: the REST API, metrics, the SMTP server, the IMAP proxy, or the MCP endpoint. Avoid `*`, which opens all of them |
| Account | One account instead of all |
| [Permissions](/docs/api-reference/access-tokens#permissions) | What the token may do, such as only read messages |
| [Restrictions](/docs/api-reference/access-tokens#token-restrictions) | Client addresses, request rate, and how much the token may send |
| Expiry | When the token stops working |

A token is shown only once. EmailEngine stores its SHA-256 hash, so it cannot be read back from the database. To see what tokens are used for, turn on the **Access token audit log** under **Configuration** > **Security**; see [Audit Log](/docs/api-reference/access-tokens#audit-log).

### Per-Token Rate Limiting

A token can be limited to a number of requests per time window:

```bash
curl -X POST https://emailengine.example.com/v1/tokens \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "description": "Rate-limited user token",
    "scopes": ["api"],
    "restrictions": {
      "rateLimit": {
        "maxRequests": 100,
        "timeWindow": 60
      }
    }
  }'
```

This allows 100 requests per 60 seconds. Requests over the limit get `429 Too Many Requests`; see [Rate Limiting](/docs/api-reference/access-tokens#rate-limiting) for the headers.

### Cross-Origin Requests

A browser cannot call the API from another website, because EmailEngine sends no CORS headers. `EENGINE_CORS_ORIGIN` lists the origins that may. Leave it unset if only your backend calls the API: a page that calls it has to carry an access token, and everyone who opens the page can read that token. See [CORS Configuration](/docs/configuration/environment-variables#cors-configuration).

### Scripts

Older webhook routes and AI filters can contain JavaScript functions. They run with the full rights of the EmailEngine process. Only the admin interface and tokens without restrictions can store them. Use the [event filter and JSON template](/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter) instead, which contain no code.

## Encryption

### Stored Credentials {#eengine_secret}

With `EENGINE_SECRET` set, EmailEngine encrypts passwords, OAuth2 tokens, client secrets, and the other credentials in Redis with AES-256-GCM. Generate the secret with `openssl rand -hex 32`, and:

- **Keep a copy outside the server.** Nothing can decrypt the credentials without it, and every account has to be connected again
- **Keep it out of files that others can read**, such as unit files and Compose files in a repository. systemd reads it from a [root-only file](/docs/deployment/systemd#3-write-the-environment-file), and `EENGINE_SECRET_FILE` reads it from a [mounted secret](/docs/configuration/environment-variables#loading-values-from-files) in Docker and Kubernetes
- **Encrypt what is already stored.** On an instance that ran without the secret, run `emailengine encrypt` after you set it

**Data encryption** under **Configuration** > **Security** shows whether the secret is in effect. [Secret Encryption](/docs/deployment/encryption) describes what is encrypted, and how to turn it on later or change the secret.

### HTTPS

Terminate HTTPS at the [reverse proxy](/docs/deployment/nginx-proxy). EmailEngine can also serve it directly with `EENGINE_API_TLS=true`, and picks or obtains the [certificate](/docs/deployment/tls-certificates) itself.

Set the **Service URL** to the `https://` address in both cases. EmailEngine then marks its session cookie `Secure` and sends `Strict-Transport-Security`.

### Connections to Mail Servers

Each account has its own [TLS settings](/docs/accounts/imap-smtp#ssltls-configuration). An account with `secure: false` has to upgrade the connection with STARTTLS before it logs in, unless you turn that off with `requireTLS: false` (since v2.84.2).

By default, EmailEngine accepts old TLS versions and ciphers, so that it can connect to old mail servers. If all of yours support TLS 1.2, raise the minimum:

```bash
EENGINE_TLS_MIN_VERSION=TLSv1.2
EENGINE_TLS_MIN_DH_SIZE=2048
```

Leave **Allow insecure email certificates** under **Configuration** > **Security** off. To connect to a server with a certificate from a private authority, add that authority with [`EENGINE_EXTRA_CA_CERTS`](/docs/configuration/environment-variables#additional-trusted-certificate-authorities) instead.

## Redis Security

Whoever can write to the Redis database controls EmailEngine. Keep Redis on the loopback address or a private network, and give it a password:

```text
# redis.conf
bind 127.0.0.1 ::1
requirepass the-output-of-openssl-rand-hex-32
```

```bash
EENGINE_REDIS=redis://:the-output-of-openssl-rand-hex-32@127.0.0.1:6379/8
```

With Redis on another host, use TLS as well. Change the scheme to `rediss://`:

```text
# redis.conf
port 0
tls-port 6379
tls-cert-file /etc/redis/redis.crt
tls-key-file /etc/redis/redis.key
tls-ca-cert-file /etc/redis/ca.crt
```

```bash
EENGINE_REDIS=rediss://:the-output-of-openssl-rand-hex-32@redis.example.com:6379/8
```

If you use an ACL user, allow it all keys and channels. EmailEngine does not use `FLUSHDB`, `FLUSHALL` or `KEYS`, so you can deny those:

```text
ACL SETUSER emailengine on >password ~* &* +@all -flushdb -flushall -keys
```

## Security Headers

EmailEngine sends the browser security headers itself (since v2.79.9), so do not add them at the proxy:

| Responses | Headers |
|-----------|---------|
| Admin interface | A `Content-Security-Policy` that only runs scripts EmailEngine rendered itself, identified by a nonce. `X-Frame-Options: SAMEORIGIN`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`, `Cache-Control: no-store` |
| REST API, `/mcp`, `/metrics` | `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Cache-Control: no-store` |
| Hosted authentication form, unsubscribe and error pages | A policy that allows inline code and `https:` sources, so that your [branding](/docs/accounts/hosted-authentication) works. These pages can be embedded in your own application |
| All of them | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Permitted-Cross-Domain-Policies: none`, and `Strict-Transport-Security: max-age=31536000` once the Service URL is `https://` |

`EENGINE_CSP_MODE=report-only` reports violations of the policy in the browser console without blocking anything, and `off` removes the policy. Protection against framing stays on in every mode.

### CDNs That Rewrite the Page {#csp-and-html-rewriting}

If a CDN changes the HTML of the admin interface, the browser can refuse its scripts, because they no longer carry the nonce. The page looks normal, but buttons do nothing, and the browser console shows `Executing inline script violates the following Content Security Policy directive`.

Turn off such optimizations for the hostname of EmailEngine. Cloudflare's Rocket Loader leaves the scripts alone since v2.80.1, because EmailEngine marks them with `data-cfasync="false"`. On earlier versions, turn it off under **Speed** > **Optimization**. `EENGINE_CSP_MODE=off` also helps, at the cost of the protection.

## Node.js Runtime

A vulnerability in Node.js affects EmailEngine as well. Where the fix comes from depends on the installation:

| Installation | Node.js comes from | To get a fix |
|--------------|--------------------|--------------|
| Binary | The executable | Upgrade EmailEngine |
| [Docker image](/docs/installation/docker) | The image | Upgrade to a newer image. Pulling the same version again changes nothing |
| [npm or source](/docs/installation/source) | The host | Upgrade Node.js on the host. Upgrading EmailEngine alone changes nothing |

To see which version an instance runs, read `node` in the response of [`GET /v1/stats`](/docs/api/get-v-1-stats).

### CVE-2026-111497 (Brotli decoder)

On 21 October 2026, Node.js fixed an out-of-bounds write in its Brotli decoder. Crafted compressed data can use it to run code. EmailEngine decompresses responses from servers it does not control, such as webhook targets and the hosts it asks for mail server settings, so treat an instance without the fix as exposed.

| Installation | Fixed in |
|--------------|----------|
| Binary | v2.87.0, which bundles Node.js 24.22.1 |
| Docker image | v2.87.0, which contains Node.js 24.22.2 |
| npm or source | Node.js 22.23.4, 24.22.1, or 26.12.1 on the host |

Node.js 20 gets no fix. EmailEngine v2.88.0 and earlier can run on it; if yours does, upgrade Node.js first and then EmailEngine, which needs at least 22.19 since v2.89.0.

## Security Checklist

### Before Going Live

- [ ] Admin password set, with a passkey, TOTP, or single sign-on
- [ ] `EENGINE_SECRET` set, and a copy stored outside the server
- [ ] API authentication left on
- [ ] Ports 3000 and 6379 not reachable from the internet
- [ ] HTTPS on the proxy, and the Service URL set to the `https://` address
- [ ] `EENGINE_API_PROXY_ADDRESSES` set to the proxy
- [ ] Access to `/admin` limited to known addresses
- [ ] Redis protected with a password
- [ ] A separate, limited token for each application
- [ ] The [login audit log](/docs/deployment/admin-authentication#audit-logging) collected and watched

### Regularly

- [ ] Update EmailEngine and Redis, and on npm and source installations also Node.js
- [ ] Test the restore of a Redis backup, together with `EENGINE_SECRET`
- [ ] Delete access tokens that are not used anymore. The **Access Tokens** page shows when each was last used
- [ ] Review the [token audit log](/docs/api-reference/access-tokens#audit-log) for denied requests

To report a vulnerability in EmailEngine, follow the [security policy](https://github.com/postalsys/emailengine/blob/master/SECURITY.md).

## See Also

- [Admin Authentication](/docs/deployment/admin-authentication) - Password, TOTP, passkeys, SSO, and the login audit log
- [Access Tokens](/docs/api-reference/access-tokens) - Scopes, permissions, restrictions, and the audit log
- [Secret Encryption](/docs/deployment/encryption) - Turning on and changing `EENGINE_SECRET`
- [Compliance and Data Handling](/docs/deployment/compliance) - What is stored, and what a vendor review asks for
- [Nginx Reverse Proxy](/docs/deployment/nginx-proxy) - HTTPS in front of EmailEngine
