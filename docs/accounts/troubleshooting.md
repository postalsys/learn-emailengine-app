---
title: Account Troubleshooting
sidebar_position: 13
description: Diagnosing connection, authentication, and sync failures on connected accounts
---

# Account Troubleshooting

This guide covers common issues when working with email accounts in EmailEngine and how to resolve them.

## Quick Diagnostics

### Check Account Status

First, check the account's current state using the [Get Account API endpoint](/docs/api/get-v-1-account-account):

```bash
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Look for:
- `state`: Current account state, one of the states listed under [Account states](/docs/accounts/managing-accounts#account-states)
- `lastError`: The last error, with the provider's rejection in `lastError.response`
- `syncTime`: Last successful sync (IMAP accounts)
- `authFailureDisabledAt`: Set when EmailEngine itself switched syncing off after repeated authentication failures, `null` otherwise (since v2.79.4)
- `imap.disabled`: `true` when syncing is off, whether the operator or the safety net turned it off

### Check EmailEngine Logs

EmailEngine logs contain detailed error information:

```bash
# If running with systemd
journalctl -u emailengine -f

# If running with Docker
docker logs -f emailengine

# If running manually (logs go to stdout)
# EmailEngine uses pino for JSON logging to stdout
```

## Common Account States and Solutions

### State: authenticationError

**What it means:** Invalid or expired credentials.

#### For IMAP/SMTP Accounts

**Common Causes:**

1. **Incorrect password**
   - Password was changed on the email provider
   - Typo in password
   - Wrong username

   **Solution:**
   ```bash
   curl -X PUT https://emailengine.example.com/v1/account/user123 \
     -H "Authorization: Bearer YOUR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "imap": { "partial": true, "disabled": false, "auth": { "user": "user@example.com", "pass": "correct-password" } },
       "smtp": { "partial": true, "auth": { "user": "user@example.com", "pass": "correct-password" } }
     }'

   # Then reconnect using the Reconnect Account API endpoint
   curl -X PUT https://emailengine.example.com/v1/account/user123/reconnect \
     -H "Authorization: Bearer YOUR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"reconnect": true}'
   ```

   `"disabled": false` matters when the failures have been going on for more than three days: by then EmailEngine has [switched syncing off](#state-unset). In v2.79.5 a partial update that changes `imap.auth` lifts the switch-off on its own, but in v2.79.4 it does not, and the explicit flag is harmless in either case.

2. **App password required but not used**
   - Gmail: Account passwords completely disabled, app-specific passwords required for all accounts
   - Yahoo, iCloud: App-specific passwords required if 2FA is enabled

   **Solution:**
   - Generate app-specific password from provider
   - Update account with app password instead of main password
   - [Gmail app passwords](https://myaccount.google.com/apppasswords) (requires 2FA enabled)
   - [Yahoo app passwords](https://login.yahoo.com/account/security)
   - [iCloud app passwords](https://appleid.apple.com/)

3. **Password authentication disabled (Gmail)**
   - Gmail has completely disabled account password authentication for all accounts
   - The "Less secure app access" feature is no longer available

   **Solution:**
   - Use app-specific passwords (requires 2FA): [Gmail app passwords](https://myaccount.google.com/apppasswords)
   - Or switch to OAuth2: [Gmail OAuth2 guide](./gmail/gmail-imap)

4. **IMAP/SMTP disabled (Microsoft 365)**
   - Admin may have disabled IMAP/SMTP protocols

   **Solution:**
   - Enable in the [Microsoft 365 admin center](https://admin.microsoft.com/): **Users** > **Active users**, select the user, then **Mail** > **Manage email apps**
   - Enable IMAP and Authenticated SMTP
   - Or use MS Graph API: [Outlook setup guide](./microsoft-365/outlook-365)

#### For OAuth2 Accounts

**Common Causes:**

1. **Access token expired and refresh failed**
   - Refresh token may be invalid
   - OAuth2 app credentials changed
   - User revoked access

   **Solution:**
   - Have user re-authenticate via hosted authentication form
   - Generate new authentication form URL:
   ```bash
   curl -X POST https://emailengine.example.com/v1/authentication/form \
     -H "Authorization: Bearer YOUR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "account": "user123",
       "email": "user@gmail.com",
       "redirectUrl": "https://myapp.com/settings"
     }'
   ```

2. **OAuth2 app misconfigured**
   - Client ID or secret incorrect
   - Redirect URL mismatch
   - Required scopes not configured

   **Solution:**
   - Open the app under **Integrations** > **OAuth2 Apps**. An app whose credentials the provider has rejected is badged **Failing** and carries the provider's message at the top of its page
   - Press **Verify setup** on the app page, or call [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify), to walk the authentication chain step by step. See [Verifying the app setup](/docs/accounts/oauth2-setup#verifying-the-app-setup)
   - Check the client ID, secret and redirect URL against the Google Cloud console or the app registration in the Microsoft Entra admin center
   - [Gmail OAuth2 setup guide](./gmail/gmail-imap)
   - [Outlook OAuth2 setup guide](./microsoft-365/outlook-365)

3. **Insufficient permissions**
   - Account doesn't have required scopes
   - For shared mailboxes: user doesn't have access

   **Solution:**
   - Update OAuth2 app scopes
   - Have user re-authenticate to grant new scopes
   - For shared mailboxes: verify user has permissions in Microsoft 365 admin

### State: connectError

**What it means:** Cannot reach the mail server.

**Common Causes:**

1. **Incorrect host or port**
   ```bash
   # Check current settings
   curl https://emailengine.example.com/v1/account/user123 \
     -H "Authorization: Bearer YOUR_TOKEN" | jq '.imap'
   ```

   **Solution:**
   - Verify IMAP/SMTP settings with provider documentation
   - Common Gmail settings: [Gmail IMAP](https://support.google.com/mail/answer/7126229)
   - Common Outlook settings: [Outlook IMAP](https://support.microsoft.com/en-us/office/pop-imap-and-smtp-settings-8361e398-8af4-4e97-b147-6c6c4ac95353)

2. **Firewall blocking connections**
   - EmailEngine server firewall blocks outbound connections
   - Corporate firewall blocks email ports

   **Solution:**
   ```bash
   # Test connectivity from EmailEngine server
   telnet imap.gmail.com 993
   telnet smtp.gmail.com 587
   ```

   If connection fails, check firewall rules:
   ```bash
   # Allow outbound connections to IMAP/SMTP ports
   iptables -A OUTPUT -p tcp --dport 993 -j ACCEPT  # IMAP SSL
   iptables -A OUTPUT -p tcp --dport 587 -j ACCEPT  # SMTP STARTTLS
   iptables -A OUTPUT -p tcp --dport 465 -j ACCEPT  # SMTP SSL
   ```

3. **DNS resolution failure**
   - Cannot resolve mail server hostname

   **Solution:**
   ```bash
   # Test DNS resolution
   nslookup imap.gmail.com
   dig imap.gmail.com
   ```

   If DNS fails:
   - Check `/etc/resolv.conf`
   - Verify network configuration
   - Try different DNS server (e.g., 8.8.8.8)

4. **Server is down or unreachable**
   - Mail provider having outage
   - Server maintenance

   **Solution:**
   - Check provider status page
   - Wait and retry later
   - EmailEngine will automatically retry

5. **The server accepted the connection but could not serve the login**
   - An IMAP server can answer `NO` to a login for a reason that is its own rather than the credential's. Since v2.80.1 EmailEngine reports such a login as `connectError`, not `authenticationError`: a `NO` carrying the RFC 5530 response code `[UNAVAILABLE]`, `[SERVERBUG]`, `[INUSE]` or `[LIMIT]`, and Exchange Online's codeless `User is authenticated but not connected.`, which is its front end failing to reach the mailbox behind an accepted token
   - The account sends one [`connectError`](/docs/webhooks/connecterror) webhook carrying the server's text, keeps reconnecting on the normal schedule, and does not report `authenticationSuccess` when the login goes through again. A repeated identical failure is announced once rather than on every retry
   - For Exchange Online the same text is also the permanent answer when IMAP is disabled for the mailbox, see [IMAP Not Enabled](#imap-not-enabled)

   **Solution:**
   - Check `lastError.response` for the server's text, then the provider's status page
   - If it persists on an Exchange Online mailbox, check that IMAP is enabled for it

### State: connecting

**What it means:** Connection in progress.

**Normal Behavior:**
- A reconnect passes through this state in seconds
- The first connection takes longer, because the folder list is fetched and the initial sync starts

**If Stuck:**

1. **Check logs** for what's happening:
   ```bash
   journalctl -u emailengine -f | grep user123
   ```

2. **Possible issues:**
   - Slow server response
   - Large mailbox syncing
   - Network latency

3. **Wait** a few minutes before intervening

4. **If stuck >5 minutes:**
   ```bash
   # Trigger reconnection
   curl -X PUT https://emailengine.example.com/v1/account/user123/reconnect \
     -H "Authorization: Bearer YOUR_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"reconnect": true}'
   ```

### State: unset

**What it means:** The account is not syncing. Either no IMAP or OAuth2 configuration is set, or syncing was switched off: by the operator through `imap.disabled`, or by EmailEngine itself after repeated authentication failures.

**Tell the cases apart** with the [account object](/docs/api/get-v-1-account-account):

| `imap.disabled` | `authFailureDisabledAt` | Cause |
| --- | --- | --- |
| `false` or absent | `null` | No credentials yet. Typically an account created through the hosted authentication form whose user has not completed the OAuth2 consent |
| `true` | `null` | The operator switched syncing off (a send-only account). A password account switched off by a release older than v2.79.4 also looks like this, since the timestamp did not exist yet; `lastError` then records the authentication failures behind it |
| `true` | a timestamp | EmailEngine switched syncing off after the account had failed authentication for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default. `lastError` holds the provider's last rejection |

**No credentials yet:**
- The user needs to open the authentication form URL and complete the consent
- If they say they did: check the redirect URL, confirm the OAuth2 app is enabled, look at the app's page for a recorded error, and generate a fresh form URL

**Switched off by the operator:**
- Set `imap.disabled` to `false`, as in the reconnect example under [disconnected](#state-disconnected)

**Switched off after authentication failures** (since v2.79.4 the account page shows a "Syncing was switched off" alert with the time, and the accounts list badges it "Syncing switched off"):
- Fix the credentials first. A re-authorization through the hosted authentication form or the account page's **Re-authenticate** button lifts the disable and reconnects the account; so does a `PUT /v1/account/{account}` that carries new OAuth2 tokens, replaces the whole `imap` object, or sets `"disabled": false`. In v2.79.5 a partial update of `imap.auth` lifts it too, and saving the account's edit form with new IMAP credentials does the same
- Or press **Resume syncing** on the account page to retry with the stored credentials. This is the only admin path for a Gmail API or MS Graph account, whose edit page has no IMAP settings
- A shared mailbox that borrows another account's token is not switched off in v2.79.5; fix the account that owns the credential and the shared mailboxes come back with it
- `PUT /v1/account/{account}/reconnect` does not help here: it answers `{"reconnect": false}` and changes nothing, because the connection setup checks the flag before dialing out

The full list of what lifts the disable, and the version history behind it, is in [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

### State: disconnected

**What it means:** The connection dropped and EmailEngine is retrying with backoff. This is transient; an account that stays here is usually one whose server keeps closing the session, so check `lastError` and the [per-account log](#emailengine-logs).

A disabled account does not report `disconnected`; it reports `unset` (above). To re-enable one the operator switched off:

```bash
# Re-enable the account
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "imap": { "partial": true, "disabled": false } }'

