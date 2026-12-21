---
title: Outlook Application Access (Client Credentials)
sidebar_label: Application Access (Client Credentials)
sidebar_position: 2
description: Setting up Microsoft 365 application-level access using client credentials for EmailEngine
---

# Outlook Application Access (Client Credentials)

This guide shows you how to set up application-level access to Microsoft 365 mailboxes using the OAuth2 client credentials flow. This allows EmailEngine to access any mailbox in your organization without interactive user logins. The `outlookService` provider that implements it is available since EmailEngine v2.65.0.

## Overview

### What is Application Access?

Application access uses the OAuth2 **client credentials** grant to authenticate as the application itself, rather than on behalf of a signed-in user. The application receives its own identity and permissions, and can access any mailbox that the admin has authorized.

### Application Access vs Delegated Access

EmailEngine supports two types of Outlook OAuth2 integrations:

| Feature | Application Access | Delegated Access |
|---|---|---|
| **Authentication** | App authenticates as itself (client credentials) | User signs in interactively |
| **User Interaction** | None required | Each user must complete OAuth2 login |
| **Permissions** | Application permissions with admin consent | Delegated permissions with user consent |
| **Mailbox Access** | Any mailbox in the organization | Only the signed-in user's mailbox |
| **Email Backend** | MS Graph API only | IMAP/SMTP or MS Graph API |
| **Account Setup** | REST API, or **Add account** on the OAuth2 app page | Hosted auth form or REST API |
| **Tenant Requirement** | Specific tenant ID required | Can use "common", "organizations", or tenant ID |
| **Best For** | Automated systems, shared mailboxes, compliance | User-facing apps, individual accounts |

For delegated access setup, see [Setting Up Outlook and Microsoft 365](./outlook-365).

### When to Use Application Access

**Best For:**

- Enterprise Microsoft 365 deployments with centralized management
- Accessing shared mailboxes or multiple user mailboxes
- Automated workflows without user interaction (helpdesk, compliance, archiving)
- Service integrations where interactive login is not possible
- Systems that need to monitor or process email across an organization

**Not Suitable For:**

- Personal Microsoft accounts (@hotmail.com, @outlook.com, @live.com)
- Applications where users should individually control access
- Scenarios requiring IMAP/SMTP protocols (application access uses MS Graph API only)

## Benefits and Limitations

### Benefits

**No User Consent Required:**

- Access granted by admin once for the entire organization
- No OAuth2 login flow for each user
- No interactive login for any mailbox in the tenant

**Centralized Management:**

- Admin controls all access from Azure portal
- Easy to revoke for the entire organization
- Audit trail via Microsoft Entra sign-in logs

**Scalability:**

- Add new mailboxes without re-authentication
- Access any user's mailbox with the same app credentials
- Ideal for enterprise deployments

### Limitations

**Microsoft 365 Only:**

- Does not work with personal Microsoft accounts
- Requires a paid Microsoft 365 subscription

**Requires Admin Consent:**

- Must have Microsoft Entra admin privileges
- Cannot be delegated to non-admin users

**MS Graph API Only:**

- Application access uses the MS Graph API backend exclusively
- IMAP/SMTP protocols are not available with client credentials

**Organization-Scoped:**

- Only works for mailboxes in your Microsoft 365 organization
- Cannot access external accounts

**Client Secret Expiration:**

- The Azure portal issues client secrets with a lifetime of up to 24 months
- Must be rotated before expiration to avoid service disruption
- Since v2.96.0, EmailEngine reads the expiry date from Microsoft Entra and warns from 30 days before it; see [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry)

## Step 1: Create Microsoft Entra Application

