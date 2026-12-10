#!/usr/bin/env node

'use strict';

/*
 * Screenshot capture for the MCP documentation (docs/mcp/*).
 *
 * Regenerates the admin UI screenshots the MCP pages reference:
 *
 *   mcp-settings.png           Configuration > MCP, the endpoint card
 *   mcp-connect-token.png      Connect an agent > Desktop and self-hosted agents
 *   mcp-connect-generated.png  the same panel after generating a connection command
 *   mcp-connect-oauth.png      Connect an agent > Web connectors
 *   mcp-tools-catalog.png      the tool catalog, expanded
 *   mcp-oauth-consent.png      the OAuth consent prompt at /admin/mcp/authorize
 *   mcp-token-form.png         Access Tokens > new token, with the MCP scope ticked
 *   mcp-tokens-list.png        Access Tokens filtered to the mcp scope
 *
 * Targets a RUNNING EmailEngine instance, ideally a throwaway one: the script
 * turns the MCP endpoint and its OAuth sign-in ON, mints a handful of
 * mcp-scoped access tokens, and registers a dynamic OAuth client. None of that
 * is something you want on a real install.
 *
 * Configuration (environment variables):
 *   EE_URL       Base URL of the instance (default http://127.0.0.1:7003)
 *   EE_USERNAME  Admin username for /admin/login (default "admin")
 *   EE_PASSWORD  Admin password; required - every screenshot here needs an
 *                authenticated admin session, since minting a token and
 *                approving a client both refuse without one
 *   EE_ACCOUNT   Account id used in the "limit to one account" fields
 *                (default "docs-demo-account"; ignored if no such account
 *                exists on the instance)
 *   EE_DISPLAY_URL  Optional public URL shown in the connection snippets in
 *                place of the instance's own serviceUrl
 *
 * Example against a local dev instance:
 *   EE_URL=http://127.0.0.1:7003 EE_PASSWORD=... node scripts/capture-mcp-screenshots.js
 *
 * The generated access token is REDACTED in mcp-connect-generated.png: the real
 * value is swapped for an obvious placeholder in the DOM before the shot, so a
 * published screenshot never carries a live-looking credential.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// the docs repo does not depend on Playwright directly; use whichever
// Playwright package is resolvable (e.g. via NODE_PATH from the EmailEngine
// checkout, which has @playwright/test installed)
let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (err) {
    ({ chromium } = require('@playwright/test'));
}

const EE_URL = (process.env.EE_URL || 'http://127.0.0.1:7003').replace(/\/+$/, '');
const EE_USERNAME = process.env.EE_USERNAME || 'admin';
const EE_PASSWORD = process.env.EE_PASSWORD || '';
const EE_ACCOUNT = process.env.EE_ACCOUNT || 'docs-demo-account';
// Optional public URL to show in the connection snippets instead of the
// instance's own serviceUrl, e.g. https://emailengine.example.com when the
// throwaway instance carries a URL that would confuse a reader
const EE_DISPLAY_URL = (process.env.EE_DISPLAY_URL || '').replace(/\/+$/, '');

const OUTPUT_DIR = path.join(__dirname, '..', 'static', 'img', 'screenshots');
const VIEWPORT = { width: 1600, height: 900 };

// What the redacted token in mcp-connect-generated.png reads as. Same length as
// a real token so the code block wraps the way it does in practice.
const REDACTED_TOKEN = 'REDACTED0000000000000000000000000000000000000000000000000000TOKEN';

// The client the consent screenshot is taken for. A web connector is the only
// thing that uses this flow, so the example is one.
const OAUTH_CLIENT_NAME = 'Claude';
const OAUTH_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';

if (!EE_PASSWORD) {
    console.error('EE_PASSWORD is required (token minting and client approval both need an admin session)');
    process.exit(1);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

async function login(page) {
    await page.goto(`${EE_URL}/admin`, { waitUntil: 'load' });
    if (!page.url().includes('/admin/login')) {
        console.log('No login required');
        return;
    }
    console.log('Logging in...');
    await page.fill('#loginUsername', EE_USERNAME);
    await page.fill('#loginPassword', EE_PASSWORD);
    await page.click('form[action="/admin/login"] button[type="submit"]');
    await page.waitForURL(url => !url.pathname.startsWith('/admin/login'), {
        timeout: 15000
    });
}

/*
 * opts.scrollTo   scroll offset before a viewport shot, so a card lower down
 *                 the page is captured whole
 * opts.fullPage   capture the whole page. The viewport is grown to the
 *                 document height instead of using Playwright's fullPage,
 *                 because the admin sidebar is position:fixed and a fullPage
 *                 capture paints it only as tall as the original viewport
 * opts.element    capture just this element instead of the viewport
 */
