---
title: Calendars and Events
sidebar_position: 2
description: List calendars and events, create and change events with attendee notifications, edit recurring series, answer invitations, check free/busy and import or export iCalendar
keywords:
  - calendar API
  - events API
  - recurring events
  - free/busy
  - iCalendar
  - RSVP
---

# Calendars and Events

The calendar endpoints read and change the calendars of a connected account and the events in them, on Microsoft 365 (Microsoft Graph), Google Calendar and CalDAV servers, with one event shape for all three. Which accounts have calendars, and the access they need, is covered in [Calendars, Contacts and Tasks](/docs/calendars-contacts).

Every request is read from or written to the provider live. A request changing something needs `write` calendar access, a read needs `read` or `write`; see [Access and OAuth2 scopes](/docs/calendars-contacts#access-and-oauth2-scopes).

## Endpoints

Every path starts with `/v1/account/{account}`. The links open the reference of each endpoint, with its full schema.

| Request | Description |
|---------|-------------|
| [`GET /calendars`](/docs/api/get-v-1-account-account-calendars) | List calendars |
| [`POST /calendars`](/docs/api/post-v-1-account-account-calendars) | Create a calendar |
| [`GET /calendar/{calendar}`](/docs/api/get-v-1-account-account-calendar-calendar) | Get a calendar |
| [`PUT /calendar/{calendar}`](/docs/api/put-v-1-account-account-calendar-calendar) | Update a calendar |
| [`DELETE /calendar/{calendar}`](/docs/api/delete-v-1-account-account-calendar-calendar) | Delete a calendar and every event in it |
| [`GET /events`](/docs/api/get-v-1-account-account-events) | List events of every calendar in a time window |
| [`GET /calendar/{calendar}/events`](/docs/api/get-v-1-account-account-calendar-calendar-events) | List events of one calendar in a time window |
| [`POST /calendar/{calendar}/event`](/docs/api/post-v-1-account-account-calendar-calendar-event) | Create an event |
| [`POST /calendar/{calendar}/event/import`](/docs/api/post-v-1-account-account-calendar-calendar-event-import) | Import an event from iCalendar |
| [`GET /calendar/{calendar}/event/{event}`](/docs/api/get-v-1-account-account-calendar-calendar-event-event) | Get an event |
| [`PUT /calendar/{calendar}/event/{event}`](/docs/api/put-v-1-account-account-calendar-calendar-event-event) | Update an event |
| [`DELETE /calendar/{calendar}/event/{event}`](/docs/api/delete-v-1-account-account-calendar-calendar-event-event) | Delete or cancel an event |
| [`POST /calendar/{calendar}/event/{event}/rsvp`](/docs/api/post-v-1-account-account-calendar-calendar-event-event-rsvp) | Answer an event invitation |
| [`GET /calendar/{calendar}/event/{event}/ics`](/docs/api/get-v-1-account-account-calendar-calendar-event-event-ics) | Download an event as iCalendar |
| [`GET /calendar/{calendar}/event/{event}/attachments`](/docs/api/get-v-1-account-account-calendar-calendar-event-event-attachments) | List event attachments |
| [`POST /calendar/{calendar}/event/{event}/attachments`](/docs/api/post-v-1-account-account-calendar-calendar-event-event-attachments) | Add an event attachment |
| [`GET /calendar/{calendar}/event/{event}/attachment/{attachment}`](/docs/api/get-v-1-account-account-calendar-calendar-event-event-attachment-attachment) | Download an event attachment |
| [`DELETE /calendar/{calendar}/event/{event}/attachment/{attachment}`](/docs/api/delete-v-1-account-account-calendar-calendar-event-event-attachment-attachment) | Delete an event attachment |
| [`POST /freebusy`](/docs/api/post-v-1-account-account-freebusy) | Check free/busy |

`primary` names the account's default calendar wherever a `{calendar}` is expected. IDs come from the provider; URL-encode them in a path.

## Calendars

### Listing calendars

```bash
curl "https://emailengine.example.com/v1/account/example/calendars" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "calendars": [
    {
      "id": "AAMkAGI2Calendar=",
      "name": "Calendar",
      "description": null,
      "color": "#0b8043",
      "timeZone": "Europe/Tallinn",
      "primary": true,
      "readOnly": false,
      "owner": { "name": "Ann Example", "address": "ann@example.com" },
      "components": ["event"],
      "capabilities": { "rename": true, "delete": false, "update": ["name"] }
    }
  ]
}
```

The listing holds every calendar the provider has for the account, its own and those shared with it.

| Field | Description |
|-------|-------------|
| `id` | Calendar ID |
| `name`, `description`, `color`, `timeZone` | As the provider stores them; `null` where it has none |
| `primary` | Whether this is the default calendar, the one `primary` stands for |
| `readOnly` | Whether the account can only read the calendar |
| `owner` | `{ name, address }` of the owner, where the provider says |
| `components` | What the calendar holds: `event`, and on CalDAV also `task` for a calendar that holds tasks |
| `capabilities` | `rename` and `delete` say whether the account may rename or delete the calendar; `update` lists the fields `PUT` may change |

On CalDAV the default calendar is the first writable calendar that holds events. A CalDAV collection that holds only tasks is a [task list](/docs/calendars-contacts/tasks).

### Creating, updating and deleting calendars

`POST /v1/account/{account}/calendars` takes `name` (required), `description` and `timeZone`, and returns the calendar as stored:

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/calendars" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Projects" }'
```

Only Google keeps `description` and `timeZone` of a new calendar; Microsoft 365 and CalDAV create it with the name alone.

`PUT /v1/account/{account}/calendar/{calendar}` changes the fields given. Only Google accounts can change the description and time zone of a calendar; on Microsoft 365 and CalDAV a calendar can only be renamed, and a request changing anything else fails with `400 UnsupportedOperation`. `capabilities.update` of the calendar lists what its provider allows.

`DELETE /v1/account/{account}/calendar/{calendar}` deletes the calendar and every event in it, and returns `{ "deleted": true }`. On Microsoft 365 and Google `capabilities.delete` is false for the default calendar.

## The event object

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Event ID |
| `calendar` | string | ID of the calendar the event is in |
| `uid` | string or null | iCalendar UID, shared by every copy of the event (the organizer's and each attendee's) |
| `type` | string | `single`, `series` (the series of a recurring event), `occurrence` (one occurrence of a series) or `exception` (an occurrence that differs from the series) |
| `seriesId` | string or null | The series an occurrence or exception belongs to |
| `recurrenceId` | object or null | The original start of an occurrence or exception, as a [time](#times) |
| `status` | string | `confirmed`, `tentative` or `cancelled` |
| `title`, `description`, `location` | string or null | The description is plain text |
| `start`, `end` | object | [Times](#times) |
| `allDay` | boolean | Whether the event takes whole days |
| `recurrence` | array | RRULE lines of a series (on CalDAV also EXDATE and RDATE), for example `RRULE:FREQ=WEEKLY;BYDAY=TU` |
| `organizer` | object or null | `{ name, address }` |
| `attendees` | array | `{ name, address, role, status }`: `role` is `required`, `optional`, `resource` or `chair`; `status` is `needs-action`, `accepted`, `tentative`, `declined` or `delegated` |
| `self` | object | `organizer`: whether the account organizes the event; `status`: the account's own answer |
| `busy` | boolean | Whether the time shows as busy |
| `visibility` | string | `default` or `private` |
| `reminders` | array | `{ minutesBefore }` entries |
| `conference` | object or null | `{ provider, url }` of the online meeting |
| `kind` | string | Google only: `default`, `outOfOffice`, `focusTime`, `workingLocation`, `birthday` or `fromGmail` |
| `created`, `updated` | string or null | Timestamps from the provider |
| `etag` | string or null | The provider's version of the event |
| `metadata` | object | Your own key-value pairs, see below |
| `providerData` | object | Fields only one provider has |

### Times

A time is an object with either `dateTime` or `date`, and an optional `timeZone`:

- `dateTime` with an offset or `Z` is an instant. Without one it is a wall time in `timeZone`.
- `date` (`YYYY-MM-DD`) is a calendar date, for an all-day event. The end date of an all-day event is exclusive: a one-day event on 12 January ends on `2027-01-13`.
- `timeZone` is an IANA zone name; Windows zone names are accepted on input.

Responses give the instant in UTC in `dateTime`, with the event's own zone in `timeZone`.

When an event is created without an end, a timed event lasts an hour and an all-day event a day. These times are refused with a 400:

- `InvalidEventTimes`: one of start and end is a date and the other a date-time, or the end is before the start.
- `InvalidDateTime`: a date or date-time that cannot be read.
- `InvalidTimeZone`: an unknown time zone name.

### Provider differences in stored fields

| Field | Microsoft 365 | Google |
|-------|---------------|--------|
| `reminders` | One per event: the first entry is stored, the others are dropped | An event that follows the calendar's default reminders reads as `[]` |
| `visibility` | Personal and confidential events read as `private` | Confidential events read as `private` |
| Attendee `role` | `chair` is stored as `required` | `chair` is stored as `required`, and the organizer reads as `chair` |

### Metadata

`metadata` holds up to 20 keys of your own, each value a string of at most 1024 characters, stored with the provider: an extended property on Microsoft 365, a private extended property on Google, an `X-EMAILENGINE-METADATA` property on CalDAV. Other software with access to the mailbox can read it. Use it to tie an event to a record in your own system, and filter listings on it with `metadataKey` and `metadataValue`.

## Listing events

Events are listed inside a time window of at most 400 days, either across every calendar of the account or for one calendar:

```bash
curl "https://emailengine.example.com/v1/account/example/events?start=2027-01-01T00:00:00Z&end=2027-02-01T00:00:00Z" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "events": [
    {
      "id": "AAMkAGI2TG93AAA=",
      "calendar": "AAMkAGI2Calendar=",
      "uid": "040000008200E00074C5B7101A82E008",
      "type": "occurrence",
      "seriesId": "AAMkAGI2Series=",
      "status": "confirmed",
      "title": "Quarterly planning",
      "location": "Room 4.12",
      "start": { "dateTime": "2027-01-12T07:00:00.000Z", "timeZone": "Europe/Tallinn" },
      "end": { "dateTime": "2027-01-12T08:00:00.000Z", "timeZone": "Europe/Tallinn" },
      "allDay": false,
      "organizer": { "name": "Ann Example", "address": "ann@example.com" },
      "self": { "organizer": true, "status": "accepted" },
      "busy": true
    }
  ]
}
```

| Query parameter | Default | Description |
|-----------------|---------|-------------|
| `start` | required | Start of the window, ISO 8601 |
| `end` | required | End of the window, at most 400 days after the start. An end not after the start, or a longer window, fails with `400 InvalidWindow` |
| `expand` | `true` | `true` lists occurrences of recurring events one by one; `false` lists the series and the occurrences that differ from it |
| `q` | | Only events whose title, description or location contains this text (case-insensitive) |
| `metadataKey`, `metadataValue` | | Only events whose metadata holds this key, with this value when one is given |
| `calendars` | every calendar | `GET /v1/account/{account}/events` only: limit the listing to these calendar IDs (repeat the parameter, at most 50) |
| `page`, `pageSize` | `0`, `100` | Paging |

Events are ordered by start. Filtering and paging happen in EmailEngine after the window has been read from the provider.

## Creating an event

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/calendar/primary/event" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: planning-2027-01-12" \
  -d '{
    "title": "Quarterly planning",
    "description": "Agenda in the shared document",
    "location": "Room 4.12",
    "start": { "dateTime": "2027-01-12T09:00:00", "timeZone": "Europe/Tallinn" },
    "end": { "dateTime": "2027-01-12T10:00:00", "timeZone": "Europe/Tallinn" },
    "attendees": [
      { "name": "Bob Example", "address": "bob@example.com", "role": "required" }
    ],
    "reminders": [{ "minutesBefore": 15 }],
    "conference": { "create": true },
    "metadata": { "crmId": "A-1042" }
  }'
```

