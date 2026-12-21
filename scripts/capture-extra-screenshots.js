#!/usr/bin/env node

'use strict';

/*
 * Screenshot capture for the pages capture-screenshots.js does not cover: the Gmail OAuth2 app
 * forms, the calendars, contacts and tasks pages of an account, suppression lists, the access token
 * audit log, and the Email processing and account sub-connection views of inbox placement testing.
 *
 * Run it after capture-screenshots.js, against the same throwaway instance: it reuses the
 * docs-demo-account IMAP account that script stages, and stages the rest itself.
 *
 * The calendars, contacts and tasks shots need a CalDAV/CardDAV server holding some data for that
 * account. Point EE_DAV_URL at one (a local Radicale is enough: pip install radicale, htpasswd auth),
 * with its user in EE_DAV_USER and EE_DAV_PASS; the script sets the account's dav settings and
 * creates the sample events, contacts and tasks the shots show. Without EE_DAV_URL those shots are
 * skipped.
 *
 * Configuration (environment variables):
 *   EE_URL       Base URL of the instance (default http://127.0.0.1:3000)
 *   EE_USERNAME  Admin username for /admin/login (default "admin")
 *   EE_PASSWORD  Admin password; omit if the instance has authentication disabled
 *   EE_TOKEN     API access token; required
 *   EE_DAV_URL   CalDAV/CardDAV base URL for docs-demo-account (optional)
 *   EE_DAV_USER, EE_DAV_PASS  its credentials
 *
 *   EE_ONLY      "mailru" to capture only the Mail.ru app shots
 *
 * Output: static/img/screenshots (pim-*, suppression-*, token-audit-log, processing-*,
 * account-subconnections) and static/img/screenshots/providers (Gmail and Mail.ru app forms).
 */

const path = require('path');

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
const EE_DAV_URL = process.env.EE_DAV_URL || '';

const OUTPUT_DIR = path.join(__dirname, '..', 'static', 'img', 'screenshots');
const VIEWPORT = { width: 1600, height: 900 };
const ACCOUNT = 'docs-demo-account';

const GMAIL_APP = {
    name: 'Production Gmail',
    clientId: 'example-client-id.apps.example.com',
    clientSecret: 'example-client-secret',
    redirectUrl: 'https://emailengine.example.com/oauth'
};

if (!EE_TOKEN) {
    console.error('EE_TOKEN is required');
    process.exit(1);
}

async function api(context, method, url, data) {
    const res = await context.request.fetch(`${EE_URL}/v1${url}`, {
        method,
        headers: { Authorization: `Bearer ${EE_TOKEN}`, 'Content-Type': 'application/json' },
        data
    });
    if (!res.ok()) {
        throw new Error(`${method} ${url}: HTTP ${res.status()} ${await res.text()}`);
    }
    return res.json();
}

async function login(page) {
    await page.goto(`${EE_URL}/admin`, { waitUntil: 'load' });
    if (!page.url().includes('/admin/login')) {
        return;
    }
    await page.fill('#loginUsername', EE_USERNAME);
    await page.fill('#loginPassword', EE_PASSWORD);
    await page.click('form[action="/admin/login"] button[type="submit"]');
    await page.waitForURL(url => !url.pathname.startsWith('/admin/login'), { timeout: 15000 });
}

// Hides the sticky top bar while an element is captured; it would otherwise be painted across the
// element. Set through the CSSOM because the admin CSP refuses an injected <style> element
async function withoutFixed(page, fn) {
    const hidden = await page.evaluateHandle(() => {
        const list = [...document.querySelectorAll('body *')].filter(el => ['fixed', 'sticky'].includes(getComputedStyle(el).position));
        for (const el of list) {
            el.style.visibility = 'hidden';
        }
        return list;
    });
    try {
        return await fn();
    } finally {
        await hidden.evaluate(list => list.forEach(el => (el.style.visibility = '')));
    }
}

