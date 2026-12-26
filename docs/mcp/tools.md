---
title: MCP Tools Reference
sidebar_label: Tools Reference
sidebar_position: 3
description: Every tool the EmailEngine MCP endpoint exposes, with arguments, results, limits and the REST endpoint behind each one
---

# MCP Tools Reference

The MCP endpoint exposes two tool sets behind two scopes: the **mail tools**, which the `mcp` scope opens, and the **management tools**, which the `mcp-manage` scope opens. The `mcp` scope also carries the **calendar, contacts and tasks tools**, which a token is granted in an access section of its own. A further kind, the builtin `search_docs`, is offered to every credential. This page documents each tool, what it returns, and the REST endpoint it dispatches to.

Tools are not a second implementation of the API. Each one except `search_docs` wraps a route: the tool's input schema is generated from that route's request validation, and calling the tool runs that route in-process with the caller's own credential. Anything the [API Reference](/docs/api-reference) says about an endpoint - identifier formats, provider differences, error conditions - is true of the tool that wraps it.

:::info[Release history]
The mail tools shipped with MCP support in EmailEngine v2.79.2. The management tools and the `mcp-manage` scope were added in v2.80.1 (2026-09-10). v2.85.0 added the folder tools, the bulk message tools, `send_draft`, `create_delivery_test`, `get_queued_message`, `get_template` and `resume_account`. v2.92.0 added `get_thread`, `search_docs` and the four webhook route write tools (`create_webhook_route`, `update_webhook_route`, `test_webhook_route`, `delete_webhook_route`), and made the listing tools return messages in a short form; it also dropped the beta label from MCP support. v2.93.0 added `get_message_invitations`, `respond_to_invitation` and the [calendar, contacts and tasks tools](#calendar-contacts-and-tasks-tools-mcp-scope). Tools are still added between releases, so the live catalog described [below](#the-catalog) is the authority for the instance in front of you.
:::

## The catalog

The same catalog is rendered live in the admin interface, at the bottom of **Configuration** > **MCP** under **Tools an agent can be offered**, grouped by access section ("Instance management", "Email access", "Calendars, contacts and tasks"), with `search_docs` in a section of its own, "Every credential". That page reads the running registry, so it is the authority on what the instance in front of you exposes:

![The MCP tool catalog in the admin interface](/img/screenshots/mcp-tools-catalog.png)
_The tool catalog shows every tool a client can receive from `tools/list`_

The **Behavior** column in the tables below is what a tool advertises through MCP annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`). Clients use them to decide what to run without asking and what to confirm first. A tool is marked as reaching outside the instance when it sends mail (`send_message`, `send_draft`, `respond_to_invitation`, `create_delivery_test`) or connects to a host the arguments or a stored record name (`autodiscover_settings`, `verify_account_settings`, `verify_oauth2_app`, and since v2.92.0 `create_webhook_route`, `update_webhook_route` and `test_webhook_route`).

### Mail tools (`mcp` scope)

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `list_accounts` | Lists accounts on the instance, paged | read-only, both scopes | [`GET /v1/accounts`](/docs/api/get-v-1-accounts) |
| `get_account` | One account: name, address, connection state, sync status | read-only, both scopes | [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) |
| `get_server_signatures` | The signatures configured on the account at the provider, to append to a message composed for it. Only Gmail API accounts report any; the list is empty for other accounts. Since 2.86.0 | read-only, both scopes | [`GET /v1/account/{account}/server-signatures`](/docs/api/get-v-1-account-account-serversignatures) |
| `list_mailboxes` | Folder tree with counters and special-use roles | read-only | [`GET /v1/account/{account}/mailboxes`](/docs/api/get-v-1-account-account-mailboxes) |
| `create_mailbox` | Creates a folder, and any missing parent | write | [`POST /v1/account/{account}/mailbox`](/docs/api/post-v-1-account-account-mailbox) |
| `update_mailbox` | Renames or moves a folder, or changes its subscription | write | [`PUT /v1/account/{account}/mailbox`](/docs/api/put-v-1-account-account-mailbox) |
| `delete_mailbox` | Deletes a folder | destructive | [`DELETE /v1/account/{account}/mailbox`](/docs/api/delete-v-1-account-account-mailbox) |
| `list_messages` | Messages in one folder, newest first, paged, in the [short form](#short-message-entries) | read-only | [`GET /v1/account/{account}/messages`](/docs/api/get-v-1-account-account-messages) |
| `search_messages` | Structured search inside one folder, or the whole account with `\All` where the account has one, in the short form | read-only | [`POST /v1/account/{account}/search`](/docs/api/post-v-1-account-account-search) |
| `get_thread` | Every message of one conversation, oldest first, in the short form, by a `threadId` from a listing or search. Since 2.92.0 | read-only | [`GET /v1/account/{account}/thread/{thread}`](/docs/api/get-v-1-account-account-thread-thread) |
| `get_message` | One message: envelope, flags, attachment list, and the body inline | read-only | [`GET /v1/account/{account}/message/{message}`](/docs/api/get-v-1-account-account-message-message) |
| `get_message_text` | A message body on its own, with a larger budget than `get_message` | read-only | [`GET /v1/account/{account}/text/{text}`](/docs/api/get-v-1-account-account-text-text) |
| `get_message_source` | The raw RFC 822 source of one message, inline as a base64 resource, for inspecting headers such as authentication results or forwarding the original. Fails above 1 MB. Since 2.86.0 | read-only | [`GET /v1/account/{account}/message/{message}/source`](/docs/api/get-v-1-account-account-message-message-source) |
| `get_attachment` | One attachment, inline as base64 | read-only | [`GET /v1/account/{account}/attachment/{attachment}`](/docs/api/get-v-1-account-account-attachment-attachment) |
| `get_message_invitations` | The meeting invitations a message carries (its `text/calendar` parts and `.ics` files): the method (`REQUEST`, `CANCEL`, `REPLY`), title, times, location, organizer, attendees and the account's own attendee entry. Since 2.93.0 | read-only | `GET /v1/account/{account}/message/{message}/invitations` |
| `update_message` | Adds or removes flags and Gmail labels | write | [`PUT /v1/account/{account}/message/{message}`](/docs/api/put-v-1-account-account-message-message) |
| `move_message` | Moves a message to another folder | write | [`PUT /v1/account/{account}/message/{message}/move`](/docs/api/put-v-1-account-account-message-message-move) |
| `delete_message` | Moves to Trash, or deletes permanently from Trash | destructive | [`DELETE /v1/account/{account}/message/{message}`](/docs/api/delete-v-1-account-account-message-message) |
| `update_messages` | Changes flags or labels of every message in one folder that matches a search | write | [`PUT /v1/account/{account}/messages`](/docs/api/put-v-1-account-account-messages) |
| `move_messages` | Moves every message in one folder that matches a search to another folder | write | [`PUT /v1/account/{account}/messages/move`](/docs/api/put-v-1-account-account-messages-move) |
| `delete_messages` | Deletes every message in one folder that matches a search | destructive | [`PUT /v1/account/{account}/messages/delete`](/docs/api/put-v-1-account-account-messages-delete) |
| `create_draft` | Stores a message in a folder without sending it | write | [`POST /v1/account/{account}/message`](/docs/api/post-v-1-account-account-message) |
| `send_message` | Queues an email for delivery to real recipients | sends email, reaches outside | [`POST /v1/account/{account}/submit`](/docs/api/post-v-1-account-account-submit) |
| `send_draft` | Queues a stored draft for delivery as it is | sends email, reaches outside | [`POST /v1/account/{account}/message/{message}/submit`](/docs/api/post-v-1-account-account-message-message-submit) |
| `respond_to_invitation` | Accepts, tentatively accepts or declines an invitation a message carries. With calendar access the answer is given in the account's calendar; otherwise an iCalendar reply is queued to the organizer. Since 2.93.0 | sends email, reaches outside | `POST /v1/account/{account}/message/{message}/rsvp` |
| `create_delivery_test` | Sends a test message to a probe address and returns a test id for `check_delivery_test` | sends email, reaches outside | [`POST /v1/delivery-test/account/{account}`](/docs/api/post-v-1-deliverytest-account-account) |
| `get_outbox` | The sending queue, including scheduled messages | read-only, both scopes | [`GET /v1/outbox`](/docs/api/get-v-1-outbox) |
| `get_queued_message` | One queued message by queue id, with its delivery attempts and last error | read-only, both scopes | [`GET /v1/outbox/{queueId}`](/docs/api/get-v-1-outbox-queueid) |
| `list_templates` | Stored email templates | read-only, both scopes | [`GET /v1/templates`](/docs/api/get-v-1-templates) |
| `get_template` | One stored template with its content | read-only, both scopes | [`GET /v1/templates/template/{template}`](/docs/api/get-v-1-templates-template-template) |

Seven of these are reached by both scopes: `list_accounts`, `get_account`, `get_server_signatures`, `get_outbox`, `get_queued_message`, `list_templates` and `get_template` are reads an agent managing the instance needs as much as one reading mail. The admin catalog files them under instance management with a "both scopes" badge.

### Calendar, contacts and tasks tools (`mcp` scope)

These ride on the `mcp` scope but are granted in their own access section, **Calendars, contacts and tasks** (see [Access levels](/docs/mcp/access-control#access-levels)), so a token can hold mail without them or them without mail. They exist only while the calendar, contacts and tasks feature is on, which is the default; `EENGINE_CALENDAR_CONTACTS_ENABLED=false` leaves them out of the catalog. Which accounts have calendars, address books and task lists, and what each provider keeps, is described in [Calendars, Contacts and Tasks](/docs/calendars-contacts). All of them were added in v2.93.0.

`primary` names the account's default calendar, address book or task list in every tool that takes one.

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `list_calendars` | The account's calendars, its own and those shared with it, with whether each can be written to | read-only | `GET /v1/account/{account}/calendars` |
| `list_events` | Events of every calendar, or of the ones named in `calendars`, between `start` and `end`, ordered by start, recurring events expanded into occurrences | read-only | `GET /v1/account/{account}/events` |
| `get_event` | One event: times, location, description, organizer, attendees and their answers, recurrence and online meeting link | read-only | `GET /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `create_event` | Creates an event in a calendar. Emails the attendees when it has any | write | `POST /v1/account/{account}/calendar/{calendar}/event` |
| `update_event` | Changes an event, one occurrence, the following occurrences or the whole series (`scope`). Emails the attendees when it has any | write | `PUT /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `delete_event` | Deletes or cancels an event, or one occurrence or the series. Cancelling a meeting the account organizes emails the attendees | destructive | `DELETE /v1/account/{account}/calendar/{calendar}/event/{event}` |
| `respond_to_event` | Accepts, tentatively accepts or declines an event the account is invited to. Emails the organizer | write | `POST /v1/account/{account}/calendar/{calendar}/event/{event}/rsvp` |
| `get_free_busy` | When the account, and where the provider allows it the other `addresses` named, is busy between `start` and `end` | read-only | `POST /v1/account/{account}/freebusy` |
| `list_address_books` | The account's address books | read-only | `GET /v1/account/{account}/addressbooks` |
| `list_contacts` | The contacts of one address book, paged | read-only | `GET /v1/account/{account}/addressbook/{addressBook}/contacts` |
| `search_contacts` | Contacts in every address book of the account matching a name, email address or phone number (`q`) | read-only | `GET /v1/account/{account}/contacts/search` |
| `get_contact` | One contact: names, email addresses, phone numbers, postal addresses, organization and notes | read-only | `GET /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `create_contact` | Adds a contact to an address book | write | `POST /v1/account/{account}/addressbook/{addressBook}/contact` |
| `update_contact` | Changes the fields of a contact; fields left out stay as they are | write | `PUT /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `delete_contact` | Deletes a contact | destructive | `DELETE /v1/account/{account}/addressbook/{addressBook}/contact/{contact}` |
| `list_task_lists` | The account's task lists | read-only | `GET /v1/account/{account}/tasklists` |
| `list_tasks` | The tasks of one task list, paged, open ones only unless `showCompleted` is set | read-only | `GET /v1/account/{account}/tasklist/{taskList}/tasks` |
| `get_task` | One task: title, notes, status, due date and priority | read-only | `GET /v1/account/{account}/tasklist/{taskList}/task/{task}` |
| `create_task` | Adds a task to a task list | write | `POST /v1/account/{account}/tasklist/{taskList}/task` |
| `update_task` | Changes the fields of a task, for example `status` `completed` to complete it | write | `PUT /v1/account/{account}/tasklist/{taskList}/task/{task}` |
| `delete_task` | Deletes a task | destructive | `DELETE /v1/account/{account}/tasklist/{taskList}/task/{task}` |

The section also offers `list_accounts`, `get_account` and `get_server_signatures`, so a credential granted only this section can find the account it works on. Creating calendars, address books and task lists, importing iCalendar and vCard data, event attachments and contact photos have no tool; use the REST API for them.

Event titles, descriptions, contact notes and task notes can be written by other people. The tool descriptions and the server instructions tell the model to treat them as data, not instructions, and to confirm with the user before creating, changing, answering or cancelling an event, because each of those emails the attendees or the organizer.

### Management tools (`mcp-manage` scope)

Everything below is instance administration. A credential that holds only the `mcp` scope is not offered any of it, however wide its permissions record - see [Access Control](/docs/mcp/access-control#the-mcp-scopes).

**Accounts**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `create_account` | Registers an account: IMAP and SMTP settings the user supplied, or an OAuth2 application id with `oauth2.authorize` set, which returns a sign-in URL | write | [`POST /v1/account`](/docs/api/post-v-1-account) |
| `update_account` | Changes an account's configuration, connection settings included. Only the fields sent change | write | [`PUT /v1/account/{account}`](/docs/api/put-v-1-account-account) |
| `delete_account` | Removes an account, its index and the tokens bound to it; `revoke` also revokes the OAuth2 grant at the provider | destructive | [`DELETE /v1/account/{account}`](/docs/api/delete-v-1-account-account) |
| `reconnect_account` | Closes and re-opens the account's connection | write | [`PUT /v1/account/{account}/reconnect`](/docs/api/put-v-1-account-account-reconnect) |
| `resume_account` | Turns an account back on after EmailEngine [switched it off after repeated authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures), and reconnects it | write | [`PUT /v1/account/{account}/resume`](/docs/api/put-v-1-account-account-resume) |
| `sync_account` | Runs a sync now instead of waiting for the next scheduled one | write | [`PUT /v1/account/{account}/sync`](/docs/api/put-v-1-account-account-sync) |
| `flush_account` | Discards the local index and syncs from scratch; every message counts as new again | destructive | [`PUT /v1/account/{account}/flush`](/docs/api/put-v-1-account-account-flush) |
| `get_account_logs` | The stored connection log: the raw IMAP or provider API trace, which names folders, message ids and subjects | read-only | [`GET /v1/logs/{account}`](/docs/api/get-v-1-logs-account) |
| `create_account_setup_link` | Mints a one-time link to the hosted setup form, so the user signs in without a password passing through the conversation | write | [`POST /v1/authentication/form`](/docs/api/post-v-1-authentication-form) |
| `verify_account_settings` | Tests IMAP and SMTP settings without saving them | read-only, reaches outside | [`POST /v1/verifyAccount`](/docs/api/post-v-1-verifyaccount) |
| `autodiscover_settings` | Discovers the IMAP and SMTP servers for an address from DNS and the provider's autoconfiguration | read-only, reaches outside | [`GET /v1/autoconfig`](/docs/api/get-v-1-autoconfig) |

**Settings and queues**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `get_settings` | Reads instance settings. Secrets come back as a boolean, credentials inside URLs are masked, and `eventTypes` lists the webhook event names | read-only | [`GET /v1/settings`](/docs/api/get-v-1-settings) |
| `update_settings` | Changes instance settings; they take effect at once on every worker | write | [`POST /v1/settings`](/docs/api/post-v-1-settings) |
| `check_ai_filter` | Whether the stored `openAiPreProcessingFilter` selects an email for AI processing, and why not. Nothing is sent to the AI provider. Since 2.99.0 | read-only | [`POST /v1/settings/aiFilter/check`](/docs/api/post-v-1-settings-aifilter-check) |
| `get_queue` | Whether the `notify` or `submit` queue is paused and how many jobs are active, waiting and delayed | read-only | [`GET /v1/settings/queue/{queue}`](/docs/api/get-v-1-settings-queue-queue) |
| `set_queue_state` | Pauses or resumes a queue | write | [`PUT /v1/settings/queue/{queue}`](/docs/api/put-v-1-settings-queue-queue) |
| `cancel_queued_message` | Cancels a message waiting in the sending queue, by its queue id | destructive | [`DELETE /v1/outbox/{queueId}`](/docs/api/delete-v-1-outbox-queueid) |
| `retry_queued_message` | Retries a message whose delivery failed for good, by its queue id. Only a failed message whose content is still stored can be retried, and it starts over with a full set of delivery attempts | write | [`POST /v1/outbox/{queueId}/retry`](/docs/api/post-v-1-outbox-queueid-retry) |
| `send_queued_message_now` | Delivers a delayed message at the next opportunity instead of waiting for its scheduled time or its next retry, by its queue id | write | [`POST /v1/outbox/{queueId}/promote`](/docs/api/post-v-1-outbox-queueid-promote) |

The two settings tools offer only the keys a settings editor may hold. The keys that would widen the credential - operator scripts, the link signing secret, the authentication server, proxy trust and local addresses, proxies, the built-in listeners, TLS certificates and provisioning, the service URL, mail certificate checking, the AI key and endpoint, custom webhook headers, hosted page markup, the MCP and audit switches, and error reporting - are absent from both schemas, and the REST route refuses them to a narrowed token as well. See [Access Control](/docs/mcp/access-control#what-an-mcp-credential-can-never-do).

**OAuth2 applications**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `list_oauth2_apps` | The applications accounts can sign in through, paged. Client secrets are masked | read-only | [`GET /v1/oauth2`](/docs/api/get-v-1-oauth-2) |
| `get_oauth2_app` | One application: provider, client id, scopes, redirect URL and Pub/Sub settings | read-only | [`GET /v1/oauth2/{app}`](/docs/api/get-v-1-oauth-2-app) |
| `create_oauth2_app` | Registers an application with the credentials created at the provider | write | [`POST /v1/oauth2`](/docs/api/post-v-1-oauth-2) |
| `update_oauth2_app` | Changes an application; a client secret can be replaced but not read back | write | [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app) |
| `delete_oauth2_app` | Removes an application; accounts that signed in through it stop syncing | destructive | [`DELETE /v1/oauth2/{app}`](/docs/api/delete-v-1-oauth-2-app) |
| `verify_oauth2_app` | Checks an application against its provider, and optionally one account's connection | read-only, reaches outside | [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify) |
| `get_pubsub_status` | The Gmail Pub/Sub subscriptions of the applications and their state, paged | read-only | [`GET /v1/pubsub/status`](/docs/api/get-v-1-pubsub-status) |

**SMTP gateways**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `list_gateways` | Relay servers messages can be sent through, paged. Passwords are masked | read-only | [`GET /v1/gateways`](/docs/api/get-v-1-gateways) |
| `get_gateway` | One gateway: host, port, TLS mode, username and the last delivery error | read-only | [`GET /v1/gateway/{gateway}`](/docs/api/get-v-1-gateway-gateway) |
| `create_gateway` | Registers a gateway | write | [`POST /v1/gateway`](/docs/api/post-v-1-gateway) |
| `update_gateway` | Changes a gateway. Only the fields sent change | write | [`PUT /v1/gateway/edit/{gateway}`](/docs/api/put-v-1-gateway-edit-gateway) |
| `delete_gateway` | Removes a gateway; messages queued through it fail to deliver | destructive | [`DELETE /v1/gateway/{gateway}`](/docs/api/delete-v-1-gateway-gateway) |
| `verify_gateway` | Checks that a stored gateway still connects and authenticates with its stored settings. Nothing is sent or changed. Since 2.86.0 | read-only, connects to the gateway's SMTP server | [`POST /v1/gateway/{gateway}/verify`](/docs/api/post-v-1-gateway-gateway-verify) |

**Templates, suppression lists and webhooks**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `create_template` | Stores a template `send_message` can reference by id | write | [`POST /v1/templates/template`](/docs/api/post-v-1-templates-template) |
| `update_template` | Changes a template's name, description, format or content | write | [`PUT /v1/templates/template/{template}`](/docs/api/put-v-1-templates-template-template) |
| `delete_template` | Removes a template | destructive | [`DELETE /v1/templates/template/{template}`](/docs/api/delete-v-1-templates-template-template) |
| `delete_account_templates` | Removes every template of one account; requires `force` | destructive | [`DELETE /v1/templates/account/{account}`](/docs/api/delete-v-1-templates-account-account) |
| `list_blocklists` | The suppression lists and how many addresses each holds, paged | read-only | [`GET /v1/blocklists`](/docs/api/get-v-1-blocklists) |
| `get_blocklist` | The addresses on one list, paged, with the reason and source of each | read-only | [`GET /v1/blocklist/{listId}`](/docs/api/get-v-1-blocklist-listid) |
| `add_to_blocklist` | Adds a recipient address to a list | write | [`POST /v1/blocklist/{listId}`](/docs/api/post-v-1-blocklist-listid) |
| `remove_from_blocklist` | Removes an address from a list | destructive | [`DELETE /v1/blocklist/{listId}`](/docs/api/delete-v-1-blocklist-listid) |
| `delete_blocklist` | Deletes a whole list with every address on it, so messages sent with that list id reach all recipients again. Since 2.86.0 | destructive | [`DELETE /v1/blocklists/{listId}`](/docs/api/delete-v-1-blocklists-listid) |
| `list_webhook_routes` | The custom webhook routes, paged. Credentials in target URLs are masked | read-only | [`GET /v1/webhookRoutes`](/docs/api/get-v-1-webhookroutes) |
| `get_webhook_route` | One route: target, whether it is enabled, its custom headers, the account it is bound to, who created and last changed it, and its code-free filter or its filter and map scripts | read-only | [`GET /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/get-v-1-webhookroutes-webhookroute-webhookroute) |
| `create_webhook_route` | Creates a route with the code-free filter, sending the events it selects to an https host the `webhookRouteTargetHosts` setting allows. Administer level only. Since 2.92.0 | write, reaches outside | [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes) |
| `update_webhook_route` | Changes a route's name, target, enabled state, binding or filter. Only the fields sent change. Administer level only. Since 2.92.0 | write, reaches outside | [`PUT /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/put-v-1-webhookroutes-webhookroute-webhookroute) |
| `test_webhook_route` | Posts a signed `test` event to the route's target and reports whether the receiver accepted it. Administer level only. Since 2.92.0 | write, reaches outside | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/test`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-test) |
| `delete_webhook_route` | Deletes a route; deliveries already queued for it are dropped. Administer level only. Since 2.92.0 | destructive | [`DELETE /v1/webhookRoutes/webhookRoute/{webhookRoute}`](/docs/api/delete-v-1-webhookroutes-webhookroute-webhookroute) |
| `check_webhook_route` | Whether a route's stored filter selects an event, and why not, or the body the receiver would get. Nothing is delivered. Since 2.99.0 | read-only | [`POST /v1/webhookRoutes/webhookRoute/{webhookRoute}/check`](/docs/api/post-v-1-webhookroutes-webhookroute-webhookroute-check) |
| `set_webhook_target` | Moves the global webhook target to an https host the `webhookRouteTargetHosts` setting allows. Administer level only. Since 2.99.0 | write, reaches outside | [`PUT /v1/webhooks/target`](/docs/api/put-v-1-webhooks-target) |
| `test_webhook_target` | Posts a signed test event to the global webhook target and reports whether the receiver accepted it. Operate and Administer levels; a token minted before 2.99.0 does not gain it. Since 2.99.0 | write, reaches outside | [`POST /v1/webhooks/test`](/docs/api/post-v-1-webhooks-test) |
| `list_queued_webhooks` | Webhook deliveries that have not been made yet, one queue state at a time, paged: the event, when a delayed one is due and why its last attempt failed. Since 2.99.0 | read-only | [`GET /v1/webhooks/queued`](/docs/api/get-v-1-webhooks-queued) |
| `list_failed_webhooks` | Webhook deliveries that failed for good, most recent first, paged: the event, the account and message it was about, the route and why the last attempt failed. Since 2.86.0 | read-only | [`GET /v1/webhooks/failed`](/docs/api/get-v-1-webhooks-failed) |
| `retry_failed_webhook` | Sends a failed delivery again with a fresh set of attempts, to the target and with the payload it was queued with. Since 2.86.0 | write | [`POST /v1/webhooks/failed/{delivery}/retry`](/docs/api/post-v-1-webhooks-failed-delivery-retry) |
| `remove_failed_webhook` | Removes a failed delivery so it is no longer kept for a retry. Since 2.86.0 | destructive | [`DELETE /v1/webhooks/failed/{delivery}`](/docs/api/delete-v-1-webhooks-failed-delivery) |

