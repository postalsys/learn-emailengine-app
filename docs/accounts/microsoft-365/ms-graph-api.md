---
title: MS Graph API Backend (Microsoft 365)
sidebar_label: MS Graph API Backend
sidebar_position: 4
description: How Microsoft 365 and Outlook accounts on the MS Graph API backend learn about changes, recover dropped notifications, report subscription failures and send mail
---

# MS Graph API Backend

An Outlook or Microsoft 365 account reaches its mailbox over the MS Graph API instead of IMAP and SMTP when its OAuth2 application uses the **MS Graph API** connection. That is the case for every account of an [application access](./outlook-client-credentials) app (`outlookService`), and for the accounts of a [delegated](./outlook-365) app (`outlook`) whose **Connection** card is set to **MS Graph API** (`baseScopes: "api"`).

This page describes what those accounts have in common, whichever way they were added: how EmailEngine learns about new and changed messages, what happens when that fails, and how sending differs from SMTP.

## Change Notifications

EmailEngine learns about new and changed messages through Microsoft Graph change notifications, which Microsoft delivers to two endpoints under the [Service URL](/docs/configuration/settings#service):

- `{serviceUrl}/oauth/msg/notification` - message change notifications
- `{serviceUrl}/oauth/msg/lifecycle` - lifecycle events (`reauthorizationRequired`, `subscriptionRemoved`, `missed`)

The **Change notifications** card of the OAuth2 app form and app page lists both URLs for the instance.

Both must accept anonymous HTTPS `POST` requests from Microsoft's servers. When the instance cannot be reached directly, set the `notificationBaseUrl` setting to a public proxy domain, and Graph posts to `https://<proxy-domain>/oauth/msg/...` instead; the Service URL must still be set. Microsoft validates the notification URL when the subscription is created. An instance behind a firewall or on a private network needs a reverse proxy or a tunnel.

Notifications are the only way EmailEngine learns about changed and deleted messages. An account without a working subscription finds new messages only through the [periodic recovery pass](#recovering-missed-notifications), or syncs nothing at all if its mailbox cannot be read.

A subscription is created when the account initializes, with the longest lifetime Graph allows for mail (4230 minutes, just under three days). An hourly pass renews it once less than 24 hours remain, and recreates it when it is missing or has expired. A creation or renewal that Graph refuses is retried three times, 30, 60 and 120 seconds apart. Since v2.80.0 the hourly pass then starts a new round of retries; earlier versions waited for a reconnect, so a tenant-side problem fixed an hour later went unnoticed.

A send-only account (one granted `Mail.Send` without read access, see [Choosing access levels](./outlook-365#choosing-access-levels)) creates no subscription and syncs no messages.

`GET /v1/account/{account}` reports the subscription as `outlookSubscription`: its `id`, its `expirationDateTime`, and a `state` object carrying `state` (`creating`, `created`, `renewing` or `error`), `time` (milliseconds since the epoch), `error`, `retryCount` and `createRetryCount`.

### Subscription Failures {#subscription-failures}

Once the fast retries are spent, EmailEngine checks whether it can still list the mailbox. Since v2.82.2 that check decides what happens next:

- **The mailbox can be listed** and the [periodic recovery pass](#recovering-missed-notifications) is on: the account stays `connected`, and new messages are found by that pass. Changes to and deletions of existing messages are not reported until a subscription works again. The failure stays visible in `outlookSubscription.state` (`state: "error"` and the reason in `error`), and the account page shows it as a warning.
- **The mailbox cannot be listed**, or the periodic pass is turned off: the account reports a [`connectError`](/docs/webhooks/connecterror) with the code `SubscriptionSetupError` (since v2.80.0), syncs nothing, and its API operations answer HTTP 503.

The hourly pass repeats the check while the subscription keeps failing, so an account moves between the two as the tenant changes, and the `connectError` is lifted as soon as a subscription is created, renewed or found to be healthy, or the mailbox can be listed again.

It is a connection error rather than an authentication error because the credential is not at fault: a tenant that has disabled the Exchange Online service principal (`AADSTS500014`) still refreshes tokens, and re-authorizing cannot help. Before v2.82.2 every subscription failure was reported as `connectError`, including one where the mailbox could still be read. Before v2.80.0 such an account kept reporting `connected` while receiving nothing.

A missing Service URL is not reported as an account error, since it applies to every account at once. Since v2.82.2 it shows in `outlookSubscription.state` as `Subscription failed: the Service URL is not set`; earlier versions only logged it.

A shared mailbox reached with delegated or direct access can never hold a subscription, because Microsoft allows a delegated token to subscribe only to the signed-in user's own mailbox. See [Shared mailboxes](./shared-mailboxes#ms-graph-api-backend).

## Recovering Missed Notifications

When Microsoft reports a `missed` lifecycle event, EmailEngine lists the messages received over the previous four hours, which is how long Graph retries a delivery before giving up, oldest first, and announces the ones it has not announced in the last six hours. Since v2.81.2 the request is stored before the webhook is answered, so it waits for the account's worker and is retried with backoff like any other failed change; **Run sync** on the account page and [`PUT /v1/account/{account}/sync`](/docs/api/put-v-1-account-account-sync) queue the same recovery. Earlier versions (since v2.67.0) looked back only to the last notification they had processed, dropped a second request within five minutes, and lost the request when no worker held the account.

Graph can also drop a notification without sending a `missed` event, while other notifications for the same mailbox keep arriving. Since v2.82.1 every connected account with read access runs the same recovery on a timer, every 10 minutes by default, starting where the previous pass finished, so a pass that finds nothing is a single listing request. [`EENGINE_OUTLOOK_FALLBACK_POLL_INTERVAL`](/docs/configuration/environment-variables#outlook-missed-notification-recovery) sets the interval, and `0` turns the pass off. Before v2.82.1, a message whose notification Graph dropped was announced only if someone ran a sync within four hours of its arrival.

To look further back than the usual window, send `since` with [`PUT /v1/account/{account}/sync`](/docs/api/put-v-1-account-account-sync) (since v2.82.1, Graph accounts only, at most 30 days back). Messages announced more than about six hours earlier are no longer remembered, so they are announced again with a new `messageNew` webhook.

A notification whose follow-up request fails with a 408, 429, 5xx or network error is deferred and retried after 1, 4, 16, 60, 60 and 60 minutes, surviving a restart (since v2.81.2). A message given up on after those attempts is reported as a `syncWarning` on the [account change stream](/docs/api/get-v-1-changes).

## Sending and Uploading

- A message is sent through `/sendMail` as raw MIME, which ignores the `from` address. Set `useStructuredFormat=true` on the submit request to send as structured JSON, which honors `from` but does not preserve calendar invites and other special MIME parts; see [Sending API](/docs/api-reference/sending-api).
- Since v2.82.0, a reply or forward uploaded with `POST /v1/account/{account}/message` keeps its `In-Reply-To` and `References` headers, set through the MAPI properties Exchange builds them from. Earlier versions rejected the upload with `InvalidInternetMessageHeader`, because Graph accepts only `x-` prefixed names in `internetMessageHeaders`.

## Search

The default `$filter` mode cannot search `to`, `cc`, `bcc`, body text or message size. The `$search` mode, enabled per request with `useOutlookSearch`, reaches those fields but returns at most 1,000 results, reports no total, and orders by relevance rather than date. [Searching Messages](/docs/receiving/searching) lists which search terms each backend supports.

## Throttling

Microsoft Graph throttles per app and per mailbox rather than by connection; see [Microsoft Graph throttling limits](https://learn.microsoft.com/en-us/graph/throttling-limits). EmailEngine retries a throttled request with backoff on its own.

## See Also

- [Outlook delegated access](./outlook-365) - Setting up an app users sign in to
- [Outlook application access](./outlook-client-credentials) - Setting up client credentials for every mailbox of a tenant
- [Shared mailboxes](./shared-mailboxes) - Why a shared mailbox gets no change notifications without application access
- [connectError webhook](/docs/webhooks/connecterror) - The event sent for `SubscriptionSetupError`
- [Performance tuning](/docs/advanced/performance-tuning) - Limits that apply to large deployments
