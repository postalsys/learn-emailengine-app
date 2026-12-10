---
title: Connecting AI Agents to EmailEngine
sidebar_label: Connecting Agents
sidebar_position: 2
description: Connect Claude Code, Cursor, claude.ai connectors and other MCP clients to EmailEngine, with a static token or OAuth sign-in
---

# Connecting AI Agents

There are two ways for a client to authenticate against the MCP endpoint. Which one you use is decided by the client, not by you: some clients let you paste a token into a configuration file, others can only sign themselves in.

| | Static access token | OAuth sign-in |
|---|---|---|
| For | Desktop and self-hosted agents: Claude Code, Cursor, editor extensions, your own agent code | Connectors that run on someone else's servers, for example a Claude Desktop or claude.ai custom connector |
| You provide | The endpoint URL and a token | The endpoint URL only |
| Credential created | By you, in the admin interface, the API or the CLI | By the client, after you approve it in the browser |
| Extra setup | None | `mcpOAuthEnabled` plus a Service URL |
| Revoke | Access Tokens page | Access Tokens page |

Both produce the same thing: an ordinary EmailEngine access token carrying one or both MCP scopes, `mcp-manage` for the instance and `mcp` for mail, with an explicit permissions record for the levels chosen. Whatever created it, you review and revoke it in the same place.