Go to [Azure Portal](https://portal.azure.com/) and navigate to **Microsoft Entra ID** > **App Registrations**.

Click **New registration**.

### Application Name

Choose a descriptive name (e.g., "EmailEngine Application Access").

### Supported Account Types

Select **"Accounts in this organizational directory only"** (single tenant). Application access requires a specific tenant, so multi-tenant configurations are not applicable.

### Redirect URI

Leave the redirect URI **empty**. The client credentials flow does not use redirects.

Click **Register** to create the application.

### Copy Application (Client) ID

On the application overview page, copy the **Application (client) ID**. You will need this when configuring EmailEngine.

### Copy Directory (Tenant) ID

Also copy the **Directory (tenant) ID** from the overview page. Unlike delegated access which can use "common" or "organizations", application access requires the specific tenant ID.

:::warning[Tenant ID Required]
Application access always requires a specific tenant ID. You cannot use "common", "organizations", or "consumers" as the authority value. The tenant ID is a UUID like `f8cdef31-a31e-4b4a-93e4-5f571e91255a`.
:::

## Step 2: Configure Application Permissions

Click **API permissions** in the left menu.

By default, only the `User.Read` delegated permission exists. Remove it and add application permissions instead.

Click **Add a permission** > **Microsoft Graph** > **Application permissions**.

Add the following permissions:

- `Mail.ReadWrite` - Read and write mail in all mailboxes
- `Mail.Send` - Send mail as any user

If EmailEngine will also reach calendars, contacts or tasks, add the matching application permissions too: `Calendars.Read` or `Calendars.ReadWrite`, `Contacts.Read` or `Contacts.ReadWrite`, `Tasks.Read` or `Tasks.ReadWrite`, matching the levels you choose in the **Access** card of the EmailEngine app (see [Calendars, Contacts and Tasks](/docs/calendars-contacts)).

Optionally add `User.Read.All` (read all users' profiles). EmailEngine uses it only to read each mailbox owner's preferred language and set the account locale. Accounts connect without it; EmailEngine then logs a warning naming the permission and tries again at the next reconnect.

:::danger[Application Permissions, Not Delegated]
Make sure you select **Application permissions**, not **Delegated permissions**. These are in separate tabs when adding permissions. Application permissions apply to the app itself and require admin consent. Delegated permissions apply on behalf of a signed-in user and are used in the delegated access flow.
:::

## Step 3: Grant Admin Consent

After adding the permissions, click **Grant admin consent for [Your Organization]**.

This step is **mandatory** for application permissions. Unlike delegated permissions where users can consent individually, application permissions must be explicitly approved by an Microsoft Entra administrator.

Verify that every permission shows a green checkmark under the "Status" column, indicating admin consent has been granted.

## Step 4: Create Client Secret

Click **Certificates & secrets** in the left menu.

Click **New client secret**.

**Description:** Give it a meaningful name (e.g., "EmailEngine Secret")

**Expires:** Choose an expiration period. The Azure portal offers up to 24 months.

:::danger[Copy Secret Immediately]
The secret value is only shown once. Copy it immediately after creation - you cannot retrieve it later. If you lose it, you must generate a new secret.
:::

Copy the value from the **Value** column (not the "Secret ID").

:::tip[Secret Expiration Reminder]
When the secret expires, **all accounts** using this OAuth2 application will fail to authenticate until a new secret is configured in EmailEngine. Since v2.96.0, EmailEngine shows the expiry date on the app's page, warns in the admin interface from 30 days before it, and sends the [`oauthSecretExpiring`](/docs/webhooks/oauthsecretexpiring) webhook. See [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry).
:::

## Step 5: Configure EmailEngine

Now configure EmailEngine to use the Azure application for mailbox access.

### Add Outlook (application) OAuth2 Application

1. Open the EmailEngine dashboard
2. Navigate to **Integrations** > **OAuth2 Apps**
3. Click **Create OAuth2 app**
4. Select **Outlook (application)**

### Configure OAuth2 Settings

The form is divided into cards.

**Application** card

- **Application name:** A descriptive name (e.g., "Outlook Application Access")
- **Description:** Optional note on what the app is used for

There is no **Connection** card: application access always uses the MS Graph API.

**Access** card - lists what the app reaches and the application permissions that requires. **Mail** is always **Full access** to every mailbox of the tenant (`Mail.ReadWrite` and `Mail.Send`). **Calendars**, **Contacts** and **Tasks** can each be set to **Off**, **Read only** or **Read and write** (API fields `calendarAccess`, `contactsAccess`, `tasksAccess`). The footer counts the permissions, and **Copy all** copies them for the Azure portal.

**Credentials** card

- **Application (client) ID:** Paste the Application (client) ID from Azure
- **Client secret:** Paste the secret's **Value** you copied earlier, not its Secret ID
- **Azure cloud environment:** Select your Microsoft cloud environment (default: **Azure global service**)
- **Directory (tenant) ID:** Paste the Directory (tenant) ID from Azure. This must be the specific tenant UUID; the API field is `authority`

**Change notifications** card - lists the two endpoints Microsoft Graph posts change notifications to; see [Change Notifications](#change-notifications).

:::info[No Redirect URL and no Sign-in card]
Unlike delegated access, application access has no redirect URL and is never listed in the hosted authentication form. The client credentials flow authenticates directly with Microsoft Entra without browser redirects.
:::

Click **Register app** to save.

### Find Your App ID

After registering, open the app from the OAuth2 application list and note its **Provider ID**. This is a base64url-encoded identifier (e.g., `AAABkTn2CRQAAAAB`) that you need when adding accounts via the API. The app's **Adding accounts** card shows a ready `curl` command with it filled in.

You can also find it via the API:

```bash
curl https://emailengine.example.com/v1/oauth2 \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN"
```

### Verify the Setup

Before adding accounts, use the **Verify setup** button on the OAuth2 app's page (or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify), both since v2.68.0) to test the configuration. The verifier obtains a client-credentials token and, if you provide a test mailbox address, reads that mailbox's inbox through Microsoft Graph, which needs the Mail application permissions and admin consent (a 403 says which is missing, a 404 that the mailbox is not in the tenant). It then reads the mailbox owner's profile for the account locale: that step needs `User.Read.All` and is reported as skipped without it, since accounts connect either way. Each step is reported as passed, failed, or skipped with a hint for fixing failures.

## Step 6: Add Email Accounts

The hosted authentication form is not available for application access because there is no interactive user login. Instead, add accounts either through the REST API or directly from the admin dashboard.

### Add Account via the Admin UI

The OAuth2 app's detail page in the EmailEngine dashboard provides an **Add account** button (since v2.68.0) that opens a dialog asking for the full name, the email address, and an optional account identifier, and registers the account directly - no API call needed. Leave the identifier blank to have one generated.

### Add Account via API

Add accounts using the [Register Account API endpoint](/docs/api/post-v-1-account):

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_EMAILENGINE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "john@contoso.com",
    "oauth2": {
      "provider": "AAABkTn2CRQAAAAB",
      "auth": {
        "user": "john@contoso.com"
      }
    }
  }'
```

Replace `AAABkTn2CRQAAAAB` with your actual App ID from EmailEngine.

**Key points:**

- No `accessToken` or `refreshToken` needed - EmailEngine obtains tokens automatically via client credentials
- The `auth.user` field specifies which mailbox to access
- The `email` field should match the mailbox email address
- EmailEngine handles token acquisition and renewal automatically

**Response:**

```json
{
  "account": "user123",
  "state": "new"
}
```

The account should transition to the "connected" state within moments.

### Add Multiple Accounts

You can add any mailbox in your organization using the same App ID:

```bash
# Add multiple accounts (replace APP_ID with your actual App ID)
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "sales-1",
    "email": "alice@contoso.com",
    "oauth2": {
      "provider": "AAABkTn2CRQAAAAB",
      "auth": { "user": "alice@contoso.com" }
    }
  }'

curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "sales-2",
    "email": "bob@contoso.com",
    "oauth2": {
      "provider": "AAABkTn2CRQAAAAB",
      "auth": { "user": "bob@contoso.com" }
    }
  }'
