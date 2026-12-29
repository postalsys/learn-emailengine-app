---
title: Admin Authentication
sidebar_position: 11
description: How admins sign in to the EmailEngine admin interface - the admin password, TOTP two-factor authentication, passkeys, single sign-on through OpenID Connect or Okta, device-bound sessions, the login rate limits, and the audit log
---

# Admin Authentication

How an administrator signs in to the admin interface at `/admin`, and what EmailEngine records about it. An instance has one local admin user, named `admin` by default. It can sign in with:

- [A password](#admin-password), optionally followed by a [TOTP code](#two-factor-authentication-totp)
- [A passkey](#passkey-authentication-webauthn)
- [Single sign-on](#single-sign-on-sso) through OpenID Connect or Okta, which also admits more than one person

To restrict where an admin can sign in from, see [Admin Interface Access Control](/docs/deployment/security#admin-interface-access-control). Requests to the REST API are authenticated separately, with [access tokens](/docs/api-reference/access-tokens).

Most of the settings on this page are on the **Account Security** page, `/admin/account/security`. Open it from the user menu in the top right corner, under **Account security**:

![The Sign-in methods card: a configured password, with buttons to set up two-factor authentication, passkeys and single sign-on](/img/screenshots/admin-account-security.png)

## Admin Password

A new instance has no admin password. Until one is set, anyone who can reach the port gets the admin interface without a login, and EmailEngine refuses to issue access tokens. Set it before the instance faces a network, in one of these ways:

- **In the admin interface**, with **Enable authentication** on the warning card, or **Create password** on the **Account Security** page. The minimum is 8 characters
- **On the command line**, with [`emailengine password`](/docs/configuration/cli#password-management). It works on a running instance as well
- **When you provision the instance**, with a password hash in [`EENGINE_PREPARED_PASSWORD`](/docs/configuration/environment-variables#prepared-admin-password)

Changing the password ends every other admin session and deletes every registered [passkey](#passkey-authentication-webauthn). If you have lost the password, the authenticator, or the passkey, see [Reset Password](/docs/configuration/reset-password).

A sign-in lasts up to 30 days. **Sign out everywhere** on the **Account Security** page ends all sessions at once, single sign-on sessions included. On the server, [`emailengine password --end-sessions`](/docs/configuration/cli#password-management) does the same (since v2.100.0).

### Login Rate Limits

| Limit | Applies to |
|-------|------------|
| 30 login attempts per minute | Each client address |
| 10 failed logins per minute | Each username |
| 10 passkey sign-ins per minute | Each client address |

A request over the limit is refused, even with the right password. Client addresses are only reliable if EmailEngine knows your [reverse proxy](/docs/configuration/environment-variables#trusted-proxy-addresses).

## Two-Factor Authentication (TOTP)

With two-factor authentication on, a login with the password also asks for a six-digit code from an authenticator app.

1. On the **Account Security** page, click **Enable 2FA**
2. Scan the QR code with an authenticator app, such as Google Authenticator or Authy
3. Enter the code the app shows and your current password

This ends every other admin session. **Disable 2FA** on the same page turns it off again and asks for the current password. If the authenticator is lost, [turn it off on the server](/docs/configuration/reset-password#recovering-from-a-lost-second-factor).

The codes follow RFC 6238 (SHA-1, six digits, 30-second period). EmailEngine accepts the current code and the ones right before and after it, each only once. It counts attempts per user:

- 10 attempts per minute
- 20 failed codes per hour and 60 per day. After that, no code is accepted until the hour or the day has passed
- After 5 failed codes in one session, you have to enter the password again

A passkey or single sign-on login does not ask for a code, because the passkey or the identity provider takes the place of the second factor.

## Passkey Authentication (WebAuthn)

A passkey signs you in with Touch ID, Windows Hello, a phone, or a hardware security key instead of the password and the TOTP code. It works only on the hostname it was registered for, so it cannot be phished.

Passkeys need a [Service URL](/docs/configuration/settings#service-url), because they are bound to its hostname. If you change that hostname later, the registered passkeys stop working and have to be registered again.

### Register a Passkey

1. On the **Account Security** page, click **Add a passkey**, or **Manage passkeys** if there are some already
2. Click **Add passkey**. The button is disabled while no Service URL is set
3. Enter your current password and a name for the passkey, such as "Work laptop", and click **Register passkey**
4. Follow the prompt of the browser

You can register up to 20 passkeys. The list shows when each was added and last used. To delete one, choose **Remove** in the menu of its row.

To sign in, click **Sign in with a passkey** on the login page. The button is there once a passkey is registered.

:::warning[A password change removes all passkeys]
This keeps someone who knew the old password, and registered a passkey with it, from getting back in. Register your passkeys again afterwards.
:::

### Details

- EmailEngine stores only the public key. The private key does not leave the authenticator
- Registration accepts ES256 (P-256) and RS256 keys, both of which work on a host in [FIPS mode](/docs/deployment/fips-mode)
- The authenticator has to verify the user, for example with a fingerprint or a PIN
- A challenge is valid for 5 minutes and can be used once

## Single Sign-On (SSO)

Admins can sign in through an OpenID Connect provider, such as Keycloak, Microsoft Entra ID, Google Workspace or Authentik, or through the Okta integration. The identity provider then takes care of passwords and second factors. An admin who signed in this way cannot change the local password, TOTP, or passkeys.

:::warning[Set an admin password as well]
EmailEngine asks for a login only once an admin password exists. Without one, the admin interface stays open to everyone, even if single sign-on is configured or `OIDC_FORCED` is set.
:::

Single sign-on is configured with environment variables, which take effect after a restart. Set the [Service URL](/docs/configuration/settings#service-url) before you start, because the redirect addresses are built from it. The dialog behind **Setup instructions** on the **Account Security** page shows the redirect address and the current values.

### OpenID Connect

1. Register a confidential web application with the authorization code flow at your identity provider. Set the redirect URI to `{serviceUrl}/admin/login/oidc`
2. Set these variables and restart EmailEngine:

   ```bash
   OIDC_ISSUER=https://keycloak.example.com/realms/main
   OIDC_CLIENT_ID=your-client-id
   OIDC_CLIENT_SECRET=your-client-secret

   # Optional, the name on the sign-in button. The default is "SSO"
   OIDC_PROVIDER_NAME=Keycloak
   ```

The login page then has a **Sign in with Keycloak** button.

EmailEngine reads the provider's addresses from `{OIDC_ISSUER}/.well-known/openid-configuration`. The `issuer` in that document has to match `OIDC_ISSUER`. If the document cannot be loaded at startup, the button is hidden, the local login keeps working, and EmailEngine tries again in the background, at growing intervals up to 5 minutes (since v2.79.7; earlier releases needed a restart).

#### Choose Who Can Sign In

By default, everyone the identity provider authenticates gets access. Narrow this down to certain people or groups:

```bash
# Email addresses and @domains, separated by commas
OIDC_ALLOWED_USERS=admin@example.com,@example.org

# Names of groups, separated by commas
OIDC_ALLOWED_GROUPS=emailengine-admins

# The claim with the groups in the userinfo response. The default is "groups"
OIDC_GROUPS_CLAIM=realm_access.roles
```

A user has to match one of the two lists. An address that the provider marks as not verified (`email_verified: false`) does not match. Both lists are checked on every request, so removing a user and restarting EmailEngine also ends the session of that user. A change of groups at the provider takes effect at the next login.

If your provider sends group membership only for an extra scope, add it to `OIDC_SCOPES` (default `openid profile email`).

#### Allow Only SSO

`OIDC_FORCED=true` sends the login page straight to the identity provider and refuses password and passkey logins. While the provider's document could not be loaded, EmailEngine shows the local login form instead, so that an outage does not lock you out.

#### Sign Out at the Provider

Signing out of EmailEngine leaves the session at the identity provider open, so the next sign-in may not ask for anything. `OIDC_LOGOUT=true` ends that session too. The provider then shows its own signed-out page. To return to EmailEngine instead, set `OIDC_POST_LOGOUT_REDIRECT_URI` to `{serviceUrl}/admin/login?loggedout=1`, and register that address as a post-logout redirect URI at the provider.

### Okta

1. Create a web application in Okta with the sign-in redirect URI `{serviceUrl}/admin/login/okta`
2. Set these variables and restart EmailEngine:

   ```bash
   OKTA_OAUTH2_ISSUER=https://your-org.okta.com/oauth2/default
   OKTA_OAUTH2_CLIENT_ID=your-client-id
   OKTA_OAUTH2_CLIENT_SECRET=your-client-secret
   ```

The login page then has a **Sign in with Okta SSO** button. The options for allowed users, SSO only, and signing out belong to the OpenID Connect integration, which works with Okta as well.

[Single Sign-On (SSO)](/docs/configuration/environment-variables#single-sign-on-sso) lists all variables.

## Device-Bound Sessions (Beta)

:::info[Beta]
Device-bound sessions are available since EmailEngine v2.87.2 and are off by default. The browser side is a draft web standard, so details may change between releases.
:::

An admin session is a cookie. Malware that copies the cookies of the browser can use it on another machine, without the password, the second factor, or the passkey. Device-bound sessions prevent that with [Device Bound Session Credentials](https://developer.chrome.com/docs/web-platform/device-bound-session-credentials) (DBSC), a web standard Chrome implements.

The browser creates a key in the security hardware of the device, where it cannot be read out. With this key it renews a second cookie, which is valid for ten minutes. EmailEngine refuses requests from a bound session that come without the second cookie, so a copied session stops working within ten minutes.

This does not protect against malware that is active on the device while you are signed in, because it can use the browser itself.

### Requirements

- An `https` [Service URL](/docs/configuration/settings#service-url) with a certificate the browser trusts. Without one, the setting changes nothing
- Chrome on Windows or macOS. Browsers without support, such as Firefox and Safari, sign in and stay signed in as before
- A reverse proxy that passes the `Sec-Secure-Session-Id`, `Secure-Session-Response`, `Secure-Session-Registration`, and `Secure-Session-Challenge` headers, as most do by default

### Turn It On

Open **Configuration** > **Security** and check **Device-bound admin sessions** in the **Access control** card, or set `dbscEnabled` with the API:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"dbscEnabled": true}'
```

`dbscEnabled` is a [privileged setting](/docs/configuration/settings#settings-a-narrowed-token-cannot-touch): a token with restricted permissions can neither read nor change it.

A session that is already signed in is bound when it loads the next admin page. The **Security** page then says **This browser is bound to this device**. A **Not active** badge means that the Service URL is not `https`.

### What to Expect

- If the browser cannot renew the cookie in time, for example because EmailEngine was unreachable for more than ten minutes, you are signed out, and the login page says why. To EmailEngine, a missing renewal looks the same as a copied cookie
- Signing out also ends a copy of the session
- If you turn the setting off, the check stops at once, and nobody is signed out

## Audit Logging

EmailEngine writes admin logins to its [application log](/docs/advanced/logging) as JSON, successes at level `info` (30) and most refusals at `warn` (40). Send the log to your log system to be alerted about them. Every entry has a `msg`, and, unless a table says otherwise, a `remoteAddress`.

**Password:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Successful login | `Admin login successful` | `method: password`, `user`. If a TOTP code is due, it follows as a separate event |
| Wrong password or username | `Invalid password` or `Invalid username`, followed by `Failed to authenticate` | `method: password`, `user` |
| Refused because of a rate limit | `Rate limited`, followed by `Failed to authenticate` | |
| Refused because of `OIDC_FORCED` | `Password login refused: OIDC_FORCED` | |
| Signed out | `Admin logout` | `user` |

**TOTP:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Code accepted | `TOTP verification successful` | `method: totp`, `user` |
| Code refused | `Failed to verify TOTP` | `method: totp`, `user`, `err` |
| Code used a second time | `TOTP code recently used` | `user` |
| Hourly or daily limit reached | `Second factor locked after too many failed codes` | `user`, `counts` |
| Fifth failed code in a session | `Password-stage session ended after failed codes` | `user` |

**Passkeys:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Successful login | `Passkey authentication successful` | `method: passkey`, `user` |
| Refused login | `Passkey auth failed: ...`, with the reason | `method: passkey` |
| Passkey added or deleted | `Passkey registered`, `Passkey deleted` | `method: passkey`, `user`, and `name` or `credentialId` |
| Deleted by a password change | `All passkeys cleared after password change` | `user`, `cleared`. No `remoteAddress` |

**Single sign-on:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Successful login | `Admin login successful` | `method: oidc` or `okta`, `user` |
| Not on the allowed lists | `OIDC login denied by allow-list` | `method: oidc`, `user`, `groups` |
| Failed or cancelled at the provider | `SSO login failed` | `method`, `reason` |

**Device-bound sessions:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Session bound | `Admin session bound to a device key` | `user`, `alg` |
| Binding refused, at level `info` | `Refused a device-bound session registration` | `reason` |
| Request without the bound cookie | `Refused a device-bound admin session without its bound credential` | `path`, `skipped` |
| Ended after repeated bad proofs | `Ended a device-bound session after repeated bad proofs` | |

**Address allowlist:**

| Event | `msg` | Other fields |
|-------|-------|--------------|
| Page refused, at level `info` | `Blocked access from unlisted IP address` | `allowedAddresses`, `req` |

## See Also

- [Security Best Practices](/docs/deployment/security) - The address allowlist for `/admin`, API tokens, and the rest of the hardening checklist
- [Reset Password](/docs/configuration/reset-password) - Recovering a lost password, authenticator, or passkey from the host
- [Environment Variables](/docs/configuration/environment-variables#single-sign-on-sso) - The `OIDC_*` and `OKTA_OAUTH2_*` variable reference
- [Access Tokens](/docs/api-reference/access-tokens) - Authentication for the REST API