# Then reconnect
curl -X PUT https://emailengine.example.com/v1/account/user123/reconnect \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reconnect": true}'
```

### State: paused

**What it means:** Syncing was paused through the API and no connection is maintained. EmailEngine pauses an account while [`PUT /v1/account/{account}/flush`](/docs/api/put-v-1-account-account-flush) clears its stored mailbox data, and reconnects it when the flush completes. An account that stays `paused` after a flush has finished can be brought back with a [reconnect](/docs/api/put-v-1-account-account-reconnect).

## Provider-Specific Issues

### Gmail Issues

#### Account Password Authentication No Longer Supported

**Error Message:** "Please log in via your web browser" or "Invalid credentials"

:::danger[Gmail Account Passwords Disabled]
Gmail has completely disabled account password authentication. The "Less secure app access" feature is no longer available. You **must** use app passwords or OAuth2.
:::

**Solution:**
1. **App Passwords (for testing):** Generate an [app-specific password](https://support.google.com/accounts/answer/185833) (requires 2FA enabled)
2. **OAuth2 (recommended for production):** Follow the [Gmail OAuth2 guide](./gmail/gmail-imap)

#### Rate Limits

**Symptoms:**
- Intermittent connection failures
- Slow syncing
- Temporary authentication errors

**Gmail Limits:**
- 15 concurrent IMAP connections
- 2500 MB download/day
- 500 MB upload/day

**Solution:**
- Reduce sub-connections
- Implement path filtering
- Consider Gmail API for high-volume: [Gmail API guide](./gmail/gmail-api)
- Spread operations over time

#### OAuth2 Scope Too Wide (Public Apps)

**Error:** Google rejects your OAuth2 app verification

**Reason:** `https://mail.google.com/` scope too broad

