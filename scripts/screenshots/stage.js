'use strict';

/*
 * The demo data the screenshots show: a trial license, connected mailboxes with some mail in them,
 * a calendar server with events, contacts and tasks.
 *
 * The mailboxes are disposable accounts at https://ethereal.email. Their random addresses are
 * replaced with the example.com address of the persona right before each shot (camera.replacements).
 */

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { eeRequire, etherealAccount, readStoredLicense, sleep, waitFor, LICENSE_CACHE, PUBLIC_URL } = require('./lib');

const ACCOUNTS = {
    main: { account: 'jane-doe', name: 'Jane Doe', email: 'jane.doe@example.com' },
    support: { account: 'support-inbox', name: 'Support inbox', email: 'support@example.com' },
    sales: { account: 'sales-inbox', name: 'Sales inbox', email: 'sales@example.com' }
};

// An account whose password is wrong, so the lists have something that needs attention
const FAILING = { account: 'newsletter', name: 'Newsletter', email: 'newsletter@example.com' };

const THREAD_SUBJECT = 'Deploy window for the payments release';
const ORIGINAL_ID = '<deploy-window-original@example.net>';

const ORIGINAL_HTML = `<div dir="ltr"><p>Hi Jane,</p>
<p>We need to pick a deploy window for the payments release. The migration locks the ledger tables for about ten minutes, so it has to happen outside business hours.</p>
<p>Monday morning at 09:00 would give us the whole day to watch it. Tuesday works too, but then we are into the reporting run.</p>
<p>Thanks,<br>Bob</p></div>`;

// The markup Gmail gives a reply: the new text in one container, the quoted thread in a sibling
// div.gmail_quote. Web-safe HTML folds that second part behind a control
const REPLY_HTML = `<div dir="ltr"><p>Monday at 09:00 works for me. I will be online from 08:30 to watch the migration.</p>
<p>Thanks,<br>Jane</p></div><br>
<div class="gmail_quote"><div dir="ltr" class="gmail_attr">On Mon, 14 Dec 2026 at 10:12, Bob Meyer &lt;<a href="mailto:bob.meyer@example.net">bob.meyer@example.net</a>&gt; wrote:<br></div>
<blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">${ORIGINAL_HTML}</blockquote></div>`;

const MAIL = [
    { from: 'Priya Raman <priya@example.net>', subject: 'Sprint 42 notes', text: 'Notes from this morning are in the shared drive. Nothing blocking.' },
    { from: 'Accounts <accounts@example.net>', subject: 'Invoice 4432', text: 'Please find invoice 4432 for the November retainer attached to this thread.' },
    { from: 'Office <office@example.net>', subject: 'Coffee machine is fixed', text: 'The machine on the second floor works again. Please rinse the tray.' },
    { from: 'Bob Meyer <bob.meyer@example.net>', subject: THREAD_SUBJECT, messageId: ORIGINAL_ID, html: ORIGINAL_HTML, text: 'We need to pick a deploy window.' },
    {
        from: 'Jane Doe <jane.doe@example.com>',
        to: 'Bob Meyer <bob.meyer@example.net>',
        subject: `Re: ${THREAD_SUBJECT}`,
        messageId: '<deploy-window-reply@example.net>',
        inReplyTo: ORIGINAL_ID,
        references: ORIGINAL_ID,
        html: REPLY_HTML,
        text: 'Monday at 09:00 works for me.'
    }
];

/** Licenses the instance: with the trial an earlier run started if it still works, or a new one */
async function startTrial(page, camera, api) {
    if (fs.existsSync(LICENSE_CACHE)) {
        try {
            await api('POST', '/license', { license: fs.readFileSync(LICENSE_CACHE, 'utf8') });
            console.log(`Using the trial license in ${LICENSE_CACHE}`);
            return;
        } catch (err) {
            console.log(`The trial license in ${LICENSE_CACHE} no longer works: ${err.message}`);
        }
    }
    await camera.open('/admin');
    const result = await page.evaluate(() => window.uiPostJson('/admin/config/license/trial'));
    if (!result.success) {
        throw new Error(`The trial did not start: ${result.error}. The number of trials per machine is limited`);
    }
    fs.mkdirSync(path.dirname(LICENSE_CACHE), { recursive: true });
    fs.writeFileSync(LICENSE_CACHE, await readStoredLicense());
    // shows and drops the "Trial activated" message
    await camera.open('/admin');
    console.log('Started a trial');
}

