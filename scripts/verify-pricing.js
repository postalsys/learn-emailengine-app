#!/usr/bin/env node

'use strict';

/*
 * Live verification for region-based pricing across the three moving parts:
 * postalsys.com/region.js (the producer), emailengine.app (the price card and
 * every prose mention on the pages that state a price), and
 * learn.emailengine.app (the <Price /> parenthetical, and the Starter one that
 * <Price tier="starter" /> renders from the payload's tiers.starter block).
 *
 * Almost nothing here is hardcoded. The expected figures are derived from
 * whatever the live payload currently says, the authored fallbacks are scraped
 * from the raw HTML, the stubbed scenarios are built by mutating the live
 * payload, and the docs page list and per-page counts are scanned out of
 * docs/. That is what lets this survive a price change, run from any country,
 * and keep covering a seventh page the day one starts using <Price />.
 *
 * Because the expectations come from the working tree but the assertions run
 * against production, this is a post-deploy gate. Run it on a branch whose
 * docs are ahead of the deploy and the counts will legitimately disagree.
 *
 * The machine running this is normally in the EU, so the live currency will be
 * EUR. The USD path is covered by stubbing the route rather than by pretending
 * to be somewhere else.
 *
 * Configuration (environment variables):
 *   REGION_URL      default https://postalsys.com/region.js
 *   MARKETING_URL   default https://emailengine.app/
 *   DOCS_URL        default https://learn.emailengine.app
 *
 * Needs a downloaded Chromium in addition to the playwright devDependency:
 * npx playwright install chromium
 *
 * Example:
 *   npm run verify-pricing
 */

const fs = require('fs');
const path = require('path');

// use whichever Playwright package is resolvable (the docs repository has its own, but not always its browser)
let chromium;
let request;
try {
    ({ chromium, request } = require('playwright'));
} catch (err) {
    ({ chromium, request } = require('@playwright/test'));
}

const REGION_URL = process.env.REGION_URL || 'https://postalsys.com/region.js';
const MARKETING_URL = (process.env.MARKETING_URL || 'https://emailengine.app/').replace(/\/+$/, '') + '/';
const DOCS_URL = (process.env.DOCS_URL || 'https://learn.emailengine.app').replace(/\/+$/, '');

// The marketing pages that state a price. Each carries its own verbatim copy of
// the inline currency script, so all of them are loaded with the live payload: a
// syntax error in one copy shows up nowhere else. The failure scenarios stay on
// the landing page, which carries both span forms.
const MARKETING_PAGES = ['', 'pricing', 'nylas-alternative', 'unipile-alternative', 'aurinko-alternative'];
// The pages with the plan cards, where each figure is authored once per currency
const CARD_PAGES = ['', 'pricing'];
const marketingUrl = page => MARKETING_URL + page;

// The only hardcoded presentation detail, and it belongs here: a verifier that
// computes its expectation by calling the code under test asserts nothing. The
// point of the change is to delete this map from the two consumers, where it
// produces user-visible output and where two copies can drift. A currency the
// server starts sending that is not listed skips its symbol check rather than
// failing, so adding one is not gated on updating this script.
const SYMBOLS = { eur: '€', usd: '$' };

// Upper bound on a plausible public price. Its real home is postalsys-web,
// which withholds the whole price block when a price fails it; asserting it
// here as well is an independent check, not a second copy of the policy.
const PRICE_MAX = 20000;

const REGION_BODY_RE = /^window\.PSYS_REGION\s*=\s*(\{[\s\S]*\});\s*$/;

// Margin after the payload has demonstrably been processed. A negative
// assertion ("nothing rendered") has no event to wait for, and erring short
// here would turn a real regression into a false pass.
const SETTLE_MS = 250;

// Per-page facts that cannot be scanned out of the sources: a prose fragment
// that survives the markdown transform (used to prove the static bytes carry
// the authored sentence), how many usages sit inside table cells, and whether
// to reuse the page in the failure scenarios.
const PAGE_META = {
    '/docs': { authored: 'is priced by plan' },
    '/docs/licensing': { authored: 'Monthly or yearly subscription', sample: true, inTable: 1 },
    '/docs/email-api': { authored: 'is priced by plan and not per mailbox' },
    '/docs/getting-started/introduction': { authored: 'A license.' },
    '/docs/comparison/emailengine-vs-nylas': { authored: 'Business has no mailbox limit', sample: true, inTable: 1 },
    '/docs/comparison/emailengine-vs-unipile': { authored: 'Business has no mailbox limit', inTable: 1 }
};

// Third parties that have nothing to do with pricing. frame.js is matched
// exactly: a postalsys.com prefix would swallow region.js.
const NOISE = [
    /^https:\/\/www\.googletagmanager\.com\//,
    // Plausible, now proxied through emailengine.app. Scoped to /a/ so it cannot
    // swallow anything else served from that host.
    /^https:\/\/emailengine\.app\/a\//,
    /^https:\/\/widget\.senja\.io\//,
    /^https:\/\/fonts\.googleapis\.com\//,
    /^https:\/\/fonts\.gstatic\.com\//,
    /^https:\/\/postalsys\.com\/frame\.js$/
];

let failures = 0;
let checks = 0;

function check(name, ok, detail) {
    checks++;
    if (ok) {
        console.log(`  ok    ${name}`);
        return true;
    }
    failures++;
    console.log(`  FAIL  ${name}${detail === undefined ? '' : ` -- ${detail}`}`);
    return false;
}

