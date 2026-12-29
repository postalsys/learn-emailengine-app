---
title: Managing Accounts
sidebar_position: 2
description: Add, update, pause, reconnect, flush, monitor and delete email accounts through the API and the admin interface
---

# Managing Accounts

This page follows an account through its lifecycle: what its states mean, how to register it, change it, pause it, bring it back after a failure, and delete it. Everything is shown with the API; the admin interface does the same on the **Accounts** page.

## Account States

The `state` field of the [account object](/docs/api/get-v-1-account-account) says what the account is doing:

| State | Meaning | What to do |
|-------|---------|------------|
| `init` | The account was registered, or EmailEngine was restarted, and it has not connected yet | Wait |
| `connecting` | Connecting to the mail server or authorizing with the provider | Wait |
| `syncing` | Connected and running the first or a periodic mailbox sync | Nothing |
| `connected` | Connected and watching for changes. The healthy steady state | Nothing |
| `disconnected` | The connection dropped. EmailEngine retries with backoff | Wait for the retry |
| `authenticationError` | The credentials were rejected. EmailEngine keeps retrying for three days, then [switches the account off](#accounts-switched-off-after-authentication-failures) | Update the credentials or re-authorize |
| `connectError` | The server could not be reached, the TLS handshake failed, or the server could not serve the login. Retried with backoff | Check the network and the server |
| `paused` | The account was [paused](#pausing-accounts) on the server, for example by an import, or a [flush](#flushing-accounts) is clearing its index, which lasts a few seconds | Start it, or wait for the flush |
| `unset` | The account is not syncing: it has no IMAP or OAuth2 configuration, or syncing is switched off, by the operator or by EmailEngine after repeated authentication failures | Nothing for a send-only account, otherwise [turn syncing on](#disabling-and-enabling-accounts) |

Requests that read or change the mailbox are accepted while the account is `connecting`, `syncing` or `connected`. In every other state they fail with HTTP 503 and a code that names the reason, for example `NotYetConnected`, `AuthenticationFails`, `ConnectionError`, `NotSyncing` or `AccountPaused`. Sending does not depend on the IMAP connection: a submitted message goes to the [outbox](/docs/sending/outbox-queue) and is delivered over SMTP even when syncing is switched off. Only a [paused](#pausing-accounts) account does not send.

An account in `unset` was switched off by the operator when `imap.disabled` is `true` and `authFailureDisabledAt` is `null`, and by EmailEngine when `authFailureDisabledAt` holds a timestamp.

### State Transitions

```mermaid
stateDiagram-v2
    [*] --> init
    init --> connecting
    connecting --> syncing: logged in
    syncing --> connected: sync finished
    connected --> syncing: periodic sync

    connecting --> authenticationError: login rejected
    authenticationError --> unset: failing for three days
    connecting --> connectError: server unreachable
    connected --> disconnected: connection dropped
```

EmailEngine leaves `authenticationError`, `connectError` and `disconnected` by going back to `connecting` for the next attempt. An account leaves `unset` only when somebody [turns syncing on](#disabling-and-enabling-accounts).

## Adding Accounts

[`POST /v1/account`](/docs/api/post-v-1-account) registers an account. `account` and `name` are required; send `"account": null` to have an ID generated. Registering an ID that exists updates that account, and the response says which of the two happened:

```json
{
  "account": "user123",
  "state": "new"
}
```

The credentials are not checked while the request is handled. The account connects afterwards, and wrong credentials show up as the `authenticationError` state. To test them first, see [Verifying credentials](#verifying-credentials).

A [limited license](/docs/licensing#limited-licenses-developer-plan-and-starter) (Developer plan or Starter) caps the number of accounts. A new account past the cap is refused with HTTP 403 and the code `EAccountLimit`.

### IMAP and SMTP with a Password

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
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password123"
      }
    }
  }'
```

See [IMAP/SMTP accounts](/docs/accounts/imap-smtp) for the connection settings, and for finding the server names of an address.

### OAuth2 with Tokens You Already Have

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@gmail.com",
    "oauth2": {
      "provider": "AAABhaBPHscAAAAH",
      "accessToken": "ACCESS_TOKEN_FROM_GOOGLE",
      "refreshToken": "REFRESH_TOKEN_FROM_GOOGLE",
      "auth": {
        "user": "john@gmail.com"
      }
    }
  }'
```

`provider` is the ID of an OAuth2 application registered in EmailEngine, shown under **Integrations** > **OAuth2 Apps**. It is neither the name of the provider nor the client ID from Google or Microsoft Entra. `auth.user` is required: it is the mailbox the tokens belong to. Add `expires`, the time the access token expires, when you know it; without it EmailEngine renews the access token before the first use.

See [OAuth2 Setup](/docs/accounts/oauth2-setup) for registering the application.

### OAuth2 Without Tokens (Authorization Redirect)

When your application does not hold the tokens yet, register the account with `oauth2.authorize` set to `true` and no `accessToken` or `refreshToken`. EmailEngine stores the request for 24 hours and answers with the provider's consent URL instead of an account record:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@gmail.com",
    "oauth2": {
      "provider": "AAABhaBPHscAAAAH",
      "authorize": true,
      "redirectUrl": "https://myapp.com/settings",
      "auth": {
        "user": "john@gmail.com"
      }
    }
  }'
```

**Response:**

```json
{
  "redirect": "https://accounts.google.com/o/oauth2/v2/auth?client_id=123456789.apps.googleusercontent.com&response_type=code&state=account%3Aadd%3AcVd7..."
}
```

Send the user to `redirect`. The account is created when they complete the consent screen, and the browser is then sent to `oauth2.redirectUrl` when one was given.

For a Gmail application the `email` field is passed to Google as the login hint. `authorize` is refused with HTTP 400 for the application-only providers (`gmailService` and `outlookService`), which have no consent screen.

The [hosted authentication form](/docs/accounts/hosted-authentication) wraps the same flow in a page of EmailEngine's own and is the usual choice; `authorize` is for applications that want the provider URL directly, for example to work around a [UPN mismatch on a shared mailbox](/docs/accounts/microsoft-365/shared-mailboxes).

### Service Accounts and Application Access

An account of a Google service account application or of an Outlook (application) app has no tokens of its own. Name the application and the mailbox:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@company.com",
    "oauth2": {
      "provider": "AAABhaBPHscAAAAI",
      "auth": {
        "user": "john@company.com"
      }
    }
  }'
```

See [Google Service Accounts](/docs/accounts/gmail/google-service-accounts) and [Outlook Application Access](/docs/accounts/microsoft-365/outlook-client-credentials).

### Authentication Server

With `useAuthServer: true` EmailEngine stores no credential and asks an HTTP endpoint of yours whenever it needs one:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@example.com",
    "imap": {
      "useAuthServer": true,
      "host": "imap.example.com",
      "port": 993,
      "secure": true
    },
    "smtp": {
      "useAuthServer": true,
      "host": "smtp.example.com",
      "port": 587,
      "secure": false
    }
  }'
```

See [Using an Authentication Server](/docs/accounts/authentication-server) for the protocol.

### Hosted Authentication Form

Generate a link, and let the user sign in or enter their password on a page that EmailEngine hosts:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "john@gmail.com",
    "name": "John Doe",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

The response carries the link in `url`. After the setup the browser returns to `redirectUrl`. See [Hosted Authentication](/docs/accounts/hosted-authentication).

### Admin Interface

1. Open **Accounts** and click **Add account**
2. In the **Add an account** dialog, enter a full name and, optionally, an account ID, then click **Continue**. Entering the ID of an existing account updates that account
3. On the hosted authentication form, choose **Connect with a password (IMAP)** or the sign-in button of an OAuth2 app
4. Complete the setup. The browser returns to the page of the new account

### Verifying Credentials

[`POST /v1/verifyAccount`](/docs/api/post-v-1-verifyaccount) connects to the IMAP and SMTP servers and logs in, without registering anything:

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
        "pass": "password123"
      }
    },
    "smtp": {
      "host": "smtp.example.com",
      "port": 587,
      "secure": false,
      "auth": {
        "user": "john@example.com",
        "pass": "password123"
      }
    }
  }'
```

Each protocol reports its own result. Here the IMAP password is wrong and the SMTP one works:

```json
{
  "imap": {
    "success": false,
    "error": "Command failed",
    "code": "AUTHENTICATIONFAILED",
    "responseText": "Invalid credentials"
  },
  "smtp": {
    "success": true
  }
}
```

`responseText` is the server's own answer. Add `"mailboxes": true` to the request to also get the folder listing of the mailbox.

## Retrieving Accounts

### Get One Account

```bash
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": "user123",
  "name": "John Doe",
  "email": "john@gmail.com",
  "type": "gmail",
  "app": "AAABhaBPHscAAAAH",
  "baseScopes": "imap",
  "state": "connected",
  "syncTime": "2026-12-15T10:30:00.000Z",
  "lastError": null,
  "authFailureDisabledAt": null,
  "path": "*",
  "imapIndexer": "full",
  "oauth2": {
    "provider": "AAABhaBPHscAAAAH",
    "auth": {
      "user": "john@gmail.com"
    },
    "accessToken": "******",
    "refreshToken": "******",
    "expires": "2026-12-15T11:30:00.000Z"
  },
  "counters": {
    "events": {
      "messageNew": 158,
      "messageSent": 42,
      "messageDeleted": 5
    }
  }
}
```

The example leaves out some fields. Passwords and tokens are always masked. The [accounts API overview](/docs/api-reference/accounts-api) describes every field.

### List Accounts

```bash
curl "https://emailengine.example.com/v1/accounts?page=0&pageSize=20" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 2,
  "page": 0,
  "pages": 1,
  "query": false,
  "state": "*",
  "accounts": [
    {
      "account": "user123",
      "name": "John Doe",
      "email": "john@gmail.com",
      "type": "gmail",
      "app": "AAABhaBPHscAAAAH",
      "state": "connected",
      "syncTime": "2026-12-15T10:30:00.000Z",
      "lastError": null
    },
    {
      "account": "user456",
      "name": "Jane Smith",
      "email": "jane@example.com",
      "type": "imap",
      "state": "unset",
      "authFailureDisabledAt": "2026-12-10T09:12:44.000Z",
      "lastError": {
        "response": "Invalid credentials",
        "serverResponseCode": "AUTHENTICATIONFAILED"
      }
    }
  ]
}
```

A list entry carries `authFailureDisabledAt` only when EmailEngine [switched the account off](#accounts-switched-off-after-authentication-failures).

These query parameters narrow the list. They combine with each other and with paging:

| Parameter | Description |
|-----------|-------------|
| `query` | Part of the account ID, the name or the address, in any letter case |
| `state` | An [account state](#account-states). From v2.91.1 it can be repeated to list accounts in any of several states |
| `domain` | The part of the address after the "@", subdomains included: `example.com` matches `user@example.com` and `user@eu.example.com`, but not `user@notexample.com`. A leading "@" is ignored. From v2.91.1 |
| `type` | `imap`, `sending` (SMTP only), `gmail`, `outlook`, `mailRu` or `delegated`; can be repeated. The OAuth2 types cover every app of that provider, service account apps included. An IMAP account whose syncing the operator switched off counts as `sending`. From v2.91.1 |
| `page`, `pageSize` | The zero-based page number, and the number of entries per page: 20 by default, at most 1000 |

For example, every Gmail and Outlook account that needs attention:

```bash
curl "https://emailengine.example.com/v1/accounts?type=gmail&type=outlook&state=authenticationError&state=connectError" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Updating Accounts

[`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account) changes only the top-level fields that the request carries:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe (Updated)",
    "email": "john.doe@gmail.com"
  }'
```

`expectedEmail` is set the same way. It restricts which address may be used the next time the account is set up through a [hosted authentication form](/docs/accounts/hosted-authentication#requiring-a-specific-address); send `null` to remove the restriction.

The same endpoint also takes `calendarSync`, `contactSync`, `taskSync` and `dav`, which control calendar, contacts and tasks access for the account. See [Calendars, contacts and tasks](/docs/calendars-contacts).

### Update Server Settings and Credentials

The `imap`, `smtp` and `oauth2` objects are replaced whole, unless the object carries `"partial": true`. A partial update merges the fields you send into the stored object, at every level:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "host": "imap.newserver.com"
    },
    "smtp": {
      "partial": true,
      "host": "smtp.newserver.com"
    }
  }'
```

:::warning[Set `partial` unless you send the whole object]
Without it, `{"imap": {"disabled": true}}` replaces the stored IMAP settings, and the host, the port, the credentials and the special folder paths are lost.
:::

To rotate a password, send the username next to the new password. The API requires `auth.user` whenever `auth` is present, in a partial update too:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "auth": {
        "user": "john@example.com",
        "pass": "new-password"
      }
    },
    "smtp": {
      "partial": true,
      "auth": {
        "user": "john@example.com",
        "pass": "new-password"
      }
    }
  }'
