# EmailEngine Documentation - Claude Code Guide

This repository contains the **unified Docusaurus documentation site** for EmailEngine, an Email API for IMAP and SMTP.

## Key URLs

- **EmailEngine Homepage:** https://emailengine.app/ (landing page only)
- **GitHub Repository:** https://github.com/postalsys/emailengine (source-available, not open source)
- **Documentation Site:** https://learn.emailengine.app/ (hosts this Docusaurus project)
- **Blog:** https://blog.emailengine.app/ (low activity)

## Project Status

**✅ Production Ready** - All documentation has been unified and cleaned up. The site is ready for deployment.

- **158 authored documentation files** covering all EmailEngine features
- **159 auto-generated API docs** from OpenAPI spec, plus an overview page
- **~45,000 lines** of authored documentation
- **Build status:** ✅ Passing (zero warnings, checked 2026-12-29 against v2.100.1)

## Editorial Model: MDN

**Treat this site as MDN Web Docs for EmailEngine.** MDN is the reference model for how these pages are written, maintained, and argued about. When a judgment call comes up that the rules below do not settle, decide it the way an MDN editor would.

What that means in practice:

- **Document what ships, not what is intended.** Every claim traces to the source, the OpenAPI spec, or an observed response. If you cannot verify it, do not write it. A guess that reads well is worse than a gap.
- **Reference before narrative.** The primary job of a page is to let a reader look something up and get an exact answer: the parameter, its type, its default, what it does. Tutorials and guidance are welcome, but they never displace the reference material.
- **Neutral, plain, present tense.** No marketing voice, no "simply", "easily", "just", "powerful", or "seamless". State behavior; let the reader judge it.
- **Behavior notes carry versions.** When something changed, say which version changed it, the way MDN's compatibility notes do. Deprecated and removed features are labeled and kept until they are gone from supported releases, not quietly deleted.
- **One canonical page per concept.** Link to it rather than restating it. Duplicated explanations drift apart, and the divergence is always discovered by a reader.
- **Do not document bugs as features.** If the implementation is wrong, report it rather than writing the defect into the reference. Document the behavior a reader can rely on today.
- **Fix what you touch.** An error noticed on a page being edited for another reason gets fixed in that edit, with the page read whole rather than patched at the point of the change.
- **Examples are complete and correct.** Runnable as written, minimal, and free of placeholders that would fail if pasted.
- **Write for someone who arrived from a search engine.** Assume no knowledge of the preceding page, and no reading of the section above.

MDN's own guidance is the tiebreaker for anything not covered here: https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines

## Important Rules

**CRITICAL - Read These First:**

1. **Git Commit Messages** - DO NOT include Claude Code attribution or co-authorship

   - ❌ Never add: "Generated with Claude Code"
   - ❌ Never add: "Co-Authored-By: Claude"
   - ✅ Write clear, professional commit messages without AI attribution

2. **No Emojis in Documentation** - Never use emojis in documentation files

   - ❌ Don't use: ✅ ❌ 🚀 💡 ⚠️ etc. in markdown files
   - ✅ Exception: Only if explicitly needed for visual indicators (e.g., alert symbols in admonitions)
   - ✅ Use text instead: "Success", "Warning", "Important", etc.
   - Note: Existing emojis in CLAUDE.md itself are acceptable for this meta-documentation file

3. **Dash Usage in Documentation** - Use a single hyphen-minus as a thought separator

   - ❌ Don't use: `--` (double dash/hyphen), `—` (em dash), `–` (en dash)
   - ✅ Use: `-` (single hyphen-minus) for parenthetical asides and separators
   - Example: "Queue Management - Detailed guide on BullMQ internals"

4. **URL Redirects** - When renaming or moving documentation pages

   - If a documentation page URL changes (file renamed or moved), add a redirect from the old URL to the new one
   - This prevents 404 errors when users access old/bookmarked links
   - Add redirects in `docusaurus.config.ts` under the `@docusaurus/plugin-client-redirects` plugin
   - Example:
     ```typescript
     {
       from: '/docs/old-path/old-page',
       to: '/docs/new-path/new-page',
     },
     ```
   - Only skip redirects if a new page with different content replaces the old URL

5. **AI Agent Reference Files** - Keep these files up to date when API changes

   Two files exist specifically for AI coding assistants and must be updated when the API changes:

   - **`docs/reference/llm-context.md`** - Human-readable AI agent reference document
     - Contains: Complete API endpoint list, webhook events, common patterns, decision trees
     - Update when: New endpoints added, webhooks changed, major features added
     - Location: Appears in the sidebar under "AI Agent Reference"

   - **`static/capabilities.json`** - Machine-readable API capabilities manifest
     - Contains: Structured JSON with all endpoints, webhook events, account types, error codes
     - Update when: Any API surface changes (new endpoints, parameters, webhooks)
     - Accessible at: `/capabilities.json` on the documentation site

   **When to Update These Files:**
   - New API endpoint added
   - Existing endpoint parameters changed
   - New webhook event type added
   - New account type supported
   - New error codes introduced
   - Major feature additions

   **How to Update:**
   1. Check `sources/swagger.json` for the latest API version
   2. Update `docs/reference/llm-context.md` with new endpoints/features in the appropriate tables
   3. Update `static/capabilities.json` with corresponding structured data
   4. Verify the version number in both files matches the current API version
   5. Test that `capabilities.json` is valid JSON: `node -e "require('./static/capabilities.json')"`

   **Why These Files Matter:**
   AI agents (like Claude Code, GitHub Copilot, Cursor) helping developers integrate with EmailEngine use these files to quickly understand the API surface without parsing the full OpenAPI spec or reading dozens of documentation pages.

