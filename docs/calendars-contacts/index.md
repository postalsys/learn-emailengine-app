---
title: Calendars, Contacts and Tasks
sidebar_label: Overview
sidebar_position: 1
description: Read and change the calendars, contacts and tasks of connected accounts through Microsoft Graph, Google APIs and CalDAV/CardDAV, with webhooks for changes
keywords:
  - calendar API
  - contacts API
  - tasks API
  - CalDAV
  - CardDAV
  - Microsoft To Do
  - Google Calendar
---

# Calendars, Contacts and Tasks

EmailEngine reads and changes the calendars, contacts and tasks of the email accounts it already holds. The same account ID, access tokens and webhook configuration that serve mail serve these too, and the API has one data model whichever provider is behind the account.

:::info[Release history]
Calendars, contacts and tasks shipped in EmailEngine v2.93.0 (2026-12-08). The feature is registered by default; see [Switching the feature off](#switching-the-feature-off).
:::

## Supported backends

The backend is chosen by who runs the account, not by how its mail is read:

| Account | Backend | Calendars | Address books | Task lists |
|---------|---------|-----------|---------------|------------|
| Microsoft Graph account, or an IMAP account signed in through a Microsoft OAuth2 application | Microsoft Graph | Outlook calendars | Contact folders | Microsoft To Do lists |
| Gmail API account, or an IMAP account signed in through a Google OAuth2 application | Google APIs | Google Calendar | Contact groups (People API) | Google Tasks lists |
| Any other IMAP account | CalDAV and CardDAV | CalDAV calendars | CardDAV address books | CalDAV calendars that hold tasks (VTODO) |

An Outlook account read over IMAP holds an access token for the IMAP resource, so EmailEngine redeems its refresh token for a separate Microsoft Graph token for these requests. A Google token covers every Google API the user consented to, so a Gmail account read over IMAP uses its own token.

For IMAP accounts the CalDAV and CardDAV servers are discovered from the email domain, or set per account. See [CalDAV and CardDAV Accounts](/docs/calendars-contacts/caldav-carddav).

## How it works

Content is never copied into EmailEngine. Every API request and every page in the admin interface reads the provider live, through the worker that holds the account, so it uses the account's own token handling, network route and retries, the same as mail requests do.

What EmailEngine does keep, and only for features with sync switched on, is a small index per account: for each calendar, address book or task list the provider's change cursor, and for each item its ID, its version (the provider's ETag or last-modified time) and a short label used to report a deletion (an event's title and start, a contact's name, a task's title, each cut to 200 characters). The index is what tells a new item from a changed one, and it lives under the account's own Redis keys, so deleting the account removes it.

Sync is what produces the [webhooks](/docs/calendars-contacts/webhooks). Reading and writing through the API works with sync on or off.

## Enabling sync for an account

Each feature has its own switch on the account:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `calendarSync` | boolean | `false` | Sync calendars and send calendar webhooks for this account |
| `contactSync` | boolean | `false` | Sync contacts and send contact webhooks for this account |
| `taskSync` | boolean | `false` | Sync tasks and send task webhooks for this account |

Set them when registering the account (`POST /v1/account`) or on an existing one:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "calendarSync": true,
    "contactSync": true,
    "taskSync": false
  }'
```

Changing a switch, or the account's DAV settings, restarts the account's calendar and contacts sync without touching its mail connection. Switching a feature off stops its sync rounds and drops its index. `GET /v1/account/{account}` returns the three switches, always as booleans.

In the admin interface the switches are in the **Calendars, contacts and tasks** section of the account's edit page:

![Calendars, contacts and tasks section of the account edit form](/img/screenshots/pim-sync-settings.png)

### Defaults for new accounts

Three settings decide the switches of a new account whose registration does not set them. All three default to `false`, and they are set through [`POST /v1/settings`](/docs/configuration/settings):

| Setting | Description |
|---------|-------------|
| `calendarSyncDefault` | Sync calendars of a new account that does not say itself |
| `contactSyncDefault` | Sync contacts of a new account that does not say itself |
| `taskSyncDefault` | Sync tasks of a new account that does not say itself |

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "calendarSyncDefault": true,
    "contactSyncDefault": true
  }'
```

When any of them is on, the [hosted authentication form](/docs/accounts/hosted-authentication) checks an IMAP account's CalDAV or CardDAV login before creating the account. See [App passwords and the hosted form](/docs/calendars-contacts/caldav-carddav#app-passwords-and-the-hosted-form).

