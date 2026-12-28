---
title: Shared Mailboxes (Microsoft 365)
sidebar_label: Shared Mailboxes
sidebar_position: 3
description: Connect Microsoft 365 shared mailboxes to EmailEngine with application, delegated or direct access, and the scopes, mailbox permissions and limits of each
keywords:
  - Microsoft 365
  - shared mailboxes
  - Office 365
  - delegated access
  - application access
  - client credentials
  - OAuth2
---

# Shared Mailboxes (Microsoft 365)

A Microsoft 365 shared mailbox belongs to no single user: several users open it with their own credentials, and nobody signs in as the mailbox itself. EmailEngine can reach one in three ways, which differ in whose credential it uses.

| | [Application access](#application-access-setup-recommended) | [Delegated access](#delegated-access-setup) | [Direct access](#direct-access-setup) |
|---|---|---|---|
| **Credential** | The application's own | The tokens of another EmailEngine account, whose user can open the mailbox | Tokens of a user who can open the mailbox, stored with the shared mailbox account |
| **User sign-in** | None | Once, for the main account | Once per mailbox |
| **Admin consent** | Required, once | Not required by Microsoft, unless the tenant demands it | Not required by Microsoft, unless the tenant demands it |
| **Connection** | MS Graph API only | IMAP and SMTP, or MS Graph API | IMAP and SMTP, or MS Graph API |
| **Changes on MS Graph API** | Change notifications | New mail only, by polling (see [MS Graph API](#ms-graph-api-backend)) | New mail only, by polling (see [MS Graph API](#ms-graph-api-backend)) |

Which to choose:

- **Application access** when an administrator can consent. Any mailbox of the tenant is then added by its address, and it is the only way to get change notifications over MS Graph API.
- **Delegated access** when admin consent is not available and one user has access to several shared mailboxes. The user signs in once.
- **Direct access** for a single shared mailbox, when you do not need the signing-in user's own mailbox in EmailEngine. Every account added this way keeps its own copy of the tokens, so the same user can also have an account for their own mailbox.

## Application Access Setup (Recommended)

Set up an Outlook (application) app as described in [Outlook Application Access (Client Credentials)](./outlook-client-credentials). A shared mailbox is then added like any other mailbox of the tenant, with its address as `oauth2.auth.user`, either with **Add account** on the app's page or through the API:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABopdD7zwAAAAX",
      "auth": { "user": "support@contoso.com" }
    }
  }'
```

`provider` is the **Provider ID** of the app. The application permissions cover every mailbox of the tenant, so there is no sign-in, no delegation and no extra scope.

## Delegated Access Setup

A main account signs in through OAuth2, and each shared mailbox account names it as the source of its tokens (since v2.49.0).

You need:

1. A [delegated Outlook app](./outlook-365) in EmailEngine.
2. A user with access to the shared mailbox in Exchange. See [Mailbox permissions](#mailbox-permissions).
3. For the MS Graph API connection, the [additional scopes](#additional-scopes-for-ms-graph-api) on the app, before the user signs in.

### Step 1: Add the Main Account

Generate an authentication link and have the user open it:

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "john",
    "name": "John Doe",
    "email": "john@contoso.com",
    "type": "AAABopdD65UAAAAW",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`type` is the ID of the delegated Outlook app.

### Step 2: Add the Shared Mailboxes

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "auth": {
        "delegatedUser": "support@contoso.com",
        "delegatedAccount": "john"
      }
    }
  }'
```

| Field | Value |
|---|---|
| `oauth2.provider` | The application ID the main account uses. The API answers 400 to delegation fields without it |
| `oauth2.auth.delegatedUser` | The shared mailbox: its address, user principal name or Microsoft 365 user ID |
| `oauth2.auth.delegatedAccount` | The EmailEngine account ID of the main account. Accepted only together with `delegatedUser` |

Nobody signs in for this account. Add as many shared mailboxes as the user can open, all naming the same main account.

## Direct Access Setup

The shared mailbox is an account of its own, and a user who can open it signs in for it. The [mailbox permissions](#mailbox-permissions) and, for the MS Graph API connection, the [additional scopes](#additional-scopes-for-ms-graph-api) are the same as for delegated access.

### Hosted Authentication Form

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "delegated": true,
    "type": "AAABopdD65UAAAAW",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`email` is the address of the shared mailbox, and `delegated: true` says that the user who signs in is not its owner. Without `delegated` the account would become the signing-in user's own mailbox. The user signs in with their **own** Microsoft 365 account.

### Your Own Authorization Flow

`POST /v1/account` with `authorize: true` returns the Microsoft sign-in URL in `redirect`. Name the shared mailbox in `delegatedUser`:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "authorize": true,
      "redirectUrl": "https://myapp.example.com/settings",
      "auth": { "delegatedUser": "support@contoso.com" }
    }
  }'
