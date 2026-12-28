---
title: Setting Up Mail.ru with OAuth2
sidebar_position: 6
description: Register a Mail.ru OAuth2 application, connect Mail.ru mailboxes to EmailEngine over IMAP and SMTP, and fix the Mail.ru-specific setup errors
---

# Setting Up Mail.ru with OAuth2

EmailEngine connects Mail.ru mailboxes over IMAP and SMTP, signing in with an OAuth2 access token (XOAUTH2) instead of a password. The user grants access once on Mail.ru's consent screen; EmailEngine stores the refresh token and renews the access token, which Mail.ru issues for one hour, on its own.

Three switches decide whether that works, and Mail.ru reports none of them as an error:

1. **The application's mailbox access.** In the Mail.ru application settings, **Access mailbox with IMAP, POP and SMTP** has to be on. Without it Mail.ru grants a token that signs the user in but cannot open the mailbox.
2. **The user's mail access.** Every user has to allow mail access for applications in their own Mail.ru account. Without it the consent screen cannot be confirmed.
3. **Offline access.** The user has to leave **Access your data without signing in again (offline access)** selected on the consent screen. Without it Mail.ru issues no refresh token, and the account would stop working an hour later.

EmailEngine checks the grant it receives and refuses the setup, with a message that names the cause, when the first or the third is missing.

