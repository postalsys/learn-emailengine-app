---
title: Setting Up Gmail API
sidebar_label: API Setup
sidebar_position: 2
description: Configure EmailEngine to use the Gmail REST API as the email backend, with optional Cloud Pub/Sub change notifications
---

# Setting Up Gmail API

This guide shows you how to configure EmailEngine to use Gmail REST API as the email backend instead of IMAP/SMTP. With this setup, EmailEngine uses direct Gmail API calls for all operations and receives change notifications through Google Cloud Pub/Sub, or checks each account for changes about every 10 minutes when Pub/Sub is not set up.

:::info[IMAP vs Gmail API]
The [IMAP/SMTP guide](./gmail-imap) shows how to configure EmailEngine to access Gmail over OAuth2 using IMAP and SMTP. That setup uses the OAuth2 tokens **only to authenticate IMAP/SMTP sessions**.

This guide covers using **Gmail REST API directly** as the email backend. EmailEngine does not open IMAP or SMTP sessions and instead performs all operations via Gmail REST API calls.
:::

## Why Use Gmail API Instead of IMAP?

**Use Gmail API when:**

- You want better Gmail category handling
- Google's verification process requires limited OAuth2 scopes
- You want to avoid IMAP connection limits

**Use IMAP/SMTP when:**

- You need the full `https://mail.google.com/` scope and can justify it to Google
- Your organization restricts Cloud Pub/Sub permissions
- You need raw SMTP features (e.g., custom envelope-from)
- You want to avoid additional GCP setup complexity
- You're migrating existing IMAP-based integrations

:::info[OAuth2 Scope Requirements]
**IMAP/SMTP** requires the full `https://mail.google.com/` scope. **Gmail API** can use more granular scopes such as `gmail.modify` (default), `gmail.readonly`, `gmail.send`, and `gmail.labels`.

Google requires public apps to request only the minimum scopes needed. EmailEngine supports all Gmail scope combinations - see the [Gmail API Scopes Reference](./gmail-api-scopes) for detailed configuration options, setup instructions, and Google verification requirements.
:::

## Overview of Setup Steps

Setting up the Gmail API takes more steps than IMAP:

1. An OAuth2 client in Google Cloud that users sign in through
2. The Gmail API enabled in the same project
3. Optionally, real-time change notifications: the Cloud Pub/Sub API enabled, a service account that can manage Pub/Sub, and a Cloud Pub/Sub application in EmailEngine. Without them EmailEngine checks each account for changes about every 10 minutes

## Step 1: Create a Google Cloud Project