function section(title) {
    console.log(`\n${title}`);
}

const countOf = (haystack, needle) => haystack.split(needle).length - 1;
const PARENTHETICAL_RE = / \(.+? per (?:year|month)\)/;

const hasEurClass = page => page.evaluate(() => document.documentElement.classList.contains('currency-eur'));

// Every price span in document order, which is the order the authored ones were
// scraped in. A map keyed by data-price would collapse the prose spans: there
// are several of them per page and they are authored with different fallback
// text ("$1,450 or €1,200", "$1,450 / €1,200", "$1,450"), so only position
// identifies one.
const marketingSpans = page =>
    page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-price]')).map(el => ({
            key: el.getAttribute('data-price'),
            text: el.textContent,
            inCard: !!el.closest('.price-card__figure'),
            visible: el.offsetParent !== null
        }))
    );

// The served bytes, before any JS ran: what a crawler, a curl, or a
// blocked-script visitor sees. Scraped rather than hardcoded so a copy change
// does not turn into a false failure.
function scrapeAuthored(html) {
    const re = /<span data-price="(usd|eur|local)">([^<]*)<\/span>/g;
    const out = [];
    let match;
    while ((match = re.exec(html)) !== null) {
        out.push({ key: match[1], text: match[2] });
    }
    return out;
}

// URL a docs source file is published at, honouring a frontmatter slug.
function urlForDoc(root, file, source) {
    const frontmatter = source.match(/^---\n([\s\S]*?)\n---/);
    const slug = frontmatter && frontmatter[1].match(/^slug:\s*(\S+)/m);
    if (slug) {
        return `/docs${slug[1] === '/' ? '' : slug[1]}`.replace(/\/+$/, '');
    }
    const rel = path
        .relative(root, file)
        .replace(/\.mdx?$/, '')
        .replace(/(^|\/)index$/, '');
    return `/docs${rel ? `/${rel}` : ''}`;
}

// Scanned rather than restated: a hardcoded page list fails by omission, so a
// seventh page picking up <Price /> would silently drop out of this gate
// without anything going red. This is the same grep CLAUDE.md rule 8 names.
function scanDocPages() {
    const root = path.join(__dirname, '..', 'docs');
    const pages = [];

    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
                continue;
            }
            if (!/\.mdx?$/.test(entry.name)) {
                continue;
            }
            const source = fs.readFileSync(full, 'utf8');
            const monthlyCount = (source.match(/<Price\s+monthly\s*\/>/g) || []).length;
            const count = (source.match(/<Price\s*\/>/g) || []).length + monthlyCount;
            // Starter call sites are written tier first, <Price tier="starter" /> or
            // <Price tier="starter" monthly />, and counted apart: their figures come
            // from another block of the payload
            const starterMonthlyCount = (source.match(/<Price\s+tier="starter"\s+monthly\s*\/>/g) || []).length;
            const starterCount = (source.match(/<Price\s+tier="starter"\s*\/>/g) || []).length + starterMonthlyCount;
            if (count || starterCount) {
                const url = urlForDoc(root, full, source);
                pages.push(Object.assign({ path: url, count, monthlyCount, starterCount, starterMonthlyCount }, PAGE_META[url]));
            }
        }
    };

    walk(root);
    return pages.sort((a, b) => a.path.localeCompare(b.path));
}

// What a consumer should be displaying for a currency: exactly the string the
// server sent, since neither consumer formats anything of its own any more.
function figureFor(payload, currency) {
    const formatted = payload && payload.formatted && payload.formatted[currency];
    return typeof formatted === 'string' && formatted ? formatted : null;
}

// The monthly counterpart, from the payload's monthly block.
const monthlyFigureFor = (payload, currency) => figureFor(payload.monthly, currency);

// The Starter block, shaped like the top level (formatted, monthly.formatted).
// postalsys.com sends it only while Starter is public.
const starterBlock = payload => (payload && payload.tiers && typeof payload.tiers === 'object' && payload.tiers.starter) || null;

// The exact parentheticals <Price /> and <Price monthly /> render.
const yearlyNeedle = (payload, currency) => ` (${figureFor(payload, currency)} per year)`;
const monthlyNeedle = (payload, currency) => ` (${figureFor(payload, currency)} per year or ${monthlyFigureFor(payload, currency)} per month)`;

// What a span must read once the payload has been applied. data-price="usd" and
// "eur" name a currency and sit in the price card, where CSS hides the other
// one; data-price="local" is the prose form and resolves to whichever currency
// the visitor got, so a sentence never runs two figures together.
const expectedFor = (payload, key) => figureFor(payload, key === 'local' ? payload.currency : key);

function parseRegionBody(body) {
    const match = body.match(REGION_BODY_RE);
    if (!match) {
        return null;
    }
    try {
        return JSON.parse(match[1]);
    } catch (err) {
        return null;
    }
}

// The payload with every formatted block replaced by the numbers it shows.
const numericFormatted = payload => {
    const numeric = block => (block && block.prices ? Object.assign({}, block, { formatted: Object.assign({}, block.prices) }) : block);
    const out = numeric(payload);
    if (payload.monthly) {
        out.monthly = numeric(payload.monthly);
    }
    if (payload.tiers && payload.tiers.starter) {
        const starter = numeric(payload.tiers.starter);
        if (starter.monthly) {
            starter.monthly = numeric(starter.monthly);
        }
        out.tiers = Object.assign({}, payload.tiers, { starter });
    }
    return out;
};