```

### Tokens You Already Have

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "auth": {
        "user": "john@contoso.com",
        "delegatedUser": "support@contoso.com"
      },
      "accessToken": "ACCESS_TOKEN_FROM_MICROSOFT",
      "refreshToken": "REFRESH_TOKEN_FROM_MICROSOFT"
    }
  }'
```

`auth.user` is the user the tokens belong to, and `auth.delegatedUser` the shared mailbox.

## Mailbox Permissions

With delegated and direct access, a token can only do what the signed-in user may do in Exchange. That user needs **Full Access** on the shared mailbox to read it, and **Send As** or **Send on Behalf** to send from it. Assign them in the Exchange admin center under **Recipients** > **Mailboxes** > the shared mailbox > **Delegation**, where Full Access is listed as **Read and manage**.

## Additional Scopes for MS Graph API

`Mail.ReadWrite` and `Mail.Send` cover only the signed-in user's own mailbox. Delegated and direct access over the MS Graph API connection therefore need more delegated permissions. Without them, requests to the shared mailbox fail with `Authorization_RequestDenied` ("Insufficient privileges to complete the operation"), and sending fails with "Access is denied". The IMAP and SMTP connection and application access need none of this.

| Scope | Needed for |
|---|---|
| `Mail.ReadWrite.Shared` | Reading and changing mail in the shared mailbox |
| `Mail.Send.Shared` | Sending from the shared mailbox |
| `User.ReadBasic.All` | Only a send-only shared mailbox, which confirms its access by reading the mailbox's profile rather than its inbox |
| `User.Read.All` | Optional. Reading the mailbox owner's language, to set the account locale. Needs admin consent. Without it EmailEngine logs a warning and connects the account without a locale |

1. In the [Microsoft Entra admin center](https://entra.microsoft.com/), open the app registration, then **API permissions** > **Add a permission** > **Microsoft Graph** > **Delegated permissions**, and add the scopes.
2. In EmailEngine, open the app under **Integrations** > **OAuth2 Apps** and select **Edit app**. In the **Access** card, type each scope into the **Custom** row and press Enter, then select **Update app**. Through the API, the scopes go into the `extraScopes` array of [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app).

   ![The Access card with Mail.ReadWrite.Shared and Mail.Send.Shared in the Custom row](/img/screenshots/providers/outlook-shared-scopes.png)

3. Have the user of every existing account sign in again, with a new [authentication link](/docs/api/post-v-1-authentication-form) for the same account ID: the main account for delegated access, the shared mailbox account for direct access. Accounts keep the scopes they were granted until then.

## Email Address vs UPN Mismatch

The public address of a shared mailbox can differ from its user principal name (UPN), for example `support@contoso.com` and `sharedsupport@contoso.onmicrosoft.com`. Microsoft finds the mailbox by its UPN, so send both:

- `email` is the public address, shown in EmailEngine and used as the From address.
- `oauth2.auth.delegatedUser` (delegated and direct access) or `oauth2.auth.user` (application access) is the UPN.

For example, with delegated access:

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "name": "Support Mailbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABopdD65UAAAAW",
      "auth": {
        "delegatedUser": "sharedsupport@contoso.onmicrosoft.com",
        "delegatedAccount": "john"
      }
    }
  }'