```

An application that runs its own OAuth2 flow stores new tokens the same way. `auth` with the username is required here too:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "oauth2": {
      "partial": true,
      "auth": {
        "user": "john@gmail.com"
      },
      "accessToken": "NEW_ACCESS_TOKEN",
      "refreshToken": "NEW_REFRESH_TOKEN"
    }
  }'
```

No separate reconnect is needed. A changed `imap` object reconnects the account, and so do new OAuth2 tokens when the account was in an error state or switched off. Since v2.96.0 a new refresh token alone is enough; before that the reconnect required a new access token.

### Enable Sub-Connections

EmailEngine watches one folder of an IMAP account in real time, usually the INBOX, and finds changes in the other folders on the periodic sync. Each folder listed in `subconnections` gets a connection of its own, so its changes are reported at once:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "subconnections": [
      "\\Sent",
      "Important",
      "Projects"
    ]
  }'
```

Every entry costs one more IMAP connection, and mail servers limit how many an account may have open. See [Sub-connections for selected folders](/docs/advanced/performance-tuning#sub-connections-for-selected-folders).

### Configure Path Filtering

`path` limits syncing to the listed folders. Changes in other folders produce no webhooks, but the API can still list, search and read them:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "path": [
      "INBOX",
      "\\Sent",
      "\\Drafts",
      "Important"
    ]
  }'
```