Go to [Google Cloud Console](https://console.cloud.google.com/) and open the project menu in the top navbar.

![The project menu with the New project button](/img/screenshots/google-cloud/01-project-picker.png)

Click the "New project" button to start.

![Naming the new project](/img/screenshots/google-cloud/02-new-project.png)

Name your project (e.g., "EmailEngine Gmail API").

![The notification for the created project](/img/screenshots/google-cloud/03-project-created.png)

Wait for the project to be created, then select it from the project menu.

## Step 2: Enable Required APIs

Click the hamburger menu (top-left) > **APIs & Services** > **Enabled APIs & services**.

### Enable Gmail API

Find and enable **Gmail API** for your project.

![The Gmail API in the API Library](/img/screenshots/google-cloud/04-gmail-api.png)

This allows EmailEngine to perform Gmail REST API requests.

### Enable Cloud Pub/Sub API

For real-time change notifications, also find and enable **Cloud Pub/Sub API**.

![The Cloud Pub/Sub API in the API Library](/img/screenshots/google-cloud/05-pubsub-api.png)

:::info[Why Cloud Pub/Sub?]
Gmail pushes change notifications (new messages, flag changes, etc.) to Google's Pub/Sub system, not directly to EmailEngine. EmailEngine sets up a Pub/Sub topic and subscription to receive these notifications and convert them into webhooks for your application.

Without Pub/Sub, EmailEngine checks each account for changes about every 10 minutes, so webhooks still fire, up to that much later.
:::

:::tip[Calendars, contacts and tasks]
If the application will also read calendars, contacts or tasks, enable the **Google Calendar API**, **People API** and **Google Tasks API** for the features you turn on. The **Access** card of the EmailEngine app form lists the APIs the chosen access needs. See [Calendars, contacts and tasks](/docs/calendars-contacts).
:::

## Step 3: Configure the Google Auth Platform

The consent screen shown to users when they authorize EmailEngine is configured in the **Google Auth Platform** (formerly the "OAuth consent screen" under APIs & Services).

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
- Best for testing and enterprise apps

**External:**

- Any Google account can authenticate
- Requires verification for production
- Best for public applications

For this tutorial, we'll use **Internal**. For production, select **External** and complete Google's verification process. The choice can be changed later on the **Audience** page, which also holds the test users and the publishing status of an external app.

Add a **contact information** email address, accept the user data policy and click **Create**.

### Configure Scopes

Open the **Data Access** page, click **Add or remove scopes** and find `gmail.modify` in the list.

![Selecting the gmail.modify scope](/img/screenshots/google-cloud/10-add-gmail-modify-scope.png)

Check `gmail.modify`, click **Update**, then **Save**.

:::important[Required Scope]
The `gmail.modify` scope is the default for Gmail API access. This is different from the `https://mail.google.com/` scope used for IMAP/SMTP.

If Google's verification process determines you need different scopes (e.g., `gmail.readonly`, `gmail.send`, `gmail.labels`), see [Using Custom Scopes](#using-custom-scopes) below. After the app is registered in EmailEngine, its **Access** card lists every scope it requests, with a **Copy all** button, so you can add exactly those on the Data Access page.
:::

![The saved scopes on the Data Access page](/img/screenshots/google-cloud/11-data-access-saved.png)

## Step 4: Create the OAuth Client for User Authentication

Open the **Clients** page of the Google Auth Platform (also reachable as **APIs & Services** > **Credentials**).

![The Clients page of the Google Auth Platform](/img/screenshots/google-cloud/12-clients.png)

Click **Create client** (on the Credentials page, **Create credentials** > **OAuth client ID**).

![Creating a Web application client](/img/screenshots/google-cloud/13-create-client.png)

### Configure OAuth Client

![Authorized JavaScript origins and redirect URIs](/img/screenshots/google-cloud/14-client-uris.png)

**Application type:** Web application

**Authorized JavaScript origins:**
Add your EmailEngine URL:

- `http://127.0.0.1:3000` (for local testing)
- `https://emailengine.example.com` (for production)

**Authorized redirect URIs:**
Add your EmailEngine URL with `/oauth`:

- `http://127.0.0.1:3000/oauth`
- `https://emailengine.example.com/oauth`

Click **Create**.

### Download User Credentials

![The new client with the Download JSON button](/img/screenshots/google-cloud/15-client-created.png)

In the dialog that shows the new client, click **Download JSON**. Save this file - you'll need it to configure EmailEngine.

:::tip[Credential File Names]

- **User OAuth credentials**: Filename starts with `client_secret_`
- **Service account credentials**: Uses service account name prefix

Keep these separate - for real-time notifications you need both.
:::

## Step 5: Create Service Account for Pub/Sub Management

Skip Steps 5 and 6 if the accounts can do without real-time notifications.

EmailEngine needs a service account with permissions to manage Pub/Sub topics and subscriptions.

On the **Credentials** page, navigate to the **Service Account management** page.

![The Service accounts page](/img/screenshots/google-cloud/16-service-accounts.png)

Click **Create Service Account**.

### Configure Service Account

![Naming the service account](/img/screenshots/google-cloud/17-create-service-account.png)

![Granting the Pub/Sub Admin role](/img/screenshots/google-cloud/18-service-account-role.png)

**Service account name:** Choose any name (e.g., "EmailEngine Pub/Sub Manager")

**Role:** Select **Pub/Sub Admin** (or a compatible role that allows managing Pub/Sub queues, topics, and IAM policies)

:::important[Required Permissions]
The service account must have permissions to:

- Create and delete Pub/Sub topics
- Create and delete Pub/Sub subscriptions
- Manage IAM policies for Pub/Sub resources

The "Pub/Sub Admin" role provides all necessary permissions. The exact list is under [Required Google Cloud Permissions](./gmail-pubsub#required-google-cloud-permissions).
:::

Click **Create** to finish.

### Generate Service Account Keys

Once created, select the service account and navigate to **Manage Keys**.

![Add key > Create new key on the Keys tab](/img/screenshots/google-cloud/19-add-key-menu.png)

![Choosing the JSON key type](/img/screenshots/google-cloud/20-create-json-key.png)

Click **Add key** > **Create new key** > **JSON format**.

The key file will automatically download. Store it securely - you cannot download it again.

:::tip[EmailEngine on Google Cloud]
When EmailEngine runs on Compute Engine, GKE or Cloud Run, the Pub/Sub application can instead authenticate as the service account attached to the machine, with no key file. See [Attached Service Account](./gmail-pubsub#attached-service-account-google-cloud).
:::

## Step 6: Configure EmailEngine - Pub/Sub Application

Now register the service account in EmailEngine as a Cloud Pub/Sub application. It manages the Pub/Sub topic and reaches no mailbox.

### Add Gmail Service Account Application

![The Create OAuth2 app menu on the OAuth2 Apps page, listing Gmail service accounts](/img/oauth2-setup/02-oauth2-add-app-menu.png)

1. Open the EmailEngine admin interface
2. Navigate to **Integrations** > **OAuth2 Apps**
3. Click the **Create OAuth2 app** dropdown
4. Select **Gmail service accounts**

### Configure Service Account Settings

![The Gmail service account app form](/img/screenshots/providers/gmail-service-app-form.png)

**Application name:** Give it a descriptive name (e.g., "Gmail Pub/Sub Manager")

**Connection:** Select **Cloud Pub/Sub**

**Credentials:** Keep the **Service account key** authentication method, click **Load from the key file...** and select the **service account** JSON file (not the user OAuth credentials). This fills in the service account email, client ID, Google Cloud project ID and private key

**Pub/Sub topic:** The **Topic name** and **Subscription name** fields are optional; left empty, EmailEngine uses the generated names (`ee-pub-<app id>`, `ee-sub-<app id>`)

:::warning[Use Correct Credentials File]
Make sure you're uploading the **service account** credentials file, not the user OAuth credentials file. You can tell them apart:

- **Service account**: Filename uses service account name prefix
- **User OAuth**: Filename starts with `client_secret_`
:::

Click **Register app** to save. Registering the app creates the Pub/Sub topic and subscription in your project; a setup failure is recorded on the app and shown on the **Gmail subscriptions** tab of the OAuth2 Apps page.

## Step 7: Configure EmailEngine - User OAuth

Now configure the OAuth2 application that users sign in through.

### Add Gmail OAuth2 Application

![The Create OAuth2 app menu on the OAuth2 Apps page, listing Gmail](/img/oauth2-setup/02-oauth2-add-app-menu.png)

1. Navigate to **Integrations** > **OAuth2 Apps**
2. Click the **Create OAuth2 app** dropdown
3. Select **Gmail**

### Configure OAuth2 Settings

![The Gmail OAuth2 app form with the Gmail API connection selected](/img/screenshots/providers/gmail-api-app-form.png)

The form is a column of cards:

- **Application:** Give it a descriptive name (e.g., "Gmail API OAuth2")
- **Connection:** Select **Gmail API**. The connection is fixed once the app is created
- **Access:** Leave **Mail** at **Full access** (`gmail.modify`), or pick a narrower level, see [Configuring Limited Scopes](#configuring-limited-scopes). The **Calendars**, **Contacts** and **Tasks** rows are **Off** by default
- **Credentials:** Click **Load from the client JSON file...** and select the **user OAuth credentials** file (the one whose name starts with `client_secret_`). This fills in the client ID and the client secret, and the **Google Cloud project ID** field of the **Change notifications** card. Verify that **Redirect URL** matches exactly what you entered in Google Cloud
- **Change notifications:** Choose **Real time with Cloud Pub/Sub** and select the Pub/Sub application from Step 6, or **No Pub/Sub** to have each account checked about every 10 minutes instead. Only Pub/Sub applications of the same **Google Cloud project ID** are listed
- **Sign-in:** **List in the hosted authentication form** (checked by default for a new app), the optional **Title in the form**, and **Accept only Google Workspace accounts**, described under [Configure OAuth2 Settings](./gmail-imap#configure-oauth2-settings) on the IMAP/SMTP page

:::important[Pub/Sub must be in the same project]
Gmail publishes an account's changes only to a topic in the Google Cloud project of the OAuth client that registered the watch. Since v2.94.0 EmailEngine refuses to save a Gmail API application whose Pub/Sub application belongs to another project (`PubSubProjectMismatch`), or that links one without setting `googleProjectId` (`PubSubProjectMissing`). Earlier versions accepted the link, and every account's watch then failed.

Without a Pub/Sub application, EmailEngine registers no Gmail watch and instead polls each account for changes about every 10 minutes, so webhooks still fire, with up to that much delay. Send-only accounts never need it.
:::

If the project has no Pub/Sub application yet, the **Change notifications** card offers **Create a Pub/Sub app**, which opens the Step 6 form in a new tab, and **Refresh list** to pick it up afterwards.

### Configuring Limited Scopes

If Google requires you to use limited scopes during verification, set the **Mail** row of the **Access** card to **Read only**, **Read and send** or **Send only** instead of **Full access**. Each level stands for a set of scopes added to and left out of the `gmail.modify` default, and the row shows the scopes it requests. A stored app whose scope lists match no level shows **Custom**.

See the [Gmail API Scopes Reference](./gmail-api-scopes) for all supported scope combinations, what each enables in EmailEngine, and detailed setup instructions for both the Web UI and API.

Click **Register app** to save.

## Step 8: Test the Setup

Add a Gmail account to test the complete flow.

### Via Hosted Authentication Form

![The hosted authentication form offering Sign in with Google](/img/screenshots/03-account-type-selection.png)

1. In EmailEngine, open **Accounts** and click **Add account**
2. Optionally fill in a name and an account ID, then click **Continue**
3. On the hosted authentication form, click the Google sign-in button
4. Complete the OAuth2 consent flow
5. EmailEngine will:
   - Store OAuth2 tokens
   - Register a Gmail watch that points to the Pub/Sub topic created when the Pub/Sub application was registered (when one is linked)
   - Start sending webhook notifications

### Via API

Generate an authentication form URL:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "user@gmail.com",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

Direct the user to the returned URL.

### Verify Setup

Check the account status in EmailEngine:

- Account should enter "connected" state
- The account page shows the **Change subscription** state when a Pub/Sub application is linked
- In Google Cloud Console > Pub/Sub, you should see the topic and subscription that EmailEngine created when you registered the Pub/Sub application

**Verify setup** on the OAuth2 application's page checks the application's configuration before any account connects.

## Using Custom Scopes

If you have a public OAuth2 application and Google requires narrower scopes than `gmail.modify`, the mail levels of the **Access** card cover the combinations EmailEngine supports. For anything else, type scopes into the **Custom** row (requested on top of the defaults) and the **Left out** row (default scopes not requested) of the same card. Through the API these are the `extraScopes` and `skipScopes` fields.

See the [Gmail API Scopes Reference](./gmail-api-scopes) for all supported scope combinations with setup instructions for both the Web UI and API, EmailEngine feature availability for each configuration, and Google verification requirements.

:::warning[Important]
When setting scopes through the API, add `gmail.modify` to `skipScopes` when using narrower scopes. Otherwise, EmailEngine requests both `gmail.modify` AND your additional scopes, which defeats the purpose of using limited scopes. The mail levels of the Access card do this for you.
:::

## Production Considerations

### Publishing the App

An app that any Gmail user can authorize has to pass Google's app verification. The default `gmail.modify` scope is restricted, so the verification includes a security assessment; `gmail.send` alone is only sensitive and needs brand verification. An internal app (Google Workspace only) and an app in testing mode need no verification, with the limits described under [Gmail account types](/docs/accounts/oauth2-setup#gmail-account-types). The tiers and the scope combinations that fit each are on the [Gmail API Scopes Reference](./gmail-api-scopes#googles-scope-classifications).

### Managing Pub/Sub Resources

EmailEngine automatically:

- Creates one Pub/Sub topic and subscription pair per Cloud Pub/Sub application, shared by all accounts of the Gmail API applications that use it (created when the app is registered)
- Registers a Gmail watch (`users.watch`) for each account, pointing at the shared topic
- Renews each Gmail watch about an hour before it expires (watches expire after about 7 days). A failed renewal is retried every hour, and the watch state is reported as `gmailWatch` in the account response (both since v2.80.0); see [Gmail Watch Renewal](./gmail-pubsub#gmail-watch-renewal)
- Recreates the Pub/Sub subscription automatically if Google deletes it due to inactivity (default TTL 31 days, configurable via `gmailSubscriptionTtl`)
- Deletes the topic and subscription it created when the Pub/Sub application is deleted - not when individual accounts are removed. A topic or subscription that already existed under the configured name is adopted rather than created, and is left in place

You can:

- Monitor Pub/Sub usage in Google Cloud Console
- Set up billing alerts for Pub/Sub costs
- View subscription status in EmailEngine on the **Gmail subscriptions** tab of **Integrations** > **OAuth2 Apps**, or with [`GET /v1/pubsub/status`](/docs/api/get-v-1-pubsub-status)

See [Gmail Pub/Sub Integration](./gmail-pubsub) for the resource names, the TTL setting, and troubleshooting.

### Consent, Tokens and Recovery

What happens when a user unticks a permission on Google's consent screen is under [Granular consent](/docs/accounts/oauth2-setup#granular-consent-google). Token refresh, the conditions under which Google invalidates a refresh token, what a failed refresh does to the account and how a switched-off account comes back are on [OAuth2 Token Management](/docs/accounts/oauth2-token-management#token-refresh).

## See Also

- [Gmail over IMAP](/docs/accounts/gmail/gmail-imap) - The other Gmail backend, and how the two differ
- [Gmail API scopes](/docs/accounts/gmail/gmail-api-scopes) - Which features each scope combination supports
- [Gmail Pub/Sub](/docs/accounts/gmail/gmail-pubsub) - The push subscription this setup depends on
- [Google service accounts](/docs/accounts/gmail/google-service-accounts) - Workspace access without per-user consent
- [Account troubleshooting](/docs/accounts/troubleshooting) - When consent or sync fails