async function buildRaw(message) {
    const MailComposer = eeRequire('nodemailer/lib/mail-composer');
    return (await new MailComposer(message).compile().build()).toString('base64');
}

async function registerMailboxes(api, camera) {
    const mailboxes = {};
    await Promise.all(
        Object.entries(ACCOUNTS).map(async ([key, persona]) => {
            const box = await etherealAccount();
            mailboxes[key] = box;
            const auth = { user: box.user, pass: box.pass };
            await api('POST', '/account', {
                ...persona,
                imap: { host: box.imap.host, port: box.imap.port, secure: box.imap.secure, auth },
                smtp: { host: box.smtp.host, port: box.smtp.port, secure: box.smtp.secure, auth }
            });
            camera.replacements.push([box.user, persona.email]);
        })
    );
    // the prepared token that staged the data is listed under the name the test suite gave it
    camera.replacements.push(['test token', 'Provisioning service'], ['imap.ethereal.email', 'imap.example.com'], ['smtp.ethereal.email', 'smtp.example.com'], ['(ethereal.email)', '(example.com)']);

    await Promise.all(
        Object.values(ACCOUNTS).map(({ account }) => waitFor(`${account} to connect`, async () => (await api('GET', `/account/${account}`)).state === 'connected'))
    );
    console.log('The mailboxes are connected');
    return mailboxes;
}

/** Adds the account that cannot sign in, and a message it failed to send. Does nothing the second time */
async function addFailingAccount({ api, camera, mailboxes }) {
    if (mailboxes.failing) {
        return;
    }
    const { imap, smtp, user } = mailboxes.main;
    const auth = { user: user.replace('@', '-x@'), pass: 'wrong' };
    mailboxes.failing = auth;
    camera.replacements.push([auth.user, FAILING.email]);
    await api('POST', '/account', {
        ...FAILING,
        imap: { host: imap.host, port: imap.port, secure: imap.secure, auth },
        smtp: { host: smtp.host, port: smtp.port, secure: smtp.secure, auth }
    });
    await waitFor('the failing account to fail', async () => (await api('GET', `/account/${FAILING.account}`)).state === 'authenticationError');
    await api('POST', `/account/${FAILING.account}/submit`, {
        to: [{ name: 'Grace Hopper', address: 'grace@example.net' }],
        subject: 'December newsletter',
        html: '<p>What is new this month.</p>',
        deliveryAttempts: 1
    });
    await waitFor('the message to fail', async () => {
        const res = await api('GET', '/webhooks/failed');
        return JSON.stringify(res).includes('messageFailed');
    });
}

/**
 * The receiver of the default webhook, so the dashboard counts deliveries. It answers messageFailed
 * with an error, which gives the queue a failed delivery to show
 */
async function startReceiver(api, camera) {
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', chunk => (body += chunk));
        req.on('end', () => {
            res.statusCode = body.includes('"event":"messageFailed"') ? 500 : 200;
            res.end();
        });
    });
    await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
    const url = `http://127.0.0.1:${server.address().port}`;
    camera.replacements.push([url, 'https://app.example.com/webhooks/emailengine'], [new URL(url).host, 'app.example.com']);
    await api('POST', '/settings', { webhooksEnabled: true, webhooks: url, webhookEvents: ['*'], webhooksDeliveryAttempts: 1 });
    return () => server.close();
}