6. **Screenshots** - One script captures every EmailEngine screenshot; the published images come from a Mac in CI

   **Take the final images on the macOS runner, not on Linux**: font rendering there is visibly better. The "Capture screenshots" workflow (`.github/workflows/screenshots.yml`) boots EmailEngine `master` (or the tag in `emailengine_ref`) on a Blacksmith Mac and returns the images as an artifact. It never commits:

   ```bash
   gh workflow run screenshots.yml --ref <branch>                      # everything
   gh workflow run screenshots.yml --ref <branch> -f groups="webhooks" # some groups
   gh run download <run id> -n screenshots -D static/img
   git diff --stat static/img                                          # look at every changed image, then commit
   ```

   A push to a branch that changes `scripts/screenshots/` starts it too.

   **Work on the script locally:**

   ```bash
   EE_REDIS_URL=redis://127.0.0.1:6379/15 EE_OUT_DIR=/tmp/shots node scripts/screenshots/capture.js webhooks
   ```

   - `capture.js` boots a throwaway instance from the EmailEngine checkout (`EE_REPO`, default `../emailengine`), licenses it with a trial, stages the demo data, takes the shots and stops it. It flushes its Redis database, and refuses one that holds data it did not write. The options are in its header
   - `groups/*.js` hold the shots, one file per area: `first-run` (unlicensed instance, first OAuth2 app), `accounts` (dashboard, account pages, hosted form, message browser, export), `oauth-apps` (provider forms and app pages), `webhooks` (settings, routes, AI filter), `configuration`, `mcp`, `calendars` (needs Python with `radicale`, `EE_PYTHON`), `sending` (templates, queues, suppression lists, gateways, access tokens), `console` (the terminal console, needs Python 3)
   - `terminal.js` photographs a terminal program: it runs in a pseudo-terminal, with xterm.js in the browser as the terminal and a font from npm
   - `stage.js` holds the demo data: Ethereal mailboxes shown under example.com addresses, sample mail, a webhook receiver, a CalDAV server. `lib.js` holds the instance and the camera
   - postalsys.com limits how many trials one machine can start, so the license is kept in `~/.cache/learn-emailengine-screenshots/license.txt` and reused. Never loop over fresh trials

   **Framing.** Show what the text beside the image is about, large enough to read in the 820px text column:

   - `camera.element()` for one card or a run of cards, `camera.content()` for the page column without the sidebar, `camera.window()` with the sidebar only where the point is where to find the page
   - The window is 1200px wide at 2x. Widen it (`width`) only for a table or form that is cut off
   - No whole-page captures of long forms: pick the cards the step is about, or take two images
   - No real addresses, tokens or hosts in an image. `camera.replacements` rewrites them before the shot
   - Alt text says what the image shows, a caption says what the reader should notice
   - Images carry a 144 dpi mark, which `scripts/images-plugin.js` reads to show them at half their pixel size. It also links each image to its full-size file

   Captured by hand, because they show other products: the Google Cloud console and Microsoft Entra steps (`static/img/screenshots/google-cloud/`, `static/img/screenshots/microsoft-entra/`, masked: no real account, tenant, client id or secret), the Mail.ru application console, account settings and consent screen (`static/img/screenshots/mailru/`, masked the same way, with the account shown as Jane Doe), the Render dashboard, the Gmail category tabs and the Grafana dashboard.

   **Test accounts:** `nodemailer.createTestAccount()` or `POST https://api.nodemailer.com/user` gives a disposable [Ethereal](https://ethereal.email) mailbox. Nothing it sends leaves Ethereal: the message lands in the sender's own inbox, so one send triggers both `messageSent` and `messageNew`.

7. **Dependency Vulnerabilities Do Not Apply Here** - ignore every alert; upgrade for features, never for alerts

   This site is published as a **static site** - dependency vulnerabilities reported by GitHub/npm have no runtime impact since no server-side code runs in production. Never report a Dependabot count as something to look at, raise it as a finding, or offer to fix it: for this repository the answer is always no. Dismiss such alerts with reason "Vulnerable code is not actually used" (`not_used`).

   **Upgrading Docusaurus and the OpenAPI packages** (verified 2026-10-20 with Docusaurus 3.10.2, docusaurus-plugin-openapi-docs and docusaurus-theme-openapi-docs 5.2.0, React 19). The old rule against upgrading React and the OpenAPI theme is lifted, but an upgrade needs the following, and every one of them fails loudly or silently if missed:
   - `@docusaurus/faster` must be installed: since 3.10 the `future: { v4: true }` shortcut switches the Faster bundler on, and the build refuses to start without the package.
   - `markdown.mdx1Compat.headingIds: true` in `docusaurus.config.ts`: the v4 shortcut also switches the MDX 1 compatibility options off, and the explicit heading IDs (`## Title {#anchor}`) used across the docs then fail to compile.
   - `patches/docusaurus-theme-openapi-docs+<version>.patch` (applied by the `postinstall` patch-package script) changes two things. When the theme version changes, re-create both by editing the files under `node_modules/docusaurus-theme-openapi-docs/lib/theme/` and running `npx patch-package docusaurus-theme-openapi-docs`, or patch-package fails the install:
     - `ApiItem/index.js` prefills only REQUIRED parameters in the request panel and code samples. Theme 5.x prefills every parameter from its default or example, which put a fabricated `cursor`, defaults such as `quota=false` and an empty `x-ee-timeout:` header into every curl sample
     - `ParamsDetails`, `RequestSchema` and `ResponseSchema` render on the server. The theme wraps them in `BrowserOnly`, so without the patch the HTML of an API page holds no parameter, body or response field, and most AI crawlers do not run JavaScript. Leave the `BrowserOnly` of `ApiItem` (the code sample panel) and `MethodEndpoint` alone: rendering those on the server throws "n is not iterable" while the page hydrates
   - Plugin 5.x writes each API page as an `.api.mdx` plus `ParamsDetails`, `RequestSchema` and `StatusCodes` JSON files; regenerate with `npx docusaurus clean-api-docs all && npx docusaurus gen-api-docs all` after a plugin upgrade and commit all of them.
   - Verify an upgrade by building, serving and comparing API pages against the live site with the same spec (`npm run update-swagger` first): every named schema property must still render, the response code, schema/example and code-sample language tabs must switch, and the browser console must stay clean.

8. **Never Hardcode the License Price** - Use the `Price` component

   The price changes and is region-dependent, so no markdown file may state a figure.

   - Usage: add `import Price from '@site/src/components/Price';` after the frontmatter, then append `<Price />` to an authored pricing sentence, with no space before it:
     ```markdown
     - **Annual license:** Flat annual fee<Price />, excluding VAT - see [postalsys.com/plans](https://postalsys.com/plans)
     ```
   - It renders a parenthetical carrying the current price, or nothing at all. The authored sentence is never modified, so it must read correctly on its own
   - The figure and currency come from `https://postalsys.com/region.js` (`window.PSYS_REGION`), the same source emailengine.app reads: EUR for EU visitors, USD elsewhere
   - `<Price monthly />` also names the monthly price, " ($1,450 per year or $199 per month)", when region.js carries a `monthly` block (only once the catalog has exactly one public monthly price per currency); without it, or with a malformed one, it stays yearly only. Plain `<Price />` is always yearly, because most sentences around it say "annual": opt a call site in only where the sentence reads correctly with both (since monthly plans launched on 10 November 2026: the docs index, the introduction and the licensing page; the comparison pages stay yearly because they compare yearly costs). `verify-pricing` counts the two forms separately
   - `<Price tier="starter" />` and `<Price tier="starter" monthly />` name the Starter price instead, from the payload's `tiers.starter` block (`formatted`, `monthly.formatted`), which postalsys.com sends only while Starter is public. Without it they render nothing, so the authored sentence must read correctly alone there too. Write `tier` first: `verify-pricing` counts the Starter call sites by that exact form, and checks them against a stubbed Starter block and a payload without one
   - Nothing is rendered during SSR, so the static build and the Algolia index stay free of a number that can go stale. That guarantee depends on the Algolia crawler not executing JavaScript, and its config lives in the Algolia dashboard rather than in this repo, so enabling `renderJavaScript` there would index a live price with no local signal
   - Find every page using it with `grep -rl '<Price' docs/`
   - The figure arrives from region.js already formatted; the plausibility band and the currency symbols live in `postalsys-web`, and a price failing the band means the key is simply absent. Never reintroduce a price range or a symbol map here
   - Verify with `npm run verify-pricing` after deploying. It checks the live sites, not your working tree, so run it once the deploy has landed, and it needs a browser (`npx playwright install chromium`). It also covers the emailengine.app pages that state a price (home, `/pricing` and the comparison pages), each of which carries its own verbatim copy of that site's inline currency script, and is the only check anywhere that would catch a syntax error in one of them

## Quick Commands

```bash
# Development server (hot reload)
npm start                    # → http://localhost:3000

# Production build (auto-updates API docs from emailengine.dev)
npm run build                # Output: ./build/

# Test production build locally
npm run serve                # → http://localhost:3000

# Update OpenAPI spec and regenerate API docs + sidebar
npm run update-swagger       # Downloads latest, regenerates docs & sidebar

# Generate API docs from OpenAPI spec
npm run docusaurus gen-api-docs all

# Generate API sidebar structure (outputs to console)
npm run generate-api-sidebar

# Clear cache (if build issues)
npm run docusaurus clear
```

## Architecture Overview

### Documentation Structure

This is a **unified documentation system** where each feature/topic is covered by a single comprehensive document that merges:

- API documentation (from OpenAPI spec)
- Blog post content (practical tutorials, examples)
- General documentation (concepts, configuration)

**DO NOT** create separate docs for the same topic. Always enhance the existing unified documentation.

```
docs/
├── index.md                 # Landing page
├── getting-started/         # 2 files - Introduction, quick start
├── installation/            # 6 files - Platform-specific install guides
├── accounts/                # 21 files - Gmail, Outlook, OAuth2, service accounts, hosted auth
├── sending/                 # 17 files - Basic sending, mail merge, threading, templates, SMTP server, gateways, deliverability/
├── receiving/               # 13 files - Messages, searching, attachments, web safe HTML, IDs, AI processing, IMAP proxy
├── calendars-contacts/      # 6 files  - Calendars and events, contacts, tasks, their webhooks, CalDAV/CardDAV accounts
├── webhooks/                # 27 files - Overview, routing, per-event payload docs
├── mcp/                     # 8 files  - MCP endpoint for AI agents: overview, connecting, tools, access control, agent mailboxes, protocol
├── configuration/           # 12 files - Environment variables, settings reference, CLI, terminal console, Redis, prepared settings
├── api-reference/           # 8 files - Overview, tokens, accounts, messages, sending, webhooks, OpenAPI, error codes
├── integrations/            # 4 files - PHP, CRM, low-code
├── advanced/                # 4 files  - Operations: performance, logging, monitoring, queues (sidebar label "Operations")
├── deployment/              # 15 files - Hosting comparison, moving servers, Kubernetes, SystemD, Render, Caddy, Nginx, Cloudflare Tunnel, TLS, security, admin auth, encryption, compliance, FIPS
├── reference/               # 5 files - Webhook events, glossary, quick reference, llm-context.md, agent skill
├── troubleshooting/         # 1 file  - Common problems and fixes
├── licensing/               # 1 file  - License and privacy
├── comparison/              # 2 files - EmailEngine vs Nylas, vs Unipile
├── support/                 # 2 files - Support channels, security FAQ
└── api/                     # 159 auto-generated OpenAPI docs (DO NOT EDIT)

static/
├── capabilities.json        # Machine-readable API capabilities (for AI agents)
└── img/                     # Images and screenshots
```

### Key Architectural Decisions

1. **Blog Disabled** - All blog content has been elevated to unified documentation

   - `docusaurus.config.ts` has `blog: false`, so `/blog` is a 404. The blog is https://blog.emailengine.app/
   - Blog posts were merged into topic-based docs (e.g., OAuth2 setup, mail merge)

2. **Auto-Generated Sidebars** - Structure comes from the file tree

   - Sidebar structure comes from file organization and frontmatter
   - `sidebar_position` in frontmatter controls order
   - A subdirectory has no frontmatter of its own, so its label and position come from a `_category_.json`. Three exist for that reason; nothing else needs one

3. **OpenAPI Integration** - API docs auto-generated from `sources/swagger.json`

   - Plugin: `docusaurus-plugin-openapi-docs`
   - Output: `docs/api/` (one file per endpoint, plus `emailengine-api.info.mdx`)
   - Configuration: See `docusaurus.config.ts` plugins section
   - "Send API Request" button disabled (`hideSendButton: true`) since EmailEngine is self-hosted
   - Server URL automatically replaced with `https://emailengine.example.com`

4. **Single Source of Truth** - Each topic has ONE authoritative page
   - No duplicate content between docs/blog/API
   - Cross-references use relative links

## Download Links

EmailEngine provides shortened download URLs that redirect to the latest GitHub releases:

| File                          | Short URL (Latest)                             | Versioned URL Format                                            | Full GitHub URL                                                                       |
| ----------------------------- | ---------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **macOS PKG (Apple Silicon)** | https://go.emailengine.app/emailengine.pkg     | https://go.emailengine.app/download/v2.100.1/emailengine-arm.pkg | https://github.com/postalsys/emailengine/releases/latest/download/emailengine-arm.pkg |
| **Linux Binary (tar.gz)**     | https://go.emailengine.app/emailengine.tar.gz  | https://go.emailengine.app/download/v2.100.1/emailengine.tar.gz  | https://github.com/postalsys/emailengine/releases/latest/download/emailengine.tar.gz  |
| **Source Distribution**       | https://go.emailengine.app/source-dist.tar.gz  | https://go.emailengine.app/download/v2.100.1/source-dist.tar.gz  | https://github.com/postalsys/emailengine/releases/latest/download/source-dist.tar.gz  |
| **Windows Executable**        | https://go.emailengine.app/emailengine.exe     | https://go.emailengine.app/download/v2.100.1/emailengine.exe     | https://github.com/postalsys/emailengine/releases/latest/download/emailengine.exe     |

**Download URL Formats:**

1. **Latest version (recommended for most docs):**

   - Format: `https://go.emailengine.app/<filename>`
   - Example: `https://go.emailengine.app/emailengine.exe`
   - Always downloads the latest release

2. **Specific version (when version pinning is needed):**
   - Format: `https://go.emailengine.app/download/vX.X.X/<filename>`
   - Example: `https://go.emailengine.app/download/v2.100.1/emailengine.exe`
   - Downloads a specific release version

**Important Notes:**

- **PKG installer (macOS only):** Apple Silicon (M1 and newer) only, Intel Macs are no longer supported (December 2026). Link the latest version as `https://go.emailengine.app/emailengine.pkg`, which redirects to the `emailengine-arm.pkg` release asset. Versioned URLs must keep the `emailengine-arm.pkg` name: under a version, `emailengine.pkg` is the old Intel build
- **Binary (Linux only):** `emailengine.tar.gz` - Linux x86 only (no ARM binary available)
- **Source distribution:** `source-dist.tar.gz` - Platform-independent, requires Node.js 20+ (per `engines` in the EmailEngine package.json; 24+ recommended), works on any platform
- **Windows:** `emailengine.exe` - Windows executable (NOT `emailengine-win-x64.exe`)
- Always use the short URLs in documentation (they're easier to remember and maintain)
- The installer script is available at: https://go.emailengine.app (redirects to install.sh)

## Important Files

### Configuration Files

- **`docusaurus.config.ts`** - Main Docusaurus configuration

  - Site metadata (title, URL, organization)
  - OpenAPI plugin configuration (sources/swagger.json → docs/api/)
  - Navigation (navbar, footer)
  - Theme settings (dark mode, syntax highlighting)
  - Blog disabled: `blog: false`

- **`sidebars.ts`** - Sidebar configuration

  - `docsSidebar`: Auto-generated from docs/ structure
  - `apiSidebar`: Auto-generated from OpenAPI spec

- **`package.json`** - Dependencies and scripts
  - Docusaurus 3.10.2
  - OpenAPI plugin and theme
  - Build, start, serve scripts

### Search Engines and AI Assistants

- **Titles** get the suffix ` | EmailEngine Docs` (`title` in `docusaurus.config.ts`). Leave "EmailEngine" out of a page title unless the page is about the product itself. The words "email API" and "alternative" are for emailengine.app to rank for: comparison pages here have neutral titles and link to the page there
- **Markdown copies.** `scripts/llms-txt-plugin.js` writes `<page>.md` beside every docs page, `llms.txt` (an index of those copies, API operations included) and `llms-full.txt`. Authored pages are their own source, with links made absolute; API operations are written from `sources/swagger.json` by `scripts/api-markdown.js`. `src/theme/DocItem/Metadata.tsx` names the copy in the head of the page. A new MDX component used in an authored page needs a rule in `plainMarkdown()`
- **API descriptions.** `scripts/fix-api-frontmatter.js` shortens the front matter description of generated pages to plain text of at most 160 characters. It runs with `update-swagger`
- **Breadcrumb data** comes from `src/theme/DocBreadcrumbs/StructuredData.tsx`, because the one of the theme links index pages with a trailing slash, which is a 404 here
- **Sitemap** dates come from Git (`experimental_vcs: 'default-v1'`, see the comment in the config), so the deploy workflow checks out the full history
- **IndexNow.** `scripts/indexnow.js` runs after a deploy and names the pages changed in the last two days to Bing. The key is the file `static/<key>.txt`
- **Social card.** `static/img/social-card.png` is rendered from `scripts/social-card/card.html` with `node scripts/social-card/capture.js`

### Source Files

The `sources/` directory contains original reference materials used to create the unified documentation. These files are kept for historical reference and should NOT be edited directly.

**Directory Structure:**

- **`sources/swagger.json`** - EmailEngine OpenAPI 3.0.0 specification (auto-updated on build)

  - Published spec (2.100.1): 111 paths, 159 operations, all under `/v1`. The Document Store endpoints left the spec in 2.82.0, so `update-swagger` no longer strips anything; its tag filter stays as a guard
  - Auto-downloaded from https://go.emailengine.app/swagger.json during build
  - Used to generate `docs/api/` content (one file per endpoint)
  - Documented for end users in `docs/api-reference/openapi-spec.md`
  - Run `npm run update-swagger` to update from production

- **`sources/openapi/`** - OpenAPI schema definitions

  - Contains API schema files and specifications
  - Used as reference for API documentation structure
  - DO NOT edit - historical reference only

- **`sources/blog/`** - Original blog articles (Ghost CMS format)

  - 43+ blog posts covering tutorials and detailed guides
  - Topics include OAuth2 setup, mail merge, encryption, etc.
  - Content has been merged into unified topic-based docs
  - DO NOT edit - historical reference only

- **`sources/website-md/`** - Old documentation website (Markdown)
  - 33 HTML/Markdown files from previous documentation site
  - General documentation covering features and configuration
  - Content has been unified into current `docs/` structure
  - DO NOT edit - historical reference only

**Important Notes:**

- All content from these sources has been merged into the unified `docs/` directory
- When updating documentation, edit files in `docs/`, not in `sources/`
- The sources are kept for reference and to track content origin
- Only `sources/swagger.json` is actively updated (automatically during build)

**Reference Locations:**

- EmailEngine source code: `../emailengine`
- API schema definitions: `./sources/openapi/`
- Blog articles: `./sources/blog/`
- Old documentation: `./sources/website-md/`

## EmailEngine Source Code Reference

The EmailEngine application source code is located at `../emailengine` and can be used as a reference when writing documentation.

### Source Code Structure

```
../emailengine/
├── server.js                 # Main server entry point (110KB - core application)
├── package.json              # Application metadata (v2.100.1)
├── lib/                      # Core library modules
│   ├── account.js           # Account management logic (106KB)
│   ├── schemas.js           # API validation schemas (78KB)
│   ├── routes-ui.js         # Web UI routes (382KB)
│   ├── tools.js             # Utility functions (74KB)
│   ├── oauth2-apps.js       # OAuth2 application handling (49KB)
│   ├── webhooks.js          # Webhook management (21KB)
│   ├── get-raw-email.js     # Email retrieval logic (18KB)
│   ├── autodetect-imap-settings.js  # IMAP autodiscovery (23KB)
│   ├── bounce-detect.js     # Bounce detection (25KB)
│   ├── arf-detect.js        # ARF (Abuse Report Format) detection
│   ├── gateway.js           # SMTP gateway functionality
│   ├── templates.js         # Email template management
│   ├── tokens.js            # API token management (10KB)
│   ├── settings.js          # Application settings (9KB)
│   ├── metrics-collector.js # Metrics and monitoring (7KB)
│   ├── encrypt.js           # Encryption utilities (5KB)
│   ├── db.js                # Database abstraction (9KB)
│   ├── logger.js            # Logging utilities
│   ├── consts.js            # Application constants (8KB)
│   ├── api-routes/          # API endpoint route handlers
│   ├── email-client/        # Email client implementations
│   ├── oauth/               # OAuth2 authentication modules
│   ├── imapproxy/           # IMAP proxy functionality
│   └── lua/                 # Redis Lua scripts
├── workers/                  # Background worker processes
│   ├── api.js               # API worker (362KB - main API logic)
│   ├── documents.js         # Document indexing worker (45KB)
│   ├── imap.js              # IMAP sync worker (32KB)
│   ├── smtp.js              # SMTP submission worker (18KB)
│   ├── submit.js            # Email submission logic (15KB)
│   ├── webhooks.js          # Webhook delivery worker (20KB)
│   └── imap-proxy.js        # IMAP proxy worker
├── views/                    # Handlebars templates for web UI
├── static/                   # Static assets (CSS, JS, images)
├── config/                   # Configuration files
├── test/                     # Test suite
├── scripts/                  # Build and deployment scripts
├── systemd/                  # SystemD service files
├── examples/                 # Example configurations and code
├── data/                     # Runtime data directory
└── translations/             # i18n translation files
```

### Key Source Files for Documentation Reference

**Core Application:**

- `server.js` - Main entry point, server initialization
- `lib/account.js` - Account creation, management, authentication
- `lib/schemas.js` - Complete API request/response schemas (use for API documentation)
- `workers/api.js` - Main API endpoint implementations

**Email Operations:**

- `lib/get-raw-email.js` - Email fetching and processing
- `workers/imap.js` - IMAP synchronization logic
- `workers/smtp.js` - SMTP submission handling
- `lib/threads.js` - Email threading algorithm
- `lib/bounce-detect.js` - Bounce detection and handling

**Authentication & Security:**

- `lib/oauth2-apps.js` - OAuth2 application management (Gmail, Outlook)
- `lib/oauth/` - OAuth2 provider implementations
- `lib/encrypt.js` - Encryption utilities
- `lib/tokens.js` - API token management

**Configuration & Settings:**

- `lib/settings.js` - Application settings management
- `lib/autodetect-imap-settings.js` - IMAP server autodiscovery
- `config/` - Default configuration files

**Integration & Extensions:**

- `lib/webhooks.js` - Webhook configuration and management
- `workers/webhooks.js` - Webhook delivery implementation
- `lib/gateway.js` - SMTP gateway functionality
- `lib/templates.js` - Email template system
- `lib/es.js` - Elasticsearch integration

**Utilities:**

- `lib/tools.js` - General utility functions
- `lib/db.js` - Database/Redis abstraction
- `lib/logger.js` - Logging infrastructure
- `lib/metrics-collector.js` - Metrics and monitoring

### Using Source Code as Reference

When documenting EmailEngine features:

1. **Check implementation details** - Review the actual source code to understand how features work
2. **Find examples** - Look in `examples/` directory for real-world usage patterns
3. **Verify API schemas** - Use `lib/schemas.js` for accurate API documentation
4. **Understand OAuth2 flows** - Reference `lib/oauth2-apps.js` and `lib/oauth/` for OAuth2 setup
5. **Worker architecture** - Review `workers/` directory to understand background processing
6. **Configuration options** - Check `lib/settings.js` and `config/` for all available settings
7. **Test cases** - Review `test/` directory for usage examples and edge cases

### Important Notes

- The source code is actively developed - check version in `package.json` (currently v2.100.1)
- OpenAPI spec is generated from this codebase - available at https://go.emailengine.app/swagger.json
- Web UI templates in `views/` use Handlebars templating
- Background workers use Bull queues (BullMQ) for job processing
- Redis is the primary data store - Lua scripts in `lib/lua/` for atomic operations

## Documentation Authoring Guidelines

These are the mechanics. The editorial stance behind them is the MDN model described at the top of this file, which is what settles anything the mechanics do not cover.

### Conventions the whole site follows

Settled during the site-wide review on 25 August 2026. Match them rather than reopening them:

- **Host placeholder:** `https://emailengine.example.com` on any page addressing a running deployment. `http://localhost:3000` only where the reader has just started an instance locally, and never both in one page without a sentence saying why.
- **Examples must run.** No pseudo-HTTP in a `javascript` fence, no `//` or `#` comments inside a `json` block, no `{account}` left in a curl URL, no `...` standing in for a value. NDJSON samples are fenced as `text`, because they are several documents rather than one.
- **No prices, ours or anyone else's.** Ours goes through the `Price` component. A competitor's or a host's gets named as a model, with a link to their page and a date.
- **No counts that drift.** Do not write "all 81 endpoints"; link to the reference instead.
- **Every page ends with `## See Also`,** four or five links that each say what the reader would go there for.
- **Verify before writing.** The spec in `sources/swagger.json` settles request and response shapes; `../emailengine` settles behavior. A plausible-sounding claim that neither supports does not go in.

### File Structure

Every documentation file should have:

```markdown
---
title: Clear, Descriptive Title
sidebar_position: 1
description: Brief one-sentence description for SEO
---

# Page Title

<!-- Source attribution (for reference) -->
<!-- Sources: docs/old-file.md, blog/tutorial.md, api/endpoint.md -->

Brief introduction paragraph.

:::tip[Quick Example]
Practical example or key takeaway
:::

## Section 1

Content with code examples...

## See Also

- [Related Topic 1](/docs/category/file1)
- [Related Topic 2](/docs/category/file2)
```

### Code Examples

Always provide **multi-language examples** where appropriate:

```markdown
**cURL:**
\`\`\`bash
curl -X POST http://localhost:3000/v1/account
\`\`\`

**Node.js:**
\`\`\`javascript
const response = await fetch('http://localhost:3000/v1/account')
\`\`\`

**Python:**
\`\`\`python
response = requests.post('http://localhost:3000/v1/account')
\`\`\`

**PHP:**
\`\`\`php
$response = $client->post('http://localhost:3000/v1/account');
\`\`\`
```

### Cross-References

Use relative links to other documentation:

```markdown
- [Account Setup](/docs/accounts) - Link to section
- [Gmail OAuth2](/docs/accounts/gmail-imap) - Link to specific page
- [API Reference](/docs/api-reference) - Link to API overview
- [Webhooks API](/docs/api/webhooks) - Link to auto-generated API doc
```

### Admonitions

Use Docusaurus admonitions for important information. A title goes in square brackets, `:::info[Title]`; the older `:::info Title` form renders the title as body text:

```markdown
:::tip[Best Practice]
Use OAuth2 for Gmail and Outlook in production
:::

:::warning[Security]
Never commit OAuth2 credentials to version control
:::

:::danger[Breaking Change]
Version 3.0 removes legacy authentication
:::

:::info[Note]
This feature requires a license key
:::
```

## Common Tasks

### Adding New Documentation

1. **Identify the topic** - Check existing docs first
2. **Choose the right section** - accounts/, sending/, receiving/, etc.
3. **Create the file** with proper frontmatter
4. **Use existing files as templates** - Maintain consistent structure
5. **Test the build** - `npm run build`

### Updating API Documentation

The API documentation is automatically updated from the EmailEngine production API whenever you run a build.

#### Automatic Updates (Recommended)

When you run `npm run build`, the following happens automatically:

1. **Downloads latest OpenAPI spec** from https://go.emailengine.app/swagger.json
2. **Replaces server URL** - Changes `http://0.0.0.0:6677` to `https://emailengine.example.com` (since EmailEngine is self-hosted)
3. **Regenerates API docs** from the updated spec (one file per endpoint)
4. **Regenerates API sidebar** with collapsible tag-based groups (18 categories)
5. **Builds the site** with the latest API documentation

This is handled by the `prebuild` script that runs `scripts/update-swagger.js`.

**Note:** The server URL is automatically replaced because EmailEngine is self-hosted software. The documentation uses `https://emailengine.example.com` as a placeholder that users should replace with their actual server URL.

#### Manual Updates

If you need to update the API docs without building:

```bash
# Update swagger.json and regenerate everything
npm run update-swagger

# Or do it step by step:
# 1. Download latest spec manually or edit sources/swagger.json
# 2. Regenerate API docs
npm run docusaurus gen-api-docs all
# 3. Regenerate API sidebar structure
npm run generate-api-sidebar
# 4. Review and commit the updated sidebars.ts file
```

**Important:** The `generate-api-sidebar` script outputs the sidebar structure to the console. You must manually copy this into `sidebars.ts` to update the `apiSidebar` array.

#### API Sidebar Structure

The API sidebar is organized by OpenAPI tags into 18 collapsible categories:

- Account (13 endpoints)
- Mailbox (4 endpoints)
- Message (10 endpoints)
- Submit, Outbox, Delivery Test, Access Tokens, Settings, Templates, Logs, Stats, License, Webhooks, OAuth2 Applications, SMTP Gateway, Blocklists, Multi Message Actions, Export (Beta)

The sidebar structure is manually maintained in `sidebars.ts` for full control over organization and ordering.

### Fixing Build Warnings

Most warnings are **non-critical** (broken anchors from old structure):

```bash
# Clear cache and rebuild
npm run docusaurus clear
npm run build

# Check specific warnings
npm run build 2>&1 | grep "Broken link"
```

### Deploying

```bash
# 1. Verify build passes
npm run build

# 2. Test production build
npm run serve

# 3. Deploy: push to master. .github/workflows/deploy.yml builds the site (npm run build, which
#    first refreshes sources/swagger.json from go.emailengine.app) and publishes build/ to GitHub
#    Pages; static/CNAME sets the domain. `npm run deploy` is not used
```

## Key Concepts

### EmailEngine Features Covered

- **Account Management** - Gmail (OAuth2, API, service accounts), Outlook (OAuth2), generic IMAP/SMTP
- **Sending Emails** - Basic sending, replies, mail merge, threading, templates, queue management
- **Receiving Emails** - Webhooks, message operations, searching, attachments, tracking
- **Configuration** - Environment variables, Redis, prepared settings
- **Integrations** - PHP SDK, CRM integration, AI/ChatGPT, low-code platforms, Cloudflare Workers
- **Advanced Topics** - Performance tuning, monitoring, logging, encryption, ID system
- **Deployment** - Docker, SystemD, Render, Nginx reverse proxy, security hardening
- **API Reference** - Complete API documentation with authentication, examples, error handling

### Documentation Quality Standards

Every page should:

- ✅ Have complete frontmatter (title, sidebar_position, description)
- ✅ Include practical code examples
- ✅ Provide step-by-step procedures where applicable
- ✅ Cross-reference related documentation
- ✅ Include troubleshooting tips
- ✅ Follow consistent formatting and tone
- ✅ Use admonitions for important information
- ✅ Provide "See Also" section with related links

### What NOT to Do

- ❌ **Don't create duplicate documentation** - Enhance existing unified docs instead
- ❌ **Don't edit `docs/api/` directly** - These are auto-generated from OpenAPI spec
- ❌ **Don't re-enable the blog** - Blog content is now part of unified docs
- ❌ **Don't add `_category_.json` files for ordering pages** - Page order comes from `sidebar_position` in frontmatter. The three that exist (`docs/accounts/gmail/`, `docs/accounts/microsoft-365/`, `docs/sending/threading/`) label and position a *subdirectory*, which frontmatter cannot do. Add one only for that.
- ❌ **Don't create separate "tutorial" or "guide" sections** - Merge into relevant topic docs
- ❌ **Don't commit with broken builds** - Always run `npm run build` first
- ❌ **Don't use emojis in documentation** - Use text instead (see Important Rules section)
- ❌ **Don't add AI attribution to git commits** - Keep commit messages professional (see Important Rules section)

## Troubleshooting

### Build Fails

```bash
# Clear cache
npm run docusaurus clear
rm -rf .docusaurus build node_modules/.cache

# Reinstall dependencies
npm install

# Rebuild
npm run build
```

### Port Already in Use

```bash
# Kill existing server
lsof -ti:3000 | xargs kill -9

# Or use different port
npm start -- --port 3001
```

### OpenAPI Generation Issues

```bash
# Check OpenAPI spec is valid
npm run docusaurus gen-api-docs:version:emailengine

# Force regeneration
rm -rf docs/api
npm run docusaurus gen-api-docs all
```

## Project History

This documentation was created by:

1. **Setting up Docusaurus 3.9.1** with TypeScript and OpenAPI plugin
2. **Migrating 33 HTML docs** from EmailEngine website to Markdown
3. **Converting 43 blog posts** from Ghost CMS format to Docusaurus
4. **Generating 73 API docs** from OpenAPI specification
5. **Unifying 149 source files** into 71 comprehensive topic-based documentation files
6. **Removing old content** (blog, old docs, helper scripts) to create single source of truth

**Result of that initial unification:** 100% feature coverage across 71 topic-based files. The site has grown since - see Project Status at the top for current figures.

## Getting Help

- **Docusaurus docs:** https://docusaurus.io/docs
- **OpenAPI plugin:** https://github.com/PaloAltoNetworks/docusaurus-openapi-docs
- **EmailEngine:** https://emailengine.app

---

**Last Updated:** December 29, 2026
**Docusaurus Version:** 3.10.2
**EmailEngine API Version:** 2.100.1
**Status:** Production Ready
