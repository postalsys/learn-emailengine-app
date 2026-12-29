---
title: Account Troubleshooting
sidebar_position: 13
description: Find out why an account does not connect, authenticate or sync, by its state, its provider or the error message
---

# Account Troubleshooting

This page is about a single account that does not connect, authenticate or sync. For problems of the whole instance, such as webhooks that do not arrive, see [Troubleshooting EmailEngine](/docs/troubleshooting).

## Where to Look First

Read the account:

```bash
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

| Field | What it tells |
|-------|---------------|
| `state` | What the account is doing, see [Account states](/docs/accounts/managing-accounts#account-states) and the sections below |
| `lastError` | The last error: `response` is the text from the server or the provider, `serverResponseCode` its code. `null` while the account is connected |
| `syncTime` | Time of the last sync (IMAP accounts) |
| `authFailureDisabledAt` | When EmailEngine switched syncing off after repeated authentication failures, otherwise `null` |
| `smtpStatus` | Result of the last delivery over SMTP |

The admin interface shows the same on the account page, with the last error at the top.

### The Account Log

If the error does not explain itself, record what EmailEngine and the server say to each other. Turn the log on for the account, repeat the problem, and read the log:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"logs": true}'

curl https://emailengine.example.com/v1/logs/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

In the admin interface, **Enable logging** and **Download stored logs** are in the menu with the three dots on the account page. See [Per-account logs](/docs/advanced/logging#per-account-logs) for the format and the retention.

## Problems by State

### authenticationError {#state-authenticationerror}

The server or the provider rejected the credentials.

**An account with a password:**

- The password was changed or mistyped, or the username is wrong. Some servers want the full address, others only the part before the "@"
- The provider wants an [app password](/docs/accounts/imap-smtp#app-passwords) instead of the regular one. `GET /v1/autoconfig` [tells which](/docs/accounts/imap-smtp#app-password-requirements)
- The mailbox is hosted by Microsoft, which accepts no password over IMAP. Use [OAuth2](./microsoft-365/outlook-365)

Store the right password. The account reconnects by itself, also when it was already [switched off](#state-unset):

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "auth": {
        "user": "user@example.com",
        "pass": "correct-password"
      }
    },
    "smtp": {
      "partial": true,
      "auth": {
        "user": "user@example.com",
        "pass": "correct-password"
      }
    }
  }'
```

**An OAuth2 account:**

