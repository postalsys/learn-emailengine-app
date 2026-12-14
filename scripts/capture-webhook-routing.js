#!/usr/bin/env node

'use strict';

/*
 * Screenshot capture for the webhook route and low-code documentation
 * (static/img/screenshots/webhooks, plus static/img/screenshots/ai-filter.png).
 *
 * Stages its own data over the API: two demo accounts (registered only, they
 * do not need to connect), three code-free routes (Slack template with
 * conditions, Discord template, Zapier with selected fields) and one legacy
 * route that still runs scripts, so the list shows the "Uses scripts" badge.
 * Then it photographs the route list, the route form and its cards, the filter
 * test in both outcomes, the route page, the webhook settings page and the AI
 * page's "Which emails to send" card. Every route it finds is deleted first,
 * so point it at a throwaway instance. It also switches webhooks on and
 * stores an AI filter.
 *
 * Configuration (environment variables):
 *   EE_URL       Base URL of a running EmailEngine instance
 *                (default http://127.0.0.1:3000)
 *   EE_USERNAME  Admin username for /admin/login (default "admin")
 *   EE_PASSWORD  Admin password; omit if the instance has authentication
 *                disabled
 *   EE_TOKEN     Unrestricted API token, for staging the routes (the legacy
 *                script route can only be written with one)
 *
 * Example:
 *   EE_URL=http://127.0.0.1:7003 EE_PASSWORD=... EE_TOKEN=... \
 *     node scripts/capture-webhook-routing.js
 */

const fs = require('fs');
const path = require('path');

// use whichever Playwright package is resolvable (see capture-screenshots.js)
let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (err) {
    ({ chromium } = require('@playwright/test'));
}

const EE_URL = (process.env.EE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const EE_USERNAME = process.env.EE_USERNAME || 'admin';
const EE_PASSWORD = process.env.EE_PASSWORD || '';
const EE_TOKEN = process.env.EE_TOKEN || '';

const OUTPUT_DIR = path.join(__dirname, '..', 'static', 'img', 'screenshots', 'webhooks');
const AI_OUTPUT = path.join(__dirname, '..', 'static', 'img', 'screenshots', 'ai-filter.png');
const VIEWPORT = { width: 1600, height: 900 };

// Example hosts for the "Webhook routes from access tokens" card, typed in
// for the shot and never saved
const DEMO_TARGET_HOSTS = 'hooks.slack.com\n*.example.net\ncrm.example.org:8443';

const DEMO_ACCOUNTS = [
    { account: 'sales-inbox', name: 'Sales inbox', email: 'sales@example.com' },
    { account: 'support-inbox', name: 'Support inbox', email: 'support@example.com' }
];

const DEMO_ROUTES = {
    slack: {
        name: 'Customer mail to Slack',
        description: 'New Inbox mail from customer domains, posted to #sales',
        targetUrl: 'https://hooks.slack.com/services/T00000000/B00000000/your-webhook-token',
        enabled: true,
        filter: {
            events: ['messageNew'],
            accounts: ['sales-inbox'],
            paths: ['\\Inbox'],
            conditions: [
                { field: 'data.from.address', op: 'endsWith', values: ['@customer.example', '@partner.example'] },
                { field: 'data.subject', op: 'notContains', values: ['out of office', 'automatic reply'] }
            ],
            template: {
                text: 'New email from {{data.from}}: {{data.subject|"(no subject)"}}',
                blocks: [
                    { type: 'section', text: { type: 'mrkdwn', text: '*From:* {{data.from}}\n*Subject:* {{data.subject|"(no subject)"|truncate:200}}' } },
                    { type: 'context', elements: [{ type: 'mrkdwn', text: 'Account {{account}}' }] }
                ]
            }
        }
    },
    discord: {
        name: 'Bounces to Discord',
        description: 'Hard bounces posted to the #deliverability channel',
        targetUrl: 'https://discord.com/api/webhooks/000000000000000000/XXXXXXXXXXXXXXXXXXXX',
        enabled: true,
        filter: {
            events: ['messageBounce'],
            template: {
                embeds: [
                    {
                        title: 'Bounce: {{data.recipient|"unknown recipient"|truncate:256}}',
                        description: '{{data.response.message|"No reason given"|truncate:2000}}',
                        footer: { text: 'Account {{account|truncate:200}}' }
                    }
                ],
                allowed_mentions: { parse: [] }
            }
        }
    },
    zapier: {
        name: 'Invoices to Zapier',
        description: 'Inbox mail with a PDF that mentions an invoice, for the bookkeeping Zap',
        targetUrl: 'https://hooks.zapier.com/hooks/catch/000000/abcdef/',
        enabled: true,
        filter: {
            events: ['messageNew'],
            paths: ['\\Inbox'],
            conditions: [
                { field: 'data.subject', op: 'contains', values: ['invoice', 'receipt'] },
                { field: 'data.attachments.contentType', op: 'equals', values: ['application/pdf'] }
            ],
            fields: ['account', 'date', 'data.id', 'data.subject', 'data.from', 'data.attachments']
        }
    },
    legacy: {
        name: 'Legacy VIP filter',
        description: 'Created before 2.92.0, still runs scripts',
        targetUrl: 'https://hooks.example.com/vip',
        enabled: true,
        content: { fn: "return payload.event === 'messageNew' && payload.data?.from?.address === 'ceo@customer.example';" }
    }
};

const AI_FILTER = {
    accounts: ['support-inbox'],
    conditions: [
        { field: 'data.from.address', op: 'notContains', values: ['noreply', 'no-reply', 'mailer-daemon'] },
        { field: 'data.subject', op: 'notContains', values: ['newsletter', 'unsubscribe'] }
    ]
};

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

async function api(method, urlPath, body) {
    const res = await fetch(`${EE_URL}${urlPath}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${EE_TOKEN}` },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(`${method} ${urlPath}: ${res.status} ${JSON.stringify(data)}`);
    }
    return data;
}

