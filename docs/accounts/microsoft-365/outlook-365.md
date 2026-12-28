---
title: Setting Up Outlook and Microsoft 365 (Delegated Access)
sidebar_label: Delegated Access (OAuth2)
sidebar_position: 1
description: Register a Microsoft Entra application, connect Outlook.com and Microsoft 365 mailboxes to EmailEngine over IMAP and SMTP or the MS Graph API, and fix the Microsoft-specific setup errors
---

# Setting Up Outlook and Microsoft 365 (Delegated Access)

With **delegated access**, each mailbox owner signs in on Microsoft's consent screen and EmailEngine acts on their behalf. It works with Microsoft 365 work and school accounts and with personal Microsoft accounts (Outlook.com, Hotmail.com, Live.com). EmailEngine stores the refresh token and renews the access token on its own.

Before users can connect, these have to be in place:

1. **An app registration in Microsoft Entra ID** whose supported account types cover the users, with a **Web** redirect URI that matches EmailEngine's **Redirect URL** exactly.
2. **Delegated permissions** on that registration for the scopes EmailEngine requests. The EmailEngine app form lists them; nothing outside that list is requested.
3. **A client secret.** It expires, after 24 months at most, and every account of the app stops working when it does.
4. **For the IMAP and SMTP connection:** IMAP and SMTP AUTH enabled for the mailboxes in Microsoft 365. **For the MS Graph API connection:** two notification endpoints of EmailEngine reachable from the internet.

:::tip[Looking for application access?]
To reach Microsoft 365 mailboxes with no interactive sign-in (service integrations, shared mailboxes, every mailbox of a tenant), see [Outlook Application Access (Client Credentials)](./outlook-client-credentials). An admin grants access once, and no user signs in.
:::

## Choosing IMAP/SMTP vs MS Graph API

An EmailEngine OAuth2 app uses one connection, chosen in its **Connection** card and fixed once the app is created (`baseScopes`: `imap` or `api`). To offer both, register two apps in EmailEngine; they can share one Entra registration that carries both permission sets.