- If only this account fails, its grant is gone: the user revoked it, changed the password, or a policy of the organization ended it. `lastError.response` then usually mentions `invalid_grant`. Have the user [authorize the account again](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account)
- If every account of the same OAuth2 app fails, the app is the problem, for example an [expired Microsoft client secret](/docs/accounts/oauth2-token-management#client-secret-expiry). Open the app under **Integrations** > **OAuth2 Apps**. An app whose credentials the provider rejects has a **Failing** badge and shows the provider's message. **Verify setup** [checks it step by step](/docs/accounts/oauth2-setup#verifying-the-app-setup)

[Token Refresh Fails](/docs/troubleshooting#token-refresh-fails) lists more causes, and [Token Lifetime](/docs/accounts/oauth2-token-management#token-lifetime) says what ends a grant at each provider.

### connectError {#state-connecterror}

The server could not be reached, or could not serve the login. EmailEngine keeps retrying, so the account recovers by itself once the cause is gone. `lastError.serverResponseCode` narrows it down:

| Error | Likely cause |
|-------|--------------|
| `ENOTFOUND`, `EAI_AGAIN` | The host name is wrong, or DNS does not work on the EmailEngine server |
| `ECONNREFUSED` | Wrong port, or the server is down |
| `CONNECT_TIMEOUT` | A firewall drops the connection, or the port is wrong |
| `GREETING_TIMEOUT`, `ERR_SSL_WRONG_VERSION_NUMBER` | `secure` does not match the port: `false` on a port that expects TLS from the start, or `true` on one that does not. See [Port and Security Options](./imap-smtp#port-and-security-options) |
| `ClosedAfterConnectText`, `ClosedAfterConnectTLS` | The server closed the connection before the login. `secure` does not match the port, or the server does not accept connections from this address |
| A certificate error | See [Certificate Errors](#certificate-errors) |
| `Server does not support STARTTLS` | See [STARTTLS Not Available](#starttls-not-available) |

Test the connection from the EmailEngine server, or from inside its container:

```bash
# IMAP, with TLS from the start
openssl s_client -connect imap.example.com:993 -crlf

# SMTP, with STARTTLS
openssl s_client -connect smtp.example.com:587 -starttls smtp -crlf
```

A connection that gets no answer is blocked on the way. Some hosting providers block outgoing SMTP ports. If the test works and EmailEngine does not connect, check the [proxy](./imap-smtp#proxy-configuration) and [local address](/docs/configuration/local-addresses) settings.

An IMAP server can also refuse a login for a reason of its own rather than because of the credentials. Since v2.80.1 such a login is a `connectError` too: a `NO` with the response code `[UNAVAILABLE]`, `[SERVERBUG]`, `[INUSE]` or `[LIMIT]`, or `User is authenticated but not connected.` from Exchange Online. Check the provider's status page, and for Exchange Online also [whether IMAP is enabled](#imap-not-enabled).

### connecting {#state-connecting}

A reconnect takes seconds. The first connection takes longer, because the folders are listed and the first sync starts. If the account is still `connecting` after several minutes, read the [account log](#the-account-log) to see which command the server has not answered, and request a [reconnect](/docs/accounts/managing-accounts#reconnecting-accounts).

### unset {#state-unset}

The account is not syncing. The [account object](/docs/api/get-v-1-account-account) says why:

| `imap.disabled` | `authFailureDisabledAt` | Cause | What to do |
| --- | --- | --- | --- |
| absent or `false` | `null` | The account has no IMAP or OAuth2 settings. It is a [send-only account](./imap-smtp#send-only-accounts), or its setup was not finished | Nothing, or finish the setup |
| `true` | `null` | The operator switched syncing off | [Set `imap.disabled` to `false`](/docs/accounts/managing-accounts#enable-account) |
| `true` | a time | EmailEngine switched syncing off after three days of authentication failures | Fix the credentials as for [`authenticationError`](#state-authenticationerror), or press **Resume syncing** on the account page to try the stored ones again |

A [reconnect](/docs/accounts/managing-accounts#reconnecting-accounts) does not help in the last case. It answers `{"reconnect": false}`. See [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) for everything that turns syncing back on.

### disconnected {#state-disconnected}

The connection dropped and EmailEngine is about to retry. An account that returns to this state again and again has a server that keeps closing the session. See [The Account Reconnects Every Few Minutes](#idle-timeout-issues) and [Too Many Connections](#too-many-connections).

### paused {#state-paused}

Either a [flush](/docs/accounts/managing-accounts#flushing-accounts) is running, and the account reconnects a few seconds after it finishes, or the account was [paused](/docs/accounts/managing-accounts#pausing-accounts) on the server (since v2.100.0), for example because it came with an [import](/docs/deployment/moving-servers).

`emailengine accounts paused` lists the second kind, and `emailengine accounts start --account user123` starts one. If the account is not in that list and stays `paused`, request a [reconnect](/docs/accounts/managing-accounts#reconnecting-accounts).

### Not Connected: Over the Account Limit

A [limited license](/docs/licensing#limited-licenses-developer-plan-and-starter) (Developer plan or Starter) connects a limited number of accounts, the oldest first. The others are kept but not connected. Their page shows "Not connected: over the account limit", and API requests for them fail with the code `EAccountLimit`. Delete accounts you do not need, or upgrade the plan.

## Problems by Provider

### Gmail

**The password is refused.** Google accepts no account password over IMAP. The error reads "Please log in via your web browser" or "Invalid credentials". Create an [app password](https://support.google.com/accounts/answer/185833), which needs 2-Step Verification, or use [OAuth2](./gmail/gmail-imap).

**Connections fail from time to time.** Google allows 15 IMAP connections per account at a time, and about 2500 MB of downloads and 500 MB of uploads per day over IMAP. Use fewer [sub-connections](/docs/accounts/managing-accounts#enable-sub-connections), or the [Gmail API](./gmail/gmail-api).

**Google does not approve the application.** If the verification fails because `https://mail.google.com/` is too broad, switch to the [Gmail API](./gmail/gmail-api), which works with [narrower scopes](./gmail/gmail-api-scopes). An application used only inside your own Workspace organization can be **Internal**, and needs no verification. See [Google Verification and Security Assessment](./gmail/google-verification).

### Outlook and Microsoft 365

#### IMAP Not Enabled

Exchange Online answers the login with `User is authenticated but not connected.` when IMAP is disabled for the mailbox. The account reports it as `connectError`, because the credentials were accepted.

1. In the [Microsoft 365 admin center](https://admin.microsoft.com/), open **Users** > **Active users** and select the user
2. On the **Mail** tab, open **Manage email apps**
3. Check **IMAP** and **Authenticated SMTP**, and save. The change can take up to half an hour

An application with the **MS Graph API** connection does not need IMAP.

#### Admin Approval Is Required

The consent screen says "Need admin approval" when the organization does not let its users grant access themselves. An administrator can approve the application for everybody in the Microsoft Entra admin center: **App registrations** > your app > **API permissions** > **Grant admin consent**.

#### Shared Mailbox Is Not Accessible

The sign-in succeeds, but the mailbox cannot be opened. The user who signed in needs **Read and manage (Full Access)** on the shared mailbox. Set it in the Exchange admin center under **Recipients** > **Mailboxes** > the shared mailbox > **Delegation**, and allow up to half an hour for it to apply. See [Shared Mailboxes](/docs/accounts/microsoft-365/shared-mailboxes).

### 163.com, 126.com and Other Coremail Servers

Upgrade to v2.99.0 or later if new messages are reported late. Coremail servers without IDLE need to be polled in their own way, and before v2.99.0 EmailEngine did that only for 163.com. See [Coremail Servers](./imap-smtp#coremail-servers). NetEase mailboxes also want an authorization code (客户端授权码) instead of the password.

### Feishu Mail and Lark Mail

Upgrade to v2.96.0 or later if new messages are reported late. These servers often keep a connection open without announcing new messages on it, and since that version EmailEngine [checks for this](#new-messages-stop-arriving-while-the-account-shows-connected) by default.

## Connection Problems

### Server Settings Not Detected

**Symptoms:** `GET /v1/autoconfig` answers `{"imap": false, "smtp": false, "_source": "unknown"}`, or the hosted authentication form says "We couldn't find the mail server settings" and asks for them.

**Common causes:**

- The domain is on hosted Exchange, whose autodiscovery answers only an authenticated request. The GET never carries a password, so it cannot resolve such a domain. Use `POST /v1/autoconfig` with the password in `auth.pass`; the hosted form already sends the password the user typed
- The domain publishes no SRV records, autoconfig document or autodiscovery endpoint, and no mail server answered the connection probe on ports 993 and 465 with a certificate valid for its name
- The [`EENGINE_WEBHOOK_EGRESS_POLICY`](/docs/configuration/environment-variables) policy blocks the address an autodiscovery host resolves to

**Solution:** Enter the server settings by hand, or ask the provider for them. See [Server Settings Auto-Detection](./imap-smtp#server-settings-auto-detection) for the lookup order and the `_source` values.

### Too Many Connections {#too-many-connections}

**Symptoms:** The server refuses a login with a message such as "Maximum number of connections reached" or "Too many simultaneous connections".

The provider limits how many IMAP connections a mailbox may have open. EmailEngine uses one for syncing, one more while it handles commands, one for each sub-connection, and one for each [IMAP proxy](/docs/receiving/imap-proxy-server) session. Mail programs on the user's own devices count too.

**Solution:** Remove the sub-connections of the account:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"subconnections": []}'
```

### Certificate Errors

**Symptoms:** The error mentions the certificate, for example `CERT_HAS_EXPIRED`, `DEPTH_ZERO_SELF_SIGNED_CERT` or "Hostname/IP does not match certificate's altnames".

- **The name does not match.** Use the host name that the certificate was issued for. A server is often reachable under several names
- **The certificate has expired.** Only the owner of the server can fix it
- **The certificate is self-signed, or issued by a private CA.** See [Self-Signed Certificates](./imap-smtp#self-signed-certificates)

### STARTTLS Not Available

**Error Message:** `Server does not support STARTTLS` (IMAP, the account is in the `connectError` state) or an `ETLS` delivery error such as `Error upgrading connection with STARTTLS` (SMTP)

**What it means:** The account connects with `secure: false`, and the server did not offer STARTTLS or the upgrade failed. Since v2.84.2 EmailEngine requires the upgrade on such connections and does not continue in cleartext. An account that connected to a server without TLS before the upgrade fails after it.

**Solution:**

1. Check whether the server offers TLS on another port. Most servers do: IMAP on port 993 and SMTP on port 465 with `secure: true`, which avoids STARTTLS altogether
2. Check that nothing between EmailEngine and the server removes STARTTLS from the server's greeting. Some firewalls and antivirus proxies do; that is the attack the requirement exists to stop
3. If the server is on a trusted network and has no TLS at all, opt the account out:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "requireTLS": false
    }
  }'
```

Use `smtp` in place of `imap` for the SMTP connection. See [STARTTLS](./imap-smtp#starttls) for what the setting does.

### New Messages Stop Arriving While the Account Shows connected

**Symptoms:**

- The account stays `connected` and `lastError` is empty
- Messages in other folders are picked up by the periodic sync, but new messages in the main mailbox (usually INBOX) produce no `messageNew` webhooks
- A reconnect brings everything through at once

**Cause:** The server keeps the connection open and answers on it, but stops announcing changes in the selected mailbox. EmailEngine learns about new messages in the main mailbox only from that connection, so nothing looks wrong.

**Solution:** EmailEngine can check for this. When the main mailbox has been quiet for a while, it asks the server for the mailbox status over a second connection. If the server has messages that the first connection does not know of, on two checks in a row, the first connection is closed and set up again. Nothing is indexed again.

The check runs by default, after 5 quiet minutes, on servers that are known to need it: Feishu Mail and Lark Mail since v2.96.0, and Coremail servers without IDLE since v2.99.0. To turn it on for every account, set [`EENGINE_IMAP_STALE_CHECK_INTERVAL`](/docs/configuration/environment-variables#stale-main-mailbox-check) to the length of the quiet period (since v2.82.0):

```bash
EENGINE_IMAP_STALE_CHECK_INTERVAL=1h
```

A value applies to every server, the ones above included, and `0` turns the check off everywhere.

### The Account Reconnects Every Few Minutes {#idle-timeout-issues}

**Symptoms:** The connection drops at roughly the same interval each time, without an error from the server.

**Cause:** The server, or a proxy, load balancer or firewall in front of it, closes connections that have been idle for longer than its timeout. The IMAP standard asks for at least 30 minutes, and some allow much less.

**Solution:** Usually none is needed. No message is lost, and since v2.86.0 EmailEngine learns from such drops how often it has to restart IDLE. The log then says `Learned an IDLE restart interval for the account`. If the drops go on, set the [IDLE restart interval](./imap-smtp#idle-restart-interval) of the account below the timeout of the server.

A few servers end every session after a fixed time, whatever happens on it. No interval prevents that. If the connection closes within seconds after the login, the server refuses it for another reason, and only the provider can tell which.

## OAuth2 Problems

### Redirect URL Does Not Match {#redirect_uri_mismatch-error}

**Symptoms:** Google shows `Error 400: redirect_uri_mismatch`, Microsoft shows `AADSTS50011`.

The **Redirect URL** on the page of the app under **Integrations** > **OAuth2 Apps** and the one registered at the provider have to be the same, character by character: `http` or `https`, the port, the letter case and a trailing slash all count. At the provider it is one of the **Authorized redirect URIs** of the client (Google Auth Platform > **Clients**), or on the **Authentication** page of the Microsoft Entra app registration.

For example, `https://ee.example.com/oauth` and `https://ee.example.com:3000/oauth` do not match.

### Insufficient Permissions

**Symptoms:** Requests fail with HTTP 403, `insufficient_scope` or `Insufficient Permission`, although the account is connected.

The grant lacks a scope. The page of the app lists every scope it requests in the **Access and scopes** card.

1. Add the missing scopes at the provider: on the **Data Access** page of the Google Auth Platform, or under **API permissions** of the Microsoft Entra app registration
2. Check that the app in EmailEngine requests them, see [OAuth2 Scopes](/docs/accounts/oauth2-setup#oauth2-scopes)
3. Have the users [authorize again](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account). An existing grant does not gain scopes by itself

### Push Notifications Do Not Arrive

Changes of a Gmail API or Microsoft Graph account that arrive minutes late usually mean that its push subscription does not work and EmailEngine relies on its periodic check. A Microsoft Graph account describes the subscription in `outlookSubscription` in the account object, and a Gmail API account in [`gmailWatch`](/docs/accounts/gmail/gmail-pubsub#watch-state).

## Getting Help

When you [contact support](/docs/support), include:

- the EmailEngine version, from the **Software versions** panel on the dashboard or `emailengine --version`
- the state and `lastError` of the account
- the provider, and how the account connects: IMAP and SMTP with a password, OAuth2 over IMAP, the Gmail API or Microsoft Graph
- the [account log](#the-account-log) from the time of the problem

## See Also

- [Managing accounts](/docs/accounts/managing-accounts) - Reconnecting, re-enabling, and rotating credentials
- [Account types](/docs/accounts) - Whether a different backend avoids the problem entirely
- [Logging](/docs/advanced/logging) - Turning up detail on one account or on the whole server
- [Troubleshooting](/docs/troubleshooting) - Problems that are not account-specific
- [Support](/docs/support) - What to send when you ask for help
