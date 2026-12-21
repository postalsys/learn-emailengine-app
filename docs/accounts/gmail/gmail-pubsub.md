---
title: Gmail Pub/Sub Integration
sidebar_label: Pub/Sub Integration
sidebar_position: 4
description: Set up the Cloud Pub/Sub application that delivers real-time Gmail change notifications to EmailEngine, link Gmail API applications to it, and fix Pub/Sub and watch errors
---

# Gmail Pub/Sub Integration

Gmail API accounts learn about new and changed messages through Google Cloud Pub/Sub: Gmail publishes a notification to a Pub/Sub topic whenever an account's mailbox changes, and EmailEngine pulls the topic's subscription and turns each notification into webhooks. IMAP accounts do not use Pub/Sub; they keep an IMAP IDLE connection instead.

Pub/Sub is optional. A Gmail API application without it (**No Pub/Sub** in its **Change notifications** card) has each account checked for changes about every 10 minutes, so webhooks still fire, up to that much later. The interval is [`EENGINE_GMAIL_FALLBACK_POLL_INTERVAL`](/docs/configuration/environment-variables).

What has to be in place:

1. **A Gmail API application** ([user sign-in](./gmail-api) or [service account](./google-service-accounts)) whose OAuth client or service account is in a Google Cloud project.
2. **The Cloud Pub/Sub API** enabled in that same project.
3. **A service account** in that project with the **Pub/Sub Admin** role (or the [permissions listed below](#required-google-cloud-permissions)), and a JSON key for it, unless EmailEngine runs on Google Cloud and uses the [attached service account](#attached-service-account-google-cloud).
4. **A Cloud Pub/Sub application** in EmailEngine for that service account, linked from the Gmail API applications of the project.

## How Notifications Reach EmailEngine

1. Registering the Cloud Pub/Sub application creates one topic and one subscription in the project, and grants Gmail's push service publish access to the topic.
2. For each account of a linked Gmail API application, EmailEngine registers a Gmail watch (`users.watch`) that points at the topic, and renews it before it expires.
3. Gmail publishes a notification to the topic when the account's mailbox changes. The notification only says that the account's history moved.
4. EmailEngine pulls the subscription in a loop, acknowledges each batch once processed, fetches the changes through the Gmail API, and sends the webhooks.

A fallback poll still runs for every account, so a notification that never arrives delays a change rather than losing it.

## What EmailEngine Requests

| | Value |
|---|---|
| Token | `https://oauth2.googleapis.com/token`, a JWT bearer assertion (`urn:ietf:params:oauth:grant-type:jwt-bearer`) issued as the service account itself, no user. With the attached service account, the Google Cloud metadata server instead |
| Scope | `https://www.googleapis.com/auth/pubsub` |
| Topic | `projects/{projectId}/topics/ee-pub-{appId}`, created if missing |
| Topic IAM policy | `roles/pubsub.publisher` for `serviceAccount:gmail-api-push@system.gserviceaccount.com`, the identity Gmail publishes as |
| Subscription | `projects/{projectId}/subscriptions/ee-sub-{appId}`, a pull subscription, created if missing |
| Pull and acknowledge | `https://pubsub.googleapis.com/v1/{subscription}:pull` and `:acknowledge` |
| Gmail watch | `users.watch` for each account, made with that account's own token, which is why the topic has to be in the OAuth client's project |

## Step 1: Set Up the Google Cloud Project

In the project of your Gmail API application's OAuth client (see [Google Cloud Console Setup](./google-cloud-setup)):

1. [Enable](./google-cloud-setup#enable-the-apis) the **Cloud Pub/Sub API**.
2. [Create a service account](./google-cloud-setup#create-a-service-account) with the **Pub/Sub Admin** role.
3. [Create a JSON key](./google-cloud-setup#create-a-json-key) for it. Skip this for the [attached service account](#attached-service-account-google-cloud) or [Workload Identity Federation](./google-service-accounts#appendix-workload-identity-federation).

A service account that already has domain-wide delegation can also run Pub/Sub: give it the Pub/Sub Admin role and check **Also set up Pub/Sub with this service account** on its Gmail API application (see [Google Service Accounts](./google-service-accounts#select-the-connection)).

## Step 2: Add the Pub/Sub Application to EmailEngine

### Option A: Admin Interface

1. Open **Integrations** > **OAuth2 Apps**, select **Create OAuth2 app**, then **Gmail service accounts**.
2. In the **Application** card, enter an **Application name**.
3. In the **Connection** card, select **Cloud Pub/Sub**. The connection is fixed once the app is created. A Pub/Sub application has no **Access** card, because it reaches no mailbox.
4. In the **Credentials** card, keep the **Service account key** authentication method and select **Load from the key file...** with the JSON key. It fills in **Service account email**, **Service account client ID**, **Google Cloud project ID** and **Private key**. The authentication method is fixed once the app is created.
5. In the **Pub/Sub topic** card, leave **Topic name** and **Subscription name** empty to use the generated names (`ee-pub-<app id>`, `ee-sub-<app id>`), or enter names of your own. An existing topic or subscription of that name is adopted rather than created.
6. Select **Register app**.

![The Gmail service accounts form with the Cloud Pub/Sub connection selected, the Credentials card on the Service account key tab, and the Pub/Sub topic card with the topic and subscription names](/img/screenshots/providers/gmail-pubsub-app-form.png)

Registering creates the topic and subscription and grants Gmail publish access. A failure there does not fail the save: it is recorded on the application and shown on the **Gmail subscriptions** tab of **OAuth2 Apps** as **Setup failed**. Saving the application again retries the setup.

### Option B: API

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gmail Pub/Sub",
    "provider": "gmailService",
    "baseScopes": "pubsub",
    "googleProjectId": "emailengine-gmail-425411",
    "serviceClient": "104226123456789012345",
    "serviceClientEmail": "emailengine-pub-sub-manager@emailengine-gmail-425411.iam.gserviceaccount.com",
    "serviceKey": "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC...\n-----END PRIVATE KEY-----\n"
  }'
```

| Field | Value |
|---|---|
| `provider` | `gmailService` |
| `baseScopes` | `pubsub` |
| `googleProjectId` | `project_id` of the key file: the project the topic and subscription are created in |
| `serviceClient` | `client_id` of the key file (numeric) |
| `serviceClientEmail` | `client_email` of the key file |
| `serviceKey` | `private_key` of the key file, the PEM string, not the whole file |
| `authMethod` | `serviceKey` (default), `externalAccount` for [Workload Identity Federation](./google-service-accounts#appendix-workload-identity-federation), or `metadataServer` for the [attached service account](#attached-service-account-google-cloud) |
| `googleTopicName`, `googleSubscriptionName` | Optional names instead of the generated ones |

Service account applications are always enabled, so `enabled` does not apply. **Response:**

```json
{
  "id": "AAABkQ3c5eQAAAAB",
  "created": true
}
```

### Attached Service Account (Google Cloud) {#attached-service-account-google-cloud}

When EmailEngine runs on Google Cloud, a Pub/Sub application can authenticate as the service account attached to the machine, with nothing stored in EmailEngine. EmailEngine asks the Google Cloud metadata server for an access token, the way Google's client libraries do. This works on:

- **Compute Engine**: the service account attached to the VM.
- **GKE**: the Google service account bound to the pod's Kubernetes service account through Workload Identity.
- **Cloud Run**: the service's service account. See the note below.

In the admin interface, select **Cloud Pub/Sub** in the **Connection** card, then the **Attached service account** authentication method in the **Credentials** card. Outside Cloud Pub/Sub that tab carries a **Pub/Sub only** badge, and choosing it switches the connection to Cloud Pub/Sub. **Detect from this host** reads the service account and project from the metadata server and fills in the project ID. Through the API:

```bash
curl -X POST "https://emailengine.example.com/v1/oauth2" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": "gmailService",
    "name": "Gmail Pub/Sub",
    "baseScopes": "pubsub",
    "authMethod": "metadataServer",
    "googleProjectId": "emailengine-gmail-425411"
  }'
```

`serviceClient`, `serviceClientEmail` and `serviceKey` are not used. Requirements and limits:

- Grant the attached service account the [Pub/Sub permissions](#required-google-cloud-permissions) in the project.
- On Compute Engine, the VM's access scopes cap every token the metadata server issues, whatever roles the service account holds. Give the VM the `cloud-platform` access scope (**Allow full access to all Cloud APIs**).
- EmailEngine has to reach `metadata.google.internal` directly; the request never goes through the configured proxy. [`EENGINE_GCP_METADATA_HOST`](/docs/configuration/environment-variables#google-cloud-metadata-server) points it elsewhere, for example at an emulator.
- **Pub/Sub applications only.** The metadata server's token belongs to the service account itself and cannot act as a Workspace user, so it cannot be used for domain-wide delegation.
- **Not available to a token with restricted permissions.** Such an application acts as the deployment's own cloud identity, so only the admin interface or an unrestricted API token can create one.

:::warning[Cloud Run]
EmailEngine is a long-running process that keeps connections open and pulls Pub/Sub in the background, and it must run as a single instance: two instances on the same Redis both sync every account. Cloud Run runs a new revision alongside the old one during a deploy and can replace an instance at any time, so a second copy is possible however `max-instances` is set. If you run it there anyway, use instance-based billing (CPU always allocated) with `min-instances` and `max-instances` both set to 1. A Compute Engine VM, or GKE with a single replica and the `Recreate` deployment strategy, avoids these problems.
:::

## Step 3: Link the Gmail API Applications

Each Gmail API application chooses its notifications in its **Change notifications** card:

- **Real time with Cloud Pub/Sub**, then the Pub/Sub application. The card lists only the Pub/Sub applications of the project in **Google Cloud project ID**, which **Load from the client JSON file...** fills in for a user sign-in application; a service account application takes the project from its own credentials. On a new application EmailEngine chooses real time on its own when it finds a working Pub/Sub application of the project.
- **No Pub/Sub**, for polling.

When the project has no Pub/Sub application, **Create a Pub/Sub app** opens the form of step 2 in a new tab, and **Refresh list** picks it up afterwards. A Gmail service account application in Gmail API mode can instead check **Also set up Pub/Sub with this service account**, which creates a Pub/Sub application named after it on save.

Through the API, set `pubSubApp` with [`PUT /v1/oauth2/{app}`](/docs/api/put-v-1-oauth-2-app), and `false` to unlink it:

```bash
curl -X PUT "https://emailengine.example.com/v1/oauth2/AAABkQwXd2kAAAAC" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "googleProjectId": "emailengine-gmail-425411",
    "pubSubApp": "AAABkQ3c5eQAAAAB"
  }'
```

Gmail publishes an account's changes only to a topic in the project of the OAuth client that registered the watch. Since v2.94.0 EmailEngine refuses with a 400 a link to a Pub/Sub application of another project (`PubSubProjectMismatch`), a link without `googleProjectId` (`PubSubProjectMissing`), and a link to an ID that is not a Pub/Sub application (`PubSubAppNotFound`).

A [reconnect](#force-watch-renewal) re-initializes an account that is already connected and registers its watch.

## Step 4: Verify the Setup

**Verify setup** on the Pub/Sub application's page (or [`POST /v1/oauth2/{app}/verify`](/docs/api/post-v-1-oauth-2-app-verify)) runs the authentication chain and reports each step as `ok`, `fail` or `skip` with a hint: the configuration, signing the assertion, the service account token, and **Pub/Sub access**, a read of the topic. For the attached service account it also reports the metadata server and the service account the token was issued for.

Then check:

- The **Gmail subscriptions** tab of **OAuth2 Apps**, which lists each Pub/Sub application with its topic, subscription, expiration and status.
- [`GET /v1/pubsub/status`](/docs/api/get-v-1-pubsub-status), where `lastError` and `pubSubError` are `null` for a healthy application:

  ```json
  {
    "total": 1,
    "page": 0,
    "pages": 1,
    "apps": [
      {
        "id": "AAABkQ3c5eQAAAAB",
        "name": "Gmail Pub/Sub",
        "lastError": null,
        "pubSubError": null
      }
    ]
  }
  ```

  `lastError` is the last setup error (creating the topic or subscription, setting the IAM policy) or a failed token renewal of the service account; its `response` field carries the message, for example `Enable the Cloud Pub/Sub API`. `pubSubError` is the latest error of the pull loop, with `message` and `description`.
- `gmailWatch.state` of an account in [`GET /v1/account/{account}`](/docs/api/get-v-1-account-account), which is `active` once its watch is registered (see [Watch state](#watch-state)).

[`GET /v1/oauth2/{app}`](/docs/api/get-v-1-oauth-2) of the Pub/Sub application also returns `pubSubTopic`, `pubSubSubscription`, and `pubSubIamPolicy: true` once Gmail's push service has been granted publish access.

## Configuration Reference

### Subscription Expiration (TTL) {#subscription-expiration-ttl}

Google deletes a subscription that has had no activity for its expiration period. EmailEngine recreates a deleted subscription on its own.

| Setting | Description |
|---|---|
| `gmailSubscriptionTtl` | Subscription TTL in days. Empty for Google's default (31 days), `0` for never, `1` to `365` for a custom period |

Set it under **Integrations** > **OAuth2 Apps**, **Gmail subscriptions** tab, **Subscription settings** card, **Subscription TTL**, or through the API:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{"gmailSubscriptionTtl": 0}'
```

A change does not update existing subscriptions at once. The TTL is applied when EmailEngine next writes the subscription: when a Pub/Sub application is created, when one is saved (the existing subscription is patched, unless EmailEngine adopted it rather than creating it; an adopted subscription is never modified), and when an expired subscription is recreated. To apply it now, edit and save each Pub/Sub application. The **Gmail subscriptions** tab shows each subscription's expiration, and **TTL update failed** when patching it did not succeed. The expiration is not part of `GET /v1/pubsub/status`; read it in the Google Cloud console or with `gcloud pubsub subscriptions describe`.

### Generated Pub/Sub Resources

| Resource | Name | Description |
|---|---|---|
| Topic | `projects/{projectId}/topics/ee-pub-{appId}` | Receives the notifications Gmail publishes |
| Subscription | `projects/{projectId}/subscriptions/ee-sub-{appId}` | Pulled by EmailEngine |

`googleTopicName` and `googleSubscriptionName` (**Topic name** and **Subscription name**) replace the generated names. Deleting the Pub/Sub application deletes the topic and subscription EmailEngine created; adopted ones are left in place. Deleting an account does not touch them.

### Required Google Cloud Permissions {#required-google-cloud-permissions}

EmailEngine uses the service account to get, create and delete the topic, read and set the topic's IAM policy, get, create, patch and delete the subscription, and pull and acknowledge messages. The **Pub/Sub Admin** role (`roles/pubsub.admin`) covers all of these. For least privilege, a custom role with only:

```yaml
title: "EmailEngine Pub/Sub Manager"
description: "Manages Pub/Sub for EmailEngine Gmail integration"
includedPermissions:
  - pubsub.topics.create
  - pubsub.topics.delete
  - pubsub.topics.get
  - pubsub.topics.setIamPolicy
  - pubsub.topics.getIamPolicy
  - pubsub.topics.attachSubscription
  - pubsub.subscriptions.create
  - pubsub.subscriptions.update
  - pubsub.subscriptions.delete
  - pubsub.subscriptions.get
  - pubsub.subscriptions.consume
```

## Gmail Watch Renewal {#gmail-watch-renewal}

A Gmail watch expires after about 7 days. EmailEngine renews it:

- on account initialization and on every reconnect, if the last successful watch is more than a day old;
- on a timer that fires hourly, or an hour before the expiration Gmail reported, whichever is later.

A renewal that fails is retried on the next timer run. Before v2.80.0 a failed renewal counted as a renewal, so a broken watch was retried once a day and lapsed after a week of failures.

### Watch State {#watch-state}

`GET /v1/account/{account}` reports the watch as `gmailWatch` (since v2.80.0):

| Field | Description |
|---|---|
| `state` | `active` while the watch is armed and has not lapsed, `expired` once it has lapsed, `error` when the last renewal failed |
| `lastCheck` | When the watch was last renewed, or when a renewal was last attempted |
| `expires` | When the current watch lapses |

The field is absent for an account that has never armed a watch, and for an account whose application has no linked Pub/Sub application; an account re-authorized onto an application without one clears its old record (since v2.80.0). Why a renewal failed is Google's own text, so it is shown on the account page under **Change subscription** rather than returned by the API. A watch that is not `active` does not stop the account syncing: the fallback poll keeps running.

### Force Watch Renewal

A [reconnect](/docs/api/put-v-1-account-account-reconnect) re-initializes the account and renews the watch regardless of its age:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/gmail-user/reconnect" \
  -H "Authorization: Bearer <your-token>" \
  -H "Content-Type: application/json" \
  -d '{"reconnect": true}'
```

The response is `{"reconnect": true}`. Since v2.79.4 it is `{"reconnect": false}` for an account EmailEngine [switched off after repeated authentication failures](/docs/accounts/managing-accounts#accounts-switched-off-after-authentication-failures); re-authorize such an account instead.

## Monitoring

| Metric | Description |
|---|---|
| `oauth2_api_request{provider="gmail"}` | Gmail API requests, watch calls included, labeled by `status` and `statusCode` |
| `events{event="messageNew"}` | New message events, from notifications or the fallback poll |
| `threads{type="webhooks"}` | The webhook worker threads, which run the subscription pull loop |

See [Monitoring](/docs/advanced/monitoring).

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| **Setup failed** on the Gmail subscriptions tab, `lastError.response` "Enable the Cloud Pub/Sub API" | The Cloud Pub/Sub API is not enabled in the project | [Enable it](./google-cloud-setup#enable-the-apis), then save the Pub/Sub application again |
| **Setup failed**, or **Pub/Sub access** fails in **Verify setup** with a 403 | The service account lacks the Pub/Sub permissions | Grant it **Pub/Sub Admin** or the [custom role](#required-google-cloud-permissions), then save the application again |
| **Pub/Sub access** fails with a 403 that mentions scopes, attached service account | The Compute Engine VM's access scopes do not cover Pub/Sub | Give the VM the `cloud-platform` access scope |
| **Pub/Sub access** fails with a 404 | The topic does not exist: the setup failed, or the project ID is wrong | Read the setup error on the Gmail subscriptions tab, and check the project ID |
| "The OAuth Client Email provided is invalid" (`INVALID_CLIENT_EMAIL`) | Google answered `invalid_request`, "Invalid principal": the service account email is wrong | Load the key file again |
| "The Service Client Email is invalid or unrecognized" (`INVALID_SERVICE_CLIENT_EMAIL`) | Google answered `invalid_grant`, "account not found": the service account was deleted or the email is wrong | Check the service account in the console, and load a current key |
| Saving a Gmail API application fails with `PubSubProjectMismatch` | Its Pub/Sub application is in another Google Cloud project | Use a Pub/Sub application of the OAuth client's own project |
| Saving a Gmail API application fails with `PubSubProjectMissing` | `pubSubApp` is set and `googleProjectId` is not | Set **Google Cloud project ID** to the `project_id` of the client JSON file |
| "There is a mismatch between your Cloud Pub/Sub configuration and the Gmail API OAuth2 application project" (`PROJECT_MISMATCH`) on the Gmail API application | Gmail refused the watch with "Invalid topicName does not match": the topic is in another project. Links saved before v2.94.0 could be | Link a Pub/Sub application of the client's own project |
| `gmailWatch.state` is `error`, and **Change subscription** on the account page shows a `FAILED_PRECONDITION` message storage policy error | The topic has a message storage policy with in-transit enforcement (`enforce_in_transit`), often from an organization policy. Gmail's push service publishes through Google's global infrastructure and cannot be pinned to a region | Remove in-transit enforcement for the topic or project (it also rejects EmailEngine's pulls on the global endpoint), or choose **No Pub/Sub** and poll |
| `gmailWatch.state` is `expired` | Renewals stopped succeeding | Read the error on the account page, fix the cause, then [reconnect](#force-watch-renewal) the account |
| Webhooks arrive only every 10 minutes although a Pub/Sub application is linked | The pull loop fails (`pubSubError` in `GET /v1/pubsub/status`), or the subscription was deleted and not yet recreated | Read `pubSubError`; check the logs for Pub/Sub errors; check that the webhook worker runs (`threads{type="webhooks"}`) |
| `gmailWatch` is missing for an account | The application has no Pub/Sub application, or the account is send-only | Link one as in [step 3](#step-3-link-the-gmail-api-applications); send-only accounts never have a watch |

## See Also

- [Setting Up Gmail API](./gmail-api) - the Gmail API applications that use Pub/Sub
- [Google Cloud Console Setup](./google-cloud-setup) - the APIs, the service account and its key
- [Google Service Accounts](./google-service-accounts) - service accounts, Workload Identity Federation and domain-wide delegation
- [Monitoring](/docs/advanced/monitoring) - Prometheus metrics
- [Webhooks Overview](/docs/webhooks/overview) - the events notifications turn into