async function stage() {
    await api('POST', '/v1/settings', { webhooksEnabled: true, openAiPreProcessingFilter: AI_FILTER });

    for (const entry of DEMO_ACCOUNTS) {
        const existing = await fetch(`${EE_URL}/v1/account/${entry.account}`, { headers: { Authorization: `Bearer ${EE_TOKEN}` } });
        if (existing.ok) {
            continue;
        }
        // registered with unreachable settings: the shots need the account record only
        await api('POST', '/v1/account', {
            account: entry.account,
            name: entry.name,
            email: entry.email,
            imap: { host: '127.0.0.1', port: 1, secure: true, auth: { user: entry.email, pass: 'unused' }, disabled: true },
            smtp: { host: '127.0.0.1', port: 1, secure: false, auth: { user: entry.email, pass: 'unused' } }
        });
    }

    const listed = await api('GET', '/v1/webhookRoutes?pageSize=1000');
    for (const route of listed.webhooks || []) {
        await api('DELETE', `/v1/webhookRoutes/webhookRoute/${route.id}`);
    }

    const ids = {};
    // created in reverse, so the list (newest first) reads slack, zapier... with the legacy route on top
    for (const key of ['discord', 'slack', 'zapier', 'legacy']) {
        ids[key] = (await api('POST', '/v1/webhookRoutes', DEMO_ROUTES[key])).id;
    }
    return ids;
}

async function login(page) {
    await page.goto(`${EE_URL}/admin`, { waitUntil: 'load' });
    if (!page.url().includes('/admin/login')) {
        console.log('No login required');
        return;
    }
    if (!EE_PASSWORD) {
        throw new Error('The instance requires authentication - set EE_PASSWORD');
    }
    console.log('Logging in...');
    await page.fill('#loginUsername', EE_USERNAME);
    await page.fill('#loginPassword', EE_PASSWORD);
    await page.click('form[action="/admin/login"] button[type="submit"]');
    await page.waitForURL(url => !url.pathname.startsWith('/admin/login'), {
        timeout: 15000
    });
}

// opts.tall grows the viewport to the document height for a whole-page shot.
// fullPage would paint the position:fixed admin sidebar only as tall as the
// original viewport.
async function shot(page, file, opts) {
    opts = opts || {};
    if (opts.tall) {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({
            width: VIEWPORT.width,
            height: Math.max(VIEWPORT.height, height)
        });
    }
    try {
        await page.waitForTimeout(opts.settle || 750);
        await page.screenshot({
            path: path.join(OUTPUT_DIR, file),
            fullPage: false
        });
    } finally {
        if (opts.tall) {
            await page.setViewportSize(VIEWPORT);
        }
    }
    console.log(`Saved: ${file}`);
}

// An element shot. Fixed and sticky elements (the top bar) would be painted
// over the element, so they are hidden first, through element.style since the
// admin CSP refuses an injected <style>
async function elementShot(page, selector, target) {
    // grow the body editors to their content, so a shot shows the whole template or field list
    await page.evaluate(() => {
        for (const id of ['filterTemplate', 'filterFields']) {
            const element = document.getElementById(id);
            if (element) {
                element.rows = Math.min(element.value.split('\n').length + 1, 40);
            }
        }
    });
    await page.evaluate(() => {
        for (const element of document.querySelectorAll('body *')) {
            const position = getComputedStyle(element).position;
            if (position === 'fixed' || position === 'sticky') {
                element.style.visibility = 'hidden';
            }
        }
    });
    const locator = page.locator(selector).first();
    await locator.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await locator.screenshot({ path: target });
    console.log(`Saved: ${path.relative(path.join(__dirname, '..'), target)}`);
}

