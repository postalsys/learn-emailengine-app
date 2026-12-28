---
title: IMAP Proxy Server
sidebar_position: 13
description: Read an account managed by EmailEngine with a standard IMAP client. EmailEngine handles OAuth2 towards the provider, and the client signs in with an access token as the password
---

# IMAP Proxy Server

The IMAP proxy is a built-in IMAP server through which a standard mail client, a script or a legacy application reads the accounts EmailEngine manages. The client signs in with the account ID as the username and an EmailEngine access token as the password. EmailEngine signs in to the provider with the stored credentials of the account, OAuth2 included, and relays the session.

```mermaid
flowchart LR
    A[Your IMAP client] -->|"account ID + access token"| B[EmailEngine IMAP proxy]
    B -->|"OAuth2 or password"| C[Gmail, Microsoft 365 or another IMAP server]
```

This helps with clients that cannot do OAuth2 themselves, which Gmail and Microsoft 365 require, and with scripts that should not hold the credentials of a mailbox: a token can be limited to the proxy and to an IP range, given an expiration time, and revoked at once.

The client talks to the provider's own IMAP server through the relay, so it sees the capabilities, folders and flags the provider offers.

:::warning[IMAP-backed accounts only]
The proxy serves the accounts EmailEngine itself reaches over IMAP: password accounts, and OAuth2 accounts whose app uses the IMAP/SMTP base scope. An account registered through a Gmail API or Microsoft Graph API app has no IMAP session to relay, and its login is refused with `NO [ACCOUNTDISABLED] IMAP is not supported for API-based accounts`. To use the proxy with it, register the account again through an OAuth2 app with the IMAP/SMTP base scope, see [Gmail over IMAP](/docs/accounts/gmail/gmail-imap) and [Outlook and Microsoft 365](/docs/accounts/microsoft-365/outlook-365).
:::

## Setup

### Step 1: Enable the Proxy

1. Open **Configuration** > **IMAP proxy** (`/admin/config/imap-proxy`) in the admin interface
2. Turn on **Run the IMAP proxy**
3. Set the **Port** and the **Listen address**. The default address, `127.0.0.1`, accepts connections from the same host only
4. Turn on **Accept TLS connections** if clients connect from other hosts, since the access token travels as the IMAP password
5. Click **Save changes**

![The IMAP proxy page, listening on port 2993, with the Listener and Authentication cards](/img/screenshots/imap-proxy-config.png)
_The proxy switch, the listener and the optional global password_

The proxy starts on the given address and port. The fields are:

| Field | Setting | Purpose |
|-------|---------|---------|
| Run the IMAP proxy | `imapProxyServerEnabled` | Starts the proxy server |
| Port | `imapProxyServerPort` | The listening port. Default `2993` |
| Listen address | `imapProxyServerHost` | The IP address to bind to. Default `127.0.0.1` (localhost only); `0.0.0.0` or an empty field accepts connections on all IPv4 interfaces |
| Enable PROXY protocol | `imapProxyServerProxy` | Expect the HAProxy PROXY protocol header on incoming connections. Needed behind HAProxy with `send-proxy`, so the proxy sees the client's address rather than the load balancer's. The header is trusted from any peer, so enable it only when the port is reachable through the load balancer alone |
| Global password | `imapProxyServerPassword` | An optional shared password accepted for every account instead of an access token |
| Accept TLS connections | `imapProxyServerTLSEnabled` | Serve implicit TLS rather than plaintext. The plaintext listener does not offer STARTTLS, so TLS is either on for the whole listener or off |

The same settings can be written through the [settings API](/docs/api/post-v-1-settings). On a first start, before any of them has been saved, `EENGINE_IMAP_PROXY_ENABLED`, `EENGINE_IMAP_PROXY_PORT`, `EENGINE_IMAP_PROXY_HOST`, `EENGINE_IMAP_PROXY_PROXY` and `EENGINE_IMAP_PROXY_SECRET` seed them; after that the stored settings win. See [Environment Variables](/docs/configuration/environment-variables).

Routing EmailEngine's own outbound connections through a SOCKS or HTTP proxy is a different setting, `proxyUrl`, described under [Proxy Configuration](/docs/accounts/imap-smtp#proxy-configuration).

:::note[Which certificate the proxy serves]
The checkbox only decides whether the listener speaks TLS. Which certificate it presents is decided on the **Configuration** > **TLS certificates** page (`/admin/config/tls`), which is also where a certificate is uploaded or ordered from Let's Encrypt, and where the **Listeners** card picks the default certificate of the IMAP proxy. The listener always has something to serve - a self-signed certificate if nothing better exists - so enabling TLS never leaves it unable to start.

Add the name your mail clients connect to in the **Hostnames** card there if it differs from the Service URL hostname. Each name gets its own certificate, selected by SNI.

