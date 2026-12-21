---
title: Setting Up Gmail with OAuth2 (IMAP/SMTP)
sidebar_label: OAuth2 Setup (IMAP/SMTP)
sidebar_position: 1
description: Register a Google OAuth2 client, connect Gmail and Google Workspace mailboxes to EmailEngine over IMAP and SMTP, and fix the Google-specific setup errors
---

# Setting Up Gmail with OAuth2 (IMAP/SMTP)

EmailEngine connects Gmail and Google Workspace mailboxes over IMAP and SMTP, signing in with an OAuth2 access token (XOAUTH2) instead of a password. The user grants access once on Google's consent screen; EmailEngine stores the refresh token and renews the access token on its own. It makes no Gmail REST API calls for this kind of account.

What has to be in place:

1. **A Google Cloud project** with the Gmail API enabled, the Google Auth Platform configured, and `https://mail.google.com/` on its Data Access page.
2. **An OAuth client of the Web application type** whose authorized redirect URIs include EmailEngine's redirect URL, for example `https://emailengine.example.com/oauth`.
3. **An audience that lets your users in.** `https://mail.google.com/` is a restricted scope: an **Internal** app (Google Workspace only) and an **External** app in testing (up to 100 test users, refresh tokens expire after 7 days) need no verification, while an External app in production has to pass Google's verification with a security assessment. See [Google's scope classifications](./gmail-api-scopes#googles-scope-classifications).

If Google will not grant `https://mail.google.com/` to your application, use the [Gmail API](./gmail-api) instead, which works with narrower scopes. To connect one mailbox without any of this, an [app password](https://support.google.com/accounts/answer/185833) with a plain IMAP account also works.

## What EmailEngine Requests

| | Value |
|---|---|
| Authorization endpoint | `https://accounts.google.com/o/oauth2/v2/auth` |
| Scopes | `https://mail.google.com/` (mail), `openid`, `email`, `profile` (sign-in) |
| Parameters | `access_type=offline` (for a refresh token), `prompt=consent` (the consent screen on every sign-in, so Google issues a refresh token every time), `response_mode=query`, `login_hint` when the address is known, `hd=*` when **Accept only Google Workspace accounts** is on |
| Token endpoint | `https://oauth2.googleapis.com/token`, client ID and secret in the request body |
| Revocation | `https://oauth2.googleapis.com/revoke` |
| IMAP | `imap.gmail.com`, port 993, TLS |
| SMTP | `smtp.gmail.com`, port 465, TLS |

What the scopes do:

- `https://mail.google.com/` - full mailbox access, the only Google scope IMAP and SMTP accept. It is restricted.
- `openid`, `email`, `profile` - the address and name of the account that signed in, delivered in the OpenID Connect ID token. EmailEngine adds them to every user sign-in; they need no configuration and are non-sensitive. An address Google marks `email_verified: false` is not used.

Turning on **Calendars**, **Contacts** or **Tasks** in the Access card adds their scopes (`calendar.readonly` or `calendar`, `contacts.readonly` or `contacts`, `tasks.readonly` or `tasks` under `https://www.googleapis.com/auth/`); see [Calendars, contacts and tasks](/docs/calendars-contacts). Scopes typed into **Custom** are requested on top, for a token you use with other Google APIs; see [OAuth2 token management](/docs/accounts/oauth2-token-management).

## Step 1: Set Up the Google Cloud Project

Follow [Google Cloud Console Setup](./google-cloud-setup), with these values:

1. [Create a project](./google-cloud-setup#create-a-project).
2. [Enable](./google-cloud-setup#enable-the-apis) the **Gmail API**. EmailEngine does not call it for an IMAP account, but without it the Gmail scopes are not offered on the Data Access page.
3. [Configure the Google Auth Platform](./google-cloud-setup#configure-the-google-auth-platform) and choose the audience.
4. On the [Data Access page](./google-cloud-setup#add-the-scopes-on-the-data-access-page), add `https://mail.google.com/`, and the calendar, contacts or tasks scopes if you turn those on.
5. [Create a Web application OAuth client](./google-cloud-setup#create-the-oauth-client) with your redirect URL, and download its JSON file.

## Step 2: Add the Application to EmailEngine

### Option A: Admin Interface

1. Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Gmail**.
2. In the **Application** card, enter an **Application name**, and optionally a **Description**.
3. In the **Connection** card, select **IMAP and SMTP**. The connection is fixed once the app is created.
4. Check the **Access** card. **Mail** is **Full access** (`https://mail.google.com/`), since IMAP has no finer levels, and **Sign-in** always requests `openid`, `email` and `profile`. **Calendars**, **Contacts** and **Tasks** are **Off** unless you turn them on. **Custom** adds scopes; **Left out** drops default ones. The footer counts the scopes and offers **Copy all** for the Data Access page.
5. In the **Credentials** card, select **Load from the client JSON file...** and choose the file from step 1, which fills in **Client ID** and **Client secret**. Check that **Redirect URL** is one of the client's authorized redirect URIs.
6. In the **Sign-in** card:
   - **List in the hosted authentication form** (on for a new app) offers the application on the hosted form. Your own OAuth2 flow works either way.
   - **Title in the form** labels its button there, which tells several Google applications apart.
   - **Accept only Google Workspace accounts** shows only Workspace accounts in Google's account chooser (`hd=*`) and, since v2.82.1, refuses an account whose ID token carries no hosted domain, which is every personal Gmail account. The refused grant is revoked and the user is offered a retry. Before v2.82.1 the option only filtered the chooser.
7. Select **Register app**.

![The Gmail app form with the IMAP and SMTP connection selected, the Access card listing https://mail.google.com/ and the sign-in scopes, and the Credentials and Sign-in cards](/img/screenshots/providers/gmail-imap-app-form.png)

The application's page shows the **Provider ID** your API calls use, and the same scope list under **Access and scopes**:

![A registered Gmail IMAP and SMTP app in EmailEngine with its provider ID, Access and scopes, Credentials and Sign-in cards](/img/screenshots/providers/gmail-app-page.png)

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail",
    "provider": "gmail",
    "enabled": true,
    "baseScopes": "imap",
    "clientId": "YOUR_CLIENT_ID.apps.googleusercontent.com",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "redirectUrl": "https://emailengine.example.com/oauth"
  }'
```

`name`, `clientId`, `clientSecret` and `redirectUrl` are required. `enabled` defaults to `false`, and an application that is not enabled is not offered on the hosted authentication form. `baseScopes` defaults to `imap`. `googleWorkspaceAccounts: true` is **Accept only Google Workspace accounts**, and `title` is **Title in the form**. See [`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2) for every field.

**Response:**

```json
{
  "id": "AAABkQwXd2kAAAAC",
  "created": true
}
```

`id` is the OAuth2 application ID the account examples below refer to. It is not the Google client ID.

## Step 3: Connect Gmail Accounts

### Option A: Hosted Authentication Form

Generate an authentication link:

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user-gmail-account",
    "type": "AAABkQwXd2kAAAAC",
    "email": "user@gmail.com",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`type` preselects the application, so the user goes straight to Google without choosing an account type; leave it out to let the user choose. An application migrated from the legacy single-app settings keeps the ID `gmail`, and that value works too. `email` becomes Google's `login_hint`.

**Response:**

```json
{
  "url": "https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50IjoidXNlci1nbWFpbC1hY2NvdW50In0.k3Qb"
}
```

Send the user to the returned URL. On Google's consent screen they select **Continue** (or **Allow**) with every permission selected. EmailEngine exchanges the code, reads the address from the ID token, stores the account and redirects the user to your `redirectUrl`. In the admin interface, **Accounts** > **Add account** opens the same form. See [Hosted authentication](/docs/accounts/hosted-authentication).

![The hosted authentication form offering Sign in with Microsoft and Sign in with Google buttons under their app titles](/img/screenshots/providers/hosted-form-oauth-choices.png)

Google's consent screen names the application and lists what it asks for. For an IMAP and SMTP application that is full Gmail access:

![Google's consent screen: EmailEngine wants access to your Google Account, to read, compose, send and permanently delete all your email from Gmail](/img/screenshots/google-cloud/22-consent-screen.png)

A user who already granted access first sees a "You're signing back in" page; **Continue** leads to the same consent screen.

If the user unselects a permission on Google's consent screen, EmailEngine revokes the partial grant and shows a page that lists the missing permissions, with a link to sign in again.

### Option B: Your Own Authorization Flow

To send users to Google from your own interface, ask EmailEngine for the authorization URL:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "gmail-user",
    "name": "User Name",
    "email": "user@gmail.com",
    "oauth2": {
      "provider": "AAABkQwXd2kAAAAC",
      "authorize": true,
      "redirectUrl": "https://myapp.example.com/settings"
    }
  }'
```

**Response:**

```json
{
  "redirect": "https://accounts.google.com/o/oauth2/v2/auth?client_id=YOUR_CLIENT_ID.apps.googleusercontent.com&response_type=code&redirect_uri=https%3A%2F%2Femailengine.example.com%2Foauth&response_mode=query&scope=https%3A%2F%2Fmail.google.com%2F+openid+email+profile&access_type=offline&login_hint=user%40gmail.com&prompt=consent&state=account%3Aadd%3A..."
}
```

Redirect the user to `redirect`. Google returns them to EmailEngine's `/oauth` endpoint, which completes the setup as in option A and then sends them to `oauth2.redirectUrl`.

### Option C: Register Tokens You Already Have

If your application runs the OAuth2 flow itself, with the same Google client, register the account with its tokens:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "gmail-user",
    "name": "User Name",
    "email": "user@gmail.com",
    "oauth2": {
      "provider": "AAABkQwXd2kAAAAC",
      "accessToken": "ACCESS_TOKEN_FROM_GOOGLE",
      "refreshToken": "REFRESH_TOKEN_FROM_GOOGLE",
      "expires": "2026-12-31T23:59:59.000Z",
      "auth": {
        "user": "user@gmail.com"
      }
    }
  }'
```

`provider` is the application ID from step 2, and `auth.user` is required. EmailEngine refreshes the tokens with the application's client ID and secret, so they have to come from the same Google client, and your flow has to request `access_type=offline` to receive a refresh token. EmailEngine does not check tokens registered this way. See [`POST /v1/account`](/docs/api/post-v-1-account).

## Step 4: Verify the Setup

**Verify setup** on the application's page (or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify)) checks that the client ID, client secret and redirect URL are set. It cannot test the sign-in itself, which needs a user: connect a test account and read its state.

```bash
curl "https://emailengine.example.com/v1/account/gmail-user" \
  -H "Authorization: Bearer <your-token>"
```

**Expected response** (shortened):

```json
{
  "account": "gmail-user",
  "name": "User Name",
  "email": "user@gmail.com",
  "state": "connected",
  "type": "gmail",
  "app": "AAABkQwXd2kAAAAC",
  "baseScopes": "imap"
}
```

`state` becomes `connected` once EmailEngine has logged in over IMAP. A token or login failure shows as `authenticationError`, with the reason in `lastError`.

## Token Management

EmailEngine renews the access token from the stored refresh token whenever a connection needs a fresh one. There is nothing to trigger by hand.

### Get the Current Access Token

```bash
curl "https://emailengine.example.com/v1/account/gmail-user/oauth-token" \
  -H "Authorization: Bearer <your-token>"
```

The endpoint is disabled by default; enable it under **Configuration** > **Security** ("Allow OAuth2 token access via API"), otherwise it answers 403. See [`GET /v1/account/{account}/oauth-token`](/docs/api/get-v-1-account-account-oauthtoken) and [OAuth2 token management](/docs/accounts/oauth2-token-management).

### Revoke Access When Deleting an Account

Deleting a Gmail account with `revoke=true` or `revoke=required` revokes its grant at Google first:

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/gmail-user?revoke=required" \
  -H "Authorization: Bearer <your-token>"
```

EmailEngine sends the refresh token (the access token when there is none) to Google's revocation endpoint. `revocation.revoked` is `true` when Google confirmed it. A token Google no longer knows, because the user already removed the application or the grant expired, is reported as `reason: "TokenInvalid"`, and `revoke=required` deletes the account in that case too. See [Deleting accounts](/docs/accounts/managing-accounts#deleting-accounts) for every outcome.

Users can also remove the application themselves under **Third-party apps & services** in their [Google Account](https://myaccount.google.com/connections); the account then fails its next token renewal with `invalid_grant`.

## Troubleshooting

A token endpoint failure that is Google's (HTTP 408, 429 or 5xx, or the errors `server_error` and `temporarily_unavailable`) is retried and does not change the account state. Any other refusal is an authentication failure, reported with an [`authenticationError`](/docs/webhooks/authenticationerror) webhook; an account that keeps failing for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time) (three days by default) is [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) until it is re-authorized. Problems with the application itself are shown on its page as a **Failing** badge with the message below.

| Symptom | Cause | Fix |
|---|---|---|
| Google shows `Error 400: redirect_uri_mismatch` | The **Redirect URL** in EmailEngine is not among the client's authorized redirect URIs | Add it to the client in the Google Cloud console, or correct it in EmailEngine. They must match exactly |
| Google refuses the sign-in for some users before the consent screen | An External app in testing, and the user is not a test user; or an Internal app, and the user is outside the organization | Add the user under **Audience** > **Test users**, publish the app, or make it External |
| `https://mail.google.com/` is missing from the Data Access scope list | The Gmail API is not enabled in the project | [Enable the Gmail API](./google-cloud-setup#enable-the-apis), then reload the page |
| "The OAuth Client ID is invalid" on the app page (`INVALID_CLIENT_ID`) | Google answered `invalid_client`, "The OAuth client was not found": a wrong or deleted client ID | Compare the client ID with the client in the Google Cloud console |
| "The OAuth Client Secret is incorrect" on the app page (`INVALID_CLIENT_SECRET`) | Google answered `invalid_client`, "Unauthorized": the secret is wrong or was reset | Load the client JSON file again, or paste the current secret. The token error in the logs carries the first three characters and the length of the stored secret (`clientSecretHint`) to compare |
| The sign-in ends on a page listing missing permissions | The user unselected a permission on Google's consent screen | The user signs in again with the link on the page and keeps every permission selected |
| The sign-in ends with "This setup requires a Google Workspace account" | **Accept only Google Workspace accounts** is on and a personal account signed in | The user signs in with a Workspace account, or turn the option off |
| An account stops syncing about 7 days after it was added, with "Failed to renew the access token for the user" | Google answered `invalid_grant`, "Token has been expired or revoked": the app is External and in testing, where refresh tokens last 7 days | Publish the app (and pass verification), or use an Internal app; then have the user sign in again |
| Refreshes fail with `invalid_grant` for an account that worked for longer | The user removed the application, changed the password of the Google account, or an administrator revoked the grant | The user signs in again |

For any other failure, read the account's state with [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) and its connection log with [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account). What a refresh failure does to an account over time is under [OAuth2 token management](/docs/accounts/oauth2-token-management#token-refresh).

## See Also

- [Google Cloud Console Setup](./google-cloud-setup) - the console steps this page links to
- [Gmail API](./gmail-api) - the other Gmail connection, with narrower scopes
- [Gmail API Scopes Reference](./gmail-api-scopes) - what each scope set allows and how Google classifies it
- [Google Service Accounts](./google-service-accounts) - Workspace mailboxes without per-user consent
- [OAuth2 Setup Guide](/docs/accounts/oauth2-setup) - OAuth2 applications in EmailEngine, for every provider
- [Managing Accounts](/docs/accounts/managing-accounts) - deleting accounts and revoking their grants
