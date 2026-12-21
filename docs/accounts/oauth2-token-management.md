---
title: OAuth2 Token Management
sidebar_position: 8
description: Using EmailEngine to manage OAuth2 tokens and access provider APIs
---

# OAuth2 Token Management

EmailEngine automatically manages OAuth2 tokens for registered accounts, refreshing access tokens when they expire. You can also retrieve these tokens to use with other Google or Microsoft APIs directly.

:::tip[Quick Reference]
**API Endpoint:** [GET /v1/account/\{account\}/oauth-token](/docs/api/get-v-1-account-account-oauthtoken) - Retrieve a valid OAuth2 access token for any account
:::

## Overview

When you register OAuth2 accounts in EmailEngine:

- EmailEngine stores OAuth2 tokens in Redis
- An access token that has expired, or expires within the next 30 seconds, is refreshed before it is used: when a connection is opened, when a Gmail API or MS Graph request is made, and when you request the token through the API
- Because access tokens are short-lived, a connected account exercises its refresh token regularly, which keeps the provider's inactivity timers from running out
- You never need to handle token refresh logic
- Tokens can be retrieved for use with other APIs via the [OAuth2 Token API](/docs/api/get-v-1-account-account-oauthtoken)

:::warning[Token Encryption]
OAuth2 tokens (including sensitive refresh tokens and client secrets) are stored **encrypted in Redis** only if you configure the `EENGINE_SECRET` environment variable. Without encryption enabled, credentials are stored in **cleartext**. For production deployments, always enable encryption by setting a strong encryption secret. [See encryption documentation](/docs/deployment/encryption)
:::

EmailEngine can therefore serve as the OAuth2 token store for the rest of your application, not only for email access.

## Use Cases

### Email-Only Access

Most applications only need EmailEngine for email operations:

- Reading emails via webhooks
- Sending emails via REST API
- Managing folders and messages

EmailEngine handles all OAuth2 complexity transparently.

### Multi-Service Access

Some applications need to access multiple Google/Microsoft services:

**Example with Gmail:**

- EmailEngine accesses Gmail for email operations
- Your app accesses Google Calendar API
- Your app accesses Google Drive API
- All using the same OAuth2 tokens

**Example with Outlook:**

- EmailEngine accesses Outlook for email operations
- Your app accesses Microsoft Calendar API
- Your app accesses OneDrive API
- All using the same OAuth2 tokens

Instead of implementing separate OAuth2 flows, you can use EmailEngine as your central OAuth2 manager:

```mermaid
flowchart LR
    A[User] -->|authenticates once| B[EmailEngine]
    B -->|email operations| C[Gmail/Outlook]
    B -->|provides tokens| D[Your App]
    D -->|calendar API| E[Google Calendar / MS Calendar]
    D -->|storage API| F[Google Drive / OneDrive]
```

1. Use EmailEngine for OAuth2 authentication
2. Request additional scopes during setup
3. Retrieve tokens from EmailEngine using the [OAuth2 Token API](/docs/api/get-v-1-account-account-oauthtoken)
4. Use tokens to call provider APIs directly

## Setting Up Multi-Service Access

### Step 1: Configure OAuth2 Scopes

When creating your OAuth2 application (Google Cloud console or Microsoft Entra), request all scopes you need.

#### Google Example

In the Google Cloud console, add all required scopes on the **Data Access** page of the **Google Auth Platform**:

| Scope | Purpose |
|-------|---------|
| `https://mail.google.com/` | Email access |
| `https://www.googleapis.com/auth/calendar` | Calendar access |
| `https://www.googleapis.com/auth/postmaster.readonly` | Postmaster tools |
| `https://www.googleapis.com/auth/drive.readonly` | Google Drive (read-only) |

#### Microsoft Example

In the Microsoft Entra app registration, under **API permissions**, add all required delegated permissions:

| Permission | Purpose |
|------------|---------|
| `Mail.ReadWrite` | Email access |
| `Mail.Send` | Sending emails |
| `Calendars.ReadWrite` | Calendar access |
| `Files.Read` | OneDrive access |
| `offline_access` | Token refresh capability |