:::warning[Accounts added before v2.98.0]
Up to v2.97.0, EmailEngine did not request the `offline_access` scope, so Mail.ru issued no refresh token and every newly added Mail.ru account stopped syncing one hour after it was added. Upgrade, then have the users of such accounts sign in again through the [hosted authentication form](#option-a-hosted-authentication-form). An account that holds a refresh token is not affected and needs nothing.
:::

## What EmailEngine Requests

| | Value |
|---|---|
| Authorization endpoint | `https://oauth.mail.ru/login` |
| Scopes | `userinfo`, `mail.imap`, `offline_access` |
| Consent | `prompt=consent`, so Mail.ru shows the consent screen on every sign-in |
| Token endpoint | `https://oauth.mail.ru/token`, client authentication with HTTP Basic (client ID and secret) |
| User info | `https://oauth.mail.ru/userinfo`, to read the address of the account that signed in |
| Revocation | `https://o2.mail.ru/api/v1/oauth2/token/revoke` |
| IMAP | `imap.mail.ru`, port 993, TLS |
| SMTP | `smtp.mail.ru`, port 465, TLS |

What the scopes do:

- `userinfo` - the user's name and email address. Mail.ru expands it to `openid profile email` in the granted scope.
- `mail.imap` - IMAP, POP3 and SMTP access with the token. Mail.ru grants it only to an application whose **Access mailbox with IMAP, POP and SMTP** setting is on.
- `offline_access` - a refresh token. Mail.ru honors it only together with `prompt=consent`; the older `prompt_force=1` parameter, which EmailEngine sent up to v2.97.0, makes Mail.ru drop the scope without an error.

A successful grant answers with a scope like `mail.imap userinfo openid profile email offline_access`. Mail.ru does not rotate the refresh token: a refresh returns the same refresh token and a new access token, again valid for 3600 seconds.

PKCE is supported by Mail.ru but not required, and EmailEngine does not use it; the client secret authenticates the code exchange.

## Step 1: Register a Mail.ru Application

1. Sign in at the [Mail.ru application console](https://o2.mail.ru/app/) with the Mail.ru account that should own the application.
2. Create an application:
   - **Project name**: shown to users on the consent screen.
   - **All redirect_uri**: the redirect URL of your EmailEngine instance, `https://emailengine.example.com/oauth` for an instance at that address. It has to match the **Redirect URL** field in EmailEngine exactly. One URI per line if you register more than one.
   - Accept the license agreement and the data use rules (the checkbox reads "Я ознакомился и принимаю условия Лицензионного соглашения и Правил использования данных"), then select **Connect site**.
3. Open the application again to edit it. The page shows the **Application ID / Client ID** and the **Secret / Client Secret**; copy both.
4. Under **Additional features**, select **Access mailbox with IMAP, POP and SMTP**, then **Save changes**.

![The Mail.ru application settings with Access mailbox with IMAP, POP and SMTP selected](/img/screenshots/mailru/mailru-app-settings.png)

Mail.ru has no scope settings in the console. Mailbox access is this one checkbox, and it does not need a review: **Submit for review** under it is for other features, such as One Tap sign-in.

:::info[Changes take a few minutes]
Mail.ru needs a few minutes to apply a new application, and again after the application is edited. Until then the consent screen and the token endpoint answer `bad client` (`invalid_client`, `error_code` 2) for that client ID, which looks like a wrong client ID or secret. Wait about five minutes before testing.
:::

## Step 2: Add the Application to EmailEngine

### Option A: Admin Interface

1. Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Mail.ru**.
2. In the **Application** card, enter an **Application name**, and optionally a **Description**.
3. Check the **Access** card (since v2.98.0). It lists the scopes the application requests: `mail.imap` for mail, `userinfo` and `offline_access` for sign-in. Mail.ru has no finer mail levels, so there is nothing to choose; add scopes under **Custom** or drop one under **Left out** only if your integration needs it.
4. In the **Credentials** card, enter the **Client ID** and **Client secret** from step 1. **Redirect URL** is filled in from the `serviceUrl` setting; it has to be one of the redirect URIs of the Mail.ru application. EmailEngine stores the secret encrypted only when [field encryption](/docs/deployment/encryption) is set up.
5. In the **Sign-in** card, leave **List in the hosted authentication form** selected so users can pick the application on the hosted form, and optionally set a **Title in the form**.
6. Select **Register app**.

![The Mail.ru app form in EmailEngine: the Access card with the mail.imap, userinfo and offline_access scopes, and the Credentials card](/img/screenshots/providers/mailru-app-form.png)

Mail.ru applications connect over IMAP and SMTP only, so the form has no **Connection** card. `mail.imap` and `offline_access` cannot be left out: EmailEngine refuses every account set up without them, so since v2.98.0 it also refuses to save an application that leaves either one out. The API answers 400 with the code `RequiredScopeLeftOut`.

The **Access and scopes** card of the registered application lists the same scopes, followed by what users need before they can connect:

![A registered Mail.ru app in EmailEngine, with its scopes and the setup steps for users](/img/screenshots/providers/mailru-app-page.png)

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Mail.ru",
    "provider": "mailRu",
    "enabled": true,
    "clientId": "YOUR_MAIL_RU_CLIENT_ID",
    "clientSecret": "YOUR_MAIL_RU_CLIENT_SECRET",
    "redirectUrl": "https://emailengine.example.com/oauth"
  }'
```

`name`, `clientId`, `clientSecret` and `redirectUrl` are required. `enabled` defaults to `false`, and an application that is not enabled is not offered on the hosted authentication form.

**Response:**

```json
{
  "id": "AAABkQwXd2kAAAAC",
  "created": true
}
```

`id` is the OAuth2 application ID the account examples below refer to.

## Step 3: Users Allow Mail Access in Their Mail.ru Account

Each Mail.ru user decides whether applications may reach their mailbox, with the **Доступ к Почте по IMAP, POP и SMTP** (access to mail over IMAP, POP and SMTP) switch on the [external services page](https://account.mail.ru/oauth/applications) of their account. Mail.ru describes it in its [help article on connected applications](https://help.mail.ru/id/settings/security/apps).

![The external services page of a Mail.ru account, with mail access switched on and EmailEngine listed](/img/screenshots/mailru/mailru-user-mail-access.png)

- While the switch is off, the consent screen leaves **Access email using IMAP, POP3 and SMTP** unselected with a note to enable OAuth tokens in the profile, and **Allow** cannot be selected. Point users who report a disabled **Allow** button here.
- Switching it off later ends the access of every application at once: refreshes fail with `invalid_grant` and SMTP logins are refused. Switching it on again restores nothing; the user has to sign in again.
- Applications the user has signed in to are listed below the switch, and the user can remove one there.

## Step 4: Connect Mail.ru Accounts

### Option A: Hosted Authentication Form

Generate an authentication link:

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user-mailru-account",
    "type": "AAABkQwXd2kAAAAC",
    "name": "User Mail.ru Account",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`type` preselects the account type, so the user skips the type selection; set it to the ID of your Mail.ru application. It is ignored for an application that is not enabled. An application migrated from the legacy single-app settings keeps the ID `mailRu`, and that value works too. Leave `type` out to let the user choose from every account type.

**Response:**

```json
{
  "url": "https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50IjoidXNlci1tYWlscnUtYWNjb3VudCJ9&sig=k3Qb8nWc&type=AAABkQwXd2kAAAAC"
}
```

Send the user to the returned URL. EmailEngine redirects them to Mail.ru, which shows the consent screen:

![The Mail.ru consent screen for EmailEngine](/img/screenshots/mailru/mailru-consent.png)

The user selects **Allow**, keeping every item selected, and Mail.ru sends them back to EmailEngine. EmailEngine exchanges the code for tokens, checks the grant, reads the account's address from Mail.ru's user info endpoint and stores the account under it, then redirects the user to your `redirectUrl`.

The grant check refuses the setup in two cases, revokes the grant it received and shows the user the reason:

| Message | Cause | Fix |
|---|---|---|
| Mail.ru did not grant access to the mailbox. Turn on "Access mailbox with IMAP, POP and SMTP" in the settings of the Mail.ru application, then try again. | The application's mailbox access is off, so the grant lacks `mail.imap` | Select the checkbox in the [application settings](#step-1-register-a-mailru-application), wait a few minutes, then have the user sign in again |
| Mail.ru did not issue a refresh token, so the account would stop working within an hour. Try again and keep "Access your data without signing in again (offline access)" selected on the Mail.ru consent screen. If the screen does not offer it, the OAuth2 application in EmailEngine leaves out the "offline_access" scope. | The user unselected offline access, or the application was saved with `offline_access` left out before EmailEngine refused that | Have the user sign in again with the item selected, or remove `offline_access` from **Left out** in the **Access** card |

Both checks were added in v2.98.0. Before that, such grants created accounts that failed later with authentication errors.

### Option B: Your Own Authorization Flow

To send users to Mail.ru from your own interface, ask EmailEngine for the authorization URL:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "mailru-user",
    "name": "User Name",
    "email": "user@mail.ru",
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
  "redirect": "https://oauth.mail.ru/login?client_id=YOUR_MAIL_RU_CLIENT_ID&response_type=code&scope=userinfo+mail.imap+offline_access&redirect_uri=https%3A%2F%2Femailengine.example.com%2Foauth&state=account%3Aadd%3A...&prompt=consent"
}
```

Redirect the user to `redirect`. Mail.ru returns them to EmailEngine's `/oauth` endpoint, which completes the setup as in option A and then sends them to `oauth2.redirectUrl`.

### Option C: Register Tokens You Already Have

If your application runs the OAuth2 flow itself, register the account with its tokens:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "mailru-user",
    "name": "User Name",
    "email": "user@mail.ru",
    "oauth2": {
      "provider": "AAABkQwXd2kAAAAC",
      "accessToken": "ACCESS_TOKEN_FROM_MAILRU",
      "refreshToken": "REFRESH_TOKEN_FROM_MAILRU",
      "expires": "2026-12-31T23:59:59.000Z",
      "auth": {
        "user": "user@mail.ru"
      }
    }
  }'
