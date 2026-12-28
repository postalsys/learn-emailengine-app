---
title: Google Service Accounts
sidebar_label: Service Accounts
sidebar_position: 5
description: Connect Google Workspace mailboxes to EmailEngine with a service account and domain-wide delegation, without per-user consent, over IMAP and SMTP or the Gmail API
---

# Google Service Accounts

A service account with domain-wide delegation lets EmailEngine open any mailbox of a Google Workspace organization without asking its user to sign in. A Workspace administrator authorizes the service account's client ID for a set of scopes once; EmailEngine then signs a token request for each mailbox address and receives an access token for that user. EmailEngine stores the address and the current access token of each account, and no per-user credential.

What has to be in place:

1. **A Google Workspace organization** and a super administrator who can authorize domain-wide delegation. Personal Gmail accounts cannot be reached this way.
2. **A Google Cloud project** with a service account and a JSON key for it (or [Workload Identity Federation](#appendix-workload-identity-federation) instead of a key), and the Gmail API enabled when the application uses the Gmail API connection.
3. **Domain-wide delegation** of the service account's client ID for every scope the EmailEngine application requests.

The same **Gmail service accounts** application type also hosts [Cloud Pub/Sub applications](./gmail-pubsub), which reach no mailbox and need no delegation.

## Connections

The **Connection** card decides what the application does. It is fixed once the application is created.

| Connection | What it does | What the service account needs |
|---|---|---|
| **IMAP and SMTP** | Opens each mailbox over IMAP and sends over SMTP | Delegation of `https://mail.google.com/` |
| **Gmail API** (in the admin form since v2.82.1, through the API before that) | Opens each mailbox through the Gmail REST API | Delegation of the scopes of the chosen mail level, `gmail.modify` for **Full access**; the Gmail API enabled in the project |
| **Cloud Pub/Sub** | Runs the Pub/Sub topic that delivers change notifications to Gmail API applications | The **Pub/Sub Admin** role, no delegation. See [Gmail Pub/Sub Integration](./gmail-pubsub) |

## What EmailEngine Requests

For each mailbox, EmailEngine obtains an access token with a signed JWT; there is no refresh token and no consent screen.

| | Value |
|---|---|
| Token endpoint | `https://oauth2.googleapis.com/token`, grant type `urn:ietf:params:oauth:grant-type:jwt-bearer` |
| Assertion | `iss` is the service account (its client ID with a key, its email with Workload Identity Federation), `sub` is the mailbox address, `scope` the requested scopes, `aud` the token endpoint, valid for one hour |
| Signing | RS256 with the stored private key, or Google's IAM Credentials API (`signJwt`) with Workload Identity Federation |
| Scopes, IMAP and SMTP | `https://mail.google.com/` |
| Scopes, Gmail API | `https://www.googleapis.com/auth/gmail.modify`, or the scopes of the **Mail** level (see the [scopes reference](./gmail-api-scopes#mail-access-levels)) |
| Other scopes | The calendar, contacts and tasks scopes of the **Calendars**, **Contacts** and **Tasks** rows, and anything under **Custom**. No `openid`, `email` or `profile`: nobody signs in |
| Mail | `imap.gmail.com` port 993 and `smtp.gmail.com` port 465, both TLS, with XOAUTH2; or the Gmail API |

Google issues a token only for scopes the delegation covers, so the delegated list has to include every scope in the request.

## Step 1: Set Up the Google Cloud Project

Follow [Google Cloud Console Setup](./google-cloud-setup):

1. [Create a project](./google-cloud-setup#create-a-project), or use an existing one.
2. For the Gmail API connection, [enable](./google-cloud-setup#enable-the-apis) the **Gmail API**, and the Calendar, People or Tasks API for the features you turn on. The IMAP and SMTP connection needs no API.
3. [Create a service account](./google-cloud-setup#create-a-service-account). Mailbox access needs no project role; add **Pub/Sub Admin** only if the same service account will also run Pub/Sub.
4. [Create a JSON key](./google-cloud-setup#create-a-json-key), unless you use [Workload Identity Federation](#appendix-workload-identity-federation).
5. Note the service account's numeric client ID: the **OAuth 2 Client ID** column of the service accounts list, or `client_id` in the key file.

A setup with only service accounts does not need the Google Auth Platform or an OAuth client: delegation replaces the consent screen.

## Step 2: Authorize Domain-Wide Delegation

In the [Google Admin console](https://admin.google.com/), signed in as a super administrator:

1. Open **Security** > **Access and data control** > **API controls**.
2. Under **Domain-wide delegation**, select **Manage Domain Wide Delegation**, then **Add new**.
3. Enter the service account's numeric **Client ID** from step 1.
4. Under **OAuth scopes**, enter the scopes, separated by commas. For the IMAP and SMTP connection that is `https://mail.google.com/`. For any other set, register the application in EmailEngine first and use **Copy all** in its **Access** card, whose footer also names the client ID.
5. Select **Authorize**.

![The Add a new client ID dialog of the Google Admin console with the service account's client ID and the https://mail.google.com/ scope entered](/img/screenshots/google-cloud/21-domain-wide-delegation.png)

Google can take a while to apply a new delegation; a token request made right after it may still be refused with `unauthorized_client`. To change the scopes later, edit the entry and enter the complete list.

## Step 3: Add the Application to EmailEngine

### Option A: Admin Interface

1. Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Gmail service accounts**.
2. In the **Application** card, enter an **Application name**.
3. In the **Connection** card, select **IMAP and SMTP** or **Gmail API**.
4. Check the **Access** card. With IMAP and SMTP, **Mail** is **Full access** (`https://mail.google.com/`); with the Gmail API it offers **Full access**, **Read only**, **Read and send** and **Send only**. **Calendars**, **Contacts** and **Tasks** add their scopes when turned on. The footer counts the scopes, names the client ID to authorize them for, and offers **Copy all**. There is no **Sign-in** row, because no user signs in (before v2.98.0 the form of a new application listed `openid`, `email` and `profile` there, which do not have to be delegated).
5. In the **Credentials** card, keep the **Service account key** authentication method and select **Load from the key file...** with the JSON key. It fills in **Service account email**, **Service account client ID**, **Google Cloud project ID** and **Private key**. The authentication method is fixed once the app is created; **Attached service account** is for Cloud Pub/Sub applications only.
6. For the Gmail API connection, choose **No Pub/Sub** or **Real time with Cloud Pub/Sub** in the **Change notifications** card. When the project has no Pub/Sub application yet, **Also set up Pub/Sub with this service account** creates one named after this application on save; the service account then needs the **Pub/Sub Admin** role.
7. Select **Register app**.

![The Gmail service accounts form with the IMAP and SMTP connection, the Access card listing https://mail.google.com/ and a note to authorize it for the service account's client ID, and the Credentials card on the Service account key tab](/img/screenshots/providers/gmail-service-app-form.png)

A service account application has no **Sign-in** card and never appears on the hosted authentication form, because no user signs in to it. Service account applications are always enabled.

:::warning[Protect the private key]
Unless `EENGINE_SECRET` is set, EmailEngine stores the private key in cleartext in Redis. See [Setting Up Encryption](/docs/deployment/encryption). Once the key is stored, the downloaded file is no longer needed. To rotate the key, create a new one and load it on the application's edit form.
:::

### Select the Connection {#select-the-connection}

Pick **IMAP and SMTP** unless you need what only the Gmail API connection offers, such as the narrower mail levels. A Gmail API service account application takes Pub/Sub the same way as a [user sign-in application](./gmail-api#step-3-optional-real-time-change-notifications), with the project from its own credentials.

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Workspace service account",
    "provider": "gmailService",
    "baseScopes": "imap",
    "googleProjectId": "emailengine-gmail-425411",
    "serviceClient": "104226123456789012345",
    "serviceClientEmail": "emailengine@emailengine-gmail-425411.iam.gserviceaccount.com",
    "serviceKey": "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC...\n-----END PRIVATE KEY-----\n"
  }'
```

`serviceClient` is `client_id` of the key file, `serviceClientEmail` is `client_email`, `googleProjectId` is `project_id`, and `serviceKey` is the PEM string of `private_key`, not the whole file. `baseScopes` is `imap`, `api` or `pubsub`. For a narrower Gmail API level, add `extraScopes` and `skipScopes` as listed in the [scopes reference](./gmail-api-scopes#setting-a-mail-level-through-the-api).

**Response:**

```json
{
  "id": "AAABopdD5LkAAAAV",
  "created": true
}
```

`id` is the application ID the account examples below use, shown as **Provider ID** on the application's page.

## Step 4: Verify the Setup

**Verify setup** on the application's page (or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify)) runs the real authentication chain and reports each step as `ok`, `fail` or `skip`, with a hint for a failure. With a mailbox address of the domain in `account`, it also obtains a delegated token for that user and tests the mailbox read-only:

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2/AAABopdD5LkAAAAV/verify" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"account": "user@example.com"}'
```

| Step | What it checks |
|---|---|
| **Configuration** | The stored credentials are complete and well-formed |
| **Sign assertion with service key** | The private key signs the JWT (with Workload Identity Federation, the subject token, STS and `signJwt` steps instead) |
| **Domain-wide delegation token** | Google issues a token for the mailbox address: the delegation exists and covers the scopes |
| **Mailbox access (IMAP)** or **Gmail API access** | A read-only IMAP login, or a Gmail API profile request. `"testConnection": false` skips it |

Without `account` the last two steps are skipped. The verifier never changes a mailbox or sends mail.

## Step 5: Add Accounts

### Option A: Admin Interface

The page of an IMAP and SMTP or Gmail API service account application has an **Add account** button (since v2.68.0). It asks for the **Full name**, the **Email address** and an optional **Account ID**, and registers the account directly. Leave the ID blank to have one generated; an existing ID updates that account. Cloud Pub/Sub applications reach no mailbox and have no such button.

![The page of a registered Gmail service account application with the Add account button, and the Access and scopes card naming the client ID to authorize](/img/screenshots/providers/gmail-service-app-page.png)

![The Add an account dialog with the Full name, Email address and optional Account ID fields](/img/screenshots/providers/gmail-service-add-account.png)

The **Adding accounts** card on the same page shows the equivalent API request with the application's ID filled in.

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "jane",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "oauth2": {
      "provider": "AAABopdD5LkAAAAV",
      "auth": {
        "user": "jane@example.com"
      }
    }
  }'
```

`oauth2.auth.user` is the mailbox to impersonate; no tokens or passwords are sent. **Response:**

```json
{
  "account": "jane",
  "state": "new"
}
```

Repeat the request for every mailbox; all accounts use the same application. See [`POST /v1/account`](/docs/api/post-v-1-account).

### Check the Account

```bash
curl "https://emailengine.example.com/v1/account/jane" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Expected response** (shortened):

```json
{
  "account": "jane",
  "email": "jane@example.com",
  "state": "connected",
  "type": "gmailService",
  "app": "AAABopdD5LkAAAAV",
  "baseScopes": "imap"
}
```

`state` becomes `connected` once EmailEngine has logged in over IMAP or reached the Gmail API. In the accounts list of the admin interface such accounts show **Gmail service accounts** as their provider.

## Token Management

EmailEngine requests a new delegated token with a fresh assertion whenever the current one is about to expire; there is no refresh token to store or rotate. [`GET /v1/account/{account}/oauth-token`](/docs/api/get-v-1-account-account-oauthtoken) returns the current token once enabled under **Configuration** > **Security**.

### Deleting Accounts and Revoking Access

An account of a service account application holds no per-user grant, so there is nothing to revoke for it. Deleting it with `revoke=true` or `revoke=required` answers `revocation.reason: "ServiceAccount"` and deletes the account in both cases:

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/jane?revoke=required" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": "jane",
  "deleted": true,
  "revocation": {
    "attempted": false,
    "revoked": false,
    "reason": "ServiceAccount"
  }
}
```

To end EmailEngine's access, remove the delegation entry in the Admin console or delete the service account's key; that cuts off every mailbox of the application at once. See [Deleting accounts](/docs/accounts/managing-accounts#deleting-accounts).

### Recovering a Switched-Off Account

When the delegation is removed or the key is deleted, every account of the application fails authentication. A token endpoint answer of 408, 429 or 5xx is not counted: the attempt is retried and no `authenticationError` is sent (since v2.80.0). After the failures have run for longer than [`EENGINE_MAX_IMAP_AUTH_FAILURE_TIME`](/docs/configuration/environment-variables#max-imap-auth-failure-time) (three days by default), EmailEngine switches the account off: it reports the `unset` state with a non-null `authFailureDisabledAt`, and a reconnect request returns `{"reconnect": false}`.

Once the delegation or key is fixed, bring the account back with **Resume syncing** on its page, or by registering it again with `POST /v1/account` under the same account ID, which lifts the switch and reconnects (since v2.79.4). See [Accounts switched off after authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures).

## Troubleshooting

Problems with the application are shown on its page as a **Failing** badge with the message below; **Verify setup** reports the same causes per step.

| Symptom | Cause | Fix |
|---|---|---|
| "The client is not authorized to retrieve access tokens" (`UNAUTHORIZED_CLIENT`); Google answered `unauthorized_client` | No domain-wide delegation for the service account's client ID, a delegation that does not cover every requested scope, or one Google has not applied yet | Authorize the client ID with every scope of the Access card ([step 2](#step-2-authorize-domain-wide-delegation)), then wait and verify again |
| "The OAuth Client Email provided is invalid" (`INVALID_CLIENT_EMAIL`); Google answered `invalid_request`, "Invalid principal" | The service account email or client ID does not match the key | Load the key file again, or correct **Service account email** and **Service account client ID** |
| **Domain-wide delegation token** fails for one address while others work | The address is not a user of the Workspace domain | Check that the address exists as a user in the domain |
| **Mailbox access (IMAP)** fails after a token was obtained | IMAP access is turned off for the user or the organization in the Admin console | Turn on IMAP access in the Admin console (**Apps** > **Gmail** > end-user access), or use the Gmail API connection |
| "Please enable the Gmail API..." (`GMAIL_API_NOT_ENABLED`) | A Gmail API connection in a project without the Gmail API | [Enable the Gmail API](./google-cloud-setup#enable-the-apis) |
| "The current OAuth2 permission scopes are not sufficient" (`INSUFFICIENT_AUTH_SCOPES`) | The Gmail API refused an operation the delegated scopes do not cover | Delegate the scopes of a level that allows it, and set that level |
| No **Add account** button on the application's page | It is a Cloud Pub/Sub application | Create a second application with the IMAP and SMTP or Gmail API connection |
| Every account of the application ends in `authenticationError` at once | The delegation was removed, or the key was deleted or disabled | Restore the delegation, or load a new key; then [resume the accounts](#recovering-a-switched-off-account) if they were switched off |

For Workload Identity Federation errors (`EExternalAccountConfig`, `ESubjectTokenRead`, `ESTSExchange`, `ESignJwt`, `EServiceAccountMismatch`), see the [appendix](#wif-troubleshooting).

## Appendix: Workload Identity Federation {#appendix-workload-identity-federation}

Workload Identity Federation (WIF) lets EmailEngine sign as a Google service account without a stored key. The workload EmailEngine runs on (a GKE pod, an EKS pod, a VM with a managed identity, or any OIDC source) presents a short-lived token, Google's Security Token Service exchanges it for a federated token, and EmailEngine asks the IAM Credentials API to sign the JWT assertion. The rest of the flow, the delegation included, is the same as with a key; only the signing step changes.

It applies when EmailEngine runs where a credential Google trusts exists: GKE with Workload Identity, Amazon EKS with IAM Roles for Service Accounts projecting a token, AKS with workload identity, self-managed Kubernetes with a projected service account token, or any OIDC provider that serves tokens over HTTP. On a plain VM without such an identity, use a key.

### Enable the APIs

Enable the **Security Token Service API** (`sts.googleapis.com`) and the **IAM Service Account Credentials API** (`iamcredentials.googleapis.com`) in the project:

```bash
gcloud services enable sts.googleapis.com iamcredentials.googleapis.com --project=PROJECT_ID
```

### Create a Workload Identity Pool and Provider

Create a pool and an OIDC provider that trusts the issuer of the environment EmailEngine runs in (for GKE the cluster's OIDC issuer URL, for EKS the cluster's OIDC provider URL):

```bash
gcloud iam workload-identity-pools create POOL_ID \
  --project=PROJECT_ID \
  --location=global \
  --display-name="EmailEngine WIF pool"

gcloud iam workload-identity-pools providers create-oidc PROVIDER_ID \
  --project=PROJECT_ID \
  --location=global \
  --workload-identity-pool=POOL_ID \
  --issuer-uri="https://ISSUER_OF_YOUR_WORKLOAD" \
  --attribute-mapping="google.subject=assertion.sub"
```

`google.subject=assertion.sub` maps the `sub` claim of the workload's token to the federated principal the binding below names. Add `--attribute-condition` to restrict which workload identities the pool accepts. The binding and the credential configuration need the project number, not the ID:

```bash
gcloud projects describe PROJECT_ID --format="value(projectNumber)"
```

### Grant the Pool Access to the Service Account

EmailEngine calls `signJwt` as the federated pool principal, without impersonating the service account first, so that principal needs **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`) on the service account:

```bash
gcloud iam service-accounts add-iam-policy-binding GSA_EMAIL \
  --project=PROJECT_ID \
  --role=roles/iam.serviceAccountTokenCreator \
  --member="principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/*"
```

`principalSet://.../*` grants every identity of the pool; a `principal://.../subject/SUBJECT_VALUE` member grants one.

:::danger[Workload Identity User is not enough]
`roles/iam.workloadIdentityUser`, which Google's own "Grant access" helper suggests, permits `generateAccessToken` but not `signJwt`. Token acquisition then fails with a 403 on `signJwt` (`ESignJwt`). Do not grant the service account the role on itself either: the pool principal is the caller.
:::

### Generate the Credential Configuration

```bash
gcloud iam workload-identity-pools create-cred-config \
  projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID \
  --service-account=GSA_EMAIL \
  --credential-source-file=/var/run/secrets/tokens/gcp-ksa/token \
  --output-file=external-account.json
```

The result, for a token read from a file:

```json
{
  "type": "external_account",
  "audience": "//iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID",
  "subject_token_type": "urn:ietf:params:oauth:token-type:jwt",
  "token_url": "https://sts.googleapis.com/v1/token",
  "service_account_impersonation_url": "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/GSA_EMAIL:generateAccessToken",
  "credential_source": {
    "file": "/var/run/secrets/tokens/gcp-ksa/token",
    "format": { "type": "text" }
  }
}
```

For a token served over HTTP, `credential_source` names a `url` instead, with optional `headers` and a `format` of `{"type": "json", "subject_token_field_name": "access_token"}`. EmailEngine supports the `file` and `url` sources; the `executable` and AWS `aws4_request` sources are not implemented, so on EKS use the projected token file.

On GKE, the pod mounts the projected token at the path in `credential_source.file`:

```yaml
spec:
  serviceAccountName: KSA_NAME
  containers:
    - name: emailengine
      volumeMounts:
        - name: gcp-ksa
          mountPath: /var/run/secrets/tokens/gcp-ksa
          readOnly: true
  volumes:
    - name: gcp-ksa
      projected:
        sources:
          - serviceAccountToken:
              path: token
              audience: https://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID
              expirationSeconds: 3600
```

The kubelet rotates the token before it expires; EmailEngine reads the file again whenever it needs a new federated token.

### Configure EmailEngine

1. Create a **Gmail service accounts** application and choose its connection as in [step 3](#step-3-add-the-application-to-emailengine).
2. In the **Credentials** card, choose the **Workload Identity Federation** tab.
3. Select **Load from the configuration file...** with `external-account.json`, or paste it into **External account configuration**. Loading fills in **Service account email** from the impersonation URL.
4. Fill in **Service account client ID** (needed for delegation) and **Google Cloud project ID**.
5. Select **Register app**.

![The Credentials card on the Workload Identity Federation tab, with the Load from the configuration file button, the service account email, client ID and project ID fields, and the External account configuration box](/img/screenshots/providers/gmail-service-wif-credentials.png)

Through the API, send `"authMethod": "externalAccount"` and the file's JSON as the `externalAccount` string instead of `serviceKey`. EmailEngine validates the configuration on save: it has to be JSON with `"type": "external_account"`, carry `audience`, `subject_token_type`, `token_url` and `service_account_impersonation_url`, and `token_url` has to point at Google's STS endpoint.

The **Service account email** has to be the service account of `service_account_impersonation_url`, because EmailEngine issues the assertion as that account. When they differ, EmailEngine reports `EServiceAccountMismatch` on first use (the verifier or the first token request) rather than letting Google answer with an opaque `invalid_grant`.

### Verify

**Verify setup** runs, for a federated application: **Configuration**, **Read OIDC subject token**, **STS token exchange**, **Sign assertion (signJwt)**, then, with an `account`, **Domain-wide delegation token** and the mailbox step. The signing step is the one that catches a missing Token Creator binding.

### WIF Troubleshooting {#wif-troubleshooting}

| Error code | Cause | Fix |
|---|---|---|
| `EExternalAccountConfig` | The stored JSON is malformed, has the wrong `type`, or uses an unsupported credential source | Generate the configuration again, with a `file` or `url` credential source |
| `EServiceAccountMismatch` | **Service account email** differs from the service account in the configuration's impersonation URL | Set the email to the impersonated service account |
| `ESubjectTokenRead` | The subject token could not be read: file missing, URL unreachable, empty answer | Check that the projected token is mounted at the configured path, or that the URL answers with the headers set |
| `ESTSExchange` | Google STS refused the exchange | Check the `audience`, that the workload's issuer matches the provider's `issuer-uri`, and that the pool and provider are enabled. The log carries Google's `error_description` |
| `ESignJwt` | The `signJwt` call failed | A 403 means the pool principal lacks **Service Account Token Creator** on the service account. A 429 means rate limiting |
| `unauthorized_client` at the final token request | Delegation is missing, exactly as with a key | Authorize the client ID ([step 2](#step-2-authorize-domain-wide-delegation)) |

The authentication method (key, federation or attached service account) is fixed once the application is created; to switch, create a new application.

## Google Documentation

- [Control API access with domain-wide delegation](https://support.google.com/a/answer/162106)
- [Domain-wide delegation best practices](https://support.google.com/a/answer/14437356)
- [Best practices for using service accounts](https://cloud.google.com/iam/docs/best-practices-service-accounts)
- [Workload Identity Federation](https://cloud.google.com/iam/docs/workload-identity-federation)
- [OAuth 2.0 mechanism for IMAP and SMTP (XOAUTH2)](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol)

## See Also

- [Google Cloud Console Setup](./google-cloud-setup) - the service account and its key
- [Gmail API Scopes Reference](./gmail-api-scopes) - the scopes to delegate for each mail level
- [Google Verification and Security Assessment](./google-verification) - what applies when you serve other organizations
- [Gmail Pub/Sub Integration](./gmail-pubsub) - change notifications, which a service account also runs
- [Gmail over IMAP and SMTP](./gmail-imap) - user sign-in instead of delegation
- [Managing Accounts](/docs/accounts/managing-accounts) - deleting accounts and the revocation outcome
