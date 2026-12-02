---
title: Resources for Coding Agents
sidebar_label: Coding Agent Resources
sidebar_position: 6.5
description: The EmailEngine Agent Skill, llms.txt, llms-full.txt, capabilities.json and the AI Agent Reference, for coding agents writing code against EmailEngine
---

# Resources for Coding Agents

A coding agent such as Claude Code, Cursor or GitHub Copilot that writes code against EmailEngine does better with a short, accurate description of the API than with what it remembers. This page lists the files published for that purpose and what each one is for.

They are for an agent that **writes code** calling EmailEngine. An agent that should **work with mailboxes itself** connects to the [MCP endpoint](/docs/mcp) of an instance instead, which serves its own [agent documentation](/docs/mcp/agent-documentation).

| Resource | Address | Use it for |
|----------|---------|-----------|
| [Agent Skill](#the-emailengine-agent-skill) | `https://github.com/postalsys/emailengine-skills` | Installing EmailEngine knowledge into an agent that loads Agent Skills |
| [`llms.txt`](#llmstxt-and-llms-fulltxt) | `https://learn.emailengine.app/llms.txt` | An index of this site, one line per page |
| [`llms-full.txt`](#llmstxt-and-llms-fulltxt) | `https://learn.emailengine.app/llms-full.txt` | Every authored page of this site in one Markdown file |
| [`capabilities.json`](#capabilitiesjson) | `https://learn.emailengine.app/capabilities.json` | A machine-readable manifest of endpoints, webhook events, MCP tools and error codes |
| [AI Agent Reference](/docs/reference/llm-context) | `/docs/reference/llm-context` | The condensed API overview as one human-readable page |
| OpenAPI document | `https://go.emailengine.app/swagger.json` | The full REST API of the latest release. A running instance serves its own at `/swagger.json` |

The OpenAPI document of the instance the code will run against is the authority on endpoints, parameters and responses. Everything else on this page is a summary of it and of this site.

## The EmailEngine Agent Skill

The repository [postalsys/emailengine-skills](https://github.com/postalsys/emailengine-skills) publishes an [Agent Skill](https://agentskills.io/): a folder with a `SKILL.md` file that an agent reads when a task matches its description, and reference files it opens as needed. Agents that support the format load it only when the task involves EmailEngine, so it costs nothing in other work.

The `emailengine` folder contains:

- `SKILL.md` - when to use the skill, what to ask for before writing code (the instance URL and an access token, never invented), and the fundamentals: bearer authentication, account ids, folder paths, listing, searching and reading messages, queued sending and replies through `reference`, webhook signature verification, backend differences, and connecting an agent over MCP
- `references/` - `getting-started.md`, `search.md`, `sending.md`, `webhooks.md`, `webhook-routes.md`, `agent-mailboxes.md`, `backends.md` and `errors.md`. These are copies of the documents the [MCP endpoint serves to agents](/docs/mcp/agent-documentation#agent-documentation), taken from `lib/mcp/docs/` in the EmailEngine repository at each update of the skill

### Install

Copy the `emailengine` folder into a skills directory. For Claude Code, in one project:

```bash
git clone https://github.com/postalsys/emailengine-skills.git
mkdir -p .claude/skills && cp -r emailengine-skills/emailengine .claude/skills/
```

Or for every project:

```bash
git clone https://github.com/postalsys/emailengine-skills.git
mkdir -p ~/.claude/skills && cp -r emailengine-skills/emailengine ~/.claude/skills/
```

Other agents that read the Agent Skills format load the same folder from their own skills directory. To update, copy the folder again from a fresh clone.

The reference files follow the latest EmailEngine release. A feature they describe may be missing from an older instance; when its `/swagger.json` does not list an endpoint, the instance predates it.

## llms.txt and llms-full.txt

This site publishes the two files of the [llms.txt convention](https://llmstxt.org/), generated from the documentation at every build:

- **`/llms.txt`** starts with a short summary of EmailEngine and a list of the entry points written for agents, then lists every page of the site in sidebar order, each as a link with a one-line description taken from the page.
- **`/llms-full.txt`** is the Markdown source of every authored page, in the same order, each headed by its title and address. Give it to an agent that should read the whole site at once.

Both leave out the pages generated from the OpenAPI document under `/docs/api`; the OpenAPI document itself is the machine-readable form of that reference.

## capabilities.json

[`/capabilities.json`](/capabilities.json) describes the API surface as one JSON object: authentication, account types, endpoints grouped by area, webhook events, error codes, and the MCP endpoint with its access levels, tools, resources and prompts. It is meant for a tool or an agent that needs structured data rather than prose. The `version` field names the EmailEngine release it was last checked against.

## See Also

- [AI Agent Reference](/docs/reference/llm-context) - the condensed API overview for coding assistants
- [Documentation MCP Server](/docs/mcp/documentation-server) - a public MCP server that searches this site, the API reference and the EmailEngine source
- [Model Context Protocol (MCP)](/docs/mcp) - connecting an agent to the mailboxes of an instance
- [OpenAPI Specification](/docs/api-reference/openapi-spec) - downloading the spec and generating a client