**Solution:**
- Use narrower scopes if possible
- Justify why IMAP access is needed
- Consider Internal app (organization only)
- Consider app passwords as alternative

### Outlook/Microsoft 365 Issues

#### IMAP Not Enabled

**Error Message:** `User is authenticated but not connected.` Exchange Online answers the login with that text, without a response code, when IMAP is disabled for the mailbox. Since v2.80.1 the account reports it as `connectError` rather than `authenticationError`, because the credential was accepted.

**Solution:**
1. Go to [Microsoft 365 admin center](https://admin.microsoft.com/)
2. Users > Active users > Select user
3. Mail tab > Manage email apps
4. Enable IMAP
5. Wait 15-30 minutes for changes to propagate

#### OAuth2 redirect_uri Mismatch

**Error Code:** AADSTS50011

**Solution:**
1. Check the redirect URI in the app registration in the Microsoft Entra admin center (**App registrations** > your app > **Authentication**)
2. It must match the **Redirect URL** of the app in EmailEngine exactly
3. Check for:
   - http vs https
   - Trailing slashes
   - Port numbers
   - Case sensitivity

#### Admin Consent Required

**Error Message:** Need admin approval

**Solution:**
- Organization admin must grant consent
- Or admin can pre-approve app for all users
- In the Microsoft Entra admin center: **App registrations** > your app > **API permissions** > **Grant admin consent for** your organization

#### Shared Mailbox Access Denied

**Symptoms:**
- Authentication succeeds but cannot access mailbox
- "Mailbox not found" error

**Solution:**
1. Verify user has "Full Access" permission to shared mailbox
2. In the Exchange admin center:
   - **Recipients** > **Mailboxes**, select the shared mailbox
   - On the **Delegation** tab, edit **Read and manage (Full Access)**
   - Add the user
3. Wait 15-30 minutes for permissions to propagate

### Yahoo/AOL/Verizon Issues

#### App Password Required

**Error Message:** "Invalid credentials"

**Cause:** 2FA enabled, app password needed

**Solution:**
1. Generate app password:
   - Yahoo: [Account Security](https://login.yahoo.com/account/security)
   - AOL: Account Security settings
2. Use app password instead of main password
3. Update account in EmailEngine

### iCloud Issues

#### App-Specific Password Required

**Error Message:** "Invalid credentials"

**Solution:**
1. Generate app-specific password:
   - Visit [appleid.apple.com](https://appleid.apple.com/)
   - Sign in > Security > App-Specific Passwords
   - Generate password
2. Use app-specific password in EmailEngine

#### Two-Factor Authentication Must Be Enabled

iCloud requires 2FA enabled to generate app-specific passwords.

**Solution:**
1. Enable 2FA on Apple ID
2. Then generate app-specific password

## Webhook Issues

Webhooks that do not arrive, or arrive late, are a problem of the instance rather than of one account: see [Webhooks Not Delivered](/docs/troubleshooting#webhooks-not-delivered) and [Webhooks Delayed](/docs/troubleshooting#webhooks-delayed) on the general troubleshooting page. The one account-level check is the push subscription of an API account: a Microsoft Graph account carries `outlookSubscription` in its account object, and a Gmail API account reports its watch as `gmailWatch`, with the state of the Pub/Sub application itself in [`GET /v1/pubsub/status`](/docs/api/get-v-1-pubsub-status). See [Watch state](/docs/accounts/gmail/gmail-pubsub#watch-state).

## Connection Issues

### Server Settings Not Detected

**Symptoms:** `GET /v1/autoconfig` answers `{"imap": false, "smtp": false, "_source": "unknown"}`, or the hosted authentication form says it could not detect the settings and asks the user for them.

**Common causes:**

- The domain is on hosted Exchange, whose autodiscovery answers only an authenticated request. The GET never carries a password, so it cannot resolve such a domain. Use `POST /v1/autoconfig` with the password in `auth.pass`; the hosted form already sends the password the user typed
- The domain publishes no SRV records, autoconfig document or autodiscovery endpoint, and no mail server answered the connection probe on ports 993 and 465 with a certificate valid for its name
- The [`EENGINE_WEBHOOK_EGRESS_POLICY`](/docs/configuration/environment-variables) policy blocks the address an autodiscovery host resolves to

**Solution:** Enter the server settings by hand, or ask the provider for them. See [Server Settings Auto-Detection](./imap-smtp#server-settings-auto-detection) for the lookup order and the `_source` values.

### Too Many Connections

**Error Message:** "Maximum number of connections reached"

**Cause:** Exceeding provider's concurrent connection limit

**Solution:**
```bash
# Check current subconnections
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  | jq '.subconnections'

# Reduce sub-connections
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "subconnections": [] }'
```

**Provider Limits:**
- Gmail allows 15 simultaneous IMAP connections per account
- Other providers publish their own limits; the account's sync connection, each sub-connection and every [IMAP proxy](/docs/receiving/imap-proxy-server) session all count against it

### SSL/TLS Certificate Errors

**Error Message:** "Certificate verification failed" or "CERT_HAS_EXPIRED"

**For Provider Servers:**

Usually indicates provider issue or misconfigured server.

**For Self-Hosted Servers:**

```bash
# Accept self-signed certificates (development only)
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "tls": {
        "rejectUnauthorized": false
      }
    }
  }'
```

:::warning[Security]
Only disable certificate verification for development/testing with self-signed certs. In production, use proper CA-signed certificates.
:::

### STARTTLS Not Available

**Error Message:** `Server does not support STARTTLS` (IMAP, the account is in the `connectError` state) or an `ETLS` delivery error such as `Error upgrading connection with STARTTLS` (SMTP)

**What it means:** The account connects with `secure: false`, and the server did not offer STARTTLS or the upgrade failed. Since v2.84.2 EmailEngine requires the upgrade on such connections and does not continue in cleartext. An account that connected to a server without TLS before the upgrade fails after it.

**Solution:**

1. Check whether the server offers TLS on another port. Most servers do: IMAP on port 993 and SMTP on port 465 with `secure: true`, which avoids STARTTLS altogether
2. Check that nothing between EmailEngine and the server removes STARTTLS from the server's greeting. Some firewalls and antivirus proxies do; that is the attack the requirement exists to stop
3. If the server is on a trusted network and has no TLS at all, opt the account out:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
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
- Messages in other folders are picked up by the periodic resync, but new messages in the main mailbox (usually INBOX) stop producing `messageNew` webhooks
- A reconnect brings everything through at once

**Cause:** A server keeps the primary connection alive, answering IDLE, NOOP and the periodic folder checks, while its view of the selected mailbox stops moving. EmailEngine learns about new messages in the main mailbox only from that connection, and the periodic resync deliberately leaves the selected mailbox alone, so a frozen session looks healthy.

**Solution:** Since v2.82.0 `EENGINE_IMAP_STALE_CHECK_INTERVAL` turns on a check for this. Set it to a duration, for example `1h`:

```bash
EENGINE_IMAP_STALE_CHECK_INTERVAL=1h
```

Once the next-UID counter the primary connection knows for the main mailbox has not moved for that long (with up to a quarter of the interval added as random jitter, so a fleet of accounts does not check at once), the periodic resync pass asks the server for the mailbox status over the command connection, and when the server's counter is ahead on two consecutive checks the primary connection is closed and reconnected. The pass runs every 15 minutes by default (`imap.resyncDelay` on the account). The check is off when the variable is unset. A reconnect it triggers costs one login and a fresh SELECT of the main mailbox; nothing is re-indexed.

### IDLE Timeout Issues

**Symptoms:**
- The account reconnects every few minutes, at roughly the same interval each time
- The logs show the connection closing while IDLE was running, with no `BYE` from the server

**Cause:** The server, or a proxy, load balancer or firewall in front of it, closes connections that have been idle for longer than its timeout. Some do this after a few minutes, well below the 30 minutes the IMAP standard asks for.

**Solution:** EmailEngine reconnects on its own and falls back to polling on servers without IDLE, so no messages are lost. To stop the reconnects, set the account's [IDLE restart interval](./imap-smtp.md#idle-restart-interval) below the server's timeout. For a connection that drops after about four and a half minutes:

```json
{
  "imap": {
    "partial": true,
    "maxIdleTime": 120000
  }
}
```

EmailEngine then restarts IDLE every two minutes, so the connection never looks idle. You can confirm the timeout first with a manual session (`openssl s_client -connect imap.example.com:993 -quiet`, then `LOGIN`, `SELECT INBOX` and `IDLE`) and note when the server closes it.

If the connection closes within seconds of logging in, before IDLE has had time to run, the problem is on the server side and a restart interval will not help; contact the provider.

## Performance Issues

A slow first sync and high memory or CPU use are covered under [Performance Issues](/docs/troubleshooting#performance-issues) on the general troubleshooting page, and sizing guidance is on [Performance Tuning](/docs/advanced/performance-tuning). The two levers that live on the account are `path`, which limits the folders that are indexed ([Configure path filtering](/docs/accounts/managing-accounts#configure-path-filtering)), and `subconnections`, each of which costs one more IMAP connection ([Enable sub-connections](/docs/accounts/managing-accounts#enable-sub-connections)).

## OAuth2-Specific Issues

### Token Refresh Failures

A refresh the provider rejects (`invalid_grant` in the logs) puts the account into `authenticationError`. The causes and the diagnostic steps are under [Token Refresh Fails](/docs/troubleshooting#token-refresh-fails) on the general troubleshooting page; a rotated or expired Microsoft client secret, which fails every account of that application at once, is covered on [OAuth2 Token Management](/docs/accounts/oauth2-token-management#token-lifetime). Two rules apply to every cause:

- A token endpoint that answers 408, 429 or a 5xx is treated as unavailable rather than as a refusal: the attempt is retried and no webhook is sent (since v2.80.0).
- An account that keeps failing is [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) once the failures have run for `EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`, three days by default, so a dead grant is not retried against the provider forever. The account then reports `unset` with `authFailureDisabledAt` set. Re-authorizing lifts it (since v2.79.4; before that only `imap.disabled: false` through the API did), and so does **Resume syncing** on the account page. Before v2.79.3 this only applied to password IMAP accounts.

### "redirect_uri_mismatch" Error

**Google Error Message:** "The redirect URI in the request does not match..."

**Microsoft Error Code:** AADSTS50011

**Solution:**

1. Check the redirect URI at the provider: the OAuth client's **Authorized redirect URIs** in the Google Cloud console (**Google Auth Platform** > **Clients**), or the app registration's **Authentication** page in the Microsoft Entra admin center
2. Check the **Redirect URL** of the app under **Integrations** > **OAuth2 Apps** in EmailEngine
3. They must match **exactly**:
   - Case-sensitive
   - http vs https
   - Trailing slashes matter
   - Port numbers must match
   - Domain must match

**Example mismatch:**
- Provider: `https://ee.company.com/oauth`
- EmailEngine: `https://ee.company.com:3000/oauth`
The port differs, so the provider rejects the redirect.

### Insufficient Permissions

**Error Message:** "insufficient_scope" or "unauthorized_client"

**Cause:** Required scope not configured

**Solution:**

1. **Check required scopes:**
   - Gmail IMAP: `https://mail.google.com/`
   - Gmail API: `https://www.googleapis.com/auth/gmail.modify` (or the narrower scopes of a read-only or send-only app)
   - Outlook IMAP: `IMAP.AccessAsUser.All`, `SMTP.Send`, `offline_access`, `openid`, `profile`
   - Outlook Graph: `Mail.ReadWrite`, `Mail.Send`, `offline_access`, `User.Read`

   The app's page under **Integrations** > **OAuth2 Apps** lists in its **Access and scopes** card every scope the app requests, including calendar, contacts, tasks and custom scopes, which is the list to grant at the provider.

2. **Update OAuth2 app in provider console:**
   - Google Cloud console: **Google Auth Platform** > **Data Access**
   - Microsoft Entra admin center: **App registrations** > your app > **API permissions**

3. **Update EmailEngine OAuth2 app** if using additional scopes

4. **Have users re-authenticate** to grant new permissions

## Diagnostic Commands

### Check Account Details

```bash
# Full account info
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  | jq .

# Just the state
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  | jq -r .state

# Subconnections info
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  | jq '.subconnections'
```

### Test IMAP Connection

```bash
# From EmailEngine server
openssl s_client -connect imap.gmail.com:993 -crlf
# Type: A LOGIN user@gmail.com password
# Then: B LIST "" "*"
```

### Test SMTP Connection

```bash
# From EmailEngine server
openssl s_client -connect smtp.gmail.com:587 -starttls smtp -crlf
# Type: EHLO example.com
# Then: AUTH LOGIN
```

### Check Network Connectivity

```bash
# Test DNS
dig imap.gmail.com

# Test port connectivity
telnet imap.gmail.com 993
nc -zv imap.gmail.com 993

# Check firewall rules
iptables -L OUTPUT -n

# Trace route
traceroute imap.gmail.com
```

### Verify OAuth2 Token

```bash
# Get current token
curl https://emailengine.example.com/v1/account/user123/oauth-token \
  -H "Authorization: Bearer YOUR_TOKEN"

# Test token with provider API (Gmail example)
TOKEN="ya29.a0AWY7..."
curl https://www.googleapis.com/gmail/v1/users/me/profile \
  -H "Authorization: Bearer $TOKEN"
```

## Getting Help

### Information to Provide

When seeking help, include:

1. **EmailEngine version:** The **Software versions** panel on the dashboard, which also lists the Node.js, Redis, ImapFlow and BullMQ versions, or `emailengine --version`
2. **Account state:** From account details API
3. **Error messages:** From logs
4. **Provider:** Gmail, Outlook, Yahoo, etc.
5. **Authentication method:** IMAP/SMTP, OAuth2, service account
6. **Reproduction steps:** What leads to the issue

### EmailEngine Logs

The per-account log is usually more useful than the server log, because it holds the protocol conversation for that one account. Turn it on for the account, reproduce the problem, then read it back:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"logs": true}'

curl "https://emailengine.example.com/v1/logs/user123" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

`logs` on an account is a boolean. Retention (`logs.maxLogLines`) and the switch that turns this on for every account (`logs.all`) are server-wide settings. See [Per-account logs](/docs/advanced/logging#per-account-logs).

See [Logging](/docs/advanced/logging) for the format and what each level records.

For the server log:

```bash
# Logs with account-specific filter
journalctl -u emailengine | grep user123

# Logs with OAuth2 filter
journalctl -u emailengine | grep -i oauth

# Logs with error filter
journalctl -u emailengine | grep -i error

# Follow logs in real-time
journalctl -u emailengine -f
```

### Useful Resources

- [EmailEngine API reference](/docs/api/emailengine-api)
- [EmailEngine GitHub Issues](https://github.com/postalsys/emailengine/issues)
- [Support Contact](/docs/support)
- Provider-specific documentation:
  - [Gmail IMAP Settings](https://support.google.com/mail/answer/7126229)
  - [Outlook IMAP Settings](https://support.microsoft.com/en-us/office/pop-imap-and-smtp-settings-8361e398-8af4-4e97-b147-6c6c4ac95353)

## See Also

- [Managing accounts](/docs/accounts/managing-accounts) - Reconnecting, re-enabling, and rotating credentials
- [Account types](/docs/accounts) - Whether a different backend avoids the problem entirely
- [Logging](/docs/advanced/logging) - Turning up detail on one account or on the whole server
- [Troubleshooting](/docs/troubleshooting) - Problems that are not account-specific
- [Support](/docs/support) - What to send when you ask for help
