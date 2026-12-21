---
title: OAuth2 Setup Guide
sidebar_position: 7
description: Understanding OAuth2 authentication and setting up OAuth2 applications with EmailEngine
---

# OAuth2 Setup Guide

This guide explains OAuth2 authentication concepts and how to set up OAuth2 applications with EmailEngine. For provider-specific instructions, see the dedicated guides for [Gmail](./gmail/gmail-imap), [Google Service Accounts](./gmail/google-service-accounts), [Outlook delegated access](./microsoft-365/outlook-365), [Outlook application access](./microsoft-365/outlook-client-credentials) and [Mail.ru](./mail-ru).

## What is OAuth2?

OAuth2 is an authorization framework that allows applications to access user data without requiring passwords. Instead of storing passwords, your application receives temporary access tokens that can be refreshed automatically.

### What OAuth2 changes

- EmailEngine stores tokens rather than the mailbox password, and the user can revoke them at the provider without changing that password
- The application requests only the scopes it needs
- Accounts with two-factor authentication work without app passwords
- Users authenticate on the provider's own consent screen, and can review the grant there at any time

## OAuth2 Flow Overview

Understanding the OAuth2 flow helps troubleshoot issues:

```mermaid
flowchart TD
    A[Your Application] -->|1. generates authentication URL| B[EmailEngine]
    B -->|2. redirects user| C[Provider consent screen]
    C -->|3. user approves| D[Provider redirects to EmailEngine]
    D --> E[4. EmailEngine exchanges code for tokens]
    E --> F[5. EmailEngine stores tokens and connects to mailbox]
    F -->|6. redirects user to redirectUrl| G[Your Application]
    F --- H[Ongoing: auto-refreshes tokens before expiry]
```

EmailEngine handles the token exchange and refresh. Your application:

- Registers the OAuth2 application with the provider once
- Directs users to the EmailEngine authentication URL

EmailEngine does the rest: token exchange, storage, and refresh.

## Supported Providers in EmailEngine

| Provider | Connection | Who grants access | Setup guide |
|---|---|---|---|
| Gmail and Google Workspace | IMAP and SMTP, or the Gmail API | Each user, on Google's consent screen | [Gmail over IMAP](./gmail/gmail-imap), [Gmail API](./gmail/gmail-api) |
| Google Workspace service account | IMAP and SMTP, or the Gmail API | A Workspace administrator, through domain-wide delegation | [Google Service Accounts](./gmail/google-service-accounts) |
| Outlook and Microsoft 365, delegated | IMAP and SMTP, or the MS Graph API | Each user, on Microsoft's consent screen | [Delegated Access](./microsoft-365/outlook-365) |
| Microsoft 365, application access | MS Graph API | A Microsoft Entra administrator, through admin consent | [Application Access](./microsoft-365/outlook-client-credentials) |
| Mail.ru | IMAP and SMTP | Each user, on Mail.ru's consent screen | [Mail.ru](./mail-ru) |

The provider pages list the endpoints and exact scopes EmailEngine requests, the account types each provider supports, and the provider-specific errors.

## Setting Up OAuth2 in EmailEngine

### Overview of Steps

1. **Create OAuth2 app** with the provider (an OAuth client in the Google Cloud console, or an app registration in Microsoft Entra ID)
2. **Configure the consent screen** (Google Auth Platform for Google) and permissions
3. **Get credentials** (Client ID and Client Secret)
4. **Add to EmailEngine** under **Integrations** > **OAuth2 Apps**
5. **Test** by adding an account

### OAuth2 Application Types

The **Create OAuth2 app** menu offers one entry per provider type. The `provider` value is what the [OAuth2 applications API](/docs/api/post-v-1-oauth-2) calls the same thing:

