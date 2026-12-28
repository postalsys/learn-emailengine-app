---
title: "authenticationError"
sidebar_position: 19
description: "Webhook event triggered when EmailEngine fails to authenticate an email account"
---

# authenticationError

The `authenticationError` webhook event is triggered when EmailEngine fails to authenticate an email account. It is the signal that credentials have stopped working and that someone has to act, because EmailEngine cannot repair a rejected password or a revoked OAuth2 grant on its own.

## When This Event is Triggered

The `authenticationError` event fires when a credential is refused:

- An IMAP server refuses the login
- The provider refuses to renew the account's OAuth2 access token, whether the account uses IMAP, the Gmail API or Microsoft Graph
- The Gmail API or Microsoft Graph rejects the access token
- An [external authentication server](/docs/accounts/authentication-server) refuses to return credentials for the account

A failure that is the service's rather than the credential's is not an authentication error, and is retried instead:

| Failure | Reported as | Since |
|---------|-------------|-------|
| The token endpoint or the authentication server cannot be reached, or answers 408, 429 or a 5xx status | [`connectError`](/docs/webhooks/connecterror) for an IMAP account, nothing for a Gmail API or Microsoft Graph account | 2.80.0 |
| The IMAP server cannot serve the login: a `NO` with one of the RFC 5530 codes `UNAVAILABLE`, `SERVERBUG`, `INUSE` or `LIMIT`, or Exchange Online's `User is authenticated but not connected.` | `connectError` | 2.80.1 |

Earlier releases sent this event for each of them, followed by [`authenticationSuccess`](/docs/webhooks/authenticationsuccess) once the service recovered.