The settings that pace sync (`calendarSyncInterval`, `contactSyncInterval`, `pimIndexLimit`) are described in [How sync works](/docs/calendars-contacts/webhooks#how-sync-works).

## Checking an account's status

`GET /v1/account/{account}/calendar-contacts` reports, per feature, which backend serves the account, what access its authorization carries, whether sync is on, and how the last sync round went:

```bash
curl "https://emailengine.example.com/v1/account/example/calendar-contacts" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "calendar": {
    "access": "write",
    "sync": true,
    "updated": "2027-01-12T09:14:03.120Z",
    "state": "synced",
    "collections": 3,
    "kind": "graph"
  },
  "contacts": {
    "access": "read",
    "sync": true,
    "updated": "2027-01-12T09:14:05.512Z",
    "state": "synced",
    "collections": 1,
    "kind": "graph"
  },
  "tasks": {
    "access": "none",
    "sync": false,
    "kind": "graph"
  }
}
```

| Field | Description |
|-------|-------------|
| `access` | `write`, `read` or `none`: what the account's authorization allows for the feature |
| `sync` | The account's sync switch for the feature |
| `kind` | The backend: `graph`, `google` or `dav` |
| `state` | Result of the last sync round: `synced`, `error` (the round failed and is retried), `stopped` (sync stopped, see [`pimSyncError`](/docs/calendars-contacts/webhooks#pimsyncerror)) or `needsConsent` (the authorization lacks the access, see [`accountScopesMissing`](/docs/calendars-contacts/webhooks#accountscopesmissing)). Absent before the first round |
| `updated` | When `state` was recorded |
| `collections` | How many calendars, address books or task lists the last successful round synced |
| `error`, `code` | Message and code of the last failure, with `state` `error` or `stopped` |

A request refused with a 403 for missing access can be checked against `access`. The account's page in the admin interface shows the same information in its **Calendars, contacts and tasks** card, with a **Browse** link per feature.

## Access and OAuth2 scopes

Access is decided per feature:

- **OAuth2 accounts** (Gmail API, Microsoft Graph, and IMAP accounts signed in through OAuth2) have the access the scopes they granted at sign-in carry. A read-only scope gives `read`, a read-write scope gives `write`.
- **Service accounts and client credentials** (Google service accounts with domain-wide delegation, Microsoft Graph applications using client credentials) have the access their OAuth2 application record names, since the grant is made by an administrator, not by the user.
- **CalDAV and CardDAV accounts** have `write` access, unless the account's DAV settings switch DAV off (`dav.disabled`), which makes it `none`.

A request without the access it needs fails with a 403: `CalendarAccessMissing`, `ContactsAccessMissing` or `TasksAccessMissing` when the authorization has none, `ReadOnlyAccess` when it has read access and the request changes something.

### Asking for the scopes

An OAuth2 application asks for calendar, contacts and tasks access only when you choose it. Each feature is a three-way choice on the application, stored as `calendarAccess`, `contactsAccess` and `tasksAccess`, each `none`, `read` or `write`. An application created before v2.93.0, or one where nothing was chosen, has `none` for all three, so existing applications keep exactly the scopes they had.

| Feature | Level | Google scope | Microsoft Graph permission |
|---------|-------|--------------|----------------------------|
| Calendar | read | `https://www.googleapis.com/auth/calendar.readonly` | `Calendars.Read` |
| Calendar | write | `https://www.googleapis.com/auth/calendar` | `Calendars.ReadWrite` |
| Contacts | read | `https://www.googleapis.com/auth/contacts.readonly` | `Contacts.Read` |
| Contacts | write | `https://www.googleapis.com/auth/contacts` | `Contacts.ReadWrite` |
| Tasks | read | `https://www.googleapis.com/auth/tasks.readonly` | `Tasks.Read` |
| Tasks | write | `https://www.googleapis.com/auth/tasks` | `Tasks.ReadWrite` |

Microsoft permissions are requested on the Graph resource of the application's cloud (`https://graph.microsoft.com` for the global cloud). Only the user's own data is requested: no shared-calendar scopes, no other users' contacts, no directory.

In the admin interface the choice is in the **Access** card of the OAuth2 application's page, one row each for calendars, contacts and tasks, with the exact scopes each level requests beside it:

![Calendar, contacts and tasks rows of the OAuth2 application Access card](/img/screenshots/oauth2-pim-access.png)

The scopes also have to be granted at the provider: added to the Data Access page of the Google Auth Platform (or authorized for the service account's client ID under domain-wide delegation), or added under API permissions of the Microsoft Entra app registration (as application permissions with admin consent for a client credentials application). A Google project also has to enable the **Google Calendar API**, **People API** and **Google Tasks API** for the features it uses, or the requests fail with the scopes granted.

Accounts keep the scopes they granted when they signed in. After access is added to an application, each account has to sign in again to grant it; until then a sync round reports [`accountScopesMissing`](/docs/calendars-contacts/webhooks#accountscopesmissing) and the account page shows **Consent needed**. See [OAuth2 Configuration](/docs/accounts/oauth2-setup) for setting up applications.

### Access tokens

A full-access API token reaches every calendar, contacts and tasks endpoint. A token narrowed with a permissions record reaches them only if the record names the `calendar`, `contacts` or `tasks` group, so tokens narrowed before v2.93.0 do not gain access. A write on the `calendar` group can email the attendees of an event, since the provider sends the invitations. See [Access Tokens](/docs/api-reference/access-tokens).

## Common API conventions

- Every endpoint names the account: `/v1/account/{account}/...`.
- `primary` names the account's default calendar, address book or task list in every path that takes one.
- IDs come from the provider (CalDAV and CardDAV IDs are the base64url-encoded resource path). URL-encode them when you put them in a path.
- Listings of events, contacts and tasks are paged with `page` (from 0) and `pageSize` (default 100). The response carries `total`, `page` and `pages`.
- Events and contacts take a `metadata` object of your own key-value pairs (at most 20 keys, values up to 1024 characters), stored with the provider. Other software with access to the mailbox can read them. Listings filter on it with `metadataKey` and `metadataValue`.
- Creating an event takes an `Idempotency-Key` header, so a retried request returns the event the first one created.
- The `X-EE-Timeout` header sets the request timeout, as on other account endpoints.

The endpoints are grouped under the Calendar, Contacts and Tasks tags of the [API reference](/docs/api/emailengine-api).

## AI agents (MCP)

The [MCP endpoint](/docs/mcp) offers tools for calendars (`list_calendars`, `list_events`, `get_event`, `create_event`, `update_event`, `delete_event`, `respond_to_event`, `get_free_busy`), contacts (`list_address_books`, `list_contacts`, `search_contacts`, `get_contact`, `create_contact`, `update_contact`, `delete_contact`) and tasks (`list_task_lists`, `list_tasks`, `get_task`, `create_task`, `update_task`, `delete_task`). They ride on the `mcp` scope but are granted in a consent section of their own (Read-only, Calendar assistant, Full access), so an agent can be given mail without calendars or the other way round. See [Access Control](/docs/mcp/access-control).

## Switching the feature off

The feature is registered by default. Set `EENGINE_CALENDAR_CONTACTS_ENABLED=false` (or `--calendarContacts.enabled=false`, or `enabled = false` under `[calendarContacts]` in the configuration file) to leave it out entirely: the routes, the account and OAuth2 application fields, the admin pages, the webhook events and the MCP tools do not exist on such an instance. See [Environment Variables](/docs/configuration/environment-variables).

## Limitations

- **Microsoft 365 contact lists** (contact groups inside a contact folder) are not available, because Microsoft Graph has no API for them.
- **Microsoft 365 always notifies attendees.** A change to an event with attendees always emails them, and `notify=none` is refused for such an event.
- **Google event attachments** are links to Drive files. They are listed, but cannot be downloaded, added or removed through the API.
- **CalDAV free/busy** covers the account's own addresses only.
- **Calendar changes are reported inside a window**, 90 days back and a year ahead. See [How sync works](/docs/calendars-contacts/webhooks#how-sync-works).

Provider differences of single operations are listed on the pages that describe them.

## See Also

- [Calendars and Events](/docs/calendars-contacts/calendars-and-events) - calendars, events, recurring series, invitations, free/busy and iCalendar
- [Contacts](/docs/calendars-contacts/contacts) - address books, contacts, search, vCard and photos
- [Tasks](/docs/calendars-contacts/tasks) - task lists, due dates, priorities and completion
- [Calendar, Contact and Task Webhooks](/docs/calendars-contacts/webhooks) - every event, its payload, and how sync works
- [CalDAV and CardDAV Accounts](/docs/calendars-contacts/caldav-carddav) - discovery, DAV settings, app passwords and the hosted form
- [OAuth2 Configuration](/docs/accounts/oauth2-setup) - setting up the applications OAuth2 accounts sign in through