| Menu entry | `provider` | Flow |
| --- | --- | --- |
| Gmail | `gmail` | User consent; IMAP/SMTP or the Gmail API, chosen under **Connection** |
| Gmail service accounts | `gmailService` | Domain-wide delegation, no per-user consent; also the Cloud Pub/Sub app |
| Outlook (delegated) | `outlook` | User consent; IMAP/SMTP or MS Graph API, chosen under **Connection** |
| Outlook (application) | `outlookService` | Client credentials, MS Graph API only, no user login |
| Mail.ru | `mailRu` | User consent; IMAP/SMTP |

Whether a Gmail or Outlook app uses IMAP/SMTP or the provider API is not a separate application type: it is the **Connection** choice on the app's form (`baseScopes` in the API: `imap` or `api`). A Gmail service account app can also choose **Cloud Pub/Sub** (`pubsub`); such an app reaches no mailbox and sets up the Pub/Sub topic that delivers real-time changes to Gmail API apps, see [Gmail Pub/Sub](/docs/accounts/gmail/gmail-pubsub).

### Required Information

**From the provider:**

- **Client ID** (Gmail, Mail.ru) or **Application (client) ID** (Outlook) - identifies your application
- **Client secret** - authenticates your application
- **Directory (tenant) ID** - for an Outlook (application) app, and for an Outlook (delegated) app limited to one organization
- For a Gmail service account, a service account key, a Workload Identity Federation configuration or (Cloud Pub/Sub apps only) the attached service account, instead of a client secret

**Into the provider:** the **Redirect URL** shown on the app form, for every app with a user sign-in.

**For EmailEngine:**

- **Application name** - the name shown in the OAuth2 app list. The hosted authentication form shows the optional **Title in the form** above the app's sign-in button
- **List in the hosted authentication form** - whether the app is offered on the hosted authentication form
- **Connection** - IMAP and SMTP, or the provider API

### Configuration in EmailEngine

Navigate to **Integrations** > **OAuth2 Apps** in the EmailEngine admin interface (`/admin/config/oauth`). The page has two tabs: **Applications**, and **Gmail subscriptions**, which lists the Cloud Pub/Sub apps with their Google Cloud project, topic and subscription status.

![OAuth2 configuration page](/img/oauth2-setup/01-oauth2-config-empty.png)

**Add New Application:**

1. Click **Create OAuth2 app** and select the provider type (see the table above)

![Create OAuth2 app dropdown menu](/img/oauth2-setup/02-oauth2-add-app-menu.png)

2. Fill in the application details:

![Outlook OAuth2 form](/img/oauth2-setup/03-oauth2-outlook-form-empty.png)

The form is split into cards, top to bottom. Which cards appear depends on the provider and the connection chosen:

