---
title: Pricing & Licensing
description: EmailEngine subscription plans, pricing, free trial, and license key management
sidebar_position: 1
---

import Price from '@site/src/components/Price';

# EmailEngine Licensing

Complete information about EmailEngine subscription-based licensing, free trial, activation, and management.

:::info[Quick Summary]

- **Free Trial:** 14 days, full functionality, no limitations
- **Production:** Yearly or monthly subscription with unlimited license keys
- **Pricing:** Flat subscription<Price monthly />, excluding VAT - [view current plans](https://postalsys.com/plans)
- **License Keys:** Generate unlimited keys per subscription
- **Limited licenses:** Developer plan and Starter keys carry an account cap and other limits; see [Limited licenses](#limited-licenses-developer-plan-and-starter)

:::

## Free Trial

Every EmailEngine instance includes a **14-day free trial** with **full functionality**.

**Trial Features:**

- **Unlimited accounts** - No account limits
- **Full API access** - All endpoints available
- **All email protocols** - IMAP, SMTP, Gmail API, Microsoft Graph
- **OAuth2 authentication** - Gmail, Outlook, Microsoft 365
- **Webhooks** - Real-time notifications
- **All features** - Identical to paid subscription
- **No credit card required** - Start immediately

**How to activate:**

```bash
# Start EmailEngine without a license key
emailengine
```

1. Access web interface: `http://localhost:3000`
2. Click **"Start a 14-day trial"** button in the dashboard
3. Trial begins immediately (no sign-up required)
4. Lasts for 14 days from activation

**Trial period:**

- Starts when you click "Start a 14-day trial" button
- Lasts 14 days from activation
- No functionality restrictions
- Full production capabilities
- No sign-up or account creation needed

**After trial expires:**

- At the next license check (they run every 20 minutes, and at startup) EmailEngine stops the IMAP, sending, SMTP server, webhook and IMAP proxy workers
- The API and the admin interface keep running, so a key can still be activated, and `GET /v1/license` reports `"suspended": true`
- Accounts and their data stay in Redis
- Activating a license key restarts the workers without a restart of the process
- Since v2.94.0 the missing-license card on the dashboard and the License page can offer the free [Developer plan](#limited-licenses-developer-plan-and-starter) (**Get a free developer license**), when the license server offers it to the instance

**One trial per instance:**

A trial key is tied to the Redis database it was activated in. Activating a second, different trial key on the same instance is refused with `Trial already activated`. The key is time-limited and verified offline: nothing the license server answers ends, suspends or shortens a trial. Since v2.94.0 an active trial checks in with `postalsys.com` once a day, carrying the usage report described under [What a Licensed Instance Sends Home](#what-a-licensed-instance-sends-home); `EENGINE_BEACON_DISABLED=true` stops the check-in.

A trial also switches on error reporting to the Sentry instance run by the EmailEngine developers (the `sentryEnabled` setting) until you set that setting yourself or activate a full license. See [Logging and monitoring](/docs/configuration/environment-variables) under the environment variables for how to point it at your own Sentry or keep it off.

**Best for:**

- Evaluating EmailEngine
- Testing integration
- Proof of concept
- Development and prototyping

:::tip[No Credit Card Needed]
Start using EmailEngine immediately. No sign-up, no credit card, no limitations during trial period.
:::

---

## Production Subscription

**Features:**

- **Unlimited accounts** - No restrictions
- **Unlimited EmailEngine instances** - Run as many as needed
- **Unlimited license keys** - Generate keys for all instances
- **Unlimited API calls** - No rate limits beyond technical constraints
- **All features included** - Same as trial, no feature tiers (the [limited licenses](#limited-licenses-developer-plan-and-starter) below are the exception)
- **Priority support** - Email support with faster response
- **Commercial use** - Deploy in production environments
- **Updates included** - All updates during subscription period
- **Source code access** - Self-hosted deployment

**Pricing:**

- [View current pricing and plans](https://postalsys.com/plans)
- Yearly or monthly subscription<Price monthly />
- Flat rate (not per-mailbox or per-instance)
- Payment via credit card or SEPA direct debit

**VAT (Value Added Tax):**

- VAT is added to all customers in Estonia
- VAT is added to EU customers without a valid VAT number
- EU business customers with a valid VAT number are exempt (reverse charge applies)
- Customers outside the EU are not charged VAT

**How it works:**

1. Purchase a **subscription** (not individual licenses)
2. Generate **unlimited license keys** for your EmailEngine instances
3. All keys remain valid as long as subscription is active
4. No additional costs per key, instance, account, or API call

## Limited licenses (Developer plan and Starter)

Since v2.94.0 EmailEngine also accepts limited license keys, issued for the free Developer plan and for the Starter tier. Such a key carries its tier and its limits, and the **License** page (`/admin/config/license`) lists them. A key that is not a limited one is not affected by anything in this section.

| Limit | Effect |
|-------|--------|
| Account cap | Adding an account at the cap is refused with `EAccountLimit`. Above the cap, for example after switching from a full license, the oldest accounts (by creation time) keep syncing and the rest are held: they do not connect, every operation on them answers `EAccountLimit` (HTTP 403), and a message queued for one is retried and goes out once the cap allows the account again. Nothing is deleted. The License page shows how many accounts are not connected |
| One worker of each kind | Every worker pool runs one worker and each queue runs with concurrency 1, whatever `EENGINE_WORKERS` and the other worker settings say. A change of this limit at runtime restarts the affected workers; the API worker follows at the next start |
| Error reports | Error reports go to the EmailEngine developers' Sentry, with email addresses and message content removed, whatever `sentryEnabled`, `sentryDsn` or `SENTRY_DSN` say. The **Configuration** > **Logging** page shows the setting as managed by the license |
| Usage report | The usage report is sent with every license check, even with `EENGINE_BEACON_DISABLED=true` |
| Developer plan notice | Admin pages show the banner "Developer plan: for development and evaluation only, not for production use", the hosted authentication form shows a footer saying the same, and the log carries the line at startup |

Which of these a key carries is decided when the key is issued; the License page shows the ones that apply.

**Online check.** A limited key is checked online like a subscription key, and works on one EmailEngine server at a time. The License page shows the **Server ID** that `postalsys.com` knows the instance by. EmailEngine pauses (syncing, sending and webhooks stop, the key, accounts and data are kept) when:

- the license server reports that the Developer plan behind the key has ended
- the license server reports that the key is tied to another server; release it on the [License keys](https://postalsys.com/licenses) page first
- the instance has not completed a successful online check for 14 days, counted from registration or the last success. It resumes as soon as a check succeeds, so make sure the instance can reach `postalsys.com`, directly or through the [HTTP proxy](/docs/deployment/security#outbound-connection-whitelist)

The License page names the reason and offers **Check again**; on a limited key that is not paused, **Check license now** runs a check on demand. The check state is kept per key, so switching to another key and back does not reset the 14 days.

## How Subscriptions Work

### Subscription vs License Keys

**Important distinction:**

- **Subscription:** Your yearly or monthly plan that you pay for at https://postalsys.com/
- **License Keys:** Individual keys generated from your subscription for each EmailEngine instance

**You buy one subscription, generate many keys.**

### Subscription Model

```mermaid
graph TB
    Sub[Subscription<br/>Billed yearly or monthly<br/>Flat rate]

    Sub --> Key1[License Key #1<br/>Production Server]
    Sub --> Key2[License Key #2<br/>Staging Server]
    Sub --> Key3[License Key #3<br/>Backup Instance]
    Sub --> Key4[License Key #4<br/>Customer A deployment]
    Sub --> Key5[License Key #5<br/>Customer B deployment]
    Sub -.-> More[... unlimited keys]

    style Sub fill:#e1f5ff
    style Key1 fill:#e8f5e9
    style Key2 fill:#e8f5e9
    style Key3 fill:#e8f5e9
    style Key4 fill:#e8f5e9
    style Key5 fill:#e8f5e9
    style More fill:#f5f5f5,stroke-dasharray: 5 5
```

**No additional costs for:**

- Number of license keys
- Number of EmailEngine instances
- Number of email accounts
- Number of API calls

**You only pay for the subscription.**

### What a Licensed Instance Sends Home

A subscription license is validated against `postalsys.com` at startup after an upgrade and periodically after that: the validation response sets the next check, at most 30 days out, and checks are never closer together than 24 hours. That request carries the license key, the EmailEngine version, a stable instance ID, and an anonymized feature beacon: which features are on, coarse magnitude tiers rather than exact counts, the mail providers in use, and runtime facts such as the Node.js version. It never carries email content, addresses, URLs, or credentials.

Set `EENGINE_BEACON_DISABLED=true` to drop the beacon from the request while keeping validation; a [limited license](#limited-licenses-developer-plan-and-starter) may require the beacon, and then ignores the variable. A perpetual license and a time-limited key other than a trial are verified offline and make no request at all. An active trial checks in once a day with the usage report, unless `EENGINE_BEACON_DISABLED` is set, and the answer never changes the trial.

An instance with no license or with a trial also asks `postalsys.com` which plans it is offered (`POST /licenses/offers`, carrying the EmailEngine version and the instance ID) when an admin opens the License page or the missing-license card, at most once a day. `EENGINE_BEACON_DISABLED=true` switches that off too.

Since EmailEngine 2.88.0, licenses of monthly plans are also checked at every start (at most once an hour). If the validation service reports that the subscription is not in good standing, it names a deadline, and the instance keeps working until then while rechecking hourly. See [Payment window](#payment-window) for how long that is and what happens after it. A network failure during validation is logged and retried; it never pauses anything.

See [Compliance and data handling](/docs/deployment/compliance) for the full outbound picture, including the optional features that reach other services.

## Getting Started

### Step 1: Try for Free

1. [Download and install EmailEngine](/docs/installation)
2. Start EmailEngine without license key
3. Access web interface at `http://localhost:3000`
4. Click **"Start a 14-day trial"** button in the dashboard
5. 14-day trial begins immediately
6. Full functionality, no limitations

![Unlicensed EmailEngine dashboard with the trial button](/img/screenshots/license-trial-button.png)
_A fresh, unlicensed installation shows the "Start a 14-day trial" button at the top of the dashboard_

### Step 2: Create Account (When Ready to Purchase)

1. Visit [https://postalsys.com/join](https://postalsys.com/join)
2. Enter your name, organisation, a business email address and a password of at least 12 characters
3. Click **Sign up** and confirm your email address from the verification email

### Step 3: Add Billing Information

1. Log in to your account at [https://postalsys.com/](https://postalsys.com/)
2. Navigate to **Billing** section: [https://postalsys.com/billing/info](https://postalsys.com/billing/info)
3. Add billing details: name, billing email, address, country, preferred currency (EUR or USD), and optionally an organisation name and an EU VAT number
4. Add a payment method (credit card or SEPA direct debit) under **Payment methods**

### Step 4: Subscribe to Plan

1. Go to [https://postalsys.com/billing](https://postalsys.com/billing) (or [https://postalsys.com/plans](https://postalsys.com/plans) before signing in)
2. Click **Select plan** on the plan that fits your needs
3. Check your billing details and click **Save and continue**
4. Review the order summary and click **Confirm plan**

**Upon successful payment:**

- Subscription is activated immediately
- "License Keys" section becomes available in your account
- You can now generate license keys

### Step 5: Generate License Keys

1. Log in to [https://postalsys.com/](https://postalsys.com/)
2. Navigate to **License Keys** section: [https://postalsys.com/licenses](https://postalsys.com/licenses)
3. Click **Create license key**
4. Choose the application and enter a hostname or an environment label (e.g., "emailengine.example.com", "production")
5. Click **Create license key**
6. Click **Download** next to the new key to save it as a `license-KEYID.txt` file

The page only shows the short license ID; the downloaded file holds the full key.

**You can generate as many license keys as you need at no additional cost.** There is no regenerate option: to replace a key, create a new one, install it, then delete the old one.

### Step 6: Activate License in EmailEngine

**Option 1: Web Dashboard (Recommended)**

1. Access web interface: `http://localhost:3000`
2. Navigate to **License** page: `http://localhost:3000/admin/config/license`
3. Paste the license key into the text field (or use **Upload license file**)
4. Click **Activate license**

![License configuration page](/img/screenshots/license-config-page.png)
_The License page accepts an uploaded license file or a pasted license key_

This is the easiest method for manual activation.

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

The invitation is valid for 28 days. Your plan sets the number of seats, and pending invitations count towards them. There are no roles: every member has full access to the subscription, license keys and invoices.

### Renewal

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

License keys issued for a monthly plan are signed with their own key, which only EmailEngine 2.88.0 and newer trust. Earlier releases cannot load them, so upgrade before switching. After a move from a yearly to a monthly plan, keys issued for the yearly plan stop validating at once: generate new keys on the [License keys](https://postalsys.com/licenses) page and register them in each instance.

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

A: 14 days from when you click the "Start a 14-day trial" button. Full functionality, no limitations, no credit card required.

**Q: What happens when trial expires?**

A: The IMAP, sending, SMTP server, webhook and IMAP proxy workers are stopped at the next license check; the API and the admin interface stay up and all data is preserved. Activate a license key, or a free [Developer plan](#limited-licenses-developer-plan-and-starter) key for development use, to restart the workers.

**Q: Can I extend the trial?**

A: Trial is fixed at 14 days. Contact support@postalsys.com if you need more evaluation time.

**Q: Do I need separate subscriptions for dev/staging/production?**

A: No. One subscription covers all environments. Generate separate license keys for each environment from the same subscription. Or use free trial for testing/development.

**Q: Can I share my subscription with others?**

A: If you're part of the same organization, yes. Invite them as team members. Each team member can manage license keys. Do not share subscriptions across different companies.

**Q: What happens if I cancel my subscription?**

A: Your subscription remains active until the end of the paid period, and all license keys keep working until then. At that date the subscription ends and EmailEngine pauses, with your accounts and data kept. You can resume the subscription before that date, or subscribe again later.

**Q: Do you offer refunds?**

A: No refunds are offered. Please use the 14-day free trial to fully evaluate EmailEngine before subscribing. The trial includes all features with no limitations, allowing you to thoroughly test the service for your use case.

---

### Business Questions

**Q: Can I resell EmailEngine as part of my SaaS?**

A: Yes, with active subscription. Your customers don't need individual subscriptions. You deploy EmailEngine with your license keys on your infrastructure.

Example: You build a CRM with email. You subscribe to EmailEngine. Your 1,000 customers use your CRM. You only need one subscription.

**Q: Do I need to buy separate subscriptions for each customer?**

A: No. One subscription covers all your deployments, regardless of how many customers you serve.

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

A: Pricing is in EUR or USD. The default follows your location (EUR in the EU), and you can choose either in your billing details until your first payment fixes it. See https://postalsys.com/plans for the price in each currency.

## See Also

- [Support](/docs/support) - Support channels and what a subscription covers
- [Compliance and data handling](/docs/deployment/compliance) - Everything an instance sends out
- [Prepared license](/docs/configuration/prepared-settings/license) - Activating a key without touching the interface
- [CLI reference](/docs/configuration/cli#license-management) - Importing and exporting keys from the command line
- [License API](/docs/api/get-v-1-license) - Reading, registering and removing a key over the API