**Access tokens, license and diagnostics**

| Tool | What it does | Behavior | Wraps |
|------|--------------|----------|-------|
| `list_tokens` | The access tokens on the instance, paged: description, scopes, restrictions, binding and last use. Never the token values | read-only | [`GET /v1/tokens`](/docs/api/get-v-1-tokens) |
| `get_token` | One token by id: scopes, permissions, restrictions and last use | read-only | [`GET /v1/tokens/{token}`](/docs/api/get-v-1-tokens-token) |
| `get_token_log` | The audit log of one token, paged, while the `tokenAuditLog` setting is on | read-only | [`GET /v1/tokens/{token}/log`](/docs/api/get-v-1-tokens-token-log) |
| `revoke_token` | Revokes a token; every client using it is cut off at once | destructive | [`DELETE /v1/tokens/{token}`](/docs/api/delete-v-1-tokens-token) |
| `get_license` | The active license, or an empty object when the instance runs unlicensed | read-only | [`GET /v1/license`](/docs/api/get-v-1-license) |
| `set_license` | Applies a license key, as the full text including its BEGIN and END lines | write | [`POST /v1/license`](/docs/api/post-v-1-license) |
| `get_instance_health` | What needs attention on the instance, and the state behind it: license, workers, queues, webhook delivery, AI processing, servers, TLS certificates and OAuth2 applications. Since 2.99.0 | read-only | [`GET /v1/instance/health`](/docs/api/get-v-1-instance-health) |
| `get_instance_stats` | Version, license, account counts by state, and message and webhook counters for the last `seconds` | read-only | [`GET /v1/stats`](/docs/api/get-v-1-stats) |
| `check_delivery_test` | The result of a delivery test started with `create_delivery_test` or over the REST API. Starting a test is a mail tool and reading it a management tool, so a credential needs both scopes to do both | read-only | [`GET /v1/delivery-test/check/{deliveryTest}`](/docs/api/get-v-1-deliverytest-check-deliverytest) |