```

`provider` is the application ID from step 2, and `auth.user` is required. The tokens have to come from the same Mail.ru application, since EmailEngine refreshes them with its client ID and secret. Request `offline_access` with `prompt=consent` in your flow, or Mail.ru issues no refresh token and the account stops working when the access token expires. EmailEngine does not check tokens registered this way.

## Step 5: Verify the Connection

```bash
curl "https://emailengine.example.com/v1/account/mailru-user" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened):

```json
{
  "account": "mailru-user",
  "name": "User Name",
  "email": "user@mail.ru",
  "state": "connected",
  "type": "mailRu",
  "app": "AAABkQwXd2kAAAAC",
  "oauth2": {
    "provider": "AAABkQwXd2kAAAAC",
    "auth": { "user": "user@mail.ru" }
  }
}
```

`state` becomes `connected` once EmailEngine has logged in over IMAP.

## Token Management

EmailEngine renews the access token when it is about to expire, about once an hour for an active account. There is nothing to trigger by hand.

### Get the Current Access Token

```bash
curl "https://emailengine.example.com/v1/account/mailru-user/oauth-token" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The endpoint is disabled by default; enable it under **Configuration** > **Security** ("Allow OAuth2 token access via API"), otherwise it answers 403. `EENGINE_ENABLE_OAUTH_TOKENS_API=true` sets the initial value only, while the setting has never been saved. See [OAuth2 token management](/docs/accounts/oauth2-token-management).

**Response:**

```json
{
  "account": "mailru-user",
  "user": "user@mail.ru",
  "provider": "mailRu",
  "app": "AAABkQwXd2kAAAAC",
  "accessToken": "current-access-token",
  "registeredScopes": ["mail.imap", "userinfo", "openid", "profile", "email", "offline_access"],
  "expires": "2026-12-20T12:00:00.000Z",
  "cached": true
}
```

### Reconnect the Account

To rebuild the connection, which also discards the cached access token:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/mailru-user/reconnect" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reconnect": true}'
```