// opts.element: capture one element; opts.tall: grow the viewport to the page height first (a
// fullPage capture repaints the fixed sidebar part way down)
async function shot(page, file, opts = {}) {
    if (opts.url) {
        await page.goto(`${EE_URL}${opts.url}`, { waitUntil: 'load' });
    }
    if (opts.tall) {
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: VIEWPORT.width, height: Math.max(VIEWPORT.height, height) });
    }
    await page.waitForTimeout(opts.settle || 750);
    const target = path.join(OUTPUT_DIR, file);
    try {
        if (opts.element) {
            const el = page.locator(opts.element).first();
            await el.scrollIntoViewIfNeeded();
            await withoutFixed(page, () => el.screenshot({ path: target }));
        } else {
            await page.screenshot({ path: target });
        }
    } finally {
        if (opts.tall) {
            await page.setViewportSize(VIEWPORT);
        }
    }
    console.log(`Saved: ${file}`);
}

async function fillGmailApp(page, name) {
    await page.fill('input[name="name"]', name);
    await page.fill('input[name="clientId"]', GMAIL_APP.clientId);
    await page.fill('input[name="clientSecret"]', GMAIL_APP.clientSecret);
    await page.fill('input[name="redirectUrl"]', GMAIL_APP.redirectUrl);
}

async function pickLevel(page, name, suffixValue) {
    await page.click(`#${name}Toggle`);
    // the radio is visually hidden inside its label; picking the label is what a person does
    await page.click(`label[for="${name}${suffixValue.charAt(0).toUpperCase()}${suffixValue.slice(1)}"]`);
    await page.waitForTimeout(200);
}

async function captureProviderForms(page) {
    // Gmail over IMAP and SMTP
    await page.goto(`${EE_URL}/admin/config/oauth/new?provider=gmail`, { waitUntil: 'load' });
    await page.check('#baseScopesImap');
    await fillGmailApp(page, GMAIL_APP.name);
    await shot(page, 'providers/gmail-imap-app-form.png', { tall: true });

    // Gmail API, with calendar, contacts and tasks access turned on
    await page.goto(`${EE_URL}/admin/config/oauth/new?provider=gmail`, { waitUntil: 'load' });
    await page.check('#baseScopesAPI');
    await fillGmailApp(page, 'Gmail API');
    await shot(page, 'providers/gmail-api-app-form.png', { tall: true });
    for (const name of ['calendarAccess', 'contactsAccess', 'tasksAccess']) {
        if (await page.locator(`#${name}Toggle`).count()) {
            await pickLevel(page, name, 'write');
        }
    }
    await shot(page, 'oauth2-pim-access.png', { element: '#oauth-access' });

    // Gmail service account
    await page.goto(`${EE_URL}/admin/config/oauth/new?provider=gmailService`, { waitUntil: 'load' });
    await page.fill('input[name="name"]', 'Workspace service account');
    await shot(page, 'providers/gmail-service-app-form.png', { tall: true });
}