const regionScript = payload => `window.PSYS_REGION = ${JSON.stringify(payload)};`;

// The price-block contract, shared by the yearly prices and the monthly block.
function checkPriceBlock(prefix, prices, formatted) {
    for (const currency of Object.keys(prices || {})) {
        const amount = prices[currency];
        check(`${prefix}prices.${currency} is a number inside the band`, typeof amount === 'number' && amount > 0 && amount <= PRICE_MAX, String(amount));
    }

    if (formatted) {
        const priceKeys = Object.keys(prices || {})
            .sort()
            .join(',');
        const formattedKeys = Object.keys(formatted).sort().join(',');
        check(`${prefix}formatted covers exactly the same currencies as ${prefix}prices`, priceKeys === formattedKeys, `${priceKeys} vs ${formattedKeys}`);

        for (const currency of Object.keys(formatted)) {
            const text = formatted[currency];
            if (
                !check(
                    `${prefix}formatted.${currency} is a short non-empty string`,
                    typeof text === 'string' && text.length > 0 && text.length < 24,
                    JSON.stringify(text)
                )
            ) {
                continue;
            }

            if (SYMBOLS[currency]) {
                check(`${prefix}formatted.${currency} leads with its currency symbol`, text.startsWith(SYMBOLS[currency]), JSON.stringify(text));
            }

            // Catches cents leaking in (a stray 99500), a swapped symbol, or a
            // stray decimal, while tolerating thousands separators.
            if (prices) {
                const digits = Number(text.replace(/[^0-9.]/g, ''));
                check(`${prefix}formatted.${currency} matches ${prefix}prices.${currency}`, digits === prices[currency], `${text} vs ${prices[currency]}`);
            }

            // Locales other than en-US insert U+00A0 or U+202F, which are
            // invisible in review and break copy-paste and exact comparisons.
            check(`${prefix}formatted.${currency} carries no exotic whitespace`, !/[  ]/.test(text), JSON.stringify(text));
        }
    }
}

async function fetchLivePayload() {
    section('Section 1: region.js payload');

    const api = await request.newContext();
    let res;
    try {
        res = await api.get(REGION_URL);
    } catch (err) {
        check('region.js is reachable', false, err.message);
        await api.dispose();
        return null;
    }

    check('region.js returns 200', res.status() === 200, `status ${res.status()}`);
    const contentType = res.headers()['content-type'] || '';
    check('content-type is javascript', contentType.startsWith('application/javascript'), contentType);
    check('cache-control unchanged', (res.headers()['cache-control'] || '') === 'private, max-age=86400', res.headers()['cache-control']);

    const body = await res.text();
    await api.dispose();

    const payload = parseRegionBody(body);
    if (!check('body is a single PSYS_REGION assignment that parses', !!payload, JSON.stringify(body.slice(0, 200)))) {
        return null;
    }

    console.log(`        payload: ${JSON.stringify(payload)}`);

    check('currency is eur or usd', payload.currency === 'eur' || payload.currency === 'usd', payload.currency);
    check('country is a string or null', payload.country === null || typeof payload.country === 'string', String(payload.country));

    // The contract that makes old and new consumers fail closed identically.
    check('formatted never appears without prices', !payload.formatted || !!payload.prices, `prices=${!!payload.prices} formatted=${!!payload.formatted}`);
    check('prices and formatted ship together', !!payload.prices === !!payload.formatted, `prices=${!!payload.prices} formatted=${!!payload.formatted}`);

    checkPriceBlock('', payload.prices, payload.formatted);

    // The optional monthly block: the same contract one level down, and only
    // ever beside a yearly price.
    if (payload.monthly !== undefined) {
        const monthly = payload.monthly || {};
        check('monthly appears only beside yearly prices', !!payload.formatted, JSON.stringify(payload.monthly));
        check('monthly prices and formatted ship together', !!monthly.prices && !!monthly.formatted, JSON.stringify(payload.monthly));
        checkPriceBlock('monthly.', monthly.prices, monthly.formatted);
    }

    // The optional tiers block: an account cap per public tier, and for Starter
    // the same price contract as the top level, monthly nested
    if (payload.tiers !== undefined) {
        check('tiers is an object', !!payload.tiers && typeof payload.tiers === 'object', JSON.stringify(payload.tiers));
        const tiers = payload.tiers || {};
        for (const tier of Object.keys(tiers)) {
            const accounts = tiers[tier] && tiers[tier].accounts;
            check(`tiers.${tier}.accounts is a positive integer`, Number.isInteger(accounts) && accounts > 0, String(accounts));
        }
        const starter = tiers.starter;
        if (starter) {
            check('tiers.starter prices and formatted ship together', !!starter.prices === !!starter.formatted, JSON.stringify(starter));
            checkPriceBlock('tiers.starter.', starter.prices, starter.formatted);
            if (starter.monthly !== undefined) {
                const monthly = starter.monthly || {};
                check('tiers.starter.monthly appears only beside yearly prices', !!starter.formatted, JSON.stringify(starter.monthly));
                check('tiers.starter.monthly prices and formatted ship together', !!monthly.prices && !!monthly.formatted, JSON.stringify(starter.monthly));
                checkPriceBlock('tiers.starter.monthly.', monthly.prices, monthly.formatted);
            }
        }
    }
    return payload;
}

