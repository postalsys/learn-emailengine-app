---
title: OAuth2 Token Management
sidebar_position: 8
description: How EmailEngine renews OAuth2 tokens, how to use them with other Google and Microsoft APIs, and how to keep a Microsoft client secret from expiring
---

# OAuth2 Token Management

EmailEngine stores the OAuth2 tokens of its accounts and renews them on its own. This page explains when that happens and when it fails, how to read an access token to call other Google or Microsoft APIs with it, and how to notice an expiring Microsoft client secret in time.

The tokens are kept in Redis, encrypted only when [`EENGINE_SECRET`](/docs/deployment/encryption) is set. To keep them outside EmailEngine altogether, use an [authentication server](/docs/accounts/authentication-server).

## Token Refresh

EmailEngine renews an access token that has expired, or expires within 30 seconds, before it uses it: when it opens an IMAP or SMTP connection, when it calls the Gmail API or Microsoft Graph, and when you [request the token](#get-an-access-token) through the API. The new token is stored together with its expiry time, and so is a new refresh token if the provider sent one.

A renewal can fail in two ways:

- **The provider refuses it**, for example because the user revoked the grant. The account enters the `authenticationError` state and sends an [`authenticationError`](/docs/webhooks/authenticationerror) webhook with the provider's answer in `tokenRequest` (for Gmail API and Microsoft Graph accounts since v2.96.0). The user has to [authorize the account again](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account)
- **The provider is unavailable**: it cannot be reached, or answers 408, 429 or a 5xx status. EmailEngine tries again later, and the credentials are not reported as broken (since v2.80.0)

An account whose renewals are refused for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default, is switched off. See [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

Deleting an account removes its tokens from EmailEngine, but the grant at the provider stays unless you ask for it to be revoked. See [Revoking the OAuth2 Grant](/docs/accounts/managing-accounts#revoking-the-oauth2-grant).

## Token Lifetime

| Provider | Access token | Refresh token in use | Refresh token not in use |
|----------|--------------|----------------------|--------------------------|
| Google | 1 hour | No fixed lifetime | Expires after 6 months |
| Microsoft | About 1 hour | Replaced on every renewal, no fixed lifetime | Expires after 90 days |
| Mail.ru | 1 hour | See [Mail.ru](/docs/accounts/mail-ru) | |

A connected account renews its access token regularly, which also keeps its refresh token in use.

### Google

These end a Google refresh token early:

- The user removes the application in the settings of their Google account
- The user changes the password of the Google account
- The user limited the access to a period of time, and it is over
- More refresh tokens were issued: Google keeps the newest 100 for each combination of account and client ID
- The application is **External** and still in the **Testing** status on the **Audience** page of the Google Auth Platform. Its refresh tokens expire after 7 days. Publish it to get long-lived ones

### Microsoft

These end a Microsoft refresh token early:

- The user removes the application at https://myapps.microsoft.com, or signs out of all sessions
- The user's password is changed, or the user is disabled
- An administrator disables or removes the application under **Enterprise applications** in Microsoft Entra
- A new Conditional Access or multifactor authentication policy requires another sign-in

## Using the Tokens with Other APIs

An application that needs more than email can use the access token of an account for other APIs of the same provider, such as Google Drive or OneDrive. The user then signs in once, and EmailEngine is the only place that holds the refresh token.

Calendars, contacts and tasks do not need this. EmailEngine has [its own API](/docs/calendars-contacts) for them.

### Step 1: Allow Token Access

The endpoint that returns access tokens is off by default. To turn it on, open **Configuration** > **Security**, check **Allow OAuth2 token access via API**, and click **Save changes**. On a new instance, `EENGINE_ENABLE_OAUTH_TOKENS_API=true` does the same at the first start; once the setting has been saved, the stored value is used.

:::warning[What this opens]
An unrestricted [API token](/docs/api-reference/access-tokens) can then read the OAuth2 access token of every account it reaches, and with it everything those users granted. A token with restricted permissions is always refused. The setting itself cannot be changed through the API.
:::

### Step 2: Request the Scopes

Register the extra scopes at the provider, and add them to the OAuth2 app in EmailEngine. EmailEngine requests only the scopes it is configured with, so a permission that is only added at the provider never ends up in a token.

1. **At the provider**, add the scopes on the **Data Access** page of the **Google Auth Platform**, or as delegated permissions under **API permissions** of the Microsoft Entra app registration. For Google, also enable the API in the project under **APIs & Services** > **Enabled APIs & services**
2. **In EmailEngine**, open the app under **Integrations** > **OAuth2 Apps**, click **Edit app**, and type each scope into the **Custom** row of the **Access** card. The API field is `extraScopes`

| Provider | Example scope | Gives access to |
|----------|---------------|-----------------|
| Google | `https://www.googleapis.com/auth/drive.readonly` | Google Drive, read only |
| Google | `https://www.googleapis.com/auth/postmaster.readonly` | Gmail Postmaster Tools |
| Microsoft | `https://graph.microsoft.com/Files.Read` | The user's OneDrive files |

:::warning[Microsoft needs the MS Graph API connection]
Microsoft issues an access token for one service only. The token of an app with the **IMAP and SMTP** connection works for IMAP and SMTP and nothing else, whatever scopes were granted. To call other Microsoft Graph APIs, use an app with the **MS Graph API** connection. See [Custom Scopes](/docs/accounts/oauth2-setup#custom-scopes).
:::

Accounts that were added before have not granted the new scopes. Have their users [authorize again](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account).

### Step 3: Get an Access Token {#get-an-access-token}

[`GET /v1/account/{account}/oauth-token`](/docs/api/get-v-1-account-account-oauthtoken) returns an access token that is valid now, renewing it first when needed:

```bash
curl https://emailengine.example.com/v1/account/user123/oauth-token \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": "user123",
  "user": "user@example.com",
  "accessToken": "ya29.a0AVA9y1sXQEXAMPLEACCESSTOKEN",
  "provider": "gmail",
  "app": "AAABhaBPHscAAAAH",
  "registeredScopes": ["https://mail.google.com/", "https://www.googleapis.com/auth/drive.readonly"],
  "expires": "2026-12-15T14:25:27.780Z",
  "cached": true
}
```

| Field | Description |
|-------|-------------|
| `account` | Account ID |
| `user` | The username of the mailbox |
| `accessToken` | The access token. Absent when an [authentication server](/docs/accounts/authentication-server) returned a password instead |
| `provider` | `gmail`, `gmailService`, `outlook`, `outlookService` or `mailRu` |
| `app` | ID of the OAuth2 application. Absent for old applications whose ID is the provider name |
| `registeredScopes` | The scopes that were granted |
| `expires` | When the token expires. You can keep using it until then. Absent for a token from an authentication server |
| `cached` | `false` when this request renewed the token, `true` when the stored one was still valid |

These errors are specific to this endpoint:

| Status | `code` | Meaning |
|--------|--------|---------|
| 403 | `ApiEndpointDisabled` | The endpoint is [switched off](#step-1-allow-token-access) |
| 403 | `AccountNotOAuth2` | The account does not use OAuth2 |
| 403 | `OauthRenewError` | The provider refused to renew the token. `tokenRequest` holds its answer, and the user has to authorize again |
| 503 | `OauthRenewUnavailable` | The provider could not be reached or is throttling. Try again later |
| 403, 503 | `AuthServerError`, `AuthServerUnavailable` | The same two cases for an [authentication server](/docs/accounts/authentication-server#what-happens-on-failure) |
| 403 | `ApplicationCredentialToken` | An account of an Outlook (application) app. Its token opens every mailbox of the organization, so an API token bound to one account is refused |

### Step 4: Call the Provider's API

List files in Google Drive:

```bash
TOKEN=$(curl -s https://emailengine.example.com/v1/account/user123/oauth-token \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" | jq -r .accessToken)

curl "https://www.googleapis.com/drive/v3/files?pageSize=10" \
  -H "Authorization: Bearer $TOKEN"
```

List files in OneDrive, with an account of an MS Graph API app:

```javascript
const tokenResponse = await fetch('https://emailengine.example.com/v1/account/user456/oauth-token', {
  headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' }
});
const { accessToken } = await tokenResponse.json();

const filesResponse = await fetch('https://graph.microsoft.com/v1.0/me/drive/root/children', {
  headers: { Authorization: `Bearer ${accessToken}` }
});
const { value: files } = await filesResponse.json();

console.log(files.map(file => file.name));
```

## Microsoft Client Secret Expiry {#client-secret-expiry}

The client secret of a Microsoft application expires, 24 months after it was created at the latest. From then on EmailEngine cannot renew any access token, and every account of the application stops at once. Replace the secret before that date:

1. In the Microsoft Entra admin center, create a new secret under **Certificates & secrets**. An application can have several valid secrets at a time, so the old one keeps working
2. Paste the **Value** of the new secret into the app form in EmailEngine, and save
3. Delete the old secret in Microsoft Entra

The users do not have to sign in again, because refresh tokens belong to the application and not to its secret. The same steps repair an application whose secret has already expired. Only accounts that failed for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default, stay [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) after the repair. Select them on the **Accounts** page and use **Resume**.

Since v2.96.0, EmailEngine finds out when the client secret of each Microsoft OAuth2 app (providers `outlook` and `outlookService`) expires, and warns before the date. Apps of other providers are not checked.

### How EmailEngine reads the date

An app registration can read itself in Microsoft Entra without any API permission. EmailEngine requests a client credentials token for the app and reads the app's registration from Microsoft Graph, which lists every client secret with its end date and a hint, the first three characters of the secret. The secret whose hint matches the one EmailEngine holds is the one it reports, so the other secrets an app has while it is being rotated are left out. When two secrets share the hint, the earlier end date is used. When Microsoft Graph lists no hints at all, the earliest end date stands in.

The registration exists only in the app's home tenant:

- An app with a **Directory (tenant) ID** (every Outlook application app, and a delegated app limited to one organization) is looked up in that tenant
- An app whose **Supported account types** are `common`, `organizations` or `consumers` is looked up in the home tenant found on an earlier check, then in the tenants of a random sample of up to 20 of its accounts, then in the tenant that the app's service principal names as its owner

EmailEngine checks an app when it is created, when it is saved with a new client secret, client ID, tenant or Azure cloud environment, and once a day after that. Use **Check now** on the app's page to check at once.

A check that fails never marks the app or its accounts as failing authentication. A network error keeps the date read by the previous check.

### Warnings in the admin interface

The app's page in **OAuth2 Apps** has a **Client secret expires** row in its Credentials list, with the date, where it came from (read from Microsoft Entra, with the time of the last check, or entered by hand) and a status badge: **Valid**, **Expires in N days**, **Expired**, **Not listed**, **Not checked yet** or **Expiry unknown**.

![The Credentials card of an Outlook app, with the client secret expiry date, an Expires in 20 days badge, and the Save date and Check now buttons](/img/screenshots/providers/outlook-secret-expiry.png)

From 30 days before the date:

- The app's page shows a notice with a **Replace secret** button, which opens the app form
- The OAuth2 Apps list shows a badge with the days left under the app's status
- The page of each account that uses the app shows a key icon beside the app, with the alert text as its tooltip
- Every admin page shows an alert: "The client secret of OAuth2 app "My App" expires in 12 days"

The alerts are warnings until 7 days are left, and danger alerts from 7 days on and after the secret has expired. Once Microsoft refuses the expired secret, the app's authentication failure alert takes the place of the expiry alert. With [`EENGINE_DISABLE_SETUP_WARNINGS`](/docs/configuration/environment-variables#security--access-control) set, only the danger alerts are shown.

**Not listed** means Microsoft Entra lists the app's secrets, but not the one EmailEngine holds: the secret was deleted there, or the stored secret belongs to another app. It is shown as a warning.

### When the date cannot be read {#client-secret-expiry-manual}

When the check cannot read the date, the app's page says why and offers an **Expiry date** field. Enter the date shown under **Certificates & secrets** in the Microsoft Entra admin center and click **Save date**; EmailEngine then warns ahead of that date the same way. A date read from Microsoft Entra takes precedence over the entered one, which is used only while the check cannot read it. Saving the app with a new client secret clears the entered date, unless the same save sets a new one.

| Reason (`secretExpiry.reason`) | Shown as |
| --- | --- |
| `tenantUnknown` | EmailEngine could not find the app's home tenant, where its registration and secrets are listed: none of the app's accounts belongs to it, and personal Microsoft accounts cannot look it up |
| `conditionalAccess` | A Conditional Access policy blocked the token request EmailEngine makes to read the date |
| `secretRejected` | Microsoft Entra refused the client secret |
| `forbidden` | Microsoft Graph refused to list the app registration |
| `network` | Microsoft Entra could not be reached |
| `failed` | The request to Microsoft Entra failed |

`tenantUnknown` is the usual case for a multi-tenant app that has no work or school account from its home tenant yet, including an app whose accounts are all personal Microsoft accounts.

Through the API, send the date as `clientSecretExpiresAt` when [creating](/docs/api/post-v-1-oauth-2) or [updating](/docs/api/put-v-1-oauth-2-app) the app. It takes an ISO 8601 date; a date without a time is the start of that day in UTC, and `null` or an empty string clears it:

```bash
curl -X PUT "https://emailengine.example.com/v1/oauth2/AAABhaBPHscAAAAH" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"clientSecretExpiresAt": "2027-06-30"}'
```

### Reading the date from the API, webhooks and metrics

- **API:** [`GET /v1/oauth2/{app}`](/docs/api/get-v-1-oauth-2-app) and the [app list](/docs/api/get-v-1-oauth-2) carry a `secretExpiry` object on Microsoft apps:

  | Field | Description |
  | --- | --- |
  | `expiresAt` | When the client secret expires, or `null` when that is not known |
  | `daysLeft` | Whole days left, rounded up; `0` once expired |
  | `level` | `ok`, `warning` (30 days or fewer left), `danger` (7 days or fewer), `expired`, or `null` when the date is not known. `warning` also for a secret that is not listed |
  | `source` | `graph` when read from Microsoft Entra, `manual` when entered by hand |
  | `status` | Outcome of the last check: `ok`, `notListed`, `unavailable` or `unchecked` |
  | `reason` | Why the last check could not read the date (see the table above) |
  | `reasonMessage` | The reason as a sentence |
  | `checkedAt` | When Microsoft Entra was last asked |
  | `matched` | How the secret was picked out: `hint`, or `earliest` when Microsoft Graph listed no hints |

  The entered date is returned as `clientSecretExpiresAt`.

- **Webhook:** the [`oauthSecretExpiring`](/docs/webhooks/oauthsecretexpiring) event is sent when the secret has 30 days left, 7 days left, and when it has expired.
- **Metric:** the `oauth2_secret_expiry_timestamp_seconds` gauge carries the date as a Unix timestamp, for alerting in your own monitoring. See [Monitoring](/docs/advanced/monitoring#oauth2-metrics).

## See Also

- [OAuth2 setup](/docs/accounts/oauth2-setup) - Registering the provider application and its scopes
- [Gmail API scopes](/docs/accounts/gmail/gmail-api-scopes) - What each Google scope combination allows
- [Authentication server](/docs/accounts/authentication-server) - Keeping token management outside EmailEngine entirely
- [authenticationError webhook](/docs/webhooks/authenticationerror) - Being told when a token stops working
- [oauthSecretExpiring webhook](/docs/webhooks/oauthsecretexpiring) - Being told before a Microsoft client secret expires
