---
title: Troubleshooting Guide
description: Troubleshoot common issues with accounts, webhooks, and email delivery
sidebar_position: 1
---

# Troubleshooting EmailEngine

What to check when EmailEngine, a webhook or a group of accounts does not work. For a single account that does not connect or sync, start from [Account troubleshooting](/docs/accounts/troubleshooting).

The API calls on this page use `https://emailengine.example.com` for the instance and `TOKEN` for an access token; replace both. The log commands are for a SystemD service. With Docker, read `docker logs emailengine` instead, and with Docker Compose, `docker compose logs emailengine`.

Where a solution names an environment variable, set it where the service gets its configuration, such as the [environment file](/docs/deployment/systemd#3-write-the-environment-file) of the systemd unit or the `environment` section of the Compose file, and restart EmailEngine.

## Start Here

1. **Is it running?** The health check needs no token, and answers `{"success":true}` when the workers and Redis are up. Otherwise the error names what is missing:

   ```bash
   curl https://emailengine.example.com/health
   ```

2. **What needs attention?** Since v2.99.0 the instance health lists the problems EmailEngine knows about, among them a missing license, stopped workers, paused queues, failing webhooks, and OAuth2 applications whose requests are refused:

   ```bash
   curl https://emailengine.example.com/v1/instance/health \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '{status, issues}'
   ```

   ```json
   {
     "status": "error",
     "issues": [
       {
         "area": "oauth2Apps",
         "severity": "error",
         "message": "Token requests of 1 OAuth2 application are refused"
       }
     ]
   }
   ```

3. **Which accounts have a problem?** Click **Needs attention** on the dashboard, or count the accounts by state:

   ```bash
   curl https://emailengine.example.com/v1/stats \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.connections'
   ```

4. **What do the logs say?** Errors have level 50, and fatal errors level 60:

   ```bash
   journalctl -u emailengine --since "1 hour ago" -o cat | grep -E '"level":(50|60)'
   ```

## Startup Issues

### EmailEngine Won't Start

**Symptom:** Service fails to start or exits immediately

**Diagnostic steps:**

```bash
# The last log lines name the reason
journalctl -u emailengine -n 50

# With Docker
docker logs --tail 50 emailengine
```

**Common causes and solutions:**

1. **Redis connection failed**

   A Redis problem at startup is printed to the console in a boxed message rather than only logged, and the process exits. The wording names the cause:

   - `Can not connect to the database. Redis might not be running. Are you using correct hostname and port values?` for `ECONNREFUSED`
   - `Connection to the database timed out. Seems like you are firewalled. Are you using correct hostname and port values?` for `ETIMEDOUT`
   - `Redis password is required but not provided` or `Redis requires a valid password` when the server answered `NOAUTH`
   - `Provided Redis password was not accepted` when it answered `WRONGPASS`

   Anything else is logged as `Redis connection error` with the underlying error attached; a hostname that does not resolve shows up there as `ENOTFOUND`.

   **Solution:**

   ```bash
   # Check Redis status
   sudo systemctl status redis
   sudo systemctl start redis

   # Test connection
   redis-cli ping

   # Verify the URL EmailEngine uses
   echo $EENGINE_REDIS
   # For example redis://127.0.0.1:6379/8, which is the default when unset
   ```

2. **Port already in use**

   The API listener binds to `127.0.0.1:3000` by default, and a bind failure surfaces as an `EADDRINUSE` error naming that address:

   ```
   Error: listen EADDRINUSE: address already in use 127.0.0.1:3000
   ```

   **Solution:**

   ```bash
   # Find the process that uses the port
   sudo ss -ltnp 'sport = :3000'

   # Or run EmailEngine on another port
   EENGINE_PORT=3001
   ```

   `EENGINE_HOST` changes the bind address the same way. The built-in SMTP server, which starts on `127.0.0.1:2525`, and the IMAP proxy are separate listeners with their own port settings.

3. **Node.js version too old**

   From v2.89.0 EmailEngine refuses to start below Node.js 22.19, exiting immediately with `EmailEngine requires Node.js 22.19.0 or newer, this is Node.js vX.Y.Z.` followed by the commands to upgrade a NodeSource installation. This is what a DigitalOcean one-click droplet built before June 2026 shows after upgrading EmailEngine, because those droplets run Node.js 20 and the upgrade script does not move Node.js. A release between 22.19 and the range the `engines` field declares (`^22.22.2 || ^24.15.0 || >=26.0.0`) starts, logs a warning and shows one on the dashboard. v2.88.0 and older refuse to start below Node.js 20.

   **Solution:**

   ```bash
   # Check version
   node --version

   # Node.js from NodeSource (Debian, Ubuntu, the DigitalOcean one-click droplet)
   curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -
   sudo apt-get install -y nodejs
   sudo systemctl restart emailengine

   # Or with nvm
   nvm install 24
   nvm use 24
   ```

   The packaged builds (Docker image, macOS installer, Linux and Windows binaries) bundle their own Node.js runtime.

### EmailEngine Hangs Instead of Exiting

**Symptom:** after a fatal error, or when it is told to stop, the EmailEngine process stays alive but does nothing. It uses no CPU, writes no further log lines and no longer answers the API, and because it never exits, Docker or systemd does not restart it.

**Cause:** a bug in Node.js 24 and newer ([nodejs/node#64274](https://github.com/nodejs/node/issues/64274)). While the process exits, Node.js waits for the background threads V8 compiles JavaScript on, and one of them can be waiting for the exiting thread at the same moment, so neither continues. It is rare, and most likely shortly after startup, for example when EmailEngine exits because Redis is not reachable yet. A stop that hangs is ended by `docker stop` or systemd once their timeout runs out; a fatal exit that hangs is never restarted.

**Confirming it:** on Linux, `grep -E "State|Threads" /proc/<pid>/status` shows a sleeping process with only a few threads, and a backtrace (`gdb -p <pid> -batch -ex "thread apply all bt"`) shows the main thread in `NodePlatform::Shutdown` and a `V8Worker` thread in `CollectionBarrier::AwaitCollectionBackground`.

**Workaround:** start Node.js with background compilation turned off. The two flags have to be on the `node` command line: Node.js refuses them in `NODE_OPTIONS`, and setting them after startup has no effect.

```bash
# npm global install
node --no-concurrent-recompilation --no-concurrent-sparkplug "$(which emailengine)"

# Source installation in /opt/emailengine
cd /opt/emailengine
node --no-concurrent-recompilation --no-concurrent-sparkplug --env-file=.env app/server.js
```

```ini
[Service]
# Replaces ExecStart=/usr/bin/node app/server.js
ExecStart=/usr/bin/node --no-concurrent-recompilation --no-concurrent-sparkplug app/server.js
```

For Docker, replace the container's command; the image's entrypoint stays as it is:

```bash
docker run -d \
  --name emailengine \
  -p 127.0.0.1:3000:3000 \
  -e EENGINE_REDIS="redis://redis-host:6379/8" \
  postalsys/emailengine:v2 \
  node --no-concurrent-recompilation --no-concurrent-sparkplug /emailengine/server.js
```

```yaml
services:
  emailengine:
    image: postalsys/emailengine:v2
    command:
      [
        "node",
        "--no-concurrent-recompilation",
        "--no-concurrent-sparkplug",
        "/emailengine/server.js",
      ]
```

The prebuilt binaries cannot take these flags.

The workaround has a cost. Every thread then compiles its code itself instead of in the background, so it runs slower until that code is optimized: parsing messages on two CPUs took about 35% longer at first, and the difference fell to about 5% as the code warmed up. Use it on an instance that has shown this hang, and drop it once a Node.js release carries the fix.

## API and Admin Interface Issues

### API Requests Are Refused

**Symptom:** Every API request, or every request for one account, answers with an error

The `code` in the response body names the reason:

| Status | `code` | Reason | What to do |
| --- | --- | --- | --- |
| 401 | `InvalidToken`, or none | The access token is missing, wrong or expired | [Create a token](/docs/api-reference/access-tokens#creating-tokens) and send it as `Authorization: Bearer TOKEN` |
| 403 | `LicenseRequired` | No license is registered, or the trial has ended | [Activate a license](/docs/licensing#activate-a-license) |
| 403 | `ESubscriptionSuspended` | EmailEngine is paused by its license, for example over an unpaid invoice | Open the **License** page, which says why and how to resume. See [Payment window](/docs/licensing#payment-window) |
| 403 | `EAccountLimit` | The account is above the number of accounts the license allows | Delete an older account, or move to a larger plan. See [Limited licenses](/docs/licensing#limited-licenses-developer-plan-and-starter) |

[Error codes](/docs/api-reference/error-codes) lists the other codes. Since v2.97.0 every response carries an `X-Request-Id` header. The log records of the request have the same value in `req.id`:

```bash
journalctl -u emailengine | grep "b7898922-f03d-4231-9e83-92f96ca8ea5c"
```

### Admin Pages Load Without Their Scripts

**Symptom:** Behind a CDN or proxy, admin pages render but buttons, forms and the account picker do nothing, and the browser console reports Content-Security-Policy violations

**Cause:** Since v2.79.9 the admin pages carry a nonce-based Content-Security-Policy, and a CDN feature that rewrites the HTML (Cloudflare Rocket Loader, for example) re-creates the script elements without the nonce, so the browser refuses them.

**Solution:** turn the rewriting feature off for the hostname EmailEngine is served from. `EENGINE_CSP_MODE=report-only` shows what the policy would block without blocking it, and `EENGINE_CSP_MODE=off` restores the pre-v2.79.9 behavior at the cost of the protection. See [CDNs that rewrite the page](/docs/deployment/security#csp-and-html-rewriting).

## Account Connection Issues

### Accounts Stay Disconnected

**Symptom:** Most or all accounts show `disconnected` or `connectError` and do not recover

**Diagnostic steps:**

```bash
# List the accounts that cannot connect, with the reason
curl "https://emailengine.example.com/v1/accounts?state=connectError" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.accounts[] | {account, state, lastError}'

# Check one account
curl https://emailengine.example.com/v1/account/user@example.com \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '{state, lastError, authFailureDisabledAt}'

# Check logs for connection errors
journalctl -u emailengine | grep -i "ECONNREFUSED\|ETIMEDOUT\|ENOTFOUND"
```

**Common causes:**

1. **Redis out of memory**

   **Check Redis memory:**

   ```bash
   redis-cli INFO memory | grep used_memory_human
   redis-cli INFO memory | grep maxmemory_human
   ```

   **Solution:** with no `maxmemory` set, Redis uses whatever the host has, so the fix is more RAM on the host. With one set, raise it in `/etc/redis/redis.conf` or remove the directive, then restart:

   ```bash
   sudo systemctl restart redis
   ```

   Check the eviction policy while you are there. EmailEngine needs everything it stores, so an `allkeys-*` policy silently discards live data; `noeviction` is the setting to use:

   ```bash
   redis-cli CONFIG GET maxmemory-policy
   ```

   Redis holds every account's credentials and sync state, so `FLUSHDB` is not a cleanup option; it deletes the accounts. Size the instance with [Performance tuning](/docs/advanced/performance-tuning#redis).

2. **Network connectivity issues**

   **Test IMAP connection:**

   ```bash
   # IMAP over TLS: a greeting that starts with "* OK" means the server is reachable.
   # Press Ctrl+C to close the connection
   openssl s_client -connect imap.gmail.com:993 -crlf -quiet

   # SMTP with STARTTLS
   openssl s_client -connect smtp.gmail.com:587 -starttls smtp -crlf -quiet
   ```

   **Check firewall:**

   ```bash
   # Check if ports are blocked
   sudo iptables -L -n | grep -E "993|587|465|143"

   # Allow IMAP/SMTP ports
   sudo ufw allow out 993/tcp
   sudo ufw allow out 587/tcp
   ```

   For a complete list of domains and ports EmailEngine needs to reach, see [Outbound Connection Whitelist](/docs/deployment/security#outbound-connection-whitelist).

3. **Rate limiting by the email provider**

   Providers limit simultaneous IMAP connections per mailbox and per source address. Spread accounts across instances or egress addresses, and route the affected accounts through a proxy with the account-level `proxy` field:

   ```json
   {
     "proxy": "socks5://proxy.example.com:1080"
   }
   ```

   The `proxy` field also carries an OAuth2 account's token requests and Gmail API or Microsoft Graph calls. See [Proxy configuration](/docs/accounts/imap-smtp#proxy-configuration).

4. **Too many accounts for the worker count**

   ```bash
   # Increase IMAP worker threads
   EENGINE_WORKERS=8
   ```

If a single account is affected, or the accounts of one provider, start from [Account troubleshooting](/docs/accounts/troubleshooting#problems-by-state). It explains each state, among them `unset`, which an account reaches when EmailEngine has [switched it off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) after three days of rejected logins.

### IMAP Connection Timeouts

**Symptom:** Accounts connect, but the connections time out often

**Diagnostic:** measure the network path from the host EmailEngine runs on, and [record the log of one affected account](/docs/accounts/troubleshooting#the-account-log) to see which command the server did not answer:

```bash
# Latency and packet loss on the way to the server
mtr --report --report-cycles 100 imap.gmail.com
```

**Solutions:**

1. **Raise the IMAP socket timeout** for servers that are slow to answer:

   ```bash
   # Milliseconds or a duration string; unset by default
   EENGINE_IMAP_SOCKET_TIMEOUT=120s
   ```

2. **Route the accounts through a proxy** if the direct path is the problem, with the `proxy` field shown above

3. **Look for a firewall or load balancer that drops idle connections** when the interval between the drops is always the same. See [The account reconnects every few minutes](/docs/accounts/troubleshooting#idle-timeout-issues)

## OAuth2 Authentication Issues

### OAuth2 Flow Fails

**Symptom:** OAuth2 authentication page shows error or redirect fails

**Diagnostic:**

```bash
# List OAuth2 applications
curl https://emailengine.example.com/v1/oauth2 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.'

# Check one application (use the app ID from the listing)
curl https://emailengine.example.com/v1/oauth2/AAABhaBPHscAAAAH \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.'

# Check that the provider's token endpoint is reachable
curl -I https://oauth2.googleapis.com/token
```

The `curl` check tests the host's direct path. EmailEngine itself sends OAuth2 token requests and Gmail API or Microsoft Graph calls through the proxy set on **Configuration > Network** (the HTTP proxy when it is enabled, otherwise the global proxy), or through the account's own `proxy`, so a broken proxy shows up there and not in this test. See [Using a different proxy for HTTP](/docs/accounts/imap-smtp#using-a-different-proxy-for-http).

**Common causes:**

1. **Invalid client ID/secret**

   **Solution:**

   - Verify the client ID and secret in Google Cloud Console (or the Microsoft Entra app for Outlook)
   - Update the values in the EmailEngine OAuth2 application (admin interface under **Integrations > OAuth2 Apps**, or `PUT /v1/oauth2/{app}`). OAuth2 credentials are stored on the OAuth2 application, not in environment variables
   - Check for trailing spaces when pasting the client ID/secret into the app form
   - After updating, use the OAuth2 app's **Verify setup** action (`POST /v1/oauth2/{app}/verify`) to confirm the credentials work

2. **Incorrect redirect URI**

   The redirect URI is built from the **Service URL** (`serviceUrl`), which is set on **Configuration > General**. For `https://emailengine.example.com` it is `https://emailengine.example.com/oauth`, and the provider has to have exactly this address registered. See [Redirect URL does not match](/docs/accounts/troubleshooting#redirect_uri_mismatch-error).

3. **Missing scopes**

   The provider has to allow every scope that the application requests. The page of the application lists them in the **Access and scopes** card, and [OAuth2 scopes](/docs/accounts/oauth2-setup#oauth2-scopes) says which ones each kind of connection needs.

### Token Refresh Fails

**Symptom:** Accounts work initially but stop after token expiry

**Diagnostic:**

```bash
# Check token expiry
curl https://emailengine.example.com/v1/account/user@example.com \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.oauth2 | {expires, scope, provider}'

# Check logs for refresh errors
journalctl -u emailengine | grep -i "refresh\|invalid_grant"
```

**Solutions:**

1. **Refresh token expired or revoked:**

   - Re-authorize the account
   - An account that has been failing for three days is [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures)

2. **Client secret expired, or the application was disabled:**

   - This fails every account of the application at once. Check the application and its secret at the provider
   - A Microsoft client secret has an end date. EmailEngine warns before it passes since v2.96.0; see [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry)

3. **Encryption secret changed:**
   - Tokens encrypted with the previous `EENGINE_SECRET` cannot be decrypted with the new one
   - Restore the previous secret, or re-encrypt the data with `emailengine encrypt` as described in [Secret encryption](/docs/deployment/encryption#changing-encryption-secret), before re-authorizing every account
   - Since v2.100.0, `emailengine doctor --check credentials` lists the values that the secret does not decrypt

## Webhook Delivery Issues

### Webhooks Not Delivered

**Symptom:** Something happens in a mailbox, but your application receives no webhook

**Diagnostic steps:**

1. Check that webhooks are on, that a URL is set, and that the event is selected:

   ```bash
   curl "https://emailengine.example.com/v1/settings?webhooks=true&webhooksEnabled=true&webhookEvents=true" \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
   ```

2. Send a test to the global webhook URL (since v2.86.0). The response says whether the receiver accepted it, and why not:

   ```bash
   curl -X POST https://emailengine.example.com/v1/webhooks/test \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"event": "test"}'
   ```

   The admin interface has the same test as **Send test webhook** on **Configuration > Webhooks**.

3. List the deliveries that failed for good (since v2.86.0), and those that wait for another attempt (since v2.99.0). Each entry says why the last attempt failed:

   ```bash
   curl https://emailengine.example.com/v1/webhooks/failed \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.deliveries'

   curl "https://emailengine.example.com/v1/webhooks/queued?state=delayed" \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.deliveries'
   ```

   Once the receiver works, [retry a failed delivery](/docs/api/post-v-1-webhooks-failed-delivery-retry), or use the **Failed** tab of the webhooks queue under **Queues** in the admin interface.

**Common causes:**

1. **Webhook URL not set, or no events selected**

   `webhookEvents` is an allowlist with no default: with nothing selected, nothing is delivered. `["*"]` selects every event.

   ```bash
   curl -X POST https://emailengine.example.com/v1/settings \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{
       "webhooks": "https://your-app.com/webhooks",
       "webhooksEnabled": true,
       "webhookEvents": ["*"]
     }'
   ```

2. **The receiver cannot be reached**

   Test the connection from the server EmailEngine runs on. In a container, `localhost` is the container itself and not the host:

   ```bash
   curl -I https://your-app.com/webhooks
   ```

3. **The receiver is too slow**

   A delivery attempt ends after 30 seconds. Answer first and do the work afterwards. If you cannot change the receiver, raise the limit at startup with `EENGINE_WEBHOOK_TIMEOUT=60s`.

4. **The certificate of the receiver is not valid**

   The certificate has to validate, and no setting turns this off for webhooks. Check the chain the endpoint serves, and fix it at the endpoint:

   ```bash
   openssl s_client -connect your-app.com:443 -servername your-app.com
   ```

5. **EmailEngine refuses the destination**

   `EEGRESSBLOCKED` means that the address is blocked, by default the link-local range that cloud providers use for instance metadata. `EREDIRECTNOTFOLLOWED` means that the endpoint answered with a redirect. Neither is retried. Set the webhook URL to the final address of the endpoint, or adjust `EENGINE_WEBHOOK_EGRESS_POLICY`; see [Blocked destinations and redirects](/docs/webhooks/overview#blocked-destinations-and-redirects).

A failed delivery is attempted 10 times in total by default, with growing delays. [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries) describes the schedule and the settings that change it.

### Webhooks Delayed

**Symptom:** Webhooks arrive, but long after the event

**Diagnostic:** read the state of the webhook queue:

```bash
curl https://emailengine.example.com/v1/settings/queue/notify \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "queue": "notify",
  "jobs": {
    "active": 1,
    "delayed": 0,
    "paused": 0,
    "waiting": 1250
  },
  "paused": false
}
```

**Common causes:**

1. **The queue is paused** (`paused` is `true`). Resume it:

   ```bash
   curl -X PUT https://emailengine.example.com/v1/settings/queue/notify \
     -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"paused": false}'
   ```

2. **Deliveries are paused for one receiver** (`delayed` grows). After an attempt that timed out or was slow, or when the receiver answered with `Retry-After`, EmailEngine holds every delivery to that receiver for up to 5 minutes; see [Pauses for a slow or busy receiver](/docs/webhooks/overview#pauses-for-a-slow-or-busy-receiver). Make the receiver answer faster.

3. **More events are produced than delivered** (`waiting` grows). One delivery runs at a time by default. Run more in parallel, as far as the receiver can take it; the total is the number of workers times the concurrency of each:

   ```bash
   # 4 webhook workers with 2 deliveries each: 8 at a time
   EENGINE_WORKERS_WEBHOOKS=4
   EENGINE_NOTIFY_QC=2
   ```

   You can also send fewer events by narrowing `webhookEvents`, and smaller ones by turning off `notifyText` and `notifyAttachments`. [Webhook configuration](/docs/advanced/performance-tuning#webhook-configuration) has sizing guidance.

## Performance Issues

### High Memory Usage

**Symptom:** EmailEngine consumes excessive RAM

**Diagnostic:**

```bash
# Check the Node.js heap through the Prometheus metrics endpoint.
# The token needs the "metrics" scope, which only the admin interface and
# `emailengine tokens issue` can grant.
curl https://emailengine.example.com/metrics \
  -H "Authorization: Bearer METRICS_TOKEN" | grep heap

# Check account count
curl https://emailengine.example.com/v1/accounts \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.total'
```

**Solutions:**

1. **Too many accounts:**

   Budget 1-2 MiB of Redis memory per account and provision twice that, more for very large mailboxes; see [Redis sizing](/docs/advanced/performance-tuning#redis). Add instances or RAM when the budget is exceeded.

2. **Memory growth over time:**

   ```bash
   # Update to the latest release, then restart
   sudo systemctl restart emailengine
   ```

   [Installation](/docs/installation) has the update procedure for each install method. Report growth that persists on the current release as a [GitHub issue](https://github.com/postalsys/emailengine/issues) with the `/metrics` output.

3. **High memory right after startup that falls back after a few minutes:**

   This is the young generation of each thread growing during startup, which on Node.js 24 is four times the size it was on Node.js 22. Releases since v2.85.0 cap it in the Docker image and the prebuilt binaries; on an npm or source install, or a Docker container started with its own `NODE_OPTIONS`, set `--max-semi-space-size=16`. See [Node.js heap](/docs/advanced/performance-tuning#the-young-generation).

### Slow Performance

**Symptom:** API requests slow, UI sluggish

**Diagnostic:**

```bash
# Check Redis latency
redis-cli --latency
redis-cli --latency-history

# Check CPU usage
top

# Check IMAP response times
# (enable EENGINE_LOG_RAW=true and check logs)

# Test API performance
time curl https://emailengine.example.com/v1/accounts \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Solutions:**

1. **Redis latency high:**

   Redis is EmailEngine's only data store, so its round-trip time is added to nearly every operation. A cross-region Redis is not a workable setup; move it onto the same host or the same LAN. Check what the current one costs:

   ```bash
   # Average round-trip in milliseconds, sampled continuously
   redis-cli --latency
   ```

   Leave `tcp-keepalive` at the Redis default. Setting it to `0` leaves half-open connections behind after a network hiccup, which shows up as stalled accounts rather than as an error.

2. **Too few workers:**

   ```bash
   # One IMAP worker thread per CPU core
   EENGINE_WORKERS=cpus
   ```

   [Performance tuning](/docs/advanced/performance-tuning) covers how many accounts a thread can carry.

3. **Slow Redis commands:**

   ```bash
   # Log every command that takes longer than 10 ms
   redis-cli CONFIG SET slowlog-log-slower-than 10000

   # Read the ten most recent entries back
   redis-cli SLOWLOG GET 10
   ```

## Email Sync Issues

### Messages Not Syncing

**Symptom:** New emails don't appear in EmailEngine

**Diagnostic:**

```bash
# Check account state
curl https://emailengine.example.com/v1/account/user@example.com \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.state'

# Request a sync
curl -X PUT https://emailengine.example.com/v1/account/user@example.com/sync \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sync": true}'

# Check logs
journalctl -u emailengine | grep -i "sync\|idle"
```

**Solutions:**

1. **Changes outside the main mailbox arrive late (IMAP):**

   An IMAP account watches its main mailbox (usually INBOX) on the primary connection, with IDLE or, on a server without IDLE, a NOOP at least every two minutes. Other folders are picked up on the periodic full resync, every `imap.resyncDelay` seconds (900 by default). Lower it on the account if the delay is too long, or list the folders that need live updates in the account's `subconnections` field.

2. **The account shows `connected` but new messages in the main mailbox stop arriving (IMAP):**

   Some servers keep the primary connection alive while its view of the mailbox stops moving. EmailEngine checks for this by default only on servers known to need it. Turn the check on for the others with `EENGINE_IMAP_STALE_CHECK_INTERVAL` (since v2.82.0); see [New messages stop arriving while the account shows connected](/docs/accounts/troubleshooting#new-messages-stop-arriving-while-the-account-shows-connected).

3. **Single messages missing on a Microsoft Graph account:**

   Graph occasionally drops a change notification without reporting it. Since v2.82.1 every connected Graph account with read access runs a recovery pass every `EENGINE_OUTLOOK_FALLBACK_POLL_INTERVAL` (`10m` by default, `0` disables it) that picks such messages up, so one arrives at most one interval late. See [Outlook missed notification recovery](/docs/configuration/environment-variables#outlook-missed-notification-recovery).

4. **Account not in a syncing state:**

   `connected` and `syncing` are the two healthy states. `paused` and `unset` mean no connection is maintained at all, and `authenticationError` means the credentials were rejected and have to be replaced. `disconnected` and `connectError` are retried with backoff, so those recover on their own if the underlying problem clears. [Account states](/docs/accounts/managing-accounts#account-states) lists what each one needs.

5. **Folder not monitored:**
   - Check the account's `path` setting, which lists the folders EmailEngine syncs; `"*"` means all of them
   - Add the folder, or set `path` to `"*"`

### Deleted Messages Reappear

**Symptom:** Deleted emails come back after sync, or turn up under a different message ID

**Cause:** `DELETE /v1/account/{account}/message/{message}` moves the message to Trash rather than erasing it, and deletes it only when it is already in Trash. A message that reappears is normally the copy now sitting in Trash, which has its own ID because the ID encodes the folder and the IMAP UID.

**Solution:** check Trash first, then delete permanently if that is what you meant:

```bash
# Find the Trash folder
curl https://emailengine.example.com/v1/account/user123/mailboxes \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '.mailboxes[] | select(.specialUse=="\\Trash")'

# Delete outright, wherever the message currently is (IMAP accounts only)
curl -X DELETE "https://emailengine.example.com/v1/account/user123/message/AAAAAQAACnA?force=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

`force` has no effect on a Gmail API account: those always move the message to Trash.

## Reading the Logs

EmailEngine writes one JSON object per line. `level` is numeric: 30 is info, 40 warning, 50 error, 60 fatal.

```bash
# Follow the log
journalctl -u emailengine -f -o cat

# Entries of one account
journalctl -u emailengine -o cat | grep '"account":"user123"'

# Network errors
journalctl -u emailengine -o cat | grep -E "ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET"

# Rejected logins
journalctl -u emailengine -o cat | grep '"msg":"Failed to authenticate"'

# Failed webhook deliveries
journalctl -u emailengine -o cat | grep '"msg":"Failed posting webhook"'
```

[Logging](/docs/advanced/logging) covers log levels, the log of a single account, and sending logs to other systems.

## Getting Help

### Information to Collect

When you ask for [support](/docs/support), include:

- **Versions:** the **Software versions** panel at the bottom of the dashboard, which lists EmailEngine, Node.js, Redis and the main libraries, or the output of `GET /v1/stats`
- **How it is installed:** Docker, SystemD, a hosting platform, and what is in front of it, such as a reverse proxy or a CDN
- **Instance health:** the output of `GET /v1/instance/health` (since v2.99.0). It contains no hostnames, addresses or keys
- **The account:** the provider, the type of authentication, and the `state` and `lastError` of the account:

  ```bash
  curl https://emailengine.example.com/v1/account/user123 \
    -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq '{type, state, lastError}'
  ```

- **The failed request:** the endpoint, the response, and its `X-Request-Id` header
- **Log lines** from the time of the problem:

  ```bash
  journalctl -u emailengine --since "1 hour ago" -o cat > emailengine.log
  ```

- **Database checks:** the output of [`emailengine doctor`](/docs/configuration/cli#doctor) (since v2.100.0). It contains account IDs, so remove those you do not want to share
- **Configuration:** the environment variables or the configuration file

Remove `EENGINE_SECRET`, passwords, access tokens and the license key before you send anything. Logs written with `EENGINE_LOG_RAW=true` contain message content, and before v2.84.2 also OAuth2 secrets.

## See Also

- [Account troubleshooting](/docs/accounts/troubleshooting) - Connection, authentication and sync failures of one account
- [Error codes](/docs/api-reference/error-codes) - What a given code means and whether to retry
- [Logging](/docs/advanced/logging) - Turning up detail on the server or one account
- [Monitoring](/docs/advanced/monitoring) - Health checks, metrics and alerts
- [Support](/docs/support) - Support channels, and which one each plan includes