async function shot(page, file, opts) {
    opts = opts || {};

    if (opts.fullPage) {
        await page.evaluate(() => window.scrollTo(0, 0));
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({
            width: VIEWPORT.width,
            height: Math.max(VIEWPORT.height, height)
        });
    } else if (opts.scrollTo !== undefined) {
        await page.evaluate(offset => window.scrollTo(0, offset), opts.scrollTo);
    }

    await page.waitForTimeout(opts.settle || 750);

    const target = opts.element ? await page.$(opts.element) : page;
    if (!target) {
        throw new Error(`No element matching ${opts.element}`);
    }

    // An element capture scrolls the page under the fixed top bar, which would then be painted
    // across the middle of the image
    let hideFixed = null;
    if (opts.element) {
        // set through the CSSOM: the admin CSP refuses an injected <style> element
        hideFixed = await page.evaluateHandle(() => {
            const hidden = [...document.querySelectorAll('body *')].filter(el => ['fixed', 'sticky'].includes(getComputedStyle(el).position));
            for (const el of hidden) {
                el.style.visibility = 'hidden';
            }
            return hidden;
        });
    }

    try {
        if (opts.element && opts.maxHeight) {
            await target.scrollIntoViewIfNeeded();
            const box = await target.boundingBox();
            await page.screenshot({
                path: path.join(OUTPUT_DIR, file),
                fullPage: true,
                clip: { x: box.x, y: box.y + (await page.evaluate(() => window.scrollY)), width: box.width, height: Math.min(box.height, opts.maxHeight) }
            });
        } else {
            await target.screenshot({ path: path.join(OUTPUT_DIR, file) });
        }
    } finally {
        if (hideFixed) {
            await hideFixed.evaluate(list => list.forEach(el => (el.style.visibility = '')));
        }
        if (opts.fullPage) {
            await page.setViewportSize(VIEWPORT);
        }
    }
    console.log(`Saved: ${file}`);
}

// Picks an account in a ui/account-picker field. The field is a search box over
// GET /admin/accounts/suggestions, not a text input: the posted value lives in a
// hidden input under `id`, and typing into that directly would leave the picker
// showing nothing.
async function pickAccount(page, id, account) {
    await page.fill(`#${id}-search`, account);
    const option = page.locator(`#${id}-results .ee-account-picker-option`).first();
    await option.waitFor({ state: 'visible', timeout: 10000 });
    await option.click();
    await page.waitForFunction(inputId => !!document.getElementById(inputId).value, id, { timeout: 5000 });
}

// Mints an access token through the admin UI endpoint. The REST API declines an
// instance-wide token that carries no permissions record, and the "full access"
// MCP level is exactly that, so the admin route is the one that can mint every
// shape the tokens listing should show.
async function mintToken(page, payload) {
    // Posted from inside the page with the page's own helper, exactly as the
    // form does it, so the request carries the browser's session
    const body = await page.evaluate(data => window.uiPostJson('/admin/tokens/new', data), payload);
    if (!body.success) {
        throw new Error(`Token mint failed: ${JSON.stringify(body)}`);
    }
    return body.token;
}

// Every run mints tokens, so a second run would otherwise show the listing
// growing a duplicate set of rows. Only mcp-scoped tokens are touched.
async function clearMcpTokens(page) {
    await page.goto(`${EE_URL}/admin/tokens?scope=mcp-manage&scope=mcp`, {
        waitUntil: 'load'
    });
    const ids = await page.$$eval('.ee-bulk-select', boxes => boxes.map(box => box.value).filter(Boolean));
    if (!ids.length) {
        return;
    }

    // Posted from inside the page, the way the list's own delete form posts,
    // so the request carries the browser's session
    await page.evaluate(async tokenIds => {
        const crumb = document.getElementById('crumb').value;
        for (const token of tokenIds) {
            await fetch('/admin/tokens/delete', {
                method: 'post',
                body: new URLSearchParams({ crumb, token }),
                redirect: 'manual'
            });
        }
    }, ids);
    // Each delete queues a "Token deleted" flash. They are one-shot, so one
    // throwaway page load drains them before the first screenshot.
    await page.goto(`${EE_URL}/admin/tokens`, { waitUntil: 'load' });
    console.log(`Removed ${ids.length} existing mcp-scoped token(s)`);
}

