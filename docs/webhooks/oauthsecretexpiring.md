---
title: "oauthSecretExpiring"
sidebar_position: 27
description: "Webhook event sent when the client secret of a Microsoft OAuth2 app expires within 30 days, within 7 days, or has expired"
---

# oauthSecretExpiring

The `oauthSecretExpiring` webhook event is sent when the client secret of a Microsoft OAuth2 app is about to expire or has expired. When the secret expires, every account that uses the app fails authentication at its next token refresh, so this event is the time to create a new secret in Microsoft Entra and save it in EmailEngine.

Since v2.96.0. It is the first event about an OAuth2 app rather than an account: `account` is `null`.

## When This Event is Triggered

EmailEngine reads the end date of each Microsoft app's client secret from Microsoft Entra (providers `outlook` and `outlookService`), or uses the date entered by hand when it cannot read it. See [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry) for how the date is found.

The event is sent at three thresholds:

| `level` | Sent when |
|---------|-----------|
| `warning` | 30 days or fewer are left |
| `danger` | 7 days or fewer are left |
| `expired` | The end date has passed |

Each threshold is sent once per secret. EmailEngine evaluates the thresholds every 10 minutes, starting a minute after it starts, so the event arrives up to about 10 minutes after a threshold is reached. When a secret is first seen past a threshold, only the highest threshold it has reached is sent: a secret found with 5 days left sends `danger` and never `warning`.

A new secret starts over. A secret read from Microsoft Entra is tracked by its key ID, and an entered date by the date itself, so replacing the secret, or entering a different date, sends the thresholds again as the new date approaches.

These do **not** send it:

- A secret with more than 30 days left
- A secret whose date is not known: the check could not read it and no date was entered
- A secret that Microsoft Entra no longer lists for the app (shown as **Not listed** on the app's page)
- Apps of other providers

## Where It Is Delivered

Because the event belongs to no account, it goes only to:

- The global webhook URL, when its `webhookEvents` allowlist includes `oauthSecretExpiring` or `*`
- [Webhook routes](/docs/webhooks/webhook-routing) that are not bound to one account and whose filter takes the event

A webhook URL set on an account, and a route bound to an account, never receive it. Nothing is sent while webhooks are disabled. In the event pickers of the admin interface it is listed in its own group, **OAuth2 apps**.

## Payload Schema

### Top-Level Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `serviceUrl` | string | No | The configured EmailEngine service URL. Left out when the `serviceUrl` setting is empty |
| `account` | null | Yes | Always `null`: the event is about an OAuth2 app, not an account |
| `date` | string | Yes | ISO 8601 timestamp when the webhook was generated |
| `event` | string | Yes | Always `oauthSecretExpiring` |
| `data` | object | Yes | The app and its secret's expiry (see below) |

### Data Object Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `app` | string | Yes | ID of the OAuth2 app, as used in `/v1/oauth2/{app}` |
| `name` | string or null | Yes | Display name of the app |
| `provider` | string | Yes | `outlook` (delegated access) or `outlookService` (application access) |
| `expiresAt` | string | Yes | ISO 8601 timestamp when the client secret expires |
| `daysLeft` | number | Yes | Whole days left, rounded up, so a secret that ends later today has `1` left. `0` once expired |
| `level` | string | Yes | The threshold reached: `warning`, `danger` or `expired` |
| `source` | string | Yes | Where the date comes from: `graph` when read from Microsoft Entra, `manual` when entered by hand |

There is no event ID in the body. EmailEngine sends it in the `X-EE-Wh-Event-Id` request header. See [Delivery and Retries](/docs/webhooks/overview#delivery-and-retries).

## Example Payload

### 30 days left

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": null,
  "date": "2027-05-31T09:12:44.000Z",
  "event": "oauthSecretExpiring",
  "data": {
    "app": "AAABhaBPHscAAAAH",
    "name": "Production Outlook",
    "provider": "outlook",
    "expiresAt": "2027-06-30T09:00:00.000Z",
    "daysLeft": 30,
    "level": "warning",
    "source": "graph"
  }
}
```

### Expired, date entered by hand

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": null,
  "date": "2027-06-30T00:08:02.000Z",
  "event": "oauthSecretExpiring",
  "data": {
    "app": "AAABhaBPHscAAAAH",
    "name": "Production Outlook",
    "provider": "outlook",
    "expiresAt": "2027-06-30T00:00:00.000Z",
    "daysLeft": 0,
    "level": "expired",
    "source": "manual"
  }
}
```

## Handling the Event

```javascript
async function handleOAuthSecretExpiring(event) {
  // account is always null for this event
  const { app, name, expiresAt, daysLeft, level } = event.data;

  if (level === 'expired') {
    // Accounts on this app fail at their next token refresh until a new secret is saved
    return pageOnCall(`Client secret of OAuth2 app "${name || app}" has expired`);
  }

  await openTicket({
    title: `Rotate the client secret of OAuth2 app "${name || app}"`,
    due: expiresAt,
    priority: level === 'danger' ? 'high' : 'normal',
    body: `${daysLeft} days left. Create a new secret under Certificates & secrets in Microsoft Entra and save it in EmailEngine.`
  });
}
```

A handler that already keys work by account needs a branch for this event before it reads `event.account`.

## Relationship to Other Events

- **oauthSecretExpiring** with `level: "expired"` means the secret's end date has passed. Microsoft then refuses token requests made with it, and the accounts on the app fail authentication at their next token refresh, which sends [authenticationError](/docs/webhooks/authenticationerror) for each of them
- Saving a new secret is enough to recover those accounts: their users do not have to sign in again. The exception is an account that failed for longer than three days, which has been [switched off](/docs/webhooks/authenticationerror#parked-after-repeated-failures) and has to be resumed

## Related Events

- [authenticationError](/docs/webhooks/authenticationerror) - An account's token refresh failed, which is what an expired secret leads to

## See Also

- [Microsoft client secret expiry](/docs/accounts/oauth2-token-management#client-secret-expiry) - How EmailEngine reads the date, the admin warnings and entering the date by hand
- [Webhooks Overview](/docs/webhooks/overview) - Configuring the webhook URL and the `webhookEvents` allowlist
- [Webhook Routing](/docs/webhooks/webhook-routing) - Sending this event to its own destination
- [Monitoring](/docs/advanced/monitoring#oauth2-metrics) - The `oauth2_secret_expiry_timestamp_seconds` metric for alerting without webhooks
- [Get OAuth2 app API](/docs/api/get-v-1-oauth-2-app) - The same date as `secretExpiry`