async function fillMailbox(api) {
    // one after another, so the list order is the order above
    for (const message of MAIL) {
        await api('POST', `/account/${ACCOUNTS.main.account}/message`, {
            path: 'INBOX',
            raw: await buildRaw({ to: 'Jane Doe <jane.doe@example.com>', ...message })
        });
    }
    await waitFor('the uploaded messages', async () => {
        const list = await api('GET', `/account/${ACCOUNTS.main.account}/messages?path=INBOX&pageSize=20`);
        return list.total >= MAIL.length;
    });
}

// Sends mail for the dashboard counters, and leaves one message scheduled
async function sendMail(api) {
    const submit = (account, data) => api('POST', `/account/${account}/submit`, data);
    const customers = ['ada@example.com', 'grace@example.net', 'katherine@example.org'];
    await Promise.all(
        customers.flatMap(address => [
            submit(ACCOUNTS.support.account, { to: [{ address }], subject: 'Your ticket has a new reply', text: 'We have an update on your ticket.' }),
            submit(ACCOUNTS.sales.account, { to: [{ address }], subject: 'Your quote', text: 'The quote you asked for is attached.' })
        ])
    );
    await submit(ACCOUNTS.main.account, {
        to: [{ name: 'Ada Lovelace', address: 'ada@example.com' }],
        subject: 'Quarterly summary',
        html: '<p>The summary for the quarter is ready.</p>',
        sendAt: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString()
    });
    await sleep(6000);
}

/** A local CalDAV and CardDAV server (Radicale). Returns null when Python has no radicale module */
async function startDav() {
    const python = process.env.EE_PYTHON || 'python3';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-screenshots-dav-'));
    const port = Number(process.env.EE_DAV_PORT) || 5239;
    const users = path.join(dir, 'users');
    fs.writeFileSync(users, 'jane:demo\n');
    // Python's HTTP server looks up the name of its own address when it starts, which takes over 30
    // seconds on a Mac without reverse DNS for 127.0.0.1
    const start = 'import socket; socket.getfqdn = lambda name="": name; from radicale.__main__ import run; run()';
    const logFile = path.join(dir, 'log');
    const log = fs.openSync(logFile, 'w');
    const child = spawn(
        python,
        ['-c', start, '--server-hosts', `127.0.0.1:${port}`, '--auth-type', 'htpasswd', '--auth-htpasswd-filename', users,
            '--auth-htpasswd-encryption', 'plain', '--storage-filesystem-folder', path.join(dir, 'data')],
        { stdio: ['ignore', log, log] }
    );
    const stop = () => {
        child.kill();
        fs.rmSync(dir, { recursive: true, force: true });
    };
    const url = `http://127.0.0.1:${port}/jane/`;
    const authorization = `Basic ${Buffer.from('jane:demo').toString('base64')}`;
    try {
        await waitFor(
            'Radicale to start',
            async () => {
                if (child.exitCode !== null) {
                    throw new Error(`Radicale did not start. Install it (pip install radicale), or set EE_PYTHON to a Python that has it`);
                }
                return fetch(url, { headers: { authorization } }).then(() => true, () => false);
            },
            { interval: 300, timeout: 30000 }
        );
        const collection = (name, type, components, color) => {
            const comp = components.map(c => `<C:comp name="${c}"/>`).join('');
            const isBook = type === 'addressbook';
            return fetch(`${url}${name.toLowerCase()}/`, {
                method: 'MKCOL',
                headers: { authorization, 'Content-Type': 'application/xml' },
                body: `<?xml version="1.0"?><mkcol xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:R="urn:ietf:params:xml:ns:carddav" xmlns:I="http://apple.com/ns/ical/"><set><prop><resourcetype><collection/>${
                    isBook ? '<R:addressbook/>' : '<C:calendar/>'
                }</resourcetype><displayname>${name}</displayname>${isBook ? '' : `<C:supported-calendar-component-set>${comp}</C:supported-calendar-component-set><I:calendar-color>${color}</I:calendar-color>`}</prop></set></mkcol>`
            }).then(res => {
                if (!res.ok) {
                    throw new Error(`MKCOL ${name}: HTTP ${res.status}`);
                }
            });
        };
        await collection('Personal', 'calendar', ['VEVENT'], '#e5484d');
        await collection('Work', 'calendar', ['VEVENT'], '#4b5cc4');
        await collection('Tasks', 'calendar', ['VTODO'], '#30a46c');
        await collection('Contacts', 'addressbook', []);
    } catch (err) {
        console.error(fs.readFileSync(logFile, 'utf8'));
        stop();
        throw err;
    }
    return { url, user: 'jane', pass: 'demo', stop };
}

