---
title: Outlook Application Access (Client Credentials)
sidebar_label: Application Access (Client Credentials)
sidebar_position: 2
description: Register a Microsoft Entra application with application permissions and admin consent, and connect any Microsoft 365 mailbox of the tenant to EmailEngine with no user sign-in
---

# Outlook Application Access (Client Credentials)

With **application access**, EmailEngine authenticates as the application itself with the OAuth2 client credentials grant, and no user signs in. An administrator grants the application access once, and you then add any mailbox of the tenant, shared mailboxes included, by its address. The `outlookService` provider that implements it is available since v2.65.0.

Before mailboxes can be added, these have to be in place:

1. **A single-tenant app registration in Microsoft Entra ID**, in the tenant that holds the mailboxes. Application access always works in one tenant, so EmailEngine needs its **Directory (tenant) ID**.
2. **The Microsoft Graph application permissions** `Mail.ReadWrite` and `Mail.Send`, with **admin consent** granted. They cover every mailbox of the tenant.
3. **A client secret.** It expires, after 24 months at most, and every account of the app stops working when it does.
4. **Two notification endpoints of EmailEngine reachable from the internet**, because accounts sync through Microsoft Graph change notifications (see [MS Graph API Backend](./ms-graph-api#change-notifications)).

Application access works with Microsoft 365 only, not with personal Microsoft accounts, and only over the MS Graph API: client credentials cannot be used for IMAP or SMTP in EmailEngine.

| | Application access | [Delegated access](./outlook-365) |
|---|---|---|
| **Who grants access** | An administrator, once, for the whole tenant | Each user, for their own mailbox |
| **Entra permissions** | Application permissions with admin consent | Delegated permissions |
| **Mailboxes** | Any mailbox of the tenant | The signed-in user's, plus [shared mailboxes](./shared-mailboxes) they can reach |
| **Connection** | MS Graph API only | IMAP and SMTP, or MS Graph API |
| **Accounts** | Personal accounts not supported | Work, school and personal accounts |
| **Adding accounts** | **Add account** on the app page, or the API | Hosted authentication form, or the API |
| **Supported account types** | One tenant, by its ID | `common`, `organizations`, `consumers` or a tenant ID |

## What EmailEngine Requests

| | Value |
|---|---|
| Grant | `client_credentials`, with the client ID and secret in the request body |
| Token endpoint | `{login}/{tenant}/oauth2/v2.0/token` |
| Scope | `{graph}/.default`, which stands for every application permission the registration was granted |
| Mailbox | `{graph}/v1.0/users/{oauth2.auth.user}/...` |

`{login}` and `{graph}` depend on the **Azure cloud environment**:

| Cloud (`cloud`) | `{login}` | `{graph}` |
|---|---|---|
| Azure global service (`global`) | `https://login.microsoftonline.com` | `https://graph.microsoft.com` |
| GCC High (`gcc-high`) | `https://login.microsoftonline.us` | `https://graph.microsoft.us` |
| DoD (`dod`) | `https://login.microsoftonline.us` | `https://dod-graph.microsoft.us` |
| Azure China (`china`) | `https://login.chinacloudapi.cn` | `https://microsoftgraph.chinacloudapi.cn` |

The application permissions EmailEngine relies on:

| Permission | Needed for |
|---|---|
| `Mail.ReadWrite` | Reading and changing mail, and the change subscription. Required |
| `Mail.Send` | Sending. Required |
| `Calendars.Read` or `Calendars.ReadWrite`, `Contacts.Read` or `Contacts.ReadWrite`, `Tasks.Read` or `Tasks.ReadWrite` | Only when the app's **Calendars**, **Contacts** or **Tasks** row is on. See [Calendars, Contacts and Tasks](/docs/calendars-contacts) |
| `User.Read.All` | Optional. Read each mailbox owner's `preferredLanguage` to set the account locale |

When an account connects, EmailEngine reads the mailbox's inbox folder; that request decides whether the account connects. While the account has no locale, it then reads the owner's profile for the language. Without `User.Read.All` that read fails, EmailEngine logs a warning naming the permission, and the account connects without a locale.

A client credentials token has no refresh token, and EmailEngine requests a new one when the old one expires. Since the `.default` scope lists no permissions, EmailEngine treats every application access account as full access (never send-only).

## Step 1: Register the Application in Microsoft Entra

Open the [Microsoft Entra admin center](https://entra.microsoft.com/) or the [Azure portal](https://portal.azure.com/), go to **App registrations** and select **New registration**. For GCC High, DoD and China, register it in that cloud's own portal; see [Cloud environments](./outlook-365#cloud-environments).

![The App registrations page in the Azure portal, with the New registration button](/img/screenshots/microsoft-entra/01-app-registrations.png)

- **Name**: any name; nobody signs in to see it.
- **Supported account types**: **Single tenant only** for your organization.
- **Redirect URI**: leave it empty. The client credentials flow uses no redirect.

![The Supported account types dropdown with Single tenant only selected](/img/screenshots/microsoft-entra/02-account-types.png)

Select **Register**. The **Overview** page lists the **Application (client) ID** and the **Directory (tenant) ID**; copy both.

![The Overview page of the app registration, listing the Application (client) ID and Directory (tenant) ID](/img/screenshots/microsoft-entra/04-overview.png)

## Step 2: Add Application Permissions and Grant Admin Consent

Open **API permissions**, select **Add a permission**, then **Microsoft Graph**.

![The Request API permissions panel with Microsoft Graph at the top](/img/screenshots/microsoft-entra/06-request-api-permissions.png)

Choose **Application permissions**, not **Delegated permissions**, and add `Mail.ReadWrite` and `Mail.Send`, plus the calendar, contacts and tasks permissions and `User.Read.All` if you want them (see the table above). The delegated `User.Read` that a new registration carries is not used and can be removed.

Then select **Grant admin consent for *your organization***. Application permissions do nothing until an administrator has consented to them: the **Status** column of every permission should show it as granted for your organization. Only an administrator allowed to consent to application permissions can do this; see [Grant tenant-wide admin consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent).

![API permissions of an Entra app registration: Mail.ReadWrite, Mail.Send and User.Read.All as Application permissions, each granted for the organization](/img/screenshots/microsoft-entra/12-application-permissions-granted.png)

## Step 3: Create a Client Secret

Open **Certificates & secrets**, then **New client secret**. Give it a description and an expiry; the portal offers up to 24 months.

![The Add a client secret panel with a description and an expiry](/img/screenshots/microsoft-entra/09-add-client-secret.png)

Copy the **Value** right away. It is shown only once, and the **Secret ID** next to it is not the secret.

![A created client secret, with its Value and Secret ID columns](/img/screenshots/microsoft-entra/10-client-secret-created.png)

## Step 4: Add the Application to EmailEngine

### Option A: Admin Interface

Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Outlook (application)**, and fill in the cards:

1. **Application**: an **Application name** and an optional **Description**.
2. **Access**: **Mail** is always **Full access** to every mailbox of the tenant (`Mail.ReadWrite` and `Mail.Send`). **Calendars**, **Contacts** and **Tasks** can each be **Off**, **Read only** or **Read and write**. The footer counts the permissions and has a **Copy all** button. There are no **Custom** or **Left out** rows: the `.default` scope always stands for everything granted in Entra.
3. **Credentials**: the **Application (client) ID**, the **Client secret** (its **Value**), the **Azure cloud environment** and the **Directory (tenant) ID**.
4. **Change notifications**: the two endpoints Microsoft Graph posts to. Nothing to fill in.

Select **Register app**. The form has no **Connection** card (the connection is always MS Graph API), no **Redirect URL** and no **Sign-in** card, since application access is never offered on the hosted authentication form.

![The Outlook (application) app form: Access card with Mail at Full access for every mailbox of the tenant, Calendars, Contacts and Tasks off, a note on the optional User.Read.All permission, and the Credentials card with the Directory (tenant) ID](/img/screenshots/providers/outlook-service-app-form.png)

The registered app's page has an **Add account** button, the **Provider ID**, the application permissions under **Access and scopes**, when the client secret expires, and an **Adding accounts** card with a ready `curl` command:

![A registered Outlook (application) app: Add account, Edit app and Verify setup buttons, the Provider ID, the application permissions Mail.ReadWrite and Mail.Send, and the Credentials card](/img/screenshots/providers/outlook-service-app-page.png)

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Microsoft 365 service",
    "provider": "outlookService",
    "cloud": "global",
    "authority": "f8cdef31-a31e-4b4a-93e4-5f571e91255a",
    "clientId": "YOUR_APPLICATION_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET_VALUE"
  }'
```

- `authority` is the Directory (tenant) ID and is required. `common`, `organizations` and `consumers` are refused.
- `cloud` defaults to `global`; the other values are `gcc-high`, `dod` and `china`.
- `redirectUrl` is not accepted for this provider, and `baseScopes`, `extraScopes` and `skipScopes` have no effect.
- `calendarAccess`, `contactsAccess` and `tasksAccess` (`none`, `read`, `write`) set the **Access** card.
- `clientSecretExpiresAt` is the expiry date of the client secret (since v2.96.0), used only while EmailEngine cannot read the date from Microsoft Entra itself.

**Response:**

```json
{
  "id": "AAABopdD7zwAAAAX",
  "created": true
}
```

`id` is the OAuth2 application ID, the **Provider ID** on the app's page. It is not the Application (client) ID from Entra.

## Step 5: Verify the Setup

**Verify setup** on the app's page, or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify) (both since v2.68.0), runs the real authentication chain. Enter a mailbox address of the tenant to test mailbox access as well:

1. **Configuration**: the client ID, secret and tenant are set.
2. **Client credentials token**: Microsoft Entra issued an app-only token. A failure here is the tenant ID, client ID or secret, or missing admin consent.
3. **Mailbox access (Microsoft Graph)**, with a mailbox address only: the inbox of that mailbox is readable. A 403 means a missing application permission or admin consent, a 404 that the mailbox is not in the tenant.
4. **Mailbox owner profile**, with a mailbox address only: the owner's language is readable. Without `User.Read.All` this step is reported as skipped, not failed, because accounts connect without it.

The verifier only reads; it changes no mailbox and sends no mail.

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2/AAABopdD7zwAAAAX/verify" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"account": "jane@contoso.com"}'
```

**Response** (shortened):

```json
{
  "app": "AAABopdD7zwAAAAX",
  "provider": "outlookService",
  "authMethod": "clientCredentials",
  "account": "jane@contoso.com",
  "ok": true,
  "steps": [
    { "id": "config", "label": "Configuration", "status": "ok", "message": "Client credentials configuration is present" },
    { "id": "token", "label": "Client credentials token", "status": "ok", "message": "App-only access token obtained from Microsoft Entra" },
    { "id": "mailbox", "label": "Mailbox access (Microsoft Graph)", "status": "ok", "message": "The inbox of jane@contoso.com is readable" },
    { "id": "profile", "label": "Mailbox owner profile", "status": "skip", "message": "Insufficient privileges to complete the operation.", "hint": "Optional. Without the User.Read.All application permission accounts still connect; only their locale is not detected." }
  ]
}
```

The `message` of a failed or skipped step is Microsoft's own error text.

## Step 6: Add Mailboxes

The hosted authentication form does not offer application access apps, because nobody signs in.

### Add Account Dialog

**Add account** on the app's page (since v2.68.0) asks for a **Full name**, an **Email address** and an optional **Account ID**, and registers the account. Leave the account ID empty to have one generated.

### API

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "jane",
    "name": "Jane Doe",
    "email": "jane@contoso.com",
    "oauth2": {
      "provider": "AAABopdD7zwAAAAX",
      "auth": {
        "user": "jane@contoso.com"
      }
    }
  }'
```

- `oauth2.provider` is the application ID from step 4.
- `oauth2.auth.user` names the mailbox: its address or user principal name. It is what EmailEngine puts in the Graph path. An account without it fails with `MissingTargetUser`.
- No `accessToken` or `refreshToken`: EmailEngine obtains tokens itself.

**Response:**

```json
{
  "account": "jane",
  "state": "new"
}
```

`state` is `existing` when an account with that ID was updated instead. Repeat the call for every mailbox; they all share the application. For a shared mailbox, use its address as `auth.user`, and when its public address differs from its user principal name, see [Email address vs UPN mismatch](./shared-mailboxes#email-address-vs-upn-mismatch).

## Step 7: Verify the Connection

```bash
curl "https://emailengine.example.com/v1/account/jane" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened):

