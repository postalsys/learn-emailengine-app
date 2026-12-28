---
title: Gmail API Scopes Reference
sidebar_label: API Scopes Reference
sidebar_position: 3
description: Which Gmail OAuth2 scopes EmailEngine requests for each mail access level, what each level allows, how Google classifies it, and how to set it in the admin interface or the API
---

# Gmail API Scopes Reference

The mail scopes an application requests decide what EmailEngine can do with the mailboxes it connects, and which [Google verification](https://support.google.com/cloud/answer/13463073) the application has to pass before any Google account can sign in. Google expects an application to request [only the scopes it needs](https://developers.google.com/identity/protocols/oauth2/scopes).

This page lists the scope sets EmailEngine supports, what each allows, and how to choose one. Setting up the application itself is covered by [Gmail over IMAP and SMTP](./gmail-imap) and [Gmail API](./gmail-api).

## Mail Access Levels

An application with the **IMAP and SMTP** connection always has full access. An application with the **Gmail API** connection has one of four **Mail** levels:

| Connection and mail level | Scopes requested | [Google classification](#googles-scope-classifications) |
|---|---|---|
| IMAP and SMTP | `https://mail.google.com/` | Restricted |
| Gmail API, **Full access** | `gmail.modify` | Restricted |
| Gmail API, **Read and send** | `gmail.readonly`, `gmail.send`, `gmail.labels` | Restricted |
| Gmail API, **Read only** | `gmail.readonly`, `gmail.labels` | Restricted |
| Gmail API, **Send only** | `gmail.send` | Sensitive |

The `gmail.` names on this page are short for `https://www.googleapis.com/auth/gmail.`.

What each allows:

| | IMAP and SMTP | Full access | Read and send | Read only | Send only |
|---|---|---|---|---|---|
| List and read messages | Yes | Yes | Yes | Yes | No |
| Send messages | Yes | Yes | Yes | No | Yes |
| Reply and forward with `reference` | Yes | Yes | Yes | No | No |
| Change flags and labels, move messages | Yes | Yes | No | No | No |
| Move messages to Trash | Yes | Yes | No | No | No |
| Delete messages permanently | Yes | No | No | No | No |
| List, create, rename and delete labels | Yes | Yes | Yes | Yes | No |
| Webhooks for new and changed messages | Yes | Yes | Yes | Yes | No |

An IMAP and SMTP account learns about changes over IMAP IDLE. A Gmail API account learns about them through [Cloud Pub/Sub](./gmail-pubsub), or by polling about every 10 minutes without it.

Where a level answers "No", Gmail refuses the request for insufficient authentication scopes, and the EmailEngine API call fails. For **Read and send** and **Read only** that includes `PUT /v1/account/{account}/message/{message}` (flags and labels), `PUT /v1/account/{account}/message/{message}/move` and `DELETE /v1/account/{account}/message/{message}`. **Send only** accounts behave differently in several more ways, listed under [Send-only accounts](#send-only-accounts).

How to choose:

- **IMAP and SMTP** when you need permanent deletion, raw SMTP features such as a custom envelope sender, the [IMAP proxy](/docs/receiving/imap-proxy-server), or no Cloud Pub/Sub setup, and can justify the full scope to Google.
- **Full access** for everything the Gmail API connection offers.
- **Read and send** or **Read only** when verification requires narrower scopes than `gmail.modify` and the application does not organize mail.
- **Send only** for transactional sending, and the only set outside the Restricted tier.

## Google's Scope Classifications

Google classifies scopes into three tiers, and an application is classified by its most demanding scope:

| Classification | Verification for an External app in production | Gmail scopes in the tier |
|---|---|---|
| **Restricted** | App verification with a security assessment (CASA) | `https://mail.google.com/`, `gmail.modify`, `gmail.readonly`, `gmail.compose`, `gmail.metadata` |
| **Sensitive** | App verification, no security assessment | `gmail.send` |
| **Non-sensitive** | None | `gmail.labels` |

An **Internal** app (Google Workspace only) and an External app in testing need no verification at any tier. [Google Verification and Security Assessment](./google-verification) goes through every case, and what the review asks for. The calendar, contacts and tasks scopes that the **Calendars**, **Contacts** and **Tasks** rows add are sensitive.

## How EmailEngine Builds the Scope List

Three application fields decide the mail scopes:

| Field | Purpose | Admin interface |
|---|---|---|
| `baseScopes` | The default scope: `imap` gives `https://mail.google.com/`, `api` gives `gmail.modify` | The **Connection** card |
| `extraScopes` | Scopes requested on top of the default | The **Mail** level and the **Custom** row of the **Access** card |
| `skipScopes` | Default scopes not requested. Written in full or as the part after `https://www.googleapis.com/auth/`, so `gmail.modify` matches | The **Mail** level and the **Left out** row of the **Access** card |

EmailEngine starts from the default, adds the extra scopes that are not already in the list, and removes the skipped ones. It then appends the calendar, contacts and tasks scopes of the `calendarAccess`, `contactsAccess` and `tasksAccess` fields (`none`, `read` or `write`; see [Calendars, contacts and tasks](/docs/calendars-contacts)), and, for a user sign-in, `openid`, `email` and `profile`. Service account applications do not get the OpenID scopes.

### Mail Levels in the Admin Interface

The **Access** card of the app form has one row per thing the application can reach, with its level and the exact scopes the level requests. With the **Gmail API** connection the **Mail** row offers **Full access**, **Read only**, **Read and send** and **Send only** (since v2.94.0; earlier versions had **Scope preset** buttons in a **Base scope** card that filled the same lists). With **IMAP and SMTP** it is always **Full access**, because IMAP has no finer levels.

A level is not stored as such. EmailEngine stores the `extraScopes` and `skipScopes` it stands for and reads the level of a stored application back from them; lists that match no level show as **Custom**. Switching levels drops the previous level's scopes and keeps any other scopes typed into **Custom** and **Left out**, such as a Google Drive scope.

The card's footer counts the scopes, offers **Copy all** for the Data Access page of the Google Auth Platform (or the domain-wide delegation of a service account), and names the Google APIs to enable.

### Setting a Mail Level Through the API

[`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2) and [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app) take the lists directly. Each level is:

| Mail level | `extraScopes` | `skipScopes` |
|---|---|---|
| **Full access** | none | none |
| **Read and send** | `gmail.readonly`, `gmail.send`, `gmail.labels` | `gmail.modify` |
| **Read only** | `gmail.readonly`, `gmail.labels` | `gmail.modify` |
| **Send only** | `gmail.send` | `gmail.modify` |

Leaving `gmail.modify` out of `skipScopes` requests it alongside the narrower scopes, which defeats the purpose. For example, a **Read and send** application:

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail API - Read and send",
    "provider": "gmail",
    "enabled": true,
    "baseScopes": "api",
    "clientId": "YOUR_CLIENT_ID.apps.googleusercontent.com",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "redirectUrl": "https://emailengine.example.com/oauth",
    "extraScopes": [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.labels"
    ],
    "skipScopes": ["https://www.googleapis.com/auth/gmail.modify"]
  }'
```

To change the level of an existing application, send the two lists with `PUT /v1/oauth2/{app}`:

```bash
curl -X PUT "https://emailengine.example.com/v1/oauth2/AAABkQwXd2kAAAAC" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "extraScopes": [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.labels"
    ],
    "skipScopes": ["https://www.googleapis.com/auth/gmail.modify"]
  }'
```

:::warning[Scope changes need a new sign-in]
A changed scope list applies to new sign-ins only. Every existing account keeps the scopes it was granted until its user signs in again, for example through a new [authentication link](/docs/accounts/hosted-authentication) for the same account ID. Add the new scopes on the Data Access page first.
:::

## How EmailEngine Classifies an Account

EmailEngine stores the scopes Google actually granted with the account and reads them on every initialization, so what an account can do follows its grant, not the application's current settings. An account has read access when its granted scopes include `gmail.modify`, `gmail.readonly` or `https://mail.google.com/`, and send access when they include `gmail.send`. An account with send access and no read access runs in send-only mode.

`gmail.labels` is not a read scope. Before v2.82.0 it counted as one, so an application granted `gmail.send` and `gmail.labels` was treated as a full-access account: EmailEngine armed a Pub/Sub watch, Google refused it with a 403, and the account ended in `authenticationError` instead of running send-only.

## Send-Only Accounts

A send-only account reports `sendOnly: true` in [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account), and its page in the admin interface shows a **Send-only** badge. EmailEngine:

- registers no Gmail watch, does not track history and does not poll, so no `messageNew`, `messageUpdated` or similar webhooks are sent;
- reads the account's address from the ID token, or from Google's user info endpoint (`/oauth2/v2/userinfo`), which works with the OpenID scopes, instead of the Gmail profile endpoint;
- reports the Message-ID of the submitted message after sending, not the one Gmail assigned, because reading it back needs read access. A bounce Gmail reports against its own Message-ID therefore cannot be matched to the sent message;
- refuses `reference.action` (reply and forward) on the submit API with `400` and code `ReferenceNotSupported`, since it cannot read the referenced message.

## Gmail API Endpoint Scope Requirements

The Gmail API endpoints EmailEngine uses, and the scopes of which Google accepts any one (source: [Gmail API reference](https://developers.google.com/gmail/api/reference/rest)):

| Gmail API endpoint | Accepted scopes |
|---|---|
| `messages.list`, `messages.get` | `https://mail.google.com/`, `gmail.modify`, `gmail.readonly` |
| `messages.send` | `https://mail.google.com/`, `gmail.modify`, `gmail.send` |
| `messages.modify`, `messages.batchModify`, `messages.trash` | `https://mail.google.com/`, `gmail.modify` |
| `labels.list`, `labels.get` | `https://mail.google.com/`, `gmail.modify`, `gmail.readonly`, `gmail.labels` |
| `labels.create`, `labels.patch`, `labels.delete` | `https://mail.google.com/`, `gmail.modify`, `gmail.labels` |
| `users.watch` (Pub/Sub) | `https://mail.google.com/`, `gmail.modify`, `gmail.readonly` |

Permanent deletion (`messages.delete`) takes `https://mail.google.com/` only. EmailEngine does not use it: on a Gmail API account, `DELETE /v1/account/{account}/message/{message}` moves the message to Trash.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "The current OAuth2 permission scopes are not sufficient" on the app page (`INSUFFICIENT_AUTH_SCOPES`) | An operation the account's granted scopes do not cover, for example a move on a **Read only** account | Use the operations the level allows, or change the level and have the user sign in again |
| An account still behaves as before after the level changed | Accounts keep the scopes they were granted | Have the user sign in again |
| The consent screen does not offer a scope | The scope is missing from the Data Access page, or its API is not enabled in the project | Add it on [Data Access](./google-cloud-setup#add-the-scopes-on-the-data-access-page) and enable the API |
| An account granted `gmail.send` and `gmail.labels` ends in `authenticationError` with a refused watch | Versions before v2.82.0 counted `gmail.labels` as read access | Upgrade |

## See Also

- [Setting Up Gmail API](./gmail-api) - the Gmail API connection, step by step
- [Gmail over IMAP and SMTP](./gmail-imap) - the IMAP and SMTP connection
- [Gmail Pub/Sub Integration](./gmail-pubsub) - real-time change notifications
- [Google Verification and Security Assessment](./google-verification) - which deployments need the review
- [Google Service Accounts](./google-service-accounts) - the same scopes granted through domain-wide delegation
- [OAuth2 Token Management](/docs/accounts/oauth2-token-management) - using the stored tokens with other Google APIs