// The Mail.ru app form and the page of a registered app, which carries the Mail.ru setup steps. The
// app is deleted again, so later shots of the account type list do not show it
async function captureMailRu(page, context) {
    await page.goto(`${EE_URL}/admin/config/oauth/new?provider=mailRu`, { waitUntil: 'load' });
    await page.fill('input[name="name"]', 'Mail.ru');
    await page.fill('input[name="clientId"]', '0123456789abcdef0123456789abcdef');
    await page.fill('input[name="clientSecret"]', 'example-client-secret');
    await page.fill('input[name="redirectUrl"]', GMAIL_APP.redirectUrl);
    await shot(page, 'providers/mailru-app-form.png', { tall: true });

    await page.locator('button[type="submit"]', { hasText: 'Register app' }).click();
    await page.waitForURL(/\/admin\/config\/oauth\/app\//);
    const appId = await page.locator('#appIdValue').inputValue();
    await shot(page, 'providers/mailru-app-page.png', { tall: true });

    await api(context, 'DELETE', `/oauth2/${encodeURIComponent(appId)}`);
}

// A key that only has to look like one: the app is stored and shown, never used to sign
const EXAMPLE_SERVICE_KEY = '-----BEGIN PRIVATE KEY-----\nMIIEexample\n-----END PRIVATE KEY-----\n';

// The provider forms and app pages the Gmail and Microsoft 365 guides show besides the ones
// captureProviderForms() takes: the Cloud Pub/Sub mode, the Outlook MS Graph API form, the
// application access form, and the pages of registered apps (secret expiry, Add account). Every app
// registered here is deleted again
async function captureProviderPages(page, context) {
    const created = [];
    const register = async data => {
        const res = await api(context, 'POST', '/oauth2', data);
        created.push(res.id);
        return res.id;
    };
    const appPage = id => `/admin/config/oauth/app/${encodeURIComponent(id)}`;

    try {
        // Gmail service account in Cloud Pub/Sub mode: no Access card, a Pub/Sub topic card
        await page.goto(`${EE_URL}/admin/config/oauth/new?provider=gmailService`, { waitUntil: 'load' });
        await page.check('#baseScopesPubsub');
        await page.fill('input[name="name"]', 'Gmail Pub/Sub');
        await shot(page, 'providers/gmail-pubsub-app-form.png', { tall: true });

        // the service account form's credentials with workload identity federation chosen
        await page.goto(`${EE_URL}/admin/config/oauth/new?provider=gmailService`, { waitUntil: 'load' });
        await page.click('label[for="authMethodExternalAccount"]');
        await shot(page, 'providers/gmail-service-wif-credentials.png', { element: '.card:has(h6:text-is("Credentials"))' });

        // Outlook delegated access over MS Graph API: the Mail level menu and Change notifications
        await page.goto(`${EE_URL}/admin/config/oauth/new?provider=outlook`, { waitUntil: 'load' });
        await page.check('#baseScopesAPI');
        await page.fill('input[name="name"]', 'Microsoft 365');
        await page.fill('input[name="clientId"]', '00000000-1111-2222-3333-444444444444');
        await page.fill('input[name="clientSecret"]', 'example-client-secret');
        await shot(page, 'providers/outlook-graph-app-form.png', { tall: true });

        // Outlook application access: no Connection or Sign-in card, application permissions
        await page.goto(`${EE_URL}/admin/config/oauth/new?provider=outlookService`, { waitUntil: 'load' });
        await page.fill('input[name="name"]', 'Microsoft 365 service');
        await page.fill('input[name="clientId"]', '00000000-1111-2222-3333-444444444444');
        await page.fill('input[name="clientSecret"]', 'example-client-secret');
        await page.fill('input[name="authority"]', 'f8cdef31-a31e-4b4a-93e4-5f571e91255a');
        await shot(page, 'providers/outlook-service-app-form.png', { tall: true });

        // registered apps
        const gmailId = await register({
            provider: 'gmail',
            name: 'Production Gmail',
            enabled: true,
            baseScopes: 'imap',
            clientId: GMAIL_APP.clientId,
            clientSecret: GMAIL_APP.clientSecret,
            redirectUrl: GMAIL_APP.redirectUrl
        });
        await shot(page, 'providers/gmail-app-page.png', { url: appPage(gmailId), tall: true });

        const serviceId = await register({
            provider: 'gmailService',
            name: 'Workspace service account',
            baseScopes: 'imap',
            serviceClient: '104226123456789012345',
            serviceClientEmail: 'emailengine@example-project.iam.gserviceaccount.com',
            serviceKey: EXAMPLE_SERVICE_KEY,
            googleProjectId: 'example-project'
        });
        await shot(page, 'providers/gmail-service-app-page.png', { url: appPage(serviceId), tall: true });
        await page.locator('button', { hasText: 'Add account' }).first().click();
        await page.locator('#addServiceAccountModal').waitFor({ state: 'visible' });
        await shot(page, 'providers/gmail-service-add-account.png', { element: '#addServiceAccountModal .modal-content' });

        const expires = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString().slice(0, 10);
        const outlookId = await register({
            provider: 'outlook',
            name: 'Microsoft 365',
            enabled: true,
            baseScopes: 'api',
            authority: 'organizations',
            clientId: '00000000-1111-2222-3333-444444444444',
            clientSecret: 'example-client-secret',
            clientSecretExpiresAt: expires,
            redirectUrl: GMAIL_APP.redirectUrl
        });
        await shot(page, 'providers/outlook-app-page.png', { url: appPage(outlookId), tall: true });

        const outlookServiceId = await register({
            provider: 'outlookService',
            name: 'Microsoft 365 service',
            baseScopes: 'api',
            authority: 'f8cdef31-a31e-4b4a-93e4-5f571e91255a',
            clientId: '00000000-1111-2222-3333-444444444444',
            clientSecret: 'example-client-secret'
        });
        await shot(page, 'providers/outlook-service-app-page.png', { url: appPage(outlookServiceId), tall: true });
    } finally {
        for (const id of created) {
            await api(context, 'DELETE', `/oauth2/${encodeURIComponent(id)}`).catch(() => {});
        }
    }
}

async function stagePim(context) {
    await api(context, 'PUT', `/account/${ACCOUNT}`, {
        calendarSync: true,
        contactSync: true,
        taskSync: true,
        dav: {
            caldavUrl: EE_DAV_URL,
            carddavUrl: EE_DAV_URL,
            auth: { user: process.env.EE_DAV_USER || '', pass: process.env.EE_DAV_PASS || '' }
        }
    });

    const { calendars } = await api(context, 'GET', `/account/${ACCOUNT}/calendars`);
    const eventCalendar = calendars.find(c => (c.components || []).includes('event') && !c.readOnly);
    const { addressBooks } = await api(context, 'GET', `/account/${ACCOUNT}/addressbooks`);
    const { taskLists } = await api(context, 'GET', `/account/${ACCOUNT}/tasklists`);

    // events from tomorrow on, so the agenda shows them whatever day the script runs
    const day = offset => {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() + offset);
        return d.toISOString().slice(0, 10);
    };
    const at = (offset, time) => ({ dateTime: `${day(offset)}T${time}:00`, timeZone: 'Europe/Tallinn' });

    let event = null;
    if (eventCalendar) {
        event = await api(context, 'POST', `/account/${ACCOUNT}/calendar/${eventCalendar.id}/event`, {
            title: 'Product roadmap planning',
            start: at(1, '10:00'),
            end: at(1, '11:30'),
            location: 'Meeting room 2',
            description: 'Agree on the Q1 priorities and owners.',
            attendees: [
                { address: 'ada@example.com', name: 'Ada Lovelace' },
                { address: 'grace@example.com', name: 'Grace Hopper' }
            ]
        });
        for (const [title, offset, start, end] of [
            ['Customer onboarding call', 2, '15:00', '15:45'],
            ['Lunch with Grace', 3, '12:30', '13:30'],
            ['Release retrospective', 4, '14:00', '15:00']
        ]) {
            await api(context, 'POST', `/account/${ACCOUNT}/calendar/${eventCalendar.id}/event`, { title, start: at(offset, start), end: at(offset, end) });
        }
    }

    if (addressBooks && addressBooks[0]) {
        for (const contact of [
            { name: { given: 'Alan', family: 'Turing' }, emails: [{ address: 'alan@example.com', type: 'work' }], organization: { name: 'Bletchley Park' } },
            { name: { given: 'Katherine', family: 'Johnson' }, emails: [{ address: 'katherine@example.com' }], organization: { name: 'NASA Langley' } },
            { name: { given: 'Ada', family: 'Lovelace' }, emails: [{ address: 'ada@example.com' }] }
        ]) {
            await api(context, 'POST', `/account/${ACCOUNT}/addressbook/${addressBooks[0].id}/contact`, contact);
        }
    }

    if (taskLists && taskLists[0]) {
        for (const task of [
            { title: 'Send the Q4 invoice to Acme', due: { date: day(2) }, priority: 'high' },
            { title: 'Review the security audit findings', due: { date: day(8) }, notes: 'Findings are in the shared drive.' },
            { title: 'Book flights for the January offsite' }
        ]) {
            await api(context, 'POST', `/account/${ACCOUNT}/tasklist/${taskLists[0].id}/task`, task);
        }
    }

    return { eventCalendar, event };
}

