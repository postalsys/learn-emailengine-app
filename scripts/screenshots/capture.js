#!/usr/bin/env node

'use strict';

/*
 * Captures every EmailEngine screenshot of the documentation (static/img/screenshots and
 * static/img/oauth2-setup, except the subfolders showing other products' consoles).
 *
 * Boots a throwaway EmailEngine from a source checkout, fills it with demo data, photographs it and
 * stops it again. Nothing has to run beforehand except Redis:
 *
 *   node scripts/screenshots/capture.js                    # everything
 *   node scripts/screenshots/capture.js webhooks mcp       # some groups, see groups/
 *
 * The published images come from a Mac, whose fonts render better, through the "Capture screenshots"
 * workflow (.github/workflows/screenshots.yml). A local run is for working on this script.
 *
 * Needs: an EmailEngine checkout with its dependencies and Playwright's Chromium installed, Python 3
 * for the console group, a Python with the radicale module for the calendars group, and network
 * access (test mailboxes from https://ethereal.email, and the trial license).
 *
 * Environment variables, all optional:
 *   EE_REPO       EmailEngine checkout (default ../emailengine)
 *   EE_REDIS_URL  Redis database to use. It is FLUSHED, unless it holds data of something else
 *                 (default redis://127.0.0.1:6379/15)
 *   EE_PORT       Port of the instance (default 7012)
 *   EE_OUT_DIR    Where to write, in place of static/img
 *   EE_PYTHON     Python that has the radicale module (default python3)
 *   EE_HEADED     Set to 1 to watch the browser
 */

const os = require('os');

const { apiClient, login, openBrowser, sleep, startEmailEngine } = require('./lib');
const stage = require('./stage');

// first-run comes first: it needs the instance as it is before any of the demo data. console comes
// last: it moves accounts away and imports them again
const GROUPS = ['accounts', 'oauth-apps', 'webhooks', 'configuration', 'sending', 'calendars', 'mcp', 'console'];

async function main() {
    const asked = process.argv.slice(2);
    const unknown = asked.filter(name => ![...GROUPS, 'first-run'].includes(name));
    if (unknown.length) {
        throw new Error(`Unknown group ${unknown.join(', ')}. The groups are first-run, ${GROUPS.join(', ')}`);
    }
    const wanted = name => !asked.length || asked.includes(name);

    const cleanup = [];
    try {
        const instance = await startEmailEngine();
        cleanup.push(instance.stop);
        const { browser, page, camera } = await openBrowser();
        cleanup.push(() => browser.close());
        const api = apiClient(instance.token);
        await login(page, instance.password);

        // the license page names the machine the trial was started on
        camera.replacements.push([os.hostname(), 'emailengine']);

        const context = { page, camera, api, sleep };
        if (wanted('first-run')) {
            await require('./groups/first-run')(context);
        } else {
            await stage.startTrial(page, camera, api);
            await api('POST', '/settings', { serviceUrl: stage.PUBLIC_URL });
        }
        // a trial license turns error reporting on, with a notice about it on the Logging page
        await api('POST', '/settings', { sentryEnabled: false });
        if (GROUPS.some(wanted)) {
            cleanup.push(await stage.startReceiver(api, camera));
            context.mailboxes = await stage.registerMailboxes(api, camera);
            await stage.fillMailbox(api);
            await stage.sendMail(api);
        }
        if (wanted('calendars')) {
            const dav = await stage.startDav();
            cleanup.push(dav.stop);
            context.dav = dav;
            context.event = await stage.fillCalendar(api, dav);
        }
        for (const name of GROUPS.filter(wanted)) {
            console.log(`\n${name}`);
            await require(`./groups/${name}`)(context);
        }
        console.log(`\n${camera.saved.length} screenshots written`);
    } finally {
        for (const stop of cleanup.reverse()) {
            await stop();
        }
    }
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
