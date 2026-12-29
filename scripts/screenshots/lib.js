'use strict';

/*
 * Shared helpers of the documentation screenshots: the throwaway EmailEngine instance, the REST API
 * and admin session, and the ways a page can be framed. See capture.js for how to run them.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createRequire } = require('module');
const sharp = require('sharp');

const DOCS_ROOT = path.join(__dirname, '..', '..');
const EE_REPO = path.resolve(process.env.EE_REPO || path.join(DOCS_ROOT, '..', 'emailengine'));
const OUT_ROOT = path.resolve(process.env.EE_OUT_DIR || path.join(DOCS_ROOT, 'static', 'img'));
const EE_PORT = Number(process.env.EE_PORT) || 7012;
const EE_URL = `http://127.0.0.1:${EE_PORT}`;
const REDIS_URL = process.env.EE_REDIS_URL || 'redis://127.0.0.1:6379/15';

// The public address the shots show. Nothing connects to it
const PUBLIC_URL = 'https://emailengine.example.com';

// The narrowest window that keeps the admin sidebar is 1024px. 1200 leaves a content column of about
// 860px, close to the width of a docs page, so the text of a card is shown at its real size
const VIEWPORT = { width: 1200, height: 750 };
const SCALE = 2;

// The encryption secret of the instance, which a command that runs beside it needs as well
const SECRET = 'documentation screenshots';

// The key that marks a Redis database as this tool's own, so no other database is ever flushed
const DB_MARKER = 'learn-emailengine:screenshots';

// The trial license of the last run. postalsys.com limits how many trials one machine can start, so
// it is reused for as long as it is valid
const LICENSE_CACHE = path.join(os.homedir(), '.cache', 'learn-emailengine-screenshots', 'license.txt');

const eeRequire = createRequire(path.join(EE_REPO, 'package.json'));
const { chromium } = eeRequire('@playwright/test');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(label, check, { timeout = 120000, interval = 1000 } = {}) {
    const started = Date.now();
    for (;;) {
        const result = await check();
        if (result) {
            return result;
        }
        if (Date.now() - started > timeout) {
            throw new Error(`Timed out waiting for ${label}`);
        }
        await sleep(interval);
    }
}

// A Playwright selector for the admin card with this heading
const card = title => `.card:has(> .card-header h6:text("${title}"))`;

/** Flushes the database, but only an empty one or one this tool has used before */
async function claimRedis() {
    const Redis = eeRequire('ioredis');
    const redis = new Redis(REDIS_URL);
    try {
        if ((await redis.dbsize()) && !(await redis.get(DB_MARKER))) {
            throw new Error(`${REDIS_URL} holds data this tool did not write. Set EE_REDIS_URL to an unused database`);
        }
        await redis.flushdb();
        await redis.set(DB_MARKER, new Date().toISOString());
    } finally {
        redis.disconnect();
    }
}

/** Boots EmailEngine from its source checkout. Returns { token, password, stop } */
async function startEmailEngine() {
    await claimRedis();

    const password = 'Screenshots-2026!';
    const passwordHash = await require(path.join(EE_REPO, 'lib', 'pbkdf2-phc')).hash(password);
    // The full-access token of EmailEngine's own test suite: the only prepared token whose value is known
    const testConfig = fs.readFileSync(path.join(EE_REPO, 'config', 'test.toml'), 'utf8');
    const preparedToken = testConfig.match(/^preparedToken\s*=\s*"([^"]+)"/m)[1];
    const token = '2aa97ad0456d6624a55d30780aa2ff61bfb7edc6fa00935b40814b271e718660';

    const logFile = path.join(os.tmpdir(), `ee-screenshots-${process.pid}.log`);
    const log = fs.openSync(logFile, 'w');
    const child = spawn(process.execPath, ['server.js', `--dbs.redis=${REDIS_URL}`, `--api.port=${EE_PORT}`, '--api.host=127.0.0.1', '--log.level=warn'], {
        cwd: EE_REPO,
        detached: true,
        stdio: ['ignore', log, log],
        env: {
            ...process.env,
            NODE_ENV: '',
            EENGINE_SECRET: SECRET,
            EENGINE_PREPARED_PASSWORD: Buffer.from(passwordHash, 'utf8').toString('base64url'),
            EENGINE_PREPARED_TOKEN: preparedToken,
            EENGINE_WORKERS: '2'
        }
    });
    const stop = () => {
        try {
            // its own process group, so the workers go down with it
            process.kill(-child.pid, 'SIGTERM');
        } catch {
            // already gone
        }
    };
    try {
        await waitFor(
            'EmailEngine to start',
            async () => {
                if (child.exitCode !== null) {
                    throw new Error('EmailEngine exited while starting');
                }
                return fetch(`${EE_URL}/health`).then(res => res.ok, () => false);
            },
            { interval: 500 }
        );
    } catch (err) {
        stop();
        console.error(fs.readFileSync(logFile, 'utf8').split('\n').slice(-40).join('\n'));
        throw err;
    }
    console.log(`EmailEngine is up at ${EE_URL} (log: ${logFile})`);
    return { token, password, stop };
}