async function newPage(browser, { stub, seedCache, blockRegion } = {}) {
    // A fresh context per scenario means an empty localStorage AND an empty
    // HTTP cache, so the 24h max-age on region.js cannot mask a change.
    const context = await browser.newContext();
    await context.route(
        url => NOISE.some(pattern => pattern.test(url.href)),
        route => route.abort()
    );

    // Resolves the moment the interceptor sees the request, which is the
    // closest real signal available when the outcome under test is that
    // nothing renders. Already resolved when the live payload is in play,
    // where waitForRegionApplied is the signal instead.
    let markHandled;
    const regionHandled = new Promise(resolve => {
        markHandled = resolve;
    });

    if (blockRegion) {
        await context.route(REGION_URL, route => {
            markHandled();
            route.abort('failed');
        });
    } else if (stub !== undefined) {
        // Stateless on purpose: the <link rel="preload"> fetches region.js too,
        // and the script tag may reuse that response.
        await context.route(REGION_URL, route => {
            markHandled();
            route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: stub });
        });
    } else {
        markHandled();
    }

    const page = await context.newPage();

    if (seedCache) {
        // Stamped in the past so waitForRegionApplied can tell the seed apart
        // from the entry the live script writes.
        await page.addInitScript(
            args => {
                try {
                    window.localStorage.setItem('psysRegion', JSON.stringify({ ts: args.ts, data: args.data }));
                } catch (err) {
                    /* ignore */
                }
            },
            { ts: Date.now() - 3600e3, data: seedCache }
        );
    }

    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    return { context, page, errors, regionHandled };
}

// Both consumers write the cache from the script's onload handler, so a cache
// entry stamped after navigation began is the precise "region.js ran" signal.
// Without it every assertion can pass vacuously, because the authored bytes on
// emailengine.app already equal the live figure.
async function waitForRegionApplied(page, since) {
    await page.waitForFunction(
        stamp => {
            try {
                const raw = window.localStorage.getItem('psysRegion');
                return !!raw && JSON.parse(raw).ts >= stamp;
            } catch (err) {
                return false;
            }
        },
        since,
        { timeout: 20000 }
    );
}

async function settle(page, regionHandled, { docs = false } = {}) {
    if (docs) {
        // The script tag only exists because <Price /> mounted and subscribed,
        // so this proves the component got as far as asking for a payload. It
        // is injected on mount, so the wait is short: absence here means the
        // component is not on the page at all, which the assertions report
        // better than a long stall would.
        await page.waitForFunction(() => !!document.querySelector('script[src*="region.js"]'), { timeout: 5000 }).catch(() => {});
    }
    // Bounded: a consumer that never asks for the payload at all (the component
    // is missing, or the inline script threw) would otherwise wait forever for
    // an interception that is not coming. The assertions report that far better
    // than a hang does.
    await Promise.race([regionHandled, new Promise(resolve => setTimeout(resolve, 5000))]);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForTimeout(SETTLE_MS);
}

async function checkParentheticalCount(page, { label, needle, count }) {
    try {
        await page.waitForFunction(([want, expected]) => document.body.innerText.split(want).length - 1 === expected, [needle, count], { timeout: 15000 });
        check(label, true);
    } catch (err) {
        const text = await page.evaluate(() => document.body.innerText);
        check(label, false, `found ${countOf(text, needle)}`);
    }
}

// Every <Price /> on a page renders the yearly parenthetical; a <Price monthly />
// renders the monthly one when the payload has a monthly figure, else the yearly.
// Starter call sites render the same two forms from tiers.starter, and nothing
// when the payload has no Starter figure.
async function checkDocParentheticals(page, label, payload, currency, { count, monthlyCount = 0, starterCount = 0, starterMonthlyCount = 0 }) {
    const starter = starterBlock(payload);
    if (starterCount && figureFor(starter, currency)) {
        const starterMonthly = starterMonthlyCount > 0 && !!figureFor(starter.monthly, currency);
        const starterYearlyCount = starterMonthly ? starterCount - starterMonthlyCount : starterCount;
        await checkParentheticalCount(page, {
            label: `${label}: ${starterYearlyCount} Starter yearly parentheticals`,
            needle: yearlyNeedle(starter, currency),
            count: starterYearlyCount
        });
        if (starterMonthly) {
            await checkParentheticalCount(page, {
                label: `${label}: ${starterMonthlyCount} Starter monthly parentheticals`,
                needle: monthlyNeedle(starter, currency),
                count: starterMonthlyCount
            });
        }
    }
    const monthly = monthlyCount > 0 && !!monthlyFigureFor(payload, currency);
    const yearlyCount = monthly ? count - monthlyCount : count;
    await checkParentheticalCount(page, {
        label: `${label}: ${yearlyCount} yearly parentheticals`,
        needle: yearlyNeedle(payload, currency),
        count: yearlyCount
    });
    if (monthly) {
        await checkParentheticalCount(page, {
            label: `${label}: ${monthlyCount} monthly parentheticals`,
            needle: monthlyNeedle(payload, currency),
            count: monthlyCount
        });
    }
}