- **Application**: **Application name** (required, shown in the OAuth2 app list, for example "Production Outlook") and an optional **Description**
- **Connection**: how EmailEngine reaches the mailboxes, one selectable card per option: **IMAP and SMTP**, or the provider API (**Gmail API** or **MS Graph API**). Gmail service accounts also offer **Cloud Pub/Sub**. Mail.ru has no Connection card, and Outlook (application) always uses MS Graph API. Fixed once the app is created. Stored as `baseScopes`
- **Access** (not shown for a Cloud Pub/Sub app): one row per thing the app can reach, with the exact scopes each row requests beside it:
  - **Mail**: with the API connection, a level of **Full access**, **Read only**, **Read and send** or **Send only**. IMAP has no finer levels and is always full access, and so is Outlook (application)
  - **Sign-in**: the scopes that identify the account and keep it signed in (not shown for Gmail service accounts and Outlook (application), where no user signs in)
  - **Calendars**, **Contacts** and **Tasks** (Gmail and Outlook only): **Off**, **Read only** or **Read and write** (stored as `calendarAccess`, `contactsAccess` and `tasksAccess`). See [Calendars, contacts and tasks](/docs/calendars-contacts#access-and-oauth2-scopes)
  - **Custom**: extra scopes, typed in one at a time (`extraScopes`). Not shown for Outlook (application)
  - **Left out**: default scopes not to request (`skipScopes`). Not shown for Outlook (application)

  The card's footer counts the scopes, has a **Copy all** button, and says where to grant them at the provider (the Data Access page of the Google Auth Platform, delegated or application permissions in the Microsoft Entra app registration, or domain-wide delegation in the Google Workspace admin console), and which Google APIs to enable in the project. Mail.ru has nothing to paste: its footer names the Mail.ru application setting that grants mailbox access instead, and has no **Copy all** button
- **Credentials**: **Client ID** (Gmail, Mail.ru) or **Application (client) ID** (Outlook), and **Client secret**, both from the provider console. The secret field is masked, with buttons to show and copy the value. Outlook apps also have:
  - **Azure cloud environment**: the worldwide cloud unless the tenant lives in a US Government or China cloud. Stored as `cloud`
  - **Supported account types** (Outlook delegated): who may sign in, matching the registration in Entra. Stored as `authority`; the options and their Entra counterparts are listed on the [delegated access page](/docs/accounts/microsoft-365/outlook-365#step-1-register-the-application-in-microsoft-entra)
  - **Directory (tenant) ID** (Outlook application): required, because application access always works in one tenant

  Since v2.96.0, the page of a saved Outlook app also shows when its client secret expires, read from Microsoft Entra, and warns from 30 days before the date. See [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry)

  The **Redirect URL** is your Service URL + `/oauth`, pre-filled from the `serviceUrl` setting, with a copy button. Change it only if you run your own OAuth2 flow. Service account apps have none
- **Change notifications** (API connection only): for a Gmail API app, **No Pub/Sub** (changes are checked about every 10 minutes) or **Real time with Cloud Pub/Sub**, which links a Pub/Sub app of the same Google Cloud project; for an MS Graph API app, the two endpoints Microsoft Graph posts change notifications to
- **Pub/Sub topic** (Cloud Pub/Sub only): optional **Topic name** and **Subscription name**; left empty, EmailEngine generates them. The service account needs the `Pub/Sub Admin` role in the project
- **Sign-in** (apps with user sign-in only, not service accounts or Outlook (application)): **List in the hosted authentication form** (checked by default for a new app; stored as `enabled`), **Title in the form**, shown above the app's sign-in button while it is listed (`title`), and for Gmail **Accept only Google Workspace accounts** (`googleWorkspaceAccounts`)

![Filled OAuth2 form](/img/oauth2-setup/04-oauth2-outlook-form-filled.png)

3. Click **Register app** to save

![OAuth2 app created](/img/oauth2-setup/05-oauth2-app-created.png)

The application now appears in your OAuth2 configuration list:

![OAuth2 configuration with app](/img/oauth2-setup/06-oauth2-config-with-app.png)

### Credentials File Upload

Google lets you download the client credentials as a JSON file; Microsoft credentials are copied from the portal by hand.

**Google credentials file** (starts with `client_secret_`):

```json
{
  "web": {
    "client_id": "123456789.apps.googleusercontent.com",
    "client_secret": "abcdef123456",
    "redirect_uris": ["https://emailengine.example.com/oauth"]
  }
}
```

Microsoft credentials are copied from the app registration by hand: the Application (client) ID from its **Overview** page and the secret's **Value** from **Certificates & secrets**.

The **Load from the client JSON file...** button in the Credentials card of the Gmail app form fills in the client ID, the client secret and the Google Cloud project ID from this file. It reads the `web` key only, so the file has to come from a **Web application** client rather than a desktop one, and it warns when the redirect URL on the form is not among the file's `redirect_uris`.

### Verifying the App Setup

After configuring an OAuth2 app, use the **Verify setup** button on the app's page in the EmailEngine dashboard (or the [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify) API endpoint, available since v2.68.0) to test the configuration before connecting accounts.

The verifier runs the provider authentication chain step by step. The response carries `ok`, which is `true` when no step failed, and a `steps` array where each entry has an `id`, a `label`, a `status` of `ok`, `fail` or `skip`, a `message`, and for failures a `hint` on how to fix it:

- **Service-account apps (`gmailService`, `outlookService`)** - checks the credentials and the token exchange (for Gmail, the assertion signing step of the chosen authentication method, then the domain-wide delegation token). Pass a mailbox address as `account` to also perform a live IMAP login or a Gmail/MS Graph API probe against that mailbox; set `testConnection` to `false` to skip that live step. For `outlookService` the probe reads the mailbox's inbox, then the owner's profile, which is reported as skipped without the optional `User.Read.All` permission; see [Application access](/docs/accounts/microsoft-365/outlook-client-credentials#step-5-verify-the-setup).
- **Cloud Pub/Sub apps (`gmailService` with the `pubsub` connection)** - checks that the service account obtains its own access token (no mailbox, no domain-wide delegation), then that the app's Pub/Sub topic is reachable in its Google Cloud project.
- **User-consent apps (`gmail`, `outlook`, `mailRu`)** - checks the stored configuration only. The end-user authorization step is reported as skipped, because a token exchange needs a user's consent.

The verifier is read-only: it does not modify any mailbox and does not send mail.

## OAuth2 Scopes

Scopes define what an application may access. EmailEngine requests the default scopes of the app's provider and connection, adjusted by the **Access** card; the provider pages list the exact values:

| Provider and connection | Default mail scopes | Where to read more |
|---|---|---|
| Gmail, IMAP and SMTP | `https://mail.google.com/` | [Gmail over IMAP](./gmail/gmail-imap#what-emailengine-requests) |
| Gmail, Gmail API | `gmail.modify`, or narrower with the mail level | [Gmail API Scopes Reference](./gmail/gmail-api-scopes) |
| Outlook, IMAP and SMTP | `IMAP.AccessAsUser.All`, `SMTP.Send` | [Delegated access](./microsoft-365/outlook-365#what-emailengine-requests) |
| Outlook, MS Graph API | `Mail.ReadWrite`, `Mail.Send`, or narrower with the mail level | [Delegated access](./microsoft-365/outlook-365#choosing-access-levels) |
| Outlook (application) | `{graph}/.default`, standing for the application permissions granted in Entra | [Application access](./microsoft-365/outlook-client-credentials#what-emailengine-requests) |
| Mail.ru | `mail.imap` | [Mail.ru](./mail-ru#what-emailengine-requests) |

Every app with a user sign-in also requests the scopes that keep it signed in: `offline_access` for Microsoft and Mail.ru, which is what makes them issue a refresh token. Google has no such scope; EmailEngine sends `access_type=offline` and `prompt=consent` instead.

### Granular Consent (Google)

Google's consent screen lets a user untick individual permissions. After the callback EmailEngine compares the scopes Google reports as granted with the functional scopes the application requested (the OpenID scopes are not counted). When one is missing it revokes the partial grant, best effort, so that no unused token is left at Google, and shows an error page that names the missing permissions, with a button to start the authorization again. The account is not registered, so a grant that would fail at the first sync is never stored.

### Custom Scopes

You can add extra scopes if you want to use OAuth2 tokens for other APIs:

**Example - add Google Drive read access:**

```
https://www.googleapis.com/auth/drive.readonly
```

Enter them in the **Custom** row of the app form's **Access** card, one scope at a time (Enter, comma or space adds the typed scope). The API field is `extraScopes`.

Calendar, contacts and tasks access does not need custom scopes: choose a level on the **Calendars**, **Contacts** or **Tasks** row of the Access card, and EmailEngine requests the matching scopes. See [Calendars, contacts and tasks](/docs/calendars-contacts).

:::warning[Microsoft custom scopes]
Microsoft issues an access token for one resource: the resource of the first scope requested, which is always the base scope's mail scope. The user consents to every scope in the list, but the token of an **IMAP and SMTP** app is an `outlook.office.com` token, so a custom `https://graph.microsoft.com/` scope on such an app is granted without the account token ever carrying it. A token that is meant to reach other Graph APIs (files, for example) needs an app with the **MS Graph API** connection. Calendar, contacts and tasks access on an IMAP app is the exception that EmailEngine handles itself: it redeems the refresh token for a separate Graph token.
:::

[Learn more about using tokens for other APIs](./oauth2-token-management)

### Left Out Scopes

To stop requesting a default scope, add it to the **Left out** row of the app form's **Access** card (API field `skipScopes`), for example `https://mail.google.com/` or `SMTP.Send`. Left-out scopes are removed from the consent request.

For a Gmail API or MS Graph API app, the **Mail** level of the Access card (**Read only**, **Read and send**, **Send only**) does this for you, adding the narrower scopes and leaving out the wide one.

A Mail.ru app cannot leave out `mail.imap` or `offline_access`: EmailEngine refuses every sign-in without them, so saving such an app is refused.

## Account Types and Tenant Configuration

Who may sign in through an app is set at the provider, and the provider pages describe it: the Google Auth Platform audience for Gmail, and the supported account types of the Entra registration for Outlook ([delegated access](./microsoft-365/outlook-365#step-1-register-the-application-in-microsoft-entra)). An Outlook (application) app always works in the one tenant whose ID it holds.

### Gmail Account Types

- **Internal**: Google Workspace accounts of your organization only. No verification needed.
- **External, in testing**: up to 100 test users added by hand, and their refresh tokens expire after 7 days. Not suitable for production.
- **External, in production**: any Google account. A restricted scope such as `https://mail.google.com/` or `gmail.modify` needs Google's app verification with a security assessment; see [Google's scope classifications](./gmail/gmail-api-scopes#googles-scope-classifications).

## Redirect URLs

The redirect URL is where users return after granting consent.

### Format

```
{emailengine-url}/oauth
```

**Examples:**

- `https://emailengine.example.com/oauth` for a deployed instance
- `http://localhost:3000/oauth` for an instance started locally for development; both Google and Microsoft accept plain HTTP for `localhost` only

### Requirements

- Must be HTTPS, except for `localhost`
- Must match exactly between provider and EmailEngine, including case, port and any trailing slash
- Must be reachable from the user's browser, since the provider redirects the user there

## Advanced OAuth2 Features

Each of these has a page of its own; this list only says when to reach for it.

- **Authentication server** - your application keeps the tokens and hands EmailEngine a fresh credential each time it connects. Set the `authServer` setting and register accounts with `useAuthServer: true`. See [Using an Authentication Server](/docs/accounts/authentication-server).
- **Pre-filled and required email address** - pass `email` when generating a hosted authentication form to pre-fill it, and `expectedEmail` to refuse any other identity. See [Pre-filling Information](/docs/accounts/hosted-authentication#pre-filling-information).
- **Delegated access to shared mailboxes** - pass `delegated: true` on the hosted form, or set `oauth2.auth.delegatedUser` on the account. See [Shared Mailboxes (Microsoft 365)](/docs/accounts/microsoft-365/shared-mailboxes).
- **Service accounts and application access** - a Google Workspace domain can grant a service account access to every mailbox, and a Microsoft 365 tenant can grant an application access to every mailbox, with no per-user consent. See [Google Service Accounts](/docs/accounts/gmail/google-service-accounts) and [Outlook Application Access](/docs/accounts/microsoft-365/outlook-client-credentials).

## See Also

- [Gmail OAuth2 over IMAP](/docs/accounts/gmail/gmail-imap) - The Google Cloud side, step by step
- [Outlook delegated access](/docs/accounts/microsoft-365/outlook-365) - The Microsoft Entra side, step by step
- [Outlook application access](/docs/accounts/microsoft-365/outlook-client-credentials) - Client credentials for every mailbox of a tenant
- [Mail.ru](/docs/accounts/mail-ru) - The Mail.ru application and its user settings
- [Gmail API scopes](/docs/accounts/gmail/gmail-api-scopes) - Which scope combination supports which feature
- [OAuth2 token management](/docs/accounts/oauth2-token-management) - Using the stored tokens against other provider APIs
- [Hosted authentication](/docs/accounts/hosted-authentication) - Sending users through the consent flow