`EENGINE_IMAPPROXY_TLS_KEY` and `EENGINE_IMAPPROXY_TLS_CERT` (plus `_CA`, `_PASSPHRASE`, `_CIPHERS`, `_MIN_VERSION`, `_MAX_VERSION` and the other `EENGINE_IMAPPROXY_TLS_*` names) supply a certificate of your own, either as PEM in the variable or from a file with the `_FILE` suffix, for example `EENGINE_IMAPPROXY_TLS_CERT_FILE=/etc/emailengine/imap.pem`. Since v2.80.0 this material takes precedence over anything EmailEngine manages. See [TLS Certificates](/docs/deployment/tls-certificates).
:::

### Step 2: Check the Listener

With TLS:

```bash
openssl s_client -crlf -connect localhost:2993
```

Without TLS:

```bash
nc -C localhost 2993
```

The proxy answers with its greeting, which ends with the connection ID:

```text
* OK EmailEngine IMAP Proxy ready for requests from 127.0.0.1 hkdq2ls1a8y9zk3x
```

### Step 3: Create an Access Token

Create a token that is bound to the account and has the `imap-proxy` scope, on the **Access Tokens** page of the admin interface or with the [Generate Token API endpoint](/docs/api/post-v-1-tokens):

```bash
curl -X POST "https://emailengine.example.com/v1/tokens" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "scopes": ["imap-proxy"],
    "description": "Backup script",
    "restrictions": {
      "addresses": ["203.0.113.42", "10.0.0.0/8"]
    }
  }'
```

| Field | Purpose |
| --- | --- |
| `account` | The EmailEngine account ID the token is for |
| `scopes` | `imap-proxy` for this proxy. Add `smtp` to use the same token with the [SMTP server](/docs/sending/smtp-interface) |
| `description` | Names the token in listings |
| `restrictions.addresses` | Optional. The IP addresses and CIDR ranges the client may connect from |

**Response:**

```json
{
  "token": "6cad01dae08f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe458576a026",
  "id": "1bc12baf7f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe4d2e9f5d5e1a"
}
```

Save the `token` value. It is the IMAP password, and it is never shown again.

### Step 4: Connect a Client

Every client takes the same settings:

| Setting | Value |
| --- | --- |
| Server | The hostname of the EmailEngine server |
| Port | The proxy port, `2993` by default |
| Security | SSL/TLS when the proxy accepts TLS connections, otherwise none. Not STARTTLS |
| Username | The EmailEngine account ID, such as `user123`, not the email address |
| Password | The access token |

In a mail client such as Thunderbird, choose manual configuration, because autodiscovery finds the servers of the provider instead. For the outgoing server use EmailEngine's [SMTP server](/docs/sending/smtp-interface) with the same username and token.

**Python:**

```python
import imaplib
import os

mail = imaplib.IMAP4_SSL('emailengine.example.com', 2993)
mail.login('user123', os.environ['EE_TOKEN'])

mail.select('INBOX')
status, messages = mail.search(None, 'UNSEEN')
print(f'{len(messages[0].split())} unread messages')

mail.logout()
```

