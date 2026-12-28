---
title: Email Authentication Testing
sidebar_position: 2
description: Verify DKIM, SPF, DMARC, BIMI, and ARC configuration by testing your email setup with EmailEngine's delivery test API
keywords:
  - dkim
  - spf
  - dmarc
  - bimi
  - arc
  - email authentication
  - deliverability
  - dns records
---

# Email Authentication Testing

A delivery test sends a message from an account to an outside mail server, and reports whether it passed SPF, DKIM and DMARC there, along with BIMI and ARC. Use it after you add an account, change DNS records, or register a [gateway](/docs/sending/smtp-gateways). You need no test address of your own.

## How It Works

1. You start a test for an account, [in the admin interface](#running-a-test-from-the-admin-interface) or [over the API](#starting-a-delivery-test).
2. EmailEngine asks the verification service at `api.nodemailer.com`, which is run by the [Ethereal Email](https://ethereal.email) project, for a single-use address.
3. EmailEngine sends one test message from the account to that address. The delivery is tried once, and EmailEngine does not upload a copy to the Sent Mail folder.
4. The service checks the authentication of the message as the receiving server.
5. You read the result, usually within a minute.

The message has to leave your own mail system for the test to mean anything: SPF is checked against the IP address the message comes from, and many servers add the DKIM signature on the way out. The test uses the same path as the account's other mail, which is SMTP, the Gmail API or Microsoft Graph, so the result is about the server that really sends it.

The test depends on the verification service. While the service is unavailable, tests fail. EmailEngine keeps its own record of the delivery for one hour, so read the result within that time.

## Running a Test from the Admin Interface

Open **Accounts**, select the account, and click **Delivery test** among the action buttons at the top of the page. The button is shown when the account can send mail: it has SMTP settings or an OAuth2 app, or at least one gateway is registered. When gateways exist, the button opens a menu instead: **Account mail server** sends through the account's own sending method (listed only when the account has one), and each gateway is listed by name below it.

The **Email delivery test** dialog then waits for the result, which can take several minutes depending on the mail server, and shows it as three collapsible panels, **SPF**, **DKIM** and **DMARC**. The summary line of each panel carries a badge that names the result, for example `pass`, `fail`, `softfail` or `none`, and is colored by outcome: green for `pass`, red for `fail`. The DKIM badge reads `pass` only for the primary signature when it is aligned with the From domain, and `pass, not aligned` when the signature verifies but its signing domain does not match the sender address. Expanding a panel shows the evaluated DNS record, the envelope address and IP address for SPF, every DKIM signature with its signing domain and selector, and the SPF and DKIM alignment for DMARC. Before EmailEngine v2.95.0 the summary badges showed a colored icon without the result text.

The dialog does not show BIMI or ARC results; read them from the API. If the test message cannot be queued or delivered, the dialog shows the error instead. Closing the dialog stops polling, and the test cannot be reopened from the admin interface.

## Starting a Delivery Test

```bash
curl -X POST "https://emailengine.example.com/v1/delivery-test/account/my-account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'
```

```json
{
  "success": true,
  "deliveryTest": "6420a6ad-7f82-4e4f-8112-82a9dad1f34d"
}
```

If the test message could not be queued, for example because the account has no SMTP configuration, the response is `{"error": "..."}` with the reason and no `success` or `deliveryTest` field.

## Using a Gateway

Without a `gateway`, the test message goes out the way the account normally sends. Name an [SMTP gateway](/docs/sending/smtp-gateways) to test the mail that you send through it:

```bash
curl -X POST "https://emailengine.example.com/v1/delivery-test/account/my-account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "gateway": "transactional-relay"
  }'
```

An unknown gateway ID is refused with `404`, and nothing is sent. The relay has to accept the account's address as the sender, since the test message uses it in the `From` header.

## Checking Test Results

Ask for the result with the test ID:

```bash
curl "https://emailengine.example.com/v1/delivery-test/check/6420a6ad-7f82-4e4f-8112-82a9dad1f34d" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Until the message has arrived, the answer is `{"success": false, "status": "pending"}`. Repeat the request every few seconds until `success` is `true`:

```json
{
  "success": true,
  "spf": {
    "status": {
      "result": "pass",
      "comment": "domain of sender designates 203.0.113.10 as permitted sender"
    },
    "rr": "v=spf1 include:_spf.example.com ~all"
  },
  "dkim": {
    "results": [
      {
        "signingDomain": "example.com",
        "selector": "default",
        "status": {
          "result": "pass",
          "aligned": "example.com"
        }
      }
    ]
  },
  "dmarc": {
    "status": {
      "result": "pass"
    },
    "domain": "example.com",
    "policy": "reject",
    "p": "reject",
    "rr": "v=DMARC1; p=reject; rua=mailto:dmarc@example.com",
    "alignment": {
      "spf": { "result": "example.com", "strict": false },
      "dkim": { "result": "example.com", "strict": false }
    }
  },
  "arc": {},
  "bimi": {},
  "mainSig": {
    "signingDomain": "example.com",
    "selector": "default",
    "status": {
      "result": "pass",
      "aligned": "example.com"
    }
  }
}
```

If EmailEngine's own delivery attempt failed, the check answers 500 with `Failed to deliver email`; there is no retry, so start a new test after fixing the sending configuration.

The per-protocol objects come straight from the verification service, so they carry more detail than shown here. The fields to build on are:

| Field | Meaning |
|-------|---------|
| `spf.status.result` | SPF outcome, one of the values in the table below |
| `spf.rr` | The SPF record that was evaluated |
| `dkim.results[]` | One entry per DKIM signature on the message, each with `signingDomain`, `selector`, and `status` |
| `dmarc.status.result` | DMARC outcome |
| `dmarc.policy` | The published policy that applies to this message (`none`, `quarantine` or `reject`): the organizational domain's `sp` for a subdomain that has one, otherwise `p`, which is reported separately |
| `dmarc.alignment.spf.result` / `dmarc.alignment.dkim.result` | The domain that aligned, or absent when that mechanism did not align. DMARC passes when either one aligns |
| `mainSig` | The DKIM signature EmailEngine treats as the primary one (see below) |

`status.aligned` on a DKIM result follows the same convention: it holds the aligned domain, or `false` when the signature does not align with the From domain.

:::tip[Read `mainSig` rather than picking a signature yourself]
A message can carry several DKIM signatures, and only some of them are aligned with the From domain. EmailEngine picks the meaningful one for you: the first signature that both passes and is aligned, otherwise the first that passes, otherwise the first result. When there are no signatures at all, `mainSig` is `{"status": {"result": "none"}}`, so the field is always safe to read.
:::

## Understanding Results

### DKIM (DomainKeys Identified Mail)

DKIM verifies that email content hasn't been modified and confirms the sender's domain.

| Status | Meaning |
|--------|---------|
| `pass` | DKIM signature verified successfully |
| `fail` | Signature verification failed (content modified or key mismatch) |
| `none` | No DKIM signature present |
| `temperror` | Temporary error during verification |
| `permerror` | Permanent error (invalid signature format) |

**Important:** Check `mainSig.status.aligned` - if `false`, DKIM may pass but still fail DMARC alignment.

### SPF (Sender Policy Framework)

SPF verifies that the sending server is authorized to send email for the domain.

| Status | Meaning |
|--------|---------|
| `pass` | Sending IP is authorized |
| `fail` | Sending IP is not authorized |
| `softfail` | IP not authorized but domain owner is testing |
| `neutral` | Domain owner has no assertion about the IP |
| `none` | No SPF record found |
| `temperror` | Temporary DNS error |
| `permerror` | Permanent error (invalid SPF record) |

### DMARC (Domain-based Message Authentication)

DMARC combines DKIM and SPF results with the domain's policy.

| Status | Meaning |
|--------|---------|
| `pass` | SPF or DKIM aligned with the From domain |
| `fail` | Neither SPF nor DKIM aligned |
| `none` | No DMARC record found for the domain |
| `temperror` | The DMARC record could not be looked up |

The `policy` field shows what the domain owner wants receiving servers to do with failing emails:
- `none` - Take no action (monitoring mode)
- `quarantine` - Mark as spam
- `reject` - Reject the email

### BIMI (Brand Indicators for Message Identification)

BIMI allows displaying brand logos in email clients.

| Status | Meaning |
|--------|---------|
| `pass` | Valid BIMI record with verified logo |
| `none` | No BIMI record found |
| `fail` | Invalid BIMI record or logo |

### ARC (Authenticated Received Chain)

ARC preserves authentication results when emails are forwarded.

| Status | Meaning |
|--------|---------|
| `pass` | Valid ARC chain |
| `none` | No ARC headers (email not forwarded) |
| `fail` | Broken or invalid ARC chain |

## Complete Testing Example

This script starts a test, waits for the result, and prints the three checks that decide whether mail is accepted:

```javascript
const API_URL = 'https://emailengine.example.com';
const TOKEN = 'YOUR_ACCESS_TOKEN';

const api = path =>
  fetch(`${API_URL}${path}`, {
    method: path.includes('/check/') ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: path.includes('/check/') ? undefined : '{}'
  }).then(res => res.json());

async function runDeliveryTest(accountId) {
  const { deliveryTest, error, message } = await api(`/v1/delivery-test/account/${accountId}`);
  if (!deliveryTest) throw new Error(error || message);

  // The message has to be delivered and analyzed, so results are not immediate
  for (let attempt = 0; attempt < 30; attempt++) {
    await new Promise(r => setTimeout(r, 4000));

    const result = await api(`/v1/delivery-test/check/${deliveryTest}`);
    if (result.status === 'pending') continue;
    if (!result.success) throw new Error(result.message || 'The delivery test failed');

    return {
      spf: result.spf?.status?.result,
      dkim: result.mainSig?.status?.result,
      dkimAligned: !!result.mainSig?.status?.aligned,
      dmarc: result.dmarc?.status?.result,
      policy: result.dmarc?.policy
    };
  }

  throw new Error('Delivery test did not complete in time');
}

const report = await runDeliveryTest('my-account');
console.log(report);
// { spf: 'pass', dkim: 'pass', dkimAligned: true, dmarc: 'pass', policy: 'reject' }
```

A DKIM signature that passes but is not aligned with the From domain does not count for DMARC, which is why `dkimAligned` is reported separately.

## Troubleshooting Authentication Issues

### DKIM Failures

- **Wrong DNS record** - Verify the DKIM public key is published at `selector._domainkey.yourdomain.com`
- **Key mismatch** - Ensure the private key used for signing matches the published public key
- **Modified content** - Check if email content is being modified by intermediate servers

### SPF Failures

- **Missing IP** - Add your sending server's IP to your SPF record
- **Too many lookups** - SPF has a 10 DNS lookup limit; flatten your record if needed
- **Wrong include** - Verify all `include:` statements point to valid SPF records

### DMARC Failures

- **Alignment issues** - The `From:` domain must align with DKIM or SPF domain
- **Missing record** - Publish a DMARC record at `_dmarc.yourdomain.com`
- **Start with p=none** - Use monitoring mode first to identify issues

## API Reference

For complete request/response schemas, see the API documentation:

- [Create delivery test](/docs/api/post-v-1-deliverytest-account-account) - `POST /v1/delivery-test/account/{account}`
- [Check test status](/docs/api/get-v-1-deliverytest-check-deliverytest) - `GET /v1/delivery-test/check/{deliveryTest}`

Over the [MCP endpoint](/docs/mcp) the same two operations are the `create_delivery_test` and `check_delivery_test` tools. `create_delivery_test` always sends through the account's own sending method, as it does not take a gateway.

## See Also

- [Inbox Placement Testing](/docs/sending/deliverability/inbox-placement-testing) - Test whether emails land in inbox or spam
- [SMTP Gateways](/docs/sending/smtp-gateways) - Registering the relay a test can be routed through
- [Bounce Detection](/docs/sending/deliverability/bounces) - The `auth_failure` bounces that a failing SPF or DKIM setup produces in real traffic
- [Webhooks](/docs/webhooks/overview) - The `messageSent` and `messageFailed` events the test message raises like any other