```

### Verify Accounts

Check the account status:

```bash
curl https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

The account should show `"state": "connected"` when successfully linked.

## Shared Mailboxes

Application access suits shared mailboxes: use the shared mailbox address as the `auth.user` value.

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "support-inbox",
    "email": "support@contoso.com",
    "oauth2": {
      "provider": "AAABkTn2CRQAAAAB",
      "auth": { "user": "support@contoso.com" }
    }
  }'
```

No additional delegation configuration is needed - the application permissions grant direct access to all mailboxes.

## Cloud Environments

EmailEngine supports multiple Microsoft cloud environments. Select the appropriate cloud in the **Azure cloud environment** field when creating the OAuth2 application to use the correct authentication and API endpoints. Client credentials request the single scope `{graph-endpoint}/.default`, so the cloud decides which Graph endpoint that is.

| Cloud | Value | Use Case |
|---|---|---|
| **Azure global service** | `global` | Standard Microsoft 365 (default) |
| **GCC High** | `gcc-high` | US Government L4 |
| **DoD** | `dod` | US Department of Defense L5 |
| **Azure China** | `china` | China (operated by 21Vianet) |

The Entra ID and Microsoft Graph endpoints behind each value are listed under [Microsoft cloud environments](./outlook-365#microsoft-cloud-environments) on the delegated access page.

### Configuring Cloud Environment via API

When creating the OAuth2 application via the API, specify the `cloud` parameter:

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Outlook Application Access (GCC High)",
    "provider": "outlookService",
    "enabled": true,
    "cloud": "gcc-high",
    "clientId": "YOUR_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "authority": "YOUR_TENANT_ID"
  }'
```

`redirectUrl` is not accepted for this provider, and `baseScopes`, `extraScopes`, and `skipScopes` are ignored.

:::warning[Government Cloud Registration]
For government clouds (GCC High, DoD) and sovereign clouds (China), you must:

1. Register your Microsoft Entra application in the corresponding Azure portal for that cloud environment
2. Your organization must have a subscription in that cloud environment
3. Use the correct Azure portal URL for app registration

You cannot use an app registered in the global Azure portal for government or China cloud environments.
:::

## Account Management