**Node.js**, with [ImapFlow](https://imapflow.com/):

```javascript
const { ImapFlow } = require('imapflow');

const client = new ImapFlow({
  host: 'emailengine.example.com',
  port: 2993,
  secure: true,
  auth: {
    user: 'user123',              // The EmailEngine account ID
    pass: process.env.EE_TOKEN    // An EmailEngine access token
  }
});

await client.connect();

const lock = await client.getMailboxLock('INBOX');
try {
  console.log(`INBOX has ${client.mailbox.exists} messages`);
} finally {
  lock.release();
  await client.logout();
}
```

**offlineimap:**

```ini
[general]
accounts = EmailEngineProxy

[Account EmailEngineProxy]
localrepository = Local
remoterepository = Remote

[Repository Local]
type = Maildir
localfolders = ~/mail-backup

[Repository Remote]
type = IMAP
remotehost = emailengine.example.com
remoteport = 2993
ssl = yes
sslcacertfile = OS-DEFAULT
remoteuser = user123
remotepass = 6cad01dae08f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe458576a026
```

**By hand**, in the `openssl` or `nc` session from step 2. The proxy answers a login with the provider's own `CAPABILITY` line and a confirmation:

```text
A LOGIN user123 6cad01dae08f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe458576a026
* CAPABILITY IMAP4rev1 UNSELECT IDLE NAMESPACE QUOTA ID XLIST CHILDREN X-GM-EXT-1 UIDPLUS COMPRESS=DEFLATE ENABLE MOVE CONDSTORE ESEARCH UTF8=ACCEPT LIST-EXTENDED LIST-STATUS LITERAL- SPECIAL-USE APPENDLIMIT=35651584
A OK user123 authenticated
```

## Revoking Access

Delete the token to end the access, by its `id` or by the token itself:

```bash
curl -X DELETE "https://emailengine.example.com/v1/tokens/1bc12baf7f0d5e51fe0a4e0eda06e1be5b8d6cc2c66b95dc0fbe4d2e9f5d5e1a" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Since v2.88.0, open proxy sessions that logged in with the token are closed at once with `* BYE Credentials are no longer valid`. Deleting or disabling the account, or changing the global password, ends the sessions it admitted the same way. Every open session is also checked once a minute, which catches what is not announced, such as an expired token. Before v2.88.0 a session stayed open until the client disconnected.

Listing tokens, expiration and the other restrictions are documented on [Access Tokens](/docs/api-reference/access-tokens).

## Login Refusals

Every refusal is a tagged `NO` with a response code and one of these texts:

| Response | Cause |
|----------|-------|
| `NO [AUTHENTICATIONFAILED] Failed to authenticate user` | The password matched neither the global password nor an access token. The same text is used whether the token is unknown or the account is, so a guess learns nothing from the difference |
| `NO [AUTHENTICATIONFAILED] Access denied, invalid username` | The token is bound to a different account than the one given as the username |
| `NO [AUTHENTICATIONFAILED] Access denied, invalid scope` | The token does not carry the `imap-proxy` scope |
| `NO [AUTHENTICATIONFAILED] Access denied, traffic not accepted from this IP` | The token's address restriction does not include the client's address |
| `NO [AUTHENTICATIONFAILED] Access denied, token permissions do not allow this` | The token carries a `permissions` record that withholds one of the grants an IMAP session needs: read, write and delete on messages, write and delete on mailboxes. The session is checked once at login, so a token narrowed below that is refused outright |
| `NO [AUTHENTICATIONFAILED] Access denied, this token can only send replies through the API` | The token is [reply-only](/docs/api-reference/access-tokens#reply-only). Since v2.92.0, because an `APPEND` could store a message whose `From` and `Cc` a reply-all would then answer. Minting a reply-only token with the `imap-proxy` scope is refused as well |
| `NO [AUTHENTICATIONFAILED] Too many failed authentication attempts, try again later` | The [login budget](#connection-and-login-limits) for this client address is spent |
| `NO [ACCOUNTDISABLED] IMAP is not supported for API-based accounts` | The account syncs through the Gmail API or Microsoft Graph, so there is no IMAP session to relay |
| `NO [ACCOUNTDISABLED] IMAP is disabled for this account` | IMAP is switched off for the account (a send-only account) |
| `NO [ACCOUNTDISABLED] Account is disabled after repeated authentication failures` | EmailEngine stopped connecting the account after its upstream credentials kept failing. Fix the credentials to bring it back |
| `NO [UNAVAILABLE] This account is not connected: the license allows ...` | Since v2.94.0. The instance runs a license with an account cap, and this account is above it. Accounts above the cap are not connected through the proxy either |
| `NO [UNAVAILABLE] Invalid response: 503 Service Unavailable` | The text names the failure. The account's credentials come from an [authentication server](/docs/accounts/authentication-server) that is unreachable or answering `408`, `429` or `5xx`. Since v2.80.0 this is answered as a temporary failure rather than as a wrong password, so a mail client retries instead of asking the user to retype the token |
| `NO [UNAVAILABLE] Temporary failure, try again later` | An internal fault, such as an upstream connection that failed to open. The details are in the EmailEngine log, not in the response |

## Connections and Limits

### One Connection In, One Connection Out

The proxy does not pool. Each client session opens its own IMAP connection to the provider and holds it for the life of the session, because the selected folder and the client's IDLE are state on the provider's side. So every proxy session counts against the provider's limit of connections per account, 15 simultaneous IMAP connections for Gmail, and so do EmailEngine's own sync connection and each configured sub-connection.

### Connection and Login Limits

| Limit | Value | Past the limit |
|-------|-------|----------------|
| Concurrent client connections | 1000 per instance, set with `EENGINE_IMAPPROXY_MAX_CLIENTS` or `[imap] maxClients` | A new connection is answered `* BYE Too many connections, try again later` and closed |
| Failed logins | 20 per client address and username within 5 minutes (the window is set with `EENGINE_PROXY_AUTH_FAILURE_WINDOW`), plus 100 per client address for passwords that are not 64-character hex tokens | The login is answered `NO [AUTHENTICATIONFAILED] Too many failed authentication attempts, try again later` for the rest of the window |
| Literals per command | 32 | The command is refused. A command the connection's state does not allow is refused before any literal it announces is accepted, so an unauthenticated client cannot make the proxy buffer APPEND data |
| PROXY protocol header | 10 seconds | With **Enable PROXY protocol** on, a connection that has not sent the header by then is closed |

Connections are counted from the moment they are accepted, before any login. The login budget is what makes the global password safe to offer: it is operator-chosen with no entropy requirement, and before the budget existed it could be guessed at the speed of a Redis lookup. A 64-character access token is not guessable at any rate the budget allows, which is why only non-token passwords count against the per-address budget.

Version notes: the login budget arrived in v2.79.9; the connection cap, the literal cap and the PROXY header timeout in v2.82.0.

## See Also

- [Access tokens](/docs/api-reference/access-tokens) - Scopes, restrictions, and revocation for the tokens used as passwords here
- [IMAP and SMTP accounts](/docs/accounts/imap-smtp) - The account configuration the proxy relays to
- [Security](/docs/deployment/security) - Exposing the proxy port safely
- [TLS Certificates](/docs/deployment/tls-certificates) - Which certificate the proxy serves, and how to upload or order one
