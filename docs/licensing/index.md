---
title: Pricing & Licensing
description: EmailEngine plans (the 14-day trial, the free Developer plan, Starter and Business), the limits each license key carries, and how keys are obtained, activated and managed
sidebar_position: 1
---

import Price from '@site/src/components/Price';

# EmailEngine Licensing

EmailEngine needs a license key to sync accounts, send mail and serve the API. Every instance can run a 14-day trial without an account. After that, [postalsys.com](https://postalsys.com/) issues keys for three plans: the free Developer plan, Starter and Business.

This page lists what each plan includes, how to [get](#get-a-license-key) and [activate](#activate-a-license) a key, and what happens when a [payment fails](#payment-window) or a plan ends.

## Plans {#plans}

|                                   | Developer plan                                   | Starter                                                  | Business                                               |
| --------------------------------- | ------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| **Price**                         | Free                                             | Monthly or yearly subscription<Price tier="starter" monthly /> | Monthly or yearly subscription<Price monthly />  |
| **Use**                           | Development and testing, not production          | Production                                               | Production                                             |
| **Email accounts per server**     | 5                                                | 25                                                       | No limit                                               |
| **License keys**                  | 1, tied to [one server](#one-server-per-key)     | Up to 6, each tied to [one server](#one-server-per-key)  | No limit, on any number of servers                     |
| **Team members on postalsys.com** | 1                                                | 3                                                        | 14                                                     |
| **Support**                       | The EmailEngine AI assistant                     | Email                                                    | Email                                                  |
| **[License limits](#limited-licenses-developer-plan-and-starter)** | Account cap, one worker of each kind, error reports, usage report, Developer plan notice | Account cap, usage report | None |
| **EmailEngine version**           | 2.96.0 or newer                                  | 2.96.0 or newer                                          | Any; keys of a monthly plan need 2.88.0 or newer       |

Every plan runs the same EmailEngine with the same features, API and updates. Nothing is charged per account, server, license key or API call. The AI assistant is the **Ask AI** button on this documentation site and on [emailengine.app/support](https://emailengine.app/support).

[emailengine.app/pricing](https://emailengine.app/pricing) has the current prices in EUR and USD.

### Free Trial {#free-trial}

A trial runs for 14 days with every feature and no limits, and needs no account or credit card. To start it, open the EmailEngine dashboard and click **Start a 14-day trial** on the **License key missing** card.

![EmailEngine dashboard with the License key missing card and its trial, developer license and register buttons](/img/screenshots/license-trial-button.png)
_The dashboard of an instance without a license_

Trials are issued to recent releases, and an instance that is too old is told to upgrade first. Each instance can run one trial. The trial key is stored in Redis, and activating a second, different trial key is refused with `Trial already activated`.

**When the trial ends**, EmailEngine stops syncing accounts, sending mail and delivering webhooks, and the API answers every request except the license endpoints with HTTP 403 and the code `LicenseRequired`. The admin interface keeps working, and accounts and their data stay in Redis. Activating a license key resumes everything without a restart. A trial is fixed at 14 days. For development and testing after it, use the [Developer plan](#developer-plan). If you need more time to evaluate without the limits of that plan, write to support@postalsys.com.

While a trial runs, EmailEngine sends a [usage report](#what-a-licensed-instance-sends-home) once a day (since v2.94.0), unless `EENGINE_BEACON_DISABLED=true` is set. A trial also switches on error reports to the EmailEngine developers (the `sentryEnabled` setting), until you set that setting yourself or activate a full license; see [Logging and monitoring](/docs/configuration/environment-variables#logging--monitoring).

### Developer plan {#developer-plan}

The Developer plan is for a team's development and testing, not for production use. It is free, has no fixed term, and runs until you cancel it. The key carries all five [license limits](#limited-licenses-developer-plan-and-starter).

[Get a Developer plan key](#starting-the-developer-plan) describes how to start it. To end it, click **Cancel Developer plan** on the [Subscription](https://postalsys.com/billing) page: the key stops validating, and EmailEngine pauses at its next license check, with the key, accounts and data kept. Subscribing to Starter or Business ends it as well. The Developer plan key then keeps working, with its limits, until you replace it with a key of the new plan.

### Starter {#starter}

Starter is for production use on a small number of mailboxes. Its keys carry two [license limits](#limited-licenses-developer-plan-and-starter), the account cap and the usage report. They run any number of workers, and report errors only where you configure it.

You can switch to Business at any time on the Subscription page. Starter keys keep working after the switch, and keep their limits; create Business keys and register them to lift the limits.

### Business {#business}

Business has no limit on email accounts, servers or license keys. One subscription covers production, staging and development, and EmailEngine deployed as part of your own product: create one key for each instance.

## Get a License Key {#get-a-license-key}

### Developer plan key {#starting-the-developer-plan}

1. On the EmailEngine dashboard or **License** page, click **Get a free developer license**. It opens postalsys.com with the server ID of this instance
2. Sign in, or create an account and confirm its email address
3. Name the place where EmailEngine will run, accept the [Developer plan terms](https://postalsys.com/tos#developer-plan) and click **Start and create my key**
4. Paste the key into the **License** page of EmailEngine

You can also start the plan on the [Subscription](https://postalsys.com/billing) page with **Start the Developer plan**, and [create the key](#generate-license-keys) afterwards.

### Starter or Business subscription {#subscribe}

1. Create an account at [postalsys.com/join](https://postalsys.com/join) and confirm your email address from the verification email
2. On the [Subscription](https://postalsys.com/billing) page, choose monthly or yearly billing and click **Select plan** on Starter or Business
3. Enter your billing details, including an EU VAT number if you have one, and click **Save and continue**
4. Add a card, or a bank account for SEPA direct debit
5. Check the order summary and click **Confirm and pay**

Paid plans are for companies. An account that signs in with a personal mailbox (Gmail, Outlook.com and similar) is asked to verify a work email address first; write to support@postalsys.com if you have none.

You can create license keys as soon as the payment has succeeded.

### Create a key {#generate-license-keys}

1. Open the [License keys](https://postalsys.com/licenses) page and click **Create license key**
2. Choose the application, and enter a hostname or an environment name, for example `emailengine.example.com` or `production`
3. On the Developer plan and Starter, **Server ID (optional)** ties the key to a server at once; see [One server per key](#one-server-per-key)
4. Click **Create license key**, then **Download** next to the new key. The file, `license-KEYID.txt`, holds the full key

To replace a key, create a new one, register it in EmailEngine, and then revoke the old one. On the Developer plan, which has one key, revoke the old one first.

## Activate a License {#activate-a-license}

### In the admin interface

Open **License** in the menu, paste the key into the text field and click **Activate license**, or click **Upload license file** and choose the downloaded file.

![Current license card of the License page, with the license key, its expiry and the server ID](/img/screenshots/license-config-page.png)
_The **Current license** card on the License page. A Developer plan or Starter key also lists its plan and limits here_

To replace a key later, open **Add license key** on the same page.

### With an environment variable

Put the key in `EENGINE_PREPARED_LICENSE` and EmailEngine imports it at startup:

```bash
export EENGINE_PREPARED_LICENSE="-----BEGIN LICENSE-----
Application: EmailEngine
Licensed to: Your Company Name

eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdefghijklmnopqrstuvwxyz
-----END LICENSE-----"

emailengine
```

The same value works as the `--preparedLicense` command-line argument and as `preparedLicense` in a config file, and the single-line form printed by `emailengine license export` is accepted too. [Prepared license](/docs/configuration/prepared-settings/license) has the SystemD, Docker and Docker Compose variants and the format details.

### Over the API

`POST /v1/license` registers a key on a running instance:

```bash
curl -X POST "https://emailengine.example.com/v1/license" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "license": "-----BEGIN LICENSE-----\nApplication: EmailEngine\nLicensed to: Your Company Name\n\neyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdefghijklmnopqrstuvwxyz\n-----END LICENSE-----"
  }'
```

The response is the same object `GET /v1/license` returns:

```json
{
  "active": true,
  "type": "EmailEngine License",
  "details": {
    "application": "@postalsys/emailengine-app",
    "key": "1edf01e35e75ed3425808eba",
    "licensedTo": "Your Company Name",
    "hostname": "emailengine.example.com",
    "created": "2026-01-13T07:47:42.695Z",
    "trial": false,
    "lt": false
  }
}
```

| Field | Meaning |
| --- | --- |
| `details` | `false` on an instance without a license |
| `details.expires` | When a time-limited key ends, for example a trial. Absent on other keys |
| `details.lt` | `true` for a lifetime license |
| `details.tier`, `details.limits` | The plan (`developer` or `starter`) and the limits of a [limited license](#limited-licenses-developer-plan-and-starter) |
| `accountLimit` | The account cap (`limit`), and how many accounts are above it and not connected (`held`) |
| `subscription` | Present while the subscription is overdue or EmailEngine is paused, with the reason and the date |
| `suspended` | `true` while EmailEngine is stopped because no license is in effect |

`DELETE /v1/license` removes the key. All three endpoints need a token that is not bound to an account. A token narrowed with a `permissions` record reaches them only when the record names the `license` group (since v2.80.1; earlier releases refuse every narrowed token). See the [License API](/docs/api/get-v-1-license).

## Limited Licenses {#limited-licenses-developer-plan-and-starter}

Developer plan and Starter keys are limited licenses: each key carries its tier and its limits, and the **License** page lists them. They need EmailEngine 2.96.0 or newer. Nothing in this section applies to a Business key or a trial.

| Limit | Developer plan | Starter | Effect |
|-------|----------------|---------|--------|
| Account cap | 5 | 25 | Adding an account at the cap is refused with `EAccountLimit`. Above the cap, for example after switching from a Business key, the oldest accounts (by creation time) keep syncing and the rest are held: they do not connect, every operation on them answers `EAccountLimit` (HTTP 403), and a message queued for one is retried and goes out once the cap allows the account again. Nothing is deleted. The License page shows how many accounts are not connected |
| One worker of each kind | Yes | No | Every worker pool runs one worker and each queue runs with concurrency 1, whatever `EENGINE_WORKERS` and the other worker settings say. A change of this limit at runtime restarts the affected workers; the API worker follows at the next start |
| Error reports | Yes | No | Error reports go to the EmailEngine developers' Sentry, with email addresses and message content removed, whatever `sentryEnabled`, `sentryDsn` or `SENTRY_DSN` say. The **Configuration** > **Logging** page shows the setting as managed by the license |
| Usage report | Yes | Yes | The usage report is sent with every license check, even with `EENGINE_BEACON_DISABLED=true` |
| Developer plan notice | Yes | No | Admin pages show the banner "Developer plan: for development and evaluation only, not for production use", the hosted authentication form shows a footer saying the same, and the log carries the line at startup |

### One server per key {#one-server-per-key}

A Developer plan or Starter key works on one EmailEngine server at a time. postalsys.com ties the key to the first server that validates it, identified by the **Server ID** shown on the License page, or to the server whose ID was given when the key was created (the **Get a free developer license** button passes it, and the **Create license key** form takes it as **Server ID (optional)**). The server ID is stored in Redis, so an instance restarted or moved together with its Redis database keeps it.

When another server validates the same key, the license server answers `LicenseBoundElsewhere` and that server pauses. To move a key to another server, click **Release from this server** next to the key on the [License keys](https://postalsys.com/licenses) page. Release clears the tie, and the next server to validate the key takes it, so register the key on the new server and remove it from the old one (the License page or `DELETE /v1/license`); an old server that keeps the key pauses at its next license check once the new one holds it. The same applies to a key exported with `emailengine license export` and imported elsewhere: release it first.

### Online check {#online-check}

A limited key is checked online like a subscription key. EmailEngine pauses when one of the following is true. Syncing, sending and webhooks then stop and the API refuses requests, while the key, accounts and data are kept:

- the license server reports that the Developer plan behind the key has ended
- the license server reports that the key is tied to another server (see [One server per key](#one-server-per-key))
- the instance has not completed a successful online check for 14 days, counted from registration or the last success. It resumes as soon as a check succeeds, so make sure the instance can reach `postalsys.com`, directly or through the [HTTP proxy](/docs/deployment/security#outbound-connection-whitelist)

The License page names the reason and offers **Check again**. While the key is in order, **Check license now** (on a Starter key, **Check subscription now**) runs a check on demand. The check state is kept per key, so switching to another key and back does not reset the 14 days.

## What a Licensed Instance Sends Home {#what-a-licensed-instance-sends-home}

| License | Requests to `postalsys.com` |
| --- | --- |
| Developer plan or Starter key | A license check about once a day, always with the usage report |
| Business key | A license check about once a day, with the usage report unless `EENGINE_BEACON_DISABLED=true` is set |
| Trial | The usage report once a day since v2.94.0, unless `EENGINE_BEACON_DISABLED=true` is set. The answer never changes the trial |
| Lifetime license, or a time-limited key that is not a trial | None. The key is verified offline |
| No license | None, except for the request that issues a trial key when you click **Start a 14-day trial**. v2.94.0 and v2.95.x also asked once a day which plans to offer |

A license check carries the license key, the EmailEngine version and the server ID. The usage report says which features are switched on, which mail providers are in use, rough size ranges instead of exact counts, and facts about the runtime such as the Node.js version. Neither carries email content, addresses, URLs or credentials.

The license server can postpone the next check by up to 30 days. While a payment is overdue, EmailEngine checks once an hour. Since v2.88.0 a key of a monthly plan is also checked at every start, at most once an hour.

When `postalsys.com` cannot be reached, the check is logged and repeated later. This never pauses an instance with a Business key; a Developer plan or Starter key pauses after [14 days without a successful check](#online-check).

[Compliance and data handling](/docs/deployment/compliance) lists every other outbound connection, among them the error reports of the trial and the Developer plan.

## Manage Your Subscription

This section is about Starter and Business. The Developer plan has no payments or renewals.

### Payment and VAT {#prices-vat-and-payment}

- Plans are priced in EUR or USD. You choose the currency in your billing details, and the first subscription fixes it
- You pay by card or SEPA direct debit. Payment by invoice, lifetime licenses and other terms are available as custom plans; write to support@postalsys.com
- VAT is added for customers in Estonia, and for customers elsewhere in the EU without a valid VAT number. Other EU customers are invoiced under the reverse charge, and customers outside the EU without VAT
- Payments are not refunded. Use the trial or the Developer plan to evaluate EmailEngine before subscribing

### Team members {#inviting-team-members}

Click **Invite member** on the [Team](https://postalsys.com/team) page and enter an email address. An invitation is valid for 28 days, and pending invitations count towards the seats of your plan. There are no roles: every member can manage the subscription, the license keys and the invoices.

### Renewal and changes

A subscription renews automatically at the end of each month or year, and existing license keys stay valid.

- **To a larger plan:** switch on the Subscription page at any time. The unused part of the current period is credited
- **To a smaller plan:** cancel, and subscribe to the smaller plan when the paid period has ended
- **Between monthly and yearly billing:** write to support@postalsys.com

Business keys of a monthly plan are signed with a separate key, which EmailEngine 2.88.0 and newer trust. Upgrade EmailEngine before moving to monthly billing. Keys created under the yearly plan stop validating at the move, so create new ones and register them.

### Payment window {#payment-window}

When a renewal payment fails, you get an email with a link to the invoice. EmailEngine keeps running until the date shown on its License page and in your postalsys.com account:

| Situation | EmailEngine keeps working until |
| --- | --- |
| Failed renewal of a yearly plan | 28 days after the renewal date |
| Failed renewal of a monthly plan | 7 days after the renewal date |
| Failed first payment of a new subscription | No extra days |
| Subscription canceled, by you or after an unpaid invoice | The day it ends, no extra days |

After that date EmailEngine pauses. Syncing, sending and webhooks stop, and the API answers with HTTP 403 and the code `ESubscriptionSuspended`. The license key, the accounts and their data are kept, and the License page and the `subscription` object of `GET /v1/license` say why. Releases before 2.88.0 remove the license key instead, and need it to be registered again after payment.

**To resume,** pay the open invoice at postalsys.com, then click **Check subscription now** on the License page. Without the click, EmailEngine notices the payment within an hour. The same license key continues to work.

If the invoice stays unpaid, the subscription is canceled about 28 days after the renewal date. To continue after that, subscribe again and register a new license key.

### Cancellation

Cancel on the Subscription page. The subscription and its license keys keep working until the end of the paid period, and you can resume the subscription until then. After that date the keys stop validating, and EmailEngine pauses at its next license check. Accounts and data stay in Redis, so subscribing again and registering a new key continues where it stopped.

## FAQ

### Can I use EmailEngine in my own SaaS product?

Yes, with a Starter or Business subscription. You run EmailEngine with your license keys on your infrastructure, and your customers need no subscription of their own. The Developer plan is not for production use.

### Do I need separate subscriptions for development, staging and production?

No. One Business subscription covers any number of servers, with a separate key for each, and Starter covers up to 6 servers. The free Developer plan covers one server for development and testing.

### Can I share a subscription with another company?

No. License keys are for your organization and for the systems it operates for its customers.

## See Also

- [Support](/docs/support) - Support channels, and which one each plan includes
- [Compliance and data handling](/docs/deployment/compliance) - Everything an instance sends out
- [Prepared license](/docs/configuration/prepared-settings/license) - Activating a key without touching the interface
- [CLI reference](/docs/configuration/cli#license-management) - Importing and exporting keys from the command line
- [License API](/docs/api/get-v-1-license) - Reading, registering and removing a key over the API
