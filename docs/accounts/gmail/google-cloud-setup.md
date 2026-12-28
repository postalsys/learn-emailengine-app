---
title: Google Cloud Console Setup for Gmail
sidebar_label: Google Cloud Console Setup
sidebar_position: 6
description: The Google Cloud console steps every Gmail setup in EmailEngine shares - the project, the APIs, the Google Auth Platform, the OAuth client and the service account
---

# Google Cloud Console Setup for Gmail

Every way EmailEngine reaches Gmail starts in the [Google Cloud console](https://console.cloud.google.com/). This page holds those console steps once; the setup guides link to the sections they need and say which values to use.

| Setup | Sections of this page it uses |
|---|---|
| [Gmail over IMAP and SMTP](./gmail-imap) | [Project](#create-a-project), [APIs](#enable-the-apis) (Gmail API), [Google Auth Platform](#configure-the-google-auth-platform), [Data Access](#add-the-scopes-on-the-data-access-page), [OAuth client](#create-the-oauth-client) |
| [Gmail API](./gmail-api) | The same, with the scopes of the chosen mail level |
| [Gmail Pub/Sub](./gmail-pubsub) | [APIs](#enable-the-apis) (Cloud Pub/Sub API), [Service account](#create-a-service-account) with the Pub/Sub Admin role, [JSON key](#create-a-json-key) |
| [Google service accounts](./google-service-accounts) | [Project](#create-a-project), [APIs](#enable-the-apis), [Service account](#create-a-service-account), [JSON key](#create-a-json-key) |

:::caution[The console changes]
The screenshots were taken in December 2026 with placeholder values. Google moves console pages from time to time; the page and button names below are the ones to look for.
:::

## Create a Project

1. Open the project menu in the top bar of the console.

   ![The Google Cloud project menu with the New project button](/img/screenshots/google-cloud/01-project-picker.png)

2. Select **New project** and give the project a name, for example "EmailEngine Gmail".

   ![The New Project page with the project name field](/img/screenshots/google-cloud/02-new-project.png)

3. Wait for the notification that the project was created, then select the project in the project menu.

   ![The notification that the new project was created](/img/screenshots/google-cloud/03-project-created.png)

The project ID shown in the project menu (for example `emailengine-gmail-425411`) is the **Google Cloud project ID** EmailEngine asks for. It is also the `project_id` of every credentials file you download from the project.

## Enable the APIs

Open **APIs & Services** > **Enabled APIs & services**, select **Enable APIs and services**, search for each API the setup needs and select **Enable**.

![The Gmail API in the API Library, with the Enable button](/img/screenshots/google-cloud/04-gmail-api.png)

| API | Needed for |
|---|---|
| **Gmail API** | Every application with the **Gmail API** connection. For an **IMAP and SMTP** application it is what makes the Gmail scopes, `https://mail.google.com/` included, selectable on the Data Access page |
| **Cloud Pub/Sub API** | A Cloud Pub/Sub application, for [real-time change notifications](./gmail-pubsub) |
| **Google Calendar API**, **People API**, **Google Tasks API** | The **Calendars**, **Contacts** and **Tasks** rows of the Access card, when turned on. See [Calendars, contacts and tasks](/docs/calendars-contacts) |
| **Security Token Service API**, **IAM Service Account Credentials API** | A service account that signs in with [Workload Identity Federation](./google-service-accounts#appendix-workload-identity-federation) |

![The Cloud Pub/Sub API in the API Library, with the Enable button](/img/screenshots/google-cloud/05-pubsub-api.png)

The **Access** card of the EmailEngine app form names the APIs the chosen access needs, so you can check the list against it after registering the application.

## Configure the Google Auth Platform

The Google Auth Platform (formerly the "OAuth consent screen") holds what users see when they sign in. A setup with only service accounts does not need it.

1. Open **APIs & Services** > **OAuth consent screen**, which opens the Google Auth Platform. In a project where it is not configured yet, select **Get started**.

   ![The Google Auth Platform overview of a project where it is not configured yet](/img/screenshots/google-cloud/06-auth-platform-get-started.png)

2. Under **App Information**, enter the **App name** users see on the consent screen and a **User support email**.

   ![App Information with the app name and the user support email](/img/screenshots/google-cloud/07-app-information.png)

3. Under **Audience**, choose who can sign in (see the table below).

   ![The Audience step with the Internal and External choices](/img/screenshots/google-cloud/08-audience.png)

4. Under **Contact Information**, enter the address Google notifies about changes to the project, then accept the user data policy under **Finish** and select **Create**.

   ![The Contact Information step with an email address filled in](/img/screenshots/google-cloud/09-contact-information.png)

| Audience | Who can sign in | Verification |
|---|---|---|
| **Internal** | Only accounts of your Google Workspace organization. Offered only in a project that belongs to one | None |
| **External**, testing | Only the test users listed on the **Audience** page, up to 100. Refresh tokens expire after 7 days, so accounts stop syncing a week after they sign in | None |
| **External**, in production | Any Google account | Google's app verification. A restricted scope (every Gmail scope that reads mail) adds a security assessment; see [Google Verification](./google-verification) |

The choice can be changed later on the **Audience** page, which also lists the test users and the publishing status. The home page, logo and other branding details are on the **Branding** page.

## Add the Scopes on the Data Access Page

Google shows on the consent screen only the scopes listed on the **Data Access** page, and a project that has to pass verification is verified for exactly those.

1. Register the application in EmailEngine first, or open its form: the **Access** card lists every scope it requests, and **Copy all** copies them.
2. In the Google Auth Platform, open **Data Access** and select **Add or remove scopes**.
3. Filter for each scope and select it, or paste the copied list into **Manually add scopes** and select **Add to table**. Only scopes of enabled APIs are listed in the table.

   ![The Update selected scopes panel with gmail.modify selected and the Manually add scopes box](/img/screenshots/google-cloud/10-add-gmail-modify-scope.png)

4. Select **Update**, then **Save**.

   ![The Data Access page after saving, with the calendar, contacts and tasks scopes under sensitive scopes and https://mail.google.com/ and gmail.modify under restricted scopes](/img/screenshots/google-cloud/11-data-access-saved.png)

`openid`, `email` and `profile`, which EmailEngine adds to every user sign-in, are non-sensitive and appear as `userinfo.email` and `userinfo.profile` on this page.

## Create the OAuth Client

Users sign in through an OAuth client of the **Web application** type.

1. Open **Clients** in the Google Auth Platform and select **Create client**.

   ![The Clients page of the Google Auth Platform](/img/screenshots/google-cloud/12-clients.png)

2. Set **Application type** to **Web application** and give the client a name.

   ![Creating a client with the Web application type](/img/screenshots/google-cloud/13-create-client.png)

3. Under **Authorized redirect URIs**, add the redirect URL of your EmailEngine instance: its public address with the path `/oauth`, for example `https://emailengine.example.com/oauth`. Add one URI per instance if the same client serves several (development, staging, production). **Authorized JavaScript origins** are not used by EmailEngine, whose sign-in runs on the server.

   ![The Create OAuth client ID page with the Web application type, JavaScript origins for 127.0.0.1:3000 and emailengine.example.com, and the matching redirect URIs ending in /oauth](/img/screenshots/google-cloud/14-client-uris.png)

4. Select **Create**. The dialog that follows shows the client ID and secret; select **Download JSON**. Google notes that a new or changed client can take from 5 minutes to a few hours to take effect.

   ![The dialog for the created client with the Download JSON button](/img/screenshots/google-cloud/15-client-created.png)

The downloaded file is named `client_secret_<client id>.json`. **Load from the client JSON file...** in the **Credentials** card of the EmailEngine app form reads three values from its `web` object:

| File field | EmailEngine field | API field |
|---|---|---|
| `web.client_id` | **Client ID** | `clientId` |
| `web.client_secret` | **Client secret** | `clientSecret` |
| `web.project_id` | **Google Cloud project ID** (Change notifications card, Gmail API only) | `googleProjectId` |

The redirect URL in EmailEngine has to match one of the authorized redirect URIs exactly, scheme and trailing path included. EmailEngine fills it in from the **Service URL** setting, and warns when the loaded file does not list it.

## Create a Service Account

A service account is needed for a [Cloud Pub/Sub application](./gmail-pubsub) and for [domain-wide delegation](./google-service-accounts).

1. Open **IAM & Admin** > **Service accounts** and select **Create service account**.

   ![The Service accounts page of IAM and Admin with the Create service account button](/img/screenshots/google-cloud/16-service-accounts.png)

2. Enter a **Service account name**; the **Service account ID** and the email address are derived from it. Select **Create and continue**.

   ![The Create service account step with the name, ID and resulting email address](/img/screenshots/google-cloud/17-create-service-account.png)

3. Under **Permissions**, choose the role:
   - For a Cloud Pub/Sub application, **Pub/Sub Admin**, or a custom role with the [permissions EmailEngine uses](./gmail-pubsub#required-google-cloud-permissions).
   - For mailbox access through domain-wide delegation, no role. Mailbox access comes from the delegation in the Workspace admin console, not from a project role.

   ![The Permissions step with the Pub/Sub Admin role selected](/img/screenshots/google-cloud/18-service-account-role.png)

4. Select **Done**.

The **OAuth 2 Client ID** column of the service accounts list shows the numeric client ID that [domain-wide delegation](./google-service-accounts#step-2-authorize-domain-wide-delegation) is granted to.

## Create a JSON Key

A service account that signs in with a key needs a JSON key file. Skip this for [Workload Identity Federation](./google-service-accounts#appendix-workload-identity-federation) and for the [attached service account](./gmail-pubsub#attached-service-account-google-cloud).

1. Open the service account, then the **Keys** tab, and select **Add key** > **Create new key**.

   ![The Keys tab of a service account with the Add key menu open](/img/screenshots/google-cloud/19-add-key-menu.png)

2. Choose **JSON** and select **Create**. The browser downloads the key file; Google keeps no copy of the private key.

   ![The Create private key dialog with the JSON key type selected](/img/screenshots/google-cloud/20-create-json-key.png)

**Load from the key file...** in the **Credentials** card of the EmailEngine app form reads the file, which must have `"type": "service_account"`:

| File field | EmailEngine field | API field |
|---|---|---|
| `client_email` | **Service account email** | `serviceClientEmail` |
| `client_id` | **Service account client ID** | `serviceClient` |
| `project_id` | **Google Cloud project ID** | `googleProjectId` |
| `private_key` | **Private key** | `serviceKey` (the PEM string, not the whole file) |

:::warning[Keep the key file secret]
A key file of a service account with domain-wide delegation opens every delegated mailbox of the organization. Do not commit it to version control. EmailEngine stores the private key encrypted only when [field encryption](/docs/deployment/encryption) is set up; once the key is stored, delete the downloaded file. Rotate a key by creating a new one and loading it on the application's edit form.
:::

## See Also

- [Gmail over IMAP and SMTP](./gmail-imap) - the user sign-in setup that uses the OAuth client
- [Gmail API](./gmail-api) - the same with the Gmail API connection
- [Gmail Pub/Sub](./gmail-pubsub) - the service account that delivers change notifications
- [Google service accounts](./google-service-accounts) - domain-wide delegation for Workspace mailboxes
- [Google Verification and Security Assessment](./google-verification) - when Google reviews the application, and what it asks for