async function accountExists(page, account) {
    const res = await page.request.get(`${EE_URL}/admin/accounts?query=${encodeURIComponent(account)}`);
    return res.ok() && (await res.text()).includes(account);
}

// Turns the endpoint and its OAuth sign-in on through the settings form itself,
// so the Settings screenshot shows the state the rest of the shots depend on
async function enableMcp(page) {
    await page.goto(`${EE_URL}/admin/config/mcp`, { waitUntil: 'load' });

    const needsSave = await page.evaluate(() => {
        const endpoint = document.getElementById('settingsMcpEnabled');
        const oauth = document.getElementById('settingsMcpOAuthEnabled');
        const changed = !endpoint.checked || !oauth.checked;
        endpoint.checked = true;
        oauth.checked = true;
        return changed;
    });

    if (needsSave) {
        await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('form[action="/admin/config/mcp"] button[type="submit"]')]);
        console.log('Enabled the MCP endpoint and OAuth sign-in');
    }
}

// Replaces text in every text node and form value under `selector`. `pairs`
// holds [regex source, replacement] tuples, applied globally.
async function rewriteText(page, selector, pairs) {
    await page.evaluate(
        ({ selector, pairs }) => {
            const apply = text => pairs.reduce((acc, [source, replacement]) => acc.split(new RegExp(source, 'g')).join(replacement), text);
            for (const root of document.querySelectorAll(selector)) {
                const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    node.nodeValue = apply(node.nodeValue);
                }
                for (const field of root.querySelectorAll('input, textarea')) {
                    field.value = apply(field.value);
                }
            }
        },
        { selector, pairs }
    );
}

// Swaps the instance's public origin (from its protected resource metadata)
// for EE_DISPLAY_URL, when that is set
async function showDisplayUrl(page, selector) {
    if (!EE_DISPLAY_URL) {
        return;
    }
    const res = await page.request.get(`${EE_URL}/.well-known/oauth-protected-resource`);
    const origin = new URL((await res.json()).resource).origin;
    await rewriteText(page, selector, [[origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), EE_DISPLAY_URL]]);
}

// Opens a ui/details card by its summary text. The cards carry no ids.
async function openDetails(page, summaryText) {
    await page.evaluate(text => {
        for (const details of document.querySelectorAll('details')) {
            const summary = details.querySelector('summary');
            if (summary && summary.textContent.includes(text)) {
                details.open = true;
            }
        }
    }, summaryText);
}

async function captureConfigPage(page, account) {
    await enableMcp(page);

    // 1. The endpoint card at the top of the page
    await shot(page, 'mcp-settings.png');

    // 2. Connect an agent > Desktop and self-hosted agents (the default segment)
    await page.locator('#mcp-connect').scrollIntoViewIfNeeded();
    await page.fill('#mcpGenLabel', 'Claude Code on my laptop');
    if (account) {
        await pickAccount(page, 'mcpGenAccount', account);
    }
    // Two sections since 2.80.1: instance management (defaults to Observe) and email
    // access (defaults to none). The docs describe a read-only mail agent.
    await page.check('#mcpGen_mail_read');
    await shot(page, 'mcp-connect-token.png', { element: '#mcp-connect' });

    // 3. the same panel after generating a connection command
    await page.click('#mcpGenSubmit');
    await page.waitForSelector('#mcpGenResult:not(.hidden)', { timeout: 15000 });
    await rewriteText(page, '#mcpGenResult', [['\\b[0-9a-f]{64}\\b', REDACTED_TOKEN]]);
    await showDisplayUrl(page, '#mcpGenResult');
    await shot(page, 'mcp-connect-generated.png', { element: '#mcpGenResult' });

    // 4. Connect an agent > Web connectors
    await page.click('#mcp-connect-oauth-tab');
    await showDisplayUrl(page, 'body');
    await shot(page, 'mcp-connect-oauth.png', { element: '#mcp-connect' });

    // 5. the tool catalog, expanded. Captured as the card alone: the catalog
    // is taller than the viewport, and a full-page shot of the tab would be
    // mostly the generator above it.
    await openDetails(page, 'Tools an agent can be offered');
    await shot(page, 'mcp-tools-catalog.png', {
        element: 'details:has(summary:text-matches("Tools an agent can be offered"))',
        maxHeight: 1400
    });
}

