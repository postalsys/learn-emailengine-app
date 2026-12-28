---
title: Tasks
sidebar_position: 4
description: List task lists and tasks, create and change tasks with due dates and priorities, and complete or reopen them on Microsoft To Do, Google Tasks and CalDAV
keywords:
  - tasks API
  - Microsoft To Do
  - Google Tasks
  - CalDAV VTODO
---

# Tasks

The task endpoints read and change the task lists of a connected account and the tasks in them: Microsoft To Do lists on Microsoft 365, Google Tasks lists on Google, and calendars that hold tasks (VTODO) on CalDAV servers. Which accounts have tasks, and the access they need, is covered in [Calendars, Contacts and Tasks](/docs/calendars-contacts).

## Endpoints

Every path starts with `/v1/account/{account}`. The links open the reference of each endpoint, with its full schema.

| Request | Description |
|---------|-------------|
| [`GET /tasklists`](/docs/api/get-v-1-account-account-tasklists) | List task lists |
| [`POST /tasklists`](/docs/api/post-v-1-account-account-tasklists) | Create a task list |
| [`GET /tasklist/{taskList}`](/docs/api/get-v-1-account-account-tasklist-tasklist) | Get a task list |
| [`PUT /tasklist/{taskList}`](/docs/api/put-v-1-account-account-tasklist-tasklist) | Rename a task list |
| [`DELETE /tasklist/{taskList}`](/docs/api/delete-v-1-account-account-tasklist-tasklist) | Delete a task list and every task in it |
| [`GET /tasklist/{taskList}/tasks`](/docs/api/get-v-1-account-account-tasklist-tasklist-tasks) | List tasks |
| [`POST /tasklist/{taskList}/task`](/docs/api/post-v-1-account-account-tasklist-tasklist-task) | Create a task |
| [`GET /tasklist/{taskList}/task/{task}`](/docs/api/get-v-1-account-account-tasklist-tasklist-task-task) | Get a task |
| [`PUT /tasklist/{taskList}/task/{task}`](/docs/api/put-v-1-account-account-tasklist-tasklist-task-task) | Change a task |
| [`DELETE /tasklist/{taskList}/task/{task}`](/docs/api/delete-v-1-account-account-tasklist-tasklist-task-task) | Delete a task |

`primary` names the account's default task list wherever a `{taskList}` is expected. IDs come from the provider; URL-encode them in a path.

## Task lists

```bash
curl "https://emailengine.example.com/v1/account/example/tasklists" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "taskLists": [
    { "id": "AAMkAGI2List=", "name": "Tasks", "primary": true, "readOnly": false }
  ]
}
```

| Provider | Default (`primary`) |
|----------|---------------------|
| Microsoft To Do | The list To Do marks as the default list |
| Google Tasks | The account's default list |
| CalDAV | The first writable calendar that holds tasks |

`POST /v1/account/{account}/tasklists` and `PUT /v1/account/{account}/tasklist/{taskList}` take `{ "name": "..." }` and return the list as stored. On CalDAV a new task list is a calendar created to hold tasks only. `DELETE` removes the list and every task in it.

A CalDAV server that keeps tasks and events in the same calendar lists that calendar both as a calendar and as a task list. A server that does not say which components a calendar holds is taken to hold events only, so its calendars are not task lists.

## The task object

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Task ID |
| `taskList` | string | ID of the task list |
| `title` | string | Title, up to 1024 characters |
| `notes` | string or null | Plain text |
| `status` | string | `needsAction`, `inProgress`, `completed` or `cancelled` |
| `due` | object or null | `{ date }` (`YYYY-MM-DD`) or `{ dateTime }` (an instant) |
| `completed` | string or null | When the task was completed |
| `priority` | string or null | `low`, `normal` or `high` |
| `parentId` | string or null | The task this one is a subtask of, on Google and CalDAV |
| `updated` | string or null | When the task last changed |

### Provider differences

| | Statuses | Due | Priority |
|-|----------|-----|----------|
| Microsoft To Do | `needsAction`, `inProgress`, `completed`. To Do's "waiting on others" reads as `inProgress` and "deferred" as `needsAction` | A due date given as `date` is stored as midnight UTC and read back as a date | Stored as the task's importance |
| Google Tasks | `needsAction` and `completed` only | The date only; a time of day is dropped | Not kept: read as `null` |
| CalDAV | All four (`NEEDS-ACTION`, `IN-PROCESS`, `COMPLETED`, `CANCELLED`) | `date` or `dateTime` | `high`, `normal` and `low` are written as PRIORITY 1, 5 and 9 |

A status the provider has no place for is refused with `400 UnsupportedOperation`: `cancelled` on Microsoft To Do, and anything but `needsAction` and `completed` on Google Tasks.

## Listing tasks

```bash
curl "https://emailengine.example.com/v1/account/example/tasklist/primary/tasks" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "tasks": [
    {
      "id": "AAMkAGI2Task=",
      "taskList": "AAMkAGI2List=",
      "title": "Send the quarterly report",
      "notes": "Figures from the finance sheet",
      "status": "needsAction",
      "due": { "date": "2027-01-12" },
      "completed": null,
      "priority": "high",
      "parentId": null,
      "updated": "2027-01-11T09:00:00Z"
    }
  ]
}
```

| Query parameter | Default | Description |
|-----------------|---------|-------------|
| `showCompleted` | `false` | Include completed and cancelled tasks |
| `page`, `pageSize` | `0`, `100` | Paging |

The list is read from the provider whole, then filtered and paged in EmailEngine.

## Creating a task

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/tasklist/primary/task" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Send the quarterly report",
    "notes": "Figures from the finance sheet",
    "due": { "date": "2027-01-12" },
    "priority": "high"
  }'
```

`title` is required; `notes`, `status`, `due` and `priority` are optional. The response is the task as stored.

## Completing and changing a task

`PUT` changes the fields given and returns the task as stored; fields left out stay as they are. Setting `status` to `completed` completes the task, and setting it back to `needsAction` reopens it:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example/tasklist/primary/task/AAMkAGI2Task%3D" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "status": "completed" }'
```

`due` is cleared with `null`. A `priority` of `null` removes the priority on CalDAV and sets `normal` on Microsoft To Do. `DELETE .../task/{task}` deletes the task and returns `{ "deleted": true, "id": "..." }`.

## In the admin interface

The account page links to a read-only **Tasks** page (`/admin/accounts/{account}/tasks`) that lists the open tasks of one task list, the default one first, with their due dates (overdue ones marked), priority and status. **Show completed** adds the completed and cancelled tasks:

![Tasks page of an account](/img/screenshots/pim-tasks.png)

Nothing can be changed from this page; use the API.

## See Also

- [Calendars, Contacts and Tasks](/docs/calendars-contacts) - backends, access, scopes and sync switches
- [Calendar, Contact and Task Webhooks](/docs/calendars-contacts/webhooks) - `taskNew`, `taskUpdated`, `taskDeleted` and the task list events
- [CalDAV and CardDAV Accounts](/docs/calendars-contacts/caldav-carddav) - CalDAV servers and logins for IMAP accounts
- [API Reference](/docs/api/emailengine-api) - the Tasks tag lists every endpoint with its schema
