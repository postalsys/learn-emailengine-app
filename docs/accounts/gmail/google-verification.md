---
title: Google Verification and Security Assessment
sidebar_label: Google Verification
sidebar_position: 7
description: When an EmailEngine deployment needs Google's OAuth app verification and the yearly security assessment, and which setups connect Gmail mailboxes without them
keywords:
  - Google OAuth verification
  - CASA security assessment
  - Gmail restricted scopes
  - unverified app screen
  - Gmail API verification
---

# Google Verification and Security Assessment

Google reviews an OAuth2 application before the public can use it to give away access to a mailbox. With EmailEngine, the application is yours: you register it in your own Google Cloud project, so the review is about your product and your servers. EmailEngine has no verified application that you could use instead, and running it on your own servers does not by itself exempt you.

Many deployments need no review at all. What decides is who owns the mailboxes and which [scopes](./gmail-api-scopes) the application requests.

:::info[About the Google rules on this page]
Every statement about Google describes its public documentation as read on 28 December 2026, linked where it is used. Google changes these rules, and decides each case itself. This page is not legal advice.
:::

## Which Case Is Yours

| Mailboxes | Google requires | Setup |
| --- | --- | --- |
| Your own Google Workspace | Nothing | [Internal application](#internal-apps), or a [service account](#service-accounts) |
| Your customers' Workspaces | Nothing | An application in [each customer's own project](#one-application-per-customer) |
| Your customers' Workspaces | Google's pages differ | [One service account of yours](#service-accounts) that their administrators authorize |
| Up to 100 people you know | Nothing, but users see a warning | External application, [published but not verified](#small-audience) |
| Test accounts | Nothing, but sign-ins last 7 days | External application, [in testing](#testing) |
| Your own mailboxes, any kind | Nothing | [App password](#app-passwords) over IMAP and SMTP |
| Anyone's, only sending | [Verification](#what-verification-asks-for) | External application with `gmail.send` |
| Anyone's, reading mail | [Verification](#what-verification-asks-for) and a [yearly security assessment](#security-assessment) | External application with a [restricted scope](#restricted-scopes) |

The last row is the usual one for a product that connects its customers' Gmail mailboxes.

## Restricted Scopes

Google sorts scopes into [non-sensitive, sensitive and restricted](https://developers.google.com/workspace/gmail/api/auth/scopes), and the most demanding scope of an application decides what it has to pass. Every scope that reads mail is restricted:

- **IMAP and SMTP** always need `https://mail.google.com/`, which Google's [list of restricted scopes](https://support.google.com/cloud/answer/13464325) describes as "any usage of IMAP, SMTP, and POP3 protocols".
- **The Gmail API** needs `gmail.modify`, `gmail.readonly` or another restricted scope to read or organize mail. Narrower than `https://mail.google.com/`, but in the same tier.
- **Sending only** over the Gmail API needs `gmail.send`, which is sensitive: verification applies, the security assessment does not.

[Gmail API Scopes](./gmail-api-scopes) shows what EmailEngine requests at each access level, and how to narrow it.

## Setups That Need No Verification

Google lists its exemptions under [When is verification not needed](https://support.google.com/cloud/answer/13464323). These are the ones that fit EmailEngine.

### Internal Apps

An application whose audience is **Internal** accepts only accounts of the Google Workspace or Cloud Identity organization that owns the project. It needs no verification, shows no "unverified app" screen and has no user limit, whatever scopes it requests.

This covers a company that runs EmailEngine for its own staff or shared mailboxes. The Workspace administrator may still have to allow the application to [reach restricted services such as Gmail](https://knowledge.workspace.google.com/admin/apps/control-which-apps-access-google-workspace-data). To set one up, choose **Internal** in [Configure the Google Auth Platform](./google-cloud-setup#configure-the-google-auth-platform).

### Service Accounts

A [service account](./google-service-accounts) with domain-wide delegation reaches Workspace mailboxes without a consent screen, because an administrator authorizes it in advance.

- **For your own organization**, this is internal use. Google's [Workspace API policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) does not apply its requirements for restricted scopes to an application used only inside the organization.
- **For other organizations**, Google's pages do not say the same thing. The [developer documentation](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification#exceptions-to-verification-requirements) says that an application installed only domain-wide skips brand verification, but still needs app verification when it uses sensitive or restricted scopes. The [help center](https://support.google.com/cloud/answer/13464323) lists applications that an administrator has trusted among those for which verification is not mandatory. Ask Google before you build a product on this, or give [each customer an application of its own](#one-application-per-customer).

### One Application per Customer

When all your customers use Google Workspace, each one can create the application in its own Google Cloud project, as an Internal application or a service account. Every application then serves only the organization that owns it.

EmailEngine holds any number of [OAuth2 applications](/docs/accounts/oauth2-setup), and each account names the one it uses, so a single instance can serve all of them. This also fits software installed at the customer's site. The price is a setup step for each customer's administrator, and it does not work for personal Gmail accounts, which have no organization.

### Small Audience

An External application that is published but not verified keeps working for a limited audience. Users see an "unverified app" warning that they can click through, and [at most 100 users](https://support.google.com/cloud/answer/15549945) can ever approve it. The limit counts over the lifetime of the project and cannot be reset. Unlike in testing, sign-ins do not expire after 7 days.

Google offers this for a few users whom you know, not as a way to launch a product.

### Testing

While the publishing status is **Testing**, only test users you list can sign in, up to 100, and each [authorization expires after 7 days](https://support.google.com/cloud/answer/15549945), refresh token included. In EmailEngine such an account stops syncing with an authentication error a week after it was added. Use it to try things out, in a project separate from the production one.

### App Passwords

A mailbox added over [IMAP and SMTP with an app password](/docs/accounts/imap-smtp#app-passwords) involves no OAuth2 application, so there is nothing to verify. The mailbox owner creates the password, which needs 2-Step Verification.

This suits mailboxes of your own. Google [advises against app passwords](https://support.google.com/accounts/answer/185833) where signing in with Google is possible, does not offer them on every Workspace account, and revokes them when the account password changes.

## What Verification Asks For

Google checks the project, not EmailEngine. According to its [verification requirements](https://support.google.com/cloud/answer/13464321), have these ready:

- **A home page and a privacy policy** on a domain you have verified in Google Search Console. The policy has to say how you access, use, store and share Google user data.
- **A permitted use.** Google's [Workspace API policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) names email clients, automatic backup, productivity features such as customer relationship management, delayed sending, mail merge and AI summaries, and reporting for the user's benefit. One-time exports and unsolicited bulk mail are not allowed.
- **A reason for each scope**, including why a narrower one is not enough. If you do not use IMAP, the [Gmail API](./gmail-api) with `gmail.modify` or `gmail.readonly` is easier to justify than `https://mail.google.com/`.
- **A video** that shows the sign-in, the consent screen with the same scopes, and what your application does with each one.
- **Limited use of the data.** No advertising, no selling, and nobody reads messages without the user's agreement, apart from narrow exceptions.

List every scope on the **Data Access** page of the project. If EmailEngine requests one that is not listed there, users see the "unverified app" screen even after the review.

[Answers about data handling](/docs/deployment/compliance#answers-about-data-handling) has statements about EmailEngine for the questionnaire.

## Security Assessment

An application with a restricted scope that can reach the data from a server also has to pass a security assessment, and EmailEngine is such a server. Google asks for it as the [last step](https://support.google.com/cloud/answer/13465431) of the review, and contacts you when it is time.

- **Who does it:** an independent lab authorized under the App Defense Alliance, following its Cloud Application Security Assessment (CASA). You choose the lab.
- **What it costs:** Google [charges nothing](https://support.google.com/cloud/answer/13463817). You agree the price with the lab, so ask more than one.
- **How deep it goes:** Google assigns an [assurance level](https://appdefensealliance.dev/casa/casa-tiering), AL1 or AL2, from signals such as the number of users and the scopes. The level can rise later.
- **How often:** every 12 months, whether or not anything has changed.

The assessment covers everything that handles the data: your own application, the server EmailEngine runs on, Redis and the network around them. For the EmailEngine part, go through the [security checklist](/docs/deployment/security#security-checklist) first. These are the points where Google's policy meets an EmailEngine setting:

| Google expects | In EmailEngine |
| --- | --- |
| OAuth tokens encrypted at rest | Set an [encryption secret](/docs/deployment/encryption). Without it, tokens are stored unencrypted |
| Keys kept in a key management system or equivalent | Read the secret [from your secret manager](/docs/deployment/encryption#using-secret-management-systems) |
| Data encrypted in transit | [HTTPS](/docs/deployment/tls-certificates) for the API, webhooks to `https` addresses, TLS to Redis |
| User data deleted on request | [Delete the account](/docs/deployment/compliance#erasure), and what your application stored |
| Protection against prompt injection, when AI is involved | [Limits on AI agents](/docs/mcp/access-control#prompt-injection-is-the-real-risk), and filtering in your own application |

## After Approval

- Renew the verification and the assessment every year. Google writes to the project's owners, editors and contact addresses, so keep them current.
- A new scope, redirect URL or product name can require another review. Add [calendar, contacts and tasks access](/docs/calendars-contacts) before you submit, if you plan to use it.

## See Also

- [Gmail API Scopes Reference](./gmail-api-scopes) - What each access level requests, and its classification
- [Google Cloud Console Setup](./google-cloud-setup) - Where the audience, the scopes and the test users are set
- [Google Service Accounts](./google-service-accounts) - Workspace mailboxes without user sign-in
- [Google's AI Rules and API Quotas](./google-ai-rules) - The 2027 rules for tools driven by AI, and the Gmail API limits
- [Compliance and Data Handling](/docs/deployment/compliance) - What EmailEngine stores and sends, for the questionnaire
- [Security Best Practices](/docs/deployment/security) - Hardening an instance before an assessment