// The consent prompt. Registering a client is an unauthenticated call, exactly
// as a real MCP client makes it; the authorization request is then composed the
// way the client would compose it.
async function captureConsentPage(page, account) {
    const registration = await page.request.post(`${EE_URL}/mcp/oauth/register`, {
        headers: { 'Content-Type': 'application/json' },
        data: {
            redirect_uris: [OAUTH_REDIRECT_URI],
            client_name: OAUTH_CLIENT_NAME
        }
    });
    if (!registration.ok()) {
        throw new Error(`Client registration failed: HTTP ${registration.status()} ${await registration.text()}`);
    }
    const client = await registration.json();

    // The resource has to be the instance's own public MCP URL (built from its
    // serviceUrl, which need not be EE_URL), so read it the way a client does
    const metadata = await page.request.get(`${EE_URL}/.well-known/oauth-protected-resource`);
    if (!metadata.ok()) {
        throw new Error(`Protected resource metadata failed: HTTP ${metadata.status()}`);
    }
    const { resource } = await metadata.json();

    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

    const params = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: OAUTH_REDIRECT_URI,
        response_type: 'code',
        state: crypto.randomBytes(12).toString('base64url'),
        code_challenge: challenge,
        code_challenge_method: 'S256',
        resource
    });

    await page.goto(`${EE_URL}/admin/mcp/authorize?${params.toString()}`, {
        waitUntil: 'load'
    });
    // a mail level that can send, so the Sending safeguards box is shown, with
    // reply-only and the send limit on, as the docs recommend for an agent
    await page.check('#mail_mail');
    await page.check('#consentReplyOnly');
    await page.check('#consentSendLimitEnabled');
    if (account) {
        await pickAccount(page, 'account', account);
        // the tool count follows the field; let it repaint
        await page.waitForTimeout(300);
    }
    await shot(page, 'mcp-oauth-consent.png', { fullPage: true });
}

async function captureTokenPages(page, account) {
    // The new-token form in MCP mode: ticking the scope swaps the permission
    // editor for the three access levels and the tool count
    await page.goto(`${EE_URL}/admin/tokens/new`, { waitUntil: 'load' });
    await page.fill('#description', 'Inbox triage agent');
    // only "API" is ticked by default; the MCP-only shape is what the docs describe
    await page.uncheck('#scopesAll');
    await page.uncheck('#scopesAPI');
    await page.check('#scopesMcp');
    if (account) {
        await pickAccount(page, 'account', account);
    }
    await page.waitForTimeout(500);
    await shot(page, 'mcp-token-form.png', { fullPage: true });

    // A couple more rows so the filtered listing shows the shapes the docs
    // describe rather than the single token the generator above created
    await mintToken(page, {
        description: 'MCP: Inbox triage agent',
        scopes: ['mcp'],
        account: account || '',
        permissions: {
            actions: ['read', 'write', 'send'],
            groups: ['account', 'mailbox', 'message', 'submit', 'outbox', 'template']
        }
    });
    await mintToken(page, {
        description: 'MCP: Claude',
        scopes: ['mcp'],
        account: '',
        permissions: {
            actions: ['read'],
            groups: ['account', 'mailbox', 'message', 'outbox', 'template']
        }
    });

    await page.goto(`${EE_URL}/admin/tokens?scope=mcp-manage&scope=mcp`, {
        waitUntil: 'load'
    });
    await shot(page, 'mcp-tokens-list.png');
}

async function main() {
    const browser = await chromium.launch({
        headless: true,
        args: ['--ignore-certificate-errors']
    });
    const context = await browser.newContext({
        viewport: VIEWPORT,
        ignoreHTTPSErrors: true
    });
    const page = await context.newPage();

    try {
        await login(page);

        const account = (await accountExists(page, EE_ACCOUNT)) ? EE_ACCOUNT : null;
        if (!account) {
            console.log(`No account "${EE_ACCOUNT}" on this instance - the account fields stay empty`);
        }

        await clearMcpTokens(page);

        await captureConfigPage(page, account);
        await captureConsentPage(page, account);
        await captureTokenPages(page, account);
    } finally {
        await browser.close();
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