```json
{
  "account": "jane",
  "name": "Jane Doe",
  "email": "jane@contoso.com",
  "state": "connected",
  "type": "outlookService",
  "app": "AAABopdD7zwAAAAX",
  "oauth2": {
    "provider": "AAABopdD7zwAAAAX",
    "auth": { "user": "jane@contoso.com" }
  },
  "outlookSubscription": {
    "id": "0b6f3a52-9a8e-4f1d-8c33-2f7e1d5b6a90",
    "expirationDateTime": "2026-12-24T10:30:00.000Z",
    "state": { "state": "created", "time": 1766313000000 }
  }
}
```

`state` becomes `connected` once the inbox could be read. `outlookSubscription` is the account's change subscription; see [Subscription failures](./ms-graph-api#subscription-failures) when its `state.state` is `error`.

## Token Management

### Client Secret Expiry

Since v2.96.0, EmailEngine reads the expiry date of the client secret from Microsoft Entra, with no extra API permission, and shows it on the app's page as **Client secret expires**. From 30 days before the date the page shows a warning with a **Replace secret** button, and the [`oauthSecretExpiring`](/docs/webhooks/oauthsecretexpiring) webhook is sent at 30 days, 7 days and on expiry. Create a new secret in Entra and save it with **Edit app**. See [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry).

