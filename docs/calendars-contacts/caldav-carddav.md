---
title: CalDAV and CardDAV Accounts
sidebar_position: 6
description: How EmailEngine finds the CalDAV and CardDAV servers of an IMAP account, the per-account DAV settings, how the login is sent, app passwords and the hosted form step, and meeting messages
keywords:
  - CalDAV
  - CardDAV
  - app password
  - iCloud calendar
  - Fastmail calendar
  - DAV discovery
---

# CalDAV and CardDAV Accounts

An IMAP account that is not signed in through a Google or Microsoft OAuth2 application gets its calendars and tasks from a CalDAV server and its contacts from a CardDAV server. This page covers how those servers are found, the account settings that override discovery, how the login is sent, and what EmailEngine does on servers that leave meeting messages to the client. The API itself is the same for every backend; see [Calendars, Contacts and Tasks](/docs/calendars-contacts).

An IMAP account signed in through a Google or Microsoft OAuth2 application uses the Google APIs or Microsoft Graph instead, and none of this page applies to it.

## Finding the servers

When the account's DAV settings name no server, EmailEngine discovers one the first time it is needed, separately for CalDAV and CardDAV. It considers two domains: the domain of the account's email address, and the registered domain of its IMAP host (`imap.example.co.uk` gives `example.co.uk`). Candidates are tried in this order, and the first one that answers with the account's principal wins:

1. A table of providers whose servers are well known but not published in DNS:

   | Email or IMAP domain | CalDAV | CardDAV |
   |----------------------|--------|---------|
   | `icloud.com`, `me.com`, `mac.com` | `https://caldav.icloud.com/` | `https://contacts.icloud.com/` |
   | `fastmail.com`, `fastmail.fm`, `messagingengine.com` | `https://caldav.fastmail.com/` | `https://carddav.fastmail.com/` |
   | `yahoo.com`, `ymail.com`, `aol.com` | `https://caldav.calendar.yahoo.com/` | none |
   | `gmx.net`, `gmx.de`, `gmx.at`, `gmx.ch` | `https://caldav.gmx.net/` | `https://carddav.gmx.net/` |
   | `gmx.com`, `gmx.co.uk`, `gmx.fr`, `gmx.es` | `https://caldav.gmx.com/` | `https://carddav.gmx.com/` |
   | `web.de` | `https://caldav.web.de/` | `https://carddav.web.de/` |
   | `mailbox.org` | `https://dav.mailbox.org/caldav/` | `https://dav.mailbox.org/carddav/` |
   | `posteo.de`, `posteo.net` | `https://posteo.de:8443/` | `https://posteo.de:8443/` |
   | `yandex.ru`, `yandex.com` | `https://caldav.yandex.ru/` | `https://carddav.yandex.ru/` |
   | `zoho.com` | `https://calendar.zoho.com/` | `https://contacts.zoho.com/` |
   | `zoho.eu` | `https://calendar.zoho.eu/` | `https://contacts.zoho.eu/` |

2. DNS service records (RFC 6764) on each domain: `_caldavs._tcp` / `_carddavs._tcp` for https and `_caldav._tcp` / `_carddav._tcp` for http, with the context path from the record's TXT `path=` entry, or `/.well-known/caldav` / `/.well-known/carddav` on the target host when there is none.
3. `https://<domain>/.well-known/caldav` (or `/.well-known/carddav`) on each domain.
4. The same well-known path on the IMAP host itself.

A server found this way is remembered for the account for 30 days. A discovery that found nothing is not tried again for an hour, so every request in that hour fails at once with the same error. Changing the account's DAV settings, or its IMAP login while it has no DAV login of its own, discards the remembered result.

[`GET /v1/autoconfig`](/docs/accounts/imap-smtp) reports `dav: { caldavUrl, carddavUrl }` when the domain's autoconfig document names CalDAV or CardDAV servers. EmailEngine does not apply those to an account by itself; pass them in the account's DAV settings if you want to skip discovery.

## Account DAV settings

The `dav` object of an account (`POST /v1/account`, `PUT /v1/account/{account}`) overrides discovery and the login:

| Field | Type | Description |
|-------|------|-------------|
| `caldavUrl` | string or null | CalDAV server or context URL, `https` or `http`. Discovered from the email domain when not set |
| `carddavUrl` | string or null | CardDAV server or context URL, `https` or `http`. Discovered from the email domain when not set |
| `auth.user` | string | Username for the CalDAV and CardDAV servers, when it differs from the IMAP login |
| `auth.pass` | string | Password, often an app password. Never returned: `GET /v1/account/{account}` masks it |
| `disabled` | boolean | `true` keeps the account from using CalDAV and CardDAV at all |

When `auth` is not given, the IMAP username and password are used.

An update that sends `auth` back with the same `user` and without `pass`, or with the mask `GET` returned in its place, keeps the stored password. That holds only while `caldavUrl` and `carddavUrl` stay as they were: an update that moves either URL has to send the password again, so a stored password is never sent to a server it was not given for.

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dav": {
      "caldavUrl": "https://caldav.fastmail.com/",
      "carddavUrl": "https://carddav.fastmail.com/",
      "auth": { "user": "ann@fastmail.com", "pass": "abcd1234efgh5678" }
    }
  }'