See [Limiting indexed folders](/docs/advanced/performance-tuning#limiting-indexed-folders).

If EmailEngine picks the wrong folder as Sent, Drafts, Junk, Trash or Archive, set the path yourself. See [Custom special folder paths](/docs/accounts/imap-smtp#custom-special-folder-paths).

## Reconnecting Accounts

EmailEngine retries `connectError` and `disconnected` accounts on its own, and reconnects an account when its credentials change. Request a reconnect yourself when you do not want to wait for the next retry, for example after a network problem was fixed:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123/reconnect \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reconnect": true}'
```

```json
{
  "reconnect": true
}
```

The existing connections are closed and new ones are set up. The state changes to `connecting` and then follows the result.

The answer is `{"reconnect": false}`, and nothing happens, when:

- the body does not carry `"reconnect": true`
- EmailEngine [switched the account off](#accounts-switched-off-after-authentication-failures) after repeated authentication failures. Supply working credentials or [resume](#resuming-an-account-through-the-api) the account instead

An account in `authenticationError` does not recover from a reconnect alone, because the stored credentials are still the rejected ones.

## Disabling and Enabling Accounts

### Disable Account

Set `imap.disabled` to stop syncing without deleting the account:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "disabled": true
    }
  }'
```

The connections are closed, no webhooks are sent for mailbox changes, and the account reports the state `unset`. An IMAP account can still send. The stored settings and the folder index are kept.

The flag works for every account type, Gmail API and Microsoft Graph accounts included, although those have no other IMAP settings. In the admin interface it is the **Disable IMAP** checkbox on the edit page of an IMAP account, or the **Pause** [bulk action](#filters-and-bulk-actions-in-the-admin-interface) for any account.

### Enable Account

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "partial": true,
      "disabled": false
    }
  }'
```

The account reconnects with the stored credentials. The mailbox is not indexed again from scratch.

### Accounts switched off after authentication failures

EmailEngine sets `imap.disabled` itself when an account has kept failing authentication for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default. This spares the mail server and the provider's token endpoint an endless series of failing logins. When it happens:

- The connection is closed, and the account reports the state `unset`
- `authFailureDisabledAt` in the [account object](/docs/api/get-v-1-account-account) holds the time. It is `null` for an account that the operator disabled
- `lastError` holds the last rejection, with the provider's answer in `lastError.response`
- An [`authenticationError`](/docs/webhooks/authenticationerror) webhook is sent for the switch-off, even though the same error was already reported
- A [reconnect](#reconnecting-accounts) request answers `{"reconnect": false}`
- The account page shows the alert "Syncing was switched off", and the accounts list the badge **Syncing switched off**

A [shared mailbox that uses the credentials of another account](/docs/accounts/microsoft-365/shared-mailboxes) is never switched off by itself. Only the account that owns the credentials is, and the shared mailboxes come back together with it.

Any of these turns syncing back on:

| Action | Credentials used |
|--------|------------------|
| Re-authorize the account through the [hosted authentication form](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account), or with **Re-authenticate** on the account page | New |
| Register the account again with `POST /v1/account` | New |
| [Update the account](#update-server-settings-and-credentials) with new OAuth2 tokens, a changed `imap.auth`, or a whole `imap` object | New |
| Save the account's edit form with new IMAP credentials | New |
| **Resume syncing** on the account page, or `PUT /v1/account/{account}/resume` | Stored |
| [Set `imap.disabled` to `false`](#enable-account) | Stored |

If the credentials are still rejected, the count starts again, and the account is switched off once more after the same time.

#### Resuming an account through the API

Since v2.85.0, [`PUT /v1/account/{account}/resume`](/docs/api/put-v-1-account-account-resume) lifts the switch-off and requests a reconnect with the stored credentials. It takes no body:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123/resume \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "resumed": true
}
```

The reconnect is requested, not completed, so watch the account state for the result. The endpoint lifts only a switch-off made by EmailEngine. Any other account, one that the operator set to send-only included, answers HTTP 409 with the code `NotSwitchedOff` and is left as it was.

#### Version history

| Version | Change |
|---------|--------|
| v2.79.3 | OAuth2 accounts are switched off too. Before, only IMAP accounts with a password were, and an OAuth2 account with a revoked grant was retried forever |
| v2.79.4 | Added `authFailureDisabledAt`, the recovery by re-authorization or updated tokens, **Resume syncing**, and the `{"reconnect": false}` answer |
| v2.79.5 | A partial update of `imap.auth` turns syncing back on. OAuth2 accounts registered with `"imap": false` are covered. Shared mailboxes that use another account's credentials are no longer switched off themselves |
| v2.82.1 | `GET /v1/account/{account}` reports a switched-off IMAP account with the type `imap`. Before, it answered `sending` with `sendOnly: true` |
| v2.85.0 | Added `PUT /v1/account/{account}/resume` |

v2.79.3 recorded no time for the OAuth2 accounts it switched off. A later version sets their `authFailureDisabledAt` to the time of its own first start.

## Pausing Accounts

A paused account stays registered, but nothing connects, syncs or sends for it, whatever its type, also after a restart (since v2.100.0). This is for the operator of the server, and there is no API request for it. Accounts that come with an [import](/docs/deployment/moving-servers) arrive paused, so that two servers do not use them at the same time.

```bash
emailengine accounts pause --account user123
emailengine accounts paused
emailengine accounts start --account user123
```

If EmailEngine is running, this applies at once. The [terminal console](/docs/configuration/console) lists the paused accounts and starts them.

While an account is paused:

- Its state is `paused`
- Requests for its mailbox, new submissions and requests for its OAuth2 token fail with HTTP 503 and the code `AccountPaused`
- Messages that are already in the [outbox](/docs/sending/outbox-queue) wait. EmailEngine looks at them again every minute, which does not use up their delivery attempts
- Its sessions on the [IMAP proxy](/docs/receiving/imap-proxy-server) are closed, and new ones are refused
- An account that signs in through it, such as a shared mailbox, cannot use its credentials

After the start, EmailEngine syncs the changes it missed and sends their webhooks.

:::note[The Pause button does something else]
The **Pause** [bulk action](#filters-and-bulk-actions-in-the-admin-interface) of the admin interface [disables syncing](#disable-account). Such an account is `unset`, not `paused`, and can still send. `emailengine accounts start` does not start it.
:::

## Flushing Accounts

[`PUT /v1/account/{account}/flush`](/docs/api/put-v-1-account-account-flush) deletes the stored index of an account and builds it again. Use it to repair a broken index, to get `messageNew` webhooks for messages that are already in the mailbox, or to change the [indexer](/docs/accounts/imap-indexers) of an account:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123/flush \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "flush": true,
    "notifyFrom": "2026-01-01T00:00:00.000Z",
    "imapIndexer": "full"
  }'
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `flush` | boolean | Must be `true`, or nothing happens |
| `notifyFrom` | string | Send `messageNew` webhooks for messages received after this date. Defaults to the time of the flush, so existing messages are not reported. IMAP accounts only: Gmail API and Microsoft Graph accounts never report messages that were there before |
| `imapIndexer` | string | `full` or `fast`. Keeps the current indexer when left out. IMAP accounts only |

The account is `paused` for a few seconds, then reconnects, syncs, and sends [`accountInitialized`](/docs/webhooks/accountinitialized) again. Message IDs stay the same.

Only one flush can run at a time on an instance. A second request meanwhile fails with HTTP 429 and the code `LockFail`.

## Deleting Accounts

```bash
curl -X DELETE https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": "user123",
  "deleted": true
}
```

[`DELETE /v1/account/{account}`](/docs/api/delete-v-1-account-account) closes the connections and removes the account from EmailEngine together with its credentials, its index and logs, its templates, its exports, the access tokens bound to it, and the messages waiting in its outbox. Its Microsoft Graph subscription or Gmail watch is removed at the provider. EmailEngine sends an [`accountDeleted`](/docs/webhooks/accountdeleted) webhook. This cannot be undone.

The mailbox itself is not touched. The OAuth2 grant at the provider also stays, unless you ask for its revocation.

### Revoking the OAuth2 Grant

The `revoke` query parameter asks the provider to revoke the grant before the account is deleted. It takes two values:

| Value | Effect |
|-------|--------|
| `true` | Attempts the revocation, then deletes the account whatever the outcome |
| `required` | Deletes the account only once the grant is gone. Otherwise the request fails and the account and its credentials are kept, so it can be retried (since v2.87.0) |

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/user123?revoke=required" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

When `revoke` is set, the response reports the outcome under `revocation` (since v2.87.0; before that the response was the same whatever the provider answered):

```json
{
  "account": "user123",
  "deleted": true,
  "revocation": {
    "attempted": true,
    "revoked": true,
    "status": 200
  }
}
```

| Field | Description |
|-------|-------------|
| `attempted` | Whether the provider was asked to revoke the grant |
| `revoked` | Whether the provider confirmed the revocation |
| `status` | HTTP status of the provider's answer, when one arrived |
| `reason` | Why the grant was not revoked, see below |
| `error` | The OAuth2 error code the provider returned, or the network error code |

| `reason` | Meaning | Deleted with `revoke=required` |
|----------|---------|-------------------------------|
| `NotOAuth2` | Not an OAuth2 account | Yes |
| `ServiceAccount` | A Google Workspace service account, which holds no per-user grant | Yes |
| `TokenInvalid` | The provider reports the token as already revoked or expired | Yes |
| `NoToken` | No stored token to revoke with | No, `409` |
| `AppNotFound`, `AppError` | The OAuth2 application is missing or could not be loaded | No, `409` |
| `Unsupported` | The provider offers no revocation endpoint. This is the case for Microsoft accounts | No, `409` |
| `ProviderRefused` | The provider answered with an error | No, `502` |
| `RequestFailed` | No answer from the provider | No, `502` |

Google and, since v2.98.0, Mail.ru offer revocation. Mail.ru confirms it even for a token it no longer knows, so there `revoked` means that the request was accepted. Microsoft has no API that revokes a single grant, so `revoke=required` always refuses to delete a Microsoft account. Use `revoke=true` there, and have the user remove the application at https://myapps.microsoft.com.

A refused `revoke=required` request answers with the code `RevocationNotConfirmed` and carries the outcome in `info.revocation`:

```json
{
  "statusCode": 502,
  "error": "Bad Gateway",
  "message": "The OAuth2 grant was not revoked, so the account was not deleted",
  "code": "RevocationNotConfirmed",
  "info": {
    "revocation": {
      "attempted": true,
      "revoked": false,
      "reason": "RequestFailed",
      "error": "ETIMEDOUT"
    }
  }
}
```

`409` means nothing could be asked, and the account was left as it was. `502` means the provider was asked and did not confirm; a retry can succeed. Before asking, EmailEngine stops the account's Gmail watch, so after a `502` it reconnects the account to set the watch up again.

## Monitoring Account Health

![Account page in the admin interface: actions, the Connected badge, and the IMAP and SMTP settings](/img/screenshots/account-page.png)
*The account page shows the state, the time of the last sync, and the last error when there is one*

To be told about a problem when it happens, subscribe to the [`authenticationError`](/docs/webhooks/authenticationerror) and [`connectError`](/docs/webhooks/connecterror) webhooks, or follow the [account state stream](/docs/api-reference/accounts-api#streaming-account-state-changes).

A periodic check needs two lists. Accounts in `authenticationError` wait for someone to fix the credentials. Accounts that have failed for longer have been [switched off](#accounts-switched-off-after-authentication-failures) and report `unset`, so look for those with `authFailureDisabledAt`:

```bash
#!/bin/bash

API=https://emailengine.example.com
AUTH="Authorization: Bearer YOUR_ACCESS_TOKEN"

curl -s "$API/v1/accounts?state=authenticationError&pageSize=1000" -H "$AUTH" |
  jq -r '.accounts[] | "\(.account) (\(.email)) is failing authentication"'

curl -s "$API/v1/accounts?state=unset&pageSize=1000" -H "$AUTH" |
  jq -r '.accounts[] | select(.authFailureDisabledAt) | "\(.account) (\(.email)) was switched off at \(.authFailureDisabledAt)"'
```

`connectError` and `disconnected` are retried automatically, so alert on those only when an account stays there for several checks in a row. `lastError` names the cause; see [Account troubleshooting](/docs/accounts/troubleshooting).

## Bulk Operations

### Filters and bulk actions in the admin interface

![The Accounts page with the Status, Type and Domain filters above the list, two accounts selected, and a bar with Reconnect, Pause, Resume and Delete](/img/screenshots/accounts-bulk-actions.png)
*The filters are above the list. Selecting accounts opens the bar with the bulk actions*

From v2.91.1, the **Accounts** page has three filters above the list: **Status**, **Type** and **Domain**. A filter applies when its menu closes, and Escape discards the change. The filters are part of the page address, so a filtered view can be bookmarked or shared.

Selecting accounts opens a bar at the bottom of the window with these actions. Each one works through the accounts one by one, shows its progress, can be stopped, and ends with a list of what happened to each account:

| Action | Effect |
|--------|--------|
| **Reconnect** | [Reconnects](#reconnecting-accounts) each account |
| **Pause** | Switches syncing off, like [`imap.disabled`](#disable-account). An IMAP account can still send |
| **Resume** | Switches syncing back on, also for accounts that EmailEngine [switched off](#accounts-switched-off-after-authentication-failures) |
| **Delete** | [Deletes](#deleting-accounts) the accounts after you type "delete". An option also revokes the OAuth2 grants, like `revoke=true` |

An action that does not apply to an account, such as **Pause** on an SMTP-only account, skips it and says why. The selection covers the current page only. To act on more accounts at once, add `pageSize` (up to 250) to the address of the list.

### Scripts

The API has no bulk endpoints for accounts, so a script sends one request per account. Pace the requests: every new or changed account opens connections to its mail server, and every deleted one sends its own `accountDeleted` webhook.

Add accounts from a CSV file with an account ID, an address and a password on each line. `jq` builds the request, so special characters in a password are escaped:

```bash
#!/bin/bash

while IFS=, read -r id email password; do
  jq -n --arg id "$id" --arg email "$email" --arg pass "$password" '{
    account: $id,
    name: $email,
    email: $email,
    imap: { host: "imap.example.com", port: 993, secure: true, auth: { user: $email, pass: $pass } },
    smtp: { host: "smtp.example.com", port: 465, secure: true, auth: { user: $email, pass: $pass } }
  }' | curl -s -X POST https://emailengine.example.com/v1/account \
    -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d @-
  sleep 1
done < accounts.csv
```

Apply the same change to every account, here a sub-connection for the Sent folder:

```bash
#!/bin/bash

curl -s "https://emailengine.example.com/v1/accounts?pageSize=1000" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" |
  jq -r '.accounts[].account | @uri' |
  while read -r account; do
    curl -s -X PUT "https://emailengine.example.com/v1/account/$account" \
      -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
      -H "Content-Type: application/json" \
      -d '{"subconnections": ["\\Sent"]}'
    sleep 0.5
  done
```

For more than 1000 accounts, repeat the listing with `page=1`, `page=2` and so on until the number of pages in the `pages` field is reached.

## See Also

- [Account types](/docs/accounts) - Choosing between IMAP, OAuth2, and the native provider APIs
- [Hosted authentication](/docs/accounts/hosted-authentication) - Letting EmailEngine collect credentials from the user
- [IMAP indexers](/docs/accounts/imap-indexers) - What a flush rebuilds, and which changes each indexer detects
- [Troubleshooting accounts](/docs/accounts/troubleshooting) - Diagnosing a connection that will not come up
- [Accounts API](/docs/api-reference/accounts-api) - The same operations as a reference
