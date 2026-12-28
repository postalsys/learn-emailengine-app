---
title: Setting Up Gmail API
sidebar_label: API Setup
sidebar_position: 2
description: Register a Google OAuth2 client for the Gmail API connection, connect Gmail and Google Workspace mailboxes, add real-time change notifications, and fix the Gmail API setup errors
---

# Setting Up Gmail API

With the **Gmail API** connection, EmailEngine reaches Gmail and Google Workspace mailboxes through Google's REST API instead of IMAP and SMTP. It opens no IMAP or SMTP session; reading, sending and changing messages are Gmail API calls made with the account's OAuth2 access token. Compared with [IMAP and SMTP](./gmail-imap), the Gmail API connection can be narrowed to read-only, read-and-send or send-only access, which matters when Google's verification will not grant the full `https://mail.google.com/` scope.

What has to be in place:

1. **A Google Cloud project** with the Gmail API enabled and the Google Auth Platform configured, with the scopes of the chosen mail level on its Data Access page.
2. **An OAuth client of the Web application type** whose authorized redirect URIs include EmailEngine's redirect URL, for example `https://emailengine.example.com/oauth`.
3. **An audience that lets your users in.** Every Gmail scope that reads mail is restricted, so an External app in production has to pass Google's verification with a security assessment. Send-only access needs the verification, but no assessment. See [Google Verification and Security Assessment](./google-verification).
4. **Optionally, a Cloud Pub/Sub application** in the same project, for real-time change notifications. Without one, EmailEngine checks each account for changes about every 10 minutes, so webhooks still fire, up to that much later. See [step 3](#step-3-optional-real-time-change-notifications).

## What EmailEngine Requests

| | Value |
|---|---|
| Authorization endpoint | `https://accounts.google.com/o/oauth2/v2/auth` |
| Scopes | The scopes of the **Mail** level (below), plus `openid`, `email`, `profile` for sign-in |
| Parameters | `access_type=offline` (for a refresh token), `prompt=consent` (the consent screen on every sign-in, so Google issues a refresh token every time), `response_mode=query`, `login_hint` when the address is known, `hd=*` when **Accept only Google Workspace accounts** is on |
| Token endpoint | `https://oauth2.googleapis.com/token`, client ID and secret in the request body |
| Revocation | `https://oauth2.googleapis.com/revoke` |
| Mail | The Gmail API, `https://gmail.googleapis.com/gmail/v1/users/me/...` |
| Change notifications | A Gmail watch (`users.watch`) per account that publishes to the Pub/Sub topic of the linked Pub/Sub application, or polling about every 10 minutes |

The **Mail** row of the Access card picks the mail scopes (all under `https://www.googleapis.com/auth/`):

| Mail level | Scopes requested |
|---|---|
| **Full access** (default) | `gmail.modify` |
| **Read and send** | `gmail.readonly`, `gmail.send`, `gmail.labels` |
| **Read only** | `gmail.readonly`, `gmail.labels` |
| **Send only** | `gmail.send` |

What each level allows, and which operations fail without `gmail.modify`, is in the [Gmail API Scopes Reference](./gmail-api-scopes). `openid`, `email` and `profile` deliver the address and name of the account that signed in in the ID token; EmailEngine adds them to every user sign-in. **Calendars**, **Contacts** and **Tasks** add their own scopes when turned on; see [Calendars, contacts and tasks](/docs/calendars-contacts).

## Step 1: Set Up the Google Cloud Project

Follow [Google Cloud Console Setup](./google-cloud-setup), with these values:

1. [Create a project](./google-cloud-setup#create-a-project).
2. [Enable](./google-cloud-setup#enable-the-apis) the **Gmail API**, and the Calendar, People or Tasks API for the features you turn on.
3. [Configure the Google Auth Platform](./google-cloud-setup#configure-the-google-auth-platform) and choose the audience.
4. On the [Data Access page](./google-cloud-setup#add-the-scopes-on-the-data-access-page), add the scopes of your mail level, `gmail.modify` for **Full access**. **Copy all** in the EmailEngine Access card copies the exact list.
5. [Create a Web application OAuth client](./google-cloud-setup#create-the-oauth-client) with your redirect URL, and download its JSON file.

## Step 2: Add the Application to EmailEngine

### Option A: Admin Interface

1. Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Gmail**.
2. In the **Application** card, enter an **Application name**, and optionally a **Description**.
3. In the **Connection** card, select **Gmail API**. The connection is fixed once the app is created.
4. In the **Access** card, choose the **Mail** level: **Full access**, **Read only**, **Read and send** or **Send only**. The row shows the scopes the level requests. **Sign-in** always requests `openid`, `email` and `profile`, and **Calendars**, **Contacts** and **Tasks** are **Off** unless you turn them on. The footer counts the scopes, offers **Copy all**, and names the Google APIs to enable.
5. In the **Credentials** card, select **Load from the client JSON file...** and choose the file from step 1. It fills in **Client ID** and **Client secret**, and the **Google Cloud project ID** of the **Change notifications** card. Check that **Redirect URL** is one of the client's authorized redirect URIs.
6. In the **Change notifications** card, choose **No Pub/Sub** for now, or **Real time with Cloud Pub/Sub** if the project already has a Pub/Sub application (see [step 3](#step-3-optional-real-time-change-notifications)). On a new app EmailEngine picks real time on its own when it finds a working Pub/Sub application of the project.
7. In the **Sign-in** card, set **List in the hosted authentication form**, the optional **Title in the form**, and **Accept only Google Workspace accounts**, which works as described for [IMAP and SMTP applications](./gmail-imap#option-a-admin-interface).
8. Select **Register app**.

![The Gmail app form with the Gmail API connection selected, the Mail level menu at Full access with gmail.modify, and the Change notifications card offering No Pub/Sub and Real time with Cloud Pub/Sub](/img/screenshots/providers/gmail-api-app-form.png)

A stored application whose scope lists match no level shows **Custom** in the Mail row. Switching levels keeps any other scopes typed into **Custom** and **Left out**.

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail API",
    "provider": "gmail",
    "enabled": true,
    "baseScopes": "api",
    "clientId": "YOUR_CLIENT_ID.apps.googleusercontent.com",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "redirectUrl": "https://emailengine.example.com/oauth",
    "googleProjectId": "emailengine-gmail-425411"
  }'
```

`baseScopes: "api"` selects the Gmail API connection; without it the application is an IMAP and SMTP one. `enabled` defaults to `false`, and an application that is not enabled is not offered on the hosted authentication form. The API has no mail level field: a narrower level is its `extraScopes` and `skipScopes`, listed in the [scopes reference](./gmail-api-scopes#setting-a-mail-level-through-the-api). `googleProjectId` is needed only to link a Pub/Sub application.

**Response:**

```json
{
  "id": "AAABkQwXd2kAAAAC",
  "created": true
}
```

`id` is the OAuth2 application ID the account examples below refer to.

## Step 3 (Optional): Real-Time Change Notifications

Gmail delivers change notifications only through Google Cloud Pub/Sub. To receive them:

1. Set up a Cloud Pub/Sub application in the **same Google Cloud project** as the OAuth client, as described in [Gmail Pub/Sub Integration](./gmail-pubsub). One Pub/Sub application serves every Gmail API application of the project.
2. Edit the Gmail API application and choose **Real time with Cloud Pub/Sub** in the **Change notifications** card, then select the Pub/Sub application. Only applications of the project in **Google Cloud project ID** are listed; when there is none, **Create a Pub/Sub app** opens the Pub/Sub form in a new tab and **Refresh list** picks it up afterwards. Through the API, set `pubSubApp` to the Pub/Sub application's ID with [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app).

Gmail publishes an account's changes only to a topic in the project of the OAuth client that registered the watch. Since v2.94.0 EmailEngine refuses to save a Gmail API application linked to a Pub/Sub application of another project (`PubSubProjectMismatch`), or linked without `googleProjectId` (`PubSubProjectMissing`).

Send-only accounts never need Pub/Sub: EmailEngine registers no watch and does not poll them.

## Step 4: Connect Gmail Accounts

The account flows are the same as for IMAP and SMTP applications; only the application ID differs.

### Option A: Hosted Authentication Form

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user-gmail-account",
    "type": "AAABkQwXd2kAAAAC",
    "email": "user@gmail.com",
    "redirectUrl": "https://myapp.example.com/settings"
  }'
```

`type` preselects the application, so the user goes straight to Google. It is ignored for an application that is not enabled. Without it the user picks from every listed account type, where several Google applications are told apart only by their **Title in the form**. Send the user to the returned `url`. See [Hosted authentication](/docs/accounts/hosted-authentication).

### Option B: Your Own Authorization Flow

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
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
  "redirect": "https://accounts.google.com/o/oauth2/v2/auth?client_id=YOUR_CLIENT_ID.apps.googleusercontent.com&response_type=code&redirect_uri=https%3A%2F%2Femailengine.example.com%2Foauth&response_mode=query&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fgmail.modify+openid+email+profile&access_type=offline&login_hint=user%40gmail.com&prompt=consent&state=account%3Aadd%3A..."
}
```

Redirect the user to `redirect`. Google returns them to EmailEngine's `/oauth` endpoint, which stores the account and sends them on to `oauth2.redirectUrl`.

### Option C: Register Tokens You Already Have

Register tokens from your own OAuth2 flow with the same Google client, as shown for [IMAP and SMTP applications](./gmail-imap#option-c-register-tokens-you-already-have), with `provider` set to this application's ID. The granted scopes decide what the account can do: an account granted `gmail.send` and no read scope runs in [send-only mode](./gmail-api-scopes#send-only-accounts).

## Step 5: Verify the Setup

**Verify setup** on the application's page (or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify)) checks that the client ID, client secret and redirect URL are set; the sign-in itself needs a user. Connect a test account and read its state:

```bash
curl "https://emailengine.example.com/v1/account/gmail-user" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened):

```json
{
  "account": "gmail-user",
  "email": "user@gmail.com",
  "state": "connected",
  "type": "gmail",
  "app": "AAABkQwXd2kAAAAC",
  "baseScopes": "api",
  "gmailWatch": {
    "state": "active",
    "lastCheck": "2026-12-20T10:00:00.000Z",
    "expires": "2026-12-27T10:00:00.000Z"
  }
}
```

`gmailWatch` appears only for an account of an application with a linked Pub/Sub application; `state` is `active`, `expired` or `error`, and the account page in the admin interface shows it as **Change subscription**, with Google's error text when a renewal failed. A send-only account reports `sendOnly: true`. See [Gmail Watch Renewal](./gmail-pubsub#gmail-watch-renewal).

## Token Management

EmailEngine renews the access token from the stored refresh token when it is about to expire.

- **Current access token:** [`GET /v1/account/{account}/oauth-token`](/docs/api/get-v-1-account-account-oauthtoken), once enabled under **Configuration** > **Security**. See [OAuth2 token management](/docs/accounts/oauth2-token-management).
- **Revoke on delete:** `DELETE /v1/account/{account}?revoke=true` (or `revoke=required`) sends the refresh token to Google's revocation endpoint before the account is removed, and stops the account's Gmail watch first. A token Google no longer knows is reported as `reason: "TokenInvalid"`, which `revoke=required` accepts. See [Deleting accounts](/docs/accounts/managing-accounts#deleting-accounts).

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/gmail-user?revoke=required" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Troubleshooting

Problems with the application are shown on its page as a **Failing** badge with the message below. The sign-in and refresh errors Gmail API and IMAP applications share (`redirect_uri_mismatch`, a wrong client ID or secret, a refused permission, a Workspace-only app) are in the [IMAP and SMTP troubleshooting table](./gmail-imap#troubleshooting).

| Symptom | Cause | Fix |
|---|---|---|
| "Please enable the Gmail API in your Google Developer Console to use this feature" on the app page (`GMAIL_API_NOT_ENABLED`) | The Gmail API is not enabled in the OAuth client's project | [Enable the API](./google-cloud-setup#enable-the-apis), then reconnect the accounts. The same message under the bell icon of the admin interface links to the page where Google enables it |
| "The current OAuth2 permission scopes are not sufficient" on the app page (`INSUFFICIENT_AUTH_SCOPES`), and some API calls fail | The account was granted a narrower mail level than the operation needs, for example moving a message with **Read only** | Use an operation the level allows, or change the level and have the user sign in again. See the [scopes reference](./gmail-api-scopes) |
| Saving the application fails with `PubSubProjectMismatch` | The linked Pub/Sub application is in another Google Cloud project | Link a Pub/Sub application of the OAuth client's own project |
| Saving the application fails with `PubSubProjectMissing` | A Pub/Sub application is linked and `googleProjectId` is not set | Set **Google Cloud project ID** to the `project_id` of the client JSON file |
| "There is a mismatch between your Cloud Pub/Sub configuration and the Gmail API OAuth2 application project" on the app page (`PROJECT_MISMATCH`) | Gmail refused a watch with "Invalid topicName does not match": the topic is in another project. Applications saved before v2.94.0 could be linked that way | Link a Pub/Sub application of the client's own project, or choose **No Pub/Sub** |
| `gmailWatch.state` is `error` or `expired` | Renewing the Gmail watch failed | Read the error on the account page under **Change subscription**, then see [Pub/Sub troubleshooting](./gmail-pubsub#troubleshooting). The account keeps syncing by polling meanwhile |
| New mail reaches webhooks up to 10 minutes late | No Pub/Sub application is linked, so the account is polled | Add one as in [step 3](#step-3-optional-real-time-change-notifications) |
| An account stops syncing about 7 days after it was added, with "Failed to renew the access token for the user" | The app is External and in testing, where refresh tokens last 7 days | Publish the app, or use an Internal app; then have the user sign in again |

For any other failure, read the account's state with [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) and its connection log with [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account).

## See Also

- [Google Cloud Console Setup](./google-cloud-setup) - the console steps this page links to
- [Gmail API Scopes Reference](./gmail-api-scopes) - what each mail level allows and how Google classifies it
- [Gmail Pub/Sub Integration](./gmail-pubsub) - real-time change notifications
- [Gmail over IMAP and SMTP](./gmail-imap) - the other Gmail connection
- [Google's AI Rules and API Quotas](./google-ai-rules) - what changes for Gmail API accounts on 1 February and 1 April 2027
- [Google Service Accounts](./google-service-accounts) - the Gmail API connection without per-user consent, for Workspace mailboxes