async function checkMarketingPage(browser, payload, marketingPage) {
    const url = marketingUrl(marketingPage);
    const label = `/${marketingPage}`;
    const isLanding = marketingPage === '';

    const { context, page, errors } = await newPage(browser);
    try {
        const since = Date.now();
        const response = await page.goto(url, { waitUntil: 'domcontentloaded' });

        const authored = scrapeAuthored(await response.text());
        console.log(`        ${label} authored: ${JSON.stringify(authored.map(span => `${span.key}=${span.text}`))}`);
        check(`${label} serves at least one price span`, authored.length > 0, `found ${authored.length}`);

        await waitForRegionApplied(page, since);

        // Every span the served bytes carry is still there, in the same order
        // and with the same role. Rewriting text must not add, drop or reorder.
        const spans = await marketingSpans(page);
        check(
            `${label} DOM carries the same price spans as the served HTML`,
            spans.map(span => span.key).join(',') === authored.map(span => span.key).join(','),
            `${JSON.stringify(spans.map(span => span.key))} vs ${JSON.stringify(authored.map(span => span.key))}`
        );

        for (let i = 0; i < spans.length; i++) {
            const expected = expectedFor(payload, spans[i].key);
            if (expected === null) {
                continue;
            }
            check(`${label} span ${i} (${spans[i].key}) reads ${expected}`, spans[i].text === expected, JSON.stringify(spans[i].text));
        }

        check(`${label} currency-eur matches the payload currency`, (await hasEurClass(page)) === (payload.currency === 'eur'), payload.currency);

        // The hide rule is scoped to .price-card__figure, so exactly one figure
        // shows and it must be the visitor's currency. Everything outside the
        // card is a "local" span, which resolves in JS rather than in CSS and
        // therefore has to stay visible.
        const cardSpans = spans.filter(span => span.inCard);
        const hasCards = CARD_PAGES.includes(marketingPage);
        check(`${label} has ${hasCards ? 'a price card' : 'no price card'}`, hasCards === cardSpans.length > 0, `found ${cardSpans.length} card spans`);
        if (cardSpans.length) {
            const visibleFigures = cardSpans.filter(span => span.visible);
            check(`${label} shows exactly one price-card figure`, visibleFigures.length === 1, `found ${visibleFigures.length}`);
            if (visibleFigures.length === 1) {
                check(
                    `${label} the visible figure is the visitor currency`,
                    visibleFigures[0].key === payload.currency,
                    `${visibleFigures[0].key} vs ${payload.currency}`
                );
            }
        }

        // Starter figures are spans of their own, filled from tiers.starter. Without that block
        // the authored figures stand, so there is nothing to compare
        const starter = starterBlock(payload);
        if (figureFor(starter, payload.currency)) {
            const stale = await page.evaluate(
                ([formatted, currency]) =>
                    Array.from(document.querySelectorAll('[data-tier-price]'))
                        .filter(el => {
                            const key = el.getAttribute('data-tier-price');
                            return el.textContent !== formatted[key === 'local' ? currency : key];
                        })
                        .map(el => el.textContent),
                [starter.formatted, payload.currency]
            );
            check(`${label} every Starter price is the live one`, stale.length === 0, stale.join(', '));
        }

        const prose = spans.filter(span => !span.inCard);
        check(
            `${label} every prose price stays visible`,
            prose.every(span => span.visible),
            `${prose.filter(span => !span.visible).length} hidden`
        );
        check(
            `${label} every prose price is a "local" span`,
            prose.every(span => span.key === 'local'),
            JSON.stringify(prose.map(span => span.key))
        );

        if (isLanding) {
            const cached = await page.evaluate(() => {
                try {
                    return JSON.parse(window.localStorage.getItem('psysRegion') || 'null');
                } catch (err) {
                    return null;
                }
            });
            check('the payload was cached under psysRegion', !!cached && !!cached.data, JSON.stringify(cached));
            if (cached && cached.data) {
                check('the cached copy matches the live currency', cached.data.currency === payload.currency, cached.data.currency);
                check('the cached copy carries formatted', !!cached.data.formatted, JSON.stringify(cached.data));
            }
        }

        // The deploy health check greps static markers with curl and executes
        // no JS, so this is the only thing that would catch a syntax error in
        // the inline block, in any of its copies.
        check(`${label} has no page errors`, errors.length === 0, errors.join(' | '));

        return authored;
    } finally {
        await context.close();
    }
}

async function checkMarketing(browser, payload) {
    section('Section 2: emailengine.app with the live payload');

    let landingAuthored = [];
    for (const marketingPage of MARKETING_PAGES) {
        const authored = await checkMarketingPage(browser, payload, marketingPage);
        if (marketingPage === '') {
            landingAuthored = authored;
        }
    }

    // The failure scenarios run on the landing page only, so that is the copy
    // they need the authored fallbacks for.
    return landingAuthored;
}

async function checkDocs(browser, payload, docPages) {
    section('Section 3: learn.emailengine.app with the live payload');

    const figure = figureFor(payload, payload.currency);
    // A prefix both parenthetical forms start with, for the table-cell count.
    const needle = ` (${figure} per year`;

    for (const entry of docPages) {
        const { path: docPath, authored, inTable } = entry;
        const { context, page, errors } = await newPage(browser);
        try {
            const response = await page.goto(`${DOCS_URL}${docPath}`, { waitUntil: 'domcontentloaded' });

            // The SSR and Algolia guard, read from the same navigation: the
            // static bytes must carry the authored sentence and no figure.
            const html = await response.text();
            check(
                `${docPath} static HTML carries no figure`,
                countOf(html, figure) === 0 && countOf(html, 'per year)') === 0 && countOf(html, 'per month)') === 0
            );
            if (authored) {
                check(`${docPath} static HTML carries the authored text`, html.includes(authored), authored);
            }

            await checkDocParentheticals(page, docPath, payload, payload.currency, entry);

            if (inTable) {
                const found = await page.evaluate(
                    want => Array.from(document.querySelectorAll('table td, table th')).filter(cell => cell.innerText.includes(want)).length,
                    needle
                );
                check(`${docPath} renders ${inTable} of them inside table cells`, found === inTable, `found ${found}`);
            }

            check(`${docPath} has no page errors`, errors.length === 0, errors.join(' | '));
        } finally {
            await context.close();
        }
    }
}