### Listing Accounts

Application access accounts appear like any other OAuth2 account:

```bash
curl https://emailengine.example.com/v1/accounts \
  -H "Authorization: Bearer YOUR_TOKEN"
```

### Updating Accounts

Update account settings using the [Update Account API endpoint](/docs/api/put-v-1-account-account):

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe (Updated)"
  }'
```

### Deleting Accounts

Delete accounts using the [Delete Account API endpoint](/docs/api/delete-v-1-account-account):

```bash
curl -X DELETE https://emailengine.example.com/v1/account/user123 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

## Security Best Practices

### Client Secret Management

**Do:**

- Store client secrets in secret management systems (Azure Key Vault, AWS Secrets Manager, HashiCorp Vault)
- Rotate secrets before they expire; since v2.96.0, EmailEngine warns from 30 days ahead
- Use separate Microsoft Entra applications for different environments (dev/staging/prod)
- Monitor Microsoft Entra sign-in logs for unusual activity

**Don't:**

- Commit secrets to version control
- Share secrets via email or chat
- Use the same secret across multiple environments
- Ignore expiration warnings

### Permission Scope

**Principle of Least Privilege:**

- `Mail.ReadWrite` and `Mail.Send` are the minimum required permissions; `User.Read.All` is optional and only used for locale detection
- Review permissions periodically and remove any that are no longer needed
- Consider using separate applications for read-only and read-write access patterns
- Document why each permission is needed for compliance audits

### Monitoring

- Enable Microsoft Entra audit logs for the application
- Monitor EmailEngine account states for authentication errors
- Alert on client secret expiry, with the [`oauthSecretExpiring`](/docs/webhooks/oauthsecretexpiring) webhook or the `oauth2_secret_expiry_timestamp_seconds` [metric](/docs/advanced/monitoring#microsoft-client-secrets)
- Review the list of accessed mailboxes regularly

:::warning[Enable Field Encryption]
By default, EmailEngine stores credentials in cleartext in Redis. To protect sensitive data like client secrets, enable field encryption. See [Setting Up Encryption](/docs/deployment/encryption) for configuration instructions.
:::

## Change Notifications

Application access accounts sync through Microsoft Graph change notifications, like every account on the MS Graph API backend. EmailEngine creates a subscription per mailbox, renews it on an hourly pass, recovers notifications Microsoft reports as missed, and reports a mailbox it can no longer subscribe to as a `connectError` with the code `SubscriptionSetupError` (since v2.80.0). The two endpoints Microsoft must reach, the subscription lifetime and retry schedule, the recovery of missed notifications and the `outlookSubscription` field of the account response are described under [MS Graph API Backend](./outlook-365#ms-graph-api-backend) on the delegated access page.

:::info[Public HTTPS Required]
Microsoft validates the notification URL when the subscription is created. If your EmailEngine instance is behind a firewall or on a private network, configure a reverse proxy or a tunnel so that `{serviceUrl}/oauth/msg/notification` and `{serviceUrl}/oauth/msg/lifecycle` are reachable from Microsoft's servers, or set `notificationBaseUrl` to a public proxy domain. Until a subscription works, new mail is found only by the periodic recovery pass (every 10 minutes by default, since v2.82.1), and changes to and deletions of existing messages are not reported.
:::

## Official Microsoft Documentation

For the most up-to-date information, refer to Microsoft's official documentation:

### Client Credentials Flow

- [Microsoft identity platform and the OAuth 2.0 client credentials flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow) - Technical reference for the client credentials grant
- [Get access without a user](https://learn.microsoft.com/en-us/graph/auth-v2-service) - MS Graph guide for app-only access

### Application Permissions

- [Microsoft Graph permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference) - Complete list of available permissions
- [Understanding application-only access](https://learn.microsoft.com/en-us/graph/auth/auth-concepts#application-permissions) - Concepts guide for application vs delegated permissions

### Admin Consent

- [Grant tenant-wide admin consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent) - How to grant and manage admin consent
- [Configure admin consent workflow](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/configure-admin-consent-workflow) - Setting up approval workflows

## See Also

- [Outlook OAuth2 (delegated)](/docs/accounts/microsoft-365/outlook-365) - The interactive alternative, and when it is required
- [Shared mailboxes](/docs/accounts/microsoft-365/shared-mailboxes) - Reaching a mailbox nobody signs into
- [OAuth2 token management](/docs/accounts/oauth2-token-management) - Client secret lifetimes and what expiry costs
- [Managing accounts](/docs/accounts/managing-accounts) - Registering mailboxes once consent is granted
- [Account troubleshooting](/docs/accounts/troubleshooting) - Consent, tenant, and permission failures