:::note[Before you start]
The endpoint has to be enabled - see [Enable the endpoint](/docs/mcp#enable-the-endpoint). Remote clients also need HTTPS and a reachable address.
:::

## Desktop and self-hosted agents

### 1. Generate a token and a ready-made configuration

Open **Configuration** > **MCP** > **Connect an agent**. The generator mints the token and writes the client configuration around it in one step:

![Connect an agent, token method](/img/screenshots/mcp-connect-token.png)
_The generator: a name to tell agents apart later, the access sections, and an optional account limit_

Since v2.95.0 the endpoint switches, the connect panel and the tool catalog are cards on one page, without tabs. Fill in the generator from the top:

1. **Agent name.** Becomes the token description on the Access Tokens page, prefixed with `MCP:` (a blank field becomes `MCP: MCP agent`). Name the agent and the machine, for example "Claude Code on my laptop" - a token is easier to revoke when you can tell which one it is.
2. **What the agent can do.** One row per access section, each a segmented control whose **None** option declines the section:
   - **Instance management** starts at **Observe**, which reads accounts, settings, queues, OAuth2 applications, gateways, tokens and logs and changes nothing. **Operate** and **Administer** widen it.
   - **Email access** starts at **None**. Pick **Read-only**, **Drafts only** (since v2.92.0), **Mail agent** or **Full access** when the agent should work with mailbox contents.
   - **Calendars, contacts and tasks** (since v2.93.0, while the feature is on) starts at **None**. Pick **Read-only**, **Calendar assistant** or **Full access** when the agent should work with the account's calendars, address books or task lists.

   See [Access levels](/docs/mcp/access-control#access-levels) for exactly what each level grants. When the chosen email level can send, a **Sending safeguards** box offers **Reply-only** and **Limit how much it can send** (since v2.92.0, both off by default, the limit prefilled with 20 messages per hour); see [Send restrictions](/docs/mcp/access-control#send-restrictions).
3. **Limit to one account.** Recommended for a mail agent. Search by name, address or account id and pick from the suggestions - the field is a picker, not a box to type an id into. A bound token reaches that account and nothing else, and the tools get simpler with it: every tool that takes no account, which is the instance-wide listings and most of the management tools, is not offered, and the remaining tools stop asking which account to act on.

The line under the levels counts the tools the resulting credential would actually receive, so you can see the effect of a choice before making it. Declining every section is refused, since the token could call nothing. While the access token audit log is off, the generator says so: without it nothing records what the agent does with its token.

Press **Generate token and setup**:

![Generated MCP client configuration](/img/screenshots/mcp-connect-generated.png)
_The generated setup, carrying the new token. The token value is shown once_

### 2. Paste it into the client

Since v2.92.0 the result is split into one tab per client: **Claude Code**, **Cursor**, **Claude Desktop** and **Other clients**. The same tabs, with `<access token>` in place of a token, are under **Set up a client by hand** below the generator, for setting up a client with a token you already have. Before v2.92.0 the page showed one JSON configuration and one Claude Code command.

The examples below use `https://emailengine.example.com/mcp` and `YOUR_ACCESS_TOKEN`; the page fills in your [endpoint address](#4-endpoint-address) and the token.

**Claude Code.** Run the command in the project directory:

```bash
claude mcp add --transport http emailengine https://emailengine.example.com/mcp \
    --header "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

It adds the server to the current project, for you only. Add `--scope user` to make it available in every project.

**Cursor.** Save this as `.cursor/mcp.json` in the project, or as `~/.cursor/mcp.json` for every project. If the file already exists, add the `emailengine` entry to its `mcpServers`:

```json
{
    "mcpServers": {
        "emailengine": {
            "url": "https://emailengine.example.com/mcp",
            "headers": {
                "Authorization": "Bearer YOUR_ACCESS_TOKEN"
            }
        }
    }
}
```

**Claude Desktop and claude.ai.** These take no access token. They add a remote MCP server as a custom connector (**Settings** > **Connectors** > **Add custom connector**), which signs in with OAuth and connects through Anthropic's servers, so the instance has to be reachable from the internet. Follow [Web connectors](#web-connectors-oauth-sign-in) below.

**Other clients.** The **Other clients** tab has three blocks. The JSON configuration is the shape most JSON-configured clients read, for example a project-level `.mcp.json`:

```json
{
    "mcpServers": {
        "emailengine": {
            "type": "http",
            "url": "https://emailengine.example.com/mcp",
            "headers": {
                "Authorization": "Bearer YOUR_ACCESS_TOKEN"
            }
        }
    }
}
```

Some clients, VS Code among them, name the top-level key `servers` instead of `mcpServers`. For a client configured some other way, these are the three values it needs:

```text
URL:       https://emailengine.example.com/mcp
Transport: Streamable HTTP
Header:    Authorization: Bearer YOUR_ACCESS_TOKEN
```

The endpoint speaks Streamable HTTP without sessions, and the token goes in the `Authorization` header of every request. To test the token and the address before configuring anything, send an `initialize` request:

```bash
curl https://emailengine.example.com/mcp \
    -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -H "Accept: application/json, text/event-stream" \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

A working token answers with the server name and its instructions.

**Your own agent code.** MCP client libraries exist for the major agent frameworks. Point the client at the same URL with the same header - EmailEngine is a plain Streamable HTTP MCP server, with no vendor-specific handshake. If you are writing the transport yourself, see the [Protocol Reference](/docs/mcp/protocol).

A coding agent that writes code against EmailEngine, rather than working with mail itself, can also load the [EmailEngine Agent Skill](/docs/reference/agent-skill); the page links to it below the generator.

### 3. Minting the token outside the admin interface

The generator is a convenience. Any access token with an MCP scope works, so a provisioning script can create one over the API. This is the read-only mail level, written the way the generator writes it:

```bash
curl -X POST "https://emailengine.example.com/v1/tokens" \
  -H "Authorization: Bearer $EE_ROOT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "description": "MCP: inbox triage agent",
    "scopes": ["mcp"],
    "account": "user123",
    "permissions": {
      "grants": [
        { "action": "read", "group": "account" },
        { "action": "read", "group": "mailbox" },
        { "action": "read", "group": "message" },
        { "action": "read", "group": "outbox" },
        { "action": "read", "group": "template" }
      ]
    }
  }'
```

```json
{
  "token": "8a2c...",
  "id": "6236d3db..."
}
```

The API refuses to mint an instance-wide token that carries no narrowing, so either bind it to an `account` or send a `permissions` record. A management credential is minted the same way with `"scopes": ["mcp-manage"]` and the grants of the level you want; [Access Control](/docs/mcp/access-control#custom-permissions) has the vocabulary and the rule that a management grant has to name its sections.

Or from the [CLI](/docs/configuration/cli#issue-token), which is the path for headless deployments:

```bash
emailengine tokens issue \
  -d "MCP: inbox triage agent" \
  -s "mcp:mail" \
  -a "user123" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

Each MCP scope on the command line takes an access level after a colon (`mcp:read`, `mcp:drafts` since v2.92.0, `mcp:mail`, `mcp:full`, and `mcp-manage:observe`, `mcp-manage:operate`, `mcp-manage:administer`), and the token carries that level's grants as an explicit list, the same as the admin interface mints. Both MCP scopes can go in one token by repeating `-s`. The `mcp` levels are the email access levels: the CLI does not offer the calendars, contacts and tasks section. It also takes no custom permissions record and no send restrictions, so use the admin interface or the API for anything else. Before v2.82.1 the CLI could not issue `mcp-manage`, and `-s "mcp"` without a level issued a token that reached every mail tool; that form is now refused.

### 4. Endpoint address

The generator fills in the address from the **Service URL** setting when one is configured, and otherwise from the address your browser used to reach the admin interface. That second case is a guess, and it is wrong as soon as the client runs anywhere else. Set the Service URL under **Configuration** > **General** so every generated configuration names the public address.

The endpoint is always the instance address plus `/mcp`:

```
https://emailengine.example.com/mcp
```

## Web connectors (OAuth sign-in)

A connector running on someone else's infrastructure cannot be handed a token you pasted into a file. Instead it registers itself, sends you to an authorization page, and receives a token of its own once you approve. EmailEngine implements the OAuth 2.1 flow those clients expect, including [dynamic client registration](/docs/mcp/protocol#dynamic-client-registration), so there is no client ID for you to create.

### 1. Turn on OAuth sign-in

Two prerequisites:

- **A Service URL** under **Configuration** > **General**. The flow publishes discovery documents that have to name one fixed public origin. Without it, OAuth stays inactive even with the checkbox ticked.
- **Let web connectors sign in with OAuth** in the **Endpoint** card of **Configuration** > **MCP** (the `mcpOAuthEnabled` setting).

### 2. Fill in the client's connector form

Open **Configuration** > **MCP**, and in the **Connect an agent** card answer "What are you connecting?" with **Web connectors**. The panel shows exactly what to type in the client:

![Connect an agent, OAuth method](/img/screenshots/mcp-connect-oauth.png)
_What a web connector needs: a name, the endpoint URL, and empty client credentials_

- **Name** - anything that identifies this instance in the client, for example "EmailEngine".
- **Remote MCP server URL** - the full endpoint address, including `/mcp`.
- **OAuth client ID and secret** - leave both empty. EmailEngine registers the client automatically on first contact. Some clients, claude.ai among them, keep these fields behind an "Advanced settings" toggle.

### 3. Approve the client

When the client connects, it opens EmailEngine's authorization prompt in your browser. Sign in with the admin credentials if you are not already signed in:

![MCP authorization prompt](/img/screenshots/mcp-oauth-consent.png)
_The consent prompt names the client, the address the browser returns to, and what approving grants_

If you were not signed in, the sign-in page says that it leads back to the authorization prompt (since v2.92.0).

Since v2.92.0 the prompt leads with **Access goes to**: the client's registered return address, marked **Verified**, which is where your decision and, on approval, the token are sent. Approve only if you recognize it. The name the client gave itself is shown below it, marked **Unverified**: any client can register under any name.

On the prompt you choose the same things the token generator offers - the instance management level, the email access level, the calendars, contacts and tasks level, the sending safeguards when the email level can send, and an optional account limit, picked by searching for the account - and the sentence under each section spells out what the chosen level lets the client do. **Approve** sends the client back with an authorization code it exchanges for its token; **Deny** sends it back with `error=access_denied` and creates nothing.

Management starts at **Observe**, and mail and calendars at **None**. A client that asked for a scope in its authorization request moves the starting position: one asking for `mcp` starts with mail at Read-only and management declined, one asking for `mcp-manage` the other way round. The calendars, contacts and tasks section starts declined either way. That is a hint, never a grant; what the client gets is what you leave selected. Narrow defaults are right here: this flow issues credentials to the least controllable clients, running on machines you do not administer. The token is named `MCP: <client name>` on the Access Tokens page, with the account in parentheses when you limited it to one.

:::note[An admin password is required to approve]
Approving mints a lasting credential, so it needs an authenticated admin session on that request. On an instance with no admin password the prompt hides **Approve** and says so, leaving **Deny** as the only working button. [Set an admin password](/docs/configuration/reset-password) first.
:::

### 4. Review what was issued

The connector's token is an ordinary access token. Find it, and everything else that reached the endpoint this way, under **Integrations** > **Access Tokens**, filtered to the two MCP scopes at `/admin/tokens?scope=mcp-manage&scope=mcp`:

![MCP tokens on the Access Tokens page](/img/screenshots/mcp-tokens-list.png)
_Tokens with an MCP scope, showing what each one is bound to and what it is allowed to do_

Revoking a row cuts the client off immediately. There is nothing else to clean up: EmailEngine issues no refresh tokens for this flow, so revocation is the whole lifecycle.

:::caution[Admin access restrictions]
Approval happens on the admin surface. If admin access is limited to specific addresses with `EENGINE_ADMIN_ACCESS_ADDRESSES`, connect new clients from one of those addresses - the connector's own servers never need to reach `/admin`, but your browser does.
:::

## Check the connection

Ask the agent something only the mailbox can answer, for example "which accounts are connected?" or "what is the newest message in my inbox?". A working client shows the tool calls it makes.

To check from outside the client, call the endpoint yourself with the same token:

```bash
curl -X POST "https://emailengine.example.com/mcp" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "MCP-Protocol-Version: 2025-06-18" \
  -d '{ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }'
```

The tools in that response are the tools the agent has. If one is missing, the credential cannot call it - see [What a credential sees](/docs/mcp/access-control#what-a-credential-sees).

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| `404` with "MCP support is not enabled on this instance" | The `mcpEnabled` setting is off, or `EENGINE_MCP_ENABLED=false` | Turn the endpoint on under **Configuration** > **MCP**. If the page warns that the deployment gate is off, restart without `EENGINE_MCP_ENABLED=false` |
| `401 Unauthorized` | Missing, mistyped or revoked token | Check the `Authorization` header. Session tokens from the admin UI are refused here on purpose |
| `403` with `"Unauthorized scope"` | The token has no scope that opens this endpoint | Use a token with the `mcp` or `mcp-manage` scope, or an `api`/`*` token |
| A tool call comes back with `"Unauthorized permission"` | The token's permission record does not allow that operation | Raise the level of that section, or mint a new token. `requiredPermission` in the error names the missing grant |
| A send comes back with `"code": "ReplyOnly"` or `"code": "SendRateLimited"` | The token carries [send restrictions](/docs/mcp/access-control#send-restrictions): reply-only, or a send limit that is used up | Expected. A reply-only token can only answer stored messages; a limited one sends again after `ttl` seconds. Mint a new token if the restriction is wrong |
| The agent only sees a few tools, or none from one tool set | Per-credential filtering: a token holding one MCP scope is only offered that scope's tools, and an account-bound or narrowed token only what it can call | Expected. Widen the token if the agent genuinely needs more |
| `403` with `"Origin not allowed"` | A browser-based client sent an `Origin` header that is neither this instance nor a configured CORS origin | Add the origin to `EENGINE_CORS_ORIGIN`, or set the Service URL to the address clients use |
| `405` on `GET /mcp` | Expected. The endpoint is POST-only and stateless | Nothing to fix - conforming clients fall back to POST |
| The OAuth connector reports the server does not support OAuth | `mcpOAuthEnabled` is off, or no Service URL is set | Enable both. The discovery endpoints answer `404` until then |
| `429` during client registration | The per-IP registration budget ran out | Wait for the window named in `Retry-After`. A working client registers once |
| Tools work but the agent hangs on a long call | The client's own timeout, or a proxy buffering the response | See [Behind a reverse proxy](/docs/mcp/protocol#behind-a-reverse-proxy) |

## See Also

- [Access Control](/docs/mcp/access-control) - what each access level grants, and how to narrow further
- [Tools Reference](/docs/mcp/tools) - the tools the connected agent receives
- [Protocol Reference](/docs/mcp/protocol) - the OAuth endpoints, for client developers
- [Access Tokens](/docs/api-reference/access-tokens) - token management in general
