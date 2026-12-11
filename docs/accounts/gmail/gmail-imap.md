---
title: Setting Up Gmail with OAuth2 (IMAP/SMTP)
sidebar_label: OAuth2 Setup (IMAP/SMTP)
sidebar_position: 1
description: Complete guide to setting up Gmail accounts with OAuth2 authentication for IMAP and SMTP access
---

# Setting Up Gmail with OAuth2 (IMAP/SMTP)

This guide shows you how to set up a Gmail OAuth2 application for IMAP and SMTP access with EmailEngine. EmailEngine will use these credentials to access Gmail accounts and allow REST queries against these accounts.

:::tip
This post covers setting up Gmail OAuth2 for IMAP and SMTP. If you would like to use Gmail API instead, see the [Gmail API setup guide](./gmail-api).
:::

:::caution[Screenshots may be outdated]
There are many screenshots in this guide. While the general process has remained stable for years, Google may update their interface, so some screenshots might not exactly match what you see.
:::

## Overview

When you enable OAuth2 for Gmail with IMAP/SMTP:

- EmailEngine uses **IMAP** for reading emails and **SMTP** for sending, authenticating both with `XOAUTH2`
- The OAuth2 tokens are **only used to authenticate the IMAP/SMTP sessions**; EmailEngine makes no Gmail REST API calls for this kind of account
- Users authenticate once via OAuth2, and EmailEngine refreshes the access token from the stored refresh token whenever a connection needs one
- No passwords are stored, and accounts with two-factor authentication work without an app password

### IMAP vs Gmail API: OAuth2 Scope Requirements

Both IMAP and Gmail API provide the same functionality (both can access labels, messages, etc.). The key difference is in **OAuth2 scope requirements**:

**IMAP/SMTP Requirements:**

- Requires the widest scope: `https://mail.google.com/`
- Full access to all Gmail operations
- Simpler to set up (one scope for everything)

**Gmail API Requirements:**

- Can use more granular scopes based on your use case
- Google prefers applications to request only the scopes they need
- Example scopes:
  - `gmail.readonly` - Read-only access to messages
  - `gmail.modify` - Read, send, and modify emails (can move to trash but not permanently delete)
  - `gmail.send` - Send emails only

:::warning[The mail.google.com Scope is Restricted]
The `https://mail.google.com/` scope is classified as **restricted** by Google. This affects when you can use it:

| App Type | mail.google.com Scope | Notes |
|----------|----------------------|-------|
| Internal apps (Workspace) | Allowed | No restrictions for your organization's users |
| Development/Testing | Allowed | Up to 100 test users, tokens expire after 7 days |
| Public production apps | Usually rejected | Google requires justification for full access |

For **public production apps**, Google enforces a principle of least privilege. During verification, they will ask why you need full access. Unless your use case explicitly requires permanent email deletion (not just moving to trash), Google will likely reject the `mail.google.com` scope and ask you to use `gmail.modify` instead.

**If Google rejects your scope request**, you must use the Gmail API backend instead of IMAP/SMTP, as the limited scopes don't work with IMAP.
:::

**Decision:**

- **Use IMAP OAuth2** if: You have an internal app, are in development, or can justify the `https://mail.google.com/` scope to Google
- **Use Gmail API** if: Google requires you to use more limited scopes during the verification process

See the [Gmail API setup guide](./gmail-api) for native API integration.

## Authentication Options for Gmail

Before we dive into OAuth2 setup, it's worth understanding all Gmail authentication options:

### Account Password

:::danger[No Longer Available]
Gmail has completely disabled account password authentication for all accounts. This authentication method can no longer be used. You must use app passwords or OAuth2 instead.
:::

### App Passwords

App passwords provide IMAP/SMTP access without OAuth2:

