---
title: Calendar, Contact and Task Webhooks
sidebar_label: Webhooks
sidebar_position: 5
description: Webhook events for calendar events, contacts and tasks, their payloads, and how calendar, contacts and tasks sync detects changes
keywords:
  - calendar webhooks
  - contact webhooks
  - task webhooks
  - calendarEventNew
  - sync
---

# Calendar, Contact and Task Webhooks

An account with calendar, contacts or task sync switched on sends webhooks when items change at the provider, whoever changed them: the user in their calendar client, another attendee, or your own application through the EmailEngine API. This page lists every event, what fires it and its payload, and then describes how sync finds the changes.

Sync is switched on per account and per feature with `calendarSync`, `contactSync` and `taskSync`; see [Enabling sync for an account](/docs/calendars-contacts#enabling-sync-for-an-account). An account with sync off sends none of these events, although the API still reads and writes its data.

## Events

| Event | Fires when |
|-------|-----------|
| `calendarEventNew` | A calendar event was created |
| `calendarEventUpdated` | A calendar event was changed |
| `calendarEventDeleted` | A calendar event, or one occurrence of a series, was deleted |
| `calendarNew` | A calendar was added to the account |
| `calendarDeleted` | A calendar was removed from the account |
| `calendarReset` | The provider could not report changes for a calendar and it was synced again from the start |
| `contactNew` | A contact was created |
| `contactUpdated` | A contact was changed |
| `contactDeleted` | A contact was deleted |
| `addressBookNew` | An address book or contact group was added |
| `addressBookDeleted` | An address book or contact group was removed |
| `addressBookReset` | The provider could not report changes for an address book and it was synced again from the start |
| `taskNew` | A task was created |
| `taskUpdated` | A task was changed, completed or reopened |
| `taskDeleted` | A task was deleted |
| `taskListNew` | A task list was added to the account |
| `taskListDeleted` | A task list was removed from the account |
| `taskListReset` | The provider could not report changes for a task list and it was synced again from the start |
| `accountScopesMissing` | Sync is on for a feature, but the account's authorization does not include the access it needs |
| `pimSyncError` | Calendar, contacts or tasks sync stopped for the account |

The events are delivered like every other webhook: to the webhook URL when the event is in the `webhookEvents` list (or the list is `*`), and to any [webhook route](/docs/webhooks/webhook-routing) whose filter takes it. They exist only while the feature is registered (see [Switching the feature off](/docs/calendars-contacts#switching-the-feature-off)). See [Webhooks](/docs/webhooks/overview) for delivery, retries and signatures.

## Payload envelope

Every event has the usual envelope, with the event details in `data`:

| Field | Type | Description |
|-------|------|-------------|
| `serviceUrl` | string or null | The configured service URL |
| `account` | string | Account ID |
| `date` | string | ISO 8601 timestamp when the webhook was generated |
| `event` | string | The event name |
| `data` | object | The event details, below |

The event ID is sent in the `X-EE-Wh-Event-Id` request header, not in the body.

## Calendar events

### calendarEventNew and calendarEventUpdated

`data` is the event as the API returns it (see [The event object](/docs/calendars-contacts/calendars-and-events#the-event-object)), with `calendar` naming the calendar it is in:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-11T08:02:41.338Z",
  "event": "calendarEventNew",
  "data": {
    "calendar": "AAMkAGI2Calendar=",
    "id": "AAMkAGI2TG93AAA=",
    "uid": "040000008200E00074C5B7101A82E008",
    "type": "single",
    "status": "confirmed",
    "title": "Quarterly planning",
    "location": "Room 4.12",
    "start": { "dateTime": "2027-01-12T07:00:00.000Z", "timeZone": "Europe/Tallinn" },
    "end": { "dateTime": "2027-01-12T08:00:00.000Z", "timeZone": "Europe/Tallinn" },
    "allDay": false,
    "organizer": { "name": "Ann Example", "address": "ann@example.com" },
    "attendees": [
      { "name": "Bob Example", "address": "bob@example.com", "role": "required", "status": "needs-action" }
    ],
    "self": { "organizer": true, "status": "accepted" },
    "busy": true,
    "etag": "DwAAABYAAAA"
  }
}
```

A recurring series is one item. A new or changed series is reported once, as `type` `series`; its plain occurrences are never reported on their own. An occurrence that differs from the series (`type` `exception`) is reported like any event.

`calendarEventUpdated` fires when the provider's version of the event (its ETag, or its last-modified time) changed. The payload is the event as it is now; the previous state is not included.

### calendarEventDeleted

`data` identifies the deleted event, with what the index remembered about it:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-11T09:15:02.120Z",
  "event": "calendarEventDeleted",
  "data": {
    "calendar": "AAMkAGI2Calendar=",
    "id": "AAMkAGI2TG93AAA=",
    "uid": "040000008200E00074C5B7101A82E008",
    "title": "Quarterly planning",
    "start": { "dateTime": "2027-01-12T07:00:00.000Z", "timeZone": "Europe/Tallinn" }
  }
}
```

| Field | Description |
|-------|-------------|
| `calendar` | Calendar ID |
| `id` | ID of the deleted event |
| `seriesId`, `recurrenceId` | For one cancelled occurrence of a series: the series and the occurrence's original start |
| `uid` | iCalendar UID, when known |
| `title` | Title, up to 200 characters, when known |
| `start` | Start, when known |

`uid`, `title` and `start` come from the sync index, so they are present only for an event the index held. For a cancelled occurrence the index did not hold, they are what the provider reports with the cancellation. A deletion made through the API of an event the index did not hold (an occurrence, for example) carries `calendar` and `id` alone.

### calendarNew, calendarDeleted and calendarReset

| Event | `data` |
|-------|--------|
| `calendarNew` | `{ calendar, name }` |
| `calendarDeleted` | `{ calendar, name }` |
| `calendarReset` | `{ calendar }` |

`calendarReset` means the provider no longer accepted the stored change cursor for the calendar. The calendar's index was dropped and rebuilt from a full read, which reports nothing, so changes made between the last successful round and the reset are not reported one by one. Re-read the calendar when you receive it.

## Contact events

### contactNew and contactUpdated

`data` is the contact as the API returns it (see [The contact object](/docs/calendars-contacts/contacts#the-contact-object)), with `addressBook` naming the address book it was found in:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-11T08:20:13.004Z",
  "event": "contactNew",
  "data": {
    "addressBook": "myContacts",
    "id": "c4859290147283371",
    "name": { "given": "Ann", "family": "Example", "full": "Ann Example" },
    "emails": [{ "type": "work", "address": "ann@example.com" }],
    "photo": false,
    "etag": "%EgcBAgkLEC43"
  }
}
```

On Google an address book is a contact group, and `myContacts` holds every contact, so a contact that is also in one of the user's groups is reported once for `myContacts` and once for each group. Removing a contact from a group is a `contactDeleted` for that group.

### contactDeleted

`data` is `{ addressBook, id, name }`. `name` is the contact's full name (or given and family name, or first email address) up to 200 characters, present when the index held the contact.

### addressBookNew, addressBookDeleted and addressBookReset

| Event | `data` |
|-------|--------|
| `addressBookNew` | `{ addressBook, name }` |
| `addressBookDeleted` | `{ addressBook, name }` |
| `addressBookReset` | `{ addressBook }` |

## Task events

### taskNew and taskUpdated

`data` is the task as the API returns it (see [The task object](/docs/calendars-contacts/tasks#the-task-object)), with `taskList` naming its list. Completing or reopening a task is a `taskUpdated`.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-12T10:00:04.771Z",
  "event": "taskUpdated",
  "data": {
    "taskList": "AAMkAGI2List=",
    "id": "AAMkAGI2Task=",
    "title": "Send the quarterly report",
    "status": "completed",
    "due": { "date": "2027-01-12" },
    "completed": "2027-01-12T10:00:00.000Z",
    "priority": "high",
    "updated": "2027-01-12T10:00:00Z"
  }
}
```

### taskDeleted

`data` is `{ taskList, id, title }`. `title` is up to 200 characters, present when the index held the task.

### taskListNew, taskListDeleted and taskListReset

| Event | `data` |
|-------|--------|
| `taskListNew` | `{ taskList, name }` |
| `taskListDeleted` | `{ taskList, name }` |
| `taskListReset` | `{ taskList }` |

## Sync status events

### accountScopesMissing

Sent when a sync round finds that the account's authorization has no access for a feature whose sync is on, typically an OAuth2 account that signed in before calendar, contacts or tasks access was added to its application:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-11T08:00:12.640Z",
  "event": "accountScopesMissing",
  "data": { "feature": "calendar" }
}
```

`feature` is `calendar`, `contacts` or `tasks`. It is sent once, when the feature's state becomes `needsConsent`, not on every round. Rounds keep running on schedule, and the feature syncs again once the account has signed in again and granted the scope. See [Access and OAuth2 scopes](/docs/calendars-contacts#access-and-oauth2-scopes).

### pimSyncError

Sent when sync of a feature stops for the account:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "account": "example",
  "date": "2027-01-11T08:31:40.002Z",
  "event": "pimSyncError",
  "data": {
    "feature": "contacts",
    "code": "IndexLimitExceeded",
    "error": "The contacts index of this account holds 50214 items, over the limit of 50000"
  }
}
```

It is sent when a calendar, address book or task list holds more items than the `pimIndexLimit` setting allows (code `IndexLimitExceeded`). The feature's state becomes `stopped` and no further rounds run until the account's sync rounds start again: when its connection is re-established, or when its calendar and contacts settings change. Raise `pimIndexLimit`, or switch the feature's sync off for the account.

A round that fails for any other reason does not send a webhook. It records `state: "error"` with the message and code in the [status endpoint](/docs/calendars-contacts#checking-an-accounts-status) and is retried, at the latest after five minutes.

## How sync works

Sync runs per account and per feature in the worker that holds the account, in rounds. A round lists the account's calendars, address books or task lists, asks the provider what changed in each since the stored cursor, compares the answer with the account's index, sends the webhooks, and stores the new cursor.

### What is and is not reported

- **The first round seeds the index and reports nothing**, the same way a new mail account does not report the messages already in it. A collection that is reset (see `calendarReset`) is reseeded silently too. Collections added to the account later are reported with `calendarNew`, `addressBookNew` or `taskListNew`.
- **One collection failing does not stop the others.** A calendar that cannot be read in a round is tried again in the next one. An authorization failure (401 or 403) ends the round.
- **Changes made through EmailEngine are reported at once.** Creating, updating, deleting, answering or importing an event, creating, updating, deleting or importing a contact, and creating, updating or deleting a task through the API send the same webhook a sync round would, with the same payload, when sync is on for the account. The index is updated at the same time, so the next round does not report the change again. Other changes made through the API (calendars, address books and task lists themselves, attachments, contact photos) are not reported at once; the next round reports what it finds changed.
- A [this and following](/docs/calendars-contacts/calendars-and-events#recurring-events) edit made through the API reports the new series as `calendarEventNew`. The shortened old series is reported by the next round.

### The calendar window

Calendars are synced inside a window from 90 days before today to a year after it, which moves with the days. Events outside it are not indexed and not reported. An event that only enters the window because the window moved is not reported either; one that is changed while inside it is.

### When rounds run

| Feature | Push | Without push |
|---------|------|--------------|
| Calendar | Microsoft 365 (Graph change subscriptions) and Google (Calendar watch channels) | Every `calendarSyncInterval` seconds (default 300) |
| Contacts | Microsoft 365 (Graph change subscriptions) | Every `contactSyncInterval` seconds (default 900) |
| Tasks | None | Every `contactSyncInterval` seconds (default 900) |

Each interval varies randomly by up to 25% either way, so accounts do not poll in step. CalDAV and CardDAV have no push, and neither do Google contacts.

Push needs EmailEngine to be reachable from the provider, so it is only set up while the `notificationBaseUrl` setting (or, when that is empty, the `serviceUrl` setting) is a public `https` address: not `localhost` or a `.local`, `.internal` or `.lan` name, and not a private or reserved IP address. Up to 25 collections of a feature get a subscription each; a feature with more, or one whose subscription the provider refused, is polled on the interval. With push working a notification starts a round within about half a second, and a round still runs every 30 minutes, since neither provider promises to deliver every notification. Notifications arrive at `/pim/notify/graph` and `/pim/notify/google` and are acted on only when they name a subscription stored for the account and carry its secret.

### Settings

| Setting | Environment variable | Default | Description |
|---------|----------------------|---------|-------------|
| `calendarSyncInterval` | `EENGINE_CALENDAR_SYNC_INTERVAL` | `300` | Seconds between calendar rounds of an account whose calendars have no push (60 to 86400) |
| `contactSyncInterval` | `EENGINE_CONTACT_SYNC_INTERVAL` | `900` | Seconds between contacts rounds, and between task rounds (60 to 86400) |
| `pimIndexLimit` | | `50000` | The most items the sync index may hold for one calendar, address book or task list (100 to 10000000). Past it the feature stops syncing for the account, see [`pimSyncError`](#pimsyncerror) |

The environment variables win over the settings. Set the settings with [`POST /v1/settings`](/docs/configuration/settings).

## See Also

- [Calendars, Contacts and Tasks](/docs/calendars-contacts) - sync switches, access and the status endpoint
- [Webhooks](/docs/webhooks/overview) - webhook configuration, delivery, retries and signatures
- [Webhook Routing](/docs/webhooks/webhook-routing) - sending calendar events to a URL of their own
- [Calendars and Events](/docs/calendars-contacts/calendars-and-events) - the event object the payloads carry