async function checkFailurePaths(browser, payload, authored, docPages) {
    const liveFigure = figureFor(payload, payload.currency);
    const sample = docPages.filter(entry => entry.sample);

    const expectAuthoredMarketing = async page => {
        const spans = await marketingSpans(page);
        const same = spans.length === authored.length && spans.every((span, i) => span.key === authored[i].key && span.text === authored[i].text);
        check(
            'every marketing price span keeps its authored value',
            same,
            `${JSON.stringify(spans.map(span => span.text))} vs ${JSON.stringify(authored.map(span => span.text))}`
        );
    };

    const expectNoDocFigure = async (page, docPath) => {
        const text = await page.evaluate(() => document.body.innerText);
        check(`${docPath} renders no price parenthetical`, !PARENTHETICAL_RE.test(text), (text.match(PARENTHETICAL_RE) || [])[0]);
    };

    // Everything that must degrade to the authored bytes. Same shape, so it is
    // one table: a broken payload, a page, and the assertion that nothing
    // changed. `extra` covers the one or two things unique to a scenario.
    const degraded = [
        {
            label: 'region.js blocked',
            options: { blockRegion: true },
            extra: async page => {
                check('currency-eur is not set without a payload', (await hasEurClass(page)) === false);
                const cached = await page.evaluate(() => window.localStorage.getItem('psysRegion'));
                check('nothing is cached when the script fails', cached === null, String(cached));
            }
        },
        {
            // The exact shape the server emits when a price fails the band.
            label: 'band-failed payload (no prices, no formatted)',
            options: { stub: regionScript({ country: payload.country, currency: payload.currency }) },
            extra: async page => {
                // Deliberate ordering: the currency verdict is applied outside
                // the price guard, so emphasis survives a missing price half.
                check('currency-eur still follows the payload', (await hasEurClass(page)) === (payload.currency === 'eur'));
            }
        },
        { label: 'payload is not an object', options: { stub: 'window.PSYS_REGION = "nope";' } },
        {
            label: 'payload is unparseable javascript',
            options: { stub: 'window.PSYS_REGION = {' },
            // The stub is a deliberate syntax error, so the browser reporting one
            // is the scenario working. What matters is that the consumers survive
            // a script that never defined PSYS_REGION.
            allowPageErrors: true
        }
    ];

    degraded.push(
        {
            // Without the typeof guard in the consumers this renders
            // " (1450 per year)": a currency-less number in a price
            // sentence. The highest-value single assertion here.
            label: 'formatted values are numbers, not strings',
            options: {
                // Every formatted block is broken, the Starter one included, or
                // a valid Starter block would rightly still render its price.
                stub: regionScript(numericFormatted(payload))
            }
        },
        {
            // The transition case: a cache written before the change, with
            // no network to correct it.
            label: 'stale old-shape cache, offline',
            options: { blockRegion: true, seedCache: { country: payload.country, currency: payload.currency, prices: payload.prices } },
            extra: async page => {
                check('the cached currency verdict still applies', (await hasEurClass(page)) === (payload.currency === 'eur'));
            }
        }
    );

    for (const { label, options, extra, allowPageErrors } of degraded) {
        section(`Scenario: ${label}`);

        const marketing = await newPage(browser, options);
        try {
            await marketing.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
            await settle(marketing.page, marketing.regionHandled);
            await expectAuthoredMarketing(marketing.page);
            if (extra) {
                await extra(marketing.page);
            }
            if (!allowPageErrors) {
                check('no page errors', marketing.errors.length === 0, marketing.errors.join(' | '));
            }
        } finally {
            await marketing.context.close();
        }

        for (const { path: docPath } of sample) {
            const docs = await newPage(browser, options);
            try {
                await docs.page.goto(`${DOCS_URL}${docPath}`, { waitUntil: 'domcontentloaded' });
                await settle(docs.page, docs.regionHandled, { docs: true });
                await expectNoDocFigure(docs.page, docPath);
                if (!allowPageErrors) {
                    check(`${docPath} has no page errors`, docs.errors.length === 0, docs.errors.join(' | '));
                }
            } finally {
                await docs.context.close();
            }
        }
    }

    // The non-EU path, which cannot be reached by originating traffic from
    // here, so it is stubbed instead.
    const usdPayload = Object.assign({}, payload, { country: 'US', currency: 'usd' });
    const usdFigure = figureFor(usdPayload, 'usd');

    section('Scenario: US visitor');
    const usd = await newPage(browser, { stub: regionScript(usdPayload) });
    try {
        const since = Date.now();
        await usd.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
        // The authored usd value already equals the live one, so without this
        // wait the span assertion would pass whether the stub ran or not.
        await waitForRegionApplied(usd.page, since);
        const spans = await marketingSpans(usd.page);
        // Both forms resolve to USD here: the named spans because usd is one of
        // them, the prose spans because usd is now the visitor's currency.
        check(
            'every span reads the usd figure',
            spans.filter(span => span.key !== 'eur').every(span => span.text === usdFigure),
            JSON.stringify(spans.map(span => span.text))
        );
        check('currency-eur is not set for a US visitor', (await hasEurClass(usd.page)) === false);
        const visible = await usd.page.locator('.price-card__figure [data-price]:visible').first().getAttribute('data-price');
        check('the visible price-card figure is usd', visible === 'usd', String(visible));
    } finally {
        await usd.context.close();
    }

    for (const entry of sample) {
        const docPath = entry.path;
        section(`Scenario: US visitor on ${docPath}`);
        const docs = await newPage(browser, { stub: regionScript(usdPayload) });
        try {
            await docs.page.goto(`${DOCS_URL}${docPath}`, { waitUntil: 'domcontentloaded' });
            await checkDocParentheticals(docs.page, `${docPath} in usd`, usdPayload, 'usd', entry);
        } finally {
            await docs.context.close();
        }
    }

    // A stale cache from before the change, with the network available. Seeded
    // with the opposite currency so "corrects itself" is an observable state
    // change rather than a value that was already right.
    section('Scenario: stale old-shape cache, online');
    const stale = await newPage(browser, {
        seedCache: { country: payload.country, currency: payload.currency === 'eur' ? 'usd' : 'eur', prices: payload.prices }
    });
    try {
        const since = Date.now();
        await stale.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
        await waitForRegionApplied(stale.page, since);
        const spans = await marketingSpans(stale.page);
        const corrected = spans.filter(span => span.key === payload.currency || span.key === 'local');
        check(
            'the page corrects itself to the live figure',
            corrected.length > 0 && corrected.every(span => span.text === liveFigure),
            JSON.stringify(corrected.map(span => span.text))
        );
        check('the stale currency verdict is overwritten', (await hasEurClass(stale.page)) === (payload.currency === 'eur'));
        check('no page errors', stale.errors.length === 0, stale.errors.join(' | '));
    } finally {
        await stale.context.close();
    }

    // A cached numeric price that disagrees with the live one must be
    // unreachable, which is the whole point of the change.
    section('Scenario: poisoned old-shape cache');
    const poisoned = await newPage(browser, {
        seedCache: {
            country: payload.country,
            currency: payload.currency,
            prices: Object.keys(payload.prices).reduce((acc, cur) => Object.assign(acc, { [cur]: 1495 }), {})
        }
    });
    try {
        await poisoned.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
        await settle(poisoned.page, poisoned.regionHandled);
        const html = await poisoned.page.evaluate(() => document.documentElement.innerHTML);
        check('the cached numeric price never reaches the DOM', !html.includes('1495'));
    } finally {
        await poisoned.context.close();
    }

    // The deliberate asymmetry between the two consumers: the marketing page
    // needs both currencies before it rewrites anything, the docs page needs
    // only its own. Pinned so nobody harmonises it later.
    section('Scenario: formatted carries only one currency');
    const oneCurrencyPayload = { country: 'US', currency: 'usd', prices: payload.prices, formatted: { usd: figureFor(payload, 'usd') } };
    const oneCurrency = regionScript(oneCurrencyPayload);

    const partialMarketing = await newPage(browser, { stub: oneCurrency });
    try {
        await partialMarketing.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
        await settle(partialMarketing.page, partialMarketing.regionHandled);
        await expectAuthoredMarketing(partialMarketing.page);
        check('no page errors', partialMarketing.errors.length === 0, partialMarketing.errors.join(' | '));
    } finally {
        await partialMarketing.context.close();
    }

    const partialDocs = await newPage(browser, { stub: oneCurrency });
    try {
        const entry = sample[0];
        await partialDocs.page.goto(`${DOCS_URL}${entry.path}`, { waitUntil: 'domcontentloaded' });
        await checkDocParentheticals(partialDocs.page, `${entry.path} still renders its own currency`, oneCurrencyPayload, 'usd', entry);
    } finally {
        await partialDocs.context.close();
    }

    await checkMonthly(browser, payload, docPages, sample);
    await checkStarter(browser, payload, docPages);
}