async function capturePim(page, context) {
    const { eventCalendar, event } = await stagePim(context);

    await shot(page, 'pim-calendars.png', { url: `/admin/accounts/${ACCOUNT}/calendars`, settle: 1500 });
    if (event) {
        const eventId = event.id || event.uid;
        await shot(page, 'pim-event.png', {
            url: `/admin/accounts/${ACCOUNT}/calendar/${encodeURIComponent(eventCalendar.id)}/event/${encodeURIComponent(eventId)}`,
            settle: 1500
        });
    }
    await shot(page, 'pim-contacts.png', { url: `/admin/accounts/${ACCOUNT}/contacts`, settle: 1500 });
    await shot(page, 'pim-tasks.png', { url: `/admin/accounts/${ACCOUNT}/tasks`, settle: 1500 });

    await page.goto(`${EE_URL}/admin/accounts/${ACCOUNT}/edit`, { waitUntil: 'load' });
    // show a public server address rather than the local test server the shots were staged with
    await page.evaluate(() => {
        for (const input of document.querySelectorAll('.card input[type="text"], .card input[type="url"]')) {
            if (/^https?:\/\/(127\.0\.0\.1|localhost)/.test(input.value)) {
                input.value = 'https://dav.example.com/';
            }
        }
    });
    await shot(page, 'pim-sync-settings.png', { element: '.card:has(#ee-edit-pim)' });
}