The body is required: a request without one answers 400, and `{}` requests nothing, because `reconnect` defaults to `false`. The response is `{"reconnect": true}` when a reconnect was requested, and since v2.79.4 `{"reconnect": false}` for an account that EmailEngine [switched off after repeated authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures); re-authorize such an account instead.

### Revoke Access When Deleting an Account

Since v2.98.0, deleting a Mail.ru account with `revoke=true` or `revoke=required` revokes its grant at Mail.ru:

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/mailru-user?revoke=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Mail.ru answers a revocation with HTTP 200 and an empty body, and, as [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009#section-2.2) allows, gives the same answer for a token it no longer knows. `revocation.revoked` is therefore `true` whenever Mail.ru accepted the request. See [deleting accounts](/docs/accounts/managing-accounts) for the other fields of the outcome.

## Troubleshooting

Mail.ru answers most token endpoint errors with HTTP 200 and an OAuth2 error body, so a failed refresh in the logs reads like `Token request failed for mailRu (refresh_token, HTTP 200): invalid_grant - ...`. The status is Mail.ru's, not a sign that the request succeeded. Since v2.98.0, `server_error` and `temporarily_unavailable` answers are treated as a temporary failure and retried; every other error is an authentication failure, reported with an [`authenticationError`](/docs/webhooks/authenticationerror) webhook.

| Symptom | Cause | Fix |
|---|---|---|
| `bad client` on the consent screen, or `invalid_client` from the token endpoint | A new or just edited application that Mail.ru has not applied yet, or a wrong client ID or secret | Wait about five minutes. If it persists, compare the client ID and secret with the application console. For an `invalid_client` answer the application's page in EmailEngine shows a **Failing** badge with "Mail.ru rejected the OAuth client" |
| `bad redirect_uri` on the consent screen | The **Redirect URL** in EmailEngine is not among the application's redirect URIs | Add it in the application console, or correct it in EmailEngine |
| **Allow** cannot be selected on the consent screen | The user's mail access switch is off | The user switches it on (step 3) and signs in again |
| The setup ends with "Mail.ru did not grant access to the mailbox" | The application's **Access mailbox with IMAP, POP and SMTP** is off | Turn it on (step 1), wait a few minutes, sign in again |
| The setup ends with "Mail.ru did not issue a refresh token" | Offline access was unselected on the consent screen, or `offline_access` is left out in the application | Sign in again with the item selected, or remove the scope from **Left out** in the **Access** card |
| An account stopped syncing one hour after it was added | It was added with v2.97.0 or earlier, which received no refresh token | Upgrade and have the user sign in again |
| Refreshes fail with `invalid_grant` for an account that used to work | The user removed the application, switched mail access off, or the grant was revoked | The user signs in again. Switching mail access back on does not revive the old grant |
| IMAP or SMTP rejects the token as invalid or expired while refreshes succeed | The grant lacks `mail.imap`, which happens to accounts set up before v2.98.0 while the application's mailbox access was off | Turn the application setting on and have the user sign in again |

For any other failure, read the account's state with [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) and its connection log with [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account).

## See Also

- [OAuth2 Setup Guide](/docs/accounts/oauth2-setup) - OAuth2 applications in EmailEngine, for every provider
- [OAuth2 Token Management](/docs/accounts/oauth2-token-management) - reading and using the stored access tokens
- [Hosted Authentication](/docs/accounts/hosted-authentication) - the sign-in pages EmailEngine serves to your users
- [Managing Accounts](/docs/accounts/managing-accounts) - deleting accounts and revoking their grants
- [authenticationError webhook](/docs/webhooks/authenticationerror) - the event sent when a refresh is refused