The response is the event as stored. `start` is required; every other field is optional.

| Field | Description |
|-------|-------------|
| `title`, `description`, `location` | Text; the description is plain text |
| `start`, `end` | [Times](#times) |
| `allDay` | Derived from the times when not given |
| `recurrence` | Up to 20 RRULE lines (on CalDAV also EXDATE and RDATE) to make the event a series |
| `attendees` | Up to 500 `{ name, address, role }` entries. An attendee's `status` is ignored on input |
| `busy` | Whether the time shows as busy |
| `visibility` | `default` or `private` |
| `reminders` | Up to 5 `{ minutesBefore }` entries |
| `conference` | `{ "create": true }` creates an online meeting with the event: Teams on Microsoft 365, Meet on Google |
| `metadata` | See [Metadata](#metadata) |

An `Idempotency-Key` header makes a retried request return the event the first request created instead of creating another.

### Attendee notifications

When the event has attendees they get an invitation, as the `notify` query parameter says:

| `notify` | Description |
|----------|-------------|
| `all` (default) | Every attendee is emailed |
| `external` | Only attendees outside the organization (Google). Other providers treat it as `all` |
| `none` | Nobody is emailed |

The provider sends the invitations, with these differences:

- **Microsoft 365** always emails the attendees of an event that has any, and refuses `notify=none` for such an event with `400 NotifyNotSupported`.
- **CalDAV**: a server that schedules itself (it advertises `calendar-auto-schedule`) sends the messages. Otherwise EmailEngine emails the invitation, update, cancellation or reply from the account through its own submit queue, so it is delivered like any other message the account sends. Only the organizer's changes are announced; a change to an attendee's own copy is not. See [Meeting messages](/docs/calendars-contacts/caldav-carddav#meeting-messages).

## Updating an event

`PUT` changes the fields given and returns the event as stored. Fields left out stay as they are.

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example/calendar/primary/event/AAMkAGI2TG93AAA%3D?notify=all" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "location": "Room 2.01" }'
```

Attendees are notified as `notify` says, with the same provider differences as when creating.

### Recurring events

For an occurrence of a recurring event (an ID with `type` `occurrence` or `exception`), the `scope` query parameter says what the change applies to:

| `scope` | Description |
|---------|-------------|
| `instance` (default) | This occurrence only. It becomes an exception of the series |
| `following` | This occurrence and every one after it. The series ends before it and a new series starts there with the change |
| `series` | The whole series |

`following` is carried out by EmailEngine the way calendar clients do it, since none of the providers offers it as one request: the series' RRULE gets an `UNTIL` just before the chosen occurrence (a `COUNT` is replaced, and the new series gets the remaining count), and a new series is created from the occurrence's times with the series' title, description, location, attendees, busy state, visibility, reminders and metadata, and the change applied. The response is the new series. Exceptions after the split stay with the old series, which drops them as it now ends earlier. Applied to the first occurrence, `following` changes the whole series. Applied to an event that is not an occurrence of a series, it fails with `400 InputValidationError`.

To change a series' pattern, update the series itself (or any occurrence with `scope=series`) with a new `recurrence`.

## Deleting an event

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/example/calendar/primary/event/AAMkAGI2TG93AAA%3D?scope=series&comment=Moved%20to%20next%20week" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{ "deleted": true, "id": "AAMkAGI2Series=" }
```

`scope` works as for updates: one occurrence, this and following, or the whole series. `id` in the response is the event that was deleted, which for `scope=series` is the series.

When the account organizes a meeting the attendees get a cancellation, as `notify` says. With `scope=following` they get an update of the series instead, which now ends before the chosen occurrence. `comment` (up to 2000 characters) is a note included in the cancellation. Only Microsoft 365 carries it, and not with `scope=following`; Google and CalDAV accounts send the cancellation without it.

## Answering an invitation

`POST .../event/{event}/rsvp` accepts, tentatively accepts or declines an event the account is invited to, records the answer in the account's calendar and returns the event:

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/calendar/primary/event/AAMkAGI2TG93AAA%3D/rsvp" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "accepted",
    "comment": "I will join remotely"
  }'
```

| Field | Description |
|-------|-------------|
| `status` | Required: `accepted`, `tentative` or `declined` |
| `comment` | A note to the organizer, up to 2000 characters |
| `notify` | `all` (default) tells the organizer, `none` records the answer without telling anyone |

On Google, answering an event the account is not an attendee of fails with `400 NotAnAttendee`. On a CalDAV server that does not schedule, EmailEngine emails an iCalendar REPLY to the organizer from the account.

### Invitations received by email

A meeting invitation that arrives as an email can also be answered from the message, with `GET /v1/account/{account}/message/{message}/invitations` to read the invitations it carries and `POST /v1/account/{account}/message/{message}/rsvp` to answer one. With calendar access that endpoint answers through the calendar, so the account's own copy and the organizer stay in step, and its response says `calendarUpdated: true`. On a CalDAV server that does not schedule, the calendar copy is updated and the reply is also emailed from the account. Without calendar access, or when the calendar cannot be used, it queues an iCalendar REPLY to the organizer from the account and says `calendarUpdated: false`. On CalDAV an invitation the calendar does not hold yet is stored in the default calendar with the answer, unless the answer is a decline.

## Free/busy

`POST /v1/account/{account}/freebusy` returns the busy times of up to 20 addresses inside a window of at most 400 days:

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/freebusy" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "start": "2027-01-12T00:00:00Z",
    "end": "2027-01-13T00:00:00Z",
    "addresses": ["ann@example.com", "bob@example.com"]
  }'
```

```json
{
  "schedules": [
    {
      "address": "ann@example.com",
      "busy": [
        { "start": "2027-01-12T07:00:00.000Z", "end": "2027-01-12T08:00:00.000Z", "status": "busy" }
      ]
    },
    {
      "address": "bob@example.com",
      "error": "notFound",
      "busy": []
    }
  ]
}
```

On Microsoft 365 and Google the addresses can be other people of the account's organization, as far as the organization shares their availability; an address whose times are not available gets an `error` in its entry, with the reason or message the provider gave. CalDAV accounts report the busy times of the account's own addresses only, computed from its calendars (events marked free, cancelled events and all-day events are left out), and every other address gets an error.

## iCalendar import and export

`GET .../event/{event}/ics` returns the event as an iCalendar document (`text/calendar`, downloaded as `event.ics`), for importing it elsewhere or attaching it to a message. On CalDAV it is the stored resource itself; on Microsoft 365 and Google EmailEngine builds it from the event.

`POST .../calendar/{calendar}/event/import` creates an event from an iCalendar document, base64-encoded in `content` (up to 2 MB), and returns it as stored. Attendees are not notified.

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/calendar/primary/event/import" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"content\": \"$(base64 < meeting.ics | tr -d '\n')\"}"
```

On Microsoft 365 and Google the event is created from the document's fields, and a recurring event whose occurrences were changed cannot be imported (`400 UnsupportedOperation`); import the series alone. CalDAV accounts store the document as it is, and refuse it with `409 EventExists` when the calendar already holds an event with its UID.

## Attachments

| Request | Description |
|---------|-------------|
| `GET .../attachments` | Lists `{ id, filename, contentType, size, url, inline }` per attachment |
| `POST .../attachments` | Adds a file of up to 25 MB: `filename` (required), `contentType` (default `application/octet-stream`), `content` (base64, required). Returns `{ id }` |
| `GET .../attachment/{attachment}` | Returns the file's content |
| `DELETE .../attachment/{attachment}` | Removes the file |

Provider differences:

- **Google**: attachments are links to Drive files. They are listed with their `url`, and cannot be downloaded, added or removed through this API (`400 UnsupportedOperation`; a download fails with `400 LinkAttachment`).
- **Microsoft 365**: files over 3 MB are uploaded in an upload session. An attachment that is a link or an Outlook item, not a file, cannot be downloaded (`400 UnsupportedAttachment`).
- **CalDAV**: a server that supports managed attachments (RFC 8607) stores the file itself. On a server without an attachment store the file is stored inside the event, up to 1 MB. An unchanged occurrence has no attachments of its own; they belong to its series.

## In the admin interface

The account page links to a read-only **Calendars** page (`/admin/accounts/{account}/calendars`) that lists the events of 30 days from today across every calendar, or one calendar picked on the left, with **Earlier** and **Later** to move by 30 days:

![Calendars agenda page of an account](/img/screenshots/pim-calendars.png)

An event opens on its own page with its times, location, recurrence, organizer, attendees and their answers, online meeting link and description. **Technical details** shows its IDs and the iCalendar the provider returns:

![Event detail page](/img/screenshots/pim-event.png)

Nothing can be changed from these pages; use the API.

## See Also

- [Calendars, Contacts and Tasks](/docs/calendars-contacts) - backends, access, scopes and sync switches
- [Calendar, Contact and Task Webhooks](/docs/calendars-contacts/webhooks) - `calendarEventNew` and the other calendar events
- [CalDAV and CardDAV Accounts](/docs/calendars-contacts/caldav-carddav) - servers, logins and meeting messages for IMAP accounts
- [Tasks](/docs/calendars-contacts/tasks) - task lists, which on CalDAV are calendars that hold tasks
- [API Reference](/docs/api/emailengine-api) - the Calendar tag lists every endpoint with its schema