async function captureSuppressionLists(page, context) {
    const entries = [
        ['newsletter', 'bounced@example.com', 'Hard bounce: 550 5.1.1 user unknown'],
        ['newsletter', 'left@example.net', 'Unsubscribed'],
        ['newsletter', 'complaints@example.org', 'Marked as spam'],
        ['transactional', 'invalid@example.com', 'Hard bounce: 550 mailbox unavailable']
    ];
    for (const [listId, recipient, reason] of entries) {
        await api(context, 'POST', `/blocklist/${listId}`, { account: ACCOUNT, recipient, reason });
    }
    await shot(page, 'suppression-lists.png', { url: '/admin/suppression-lists' });
    await shot(page, 'suppression-list-entries.png', { url: '/admin/suppression-lists/list/newsletter' });
}

async function captureTokenAuditLog(page, context) {
    await api(context, 'POST', '/settings', { tokenAuditLog: true });
    // the switch is read through a short-lived settings cache
    await new Promise(resolve => setTimeout(resolve, 12000));
    // a few requests for the log to show
    await api(context, 'GET', `/account/${ACCOUNT}`);
    await api(context, 'GET', `/account/${ACCOUNT}/mailboxes`);
    await api(context, 'GET', `/account/${ACCOUNT}/messages?path=INBOX&pageSize=5`);
    await api(context, 'GET', '/stats');

    const { tokens } = await api(context, 'GET', '/tokens');
    const token = tokens.find(t => t.description === 'docs capture') || tokens[0];
    await shot(page, 'token-audit-log.png', { url: `/admin/tokens/token/${token.id}`, settle: 1000 });
}

async function captureInboxPlacement(page, context) {
    await api(context, 'PUT', `/account/${ACCOUNT}`, { subconnections: ['Junk', 'Archive'] });
    await page.waitForTimeout(3000);
    await page.goto(`${EE_URL}/admin/accounts/${ACCOUNT}`, { waitUntil: 'load' });
    await shot(page, 'account-subconnections.png', { element: '.card:has(h6:text-is("IMAP"))', settle: 1500 });

    await page.goto(`${EE_URL}/admin/config/email-processing`, { waitUntil: 'load' });
    await shot(page, 'processing-imap-accounts.png', { element: '#imap_settings' });
}

async function main() {
    console.log(`Target: ${EE_URL}`);
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    try {
        await login(page);
        if (process.env.EE_ONLY === 'mailru') {
            await captureMailRu(page, context);
            return;
        }
        if (process.env.EE_ONLY === 'providers') {
            await captureProviderForms(page);
            await captureProviderPages(page, context);
            await captureMailRu(page, context);
            return;
        }
        await captureProviderForms(page);
        await captureProviderPages(page, context);
        await captureMailRu(page, context);
        if (EE_DAV_URL) {
            await capturePim(page, context);
        } else {
            console.log('EE_DAV_URL not set: skipping the calendars, contacts and tasks shots');
        }
        await captureSuppressionLists(page, context);
        await captureTokenAuditLog(page, context);
        await captureInboxPlacement(page, context);
        console.log('Screenshot capture complete');
    } finally {
        await browser.close();
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