EmailEngine reports the **first occurrence** of a failure and suppresses repeats. A run of identical failures produces one webhook, followed by a second one only if the account is still failing when it is [switched off](#parked-after-repeated-failures). See [Webhook Deduplication](#webhook-deduplication) for the exact rule.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string or null | Yes | The configured EmailEngine service URL. `null` when the `serviceUrl` setting is empty |
| `account` | string | Yes | Account ID that failed authentication |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `event` | string | Yes | Always `authenticationError` |
| `data` | object | Yes | Error details (see below) |

### Error Data Fields (`data` object)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `response` | string | No | The error text: the IMAP server's response line as received, with its command tag and response code, the provider's error message, or for a token renewal a summary in the form `Token request failed for gmail (refresh_token, HTTP 400): invalid_grant - Token has been expired or revoked.`. Missing when the server or the API gave no text |
| `serverResponseCode` | string | No | Code identifying the failure. Either a response code from the IMAP server or one of EmailEngine's own codes listed below. Missing when the IMAP server sent no response code |
| `tokenRequest` | object | No | Details of the failed token request, with `serverResponseCode` set to `OauthRenewError` or, since v2.96.0, `TokenGenerationError` |

There is no event ID in the body. EmailEngine sends it in the `X-EE-Wh-Event-Id` request header. See [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

### Token Request Object (`tokenRequest`)

When an OAuth2 token renewal fails, the request that failed is described here. Fields that do not apply are left out. Before v2.96.0 only IMAP accounts reported it; a Gmail API or Microsoft Graph account sent the `TokenGenerationError` code alone.

| Field | Type | Description |
|-------|------|-------------|
| `url` | string | Token endpoint the request went to |
| `method` | string | HTTP method, `post` |
| `grant` | string | OAuth2 grant type: `refresh_token`, or `client_credentials` for an [Outlook application with application access](/docs/accounts/microsoft-365/outlook-client-credentials) |
| `provider` | string | OAuth2 provider of the application, for example `gmail`, `gmailService`, `outlook` or `mailRu` |
| `status` | number | HTTP status code from the token endpoint |
| `clientId` | string | OAuth2 client ID of the application |
| `scopes` | array | OAuth2 scopes the application is configured with |
| `response` | object | The token endpoint's JSON response body, typically with `error` and `error_description` |
| `authority` | string | Microsoft only: the tenant or authority the request was made against |
| `googleProjectId` | string | Google only: the Cloud project of the application, when it is configured |
| `serviceClient`, `serviceClientEmail`, `signer` | string | Google service accounts only: the service account the token was requested for, and how the request was signed |
| `flag` | object | A problem with the OAuth2 application that EmailEngine recognized in the response, such as an API that is not enabled: `message`, `code` and, when there is a page to fix it on, `url`. The same flag is shown on the application's page |
| `userFlag` | object | Set when the provider answered `invalid_grant`, which means that this account's authorization is gone: `message`, `description` and, for Microsoft, `code`. The account page shows it as well |

## Server Response Codes

`serverResponseCode` values set by EmailEngine itself:

| Code | Account type | Description |
|------|--------------|-------------|
| `OauthRenewError` | IMAP with OAuth2 | The provider refused to renew the access token, with a 4xx status other than 408 or 429. `tokenRequest` carries the details |
| `ApiRequestError` | Gmail API, Microsoft Graph | The provider rejected the access token when EmailEngine fetched the account profile |
| `TokenGenerationError` | Gmail API, Microsoft Graph | The same refusal on an API account. `tokenRequest` carries the details since v2.96.0 |
| `HTTPRequestError` | Any, with an authentication server | The [authentication server](/docs/accounts/authentication-server) refused to return credentials for the account: a 4xx status other than 408 or 429, or a response that could not be used |

For an IMAP login failure the code is whatever the server sent in its response, if it sent one. The values are defined by RFC 5530 and the server, not by EmailEngine. Ones you will see:

| Code | Description |
|------|-------------|
| `AUTHENTICATIONFAILED` | The server rejected the credentials |
| `AUTHORIZATIONFAILED` | The credentials were accepted but the user is not allowed to use them for this mailbox |
| `EXPIRED` | The password has expired and must be changed |
| `WEBALERT` | Gmail: a web login is required before IMAP access is allowed |

`UNAVAILABLE`, `SERVERBUG`, `INUSE` and `LIMIT` never appear here: a login refused with one of those is the server's problem, and since 2.80.1 it is reported as [`connectError`](/docs/webhooks/connecterror).

A server that sends a bare `NO` without a response code produces a payload with `response` but no `serverResponseCode`.

## Example Payload (IMAP Authentication)

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "user123",
  "date": "2026-12-15T10:24:18.412Z",
  "event": "authenticationError",
  "data": {
    "response": "3 NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)",
    "serverResponseCode": "AUTHENTICATIONFAILED"
  }
}
```

## Example Payload (OAuth2 Token Renewal)

An IMAP account whose stored Google refresh token has been revoked. A Gmail API account reports the same failure with `serverResponseCode` set to `TokenGenerationError`:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "gmail-user456",
  "date": "2026-12-15T11:45:00.000Z",
  "event": "authenticationError",
  "data": {
    "response": "Token request failed for gmail (refresh_token, HTTP 400): invalid_grant - Token has been expired or revoked.",
    "serverResponseCode": "OauthRenewError",
    "tokenRequest": {
      "url": "https://oauth2.googleapis.com/token",
      "method": "post",
      "grant": "refresh_token",
      "provider": "gmail",
      "status": 400,
      "clientId": "123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com",
      "scopes": [
        "https://mail.google.com/"
      ],
      "response": {
        "error": "invalid_grant",
        "error_description": "Token has been expired or revoked."
      },
      "userFlag": {
        "message": "Failed to renew the access token for the user",
        "description": "Refresh token has expired or been revoked."
      }
    }
  }
}
```

## Example Payload (API Request Error)

A Microsoft Graph account whose access token was rejected:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "outlook-user789",
  "date": "2026-12-15T12:20:00.000Z",
  "event": "authenticationError",
  "data": {
    "response": "The access token has expired or is not yet valid.",
    "serverResponseCode": "ApiRequestError"
  }
}
```

## Handling the Event

Branch on `serverResponseCode`. EmailEngine's own codes mean an OAuth2 grant or an external credential source is gone, which only the user or the operator can fix; an IMAP code means a password problem:

```javascript
async function handleAuthenticationError(event) {
  const { account, data } = event;

  switch (data.serverResponseCode) {
    case 'OauthRenewError':
    case 'TokenGenerationError':
    case 'ApiRequestError':
      // The OAuth2 grant is gone. Only the user can grant a new one
      await sendUserNotification(account, 'Please reconnect your email account');
      break;
    case 'HTTPRequestError':
      // The authentication server refused the account
      await notifyAdmin(account, data);
      break;
    case 'AUTHENTICATIONFAILED':
    case 'EXPIRED':
      // Password accounts: the password changed, was revoked or expired
      await sendUserNotification(account, 'Please update your email password');
      break;
    default:
      await notifyAdmin(account, data);
  }
}
```

## Error Recovery

### Parked After Repeated Failures

An account that keeps failing authentication is eventually stopped rather than retried forever. Once the first error in the current run is older than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time) (3 days by default), EmailEngine sets `imap.disabled` on the account, records the reason as its last error, and closes the connection. That protects the mail server from a pointless login loop, and the provider's token endpoint from a refresh loop for a grant that has been revoked.

This covers every account type, including Gmail API and Microsoft Graph accounts. Before EmailEngine 2.79.3 it only reached accounts with stored IMAP settings, so a revoked OAuth2 grant was retried indefinitely; the first restart onto a newer release switches off every such account on its next failed refresh and sends one event for each.

A delegated account, a shared mailbox that borrows another account's OAuth2 grant, is not switched off itself. The failures are the owner's, so the owner is what gets switched off, and re-authorizing it brings the shared mailboxes back with it (since v2.79.5).

EmailEngine sends a webhook for the switch-off even though the error itself has not changed, so a second `authenticationError` for an account that has been failing for days means the account went offline. The payload is the same error as before, with nothing in it to mark the difference. [Get Account](/docs/api/get-v-1-account-account) reports what changed:

| Field | Value on a switched-off account |
|-------|--------------------------------|
| `authFailureDisabledAt` | Time syncing was switched off (since v2.79.4). Absent for every other account, which tells an automatic switch-off from the operator's own [send-only switch](/docs/accounts/managing-accounts#disabling-and-enabling-accounts), as both set `imap.disabled` |
| `state` | `unset`, the same state as an account with no IMAP or OAuth2 configuration at all |
| `lastError.description` | "IMAP was disabled for the account due to exceeding the authentication error threshold" |

A handler that has to tell the two apart checks the account first:

```javascript
async function isSwitchedOff(account) {
  const response = await fetch(
    `https://emailengine.example.com/v1/account/${encodeURIComponent(account)}`,
    { headers: { Authorization: `Bearer ${process.env.EE_TOKEN}` } }
  );
  const accountData = await response.json();

  // Set only when EmailEngine switched the account off. Nothing reconnects it
  // until it is re-authorized or resumed
  return !!accountData.authFailureDisabledAt;
}
```

### Re-authenticating an Account

Supplying working credentials lifts the switch-off and reconnects the account, without a separate step to clear `imap.disabled`:

- **Re-authorizing an OAuth2 account** through the [hosted authentication form](/docs/accounts/hosted-authentication), the "Re-authenticate" button on its admin page, or a [`POST /v1/account`](/docs/api/post-v-1-account) with a fresh `oauth2` block for the existing account ID. Since v2.96.0 a new `refreshToken` is enough; earlier releases reconnected only when the block carried a new `accessToken`
- **Saving new IMAP settings** for a password account with [`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account). The `imap` object you send replaces the stored one, so it carries no `disabled` flag unless you add one. A partial update that changes `imap.auth` lifts the switch-off as well:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imap": {
      "host": "imap.example.com",
      "port": 993,
      "secure": true,
      "auth": {
        "user": "user@example.com",
        "pass": "new-password"
      }
    }
  }'