// Starter prices. Two stubs: a Starter block with figures no other price has,
// so the Starter parentheticals are observable, and a payload without tiers, on
// which a Starter call site renders nothing and only the Business ones remain.
async function checkStarter(browser, payload, docPages) {
    const pages = docPages.filter(entry => entry.starterCount > 0);
    if (!pages.length) {
        return;
    }
    const withStarter = Object.assign({}, payload, {
        country: 'US',
        currency: 'usd',
        tiers: {
            starter: {
                accounts: 25,
                prices: { usd: 491, eur: 451 },
                formatted: { usd: '$491', eur: '\u20ac451' },
                monthly: { prices: { usd: 51, eur: 46 }, formatted: { usd: '$51', eur: '\u20ac46' } }
            }
        }
    });
    const withoutStarter = Object.assign({}, payload, { country: 'US', currency: 'usd' });
    delete withoutStarter.tiers;

    section('Scenario: docs with a Starter block');
    for (const entry of pages) {
        const docs = await newPage(browser, { stub: regionScript(withStarter) });
        try {
            await docs.page.goto(`${DOCS_URL}${entry.path}`, { waitUntil: 'domcontentloaded' });
            await checkDocParentheticals(docs.page, `${entry.path} with a Starter block`, withStarter, 'usd', entry);
        } finally {
            await docs.context.close();
        }
    }

    section('Scenario: docs without a tiers block');
    for (const entry of pages) {
        const docs = await newPage(browser, { stub: regionScript(withoutStarter) });
        try {
            await docs.page.goto(`${DOCS_URL}${entry.path}`, { waitUntil: 'domcontentloaded' });
            await checkDocParentheticals(docs.page, `${entry.path} without tiers`, withoutStarter, 'usd', entry);
            const text = await docs.page.evaluate(() => document.body.innerText);
            const all = (text.match(new RegExp(PARENTHETICAL_RE.source, 'g')) || []).length;
            check(`${entry.path} renders only its ${entry.count} Business parentheticals`, all === entry.count, `found ${all}`);
        } finally {
            await docs.context.close();
        }
    }
}