```

The hosted authentication form takes one address only. For direct access to such a mailbox, use [your own authorization flow](#your-own-authorization-flow) with the UPN in `delegatedUser`.

## Differences Between the Connections

### IMAP and SMTP {#imapsmtp-backend}

Available with delegated and direct access.

- EmailEngine opens the shared mailbox over IMAP as the shared mailbox, with the signed-in user's token, and learns about changes over IMAP IDLE.
- A shared mailbox cannot sign in to SMTP. EmailEngine sends as the signed-in user, with the shared mailbox in the From address.
- Microsoft files the sent message in the signed-in user's Sent Items folder. EmailEngine also uploads a copy to the shared mailbox's Sent Items over IMAP.

### MS Graph API {#ms-graph-api-backend}

Available with all three approaches. Messages are read and sent as the shared mailbox itself, and a sent message is filed in the shared mailbox's Sent Items only.

:::warning[No change notifications with delegated or direct access]
Microsoft lets a delegated token subscribe to the signed-in user's own mailbox only, and the `.Shared` scopes do not support subscriptions at all ([Microsoft Graph documentation](https://learn.microsoft.com/en-us/graph/api/subscription-post-subscriptions#contact-event-and-message)). The change subscription of a shared mailbox is therefore refused.

New messages are still found by the [periodic recovery pass](./ms-graph-api#recovering-missed-notifications), every 10 minutes by default. Changes to and deletions of existing messages are not reported. For real-time changes, use application access, or the IMAP and SMTP connection.
:::

Since v2.82.2 such an account stays `connected`, with the refusal in `outlookSubscription.state`. When the mailbox cannot be listed, or the periodic pass is turned off, it reports a [`connectError`](/docs/webhooks/connecterror) with the code `SubscriptionSetupError` instead. Before v2.82.2 every refused subscription was reported that way, and before v2.80.0 the account looked connected while it received nothing. See [Subscription failures](./ms-graph-api#subscription-failures).

## Verify Access

```bash
curl "https://emailengine.example.com/v1/account/shared-support" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened, delegated access over IMAP and SMTP):

```json
{
  "account": "shared-support",
  "name": "Support Mailbox",
  "email": "support@contoso.com",
  "state": "connected",
  "type": "outlook",
  "app": "AAABopdD65UAAAAW",
  "baseScopes": "imap",
  "oauth2": {
    "provider": "AAABopdD65UAAAAW",
    "auth": {
      "delegatedUser": "support@contoso.com",
      "delegatedAccount": "john"
    }
  }
}
```

Reading and sending are separate permissions in Exchange, so also send a message from the mailbox to an address of your own:

```bash
curl -X POST "https://emailengine.example.com/v1/account/shared-support/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{ "address": "john@contoso.com" }],
    "subject": "Test from the shared mailbox",
    "text": "This is a test message"
  }'
```

## Delegated Send Access

`delegatedAccount` is not limited to shared mailboxes. Any address the main account's user has **Send As** or **Send on Behalf** permission for can be an account of its own, added as in [Delegated Access Setup](#delegated-access-setup). A message submitted through it is sent with the main account's credentials and its own `email` in the From header.

The main account has to be an OAuth2 account, since EmailEngine uses its tokens and its OAuth2 application. It can itself be a delegated account: EmailEngine follows `delegatedAccount` up to 20 accounts, and the last one supplies the credentials.

## Troubleshooting

A delegated account that cannot be connected because of its chain stays in the `init` state, and the reason is in the logs, in a "Failed to assign account to worker" entry.

| Symptom | Cause | Fix |
|---|---|---|
| The log says "Account record was not found for requested ID" | `delegatedAccount` names an account that does not exist. EmailEngine does not check this when the account is added | Correct `delegatedAccount`, or add the main account |
| The log says "Delegation looping detected" | The accounts name each other in a circle | Point one of them at an account that signs in itself |
| The log says "Too many delegation hops" | More than 20 accounts in the chain | Name the account that holds the credentials directly |
| Every delegated account of a main account fails at once | The main account's grant was refused, or the account was [switched off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) | Re-authorize the main account. Its delegated accounts recover with it (since v2.79.5; in v2.79.3 and v2.79.4 each of them was switched off as well and needs **Resume syncing** on its own page) |
| Requests fail with `Authorization_RequestDenied` on the MS Graph API connection | The `.Shared` scopes are missing, or the user signed in before they were added | See [Additional scopes](#additional-scopes-for-ms-graph-api) |
| Reading works and sending is refused | The user has Full Access and no **Send As** or **Send on Behalf** permission | See [Mailbox permissions](#mailbox-permissions) |

## See Also

- [Outlook Application Access (Client Credentials)](./outlook-client-credentials) - the app for application access
- [Outlook Delegated Access](./outlook-365) - the app for delegated and direct access
- [MS Graph API Backend](./ms-graph-api) - change notifications, and what happens without them
- [Managing Accounts](/docs/accounts/managing-accounts) - updating, re-authorizing and deleting accounts