:::warning[Microsoft Scope Compatibility]
Additional OAuth2 scopes with Microsoft accounts are only supported when using the **MS Graph API backend** (Mail.\* scopes). If you configure EmailEngine to use IMAP/SMTP (IMAP.AccessAsUser.All, SMTP.Send scopes), the token the OAuth2 Token API returns is valid **only for IMAP/SMTP** and cannot be used with other Microsoft Graph APIs like Calendars or Files.

The **Calendars**, **Contacts** and **Tasks** rows of the app's **Access** card are an exception for EmailEngine's own use: on an IMAP/SMTP app, EmailEngine obtains a separate Graph token for them internally. That token is not what the OAuth2 Token API returns. See [Calendars, Contacts and Tasks](/docs/calendars-contacts).
:::

### Step 2: Configure Additional Scopes in EmailEngine

When setting up the OAuth2 application in EmailEngine, add extra scopes to the **Custom** row of the **Access** card: type each scope and press Enter. Through the API the same list is the `extraScopes` field of [`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2) and [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app). Calendar, contacts and tasks scopes do not need to be typed: set the **Calendars**, **Contacts** or **Tasks** row to **Read only** or **Read and write** instead (API fields `calendarAccess`, `contactsAccess`, `tasksAccess`).

**Google Example:**

Navigate to **Integrations** > **OAuth2 Apps**, open your Gmail app and click **Edit app**.

**Custom** scopes:

```
https://www.googleapis.com/auth/calendar
https://www.googleapis.com/auth/postmaster.readonly
```

**Microsoft Example:**

The same row, with scopes from `https://graph.microsoft.com/`:

```
https://graph.microsoft.com/Calendars.ReadWrite
https://graph.microsoft.com/Files.Read
```

Adding a delegated permission in Microsoft Entra is not enough on its own: EmailEngine only requests the scopes it is configured with, so a permission the user is never asked to consent to does not end up in the token. The app must use the **MS Graph API** connection: a Microsoft token is issued for the resource of the first scope, so the token of an IMAP and SMTP app never carries `graph.microsoft.com` scopes (see [Custom scopes](/docs/accounts/oauth2-setup#custom-scopes)).

### Step 3: Enable OAuth2 Token API Endpoint

For security, the OAuth2 token API endpoint is **disabled by default**.

**To enable via Web UI:**

1. Navigate to **Configuration** > **Security**
2. Check **Allow OAuth2 token access via API**
3. Click **Save**

**To enable via environment variable:**

Set `EENGINE_ENABLE_OAUTH_TOKENS_API=true` when starting EmailEngine. The variable seeds the setting on an instance where it has never been saved; once the checkbox has been saved either way, the stored value wins.

:::warning[Security Consideration]
The OAuth2 token endpoint returns access tokens that can access user data. Only enable this if you need it, and ensure your EmailEngine API is properly secured with strong access tokens and appropriate access controls.

This setting **cannot be changed via the API** - it must be configured through the web interface or environment variable.
:::

### Step 4: Enable Required APIs

Make sure the APIs you want to use are enabled in the provider console.

**Google Cloud Console:**

Navigate to **APIs & Services** > **Enabled APIs & services**. For Gmail apps, the footer of the app's **Access** card in EmailEngine names the APIs its own scopes need (Gmail API, Google Calendar API, People API, Google Tasks API).

Search for and enable required APIs (e.g., "Google Calendar API", "Gmail Postmaster API").

**Microsoft Entra:**

Permissions added in Microsoft Entra are linked to their respective APIs; there is nothing to enable separately.

### Step 5: Add Accounts

Add accounts via hosted authentication or API. Users will be asked to grant all configured permissions during consent.

:::important[Add Accounts After Scope Configuration]
If you add accounts before configuring all scopes, those accounts will be missing the required permissions. You'll need to have users re-authenticate to grant the new permissions.
:::

## Retrieving OAuth2 Tokens

### Get Current Access Token

Use the [OAuth2 Token API endpoint](/docs/api/get-v-1-account-account-oauthtoken) to retrieve a currently valid access token:

```bash
curl https://emailengine.example.com/v1/account/example/oauth-token \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN"
```

**Response:**

```json
{
  "account": "example",
  "user": "user@example.com",
  "accessToken": "ya29.a0AVA9y1sXQ....CP1A",
  "provider": "gmail",
  "app": "AAABhaBPHscAAAAI",
  "registeredScopes": ["https://www.googleapis.com/auth/postmaster.readonly", "https://mail.google.com/"],
  "expires": "2022-07-08T14:25:27.780Z",
  "cached": true
}
```

**Response Fields:**

- `account` - Account ID in EmailEngine
- `user` - Email address of the account
- `accessToken` - Currently valid OAuth2 access token. Absent when an [authentication server](/docs/accounts/authentication-server) supplied password credentials instead of a token
- `provider` - OAuth2 provider type (`gmail`, `gmailService`, `outlook`, `outlookService`, `mailRu`)
- `app` - ID of the OAuth2 application the account was registered through. Omitted for the legacy applications whose ID equals the provider name
- `registeredScopes` - List of scopes this token has access to
- `expires` - When the access token expires (ISO 8601)
- `cached` - `false` when this request refreshed the token, `true` when the stored token was still valid

:::tip[Token Validity]
A stored token that has expired, or expires within the next 30 seconds, is refreshed before the response is sent. If the refresh fails, the endpoint answers 403 with the error code `OauthRenewError` and the provider's rejection under `tokenRequest`.
:::

### Token Lifetime

#### Google (Gmail API)

**Access tokens:**

- Expire after 1 hour
- EmailEngine refreshes them automatically using the refresh token

**Refresh tokens:**

- Long-lived but can be invalidated under certain conditions
- EmailEngine keeps them active by regular use

**Conditions that invalidate Google refresh tokens:**

| Condition                             | Explanation                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **User revokes your app**             | Immediate invalidation when user removes permissions via Google account settings                        |
| **Not used for 6 months**             | Auto-expired due to inactivity                                                                          |
| **Gmail password changed**            | Token invalidated when Gmail scopes are present                                                         |
| **Too many refresh tokens issued**    | Google keeps at most 100 refresh tokens per account per client ID; the oldest is invalidated when a new one is issued past that limit |
| **Consent was time-bounded**          | If user granted time-based access, it expires accordingly                                               |
| **App in "Testing" (Google Auth Platform > Audience)** | For external apps in Testing mode, refresh tokens expire after 7 days. Move to Production to avoid this |

:::warning[Testing Mode Expiration]
If your Google OAuth app is in "Testing" status, refresh tokens expire after **7 days**. Publish your app to "In production" status to get long-lived refresh tokens.
:::

#### Microsoft (Graph API / Outlook)

**Access tokens:**

- Expire after 1 hour
- EmailEngine refreshes them automatically using the refresh token

**Refresh tokens:**

- Each refresh returns a new refresh token, which EmailEngine stores in place of the old one, so a token in regular use has no fixed lifetime
- EmailEngine keeps them active by regular use

**Conditions that invalidate Microsoft refresh tokens:**

| Condition                                   | Explanation                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **User revokes consent**                    | User removes app permissions via https://myapps.microsoft.com                              |
| **Admin revokes or disables the app**       | Admin can revoke the service principal in Microsoft Entra Enterprise Applications          |
| **Password change / account disabled**      | Changing password or disabling account invalidates existing refresh tokens                 |
| **Conditional access or MFA policy change** | New tenant policies (MFA, location requirements) invalidate old refresh tokens             |
| **Refresh token inactive for 90 days**      | If not used to get new access tokens for 90 days, it expires                               |
| **Application permission changes**          | Changing requested scopes or app registration requires re-consent, invalidating old tokens |
| **User signs out of all sessions**          | "Sign out everywhere" action kills all refresh tokens                                      |

:::tip[EmailEngine Keeps Tokens Active]
EmailEngine automatically uses refresh tokens to obtain new access tokens, which resets the 90-day inactivity timer for Microsoft and the 6-month timer for Google. As long as accounts remain connected in EmailEngine, tokens stay active.
:::

:::danger[Microsoft Client Secret Expiration]
Microsoft OAuth2 **client secrets expire** and must be renewed regularly. The expiry is chosen when the secret is created in Microsoft Entra, and the portal allows at most **24 months**. When a client secret expires, EmailEngine can no longer refresh access tokens, causing **all accounts using that OAuth2 app to fail** immediately.

**To prevent service disruption:**
1. Watch the expiry date. Since v2.96.0, EmailEngine reads it from Microsoft Entra and warns from 30 days ahead; see [Microsoft client secret expiry](#client-secret-expiry)
2. Generate a new client secret **before** the current one expires
3. Update EmailEngine configuration with the new client secret
4. Microsoft Entra allows multiple active secrets simultaneously, so you can add the new secret before removing the old one

**If the secret expires:**
- Every account bound to that OAuth2 app fails authentication and stops syncing
- Replacing the secret is enough to recover them. Refresh tokens are bound to the application registration rather than to the secret, so the users do not have to authorize again
- An outage that runs longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default, is the exception: those accounts are [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) and stay off after the secret is fixed. Use **Resume syncing** on each account page, or re-enable them through the API
- No stored data is lost either way
:::

#### Token Lifetime Summary

| Provider      | Access Token | Refresh Token (Active)                                        | Refresh Token (Inactive) |
| ------------- | ------------ | ------------------------------------------------------------- | ------------------------ |
| **Google**    | 1 hour       | No fixed lifetime; invalidated by the conditions listed above | Expires after 6 months   |
| **Microsoft** | 1 hour       | Replaced on every refresh; invalidated by the conditions above | Expires after 90 days    |

## Microsoft Client Secret Expiry {#client-secret-expiry}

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

From 30 days before the date:

- The app's page shows a notice with a **Replace secret** button, which opens the app form
- The OAuth2 Apps list shows a badge with the days left under the app's status
- The page of each account that uses the app shows a key icon beside the app, with the alert text as its tooltip
- Every admin page shows an alert: "The client secret of OAuth2 app "My App" expires in 12 days"

The alerts are warnings until 7 days are left, and danger alerts from 7 days on and after the secret has expired. Once Microsoft refuses the expired secret, the app's authentication failure alert takes the place of the expiry alert. With [`EENGINE_DISABLE_SETUP_WARNINGS`](/docs/configuration/environment-variables#security--access-control) set, only the danger alerts are shown.

**Not listed** means Microsoft Entra lists the app's secrets, but not the one EmailEngine holds: the secret was deleted there, or the stored secret belongs to another app. It is shown as a warning.

To replace a secret, create a new one under **Certificates & secrets** in the Microsoft Entra admin center, paste its **Value** into the app form in EmailEngine and save. The accounts keep working without signing in again, and EmailEngine reads the new secret's date shortly after the save.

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

## Using Tokens with Provider APIs

All examples below use the [OAuth2 Token API](/docs/api/get-v-1-account-account-oauthtoken) to retrieve access tokens.

### Google API Example

Retrieve token from EmailEngine using the [OAuth2 Token API](/docs/api/get-v-1-account-account-oauthtoken):

```bash
curl https://emailengine.example.com/v1/account/example/oauth-token \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN"
```

Use the access token with Google APIs:

```bash
curl https://gmailpostmastertools.googleapis.com/v1/domains \
  -H "Authorization: Bearer ya29.a0AVA9y1sXQ....CP1A"
```

**Response:**

```json
{
  "domains": [
    {
      "name": "domains/example.com",
      "createTime": "2020-01-15T12:30:00Z",
      "permission": "OWNER"
    }
  ]
}
```

### Google Calendar Example

```bash
# Get token
TOKEN=$(curl -s https://emailengine.example.com/v1/account/example/oauth-token \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN" \
  | jq -r '.accessToken')

# List calendars
curl https://www.googleapis.com/calendar/v3/users/me/calendarList \
  -H "Authorization: Bearer $TOKEN"
```

### Microsoft Graph Example

```bash
# Get token
curl https://emailengine.example.com/v1/account/example/oauth-token \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN"

# Use with Microsoft Graph
curl https://graph.microsoft.com/v1.0/me/calendars \
  -H "Authorization: Bearer EwBIA8l6..."
```

### Example: Creating a Calendar Event

Using EmailEngine's OAuth2 tokens to create a Google Calendar event:

```javascript
// Get current access token from EmailEngine
const tokenResponse = await fetch("https://emailengine.example.com/v1/account/user123/oauth-token", {
  headers: {
    Authorization: "Bearer YOUR_EMAILENGINE_TOKEN",
  },
});

const { accessToken } = await tokenResponse.json();

// Create calendar event
const eventResponse = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    summary: "Team Meeting",
    start: {
      dateTime: "2024-01-15T10:00:00+02:00",
      timeZone: "Europe/Tallinn",
    },
    end: {
      dateTime: "2024-01-15T11:00:00+02:00",
      timeZone: "Europe/Tallinn",
    },
    attendees: [{ email: "colleague@example.com" }],
  }),
});

const event = await eventResponse.json();
console.log("Event created:", event.htmlLink);
```

## Token Refresh

EmailEngine handles token refresh automatically:

**When EmailEngine Refreshes Tokens:**

- Before opening an IMAP or SMTP connection, when the stored token has expired or expires within 30 seconds
- Before a Gmail API or MS Graph request, on the same condition
- When you request a token via the API endpoint, on the same condition

**What EmailEngine Does:**

1. Uses the refresh token to obtain a new access token
2. Stores the new token and its expiry time in Redis, encrypted when `EENGINE_SECRET` is set
3. Proceeds with the connection or request using the new token

A Gmail API or MS Graph account calls its API regularly even when idle (the watch or subscription renewal and the fallback poll), and an IMAP account exercises the refresh token whenever it opens a connection, so a connected account keeps its refresh token in use.

**When a Refresh Fails:**

- A refresh the provider rejects is reported as an [`authenticationError`](/docs/webhooks/authenticationerror) webhook and the account enters the `authenticationError` state, since obtaining a new grant needs the user.
- A token endpoint that answers 408, 429 or a 5xx, or cannot be reached, is treated as unavailable rather than as a refused credential: the attempt is retried and no webhook is sent (since v2.80.0).
- An account whose refresh keeps failing for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time), three days by default, is switched off and reports the `unset` state with a non-null `authFailureDisabledAt`. Re-authorizing it through the [hosted authentication form](/docs/accounts/hosted-authentication#re-authorizing-an-existing-account) or the **Re-authenticate** button on its page in the admin interface, or registering it again with fresh tokens, brings it back (since v2.79.4); see [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures). The **Re-authenticate** button did nothing in v2.79.9, blocked by the Content Security Policy that release introduced; v2.80.0 fixed it.

**Revoking Access:**

Deleting an account removes its tokens from Redis but leaves the grant at the provider in place. Pass `revoke=true` or `revoke=required` to `DELETE /v1/account/{account}` to have EmailEngine revoke a Gmail grant at Google first; `required` keeps the account when Google does not confirm the revocation (since v2.87.0). A service-account application holds no per-user grant, so there is nothing to revoke there. Microsoft offers no endpoint that revokes a single grant, so the user revokes it at https://myapps.microsoft.com. See [Deleting accounts](/docs/accounts/managing-accounts#deleting-accounts). An account that is deleted and added again goes through a new consent flow.

**Your Responsibility:**

- Retrieve tokens when you need them via the API endpoint; the token returned is valid at the time of the response

:::tip[Caching Tokens]
You can cache a token in your application until its `expires` time. Requesting it from EmailEngine on demand is also fine: when the stored token is still valid the response comes from Redis, with `cached` set to `true`.
:::

## See Also

- [OAuth2 setup](/docs/accounts/oauth2-setup) - Registering the provider application and its scopes
- [Gmail API scopes](/docs/accounts/gmail/gmail-api-scopes) - What each Google scope combination allows
- [Authentication server](/docs/accounts/authentication-server) - Keeping token management outside EmailEngine entirely
- [authenticationError webhook](/docs/webhooks/authenticationerror) - Being told when a token stops working
- [oauthSecretExpiring webhook](/docs/webhooks/oauthsecretexpiring) - Being told before a Microsoft client secret expires
- [Managing accounts](/docs/accounts/managing-accounts) - Re-enabling an account that was parked