// Monthly prices. The live payload carries them since monthly plans launched,
// so two stubs cover what the live run cannot: a monthly block with figures
// different from the authored ones (the refresh is observable), and a payload
// without one (the authored figures must stand). The docs name the monthly
// price only where a call site opts in with <Price monthly />.
async function checkMonthly(browser, payload, docPages, sample) {
    const withMonthly = Object.assign({}, payload, {
        country: 'US',
        currency: 'usd',
        monthly: { prices: { usd: 171, eur: 141 }, formatted: { usd: '$171', eur: '\u20ac141' } }
    });
    const withoutMonthly = Object.assign({}, payload, { country: 'US', currency: 'usd' });
    delete withoutMonthly.monthly;

    const monthlySpans = page =>
        page.evaluate(() => Array.from(document.querySelectorAll('[data-price-monthly]')).map(el => [el.getAttribute('data-price-monthly'), el.textContent]));

    section('Scenario: payload with a monthly block');
    const marketing = await newPage(browser, { stub: regionScript(withMonthly) });
    try {
        const response = await marketing.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
        const authored = Array.from((await response.text()).matchAll(/data-price-monthly="(\w+)">([^<]*)</g)).map(m => [m[1], m[2]]);
        check('marketing serves authored monthly spans', authored.length > 0 && authored.every(([, text]) => text.length > 0), JSON.stringify(authored));
        await settle(marketing.page, marketing.regionHandled);
        const figures = await monthlySpans(marketing.page);
        check(
            'marketing monthly spans carry the monthly figures',
            figures.length === authored.length && figures.every(([key, text]) => text === monthlyFigureFor(withMonthly, key === 'local' ? 'usd' : key)),
            JSON.stringify(figures)
        );
        check('no page errors', marketing.errors.length === 0, marketing.errors.join(' | '));

        section('Scenario: payload without a monthly block');
        const plain = await newPage(browser, { stub: regionScript(withoutMonthly) });
        try {
            await plain.page.goto(MARKETING_URL, { waitUntil: 'domcontentloaded' });
            await settle(plain.page, plain.regionHandled);
            const kept = await monthlySpans(plain.page);
            check('marketing keeps the authored monthly figures', JSON.stringify(kept) === JSON.stringify(authored), JSON.stringify(kept));
        } finally {
            await plain.context.close();
        }
    } finally {
        await marketing.context.close();
    }

    // <Price /> stays yearly whatever the payload says; <Price monthly /> names
    // both, and falls back to the yearly form without a monthly block.
    const optedIn = docPages.filter(entry => entry.monthlyCount > 0);
    const pages = optedIn.length ? optedIn.concat(sample.filter(entry => !entry.monthlyCount).slice(0, 1)) : [sample[0]];
    for (const [label, stub] of [
        ['with a monthly block', withMonthly],
        ['without a monthly block', withoutMonthly]
    ]) {
        section(`Scenario: docs ${label}`);
        for (const entry of pages) {
            const docs = await newPage(browser, { stub: regionScript(stub) });
            try {
                await docs.page.goto(`${DOCS_URL}${entry.path}`, { waitUntil: 'domcontentloaded' });
                await checkDocParentheticals(docs.page, `${entry.path} ${label}`, stub, 'usd', entry);
            } finally {
                await docs.context.close();
            }
        }
    }
}

async function main() {
    console.log(`region:    ${REGION_URL}`);
    console.log(`marketing: ${MARKETING_URL}`);
    console.log(`docs:      ${DOCS_URL}`);

    const docPages = scanDocPages();
    console.log(
        `docs pages using <Price />: ${docPages.map(entry => `${entry.path} (${entry.count}${entry.starterCount ? `, Starter ${entry.starterCount}` : ''})`).join(', ')}`
    );

    const payload = await fetchLivePayload();
    if (!payload) {
        console.log('\nCannot continue without a parseable payload.');
        process.exitCode = 1;
        return;
    }

    if (!payload.prices) {
        console.log('\nThe live payload carries no prices, so there is nothing for the consumers to render.');
        console.log('That is a legitimate server state, but it makes the rest of this script meaningless.');
        process.exitCode = 1;
        return;
    }

    const browser = await chromium.launch();
    try {
        const authored = await checkMarketing(browser, payload);
        await checkDocs(browser, payload, docPages);
        await checkFailurePaths(browser, payload, authored, docPages);
    } finally {
        await browser.close();
    }

    console.log(`\n${checks - failures}/${checks} checks passed`);
    if (failures) {
        console.log(`${failures} FAILED`);
        process.exitCode = 1;
    }
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