```

- **Resume syncing** in the admin interface. The account page of a switched-off account shows a "Syncing was switched off" alert with the time, and a "Resume syncing" button that lifts the flag and reconnects with the stored credentials. Use it when the credentials were fixed on the provider's side, for example a password reset back to the stored value. [List Accounts](/docs/api/get-v-1-accounts) carries `authFailureDisabledAt` on every switched-off account, so they can be found without opening each one.

A plain [reconnect](/docs/accounts/managing-accounts#reconnecting-accounts) is not enough. `PUT /v1/account/{account}/reconnect` answers `{"reconnect": false}` for a switched-off account instead of scheduling anything, and the "Reconnect" button on the account page is disabled, because a reconnect would only repeat the failing login.

An explicit `{"imap": {"partial": true, "disabled": false}}` still works and is the right call only when the credentials are already correct; sent without working credentials it starts a new run of failures that parks the account again once the window passes.

## Webhook Deduplication

EmailEngine stores the last error for each account, readable as `lastError` on [Get Account](/docs/api/get-v-1-account-account), and compares each new failure against it. By the time the webhook arrives, `state` and `lastError` already hold the failure it reports:

1. **First occurrence** - Reported at once, and the stored error is set
2. **Same code** - A failure with the same `serverResponseCode` as the stored error is treated as a repeat and not reported, even if `response` differs. A server that varies its message from attempt to attempt therefore produces one webhook
3. **Different code** - A different `serverResponseCode` is a new failure and is reported
4. **No code** - When neither error carries a code, the whole `data` object is compared, and any difference is reported
5. **Recovery** - A successful login sends [`authenticationSuccess`](/docs/webhooks/authenticationsuccess) and clears the stored error, so the next failure is a first occurrence again
6. **Switch-off** - The failure that [switches the account off](#parked-after-repeated-failures) is reported even though the error is unchanged

So a run of failures produces one webhook, and a second one only if the account is still failing three days later. That makes it safe to alert on without rate limiting on your end.

## Related Events

- [authenticationSuccess](/docs/webhooks/authenticationsuccess) - Triggered when authentication succeeds
- [connectError](/docs/webhooks/connecterror) - Triggered when the connection fails, or the credential service could not be reached
- [accountAdded](/docs/webhooks/accountadded) - Triggered when a new account is registered
- [accountDeleted](/docs/webhooks/accountdeleted) - Triggered when an account is removed

## See Also

- [Webhooks Overview](/docs/webhooks/overview) - Configuring the webhook URL and the `webhookEvents` allowlist
- [Account Management](/docs/accounts/managing-accounts) - Account states, reconnecting, and disabling and enabling accounts
- [Max IMAP Auth Failure Time](/docs/configuration/environment-variables#max-imap-auth-failure-time) - The window after which a failing account is switched off
- [OAuth2 Token Management](/docs/accounts/oauth2-token-management) - Why refresh tokens stop working and how to get new ones
- [Troubleshooting](/docs/troubleshooting) - Diagnosing accounts that fail to authenticate
