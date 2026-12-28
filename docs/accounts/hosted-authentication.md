---
title: Hosted Authentication
sidebar_position: 9
description: Let users connect their own mailbox on a page that EmailEngine hosts, by signing in with Google, Microsoft or Mail.ru or by entering an IMAP password
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Hosted Authentication

EmailEngine hosts a setup form where users connect their own mailbox, by signing in with Google, Microsoft or Mail.ru, or by entering an email password for IMAP and SMTP. Your application asks EmailEngine for a link to the form and sends the user there. EmailEngine runs the OAuth2 flow or finds the mail server settings, stores the credentials, registers the account, and sends the user back to your application.

Use it when a person is present to connect the mailbox and you do not want to build that flow yourself. For unattended registration use [`POST /v1/account`](/docs/accounts/managing-accounts#adding-accounts), and to keep the credentials in your own application use an [authentication server](/docs/accounts/authentication-server).

The OAuth2 sign-in buttons come from the [OAuth2 applications](/docs/accounts/oauth2-setup) registered in EmailEngine. Without any, the form asks for an IMAP password.

## Generating a Link

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "john@gmail.com",
    "name": "John Doe",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

```json
{
  "url": "https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50IjoidXNlcjEyMyIsImVtYWls&sig=AdqUeyHYQV0BEIwTvcA7tmuBvqD9tv1L"
}
```

Redirect the user to `url`. A link sets up one account: it can be opened again until a setup completes, and stops working after that, or one day after it was generated ([`EENGINE_FORM_TTL`](/docs/configuration/environment-variables)). The page then says "This setup link isn't valid or has expired. Ask for a new link to continue."

EmailEngine builds the link from the **Service URL** set under **Configuration** > **General** (the `serviceUrl` setting). While that is not set, the request fails with HTTP 409 and the code `MissingServiceURLSetup`.

### Request Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `redirectUrl` | Yes | Absolute URL where the user is sent after the setup |
| `account` | No | Account ID. Left out or `null`, a unique ID is generated. An existing ID [re-authorizes that account](#re-authorizing-an-existing-account) |
| `name` | No | Display name of the account, pre-filled on the form |
| `email` | No | Email address, pre-filled on the form and on the provider's sign-in page. The user can choose another one |
| `expectedEmail` | No | The only address the setup accepts. See [Requiring a Specific Address](#requiring-a-specific-address) |
| `type` | No | `imap`, or the ID of an OAuth2 application, to [skip the choice of provider](#skipping-the-provider-choice) |
| `skipServerSettings` | No | `true` by default: the mail server settings are not shown when EmailEngine can find and verify them itself. See [Skipping the Server Settings Step](#skipping-the-server-settings-step) |
| `delegated` | No | Registers a [Microsoft 365 shared mailbox](#shared-mailboxes) |
| `path` | No | Folders to sync, as in [path filtering](/docs/accounts/managing-accounts#configure-path-filtering) |
| `subconnections` | No | Folders to watch in real time, as in [sub-connections](/docs/accounts/managing-accounts#enable-sub-connections). Applied when the user connects with a password; set it with [`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account) for an account that signed in with OAuth2 |
| `notifyFrom` | No | Send webhooks only for messages received after this date. Defaults to the time the account is created. IMAP only |

### Code Examples

<Tabs groupId="programming-language">
<TabItem value="nodejs" label="Node.js">

```javascript
const axios = require('axios');

async function generateAuthUrl(userId, userEmail, userName) {
  const response = await axios.post(
    'https://emailengine.example.com/v1/authentication/form',
    {
      account: userId,
      email: userEmail,
      name: userName,
      redirectUrl: 'https://myapp.com/settings'
    },
    {
      headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
      }
    }
  );

  return response.data.url;
}

// Usage in Express route
app.get('/connect-email', async (req, res) => {
  const authUrl = await generateAuthUrl(
    req.user.id,
    req.user.email,
    req.user.name
  );

  res.redirect(authUrl);
});
```

</TabItem>
<TabItem value="python" label="Python">

```python
import requests

def generate_auth_url(user_id, user_email, user_name):
    response = requests.post(
        'https://emailengine.example.com/v1/authentication/form',
        json={
            'account': user_id,
            'email': user_email,
            'name': user_name,
            'redirectUrl': 'https://myapp.com/settings'
        },
        headers={
            'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
            'Content-Type': 'application/json'
        }
    )

    return response.json()['url']

# Usage in Flask route
@app.route('/connect-email')
def connect_email():
    auth_url = generate_auth_url(
        current_user.id,
        current_user.email,
        current_user.name
    )

    return redirect(auth_url)
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

function generateAuthUrl($userId, $userEmail, $userName) {
    $data = [
        'account' => $userId,
        'email' => $userEmail,
        'name' => $userName,
        'redirectUrl' => 'https://myapp.com/settings'
    ];

    $ch = curl_init('https://emailengine.example.com/v1/authentication/form');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Authorization: Bearer YOUR_ACCESS_TOKEN',
        'Content-Type: application/json'
    ]);

    $response = curl_exec($ch);
    curl_close($ch);

    $result = json_decode($response, true);
    return $result['url'];
}

// Usage
$authUrl = generateAuthUrl($userId, $userEmail, $userName);
header("Location: $authUrl");
exit;
```

</TabItem>
</Tabs>

## What Users See {#what-users-see}

### Choosing the Provider

The first page, "Choose how to connect your email account", has a **Connect with a password (IMAP)** button and a sign-in button for each OAuth2 application that has **List in the hosted authentication form** checked. It is skipped when the link carries `type`, or when no application is listed:

![The first page of the hosted form, with a password button and the sign-in buttons of two OAuth2 apps](/img/screenshots/hosted-form-provider-choice.png)

### Signing In with OAuth2

A sign-in button takes the user to Google, Microsoft or Mail.ru to sign in and grant access, and then back to EmailEngine, which registers the account. The pages below belong to the password path only.

### Entering a Password

Users enter their name, email address and password. EmailEngine then [looks up the server settings](/docs/accounts/imap-smtp#server-settings-auto-detection) of the address.

![The hosted form asking for a name, an email address and a password](/img/screenshots/hosted-form-password.png)

When the address belongs to a Google or Microsoft mailbox and one of the listed applications can sign it in, the next page offers that sign-in instead (since v2.91.0). The user can still go on with IMAP: **Connect with an app password (IMAP)** for Google, or **Connect with a password (IMAP)** for Microsoft, which is meant for a mailbox that is not hosted by Microsoft after all. A link generated with `type: "imap"` does not show this page.

### Checking the Server Settings

By default, a page that says "Checking your email connection" logs in to the discovered servers and registers the account when both logins work. When the settings could not be found, or the check fails, the user sees "Check your mail server settings", a form with the IMAP and SMTP username, password, server address and port, filled in with what was found. **Test connection** tries the settings, and **Save and continue** tests them and registers the account. The menu beside it has **Skip connection test**, which registers the account without testing.

![The server settings page of the hosted form, with separate fields for incoming mail (IMAP) and outgoing mail (SMTP)](/img/screenshots/hosted-form-server-settings.png)
*The server settings page, here for a domain whose servers could not be found*

Many providers refuse the regular password over IMAP. For the providers EmailEngine knows, the password fields then say so and link to the provider's own instructions. A field is labeled **App password**, or carries the provider's own name for it, such as "Secure mail key" for AT&T. The form opens with a warning when no password would work, for example for Proton Mail. Since v2.99.0 this covers many more providers than Gmail, iCloud, Yahoo, AOL, Microsoft and T-Online, and `GET /v1/autoconfig` [returns the same information](/docs/accounts/imap-smtp#app-password-requirements) for a form of your own.

### Calendar and Contacts App Password

Since v2.93.0, when calendar, contacts or tasks sync is on by default for new accounts and the CalDAV or CardDAV server refuses the email password, users are asked for an app password for calendars and contacts. **Skip calendars and contacts** registers the account without them. See [App passwords and the hosted form](/docs/calendars-contacts/caldav-carddav#app-passwords-and-the-hosted-form).

## After the Setup

### Handling the Redirect

When the account is registered, the browser goes to your `redirectUrl` with two query parameters added:

```text
https://myapp.com/settings?account=user123&state=new
```

| Parameter | Description |
|-----------|-------------|
| `account` | The account ID |
| `state` | `new` when the account was created, `existing` when an existing account was updated |

These values arrive through the browser, so anybody can open that URL by hand. Take the user from your own session, and confirm the account with the API before you rely on it:

```javascript
app.get('/settings', async (req, res) => {
  let message = null;

  // the account ID in the link was the ID of the signed-in user
  if (req.query.account === String(req.user.id)) {
    const response = await fetch(
      `https://emailengine.example.com/v1/account/${encodeURIComponent(req.user.id)}`,
      { headers: { Authorization: 'Bearer YOUR_ACCESS_TOKEN' } }
    );

    if (response.ok) {
      const account = await response.json();
      message = `Connected ${account.email}`;
    }
  }

  res.render('settings', { message });
});
```

The redirect does not wait for the first sync. Wait for the [`accountInitialized`](/docs/webhooks/accountinitialized) webhook, or for the account state `connected`, before you read the mailbox.

### When a Setup Fails

The user returns to your application only after a successful setup. A failure shows a page of EmailEngine instead:

| What happened | What the user can do |
|---------------|----------------------|
| The sign-in was cancelled or refused at the provider | Open the setup link again |
| A permission was left unchecked on Google's consent screen | **Try Again** on the page restarts the sign-in |
| The user signed in as somebody other than [`expectedEmail`](#requiring-a-specific-address), or with a personal Google account where the application accepts only Workspace accounts | **Try Again** opens the provider's account picker |
| The link has expired, or was used for a completed setup | Needs a new link from your application |
| The link was used for more than 50 server lookups and connection tests | Needs a new link from your application |

Keep a "Connect email" button in your application that generates a new link on every click, so the user always has a way to start again.

### Re-authorizing an Existing Account {#re-authorizing-an-existing-account}

A link with the ID of an existing account replaces the stored tokens or password of that account and keeps its other settings. The redirect carries `state=existing`. Use it when a grant was revoked, when the account reports `authenticationError`, or when the scopes of the OAuth2 application changed.

If the account was in an error state, or EmailEngine had [switched it off](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures) after repeated authentication failures, it is reconnected as well.

In the admin interface, the **Re-authenticate** button on the page of an OAuth2 account does the same.

## Controlling the Setup

### Pre-filling Information

`email` and `name` fill in the form, and `email` is also passed to the provider's sign-in page. Both are suggestions. The user can type another address, or sign in with another account, and the setup still completes.

### Requiring a Specific Address

`expectedEmail` makes the address a condition. If the user completes the form as somebody else, the setup is rejected before any credentials are stored, and an existing account keeps working with the credentials it had:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "expectedEmail": "john@gmail.com",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

This matters most when an account is re-authorized. Without it, whoever opens the link decides which mailbox the account points at.

| Setup | Compared with `expectedEmail` |
|-------|-------------------------------|
| Google, Microsoft, Mail.ru | The address the provider reports for the account that signed in |
| IMAP and SMTP | The address on the form, which is filled in and cannot be edited |

For OAuth2 the provider confirms who owns the mailbox. For IMAP the check only means that the account is registered under the expected address: the server and the login are entered separately, and nothing proves that they belong to that address.

The comparison ignores letter case and surrounding spaces, and is otherwise exact. Google treats several spellings as one mailbox (dots, `+tags`, `googlemail.com`), and EmailEngine does not. Pass the address the way the provider reports it. The rejection page shows both addresses, so a mismatch in spelling is easy to see.

For a [shared mailbox](#shared-mailboxes), `expectedEmail` has to name the person who signs in, not the shared mailbox.

The address is stored on the account when a setup completes. From then on it also applies to links that do not carry it, and to the **Re-authenticate** button. A link with another `expectedEmail` replaces it, and `null` removes it:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"expectedEmail": null}'
```

### Skipping the Provider Choice

Set `type` when your application already knows how the user connects:

| Value | Effect |
|-------|--------|
| `"imap"` | Opens the page that asks for the name, email address and password. The user is not offered a provider sign-in later either |
| An OAuth2 application ID | Goes straight to the sign-in page of that provider |

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "email": "john@gmail.com",
    "type": "AAABhaBPHscAAAAH",
    "redirectUrl": "https://myapp.com/settings"
  }'
```

The ID is shown under **Integrations** > **OAuth2 Apps**. It is not the client ID from the provider. The application must have **List in the hosted authentication form** checked. For an application that is not listed, or does not exist, `type` is ignored.

### Skipping the Server Settings Step

With `skipServerSettings: true`, the default since v2.81.0, a user who connects with a password does not see the mail server settings, provided that EmailEngine finds both the IMAP and the SMTP server and can log in to both. If either fails, the settings form is shown, so the step is never skipped with settings that were not verified.

Send `false` to show the form always, for example when your users are on self-hosted servers that are reached under a different name than the one autodiscovery finds:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "type": "imap",
    "skipServerSettings": false,
    "redirectUrl": "https://myapp.com/settings"
  }'
```

The setup that **Add account** starts in the admin interface always shows the form.

### Shared Mailboxes

For a Microsoft 365 shared mailbox, put its address in `email` and add `delegated`. The user signs in with their own account and needs access to the shared mailbox:

```bash
curl -X POST https://emailengine.example.com/v1/authentication/form \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "shared-support",
    "email": "support@company.com",
    "delegated": true,
    "redirectUrl": "https://myapp.com/settings"
  }'
```

See [Shared Mailboxes (Microsoft 365)](/docs/accounts/microsoft-365/shared-mailboxes).

## Appearance

### Language and Theme

Append `locale` and `theme` to the link to match the form to your application. The link already has a query string, so use `&`:

```text
https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50Ijoi...&sig=AdqUeyHY...&locale=fr&theme=dark
```

| Argument | Values | Without it |
|----------|--------|------------|
| `locale` | A code from the list of [supported languages](/docs/configuration/translations#supported-languages) | The language of the browser, then the default language of the instance |
| `theme` | `light` or `dark`. Since v2.73.0 | The theme chosen in the admin interface in the same browser, if any, then the system preference |

Both are remembered through the rest of the setup.

### Branding

Set these under **Configuration** > **Branding**, or with [`POST /v1/settings`](/docs/api/post-v-1-settings). They apply to every public page, the unsubscribe and error pages included:

| Setting | Field | Purpose |
|---------|-------|---------|
| `pageBrandName` | **Brand name** | The name in the browser tab title |
| `templateHeader` | **Page header HTML** | HTML at the top of the page, such as a logo and a short instruction |
| `templateHtmlHead` | **Custom \<head\> HTML** | CSS, fonts or scripts for the `<head>` element |

A header with a logo:

```html
<div style="text-align: center; padding: 20px;">
  <img src="https://your-app.com/logo.png" alt="Your App" height="40">
  <p>Connect your email account to get started</p>
</div>
```

CSS overrides:

```html
<style>
  :root {
    --ee-primary: #0057b8; /* buttons and links */
    --ee-page-background: #f4f4f4; /* backdrop behind the page card */
  }
  .ee-card {
    border-radius: 12px;
  }
</style>
```

The pages are plain HTML with class names that start with `ee-` and CSS custom properties for the colors, radii and shadows. Custom CSS is loaded after EmailEngine's own, so it wins. The [stylesheet](https://github.com/postalsys/emailengine/blob/master/static/css/public.css) documents every property and class. Up to v2.72.x the pages used Bootstrap 4 classes instead.

Since v2.79.9 a Content Security Policy blocks stylesheets, fonts and scripts that are loaded over plain `http://`. Inline `<style>` and `<script>` blocks and `https://` addresses work.

The name and logo on the provider's own consent screen come from the application registered there: the **Branding** page of the Google Auth Platform, or **Branding & properties** in the Microsoft Entra app registration.

## See Also

- [OAuth2 setup](/docs/accounts/oauth2-setup) - Registering the provider applications the form uses
- [Managing accounts](/docs/accounts/managing-accounts) - Registering accounts directly instead
- [Authentication server](/docs/accounts/authentication-server) - Keeping token management in your own application
- [Translations](/docs/configuration/translations) - Languages the hosted pages are available in
- [accountAdded webhook](/docs/webhooks/accountadded) - Knowing when a form completed
