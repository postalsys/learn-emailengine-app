---
title: Pricing & Licensing
description: EmailEngine plans (the 14-day trial, the free Developer plan, Starter and Business), the limits each license key carries, and how keys are obtained, activated and managed
sidebar_position: 1
---

import Price from '@site/src/components/Price';

# EmailEngine Licensing

EmailEngine needs a license key to sync accounts, send mail and serve the API. Keys are issued at [postalsys.com](https://postalsys.com/) for three plans, the free Developer plan, Starter and Business, and every instance can also run a 14-day trial without an account. This page lists what each plan includes, the limits a key carries, and how keys are obtained, activated and managed.

:::info[Quick Summary]

- **Free trial:** 14 days with no limits, started from the EmailEngine dashboard without an account
- **Developer plan:** free, for a team's development and testing, not for production use. 5 email accounts on one server
- **Starter:** monthly or yearly subscription<Price tier="starter" monthly />. 25 email accounts per server, up to 6 servers
- **Business:** monthly or yearly subscription<Price monthly />. No limit on email accounts, servers or license keys
- Prices exclude VAT; see [postalsys.com/plans](https://postalsys.com/plans) for the current prices in EUR and USD
- Developer plan and Starter keys require EmailEngine 2.96.0 or newer

:::

## Plans {#plans}

|                                   | Developer plan                                   | Starter                                                  | Business                                               |
| --------------------------------- | ------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| **Price**                         | Free                                             | Monthly or yearly subscription<Price tier="starter" monthly /> | Monthly or yearly subscription<Price monthly />  |
| **Use**                           | Development and testing, not production          | Production                                               | Production                                             |
| **Email accounts per server**     | 5                                                | 25                                                       | No limit                                               |
| **License keys**                  | 1, tied to one server                            | Up to 6, each tied to one server                         | No limit                                               |
| **Team members on postalsys.com** | 1                                                | 3                                                        | 14                                                     |
| **Support**                       | The EmailEngine AI assistant                     | Email                                                    | Email                                                  |
| **[License limits](#limited-licenses-developer-plan-and-starter)** | Account cap, one worker of each kind, error reports, usage report, Developer plan notice | Account cap, usage report | None |
| **EmailEngine version**           | 2.96.0 or newer                                  | 2.96.0 or newer                                          | Any; keys of a monthly plan need 2.88.0 or newer       |

Every plan runs the same EmailEngine with the same features and API. What differs is the limits the license key carries, which EmailEngine enforces, and what the account at postalsys.com allows: the number of keys and team members, and the support channel. The AI assistant is the **Ask AI** button on this documentation site and on [emailengine.app/support](https://emailengine.app/support).

## Free Trial {#free-trial}

Every EmailEngine instance can run a **14-day free trial** with **full functionality**.

**Trial features:**

- **No account limit**
- **Full API access** - All endpoints available
- **All email protocols** - IMAP, SMTP, Gmail API, Microsoft Graph
- **OAuth2 authentication** - Gmail, Outlook, Microsoft 365
- **Webhooks** - Real-time notifications
- **All features** - Identical to a Business subscription
- **No credit card or account required**

**How to activate:**

```bash
# Start EmailEngine without a license key
emailengine
```

1. Open the web interface: `http://localhost:3000`
2. Click **Start a 14-day trial** on the **License key missing** card of the dashboard
3. The trial begins immediately and lasts 14 days

**After the trial expires:**

- At the next license check (they run every 20 minutes, and at startup) EmailEngine stops the IMAP, sending, SMTP server, webhook and IMAP proxy workers
- The API and the admin interface keep running, so a key can still be activated, and `GET /v1/license` reports `"suspended": true`
- Accounts and their data stay in Redis
- Activating a license key restarts the workers without a restart of the process

While a trial runs and after it has ended, the dashboard and the **License** page offer the free [Developer plan](#developer-plan) with a **Get a free developer license** button (since v2.94.0).

**One trial per instance:**

A trial key is tied to the Redis database it was activated in. Activating a second, different trial key on the same instance is refused with `Trial already activated`. The key is time-limited and verified offline: nothing the license server answers ends, suspends or shortens a trial. Since v2.94.0 an active trial checks in with `postalsys.com` once a day, carrying the usage report described under [What a Licensed Instance Sends Home](#what-a-licensed-instance-sends-home); `EENGINE_BEACON_DISABLED=true` stops the check-in.

A trial also switches on error reporting to the Sentry instance run by the EmailEngine developers (the `sentryEnabled` setting) until you set that setting yourself or activate a full license. See [Logging and monitoring](/docs/configuration/environment-variables#logging--monitoring) under the environment variables for how to point it at your own Sentry or keep it off.

The trial is meant for evaluating EmailEngine at full capacity. For development and testing after the 14 days, use the [Developer plan](#developer-plan).

## Developer plan {#developer-plan}

The Developer plan is free and is for a team's development and testing, not for production use. It has no fixed term and runs until it is cancelled.

- **5 email accounts** on the server the key is tied to
- **1 license key**, tied to [one server](#one-server-per-key)
- **1 team member** on the postalsys.com account
- **Support** through the EmailEngine AI assistant
- **License limits:** all five limits described under [Limited licenses](#limited-licenses-developer-plan-and-starter): the account cap, one worker of each kind, error reports to the EmailEngine developers, the usage report, and the Developer plan notice
- **EmailEngine 2.96.0 or newer**

### Starting the Developer plan {#starting-the-developer-plan}

Starting the plan needs an account at postalsys.com with a verified email address, and accepting the [Developer plan terms](https://postalsys.com/tos#developer-plan). An account whose sign-in address is a free mailbox (Gmail, Outlook.com and similar) can use the Developer plan only; paid plans need a company email address.

- **From EmailEngine:** the **Get a free developer license** button on the dashboard or the **License** page opens `https://postalsys.com/developer?instance=<server ID>`. After signing in (or creating an account), **Start and create my key** starts the plan and creates a key tied to that server. Paste the key into the License page
- **From postalsys.com:** click **Start the Developer plan** on the [Subscription](https://postalsys.com/billing) page, then create the key on the [License keys](https://postalsys.com/licenses) page

An account holds one Developer plan key at a time.

### Ending the Developer plan {#ending-the-developer-plan}

- **Cancelling:** **Cancel Developer plan** on the Subscription page ends it. The key stops validating, and EmailEngine pauses at its next license check, with the key, accounts and data kept
- **Subscribing to Starter or Business** ends the Developer plan. The Developer plan key keeps validating while the subscription runs, but it still carries its own limits; after subscribing, postalsys.com creates a key of the new plan, to be registered in place of the Developer plan key

## Starter {#starter}

Starter is a paid plan for production use on a small number of mailboxes, billed monthly or yearly<Price tier="starter" monthly />, excluding VAT.

- **25 email accounts** per server
- **Up to 6 license keys**, each tied to [one server](#one-server-per-key)
- **3 team members** on the postalsys.com account
- **Email support**
- **License limits:** the account cap and the usage report only. Starter keys run any number of workers, report errors only where you configure it, and show no notice
- **EmailEngine 2.96.0 or newer**

A Starter subscription can switch to Business in the same billing period on the Subscription page. Starter keys keep validating under Business and keep their limits; register Business keys to lift them.

## Business {#business}

Business is the plan without limits, billed monthly or yearly<Price monthly />, excluding VAT.

- **No limit on email accounts**
- **No limit on EmailEngine instances or license keys**
- **No limit on API calls** beyond technical constraints
- **14 team members** on the postalsys.com account
- **Email support**
- **Updates included** - All releases during the subscription period
- **Commercial use** - Including EmailEngine deployed as part of your own product or service

**How it works:**

1. Subscribe to the plan (not to individual licenses)
2. Generate a license key for each EmailEngine instance
3. All keys remain valid as long as the subscription is active
4. Nothing is charged per key, instance, account, or API call

## Prices, VAT and Payment {#prices-vat-and-payment}

- Current prices: [postalsys.com/plans](https://postalsys.com/plans)
- Pricing is in EUR or USD. The default follows your location (EUR in the EU), and you can choose either in your billing details until your first payment fixes it
- Payment by credit card or SEPA direct debit

**VAT (Value Added Tax):**

- VAT is added to all customers in Estonia
- VAT is added to EU customers without a valid VAT number
- EU business customers with a valid VAT number are exempt (reverse charge applies)
- Customers outside the EU are not charged VAT

## Limited licenses (Developer plan and Starter) {#limited-licenses-developer-plan-and-starter}

Developer plan and Starter keys are limited licenses: each key carries its tier and its limits, and the **License** page (`/admin/config/license`) lists them. EmailEngine reads limited licenses since v2.94.0; postalsys.com issues Developer plan and Starter keys for EmailEngine 2.96.0 or newer. A Business key or a trial is not affected by anything in this section.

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

### Online check

A limited key is checked online like a subscription key. EmailEngine pauses (syncing, sending and webhooks stop, the key, accounts and data are kept) when:

- the license server reports that the Developer plan behind the key has ended
- the license server reports that the key is tied to another server (see [One server per key](#one-server-per-key))
- the instance has not completed a successful online check for 14 days, counted from registration or the last success. It resumes as soon as a check succeeds, so make sure the instance can reach `postalsys.com`, directly or through the [HTTP proxy](/docs/deployment/security#outbound-connection-whitelist)

The License page names the reason and offers **Check again**; on a limited key that is not paused, **Check license now** runs a check on demand. The check state is kept per key, so switching to another key and back does not reset the 14 days.

## How Subscriptions Work

### Subscription vs License Keys

- **Plan:** the Developer plan, or a Starter or Business subscription billed yearly or monthly, held by your organisation's account at [postalsys.com](https://postalsys.com/)
- **License keys:** individual keys created under the plan, one for each EmailEngine instance

One plan covers several keys: up to 6 on Starter and any number on Business. The Developer plan has one.

### Business Subscription Model

```mermaid
graph TB
    Sub[Business subscription<br/>Billed yearly or monthly]

    Sub --> Key1[License Key #1<br/>Production Server]
    Sub --> Key2[License Key #2<br/>Staging Server]
    Sub --> Key3[License Key #3<br/>Backup Instance]
    Sub --> Key4[License Key #4<br/>Customer A deployment]
    Sub --> Key5[License Key #5<br/>Customer B deployment]
    Sub -.-> More[... no limit on keys]

    style Sub fill:#e1f5ff
    style Key1 fill:#e8f5e9
    style Key2 fill:#e8f5e9
    style Key3 fill:#e8f5e9
    style Key4 fill:#e8f5e9
    style Key5 fill:#e8f5e9
    style More fill:#f5f5f5,stroke-dasharray: 5 5
```

A Business subscription is not charged per license key, EmailEngine instance, email account or API call. A Starter subscription has the same flat price for up to 6 keys of 25 accounts each.

### What a Licensed Instance Sends Home

A subscription license, including a Developer plan or Starter key, is validated against `postalsys.com` at startup after an upgrade and periodically after that: the validation response sets the next check, at most 30 days out, and checks are never closer together than 24 hours. That request carries the license key, the EmailEngine version, a stable instance ID (the server ID), and an anonymized feature beacon: which features are on, coarse magnitude tiers rather than exact counts, the mail providers in use, and runtime facts such as the Node.js version. It never carries email content, addresses, URLs, or credentials.

Set `EENGINE_BEACON_DISABLED=true` to drop the beacon from the request while keeping validation; Developer plan and Starter keys require the beacon, and then ignore the variable. A perpetual license and a time-limited key other than a trial are verified offline and make no request at all. An active trial checks in once a day with the usage report, unless `EENGINE_BEACON_DISABLED` is set, and the answer never changes the trial.

An instance with no license, a trial or an expired trial makes no request to learn which plans it is offered: since v2.96.0 the **Get a free developer license** button always links to `https://postalsys.com/developer?instance=<server ID>`, and postalsys.com decides when the key is requested. In v2.94.0 and v2.95.x, such an instance asked `postalsys.com` (`POST /licenses/offers`, carrying the EmailEngine version and the server ID) when an admin opened the License page or the missing-license card, at most once a day, showed the button only when the answer offered the Developer plan, and made no such request with `EENGINE_BEACON_DISABLED=true`.

Since EmailEngine 2.88.0, licenses of monthly plans are also checked at every start (at most once an hour). If the validation service reports that the subscription is not in good standing, it names a deadline, and the instance keeps working until then while rechecking hourly. See [Payment window](#payment-window) for how long that is and what happens after it. A network failure during validation is logged and retried; it never pauses a Business key, while a Developer plan or Starter key pauses after 14 days without a successful check (see [Online check](#online-check)).

See [Compliance and data handling](/docs/deployment/compliance) for the full outbound picture, including the optional features that reach other services.

## Getting Started

### Step 1: Try for Free

1. [Download and install EmailEngine](/docs/installation)
2. Start EmailEngine without a license key
3. Open the web interface at `http://localhost:3000`
4. Click **Start a 14-day trial** on the **License key missing** card of the dashboard, or **Get a free developer license** to start the [Developer plan](#developer-plan) instead

![Unlicensed EmailEngine dashboard with the trial and developer license buttons](/img/screenshots/license-trial-button.png)
_A fresh, unlicensed installation shows the "Start a 14-day trial" and "Get a free developer license" buttons at the top of the dashboard_

### Step 2: Create an Account

1. Visit [https://postalsys.com/join](https://postalsys.com/join)
2. Enter your name, organisation, email address and a password of at least 12 characters. A free mailbox address (Gmail, Outlook.com and similar) can be used for the Developer plan only; Starter and Business need a company email address
3. Click **Sign up** and confirm your email address from the verification email

### Step 3: Choose a Plan

**Developer plan:** on the [Subscription](https://postalsys.com/billing) page, tick the box accepting the Developer plan terms and click **Start the Developer plan**. The plan starts at once; no billing details are needed. Coming from the **Get a free developer license** button, **Start and create my key** also creates the key, and the next step can be skipped.

**Starter or Business:**

1. Add billing details on the [Billing](https://postalsys.com/billing/info) page: name, billing email, address, country, preferred currency (EUR or USD), and optionally an organisation name and an EU VAT number
2. Add a payment method (credit card or SEPA direct debit) under **Payment methods**
3. Go to [https://postalsys.com/billing](https://postalsys.com/billing) (or [https://postalsys.com/plans](https://postalsys.com/plans) before signing in) and click **Select plan** on Starter or Business, monthly or yearly
4. Check your billing details and click **Save and continue**
5. Review the order summary and click **Confirm plan**

The subscription is active as soon as the payment succeeds, and license keys can be created.

### Step 4: Generate License Keys {#generate-license-keys}

1. Log in to [https://postalsys.com/](https://postalsys.com/)
2. Open the [License keys](https://postalsys.com/licenses) page
3. Click **Create license key**
4. Choose the application and enter a hostname or an environment label (e.g., "emailengine.example.com", "production"). On the Developer plan and Starter, **Server ID (optional)** ties the key to a server at once; see [One server per key](#one-server-per-key)
5. Click **Create license key**
6. Click **Download** next to the new key to save it as a `license-KEYID.txt` file

The page only shows the short license ID; the downloaded file holds the full key.

Business has no limit on keys, Starter allows 6 and the Developer plan 1. There is no regenerate option: to replace a key, create a new one, install it, then delete the old one (on the Developer plan, delete the old one first).

### Step 5: Activate the License in EmailEngine {#activate-a-license}

**Option 1: Web Dashboard (Recommended)**

1. Access web interface: `http://localhost:3000`
2. Navigate to **License** page: `http://localhost:3000/admin/config/license`
3. Paste the license key into the text field (or use **Upload license file**)
4. Click **Activate license**

![License page with an active Developer plan key](/img/screenshots/license-config-page.png)
_With a key active, the License page shows its plan and limits; **Add license key** below it takes an uploaded license file or a pasted key to replace it_

---

**Option 2: Environment Variable**

For automated deployments and containerized environments, put the key in `EENGINE_PREPARED_LICENSE` and EmailEngine imports it at startup:

```bash
export EENGINE_PREPARED_LICENSE="-----BEGIN LICENSE-----
Application: EmailEngine
Licensed to: Your Company Name

eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdefghijklmnopqrstuvwxyz
-----END LICENSE-----"

emailengine
```

The same value works as the `--preparedLicense` command-line argument and as `preparedLicense` in a config file, and the single-line form printed by `emailengine license export` is accepted too. [Prepared license](/docs/configuration/prepared-settings/license) has the SystemD, Docker and Docker Compose variants and the format details.

---

**Option 3: API**

`POST /v1/license` registers a key on a running instance, which is what a provisioning script uses after the process is already up. The earlier steps address an instance you have just installed on your own machine, so they use `localhost`; this one addresses a deployment, so it uses the deployment's address:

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

`details` is `false` on an unlicensed instance, `details.expires` is present only for time-limited keys such as a trial, `lt` marks a lifetime license, and `suspended: true` appears while the workers are stopped for want of a license. `DELETE /v1/license` removes the key and the instance drops back to the unlicensed state described above. All three endpoints need an instance-wide token, not one bound to an account. A token narrowed with a `permissions` record reaches them only when the record names the `license` group; before v2.80.1 license management sat in the never-grantable `admin` group, out of reach of every narrowed token. See the [License API](/docs/api/get-v-1-license).

## Managing Your Subscription

### Inviting Team Members

You can invite teammates to help manage license keys and billing:

1. Log in to [https://postalsys.com/](https://postalsys.com/)
2. Navigate to **Team**: [https://postalsys.com/team](https://postalsys.com/team)
3. Click **Invite member**
4. Enter their email address and click **Send invitation**

The invitation is valid for 28 days. Your plan sets the number of seats: 1 on the Developer plan, 3 on Starter and 14 on Business, and pending invitations count towards them. There are no roles: every member has full access to the subscription, license keys and invoices.

### Renewal

Renewal, the payment window and cancellation below apply to Starter and Business subscriptions. The Developer plan has no payments; see [Ending the Developer plan](#ending-the-developer-plan) for what ends it.

**Automatic Renewal (Default):**

- **Before the renewal date:** Renewal reminder email sent
- **On the renewal date:** Subscription renews automatically for another billing period (a year, or a month on a monthly plan)
- **Payment:** Credit card or SEPA direct debit charged automatically
- **License keys:** All existing keys remain valid
- **No action needed** if the renewal succeeds

### Payment window

If a renewal payment fails (expired card, insufficient funds, etc.), you get an email with a link to the invoice, and your account at [postalsys.com](https://postalsys.com/) shows a warning with the date EmailEngine pauses. Until that date your license keys keep working and EmailEngine runs normally.

| Situation                                                  | EmailEngine keeps working until |
| ---------------------------------------------------------- | ------------------------------- |
| Failed renewal of a yearly plan                            | 28 days after the renewal date  |
| Failed renewal of a monthly plan                           | 7 days after the renewal date   |
| Subscription canceled (by you, or after an unpaid invoice) | The day it ends, no extra days  |

These windows apply to renewals and cancellations from 10 December 2026, when the current [Terms of Service](https://postalsys.com/tos) take effect. Anything before that date keeps the previous 28 days.

**When the window has passed** (EmailEngine 2.88.0 and newer):

- EmailEngine pauses: syncing, sending, webhooks and the API stop
- The license key stays registered, and all accounts and data remain in Redis
- The admin interface keeps working, and its **License** page shows why EmailEngine is paused
- `GET /v1/license` reports the state in its `subscription` object

**To resume:** pay the open invoice on the invoice page (card or SEPA direct debit), then click **Check subscription now** on the License page. EmailEngine also rechecks on its own every hour while paused, so it resumes without any action within the hour. Your existing license key is reused; you do not need a new one.

Releases before 2.88.0 remove the license key when the window passes, and need a key to be registered again after payment.

### After the payment window

If the invoice stays unpaid, the subscription is canceled automatically about 28 days after the failed renewal. EmailEngine stays paused. To continue:

1. Subscribe to a plan at [https://postalsys.com/plans](https://postalsys.com/plans)
2. Generate a new license key and register it in EmailEngine
3. All accounts and data are preserved

### Monthly plans and license keys

Business license keys issued for a monthly plan are signed with their own key, which only EmailEngine 2.88.0 and newer trust. Earlier releases cannot load them, so upgrade before switching. After a move from a yearly to a monthly Business plan, keys issued for the yearly plan stop validating at once: generate new keys on the [License keys](https://postalsys.com/licenses) page and register them in each instance.

### Voluntary Subscription Cancellation

**If you cancel your subscription:**

1. **The subscription stays active until the end of the paid period**

   - No immediate service interruption
   - All license keys remain valid
   - You can resume the subscription until that date

2. **At the end of the paid period:**

   - The subscription ends
   - License keys stop validating, with no extra window
   - EmailEngine pauses (2.88.0 and newer keep the key; earlier releases remove it after their own 28-day window)
   - All data preserved in Redis

3. **To continue service:**
   - Resume the subscription before the end date
   - Or subscribe again after it, then generate a new license key and register it

**Example timeline (yearly plan):**

```
Jan 1, 2027:  Subscribe (renews Jan 1, 2028)
Nov 15, 2027: Cancel the subscription
              -> Service continues normally
              -> License keys still valid
Jan 1, 2028:  Subscription ends
              -> License keys stop validating
              -> EmailEngine pauses at the next check (within an hour)
```

## FAQ

### General Questions

**Q: How long is the free trial?**

A: 14 days from when you click the **Start a 14-day trial** button. Full functionality, no limitations, no credit card required.

**Q: What happens when trial expires?**

A: The IMAP, sending, SMTP server, webhook and IMAP proxy workers are stopped at the next license check; the API and the admin interface stay up and all data is preserved. Activate a license key, or a free [Developer plan](#developer-plan) key for development and testing, to restart the workers.

**Q: Can I extend the trial?**

A: The trial is fixed at 14 days. For development and testing after it, use the free [Developer plan](#developer-plan). Contact support@postalsys.com if you need more time to evaluate at full capacity.

**Q: Do I need separate subscriptions for dev/staging/production?**

A: No. One Business subscription covers every environment: create a separate license key for each. A Starter subscription covers up to 6 servers. For development and testing alone, the free [Developer plan](#developer-plan) covers one server with up to 5 email accounts.

**Q: Can I share my subscription with others?**

A: If you're part of the same organization, yes. Invite them as [team members](#inviting-team-members), within the seats of your plan. Each team member can manage license keys. Do not share subscriptions across different companies.

**Q: What happens if I cancel my subscription?**

A: Your subscription remains active until the end of the paid period, and all license keys keep working until then. At that date the subscription ends and EmailEngine pauses, with your accounts and data kept. You can resume the subscription before that date, or subscribe again later.

**Q: Do you offer refunds?**

A: No refunds are offered. Use the 14-day free trial, which has no limits, to evaluate EmailEngine for your use case before subscribing, and the free Developer plan for development and testing.

---

### Business Questions

**Q: Can I resell EmailEngine as part of my SaaS?**

A: Yes, with an active Starter or Business subscription; the Developer plan is not for production use. Your customers don't need individual subscriptions. You deploy EmailEngine with your license keys on your infrastructure.

Example: You build a CRM with email. You subscribe to the Business plan. Your 1,000 customers use your CRM. You only need one subscription.

**Q: Do I need to buy separate subscriptions for each customer?**

A: No. One Business subscription covers all your deployments, regardless of how many customers or mailboxes you serve. Starter covers up to 6 servers with 25 email accounts each.

**Q: Can I pay via invoice/PO?**

A: Invoice payment is not available for regular self-service plans. All regular plan payments must be made online via credit card or SEPA direct debit.

However, **custom plans** are available with invoice payment options. Custom plans are more expensive than regular plans but offer additional flexibility such as:

- Invoice/PO payment
- Lifetime subscriptions
- Custom terms and pricing
- Enterprise agreements

Contact support@postalsys.com for custom plan details and pricing.

Note: If automatic renewal fails on a regular plan, the open invoice must still be paid online using credit card or SEPA direct debit.

**Q: What currency is pricing in?**

A: EUR or USD; see [Prices, VAT and Payment](#prices-vat-and-payment).

## See Also

- [Support](/docs/support) - Support channels, and which one each plan includes
- [Compliance and data handling](/docs/deployment/compliance) - Everything an instance sends out
- [Prepared license](/docs/configuration/prepared-settings/license) - Activating a key without touching the interface
- [CLI reference](/docs/configuration/cli#license-management) - Importing and exporting keys from the command line
- [License API](/docs/api/get-v-1-license) - Reading, registering and removing a key over the API