| Feature | IMAP and SMTP | MS Graph API |
|---|---|---|
| **Entra permissions** | `IMAP.AccessAsUser.All`, `SMTP.Send` | `Mail.ReadWrite`, `Mail.Send` (or narrower, see [access levels](#choosing-access-levels)) |
| **Change detection** | IMAP IDLE | Graph change notifications, which need a Service URL Microsoft can reach, plus a periodic pass for notifications Graph dropped (since v2.82.1) |
| **Search** | IMAP `SEARCH` | Graph `$filter`, or `$search` with `useOutlookSearch` (see [Searching Messages](/docs/receiving/searching)) |
| **Shared mailboxes** | Delegated and direct access | Application access; with delegated or direct access the mailbox gets no change notifications (see [Shared Mailboxes](./shared-mailboxes#ms-graph-api-backend)) |
| **Mail access levels** | Full access only | Full access, read only, read and send, send only |
| **Outlook categories** | Not available | Exposed as `labels` |
| **Tenant settings needed** | IMAP and SMTP AUTH enabled for the mailboxes | None |

Choose **IMAP and SMTP** when you want IMAP's search and IDLE, or the same code paths as other IMAP providers. Choose **MS Graph API** when SMTP AUTH is off in the tenant, when you need a narrower mail permission than full access, or for Outlook categories. How Graph accounts sync is described on [MS Graph API Backend](./ms-graph-api).

## What EmailEngine Requests

Users sign in at `{login}/{authority}/oauth2/v2.0/authorize`, and EmailEngine requests tokens from `{login}/{authority}/oauth2/v2.0/token`. `{authority}` is the **Supported account types** value (`common`, `organizations`, `consumers` or a tenant ID). `{login}` and the mail endpoints depend on the **Azure cloud environment** of the app:

| Cloud (`cloud`) | `{login}` | Microsoft Graph |
|---|---|---|
| Global (`global`) | `https://login.microsoftonline.com` | `https://graph.microsoft.com` |
| GCC High (`gcc-high`) | `https://login.microsoftonline.us` | `https://graph.microsoft.us` |
| DoD (`dod`) | `https://login.microsoftonline.us` | `https://dod-graph.microsoft.us` |
| China (`china`) | `https://login.chinacloudapi.cn` | `https://microsoftgraph.chinacloudapi.cn` |

| Cloud | IMAP (port 993, TLS) | SMTP (port 587, STARTTLS) |
|---|---|---|
| Global | `outlook.office365.com` | `smtp.office365.com` |
| GCC High | `outlook.office365.us` | `smtp.office365.us` |
| DoD | `outlook-dod.office365.us` | `outlook-dod.office365.us` |
| China | `partner.outlook.cn` | `partner.outlook.cn` |

The authorization request carries `response_type=code`, `response_mode=query`, `client_info=1` and `prompt=select_account`, so Microsoft always shows its account picker. When the hosted authentication form knows the user's address, it adds `login_hint` with it. The code is exchanged with the client secret in the request body; PKCE is not used.

Default scopes per connection:

| Connection | Mail | Sign-in |
|---|---|---|
| IMAP and SMTP | `IMAP.AccessAsUser.All`, `SMTP.Send` | `offline_access`, `openid`, `profile` |
| MS Graph API | `Mail.ReadWrite`, `Mail.Send` | `offline_access`, `User.Read` |

The mail scopes and `User.Read` are requested with their resource in front: `https://graph.microsoft.com/` (or the Graph host of the cloud) for an MS Graph API app, and `https://outlook.office.com/` for an IMAP and SMTP app (`https://outlook.office365.us/` in GCC High and DoD, `https://partner.outlook.cn/` in China).

- `offline_access` is what makes Microsoft issue a refresh token.
- An IMAP app reads the signed-in user's address and login from the ID token (`openid`, `profile`). A Graph app reads them from `GET /v1.0/me` (`User.Read`).
- Calendar, contacts and tasks access adds the delegated Graph scopes `Calendars.*`, `Contacts.*` and `Tasks.*` after the mail scopes. Microsoft issues an access token for the resource of the first scope, so an IMAP app's token stays an `outlook.office.com` token. For calendar, contacts and tasks requests EmailEngine redeems the same refresh token for a separate Graph token.
- Custom scopes (**Custom** row) are appended, and scopes in **Left out** are removed from the defaults.

Microsoft offers no endpoint that revokes the grant of one account, so EmailEngine cannot revoke a Microsoft account's grant (see [Token management](#token-management)).

## Step 1: Register the Application in Microsoft Entra

Open the [Microsoft Entra admin center](https://entra.microsoft.com/) or the [Azure portal](https://portal.azure.com/), go to **App registrations** and select **New registration**. For GCC High, DoD and China, register the application in that cloud's own portal; see [Cloud environments](#cloud-environments).

![The App registrations page in the Azure portal, with the New registration button](/img/screenshots/microsoft-entra/01-app-registrations.png)

On the **Register an application** form:

- **Name**: shown to users on Microsoft's consent screen.
- **Supported account types**: who may sign in. It has to match the **Supported account types** you choose in EmailEngine in [step 6](#step-6-add-the-application-to-emailengine).
- **Redirect URI**: platform **Web**, and EmailEngine's Service URL followed by `/oauth`, for example `https://emailengine.example.com/oauth`. Microsoft accepts plain `http` only for `localhost`.

![The Register an application form with the name EmailEngine, Any Entra ID Tenant + Personal Microsoft accounts, and a Web redirect URI](/img/screenshots/microsoft-entra/03-register-application.png)

The supported account types map to EmailEngine's options like this:

![The Supported account types dropdown open, listing Single tenant only, Multiple Entra ID tenants, Any Entra ID Tenant + Personal Microsoft accounts and Personal accounts only](/img/screenshots/microsoft-entra/02-account-types.png)

| Microsoft Entra | EmailEngine **Supported account types** | `authority` |
|---|---|---|
| Any Entra ID Tenant + Personal Microsoft accounts | Work, school and personal Microsoft accounts | `common` |
| Multiple Entra ID tenants | Work and school accounts from any organization | `organizations` |
| Personal accounts only | Personal Microsoft accounts only | `consumers` |
| Single tenant only - *your organization* | Work and school accounts from one organization, with the **Directory (tenant) ID** | The tenant ID |

:::info[Users from other organizations]
Microsoft does not let users of another organization consent to a newly registered multi-tenant application until its publisher is verified. Until then, an administrator of that organization has to grant consent for them. Accounts of your own organization are not affected.
:::

Select **Register**.

## Step 2: Copy the Application (Client) ID

The application's **Overview** page lists the **Application (client) ID**, and the **Directory (tenant) ID** you need for a single-tenant app.

![The Overview page of the app registration, listing the Application (client) ID and Directory (tenant) ID](/img/screenshots/microsoft-entra/04-overview.png)

## Step 3: Add the Delegated Permissions

Open **API permissions**. A new registration already has the delegated Microsoft Graph permission `User.Read`.

![The API permissions page of a new registration, listing User.Read](/img/screenshots/microsoft-entra/05-api-permissions.png)

Select **Add a permission**, then **Microsoft Graph**, then **Delegated permissions**.

![The Request API permissions panel with Microsoft Graph at the top](/img/screenshots/microsoft-entra/06-request-api-permissions.png)

:::danger[Delegated permissions, not application permissions]
Application permissions are for [application access](./outlook-client-credentials), a different setup, and do not grant the delegated scopes EmailEngine requests here.
:::

Add the permissions of the connection you will choose in EmailEngine:

- **IMAP and SMTP**: `IMAP.AccessAsUser.All`, `SMTP.Send`, `offline_access`. Search for "IMAP" and "SMTP" to find the first two.
- **MS Graph API**: `Mail.ReadWrite`, `Mail.Send`, `offline_access`, and `User.Read`, which is already there. For a narrower [access level](#choosing-access-levels), add what that level lists instead, for example `Mail.Read` for read only.
- **Calendars, contacts and tasks** (either connection, only when you turn them on in EmailEngine): `Calendars.Read` or `Calendars.ReadWrite`, `Contacts.Read` or `Contacts.ReadWrite`, `Tasks.Read` or `Tasks.ReadWrite`. See [Calendars, Contacts and Tasks](/docs/calendars-contacts).

`openid` and `profile` do not have to be added in Entra.

![Selecting the IMAP.AccessAsUser.All permission in the delegated Microsoft Graph permissions](/img/screenshots/microsoft-entra/07-select-imap-permissions.png)

Select **Add permissions**. The list should now show every permission as **Delegated**:

![Configured delegated permissions for the IMAP and SMTP connection: IMAP.AccessAsUser.All, offline_access, SMTP.Send and User.Read](/img/screenshots/microsoft-entra/08-permissions-added.png)

If the application is only for accounts of your own organization, you can select **Grant admin consent for *your organization*** so that its users are not asked to consent when they connect. In tenants that do not allow user consent, an administrator has to do this before anyone can connect.

The **Access** card of the EmailEngine app form lists the exact scopes the app requests, and its **Copy all** button copies them. Permissions added in Entra later reach only users who sign in again.

## Step 4: Create a Client Secret

Open **Certificates & secrets**, then **New client secret**. Give it a description and an expiry; the portal offers up to 24 months.

![The Add a client secret panel with a description and an expiry](/img/screenshots/microsoft-entra/09-add-client-secret.png)

Copy the **Value** right away. It is shown only once, and the **Secret ID** next to it is not the secret.

![A created client secret, with its Value and Secret ID columns](/img/screenshots/microsoft-entra/10-client-secret-created.png)

When the secret expires, every account of the app fails at its next token refresh. Since v2.96.0 EmailEngine reads the expiry date from Microsoft Entra and warns ahead of it; see [Token management](#token-management).

## Step 5: Enable IMAP and SMTP AUTH (IMAP and SMTP only)

Skip this step for the MS Graph API connection.

Microsoft 365 can switch IMAP and authenticated SMTP off per mailbox, and newer tenants have SMTP AUTH off for the whole organization. In the [Microsoft 365 admin center](https://admin.microsoft.com/), open **Users** > **Active users**, select the user, open the **Mail** tab and select **Manage email apps**. Select **IMAP** and **Authenticated SMTP**, then **Save changes**.

![The Manage email apps panel in the Microsoft 365 admin center, with IMAP and Authenticated SMTP](/img/screenshots/microsoft-entra/11-manage-email-apps.png)

Enabling **Authenticated SMTP** for a user overrides an organization-wide SMTP AUTH switch that is off. The change can take up to an hour to apply. Personal Microsoft accounts need nothing here.

## Step 6: Add the Application to EmailEngine

### Option A: Admin Interface

Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Outlook (delegated)**.

![The Create OAuth2 app menu on the OAuth2 Apps page, listing Outlook (delegated)](/img/oauth2-setup/02-oauth2-add-app-menu.png)

Fill in the cards from top to bottom:

1. **Application**: an **Application name** (shown in the OAuth2 app list) and an optional **Description**.
2. **Connection**: **IMAP and SMTP** or **MS Graph API**, matching the permissions from step 3. It cannot be changed once the app is created.
3. **Access**: what the app may do with each mailbox, and the exact scopes each choice requests. See [Choosing access levels](#choosing-access-levels).
4. **Credentials**:
   - **Application (client) ID** from step 2.
   - **Client secret**: the secret's **Value** from step 4.
   - **Azure cloud environment**: **Azure global service** unless the tenant lives in a [government or China cloud](#cloud-environments).
   - **Supported account types**: the option that matches the registration (see the table in step 1). **Work and school accounts from one organization** reveals a **Directory (tenant) ID** field.
   - **Redirect URL**: filled in from the Service URL. It has to be the Web redirect URI of the registration.
5. **Change notifications** (MS Graph API only): the two endpoints Microsoft Graph posts change notifications to. Nothing to fill in; see [MS Graph API Backend](./ms-graph-api#change-notifications).
6. **Sign-in**: leave **List in the hosted authentication form** selected so users can pick the app on the hosted form, and optionally set a **Title in the form**, shown above the app's sign-in button.

Select **Register app**.

The form of an **IMAP and SMTP** app:

![The Connection card with IMAP and SMTP selected, and the Access card with IMAP.AccessAsUser.All and SMTP.Send](/img/oauth2-setup/03-oauth2-outlook-form-empty.png)

![The Credentials and Sign-in cards, filled in](/img/oauth2-setup/04-oauth2-outlook-form-filled.png)

The form of an **MS Graph API** app, which adds the mail level menu and the **Change notifications** card:

![The Outlook (delegated) app form with the MS Graph API connection: Mail set to Full access with Mail.ReadWrite and Mail.Send, sign-in scopes offline_access and User.Read, and the Change notifications card listing the two endpoints](/img/screenshots/providers/outlook-graph-app-form.png)

The registered app's page shows its **Provider ID**, which the account examples below refer to, the **Access and scopes** it requests, and a warning when the client secret is about to expire:

![A registered Outlook (delegated) app with the MS Graph API connection: a warning that the client secret expires in 20 days with a Replace secret button, the Provider ID, and Access and scopes](/img/screenshots/providers/outlook-app-page.png)

### Choosing Access Levels

The **Access** card has one row per thing the app can reach:

| Row | Levels | Scopes |
|---|---|---|
| **Mail** | With **MS Graph API**: **Full access**, **Read only**, **Read and send**, **Send only**. With **IMAP and SMTP**: always **Full access**, since IMAP scopes have no finer levels | See the table below |
| **Sign-in** | Always | `offline_access`, plus `openid` and `profile` (IMAP) or `User.Read` (MS Graph API) |
| **Calendars**, **Contacts**, **Tasks** | **Off**, **Read only**, **Read and write** | The delegated Graph `Calendars.*`, `Contacts.*` and `Tasks.*` scopes. API fields `calendarAccess`, `contactsAccess`, `tasksAccess` (`none`, `read`, `write`) |
| **Custom** | - | Scopes requested on top of the defaults (API field `extraScopes`) |
| **Left out** | - | Default scopes not requested (API field `skipScopes`) |

The mail levels of an MS Graph API app are stored as entries in `extraScopes` and `skipScopes`; scopes you added by hand are kept when you switch levels:

| Level | Added (`extraScopes`) | Left out (`skipScopes`) | Mail scopes requested |
|---|---|---|---|
| **Full access** | none | none | `Mail.ReadWrite`, `Mail.Send` |
| **Read only** | `Mail.Read` | `Mail.ReadWrite`, `Mail.Send` | `Mail.Read` |
| **Read and send** | `Mail.Read` | `Mail.ReadWrite` | `Mail.Send`, `Mail.Read` |
| **Send only** | none | `Mail.ReadWrite` | `Mail.Send` |

Lists that match no level show as **Custom** in the mail level.

EmailEngine classifies a delegated account by the scopes Microsoft granted: read access is `Mail.Read` or `Mail.ReadWrite`, send access is `Mail.Send`. An account with send access and no read access runs in send-only mode, reports `sendOnly: true`, and creates no change subscription, so no messages are synced and no message webhooks fire. The admin interface shows a **Send-only** badge on its page.

Changing the scopes of the app affects new sign-ins only. Existing accounts keep the scopes they were granted until the user signs in again.

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Microsoft 365",
    "provider": "outlook",
    "enabled": true,
    "baseScopes": "api",
    "cloud": "global",
    "authority": "common",
    "clientId": "YOUR_APPLICATION_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET_VALUE",
    "redirectUrl": "https://emailengine.example.com/oauth"
  }'
```

- `baseScopes` is `imap` (the default) or `api`.
- `authority` is required: `common`, `organizations`, `consumers` or the tenant ID.
- `cloud` defaults to `global`; the other values are `gcc-high`, `dod` and `china`.
- `enabled` defaults to `false`, and an app that is not enabled is not offered on the hosted authentication form.
- `calendarAccess`, `contactsAccess`, `tasksAccess`, `extraScopes` and `skipScopes` set the **Access** card.
- `clientSecretExpiresAt` is the expiry date of the client secret (since v2.96.0). It is used only while EmailEngine cannot read the date from Microsoft Entra itself; see [Client secret expiry](#client-secret-expiry).

**Response:**

```json
{
  "id": "AAABopdD65UAAAAW",
  "created": true
}
```

`id` is the OAuth2 application ID, the **Provider ID** on the app's page. It is not the Application (client) ID from Entra.

## Step 7: Check the Configuration

**Verify setup** on the app's page, or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify), checks what can be checked without a user: that the client ID, client secret and redirect URL are set. The sign-in itself is reported as skipped, because the code exchange needs a user's consent. The secret, the permissions and the redirect URI are proven by the first account that connects.

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2/AAABopdD65UAAAAW/verify" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'
```

**Response** (shortened):

```json
{
  "app": "AAABopdD65UAAAAW",
  "provider": "outlook",
  "ok": true,
  "steps": [
    { "id": "config", "label": "Client configuration", "status": "ok", "message": "Client ID, client secret and redirect URL are set" },
    { "id": "interactive", "label": "End-user authorization", "status": "skip", "message": "This is an interactive (3-legged) OAuth2 application" }
  ]
}
```

## Step 8: Connect Accounts

### Option A: Hosted Authentication Form

Generate an authentication link:

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "type": "AAABopdD65UAAAAW",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`type` preselects the app, so the user skips the account type selection; leave it out to let the user choose. It is ignored for an app that is not enabled. `email` becomes Microsoft's `login_hint`. The response carries the link in `url`.

Send the user there. EmailEngine redirects them to Microsoft, which shows the account picker and, the first time, the consent screen. After the user accepts, EmailEngine exchanges the code, reads the account's address, stores the account and redirects the user to `redirectUrl`. In the admin interface, **Add account** on the **Accounts** page opens the same form.

![The hosted authentication form offering Sign in with Microsoft and Sign in with Google buttons under their app titles](/img/screenshots/providers/hosted-form-oauth-choices.png)

Microsoft's consent screen lists the delegated permissions the application requests. For an IMAP and SMTP application:

![Microsoft's Permissions requested screen: read and write access to your mail, access to sending emails from your mailbox, maintain access to data you have given it access to, and view your basic profile](/img/screenshots/microsoft-entra/13-permissions-requested.png)

An administrator also sees **Consent on behalf of your organization**, which grants the permissions for every user of the tenant at once. In a tenant that does not allow user consent, a regular user gets **Need admin approval** instead and cannot continue until an administrator grants consent (see [Step 3](#step-3-add-the-delegated-permissions)):

![Microsoft's Need admin approval screen, asking the user to have an admin grant permission to the app](/img/screenshots/microsoft-entra/14-need-admin-approval.png)

See [Hosted Authentication](/docs/accounts/hosted-authentication) for the other options of the form.

### Option B: Your Own Authorization Flow

To send users to Microsoft from your own interface, ask EmailEngine for the authorization URL:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "authorize": true,
      "redirectUrl": "https://myapp.example.com/settings"
    }
  }'
```

**Response** (for an IMAP and SMTP app with `authority: "common"`):

```json
{
  "redirect": "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=YOUR_APPLICATION_CLIENT_ID&response_type=code&redirect_uri=https%3A%2F%2Femailengine.example.com%2Foauth&response_mode=query&client_info=1&prompt=select_account&scope=https%3A%2F%2Foutlook.office.com%2FIMAP.AccessAsUser.All+https%3A%2F%2Foutlook.office.com%2FSMTP.Send+offline_access+openid+profile&state=account%3Aadd%3A..."
}
```

Redirect the user to `redirect`. Microsoft returns them to EmailEngine's `/oauth` endpoint, which completes the setup and then sends them to `oauth2.redirectUrl`.

### Option C: Register Tokens You Already Have

If your application runs the OAuth2 flow itself, register the account with its tokens:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "accessToken": "ACCESS_TOKEN_FROM_MICROSOFT",
      "refreshToken": "REFRESH_TOKEN_FROM_MICROSOFT",
      "expires": "2026-12-31T23:59:59.000Z",
      "auth": {
        "user": "jane@example.com"
      }
    }
  }'
```

`provider` is the application ID from step 6, and `auth.user` is the login (the user principal name). The tokens have to come from the same Entra application, since EmailEngine refreshes them with its client ID and secret, and they have to carry the scopes of the app's connection. Request `offline_access`, or Microsoft issues no refresh token. EmailEngine does not check tokens registered this way.

## Step 9: Verify the Connection

```bash
curl "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened, MS Graph API app):

```json
{
  "account": "user123",
  "name": "Jane Doe",
  "email": "jane@example.com",
  "state": "connected",
  "type": "outlook",
  "app": "AAABopdD65UAAAAW",
  "baseScopes": "api",
  "oauth2": {
    "provider": "AAABopdD65UAAAAW",
    "auth": { "user": "jane@example.com" }
  },
  "outlookSubscription": {
    "id": "6e7c5a1b-0d6f-4c47-9a2b-5b1d9a3e2f10",
    "expirationDateTime": "2026-12-24T10:30:00.000Z",
    "state": { "state": "created", "time": 1766313000000 }
  }
}
```

`state` becomes `connected` once EmailEngine has logged in over IMAP or, for a Graph account, its first Graph request succeeded. `outlookSubscription` appears only for Graph accounts that read mail; `state.state` other than `created` or `renewing` is explained under [Subscription failures](./ms-graph-api#subscription-failures).

## Cloud Environments

EmailEngine supports the Microsoft government and China clouds (since v2.46.0). Choose the cloud in **Azure cloud environment** (API field `cloud`); the endpoints and scopes of each are listed under [What EmailEngine Requests](#what-emailengine-requests).

| Option | `cloud` | Microsoft cloud | Portal |
|---|---|---|---|
| **Azure global service** | `global` (default) | Microsoft 365 worldwide | [portal.azure.com](https://portal.azure.com) |
| **GCC High** | `gcc-high` | US Government L4 | [portal.azure.us](https://portal.azure.us) |
| **DoD** | `dod` | US Government L5 (DoD) | [portal.azure.us](https://portal.azure.us) |
| **Azure China** | `china` | Operated by 21Vianet | [portal.azure.cn](https://portal.azure.cn) |

:::warning[Register the application in the same cloud]
An application registered in the global Azure portal does not exist in the government or China clouds. Register it in the portal of the tenant's cloud, which needs a subscription there.
:::

## Token Management

EmailEngine renews the access token with the stored refresh token whenever a connection or an API request needs one. A token endpoint that answers 408, 429 or a 5xx is treated as unavailable: the attempt is retried and no `authenticationError` is sent (since v2.80.0). When Microsoft refuses the refresh token, the account enters `authenticationError` and stays there until the user signs in again; the refusal is recorded on the account as `oauth2.userFlag` (see [Troubleshooting](#troubleshooting)). Which events invalidate a Microsoft refresh token, and how long an idle one lives, is on [OAuth2 Token Management](/docs/accounts/oauth2-token-management).

An account whose refresh keeps failing for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time) (three days by default) is switched off (since v2.79.3 for OAuth2 accounts) and reports `authFailureDisabledAt`. Signing in again through the hosted authentication form or **Re-authenticate** on its page brings it back; see [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

### Get the Current Access Token

```bash
curl "https://emailengine.example.com/v1/account/user123/oauth-token" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The endpoint is disabled by default; enable it under **Configuration** > **Security** ("Allow OAuth2 token access via API"), otherwise it answers 403. The token is for the resource of the app's first scope: `outlook.office.com` for an IMAP and SMTP app, Microsoft Graph for an MS Graph API app. See [OAuth2 Token Management](/docs/accounts/oauth2-token-management).

### Client Secret Expiry

Since v2.96.0, EmailEngine reads the expiry date of the client secret from Microsoft Entra, with no extra API permission, and shows it under **Credentials** on the app's page as **Client secret expires**. From 30 days before the date the page shows a warning with a **Replace secret** button, the [`oauthSecretExpiring`](/docs/webhooks/oauthsecretexpiring) webhook is sent at 30 days, 7 days and on expiry, and the date is exposed as `secretExpiry` in the API and as the `oauth2_secret_expiry_timestamp_seconds` metric. Where it cannot read the date, the page says why and accepts the date by hand. Create a new secret in Entra and save it with **Edit app**; the accounts keep their grants. See [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry).

### Revoking Access

Microsoft offers no API that revokes one account's grant. Deleting a Microsoft account with `revoke=true` deletes it and reports `revocation.reason: "Unsupported"`; `revoke=required` refuses to delete it with HTTP 409 and the code `RevocationNotConfirmed`. Deleting the account discards its tokens in EmailEngine. To end the grant at Microsoft, the user removes the application at [myapps.microsoft.com](https://myapps.microsoft.com), or an administrator removes it from the tenant's enterprise applications. See [deleting accounts](/docs/accounts/managing-accounts).

## Shared Mailboxes

Shared mailboxes can be reached through a signed-in user's grant (delegated or direct access) or through [application access](./outlook-client-credentials); see [Shared Mailboxes](./shared-mailboxes) for the setup and the trade-offs.

## MS Graph API Backend {#ms-graph-api-backend}

Change notifications, subscription failures, the recovery of dropped notifications, and how sending differs from SMTP apply to delegated and application access alike, and are described on [MS Graph API Backend](./ms-graph-api).

## IMAP and SMTP Limits

Exchange Online caps the number of concurrent IMAP connections per mailbox and rate-limits SMTP submission; the current figures are in Microsoft's [Exchange Online limits](https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits). Every [sub-connection](/docs/advanced/performance-tuning#sub-connections-for-selected-folders) is one more IMAP connection against that cap, so enable them only for folders that need real-time notifications, and narrow the [monitored folders](/docs/advanced/performance-tuning#limiting-indexed-folders) on large mailboxes.

## Troubleshooting

Problems with the app itself are shown on its page as a **Failing** badge with the message below. The user flag of an account is in its `oauth2.userFlag.code`.

| Symptom | Cause | Fix |
|---|---|---|
| Microsoft shows `AADSTS50011`, a redirect URI mismatch | EmailEngine's **Redirect URL** is not a **Web** redirect URI of the registration | Add it under **Authentication** in the registration, matching exactly, or correct it in EmailEngine |
| The app page shows "The Outlook OAuth Client Secret is either expired or not yet valid" | Microsoft answered `AADSTS7000222`: the secret expired | Create a new secret and save it with **Edit app** |
| The app page shows "The Outlook OAuth Client Secret is invalid" | `AADSTS7000215`, usually the **Secret ID** pasted instead of the **Value** | Paste the secret's **Value** |
| The app page shows "The Outlook OAuth Application ID provided is invalid" | `AADSTS700016`: no such application in the signing-in tenant or cloud | Check the **Application (client) ID**, the **Azure cloud environment** and the supported account types |
| Microsoft shows **Need admin approval** at sign-in | The tenant does not let users consent to applications | An administrator grants consent: **Grant admin consent** under **API permissions**, or **Consent on behalf of your organization** on the consent screen |
| Users of another organization cannot consent | The registration is multi-tenant and its publisher is not verified, or their tenant requires admin consent | An administrator of that organization grants consent, or verify the publisher |
| An account is in `authenticationError` | Microsoft refused the refresh token (`invalid_grant`). The user flag is `OUTLOOK_USER_PASSWORD_CHANGED` after a password change or reset, and `OUTLOOK_TOKEN_RENEWAL_FAILED` when the grant was revoked, has expired or the consent was withdrawn | The user signs in again |
| Sending fails with `535 5.7.139 ... SmtpClientAuthentication is disabled for the Tenant` | SMTP AUTH is off for the organization | Enable **Authenticated SMTP** for the mailbox ([step 5](#step-5-enable-imap-and-smtp-auth-imap-and-smtp-only)), or use the MS Graph API connection |
| IMAP login answers `User is authenticated but not connected.` and the account reports `connectError` | IMAP is disabled for the mailbox, or Exchange Online could not reach it | Enable **IMAP** for the mailbox. If it is enabled, the account keeps reconnecting on its own |
| A Graph account reports `connectError` with `SubscriptionSetupError` | Graph refused the change subscription and the mailbox cannot be read, for example a tenant that disabled the Exchange Online service principal (`AADSTS500014`) | See [Subscription failures](./ms-graph-api#subscription-failures) |
| A Graph account is connected but new mail arrives only every few minutes and changes are not reported | The notification endpoints are not reachable from the internet, or the Service URL is not set (`outlookSubscription.state`) | Make the [two endpoints](./ms-graph-api#change-notifications) reachable, or set `notificationBaseUrl` |
| An account shows **Send-only** and syncs nothing | Microsoft granted `Mail.Send` without `Mail.Read` or `Mail.ReadWrite` | Choose a mail level with read access and have the user sign in again |
| A custom `https://graph.microsoft.com/` scope on an IMAP app is missing from the token | The token is for the resource of the first scope, `outlook.office.com` | Use an app with the **MS Graph API** connection for that token |
| `DELETE ...?revoke=required` answers 409 `RevocationNotConfirmed` | Microsoft grants cannot be revoked per account | Use `revoke=true`, see [Revoking access](#revoking-access) |

For any other failure, read the account's state with [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) and its connection log with [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account). [Account troubleshooting](/docs/accounts/troubleshooting) covers failures common to every provider.

## See Also

- [Outlook Application Access](./outlook-client-credentials) - Reaching mailboxes with no interactive sign-in
- [MS Graph API Backend](./ms-graph-api) - Change notifications, subscription failures and sending on Graph accounts
- [Shared Mailboxes](./shared-mailboxes) - Delegated, direct and application access to a shared mailbox
- [OAuth2 Setup Guide](/docs/accounts/oauth2-setup) - OAuth2 applications in EmailEngine, for every provider
- [OAuth2 Token Management](/docs/accounts/oauth2-token-management) - Refresh token lifetimes and client secret expiry
