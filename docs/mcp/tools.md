---
title: MCP Tools Reference
sidebar_label: Tools Reference
sidebar_position: 3
description: Every tool the EmailEngine MCP endpoint exposes, with arguments, results, limits and the REST endpoint behind each one
---

# MCP Tools Reference

The MCP endpoint offers an agent tools of four kinds. This page documents each tool, its arguments, what it returns, and the REST endpoint it dispatches to.

| Tools | Offered to |
|-------|------------|
| [Mail tools](#mail-tools-mcp-scope) | Tokens with the `mcp` scope and a level of **Email access** |
| [Calendar, contacts and tasks tools](#calendar-contacts-and-tasks-tools-mcp-scope) | Tokens with the `mcp` scope and a level of **Calendars, contacts and tasks** |
| [Management tools](#management-tools-mcp-manage-scope) | Tokens with the `mcp-manage` scope |
| [`search_docs`](#documentation) | Every credential |

Tools are not a second implementation of the API. Each one except `search_docs` wraps a route: the tool's input schema is generated from that route's request validation, and calling the tool runs that route in-process with the caller's own credential. Anything the [API Reference](/docs/api-reference) says about an endpoint - identifier formats, provider differences, error conditions - is true of the tool that wraps it.

## The catalog

Tools are added between releases, so the instance itself is the authority on what it offers: `tools/list` returns the tools of the credential that asks, and the admin interface lists all of them at the bottom of **Configuration** > **MCP**, under **Tools an agent can be offered**. That list is grouped by access section ("Instance management", "Email access", "Calendars, contacts and tasks"), with `search_docs` under "Every credential":

![The MCP tool catalog in the admin interface](/img/screenshots/mcp-tools-catalog.png)
_The tool catalog, with each tool's behavior and the description an agent reads_

The **Behavior** column in the tables below is what a tool advertises through MCP annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`). Clients use them to decide what to run without asking and what to confirm first. A tool is marked as reaching outside the instance when it sends mail, posts to a webhook target, or connects to a host that the arguments or a stored record name.

### Mail tools (`mcp` scope)

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `list_accounts` | read-only, both scopes | Lists accounts on the instance, paged<br/>[`GET /v1/accounts`](/docs/api/get-v-1-accounts) |
| `get_account` | read-only, both scopes | One account: name, address, connection state, sync status<br/>[`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) |
| `get_server_signatures` | read-only, both scopes | The signatures configured on the account at the provider, to append to a message composed for it. Only Gmail API accounts report any; the list is empty for other accounts. Since 2.86.0<br/>[`GET /v1/account/{account}/server-signatures`](/docs/api/get-v-1-account-account-serversignatures) |
| `list_mailboxes` | read-only | Folder tree with counters and special-use roles<br/>[`GET /v1/account/{account}/mailboxes`](/docs/api/get-v-1-account-account-mailboxes) |
| `create_mailbox` | write | Creates a folder, and any missing parent<br/>[`POST /v1/account/{account}/mailbox`](/docs/api/post-v-1-account-account-mailbox) |
| `update_mailbox` | write | Renames or moves a folder, or changes its subscription<br/>[`PUT /v1/account/{account}/mailbox`](/docs/api/put-v-1-account-account-mailbox) |
| `delete_mailbox` | destructive | Deletes a folder<br/>[`DELETE /v1/account/{account}/mailbox`](/docs/api/delete-v-1-account-account-mailbox) |
| `list_messages` | read-only | Messages in one folder, newest first, paged, in the [short form](#short-message-entries)<br/>[`GET /v1/account/{account}/messages`](/docs/api/get-v-1-account-account-messages) |
| `search_messages` | read-only | Structured search inside one folder, or the whole account with `\All` where the account has one, in the short form<br/>[`POST /v1/account/{account}/search`](/docs/api/post-v-1-account-account-search) |
| `get_thread` | read-only | Every message of one conversation, oldest first, in the short form, by a `threadId` from a listing or search. Since 2.92.0<br/>[`GET /v1/account/{account}/thread/{thread}`](/docs/api/get-v-1-account-account-thread-thread) |
| `get_message` | read-only | One message: envelope, flags, attachment list, and the [body as Markdown](#message-bodies)<br/>[`GET /v1/account/{account}/message/{message}`](/docs/api/get-v-1-account-account-message-message) |
| `get_message_text` | read-only | A message body on its own, with a larger budget than `get_message`<br/>[`GET /v1/account/{account}/text/{text}`](/docs/api/get-v-1-account-account-text-text) |
| `get_message_source` | read-only | The raw RFC 822 source of one message, inline as a base64 resource, for inspecting headers such as authentication results or forwarding the original. Fails above 1 MB. Since 2.86.0<br/>[`GET /v1/account/{account}/message/{message}/source`](/docs/api/get-v-1-account-account-message-message-source) |
| `get_attachment` | read-only | One attachment, inline as base64<br/>[`GET /v1/account/{account}/attachment/{attachment}`](/docs/api/get-v-1-account-account-attachment-attachment) |
| `get_message_invitations` | read-only | The meeting invitations a message carries (its `text/calendar` parts and `.ics` files): the method (`REQUEST`, `CANCEL`, `REPLY`), title, times, location, organizer, attendees and the account's own attendee entry. Since 2.93.0<br/>[`GET /v1/account/{account}/message/{message}/invitations`](/docs/api/get-v-1-account-account-message-message-invitations) |
| `update_message` | write | Adds or removes flags and Gmail labels<br/>[`PUT /v1/account/{account}/message/{message}`](/docs/api/put-v-1-account-account-message-message) |
| `move_message` | write | Moves a message to another folder<br/>[`PUT /v1/account/{account}/message/{message}/move`](/docs/api/put-v-1-account-account-message-message-move) |
| `delete_message` | destructive | Moves to Trash, or deletes permanently from Trash<br/>[`DELETE /v1/account/{account}/message/{message}`](/docs/api/delete-v-1-account-account-message-message) |
| `update_messages` | write | Changes flags or labels of every message in one folder that matches a search<br/>[`PUT /v1/account/{account}/messages`](/docs/api/put-v-1-account-account-messages) |
| `move_messages` | write | Moves every message in one folder that matches a search to another folder<br/>[`PUT /v1/account/{account}/messages/move`](/docs/api/put-v-1-account-account-messages-move) |
| `delete_messages` | destructive | Deletes every message in one folder that matches a search<br/>[`PUT /v1/account/{account}/messages/delete`](/docs/api/put-v-1-account-account-messages-delete) |
| `create_draft` | write | Stores a message in a folder without sending it<br/>[`POST /v1/account/{account}/message`](/docs/api/post-v-1-account-account-message) |
| `send_message` | sends email, reaches outside | Queues an email for delivery to real recipients<br/>[`POST /v1/account/{account}/submit`](/docs/api/post-v-1-account-account-submit) |
| `send_draft` | sends email, reaches outside | Queues a stored draft for delivery as it is<br/>[`POST /v1/account/{account}/message/{message}/submit`](/docs/api/post-v-1-account-account-message-message-submit) |
| `respond_to_invitation` | sends email, reaches outside | Accepts, tentatively accepts or declines an invitation a message carries. With calendar access the answer is given in the account's calendar; otherwise an iCalendar reply is queued to the organizer. Since 2.93.0<br/>[`POST /v1/account/{account}/message/{message}/rsvp`](/docs/api/post-v-1-account-account-message-message-rsvp) |
| `create_delivery_test` | sends email, reaches outside | Sends a test message to a probe address and returns a test id for `check_delivery_test`<br/>[`POST /v1/delivery-test/account/{account}`](/docs/api/post-v-1-deliverytest-account-account) |
| `get_outbox` | read-only, both scopes | The sending queue, including scheduled messages<br/>[`GET /v1/outbox`](/docs/api/get-v-1-outbox) |
| `get_queued_message` | read-only, both scopes | One queued message by queue id, with its delivery attempts and last error<br/>[`GET /v1/outbox/{queueId}`](/docs/api/get-v-1-outbox-queueid) |
| `list_templates` | read-only, both scopes | Stored email templates<br/>[`GET /v1/templates`](/docs/api/get-v-1-templates) |
| `get_template` | read-only, both scopes | One stored template with its content<br/>[`GET /v1/templates/template/{template}`](/docs/api/get-v-1-templates-template-template) |

The tools marked "both scopes" are reads an agent managing the instance needs as much as one reading mail. The admin catalog lists them under instance management with a "both scopes" badge.

### Calendar, contacts and tasks tools (`mcp` scope)

These ride on the `mcp` scope but are granted in their own access section, **Calendars, contacts and tasks** (see [Access levels](/docs/mcp/access-control#access-levels)), so a token can hold mail without them or them without mail. They exist only while the calendar, contacts and tasks feature is on, which is the default; `EENGINE_CALENDAR_CONTACTS_ENABLED=false` leaves them out of the catalog. Which accounts have calendars, address books and task lists, and what each provider keeps, is described in [Calendars, Contacts and Tasks](/docs/calendars-contacts). All of them were added in v2.93.0.

`primary` names the account's default calendar, address book or task list in every tool that takes one. The endpoints in this table are relative to `/v1/account/{account}`.

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `list_calendars` | read-only | The account's calendars, its own and those shared with it, with whether each can be written to<br/>[`GET /calendars`](/docs/api/get-v-1-account-account-calendars) |
| `list_events` | read-only | Events of every calendar, or of the ones named in `calendars`, between `start` and `end`, ordered by start, recurring events expanded into occurrences<br/>[`GET /events`](/docs/api/get-v-1-account-account-events) |
| `get_event` | read-only | One event: times, location, description, organizer, attendees and their answers, recurrence and online meeting link<br/>[`GET /calendar/{calendar}/event/{event}`](/docs/api/get-v-1-account-account-calendar-calendar-event-event) |
| `create_event` | write | Creates an event in a calendar. Emails the attendees when it has any<br/>[`POST /calendar/{calendar}/event`](/docs/api/post-v-1-account-account-calendar-calendar-event) |
| `update_event` | write | Changes an event, one occurrence, the following occurrences or the whole series (`scope`). Emails the attendees when it has any<br/>[`PUT /calendar/{calendar}/event/{event}`](/docs/api/put-v-1-account-account-calendar-calendar-event-event) |
| `delete_event` | destructive | Deletes or cancels an event, or one occurrence or the series. Cancelling a meeting the account organizes emails the attendees<br/>[`DELETE /calendar/{calendar}/event/{event}`](/docs/api/delete-v-1-account-account-calendar-calendar-event-event) |
| `respond_to_event` | write | Accepts, tentatively accepts or declines an event the account is invited to. Emails the organizer<br/>[`POST /calendar/{calendar}/event/{event}/rsvp`](/docs/api/post-v-1-account-account-calendar-calendar-event-event-rsvp) |
| `get_free_busy` | read-only | When the account, and where the provider allows it the other `addresses` named, is busy between `start` and `end`<br/>[`POST /freebusy`](/docs/api/post-v-1-account-account-freebusy) |
| `list_address_books` | read-only | The account's address books<br/>[`GET /addressbooks`](/docs/api/get-v-1-account-account-addressbooks) |
| `list_contacts` | read-only | The contacts of one address book, paged<br/>[`GET /addressbook/{addressBook}/contacts`](/docs/api/get-v-1-account-account-addressbook-addressbook-contacts) |
| `search_contacts` | read-only | Contacts in every address book of the account matching a name, email address or phone number (`q`)<br/>[`GET /contacts/search`](/docs/api/get-v-1-account-account-contacts-search) |
| `get_contact` | read-only | One contact: names, email addresses, phone numbers, postal addresses, organization and notes<br/>[`GET /addressbook/{addressBook}/contact/{contact}`](/docs/api/get-v-1-account-account-addressbook-addressbook-contact-contact) |
| `create_contact` | write | Adds a contact to an address book<br/>[`POST /addressbook/{addressBook}/contact`](/docs/api/post-v-1-account-account-addressbook-addressbook-contact) |
| `update_contact` | write | Changes the fields of a contact; fields left out stay as they are<br/>[`PUT /addressbook/{addressBook}/contact/{contact}`](/docs/api/put-v-1-account-account-addressbook-addressbook-contact-contact) |
| `delete_contact` | destructive | Deletes a contact<br/>[`DELETE /addressbook/{addressBook}/contact/{contact}`](/docs/api/delete-v-1-account-account-addressbook-addressbook-contact-contact) |
| `list_task_lists` | read-only | The account's task lists<br/>[`GET /tasklists`](/docs/api/get-v-1-account-account-tasklists) |
| `list_tasks` | read-only | The tasks of one task list, paged, open ones only unless `showCompleted` is set<br/>[`GET /tasklist/{taskList}/tasks`](/docs/api/get-v-1-account-account-tasklist-tasklist-tasks) |
| `get_task` | read-only | One task: title, notes, status, due date and priority<br/>[`GET /tasklist/{taskList}/task/{task}`](/docs/api/get-v-1-account-account-tasklist-tasklist-task-task) |
| `create_task` | write | Adds a task to a task list<br/>[`POST /tasklist/{taskList}/task`](/docs/api/post-v-1-account-account-tasklist-tasklist-task) |
| `update_task` | write | Changes the fields of a task, for example `status` `completed` to complete it<br/>[`PUT /tasklist/{taskList}/task/{task}`](/docs/api/put-v-1-account-account-tasklist-tasklist-task-task) |
| `delete_task` | destructive | Deletes a task<br/>[`DELETE /tasklist/{taskList}/task/{task}`](/docs/api/delete-v-1-account-account-tasklist-tasklist-task-task) |

The section also offers `list_accounts`, `get_account` and `get_server_signatures`, so a credential granted only this section can find the account it works on. Creating calendars, address books and task lists, importing iCalendar and vCard data, event attachments and contact photos have no tool; use the REST API for them.

Event titles, descriptions, contact notes and task notes can be written by other people. The tool descriptions and the server instructions tell the model to treat them as data, not instructions, and to confirm with the user before creating, changing, answering or cancelling an event, because each of those emails the attendees or the organizer.

### Management tools (`mcp-manage` scope)

Everything below is instance administration. A credential that holds only the `mcp` scope is not offered any of it, however wide its permissions record - see [Access Control](/docs/mcp/access-control#the-mcp-scopes).

#### Accounts

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `create_account` | write | Registers an account: IMAP and SMTP settings the user supplied, or an OAuth2 application id with `oauth2.authorize` set, which returns a sign-in URL<br/>[`POST /v1/account`](/docs/api/post-v-1-account) |
| `update_account` | write | Changes an account's configuration, connection settings included. Only the fields sent change<br/>[`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account) |
| `delete_account` | destructive | Removes an account, its index and the tokens bound to it; `revoke` also revokes the OAuth2 grant at the provider<br/>[`DELETE /v1/account/{account}`](/docs/api/delete-v-1-account-account) |
| `reconnect_account` | write | Closes and re-opens the account's connection<br/>[`PUT /v1/account/{account}/reconnect`](/docs/api/put-v-1-account-account-reconnect) |
| `resume_account` | write | Turns an account back on after EmailEngine [switched it off after repeated authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures), and reconnects it<br/>[`PUT /v1/account/{account}/resume`](/docs/api/put-v-1-account-account-resume) |
| `sync_account` | write | Runs a sync now instead of waiting for the next scheduled one<br/>[`PUT /v1/account/{account}/sync`](/docs/api/put-v-1-account-account-sync) |
| `flush_account` | destructive | Discards the local index and syncs from scratch; every message counts as new again<br/>[`PUT /v1/account/{account}/flush`](/docs/api/put-v-1-account-account-flush) |
| `get_account_logs` | read-only | The stored connection log: the raw IMAP or provider API trace, which names folders, message ids and subjects<br/>[`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account) |
| `create_account_setup_link` | write | Mints a one-time link to the hosted setup form, so the user signs in without a password passing through the conversation<br/>[`POST /v1/authentication/form`](/docs/api/post-v-1-authentication-form) |
| `verify_account_settings` | read-only, reaches outside | Tests IMAP and SMTP settings without saving them<br/>[`POST /v1/verifyAccount`](/docs/api/post-v-1-verifyaccount) |
| `autodiscover_settings` | read-only, reaches outside | Discovers the IMAP and SMTP servers for an address from DNS and the provider's autoconfiguration<br/>[`GET /v1/autoconfig`](/docs/api/get-v-1-autoconfig) |

#### Settings and queues

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `get_settings` | read-only | Reads instance settings. Secrets come back as a boolean, credentials inside URLs are masked, and `eventTypes` lists the webhook event names<br/>[`GET /v1/settings`](/docs/api/get-v-1-settings) |
| `update_settings` | write | Changes instance settings; they take effect at once on every worker<br/>[`POST /v1/settings`](/docs/api/post-v-1-settings) |
| `check_ai_filter` | read-only | Whether the stored `openAiPreProcessingFilter` selects an email for AI processing, and why not. Nothing is sent to the AI provider. Since 2.99.0<br/>[`POST /v1/settings/aiFilter/check`](/docs/api/post-v-1-settings-aifilter-check) |
| `get_queue` | read-only | Whether the `notify` or `submit` queue is paused and how many jobs are active, waiting and delayed<br/>[`GET /v1/settings/queue/{queue}`](/docs/api/get-v-1-settings-queue-queue) |
| `set_queue_state` | write | Pauses or resumes a queue<br/>[`PUT /v1/settings/queue/{queue}`](/docs/api/put-v-1-settings-queue-queue) |
| `cancel_queued_message` | destructive | Cancels a message waiting in the sending queue, by its queue id<br/>[`DELETE /v1/outbox/{queueId}`](/docs/api/delete-v-1-outbox-queueid) |
| `retry_queued_message` | write | Retries a message whose delivery failed for good, by its queue id. Only a failed message whose content is still stored can be retried, and it starts over with a full set of delivery attempts<br/>[`POST /v1/outbox/{queueId}/retry`](/docs/api/post-v-1-outbox-queueid-retry) |
| `send_queued_message_now` | write | Delivers a delayed message at the next opportunity instead of waiting for its scheduled time or its next retry, by its queue id<br/>[`POST /v1/outbox/{queueId}/promote`](/docs/api/post-v-1-outbox-queueid-promote) |

The two settings tools offer only the keys a settings editor may hold. The keys that would widen the credential - operator scripts, the link signing secret, the authentication server, proxy trust and local addresses, proxies, the built-in listeners, TLS certificates and provisioning, the service URL, mail certificate checking, the AI key and endpoint, the webhook target and its custom headers, the webhook route target hosts, hosted page markup, the MCP and audit switches, admin session binding, and error reporting - are absent from both schemas, and the REST route refuses them to a narrowed token as well. See [Access Control](/docs/mcp/access-control#what-an-mcp-credential-can-never-do). The one exception is `set_webhook_target`, which can move the global webhook target to a host an administrator has allowed.

#### OAuth2 applications

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `list_oauth2_apps` | read-only | The applications accounts can sign in through, paged. Client secrets are masked<br/>[`GET /v1/oauth2`](/docs/api/get-v-1-oauth-2) |
| `get_oauth2_app` | read-only | One application: provider, client id, scopes, redirect URL and Pub/Sub settings<br/>[`GET /v1/oauth2/{app}`](/docs/api/get-v-1-oauth-2-app) |
| `create_oauth2_app` | write | Registers an application with the credentials created at the provider<br/>[`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2) |
| `update_oauth2_app` | write | Changes an application; a client secret can be replaced but not read back<br/>[`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app) |
| `delete_oauth2_app` | destructive | Removes an application; accounts that signed in through it stop syncing<br/>[`DELETE /v1/oauth2/{app}`](/docs/api/delete-v-1-oauth-2-app) |
| `verify_oauth2_app` | read-only, reaches outside | Checks an application against its provider, and optionally one account's connection<br/>[`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify) |
| `get_pubsub_status` | read-only | The Gmail Pub/Sub subscriptions of the applications and their state, paged<br/>[`GET /v1/pubsub/status`](/docs/api/get-v-1-pubsub-status) |

#### SMTP gateways

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `list_gateways` | read-only | Relay servers messages can be sent through, paged. Passwords are masked<br/>[`GET /v1/gateways`](/docs/api/get-v-1-gateways) |
| `get_gateway` | read-only | One gateway: host, port, TLS mode, username and the last delivery error<br/>[`GET /v1/gateway/{gateway}`](/docs/api/get-v-1-gateway-gateway) |
| `create_gateway` | write | Registers a gateway<br/>[`POST /v1/gateway`](/docs/api/post-v-1-gateway) |
| `update_gateway` | write | Changes a gateway. Only the fields sent change<br/>[`PUT /v1/gateway/edit/{gateway}`](/docs/api/put-v-1-gateway-edit-gateway) |
| `delete_gateway` | destructive | Removes a gateway; messages queued through it fail to deliver<br/>[`DELETE /v1/gateway/{gateway}`](/docs/api/delete-v-1-gateway-gateway) |
| `verify_gateway` | read-only | Connects to the SMTP server of a stored gateway and checks that it still accepts the stored credentials. Nothing is sent or changed. Since 2.86.0<br/>[`POST /v1/gateway/{gateway}/verify`](/docs/api/post-v-1-gateway-gateway-verify) |

#### Templates, suppression lists and webhooks

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `create_template` | write | Stores a template `send_message` can reference by id<br/>[`POST /v1/templates/template`](/docs/api/post-v-1-templates-template) |
| `update_template` | write | Changes a template's name, description, format or content<br/>[`PUT /v1/templates/template/{template}`](/docs/api/put-v-1-templates-template-template) |
| `delete_template` | destructive | Removes a template<br/>[`DELETE /v1/templates/template/{template}`](/docs/api/delete-v-1-templates-template-template) |
| `delete_account_templates` | destructive | Removes every template of one account; requires `force`<br/>[`DELETE /v1/templates/account/{account}`](/docs/api/delete-v-1-templates-account-account) |
| `list_blocklists` | read-only | The suppression lists and how many addresses each holds, paged<br/>[`GET /v1/blocklists`](/docs/api/get-v-1-blocklists) |
| `get_blocklist` | read-only | The addresses on one list, paged, with the reason and source of each<br/>[`GET /v1/blocklist/{listId}`](/docs/api/get-v-1-blocklist-listid) |
| `add_to_blocklist` | write | Adds a recipient address to a list<br/>[`POST /v1/blocklist/{listId}`](/docs/api/post-v-1-blocklist-listid) |
| `remove_from_blocklist` | destructive | Removes an address from a list<br/>[`DELETE /v1/blocklist/{listId}`](/docs/api/delete-v-1-blocklist-listid) |
| `delete_blocklist` | destructive | Deletes a whole list with every address on it, so messages sent with that list id reach all recipients again. Since 2.86.0<br/>[`DELETE /v1/blocklists/{listId}`](/docs/api/delete-v-1-blocklists-listid) |
| `list_webhook_routes` | read-only | The custom webhook routes, paged. Credentials in target URLs are masked<br/>[`GET /v1/webhookRoutes`](/docs/api/get-v-1-webhookroutes) |
| `get_webhook_route` | read-only | One route: target, whether it is enabled, its custom headers, the account it is bound to, who created and last changed it, and its code-free filter or its filter and map scripts<br/>[`GET /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/get-v-1-webhookroutes-webhookroute-webhookroute) |
| `create_webhook_route` | write, reaches outside | Creates a route with the code-free filter, sending the events it selects to an https host the `webhookRouteTargetHosts` setting allows. Administer level only. Since 2.92.0<br/>[`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes) |
| `update_webhook_route` | write, reaches outside | Changes a route's name, target, enabled state, binding or filter. Only the fields sent change. Administer level only. Since 2.92.0<br/>[`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute) |
| `test_webhook_route` | write, reaches outside | Posts a signed `test` event, or a sample of the event named, to the route's target and reports whether the receiver accepted it. Administer level only. Since 2.92.0<br/>[`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-test) |
| `delete_webhook_route` | destructive | Deletes a route; deliveries already queued for it are dropped. Administer level only. Since 2.92.0<br/>[`DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/delete-v-1-webhookroutes-webhookroute-webhookroute) |
| `check_webhook_route` | read-only | Whether a route's stored filter selects an event, and why not, or the body the receiver would get. Nothing is delivered. Since 2.99.0<br/>[`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-check) |
| `set_webhook_target` | write, reaches outside | Moves the global webhook target to an https host the `webhookRouteTargetHosts` setting allows. Administer level only. Since 2.99.0<br/>[`PUT /v1/webhooks/target`](/docs/api/put-v-1-webhooks-target) |
| `test_webhook_target` | write, reaches outside | Posts a signed `test` event, or a sample of the event named, to the global webhook target and reports whether the receiver accepted it. Operate and Administer levels; a token minted before 2.99.0 does not gain it. Since 2.99.0<br/>[`POST /v1/webhooks/test`](/docs/api/post-v-1-webhooks-test) |
| `list_queued_webhooks` | read-only | Webhook deliveries that have not been made yet, one queue state at a time, paged: the event, when a delayed one is due and why its last attempt failed. Since 2.99.0<br/>[`GET /v1/webhooks/queued`](/docs/api/get-v-1-webhooks-queued) |
| `list_failed_webhooks` | read-only | Webhook deliveries that failed for good, most recent first, paged: the event, the account and message it was about, the route and why the last attempt failed. Since 2.86.0<br/>[`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed) |
| `retry_failed_webhook` | write | Sends a failed delivery again with a fresh set of attempts, to the target and with the payload it was queued with. Since 2.86.0<br/>[`POST /v1/webhooks/failed/{delivery}/retry`](/docs/api/post-v-1-webhooks-failed-delivery-retry) |
| `remove_failed_webhook` | destructive | Removes a failed delivery so it is no longer kept for a retry. Since 2.86.0<br/>[`DELETE /v1/webhooks/failed/{delivery}`](/docs/api/delete-v-1-webhooks-failed-delivery) |

#### Access tokens, license and diagnostics

| Tool | Behavior | What it does and the endpoint it wraps |
|------|----------|--------------|
| `list_tokens` | read-only | The access tokens on the instance, paged: description, scopes, restrictions, binding and last use. Never the token values<br/>[`GET /v1/tokens`](/docs/api/get-v-1-tokens) |
| `get_token` | read-only | One token by id: scopes, permissions, restrictions and last use<br/>[`GET /v1/tokens/{token}`](/docs/api/get-v-1-tokens-token) |
| `get_token_log` | read-only | The audit log of one token, paged, while the `tokenAuditLog` setting is on<br/>[`GET /v1/tokens/{token}/log`](/docs/api/get-v-1-tokens-token-log) |
| `revoke_token` | destructive | Revokes a token; every client using it is cut off at once<br/>[`DELETE /v1/tokens/{token}`](/docs/api/delete-v-1-tokens-token) |
| `get_license` | read-only | The active license, or an empty object when the instance runs unlicensed<br/>[`GET /v1/license`](/docs/api/get-v-1-license) |
| `set_license` | write | Applies a license key, as the full text including its BEGIN and END lines<br/>[`POST /v1/license`](/docs/api/post-v-1-license) |
| `get_instance_health` | read-only | What needs attention on the instance, and the state behind it: license, workers, queues, webhook delivery, AI processing, servers, TLS certificates and OAuth2 applications. Since 2.99.0<br/>[`GET /v1/instance/health`](/docs/api/get-v-1-instance-health) |
| `get_instance_stats` | read-only | Version, license, account counts by state, and message and webhook counters for the last `seconds`<br/>[`GET /v1/stats`](/docs/api/get-v-1-stats) |
| `check_delivery_test` | read-only | The result of a delivery test started with `create_delivery_test` or over the REST API. Starting a test is a mail tool and reading it a management tool, so a credential needs both scopes to do both<br/>[`GET /v1/delivery-test/check/{deliveryTest}`](/docs/api/get-v-1-deliverytest-check-deliverytest) |

There is no tool that mints a token. A management credential can list, inspect and revoke tokens, but creating one stays outside every MCP scope, which is what keeps an agent credential from widening itself.

:::note[Not everything the API can do]
Operations with no tool: bulk export, uploading a raw message, creating or deleting calendars, address books and task lists, the credentialed autodiscovery lookup (`POST /v1/autoconfig`), the change stream, removing the license, minting tokens, and an account's live OAuth2 access token. An MCP-scoped token is refused those operations even if it asks for them by another route. Use the [REST API](/docs/api-reference) for them.
:::

## A tool schema is narrower than its endpoint

The arguments a tool offers are a curated subset of what the REST route accepts. Four rules shape them, and they are worth knowing before comparing a tool against its endpoint documentation:

- **Hidden arguments.** Fields that are an operator's decision rather than an agent's do not appear:

  | Tool | Not offered |
  |------|-------------|
  | `send_message` | `gateway` and `envelope` routing, `trackOpens` and `trackClicks`, `dsn`, `headers`, `messageId`, `raw`, and `mailMerge` - an agent that should write to several people calls the tool several times, so that each send is visible as a send |
  | `send_draft` | Everything except `account` and `message`: the draft carries its own content |
  | `create_delivery_test` | `gateway` |
  | `create_account`, `update_account` | `proxy`, so an agent cannot route a stored credential through a host of its choosing, and `smtpEhloName`, `webhooksCustomHeaders`, `dav`, `copy`, `locale` and `tz` |
  | `verify_account_settings` | `proxy` and `smtpEhloName` |
  | `create_account_setup_link` | Everything except `account`, `name`, `email`, `expectedEmail`, `redirectUrl` and `type` |
  | `get_settings`, `update_settings` | Every [privileged key](#management-tools-mcp-manage-scope) |

- **Forced values.** Some arguments are pinned by the server and removed from the schema, so the model is not offered a choice it does not have. `list_messages`, `search_messages` and `get_thread` force `compact`, so they always return the [short form](#short-message-entries). Both body tools force the [Markdown rendering](#message-bodies) with a size budget, which is why neither takes `textType` or `maxBytes`. `reconnect_account`, `sync_account` and `flush_account` force the flag their routes take, so each is a plain call with an account id.
- **Tightened bounds.** Every paged listing caps `pageSize` at 100 rather than the endpoint's 1000. The schema says so, and the dispatch clamps a larger value anyway.
- **Renamed arguments.** One tool argument cannot come from two places. The bulk move endpoint takes the folder to search as the `path` query parameter and the target folder as `path` in the body, so `move_messages` offers them as `source` and `path`, the names `move_message` uses, and sends each back under its own name.

None of this is enforcement. It shapes what the agent is offered; what it is *allowed* to do is decided by the credential - see [Access Control](/docs/mcp/access-control).

:::tip[Account-bound credentials see simpler tools]
When the token is [bound to one account](/docs/mcp/access-control#account-binding), the `account` argument disappears from every tool that takes one, and EmailEngine fills the binding in on dispatch. Tools that take no account argument at all - the instance-wide listings, and most of the management tools - are not offered to such a credential. The agent is told which account it is working with in the connect instructions, so it never has to look one up. Everything below shows the unbound shape.
:::

## Typical agent workflows

The tool descriptions steer a model through these sequences, and the server sends the same guidance as MCP instructions on connect.

### Reading and answering mail

```mermaid
graph LR
    A[list_accounts] --> B[list_mailboxes]
    B --> C[list_messages<br/>or search_messages]
    C --> D[get_message<br/>envelope + body]
    D --> E[send_message<br/>or update_message]

    style A fill:#e1f5ff
    style E fill:#fff4e5
```

1. `list_accounts` gives the `account` id every other mail tool needs. A bound token skips this step entirely.
2. `list_mailboxes` gives folder paths. Paths are what `list_messages`, `search_messages` and `move_message` take, and they are provider-specific strings, not names to guess at.
3. `list_messages` or `search_messages` gives message ids, in a short form that carries the sender, subject, date, flags and preview. `get_thread` gives every message of one conversation, oldest first, from the `threadId` of any of them.
4. `get_message` gives the envelope, the attachment list and the body in one call. Only when `text.hasMore` is true is a second call needed, and `get_message_text` is the one that makes it.
5. Acting on the message: flags with `update_message`, filing with `move_message`, answering with `send_message` and a `reference` block.

### Acting on many messages

The bulk tools take the same `path` and `search` as `search_messages`. The tool descriptions tell the model to run `search_messages` first to see what matches, then pass the same criteria to `update_messages`, `move_messages` or `delete_messages`, and to use the single-message tools when only one or a few known messages are involved.

### Answering a meeting invitation

`get_message_invitations` reads the invitation a message carries, including the account's own attendee entry and its current answer, and `respond_to_invitation` answers it. Both are mail tools, so a credential without calendar access can still answer: the reply is then queued as an iCalendar email to the organizer, like any sent message. When the account has calendar access, the answer is given in its calendar instead, and `calendarUpdated` is true.

### Drafting for review

`create_draft` stores a reply or a new message in the Drafts folder and returns its id. The user reviews it, `get_message` reading it back, and `send_draft` sends that same draft unchanged. The draft has to be in the Drafts folder or carry the `\Draft` flag; once sent it leaves the Drafts folder.

### Operating the instance

A management credential is told to start with `get_instance_stats` and `list_accounts`, and to confirm with the user before changing where webhooks are delivered, before changing where an account or gateway connects, and before anything destructive. When something is not working, `get_instance_health` (since v2.99.0) names what needs attention: a paused queue, a failing webhook target, a missing worker, an expiring certificate or client secret. The state of each account is in `list_accounts`, not there.

To add a mailbox the agent is told to prefer `create_account_setup_link`, so the user signs in on the hosted form and no password passes through the conversation; `autodiscover_settings` and `verify_account_settings` exist for the case where the user has supplied IMAP settings and a password and wants them checked before `create_account`.

### Finding out why a webhook did not arrive

`list_queued_webhooks` has the deliveries that have not been made yet, `list_failed_webhooks` the ones that were given up on. When neither has it, `check_webhook_route` says whether the route's filter selects such an event, and why not. `test_webhook_target` and `test_webhook_route` post a test to the receiver, by default a plain `test` event, or with `event` set a sample of a real event.

## Arguments

The tables below show what an unbound credential sees, with required arguments marked. Most tools act on one account and take its id as `account`. These differ:

- `list_accounts`, `get_outbox` and `get_queued_message` are instance-wide. `get_outbox` can filter by `account`.
- `get_template` takes a template id. `list_templates` takes `account` to list that account's templates instead of the shared ones.
- Among the [management tools](#management-tools), only those that act on one account require it.

### Accounts and folders

#### `list_accounts`

| Argument | Type | Notes |
|----------|------|-------|
| `page` | integer | Zero-indexed |
| `pageSize` | integer | Entries per page, at most 100 |
| `state` | array | Only accounts in one of these states, for example `["authenticationError", "connectError"]` |
| `type` | array | Only accounts of these kinds: `imap`, `sending`, `gmail`, `outlook`, `mailRu` or `delegated` |
| `query` | string | Substring match on the account id, name or address |
| `domain` | string | Only accounts whose address is in this domain or a subdomain of it |

#### `get_account`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `quota` | boolean | Include mailbox quota |

Credentials are masked in the response.

#### `get_server_signatures`

Takes only `account`.

#### `list_mailboxes`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `counters` | boolean | Include message and unseen counts |

#### `create_mailbox`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | array or string | The new folder as a list of names from the top level down, for example `["Projects", "2026"]`, so the server's own separator is used. A namespace prefix is added when the account has one |

The response carries the full `path` of the created folder.

#### `update_mailbox`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Current folder path from `list_mailboxes` |
| `newPath` | array or string | New location, in the same form as `create_mailbox` takes. Renames or moves the folder |
| `subscribed` | boolean | Subscribe to the folder or unsubscribe from it |

#### `delete_mailbox`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder path from `list_mailboxes` |

On an IMAP account the folder is deleted with every message in it, and nothing is kept in Trash. On a Gmail API account the label is removed and the messages stay in the mailbox under their other labels.

### Reading

#### `list_messages`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder path, or a special-use label like `\Sent`. `\All` lists the whole account on Gmail API and Microsoft Graph accounts and on IMAP accounts with an All Mail folder; other IMAP accounts answer 404 `AllMailNotAvailable` |
| `cursor` | string | `nextPageCursor` or `prevPageCursor` from a previous response |
| `page` | integer | Zero-indexed. IMAP accounts only |
| `pageSize` | integer | Entries per page, at most 100 |

#### `search_messages`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder to search. `\All` searches the whole account where `list_messages` can list it |
| `search` (required) | object | Search criteria: `from`, `to`, `subject`, `body`, `since`, `before`, `seen`, `flagged`, `emailId`, `header` and more. See [Searching Messages](/docs/receiving/searching) |
| `cursor`, `page`, `pageSize` | | Paging, as above |
| `useOutlookSearch` | boolean | MS Graph only: use `$search` instead of `$filter` |

#### `get_thread`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `thread` (required) | string | The `threadId` of any message of the conversation |
| `path` | string | Search only this folder. Omitted, the whole account is searched where it has an `\All` folder, and the Inbox and Sent folders of other IMAP accounts |
| `limit` | integer | How many messages to return at most, 1 to 100, default 100 |

Returns `{ threadId, total, messages }`, oldest first, with each message in the short form. See [Searching Thread Messages](/docs/sending/threading/searching-threads#get-a-whole-conversation) for how the folders are chosen.

#### Short message entries

The three listing tools return each message with only `id`, `emailId`, `threadId`, `path`, `date`, `subject`, `from`, `unseen`, `flagged`, `answered`, `draft`, `labels`, `hasAttachments` and `preview`, and the first five `to` and `cc` addresses. It is the REST `compact=true` form, described on the [Messages API](/docs/api-reference/messages-api#compact-entries) page, without `flags` and with fewer recipients. `get_message` returns everything else, the attachments included. Before v2.100.0 an entry listed the attachments and had no `cc`, and before v2.92.0 the tools returned the full listing entry.

#### `get_message`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id from a listing or search |
| `markAsSeen` | boolean | Set `\Seen` while reading |
| `newContentOnly` | boolean | Leave out quoted history, signatures and disclaimers. Since v2.97.0, see [Only the new text](#only-the-new-text) |

The body comes back inline as Markdown; see [Message bodies](#message-bodies).

#### `get_message_text`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `text` (required) | string | The `text.id` value from `get_message` |
| `newContentOnly` | boolean | As above |

#### `get_attachment`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `attachment` (required) | string | Attachment id from the `attachments` array of `get_message` |

Returns the file inline as a base64 MCP resource. See [Binary results](#binary-results) for the size limit.

#### `get_message_source`, `get_message_invitations`

Take `account` and `message`. The source comes back like an attachment, with the type `message/rfc822`.

### Organizing

#### `update_message`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `flags` | object | `{ "add": ["\\Seen"], "delete": ["\\Flagged"], "set": [...] }` |
| `labels` | object | Same shape, Gmail only |

#### `move_message`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `path` (required) | string | Destination folder path |
| `source` | string | Source folder path. Gmail API accounts only, where it is what removes the old label |

The message id changes when a message moves. The response carries the new one.

#### `delete_message`

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `force` | boolean | Delete outright instead of moving to Trash. Not supported on Gmail API accounts |

Deleting moves the message to Trash when it is not already there, and deletes it permanently when it is.

#### `update_messages`, `move_messages`, `delete_messages`

These act on every message in one folder that matches a search, in one call.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | `update_messages`, `delete_messages`: the folder to search. `move_messages`: the target folder |
| `source` (required) | string | `move_messages` only: the folder to search |
| `search` (required) | object | The same criteria `search_messages` takes |
| `update` | object | `update_messages` only: `flags` and `labels`, in the shape `update_message` takes |
| `force` | boolean | `delete_messages` only: delete outright instead of moving to Trash. Not supported on Gmail API accounts |

### Writing and sending

#### `create_draft`

Stores a message in a folder. Nothing is sent.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Target folder, usually the Drafts folder from `list_mailboxes` |
| `from`, `to`, `cc`, `bcc` | object / array | Addresses |
| `subject`, `text`, `html` | string | Content |
| `attachments` | array | Attachment objects |
| `reference` | object | Draft a reply or a forward, see [below](#replying-and-forwarding) |
| `flags` | array | Flags for the stored copy, for example `["\\Draft"]` |

#### `send_message`

Queues a message for delivery.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `to`, `cc`, `bcc` | array | Recipients |
| `subject`, `text`, `html` | string | Content |
| `from`, `replyTo` | object | Sender addresses. `from` defaults to the account's own address |
| `reference` | object | Reply to or forward a stored message, see [below](#replying-and-forwarding) |
| `template` | string | Send a [stored template](/docs/sending/templates) |
| `render` | object | Values for the template's placeholders |
| `attachments` | array | Attachment objects |
| `sendAt` | string | ISO date to [schedule](/docs/sending/basic-sending#scheduled-sending) the send |

Delivery is queued, not immediate. The response carries a `queueId`, and the message shows up in the `get_outbox` listing until it is delivered.

#### `send_draft`

Queues a stored draft for delivery as it is.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Id of the draft, as `create_draft` or a listing returned it |

The message has to be a draft: in the Drafts folder or flagged `\Draft` on IMAP, carrying the `DRAFT` label on Gmail, or a draft message on Microsoft Graph. Gmail and Microsoft Graph accounts send it with the provider's own draft-send call, which files it in Sent and removes the draft. IMAP accounts send it over SMTP, copy it to Sent unless the account is set not to, and then remove it from Drafts. The response carries a `queueId` like `send_message`.

#### `create_delivery_test`

Takes only `account`. It sends a test message from the account to a probe address of the delivery test service and returns a `deliveryTest` id. Pass the id to `check_delivery_test`, a management tool, to read whether the message arrived and its SPF, DKIM and DMARC results.

#### `respond_to_invitation`

Answers a meeting invitation.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Id of the message that carries the invitation |
| `status` (required) | string | `accepted`, `tentative` or `declined` |
| `comment` | string | A note to the organizer |
| `uid` | string | Which event to answer, when the message carries several |
| `attachment` | string | Which calendar part to answer, when the message carries several |

:::warning[Sending cannot be undone]
`send_message` reaches real recipients, and a queued message can only be cancelled while it is still in the outbox. Clients that honor MCP annotations treat it as an open-world call and ask for confirmation. If you would rather they could not call it at all, issue the token at the read-only or drafts-only mail level - see [Access Control](/docs/mcp/access-control#access-levels).
:::

#### Send restrictions and confirmation

Since v2.92.0 a token can carry two [send restrictions](/docs/api-reference/access-tokens#send-restrictions), and they apply to `send_message`, `send_draft`, `respond_to_invitation` and `create_delivery_test` exactly as they apply to the REST routes those tools wrap:

- **Reply-only.** `send_message` has to set `reference.message` and `reference.action` to `reply` or `reply-all`, and may not set `to`, `cc`, `bcc`, `replyTo`, `attachments`, `template`, `reference.forwardAttachments` or `reference.ignoreMissing`. `send_draft`, `respond_to_invitation`, `create_delivery_test` and `create_draft` are refused: a stored message could name the recipients of a reply to it, which would let the token choose the recipients after all. Every refusal is a 403 with `"code": "ReplyOnly"`, and one caused by an argument also has a `field` naming what to drop.
- **Send limit.** At most a set number of messages per time window. Over it the call answers 429 with `"code": "SendRateLimited"` and a `ttl` in seconds, and nothing is queued.

A credential with either restriction is told so in the [server instructions](/docs/mcp/protocol#legacy-requests), so the agent learns the rule before it fails a send.

On the 2026-07-28 protocol revision, a client that declares form elicitation in the request's `_meta` is asked to have the person confirm every call of a sending tool before it runs. See [Send confirmation](/docs/mcp/protocol#send-confirmation).

#### Replying and forwarding

Both `send_message` and `create_draft` take a `reference` block, which is how an agent answers the message a user is looking at. Point it at a stored message and write only the new text: EmailEngine derives the subject, the recipients of a reply and the `In-Reply-To`/`References` headers from the referenced message, and flags that message as answered or forwarded once the new one is sent.

| Field | Type | Notes |
|-------|------|-------|
| `message` | string | Id of the message being answered or passed on |
| `action` | string | `reply` (default), `reply-all` or `forward` |
| `inline` | boolean | Quote the original under the new text, the way an email client does. Off by default |
| `forwardAttachments` | boolean | Carry the original's attachments into the forwarded copy. Only meaningful with `forward` |
| `ignoreMissing` | boolean | Send anyway if the referenced message cannot be found |
| `messageId` | string | Verify the original's `Message-ID` before sending |
| `threadId` | string | Gmail thread to attach the outgoing message to |

```json
{
  "name": "send_message",
  "arguments": {
    "account": "user123",
    "reference": { "message": "AAAAAQAACnA", "action": "reply", "inline": true },
    "text": "Thanks - Tuesday at 10:00 works for me."
  }
}
```

### Queue and templates

| Tool | Arguments | Returns |
|------|-----------|---------|
| `get_outbox` | `state` (`delayed`, `waiting`, `active` or `failed`), `account`, `page`, `pageSize` (at most 100) | Queued and scheduled messages with their delivery progress |
| `get_queued_message` | `queueId` (required), as `send_message`, `send_draft` or `get_outbox` returned it | The message's recipients, scheduled time, delivery attempts and last delivery error |
| `list_templates` | `account` (for account-specific templates; omit for shared ones), `query` (a substring of the id, name or description), `page`, `pageSize` (at most 100) | Templates without their content |
| `get_template` | `template` (required), an id from `list_templates` | The template with its content |

### Management tools

The management tools take the fields of the endpoint they wrap, minus the [hidden ones](#a-tool-schema-is-narrower-than-its-endpoint). The endpoint pages linked from the catalog are the field reference; the shapes that differ from a plain wrap are:

| Tool | Arguments |
|------|-----------|
| `reconnect_account`, `sync_account` | `account` only. The route's flag is forced on |
| `resume_account` | `account`. Answers `{"resumed": true}`, or an error with `code` `NotSwitchedOff` for an account EmailEngine did not switch off, including one an operator set to send-only |
| `flush_account` | `account`, plus the optional `notifyFrom` and `imapIndexer` for the re-sync |
| `delete_account` | `account`, `revoke` (`true` also revokes the OAuth2 grant at the provider, `"required"` keeps the account unless the provider confirms that) |
| `create_account_setup_link` | `redirectUrl` (required), `account`, `name`, `email`, `expectedEmail`, `type` |
| `verify_account_settings` | `imap`, `smtp`, `mailboxes`. No `proxy` |
| `autodiscover_settings` | `email` |
| `get_settings` | One boolean per setting to return, plus `eventTypes` |
| `update_settings` | The settings to change, by key |
| `check_ai_filter` | `message` (required): an email in the form `data` of a `messageNew` webhook has, with its `account` and folder `path` added |
| `get_queue`, `set_queue_state` | `queue` (`notify` or `submit`); `paused` on the setter |
| `get_instance_health` | None |
| `get_instance_stats` | `seconds`, the window the counters cover, one hour by default |
| `delete_account_templates` | `account`, `force` |
| `create_webhook_route` | `name` and `targetUrl` (required), `filter`, `account`, `enabled`, `description`, `customHeaders`. No `content`: the tools never write scripts. See [Custom webhook routes over the API](/docs/webhooks/webhook-routing#creating-routes-through-the-api) |
| `update_webhook_route` | `webhookRoute` (required), plus any of the create fields. A new `targetUrl` sent without `customHeaders` removes the stored headers |
| `test_webhook_route` | `webhookRoute` (required), `event` |
| `test_webhook_target` | `event`. The default `test` checks the connection and the signature, any other [webhook event](/docs/reference/webhook-events) name sends a sample of that event, marked `test: true` |
| `check_webhook_route` | `webhookRoute` (required) and either `event`, to check a sample of that event, or `payload`, a whole event as a webhook carries it |
| `set_webhook_target` | `targetUrl` (required). Refused with `TargetHostNotAllowed` for a host that is not on the `webhookRouteTargetHosts` list, and with `CustomHeadersSet` while custom headers are set for the global target |
| `list_queued_webhooks` | `state` (`waiting` by default, `delayed` or `active`), `account`, `webhookRoute`, `page`, `pageSize` |
| `delete_webhook_route` | `webhookRoute` |
| `get_token_log`, `get_blocklist` and every other listing | `page`, `pageSize` (at most 100), plus the listing's own filters: `query` on `list_oauth2_apps`, `list_gateways`, `list_webhook_routes` and `list_tokens`, `account` on `list_tokens` and `list_failed_webhooks` |

### Calendars, contacts and tasks

| Tool | Required | Optional |
|------|----------|----------|
| `list_calendars`, `list_address_books`, `list_task_lists` | `account` | |
| `list_events` | `account`, `start`, `end` | `calendars` (array of calendar ids), `q`, `expand`, `metadataKey`, `metadataValue`, `page`, `pageSize` (at most 100) |
| `get_event` | `account`, `calendar`, `event` | |
| `create_event` | `account`, `calendar`, `start` | `end`, `title`, `description`, `location`, `allDay`, `recurrence`, `attendees`, `busy`, `visibility` (`default` or `private`), `reminders`, `conference`, `metadata`, `notify` (`all`, `external` or `none`) |
| `update_event` | `account`, `calendar`, `event` | The `create_event` fields, plus `scope` (`instance`, `following` or `series`) for a recurring event |
| `delete_event` | `account`, `calendar`, `event` | `scope`, `notify`, `comment` |
| `respond_to_event` | `account`, `calendar`, `event`, `status` (`accepted`, `tentative` or `declined`) | `comment`, `notify` (`all` or `none`) |
| `get_free_busy` | `account`, `start`, `end`, `addresses` | |
| `list_contacts` | `account`, `addressBook` | `q`, `metadataKey`, `metadataValue`, `page`, `pageSize` (at most 100) |
| `search_contacts` | `account`, `q` | |
| `get_contact`, `delete_contact` | `account`, `addressBook`, `contact` | |
| `create_contact` | `account`, `addressBook` | `name`, `nickname`, `emails`, `phones`, `addresses`, `urls`, `organization`, `birthday`, `notes`, `groups`, `metadata` |
| `update_contact` | `account`, `addressBook`, `contact` | The `create_contact` fields |
| `list_tasks` | `account`, `taskList` | `showCompleted`, `page`, `pageSize` (at most 100) |
| `get_task`, `delete_task` | `account`, `taskList`, `task` | |
| `create_task` | `account`, `taskList`, `title` | `notes`, `status` (`needsAction`, `inProgress`, `completed` or `cancelled`), `due`, `priority` (`low`, `normal` or `high`) |
| `update_task` | `account`, `taskList`, `task` | The `create_task` fields |

The field shapes are those of the REST endpoints, described in [Calendars, Contacts and Tasks](/docs/calendars-contacts).

### Documentation

**`search_docs`** takes one argument, `query` (required, string, at most 200 characters used), and returns up to five matching sections of the documentation the endpoint serves to agents, each with the `emailengine://docs/` URI of its document. It wraps no route, needs no scope or permission, and is offered to every credential. See [Agent Documentation and Prompts](/docs/mcp/agent-documentation#through-search_docs).

## Message bodies

Since v2.97.0 `get_message` and `get_message_text` return the body as Markdown, made from the sanitized [web-safe HTML](/docs/receiving/web-safe-html), or from the plaintext part when a message carries no HTML one. Before that they returned the web-safe HTML itself in `text.html`. It is the only rendering these tools return, and the agent does not choose it: `textType`, `webSafeHtml`, `preProcessHtml`, `embedAttachedImages` and `maxBytes` are set by the server and absent from the tool schemas.

`get_message` carries the body inline, so reading one message is one call:

```json
{
  "id": "AAAAAgAAAAE",
  "subject": "Re: Export is empty",
  "from": { "name": "Support", "address": "support@example.org" },
  "flags": ["\\Seen"],
  "text": {
    "id": "AAAAAgAAAAGTkJGhMZA",
    "encodedSize": { "html": 610 },
    "hasMore": false,
    "markdown": "We closed ticket [#8812](https://example.com/tickets/8812). Reopen it if:\n\n- the export is still empty\n- the **date range** is wrong\n\nOn Mon, Dec 21, 2026 at 9:14 AM John Doe wrote:\n\n> The export is empty since Friday."
  }
}
```

`hasMore: true` means the body was longer than the [budget](#size-limits) of the tool. That is when `get_message_text` is needed, called with `text.id`. It returns the body as `markdown`, beside its own `hasMore`.

- **Kept:** links, lists, tables, emphasis and quotes.
- **Left out:** text the sender hid with its own style, and tracking images. Hidden text is a place to put instructions for a model.
- **Inline images** stay `![alt](cid:...)` references. They name attachments that `get_attachment` can fetch.

### Only the new text

Quoted reply and forward history shows as `>` quote blocks. Set `newContentOnly` on either tool to get only what the sender wrote this time: the quoted history, signatures and disclaimers are removed, and `removed` says what was taken out. The body above becomes:

```json
{
  "hasMore": false,
  "markdown": "We closed ticket [#8812](https://example.com/tickets/8812). Reopen it if:\n\n- the export is still empty\n- the **date range** is wrong",
  "removed": { "quotes": true, "signature": false }
}
```

`removed.signature` covers signatures and disclaimers. The removal is best effort: a signature that is not recognized with confidence stays in the body.

## Results

A successful tool call returns the endpoint's JSON response twice: once as text, for models that read the content block, and once as `structuredContent`, for clients that parse it.

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\"total\":1,\"pages\":1,\"page\":0,\"accounts\":[{\"account\":\"user123\",\"name\":\"John Doe\",\"email\":\"john.doe@example.com\",\"type\":\"imap\",\"state\":\"connected\"}]}"
      }
    ],
    "structuredContent": {
      "total": 1,
      "pages": 1,
      "page": 0,
      "accounts": [
        {
          "account": "user123",
          "name": "John Doe",
          "email": "john.doe@example.com",
          "type": "imap",
          "state": "connected"
        }
      ]
    }
  }
}
```

The JSON is compact on purpose: indentation is padding to a model, and it counts against the size cap below.

### Errors

A failed tool call is a result, not a protocol error. This one is a `send_message` call the credential may not make. The result carries `isError: true` and the API's own error body, so an agent can read what went wrong and correct itself:

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\"statusCode\":403,\"error\":\"Forbidden\",\"message\":\"Unauthorized permission\",\"requiredPermission\":{\"action\":\"send\",\"group\":\"submit\"}}\n\nSee emailengine://docs/sending (resources/read, or search_docs) for what this means and what to do next."
      }
    ],
    "isError": true
  }
}
```

Since v2.92.0 the text of such a result ends with a line pointing at the agent document that explains the failure, for example `See emailengine://docs/errors (resources/read, or search_docs) for what this means and what to do next.` Which document is named depends on the tool; see [In the server instructions and in failed results](/docs/mcp/agent-documentation#in-the-server-instructions-and-in-failed-results).

Argument mistakes are caught before dispatch and named:

```json
{ "content": [{ "type": "text", "text": "Missing required tool argument: message" }], "isError": true }
```

```json
{ "content": [{ "type": "text", "text": "Unknown tool argument: bogus" }], "isError": true }
```

Calling a tool that does not exist is a JSON-RPC error rather than a result, because no tool ran - see [Error codes](/docs/mcp/protocol#error-codes).

### Size limits

| Limit | Value | What happens |
|-------|-------|--------------|
| Tool result | 128 KB | The text is cut at the limit and a notice is appended naming the full size; `structuredContent` is omitted so the cap is not defeated |
| `get_message` body | 32768 bytes of Markdown | The body is cut at the end of a line, never inside a code block, and `text.hasMore` is set |
| `get_message_text` body | 65536 bytes of Markdown | Same, reported as `hasMore` |
| Page size on any listing | 100 entries | The schema says so, and a larger request is clamped |
| Inline attachment or message source | 1 MB | `get_attachment` and `get_message_source` fail; download the file over the REST endpoint instead |
| Accounts in `resources/list` | 500 | Larger instances are browsed with `list_accounts` and its paging arguments |

The two body budgets are set well under the 128 KB result cap, so an ordinary message never reaches truncation: a truncated result leaves the caller with a JSON fragment it cannot parse. The Markdown is made from at most the first 256 KB of a text part in `get_message` and the first 1 MB in `get_message_text`, and `hasMore` is set when a part was longer than that too.

A single message can carry megabytes of text, and an oversized result degrades or breaks the calling model, so the caps err low. When one bites, narrow the request rather than working around it: page smaller, search instead of listing, and follow `hasMore` only when the rest of the body actually matters.

### Binary results

`get_attachment` returns an embedded resource rather than text:

```json
{
  "content": [
    {
      "type": "resource",
      "resource": {
        "uri": "emailengine://account/user123/attachment/AAAAAQAACnAcdefgh",
        "mimeType": "application/pdf",
        "blob": "JVBERi0xLjQKJcfs..."
      }
    }
  ]
}
```

The URI is a stable identifier for the client to attach the blob to. It is not listed by `resources/list` and not readable with `resources/read` - the content is in the result.

## Resources

Each account the credential can see is published as an MCP resource, and the agent documentation follows the accounts in the same listing (see [Agent Documentation and Prompts](/docs/mcp/agent-documentation#as-resources)):

```json
{
  "uri": "emailengine://account/user123",
  "name": "user123",
  "title": "John Doe",
  "description": "john.doe@example.com, state: connected",
  "mimeType": "application/json"
}
```

`resources/read` on that URI returns the same payload as `get_account`. Clients that browse resources can therefore show what a credential reaches without calling a tool, and an account-bound credential sees exactly its own account.

Accounts whose id contains `/`, `?` or `#`, or is `.` or `..`, are skipped in the listing: they cannot round-trip through the URI. Their mail is still reachable through the tools, which take the id as an argument.

Modern-revision clients can also subscribe to an account resource and be notified when its state changes - see [Subscriptions](/docs/mcp/protocol#subscriptions).

## Version history

| Version | Change |
|---------|--------|
| v2.79.2 | The MCP endpoint and the mail tools |
| v2.80.1 | The management tools and the `mcp-manage` scope |
| v2.85.0 | The folder tools, the bulk message tools, `send_draft`, `create_delivery_test`, `get_queued_message`, `get_template` and `resume_account` |
| v2.86.0 | `get_server_signatures`, `get_message_source`, `verify_gateway`, `delete_blocklist` and the failed webhook delivery tools |
| v2.92.0 | `get_thread`, `search_docs` and the tools that write webhook routes. The listing tools return messages in the [short form](#short-message-entries). MCP support is no longer labeled beta |
| v2.93.0 | `get_message_invitations`, `respond_to_invitation` and the calendar, contacts and tasks tools |
| v2.97.0 | Message bodies are Markdown instead of HTML, and `newContentOnly` leaves out quoted history and signatures. The webhook route test can send a sample of a real event |
| v2.99.0 | `get_instance_health`, `list_queued_webhooks`, `test_webhook_target`, `set_webhook_target`, `check_webhook_route` and `check_ai_filter` |
| v2.100.0 | The [short form](#short-message-entries) says `hasAttachments` instead of listing the attachments, and has the first `cc` addresses. Listing a Gmail API account costs about a third of the quota it did |

## See Also

- [Access Control](/docs/mcp/access-control) - which of these tools a given credential is offered
- [Agent Documentation and Prompts](/docs/mcp/agent-documentation) - the documents behind `search_docs` and the ready-made workflows
- [Protocol Reference](/docs/mcp/protocol) - `tools/list`, `tools/call` and the rest of the wire format
- [Web Safe HTML](/docs/receiving/web-safe-html) - the sanitized HTML the Markdown bodies are made from
- [Messages API](/docs/api-reference/messages-api) - the REST endpoints behind the reading and organizing tools
- [EmailEngine IDs Explained](/docs/receiving/ids-explained) - message ids, text ids and how they change