// Opens the filter test, loads the messageNew example, applies a change to the
// payload and runs the test on the server
async function runFilterTest(page, change) {
    const details = page.locator('details:has(#filter-test-run)');
    if (!(await details.evaluate(element => element.open))) {
        await details.locator('summary').click();
    }
    const options = await page.locator('#filter-test-event option').evaluateAll(list => list.map(option => option.value));
    const key = options.find(value => value === 'messageNew') || options.find(value => /messageNew/i.test(value)) || options[0];
    await page.selectOption('#filter-test-event', key);
    await page.waitForTimeout(300);
    const payload = JSON.parse(await page.inputValue('#filter-test-payload'));
    change(payload);
    await page.fill('#filter-test-payload', JSON.stringify(payload, null, 2));
    await page.click('#filter-test-run');
    await page.waitForSelector('#filter-test-result:not(.hidden)', { timeout: 10000 });
    // filling leaves the editor scrolled to the end; show the start of the event
    await page.locator('#filter-test-payload').evaluate(element => {
        element.scrollTop = 0;
    });
    await page.waitForTimeout(500);
}

function customerMessage(subject) {
    return payload => {
        const data = payload.data || (payload.data = {});
        payload.account = 'sales-inbox';
        data.from = { name: 'Ada Lovelace', address: 'ada@customer.example' };
        data.subject = subject;
    };
}

async function captureWebhookRoutingScreenshots() {
    if (!EE_TOKEN) {
        throw new Error('Set EE_TOKEN to an unrestricted API token');
    }
    console.log(`Target: ${EE_URL}`);
    console.log(`Output: ${OUTPUT_DIR}`);

    const ids = await stage();

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();

    try {
        await login(page);

        await page.goto(`${EE_URL}/admin/webhooks`, { waitUntil: 'load' });
        await shot(page, 'webhook-routes-list.png');

        // the whole form of the Slack route, then its cards one by one
        const editSlack = `${EE_URL}/admin/webhooks/webhook/${ids.slack}/edit`;
        await page.goto(editSlack, { waitUntil: 'load' });
        await shot(page, 'webhook-route-form.png', { tall: true });
        await elementShot(page, '#route-filters', path.join(OUTPUT_DIR, 'webhook-route-conditions.png'));
        await elementShot(page, '#route-payload', path.join(OUTPUT_DIR, 'webhook-route-template.png'));

        await page.goto(editSlack, { waitUntil: 'load' });
        await runFilterTest(page, customerMessage('Order 1234: new delivery date'));
        await elementShot(page, 'details:has(#filter-test-run)', path.join(OUTPUT_DIR, 'webhook-route-filter-test.png'));

        await page.goto(editSlack, { waitUntil: 'load' });
        await runFilterTest(page, customerMessage('Automatic reply: Order 1234'));
        await elementShot(page, 'details:has(#filter-test-run)', path.join(OUTPUT_DIR, 'webhook-route-filter-test-skipped.png'));

        await page.goto(`${EE_URL}/admin/webhooks/webhook/${ids.discord}/edit`, { waitUntil: 'load' });
        await elementShot(page, '#route-payload', path.join(OUTPUT_DIR, 'webhook-route-discord.png'));

        await page.goto(`${EE_URL}/admin/webhooks/webhook/${ids.zapier}/edit`, { waitUntil: 'load' });
        await elementShot(page, '#route-payload', path.join(OUTPUT_DIR, 'webhook-route-fields.png'));

        await page.goto(`${EE_URL}/admin/webhooks/webhook/${ids.slack}`, { waitUntil: 'load' });
        await shot(page, 'webhook-route-detail.png', { tall: true });

        // webhook configuration page (default webhook settings)
        await page.goto(`${EE_URL}/admin/config/webhooks`, { waitUntil: 'load' });
        await shot(page, 'webhook-config-page.png');

        // the allowed target hosts card, filled but not saved
        await page.fill('#webhookRouteTargetHosts', DEMO_TARGET_HOSTS);
        await elementShot(page, '#route_target_hosts', path.join(OUTPUT_DIR, 'webhook-route-target-hosts.png'));

        // the AI page's filter card, with the stored filter and a test that skips an automated sender
        await page.goto(`${EE_URL}/admin/config/ai`, { waitUntil: 'load' });
        // the AI page's examples are the message itself, not a webhook envelope
        await runFilterTest(page, message => {
            message.account = 'support-inbox';
            message.from = { name: 'Shop', address: 'noreply@shop.example' };
            message.subject = 'Your order has shipped';
        });
        await elementShot(page, '.card:has(#filter-conditions)', AI_OUTPUT);

        console.log('Screenshot capture complete');
    } finally {
        await browser.close();
    }
}

captureWebhookRoutingScreenshots().catch(err => {
    console.error(err);
    process.exit(1);
});