1. App passwords are only available with 2FA enabled
2. Generate an [application-specific password](https://support.google.com/accounts/answer/185833)
3. Use this password instead of your main password

**When to use:**

- Quick access for testing and development
- **Fallback when Google rejects your OAuth2 application** - If Google denies access to Gmail API scopes entirely (e.g., your use case is not supported), app passwords allow users to still connect their accounts to EmailEngine
- Internal tools where OAuth2 setup is not justified

**Downsides:**

- If main password changes, all app passwords are invalidated
- Users must manually generate and provide passwords
- Less convenient user experience than OAuth2
- Not ideal for SaaS applications with many users

### OAuth2 (This Guide)

OAuth2 is the method for production applications:

**Benefits:**

- No password storage
- Works with 2FA accounts
- Automatic token refresh
- Users authenticate once and are not asked again

**Types of OAuth2 Apps:**

1. **Internal Apps** - For Google Workspace organizations only

   - No security audit required
   - Only works for accounts in your organization
   - Best for enterprise deployments

2. **Public Development Apps**

   - Up to 100 manually whitelisted accounts
   - OAuth2 grants expire after 7 days
   - Not suitable for production

3. **Public Production Apps**
   - Works with any Gmail account
   - Requires thorough security audit (expensive and time-consuming)
   - Strict scope requirements
   - Google may reject email-access use cases

**Recommendation:** Use Internal apps for organizations, app passwords for testing, and OAuth2 for production if you can pass Google's audit.

## Step 1: Create a Google Cloud Project

Go to [Google Cloud Console](https://console.cloud.google.com/) and open the project menu in the top navbar.

![The project menu with the New project button](/img/screenshots/google-cloud/01-project-picker.png)

Click the "New project" button to start.

![Naming the new project](/img/screenshots/google-cloud/02-new-project.png)

On the project settings screen, name your project (e.g., "EmailEngine"). All other fields are pre-filled and cannot be changed.

![The notification for the created project](/img/screenshots/google-cloud/03-project-created.png)

Wait for the project to be created, then select it from the project menu.

## Step 2: Enable Required APIs

Your new project is empty and needs API access configured.

Click the hamburger menu (top-left) > **APIs & Services** > **Enabled APIs & services**.

Find and enable **Gmail API** for your project.

![The Gmail API in the API Library](/img/screenshots/google-cloud/04-gmail-api.png)

:::info[Why Enable Gmail API for IMAP?]
Enabling the Gmail API in the project is what makes the Gmail scopes, including `https://mail.google.com/`, selectable on the **Data Access** page of the Google Auth Platform. EmailEngine uses IMAP and SMTP for the email operations of this kind of account; it reads the signed-in user's address from the OpenID Connect ID token it receives with the OAuth2 tokens, and only calls the Gmail profile endpoint when that ID token carries no address.

If you want to use Gmail REST API instead of IMAP/SMTP, see the [Gmail API setup guide](./gmail-api).
:::

:::tip[IMAP vs Gmail API]

- **IMAP/SMTP** (this guide): Standard email protocols, easier setup, works like any other email account
- **Gmail API** (alternate): Narrower scopes, Gmail category handling, no IMAP connection limits; Cloud Pub/Sub setup for push notifications

For most use cases, IMAP/SMTP with OAuth2 is sufficient. Use the Gmail API when Google's verification requires narrower scopes or you need its category handling.
:::

## Step 3: Configure the Google Auth Platform

The consent screen shown to users when they authorize EmailEngine to access their Gmail account is configured in the **Google Auth Platform** (formerly the "OAuth consent screen" under APIs & Services).

Click hamburger menu > **APIs & Services** > **OAuth consent screen**, which opens the Google Auth Platform. In a project where it is not configured yet, click **Get started**.

![The Google Auth Platform before it is configured](/img/screenshots/google-cloud/06-auth-platform-get-started.png)

### App Information

![App information: app name and user support email](/img/screenshots/google-cloud/07-app-information.png)

Provide:

- **App name**: "EmailEngine" (or your application name)
- **User support email**: Your email address

The app's home page and other branding details are on the **Branding** page.

### Audience

![Choosing the audience](/img/screenshots/google-cloud/08-audience.png)

**Internal:**

- Only accounts from your Google Workspace organization
- No verification process required
- Cannot add @gmail.com accounts or other organizations
- Best for testing and enterprise apps

**External:**

- Any Google account can authenticate
- Requires verification for production
- Best for public applications
- More complex approval process

For this tutorial, we'll use **Internal**. For production public apps, select **External** and follow Google's verification process. The choice can be changed later on the **Audience** page, which also holds the test users and the publishing status of an external app.

Add a **contact information** email address, accept the user data policy and click **Create**.

### Configure Scopes

Open the **Data Access** page, click **Add or remove scopes** and find `https://mail.google.com/` in the list.

![The https://mail.google.com/ scope among the restricted scopes](/img/screenshots/google-cloud/11-data-access-saved.png)

:::important[Required Scope for IMAP/SMTP]
The `https://mail.google.com/` scope is **required for IMAP and SMTP access**.

If you were using [Gmail REST API](./gmail-api) instead, the scope would be `https://www.googleapis.com/auth/gmail.modify`.
:::

Check the scope, click **Update**, then **Save**.

## Step 4: Create OAuth Credentials

Open the **Clients** page of the Google Auth Platform and click **Create client** (or, on **APIs & Services** > **Credentials**, **Create credentials** > **OAuth client ID**).

![Creating a Web application client](/img/screenshots/google-cloud/13-create-client.png)

### Configure OAuth Client

![Authorized JavaScript origins and redirect URIs](/img/screenshots/google-cloud/14-client-uris.png)

**Application type:** Web application

**Authorized JavaScript origins:**
Add your EmailEngine URL without any path:

- `http://127.0.0.1:3000` (for local testing)
- `https://emailengine.example.com` (for production)

**Authorized redirect URIs:**
Add your EmailEngine URL with the `/oauth` path:

- `http://127.0.0.1:3000/oauth` (for local testing)
- `https://emailengine.example.com/oauth` (for production)

You can add multiple redirect URIs if you want to use the same OAuth2 app with multiple EmailEngine instances (e.g., development, staging, and production environments).

:::warning[Redirect URL Must Match Exactly]
The redirect URL configured in EmailEngine must **exactly match** one of the URLs listed here. Mismatches will cause OAuth flow failures.
:::

Click **Create**.

### Download Credentials

![The new client with the Download JSON button](/img/screenshots/google-cloud/15-client-created.png)

In the dialog that shows the new client, click **Download JSON** to save the credentials file. You'll need this file to configure EmailEngine.

## Step 5: Configure EmailEngine

Now that you have your Google Cloud project configured, let's set up EmailEngine to use these credentials.

### Add OAuth2 Application in EmailEngine

1. Open your EmailEngine dashboard
2. Navigate to **Integrations** > **OAuth2 Apps**
3. Click the **Create OAuth2 app** dropdown and select **Gmail**

![The Create OAuth2 app menu on the OAuth2 Apps page, listing Gmail](/img/oauth2-setup/02-oauth2-add-app-menu.png)

### Configure OAuth2 Settings

![The Gmail OAuth2 app form with the IMAP and SMTP connection selected](/img/screenshots/providers/gmail-imap-app-form.png)

The form is a column of cards:

**Application:** Give it a descriptive name (e.g., "Gmail OAuth2"). The **Description** is an optional note shown only in EmailEngine.

**Connection:** Select **IMAP and SMTP**. The connection is fixed once the app is created.

**Access:** With IMAP and SMTP, the **Mail** row is always **Full access** (`https://mail.google.com/`), since IMAP has no finer levels. The **Calendars**, **Contacts** and **Tasks** rows are **Off** by default; turning one on adds its Google scopes to the sign-in, see [Calendars, contacts and tasks](/docs/calendars-contacts). The card lists every scope the app requests, with a **Copy all** button for the Data Access page.

**Credentials:** Click **Load from the client JSON file...** and select the JSON file you downloaded from Google Cloud. This fills in:

- Client ID
- Client secret
- Google Cloud project ID

**Redirect URL** (in the same card): Verify this matches exactly what you entered in Google Cloud, for example `http://127.0.0.1:3000/oauth`.

**Sign-in:**

- **List in the hosted authentication form:** Checked by default for a new app (API field `enabled`). An app that is not listed is not offered in the hosted authentication form; your own OAuth2 flow works either way
- **Title in the form:** Optional (API field `title`), shown while the app is listed. Shown above the app's button on the hosted authentication form, so that several apps of the same provider can be told apart
- **Accept only Google Workspace accounts:** Optional (API field `googleWorkspaceAccounts`, since v2.48.2). When checked, EmailEngine adds `hd=*` to Google's authorization URL, so Google's account chooser lists only Google Workspace accounts. Since v2.82.1, EmailEngine also checks the hosted domain (`hd`) claim of the ID token Google returns, and refuses an account that has none, which is every personal Gmail account. The refused grant is revoked, and the user sees a page saying a work account is required, with a retry that opens the account chooser again. Before v2.82.1 the option only filtered the chooser, so a user who picked a different account, or a link built without it, could connect a personal account.

Click **Register app** to save.

:::tip[Connection Selection]

- **IMAP and SMTP**: EmailEngine uses IMAP for reading and SMTP for sending (this guide)
- **Gmail API**: EmailEngine uses the Gmail REST API for all operations. Real-time notifications need Cloud Pub/Sub; without it the account is polled about every 10 minutes

Choose IMAP and SMTP unless you need the Gmail API backend.
:::

## Step 6: Test the Setup

Now you can add a Gmail account to test the OAuth2 flow.

### Option 1: Via Hosted Authentication Form

![The hosted authentication form offering Sign in with Google](/img/screenshots/03-account-type-selection.png)

1. In EmailEngine, open **Accounts** and click **Add account**
2. Optionally fill in a name and an account ID, then click **Continue**
3. On the hosted authentication form, click the Google sign-in button
4. Complete the OAuth2 consent flow
5. You'll be redirected back to EmailEngine

### Option 2: Via API

Generate an authentication form URL:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "user@gmail.com",
    "type": "AAABhaBPHscAAAAH",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

| Field | Description |
|-------|-------------|
| `account` | Unique account identifier in EmailEngine |
| `email` | Pre-fill email field (optional) |
| `type` | OAuth2 application ID from EmailEngine, or `imap` (optional) - skips the account type selection screen |
| `redirectUrl` | Where to redirect after authentication |

The `type` parameter is the ID of your OAuth2 application in EmailEngine (shown under **Integrations** > **OAuth2 Apps**), not the Google client ID. When specified, users are sent directly to the Google authorization page without seeing the account type selection screen. The returned URL is single-use and valid for 24 hours.

Response:

```json
{
  "url": "https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50..."
}
```

Direct the user to this URL to complete authentication.

[Learn more about hosted authentication >](/docs/accounts/hosted-authentication)

### Option 3: Direct API Account Registration

If you already have OAuth2 tokens from elsewhere:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "user@gmail.com",
    "oauth2": {
      "provider": "AAABlf_0iLgAAAAQ",
      "accessToken": "ya29.a0AWY7CklEXAMPLEACCESSTOKEN",
      "refreshToken": "1//0gDj5EXAMPLEREFRESHTOKEN",
      "auth": {
        "user": "user@gmail.com"
      }
    }
  }'
```

:::info[Provider ID]
The `provider` field should be the **OAuth2 application ID** from EmailEngine, which is a base64url encoded string like `AAABlf_0iLgAAAAQ`. You can find this ID on the application's page under **Integrations** > **OAuth2 Apps** in the EmailEngine interface. This is NOT the Client ID from Google Cloud Console.
:::

[See full API documentation >](/docs/api/post-v-1-account)

## Gmail-Specific Considerations

### Label vs Folder Mapping

Gmail uses labels, but IMAP presents them as folders:

- Multiple labels = message appears in multiple folders
- Moving messages between folders in IMAP = changing labels in Gmail
- Some Gmail labels map to special IMAP folders (e.g., `[Gmail]/All Mail`)

### All Mail Folder

The `[Gmail]/All Mail` folder is a virtual folder that contains all messages regardless of labels, **except** messages in Trash and Spam folders.

### Gmail Throttling

Gmail may throttle accounts with unusual activity:

- Sudden large volume of operations
- Many failed authentication attempts
- Rapid folder syncing

**Prevention:**

- Implement gradual rollout for new accounts
- Use exponential backoff on errors
- Monitor account states for throttling indicators

## Production Considerations

### Publishing the App

An app that any Gmail user can authorize has to pass Google's app verification, and `https://mail.google.com/`, the scope IMAP and SMTP need, is a restricted scope, so the verification includes a security assessment. An internal app (Google Workspace only) and an app in testing mode need no verification, with the limits described under [Gmail account types](/docs/accounts/oauth2-setup#gmail-account-types). The scope tiers and what each requires are on the [Gmail API Scopes Reference](./gmail-api-scopes#googles-scope-classifications); an application that cannot justify the full scope can use the [Gmail API](./gmail-api) with a narrower one instead.

### Managing Multiple OAuth2 Apps

You can configure multiple Gmail OAuth2 applications in EmailEngine:

- Different apps for different user segments
- Separate testing and production apps
- Organization-specific apps

Each app gets its own settings and can use different scopes or configurations. Several apps listed in the hosted authentication form are told apart by their **Title in the form**.

### Consent, Tokens and Recovery

What happens when a user unticks a permission on Google's consent screen is under [Granular consent](/docs/accounts/oauth2-setup#granular-consent-google). Token refresh, the conditions under which Google invalidates a refresh token, what a failed refresh does to the account and how a switched-off account comes back are on [OAuth2 Token Management](/docs/accounts/oauth2-token-management#token-refresh).

## See Also

- [Gmail API](/docs/accounts/gmail/gmail-api) - The other Gmail backend, and when it is the better choice
- [Gmail API scopes](/docs/accounts/gmail/gmail-api-scopes) - What each scope combination supports
- [Google service accounts](/docs/accounts/gmail/google-service-accounts) - Workspace access without per-user consent
- [OAuth2 token management](/docs/accounts/oauth2-token-management) - Token lifetimes and using them elsewhere
- [Account troubleshooting](/docs/accounts/troubleshooting) - When the connection or the consent fails