async function readStoredLicense() {
    const Redis = eeRequire('ioredis');
    const redis = new Redis(REDIS_URL);
    try {
        return await redis.hget('settings', 'license');
    } finally {
        redis.disconnect();
    }
}

function apiClient(token) {
    return async (method, url, body) => {
        const res = await fetch(`${EE_URL}/v1${url}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        const text = await res.text();
        if (!res.ok) {
            throw new Error(`${method} ${url}: HTTP ${res.status} ${text}`);
        }
        return JSON.parse(text);
    };
}

/**
 * A disposable mailbox at https://ethereal.email. It never delivers anything to the outside: what it
 * "sends" lands in its own inbox
 */
async function etherealAccount() {
    const res = await fetch('https://api.nodemailer.com/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestor: 'emailengine-docs-screenshots', version: '1.0.0' })
    });
    if (!res.ok) {
        throw new Error(`Ethereal account: HTTP ${res.status}`);
    }
    return res.json();
}

class Camera {
    constructor(page) {
        this.page = page;
        // [text, replacement] pairs applied to a page right before each shot, such as the random
        // address of a test mailbox
        this.replacements = [];
        this.saved = [];
    }

    async open(url) {
        await this.page.goto(url.startsWith('http') ? url : `${EE_URL}${url}`, { waitUntil: 'load' });
    }

    async rewrite(pairs) {
        await this.page.evaluate(list => {
            const apply = text => list.reduce((acc, [from, to]) => acc.split(from).join(to), text);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const next = apply(node.nodeValue);
                if (next !== node.nodeValue) {
                    node.nodeValue = next;
                }
            }
            for (const field of document.querySelectorAll('input, textarea')) {
                const next = apply(field.value);
                if (next !== field.value) {
                    field.value = next;
                }
            }
        }, pairs);
    }

    // The window is grown to the page instead of using fullPage: a fullPage capture paints the fixed
    // sidebar only as tall as the original window. The focus ring and caret of the last filled field
    // are cleared, and the pointer is moved off anything it could be hovering
    async settle(opts) {
        const { page } = this;
        await page.setViewportSize({ width: opts.width || VIEWPORT.width, height: VIEWPORT.height });
        if (this.replacements.length) {
            await this.rewrite(this.replacements);
        }
        // the notification count is about the trial license of this instance
        await page.evaluate(() => document.querySelectorAll('#alertsDropdown .badge').forEach(el => el.remove()));
        if (!opts.keepFocus) {
            await page.evaluate(() => document.activeElement && document.activeElement.blur());
            await page.mouse.move(0, 0);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(opts.settle || 500);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: page.viewportSize().width, height: Math.max(VIEWPORT.height, height) });
        await page.waitForTimeout(250);
    }

    async save(file, clip) {
        const png = await this.page.screenshot({ clip: { x: Math.floor(clip.x), y: Math.floor(clip.y), width: Math.ceil(clip.width), height: Math.ceil(clip.height) } });
        await this.write(file, png, clip);
        await this.page.setViewportSize(VIEWPORT);
    }

    async write(file, png, clip) {
        const target = path.join(OUT_ROOT, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        // A palette cuts the size to about a third with no visible change. The 144 dpi mark tells the
        // site to show the image at half its pixel size (scripts/retina-images.js)
        await sharp(png).png({ palette: true, quality: 95, effort: 10 }).withMetadata({ density: 144 }).toFile(target);
        this.saved.push(file);
        console.log(`Saved ${file} (${Math.round(clip.width)}x${Math.round(clip.height)}, ${Math.round(fs.statSync(target).size / 1024)} KB)`);
    }

    // The lowest edge of the page's own content, without the footer, or of one element
    async contentBottom(until) {
        if (until) {
            const box = await this.page.locator(until).first().boundingBox();
            return box.y + box.height;
        }
        return this.page.evaluate(() => Math.max(...[...document.querySelector('main').children].map(el => el.getBoundingClientRect().bottom)));
    }

    /**
     * The admin page with its sidebar, for "this is where you find it". Cut below the content
     * @param {Object} [opts] - height: a fixed height in CSS pixels, for a page whose top is the point.
     *   width: a wider window, for a table or form that does not fit the usual one
     */
    async window(file, opts = {}) {
        if (opts.url) {
            await this.open(opts.url);
        }
        await this.settle(opts);
        const bottom = (await this.contentBottom()) + 24;
        const height = opts.height || Math.max(opts.minHeight || 560, Math.min(bottom, opts.maxHeight || 1100));
        await this.save(file, { x: 0, y: 0, width: opts.width || VIEWPORT.width, height });
    }

    /**
     * One element, or everything from the first to the last of several, with a margin of the page
     * behind it. Fixed and sticky bars are hidden first
     * @param {string|string[]} selectors
     */
    async element(file, selectors, opts = {}) {
        if (opts.url) {
            await this.open(opts.url);
        }
        await this.settle(opts);
        const { page } = this;
        const hidden = await page.evaluateHandle(keep => {
            const list = keep ? [] : [...document.querySelectorAll('body *')].filter(el => ['fixed', 'sticky'].includes(getComputedStyle(el).position));
            list.forEach(el => (el.style.visibility = 'hidden'));
            return list;
        }, !!opts.overlay);
        const boxes = [];
        for (const selector of [].concat(selectors)) {
            const box = await page.locator(selector).first().boundingBox();
            if (!box) {
                throw new Error(`${file}: nothing visible matches ${selector}`);
            }
            boxes.push(box);
        }
        const margin = opts.margin === undefined ? 16 : opts.margin;
        const left = Math.max(0, Math.min(...boxes.map(b => b.x)) - margin);
        const top = Math.max(0, Math.min(...boxes.map(b => b.y)) - margin);
        const right = Math.min(opts.width || VIEWPORT.width, Math.max(...boxes.map(b => b.x + b.width)) + margin);
        const bottom = Math.max(...boxes.map(b => b.y + b.height)) + margin;
        await this.save(file, { x: left, y: top, width: right - left, height: Math.min(bottom - top, opts.maxHeight || Infinity) });
        await hidden.evaluate(list => list.forEach(el => (el.style.visibility = '')));
    }

    /** The content column alone, from the page heading to the last card or to `until` */
    async content(file, opts = {}) {
        if (opts.url) {
            await this.open(opts.url);
        }
        await this.settle(opts);
        const box = await this.page.locator('main').first().boundingBox();
        const bottom = (await this.contentBottom(opts.until)) + 16;
        await this.save(file, { x: box.x, y: box.y, width: box.width, height: Math.min(bottom - box.y, opts.maxHeight || Infinity) });
    }
}

async function login(page, password) {
    await page.goto(`${EE_URL}/admin`, { waitUntil: 'load' });
    await page.fill('#loginUsername', 'admin');
    await page.fill('#loginPassword', password);
    await page.click('form[action="/admin/login"] button[type="submit"]');
    await page.waitForURL(url => !url.pathname.startsWith('/admin/login'), { timeout: 15000 });
}

async function openBrowser() {
    const browser = await chromium.launch({ headless: !process.env.EE_HEADED });
    const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: SCALE,
        colorScheme: 'light',
        locale: 'en-US',
        timezoneId: 'Europe/Tallinn'
    });
    // a selector that no longer matches should fail the run soon
    context.setDefaultTimeout(15000);
    const page = await context.newPage();
    return { browser, context, page, camera: new Camera(page) };
}

// Picks an account in a ui/account-picker field, whose posted value is a hidden input under `id`
async function pickAccount(page, id, account) {
    await page.fill(`#${id}-search`, account);
    const option = page.locator(`#${id}-results .ee-account-picker-option`).first();
    await option.waitFor({ state: 'visible', timeout: 10000 });
    await option.click();
    await page.waitForFunction(inputId => !!document.getElementById(inputId).value, id, { timeout: 5000 });
}

module.exports = {
    DOCS_ROOT,
    EE_REPO,
    EE_URL,
    LICENSE_CACHE,
    OUT_ROOT,
    PUBLIC_URL,
    REDIS_URL,
    SECRET,
    VIEWPORT,
    eeRequire,
    sleep,
    waitFor,
    card,
    startEmailEngine,
    apiClient,
    readStoredLicense,
    etherealAccount,
    openBrowser,
    login,
    pickAccount
};