```

Changing `dav` restarts the account's calendar and contacts sync; the mail connection is not touched. With `disabled: true` the account has no calendar, contacts or tasks access: requests fail with `403 CalendarAccessMissing` (or the contacts or tasks code), and a feature with sync on reports [`accountScopesMissing`](/docs/calendars-contacts/webhooks#accountscopesmissing).

In the admin interface the same settings are in the **Calendars, contacts and tasks** section of the account's edit page, below the sync switches: **CalDAV server**, **CardDAV server**, **Username**, **Password** and **Do not use CalDAV and CardDAV for this account**. Empty servers mean discovery, an empty login means the IMAP login, and an empty password field keeps the stored one.

## How the login is sent

A discovered server is named by DNS records under the control of the address domain, and the first candidates are often the domain's own website (`/.well-known/caldav`), which may be run by someone other than the mail provider. EmailEngine therefore does not send the account's login with the first request:

- A request goes out **without credentials** first.
- The login follows only after a `401` response whose `WWW-Authenticate` header offers Basic authentication, and only to the **origin that issued that challenge**. Later requests to that origin carry it at once.
- The login is sent only over **https**, unless the operator set an `http` URL for the account in `caldavUrl` or `carddavUrl`; only that configured origin may receive it in the clear. An `http` candidate found through `_caldav._tcp` or `_carddav._tcp` is asked without it.
- A `401` that comes from where a redirect led is not answered on the original origin's behalf; discovery moves on to the new origin and takes the challenge there.

Every request is also held to the webhook egress policy (`EENGINE_WEBHOOK_EGRESS_POLICY`, which by default blocks the cloud instance metadata range; see [Environment Variables](/docs/configuration/environment-variables)), each redirect is checked against it before it is followed, and the `Authorization` header is dropped when a redirect leaves the origin. A CalDAV server on a private network needs a policy that allows it.

## Errors

| Code | Status | Meaning |
|------|--------|---------|
| `DavAuthenticationFailed` | 403 | A server refused the login. Many providers (iCloud, Fastmail, Yahoo, mailbox.org) need an app password for CalDAV and CardDAV; set it in `dav.auth` |
| `DavNotFound` | 404 | No CalDAV or CardDAV server was found. Set `caldavUrl` or `carddavUrl` |
| `DavNotConfigured` | 400 | The account has neither a DAV login nor an IMAP login to use |

A sync round that fails with one of these records it in the account's [status](/docs/calendars-contacts#checking-an-accounts-status) and tries again later.

## App passwords and the hosted form

Many providers accept the account password for IMAP only, and want an app password for calendars and contacts. The [hosted authentication form](/docs/accounts/hosted-authentication) checks for this before it creates an IMAP account, when new accounts sync calendars, contacts or tasks by default (any of the `calendarSyncDefault`, `contactSyncDefault` and `taskSyncDefault` settings is on):

1. When the server settings are submitted, before the account is created, the form asks the account's CalDAV server (or the CardDAV server, when only contacts sync by default) to accept the IMAP username and password. The candidates come from the email address domain only, never from the IMAP host the visitor typed, the requests are held to the `private` egress policy, and the check has 10 seconds.
2. If a server refuses the login, the form shows a **Try an app password for calendars and contacts** step. The visitor can enter an app password, which is checked the same way, or choose **Skip calendars and contacts**, which creates the account with `calendarSync`, `contactSync` and `taskSync` off; they can be switched on later.
3. An accepted app password is stored as the account's `dav.auth`, with the IMAP username.

If no server answers at all, the account is created and its servers are discovered when it first syncs. Nothing is stored by the check itself.

## Meeting messages

Microsoft 365 and Google send meeting invitations, updates, cancellations and replies themselves. A CalDAV server may or may not; EmailEngine checks whether it advertises `calendar-auto-schedule` (RFC 6638) when it finds the server.

When the server does not schedule:

- **Outgoing.** Creating, changing or deleting an event with attendees that the account organizes, and answering an invitation, makes EmailEngine email the iCalendar REQUEST, CANCEL or REPLY from the account through its own submit queue. The message is delivered like any other message the account sends: it is in the outbox and produces `messageSent` or `messageFailed`. `notify=none` sends nothing.
- **Incoming.** While `calendarSync` is on, a new email carrying a REQUEST, REPLY or CANCEL for an event the calendar already holds is applied to that event: an attendee's answer, the organizer's update, or the organizer's cancellation. It is applied only when the sender is the person the message speaks for (the attendee of a REPLY, the organizer of an update or cancellation) and the message is not older than what is stored, since an email proves nothing on its own. Nothing new is created from an email; a new invitation is stored only when the account answers it.

## Browsing an account that cannot be read

The **Calendars**, **Contacts** and **Tasks** pages of an account (see [Calendars and Events](/docs/calendars-contacts/calendars-and-events#in-the-admin-interface), [Contacts](/docs/calendars-contacts/contacts#in-the-admin-interface) and [Tasks](/docs/calendars-contacts/tasks#in-the-admin-interface)) read the provider live. When it cannot be read, for example because no CalDAV server was found or the server refused the login, the page says why, with the error message, and offers **Change sync and servers**, which opens the account's edit page at its calendar and contacts section. The page keeps its tabs, so the other two features can still be tried. An unexpected error is shown as "The provider did not answer. Try again later." without details; the reason is in the logs.

On the account's page, the **Calendars, contacts and tasks** card of a CalDAV account also lists its CalDAV server, CardDAV server and login, each showing "Discovered from the email domain" or "The IMAP login" when not set.

## See Also

- [Calendars, Contacts and Tasks](/docs/calendars-contacts) - backends, access, sync switches and the status endpoint
- [IMAP and SMTP Accounts](/docs/accounts/imap-smtp) - registering IMAP accounts and autodiscovery
- [Hosted Authentication](/docs/accounts/hosted-authentication) - the form the app password step is part of
- [Calendar, Contact and Task Webhooks](/docs/calendars-contacts/webhooks) - events and how sync works