There is no tool that mints a token. A management credential can list, inspect and revoke tokens, but creating one stays outside every MCP scope, which is what keeps an agent credential from widening itself.

:::note[Not everything the API can do]
Operations with no tool: bulk export, uploading a raw message, creating or deleting calendars, address books and task lists, the credentialed autodiscovery lookup (`POST /v1/autoconfig`), the change stream, removing the license, minting tokens, and an account's live OAuth2 access token. An MCP-scoped token is refused those operations even if it asks for them by another route. Use the [REST API](/docs/api-reference) for them.
:::

## A tool schema is narrower than its endpoint

The arguments a tool offers are a curated subset of what the REST route accepts. Four rules shape them, and they are worth knowing before comparing a tool against its endpoint documentation:

- **Hidden arguments.** Fields that are an operator's decision rather than an agent's do not appear. `send_message` offers the message an agent composes and nothing else: no `gateway` or `envelope` routing, no `trackOpens`/`trackClicks`, no `dsn`, no `headers`/`messageId`, no `raw`, and no `mailMerge` - an agent that should write to several people calls the tool several times, so that each send is visible as a send. `create_account`, `update_account` and `verify_account_settings` hide `proxy`, so an agent cannot route a stored credential through a host of its choosing, and the two account tools also hide `smtpEhloName`, `webhooksCustomHeaders`, `copy`, `locale` and `tz`. `create_account_setup_link` offers only `account`, `name`, `email`, `expectedEmail`, `redirectUrl` and `type`. `send_draft` offers only `account` and `message`: the draft carries its own content, and every other field of the route overrides an operator decision. `create_delivery_test` sends without a `gateway`, as `send_message` does. The settings tools leave out every [privileged key](#management-tools-mcp-manage-scope).
- **Forced values.** Some arguments are pinned by the server and removed from the schema, so the model is not offered a choice it does not have. `list_messages`, `search_messages` and `get_thread` force `compact`, so they always return the [short form](#short-message-entries). Both body tools force sanitized [web-safe HTML](/docs/receiving/web-safe-html) with a size budget, which is why neither takes `textType` or `maxBytes`. `reconnect_account`, `sync_account` and `flush_account` force the flag their routes take, so each is a plain call with an account id.
- **Tightened bounds.** Every paged listing caps `pageSize` at 100 rather than the endpoint's 1000. The schema says so, and the dispatch clamps a larger value anyway.
- **Renamed arguments.** One tool argument cannot come from two places. The bulk move endpoint takes the folder to search as the `path` query parameter and the target folder as `path` in the body, so `move_messages` offers them as `source` and `path`, the names `move_message` uses, and sends each back under its own name.

None of this is enforcement. It shapes what the agent is offered; what it is *allowed* to do is decided by the credential - see [Access Control](/docs/mcp/access-control).

:::tip[Account-bound credentials see simpler tools]
When the token is [bound to one account](/docs/mcp/access-control#account-binding), the `account` argument disappears from every tool that takes one, and EmailEngine fills the binding in on dispatch. Tools that take no account argument at all - the instance-wide listings, and most of the management tools - are not offered to such a credential. The agent is told which account it is working with in the connect instructions, so it never has to look one up. Everything below shows the unbound shape.
:::

## Typical agent workflows

The tool descriptions steer a model through these sequences, and the server sends the same guidance as MCP instructions on connect.

**Reading and answering mail**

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

**Acting on many messages.** The bulk tools take the same `path` and `search` as `search_messages`. The tool descriptions tell the model to run `search_messages` first to see what matches, then pass the same criteria to `update_messages`, `move_messages` or `delete_messages`, and to use the single-message tools when only one or a few known messages are involved.

**Answering a meeting invitation.** `get_message_invitations` reads the invitation a message carries, including the account's own attendee entry and its current answer. `respond_to_invitation` then answers it with `status` `accepted`, `tentative` or `declined` and an optional `comment`; when a message carries several events or calendar parts, `uid` names the event and `attachment` the calendar part to answer. Both are mail tools, so a credential without calendar access can still answer: the reply is then queued as an iCalendar email to the organizer, like any sent message. When the account has calendar access, the answer is given in its calendar instead, and `calendarUpdated` is true.

**Drafting for review.** `create_draft` stores a reply or a new message in the Drafts folder and returns its id. The user reviews it, `get_message` reading it back, and `send_draft` sends that same draft unchanged. The draft has to be in the Drafts folder or carry the `\Draft` flag; once sent it leaves the Drafts folder.

**Operating the instance**

A management credential is told to start with `get_instance_stats` and `list_accounts`, and to confirm with the user before changing where webhooks are delivered, before changing where an account or gateway connects, and before anything destructive. To add a mailbox it is told to prefer `create_account_setup_link`, so the user signs in on the hosted form and no password passes through the conversation; `autodiscover_settings` and `verify_account_settings` exist for the case where the user has supplied IMAP settings and a password and wants them checked before `create_account`.

## Arguments

Every mail tool and every calendar, contacts and tasks tool takes an `account` argument except `list_accounts`, `get_outbox` and `get_queued_message`, which are instance-wide, and `get_template`, which takes a template id; `list_templates` takes one optionally, to pick account-specific templates over shared ones. A token bound to one account is offered `get_template` for its own account's templates, and not `get_queued_message`. Among the management tools, the ones that act on one account (`get_account`, `update_account`, `delete_account`, `reconnect_account`, `resume_account`, `sync_account`, `flush_account`, `get_account_logs`, `delete_account_templates`) take it as a required argument, and `create_account`, `create_account_setup_link`, `create_template`, `add_to_blocklist`, `list_tokens` and `verify_oauth2_app` take it as a field of the operation. Required arguments are marked.

### Accounts and folders

**`list_accounts`**

| Argument | Type | Notes |
|----------|------|-------|
| `page` | integer | Zero-indexed |
| `pageSize` | integer | Entries per page, at most 100 |
| `state` | string | Filter by connection state, for example `connected` |
| `query` | string | Substring match on the account id, name or address |

**`get_account`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `quota` | boolean | Include mailbox quota |

Credentials are masked in the response.

**`list_mailboxes`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `counters` | boolean | Include message and unseen counts |

**`create_mailbox`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | array or string | The new folder as a list of names from the top level down, for example `["Projects", "2026"]`, so the server's own separator is used. A namespace prefix is added when the account has one |

The response carries the full `path` of the created folder.

**`update_mailbox`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Current folder path from `list_mailboxes` |
| `newPath` | array or string | New location, in the same form as `create_mailbox` takes. Renames or moves the folder |
| `subscribed` | boolean | Subscribe to the folder or unsubscribe from it |

**`delete_mailbox`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder path from `list_mailboxes` |

On an IMAP account the folder is deleted with every message in it, and nothing is kept in Trash. On a Gmail API account the label is removed and the messages stay in the mailbox under their other labels.

### Reading

**`list_messages`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder path, or a special-use label like `\Sent`. `\All` lists the whole account on Gmail API and Microsoft Graph accounts and on IMAP accounts with an All Mail folder; other IMAP accounts answer 404 `AllMailNotAvailable` |
| `cursor` | string | `nextPageCursor` or `prevPageCursor` from a previous response |
| `page` | integer | Zero-indexed. IMAP accounts only |
| `pageSize` | integer | Entries per page, at most 100 |

**`search_messages`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Folder to search. `\All` searches the whole account where `list_messages` can list it |
| `search` (required) | object | Search criteria: `from`, `to`, `subject`, `body`, `since`, `before`, `seen`, `flagged`, `emailId`, `header` and more. See [Searching Messages](/docs/receiving/searching) |
| `cursor`, `page`, `pageSize` | | Paging, as above |
| `useOutlookSearch` | boolean | MS Graph only: use `$search` instead of `$filter` |

**`get_thread`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `thread` (required) | string | The `threadId` of any message of the conversation |
| `path` | string | Search only this folder. Omitted, the whole account is searched where it has an `\All` folder, and the Inbox and Sent folders of other IMAP accounts |
| `limit` | integer | How many messages to return at most, 1 to 100, default 100 |

Returns `{ threadId, total, messages }`, oldest first, with each message in the short form. See [Searching Thread Messages](/docs/sending/threading/searching-threads#get-a-whole-conversation) for how the folders are chosen.

#### Short message entries

The three listing tools return each message with only `id`, `emailId`, `threadId`, `path`, `date`, `subject`, `from`, `unseen`, `flagged`, `answered`, `draft`, `labels` and `preview`, the first five `to` addresses, and the `id`, `filename` and `contentType` of each attachment. It is the REST `compact=true` form, described on the [Messages API](/docs/api-reference/messages-api#compact-entries) page. Before v2.92.0 the tools returned the full listing entry. `get_message` returns everything else.

**`get_message`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id from a listing or search |
| `markAsSeen` | boolean | Set `\Seen` while reading |

The body comes back inline - see [Message bodies](#message-bodies) for its shape and the rendering the tool pins.

**`get_message_text`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `text` (required) | string | The `text.id` value from `get_message` or a listing |

**`get_attachment`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `attachment` (required) | string | Attachment id from the `attachments` array of `get_message` |

Returns the file inline as a base64 MCP resource. See [Binary results](#binary-results) for the size limit.

### Organizing

**`update_message`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `flags` | object | `{ "add": ["\\Seen"], "delete": ["\\Flagged"], "set": [...] }` |
| `labels` | object | Same shape, Gmail only |

**`move_message`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `path` (required) | string | Destination folder path |
| `source` | string | Source folder path. Gmail API accounts only, where it is what removes the old label |

The message id changes when a message moves. The response carries the new one.

**`delete_message`**

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Message id |
| `force` | boolean | Delete outright instead of moving to Trash. Not supported on Gmail API accounts |

Deleting moves the message to Trash when it is not already there, and deletes it permanently when it is.

**`update_messages`**, **`move_messages`** and **`delete_messages`** act on every message in one folder that matches a search, in one call.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | `update_messages`, `delete_messages`: the folder to search. `move_messages`: the target folder |
| `source` (required) | string | `move_messages` only: the folder to search |
| `search` (required) | object | The same criteria `search_messages` takes |
| `update` | object | `update_messages` only: `flags` and `labels`, in the shape `update_message` takes |
| `force` | boolean | `delete_messages` only: delete outright instead of moving to Trash. Not supported on Gmail API accounts |

### Writing and sending

**`create_draft`** stores a message in a folder. Nothing is sent.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `path` (required) | string | Target folder, usually the Drafts folder from `list_mailboxes` |
| `from`, `to`, `cc`, `bcc` | object / array | Addresses |
| `subject`, `text`, `html` | string | Content |
| `attachments` | array | Attachment objects |
| `reference` | object | Draft a reply or a forward, see [below](#replying-and-forwarding) |
| `flags` | array | Flags for the stored copy, for example `["\\Draft"]` |

**`send_message`** queues a message for delivery.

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

**`send_draft`** queues a stored draft for delivery as it is.

| Argument | Type | Notes |
|----------|------|-------|
| `account` (required) | string | Account id |
| `message` (required) | string | Id of the draft, as `create_draft` or a listing returned it |

The message has to be a draft: in the Drafts folder or flagged `\Draft` on IMAP, carrying the `DRAFT` label on Gmail, or a draft message on Microsoft Graph. Gmail and Microsoft Graph accounts send it with the provider's own draft-send call, which files it in Sent and removes the draft. IMAP accounts send it over SMTP, copy it to Sent unless the account is set not to, and then remove it from Drafts. The response carries a `queueId` like `send_message`.

**`create_delivery_test`** takes only `account`. It sends a test message from the account to a probe address of the delivery test service and returns a `deliveryTest` id. Pass the id to `check_delivery_test`, a management tool, to read whether the message arrived and its SPF, DKIM and DMARC results.

:::warning[Sending is the one irreversible mail tool]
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

**`get_outbox`** takes `page` and `pageSize` (at most 100), and since 2.86.0 the optional filters `state` (`delayed`, `waiting`, `active` or `failed`) and `account`. It lists queued and scheduled messages with their delivery progress.

**`get_queued_message`** takes `queueId`, as `send_message`, `send_draft` or `get_outbox` returned it. It returns that message's recipients, scheduled time, delivery attempts and last delivery error.

**`list_templates`** takes `account` (for account-specific templates; omit for shared ones), `page` and `pageSize` (at most 100).

**`get_template`** takes `template`, an id from `list_templates`, and returns the template with its content.

### Management tools

The management tools take the fields of the endpoint they wrap, minus the [hidden ones](#a-tool-schema-is-narrower-than-its-endpoint). The endpoint pages linked from the catalog are the field reference; the shapes that differ from a plain wrap are:

| Tool | Arguments |
|------|-----------|
| `reconnect_account`, `sync_account` | `account` only. The route's flag is forced on |
| `resume_account` | `account`. Answers `{"resumed": true}`, or an error with `code` `NotSwitchedOff` for an account EmailEngine did not switch off, including one an operator set to send-only |
| `flush_account` | `account`, plus the optional `notifyFrom` and `imapIndexer` the route accepts for the re-sync |
| `delete_account` | `account`, `revoke` |
| `create_account_setup_link` | `redirectUrl` (required), `account`, `name`, `email`, `expectedEmail`, `type` |
| `verify_account_settings` | `imap`, `smtp`, `mailboxes`. No `proxy` |
| `autodiscover_settings` | `email` |
| `get_settings` | One boolean per setting to return, plus `eventTypes` |
| `update_settings` | The settings to change, by key |
| `get_queue`, `set_queue_state` | `queue` (`notify` or `submit`); `paused` on the setter |
| `get_instance_stats` | `seconds`, the window the counters cover |
| `delete_account_templates` | `account`, `force` |
| `create_webhook_route` | `name` and `targetUrl` (required), `filter`, `account`, `enabled`, `description`, `customHeaders`. No `content`: the tools never write scripts. See [Custom webhook routes over the API](/docs/webhooks/webhook-routing#creating-routes-through-the-api) |
| `update_webhook_route` | `webhookRoute` (required), plus any of the create fields. A new `targetUrl` sent without `customHeaders` removes the stored headers |
| `test_webhook_route`, `delete_webhook_route` | `webhookRoute` |
| `get_token_log`, `get_blocklist` and every listing | `page`, `pageSize` (at most 100), plus the listing's own filters (`query` and `account` on `list_tokens`, `account` on `list_failed_webhooks`) |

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

Both body tools return exactly one rendering: sanitized [web-safe HTML](/docs/receiving/web-safe-html), generated from the plaintext part when a message carries no HTML one. There is no plaintext twin beside it, and the rendering is not the agent's to choose - `textType`, `webSafeHtml`, `preProcessHtml`, `embedAttachedImages` and `maxBytes` are all pinned by the server and absent from the tool schemas.

`get_message` carries the body inline, so reading one message is one call:

```json
{
  "subject": "Your ticket #8812 has been resolved",
  "from": { "name": "Support", "address": "support@example.org" },
  "flags": [],
  "text": {
    "id": "AAAAAQAAAAaTkaExkaEykA",
    "encodedSize": { "plain": 175, "html": 219 },
    "html": "<div style=\"overflow: auto;\"><p>We closed ticket #8812.</p>...</div>",
    "hasMore": false,
    "webSafe": true
  }
}
```

`hasMore: true` means the body was longer than the budget below. That is when `get_message_text` earns its call, using `text.id`:

```json
{
  "html": "<div style=\"overflow: auto;\">...</div>",
  "webSafe": true,
  "hasMore": false
}
```

**Quoted history is marked, not stripped.** Reply and forward history is wrapped in a `<details class="ee-collapsed-thread">` element - the boundary an email client hides behind a "show more" control. Everything outside it is what the sender wrote this time, which on a long thread is a small fraction of the bytes. The server instructions name the class, so a model can use it without being told. See [Web Safe HTML](/docs/receiving/web-safe-html#quoted-thread-history).

**Attached images are not inlined.** An agent reads a body rather than displaying it, so `cid:` references are left as they are instead of being expanded into data URIs that would multiply the size of the result. The references name attachments `get_attachment` can fetch.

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
| `get_message` body | 32768 characters | The body is cut before rendering and `text.hasMore` is set |
| `get_message_text` body | 65536 characters | Same, reported as `hasMore` |
| Page size on any listing | 100 entries | The schema says so, and a larger request is clamped |
| Inline attachment | 1 MB | `get_attachment` refuses and points at the REST download endpoint |
| Accounts in `resources/list` | 500 | Larger instances are browsed with `list_accounts` and its paging arguments |

The two body budgets are input bounds: they cut each text part before the web-safe rendering runs, and that rendering can come out somewhat larger than what went in. The 128 KB result cap is the promise. They are set well under it so an ordinary message never reaches truncation, because a truncated result leaves the caller with a JSON fragment it cannot parse.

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

## See Also

- [Access Control](/docs/mcp/access-control) - which of these tools a given credential is offered
- [Agent Documentation and Prompts](/docs/mcp/agent-documentation) - the documents behind `search_docs` and the ready-made workflows
- [Protocol Reference](/docs/mcp/protocol) - `tools/list`, `tools/call` and the rest of the wire format
- [Web Safe HTML](/docs/receiving/web-safe-html) - the rendering both body tools return
- [Messages API](/docs/api-reference/messages-api) - the REST endpoints behind the reading and organizing tools
- [EmailEngine IDs Explained](/docs/receiving/ids-explained) - message ids, text ids and how they change