### Reading the Access Token

[`GET /v1/account/{account}/oauth-token`](/docs/accounts/oauth2-token-management) returns the current token when the OAuth2 token API is enabled under **Configuration** > **Security**. A client credentials token reaches every mailbox the application was granted, not only the account's, so the endpoint refuses it with 403 and the code `ApplicationCredentialToken` to an API token that is bound to one account or carries restricted permissions. The admin interface and unrestricted API tokens still get it.

### Revoking Access

An application access account has no per-account grant. Deleting it with `revoke=true` deletes it without revoking anything, and `revoke=required` refuses to delete it with HTTP 409 and the code `RevocationNotConfirmed`. To end the application's access to every mailbox, revoke the admin consent or delete the client secret in Entra.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| **Verify setup** fails at **Client credentials token** | Wrong tenant ID, client ID or secret, or no admin consent | Check the IDs on the registration's **Overview** page, paste the secret's **Value**, and grant admin consent |
| The app page shows "The Outlook OAuth Client Secret is either expired or not yet valid" | Microsoft answered `AADSTS7000222`: the secret expired | Create a new secret and save it with **Edit app** |
| The app page shows "The Outlook OAuth Client Secret is invalid" | `AADSTS7000215`, usually the **Secret ID** pasted instead of the **Value** | Paste the secret's **Value** |
| The app page shows "The Outlook OAuth Application ID provided is invalid" | `AADSTS700016`: no such application in the tenant or cloud | Check the **Application (client) ID**, the **Directory (tenant) ID** and the **Azure cloud environment** |
| **Mailbox access** fails with 403, or the account is in `authenticationError` with an access denied message | The application lacks `Mail.ReadWrite` as an **application** permission, or admin consent was not granted | Add the application permission and grant admin consent |
| **Mailbox access** fails with 404, or the account is in `authenticationError` | The address in `auth.user` is not a mailbox of the tenant | Use the mailbox's address or user principal name in `auth.user` |
| The account fails with `MissingTargetUser` | The account was registered without `oauth2.auth.user` | Set `oauth2.auth.user` to the mailbox address |
| The log warns that the mailbox owner profile could not be read | `User.Read.All` is not granted, so the locale is not detected | Add `User.Read.All` as an application permission, or ignore it |
| The account reports `connectError` with `SubscriptionSetupError` | Graph refused the change subscription and the mailbox cannot be read | See [Subscription failures](./ms-graph-api#subscription-failures) |
| The account is connected, but new mail arrives only every few minutes | Graph cannot reach the notification endpoints, or the Service URL is not set | Make the [two endpoints](./ms-graph-api#change-notifications) reachable, or set `notificationBaseUrl` |
| `oauth-token` answers 403 `ApplicationCredentialToken` | The API token is bound to one account or restricted | Read the token with an unrestricted API token, or from the admin interface |
| `DELETE ...?revoke=required` answers 409 | There is no per-account grant to revoke | Use `revoke=true`, or no `revoke` |

For any other failure, read the account's state with [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) and its connection log with [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account).

## See Also

- [Outlook Delegated Access](./outlook-365) - The interactive alternative, and the cloud environments
- [MS Graph API Backend](./ms-graph-api) - Change notifications, subscription failures and sending
- [Shared Mailboxes](./shared-mailboxes) - Shared mailboxes with application, delegated or direct access
- [OAuth2 Token Management](/docs/accounts/oauth2-token-management) - Client secret expiry and reading tokens
- [Microsoft identity platform: client credentials flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow) - Microsoft's reference for the grant