async function fillCalendar(api, dav) {
    const base = `/account/${ACCOUNTS.main.account}`;
    await api('PUT', base, {
        calendarSync: true,
        contactSync: true,
        taskSync: true,
        dav: { caldavUrl: dav.url, carddavUrl: dav.url, auth: { user: dav.user, pass: dav.pass } }
    });
    const { calendars } = await api('GET', `${base}/calendars`);
    const byName = name => calendars.find(entry => entry.name === name).id;
    // from tomorrow on, so the agenda shows them whatever day this runs
    const day = offset => new Date(Date.now() + offset * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const at = (offset, time) => ({ dateTime: `${day(offset)}T${time}:00`, timeZone: 'Europe/Tallinn' });

    const events = [
        ['Work', 'Product roadmap planning', 1, '10:00', '11:30', {
            location: 'Meeting room 2',
            description: 'Agree on the Q1 priorities and owners.',
            attendees: [{ address: 'ada@example.com', name: 'Ada Lovelace' }, { address: 'grace@example.com', name: 'Grace Hopper' }]
        }],
        ['Work', 'Customer onboarding call', 2, '15:00', '15:45', {}],
        ['Personal', 'Dentist', 3, '09:00', '09:30', {}],
        ['Personal', 'Lunch with Grace', 3, '12:30', '13:30', {}],
        ['Work', 'Release retrospective', 4, '14:00', '15:00', { location: 'Meeting room 1' }]
    ];
    let first;
    for (const [calendar, title, offset, start, end, extra] of events) {
        const created = await api('POST', `${base}/calendar/${byName(calendar)}/event`, { title, start: at(offset, start), end: at(offset, end), ...extra });
        first = first || { calendar: byName(calendar), event: created.id || created.uid };
    }

    const { addressBooks } = await api('GET', `${base}/addressbooks`);
    for (const contact of [
        { name: { given: 'Ada', family: 'Lovelace' }, emails: [{ address: 'ada@example.com' }], phones: [{ number: '+372 555 0101' }], organization: { name: 'Analytical Engines' } },
        { name: { given: 'Alan', family: 'Turing' }, emails: [{ address: 'alan@example.com', type: 'work' }], organization: { name: 'Bletchley Park' } },
        { name: { given: 'Grace', family: 'Hopper' }, emails: [{ address: 'grace@example.com' }], phones: [{ number: '+372 555 0102' }], organization: { name: 'Navy' } },
        { name: { given: 'Katherine', family: 'Johnson' }, emails: [{ address: 'katherine@example.com' }], organization: { name: 'Langley' } }
    ]) {
        await api('POST', `${base}/addressbook/${addressBooks[0].id}/contact`, contact);
    }

    const { taskLists } = await api('GET', `${base}/tasklists`);
    for (const task of [
        { title: 'Send the Q4 invoice to Acme', due: { date: day(2) }, priority: 'high' },
        { title: 'Renew the TLS certificate', due: { date: day(5) } },
        { title: 'Review the security audit findings', due: { date: day(8) }, notes: 'Findings are in the shared drive.' },
        { title: 'Book flights for the January offsite' }
    ]) {
        await api('POST', `${base}/tasklist/${taskLists[0].id}/task`, task);
    }
    console.log('Calendars, contacts and tasks are in place');
    return first;
}

module.exports = { ACCOUNTS, FAILING, THREAD_SUBJECT, PUBLIC_URL, startTrial, registerMailboxes, addFailingAccount, startReceiver, fillMailbox, sendMail, startDav, fillCalendar };
