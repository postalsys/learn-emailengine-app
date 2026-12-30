'use strict';

/* The console, the control panel that `emailengine console` opens in the terminal */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const { EE_REPO, REDIS_URL, SECRET, eeRequire } = require('../lib');
const { ACCOUNTS } = require('../stage');
const { Terminal } = require('../terminal');

const execFile = promisify(require('child_process').execFile);

const COMMAND = path.join('bin', 'emailengine.js');
const PASSPHRASE = 'example passphrase';
const EXPORT_FILE = 'emailengine-2026-12-29.eedata';

/** An OAuth2 app with an account, a template and a webhook route, so that an export has something to choose from */
async function stageRecords(api) {
    const { id: provider } = await api('POST', '/oauth2', {
        name: 'Gmail for customers',
        provider: 'gmail',
        enabled: true,
        clientId: '123456789012-example.apps.googleusercontent.com',
        clientSecret: 'example-client-secret',
        redirectUrl: 'https://emailengine.example.com/oauth'
    });
    await api('POST', '/account', {
        account: 'alex-kim',
        name: 'Alex Kim',
        email: 'alex.kim@example.com',
        oauth2: { provider, auth: { user: 'alex.kim@example.com' }, accessToken: 'example', refreshToken: 'example', expires: '2030-01-01T00:00:00.000Z' }
    });
    const { id: template } = await api('POST', '/templates/template', {
        account: null,
        name: 'Order shipped',
        format: 'html',
        content: { subject: 'Your order is on its way', html: '<p>Hello {{params.name}}, your order has left our warehouse.</p>' }
    });
    await api('POST', '/webhookRoutes', { name: 'Replies to the CRM', targetUrl: 'https://crm.example.com/hooks/email', enabled: false, filter: { events: ['messageNew'] } });
    return template;
}

/** What the doctor finds: keys of an account that was deleted, and one missing from the account list */
async function stageProblems() {
    const Redis = eeRequire('ioredis');
    const redis = new Redis(REDIS_URL);
    try {
        await redis.hset('iah:former-customer', 'INBOX', '1');
        await redis.hset('ial:former-customer', 'INBOX', '1');
        await redis.set('iaq:former-customer', '1');
        await redis.srem('ia:accounts', ACCOUNTS.support.account);
    } finally {
        redis.disconnect();
    }
}

/** The setup of a new server, on a key prefix nobody has used */
async function setupShot(camera, env, file) {
    const terminal = await Terminal.open(camera, [process.execPath, COMMAND, 'setup'], {
        cwd: EE_REPO,
        env: { ...env, EENGINE_REDIS_PREFIX: 'new-server', EENGINE_SETTINGS: '{}' }
    });
    try {
        await terminal.waitFor('Generate one');
        await terminal.press('Alt+g', 'Enter');
        await terminal.waitFor('Time zone');
        await terminal.type('https://emailengine.example.com');
        await terminal.save(file, { frame: 'Set Up This Server' });
    } finally {
        await terminal.close();
    }
}

module.exports = async ({ camera, api }) => {
    const template = await stageRecords(api);

    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ee-screenshots-console-'));
    const env = { HOME: home, EENGINE_REDIS: REDIS_URL, EENGINE_SECRET: SECRET, EENGINE_EXPORT_PASSPHRASE: PASSPHRASE };
    const terminal = await Terminal.open(camera, [process.execPath, COMMAND, 'console'], { cwd: EE_REPO, env });
    const shot = name => `screenshots/console/${name}.png`;
    // The actions are a list. Home goes to the first one
    const select = async (label, title = label) => {
        await terminal.press('Home');
        for (let i = 0; i < 20 && !(await terminal.lines()).some(line => new RegExp(`[═─] ${title} [═─]`).test(line)); i++) {
            await terminal.press('ArrowDown');
        }
    };
    try {
        await terminal.waitFor('This server');
        await terminal.waitFor('the secret fits');
        await terminal.save(shot('home'));

        await select('Reset admin password');
        await terminal.press('Enter');
        await terminal.waitFor('Reset the Admin Password');
        await terminal.save(shot('reset-password'), { frame: 'Reset the Admin Password' });
        await terminal.press('Escape');

        await select('Review access');
        await terminal.press('Enter');
        await terminal.waitFor('Gives access');
        await terminal.save(shot('access'));
        await terminal.press('Escape');

        await select('Memory use');
        await terminal.press('Enter');
        await terminal.waitFor('Can be cleared');
        await terminal.save(shot('memory'));
        await terminal.press('Escape');

        await select('Change encryption secret');
        await terminal.press('Enter');
        await terminal.waitFor('Change the Encryption Secret');
        await terminal.save(shot('change-secret'), { frame: 'Change the Encryption Secret' });
        await terminal.press('Escape');

        await select('Export to a file');
        await terminal.press('Enter');
        await terminal.waitFor('Choose...');
        await terminal.press('Alt+c');
        await terminal.waitFor('What Goes into the File');
        await terminal.press('Space');
        await terminal.save(shot('export-choose'));
        await terminal.press('Escape');

        // What the import compares with: three records that are gone, and two that are different
        await execFile(process.execPath, [COMMAND, 'export', '--file', path.join(home, EXPORT_FILE)], { cwd: EE_REPO, env: { ...process.env, ...env } });
        await api('DELETE', `/account/${ACCOUNTS.sales.account}`);
        await api('DELETE', '/account/alex-kim');
        await api('DELETE', `/templates/template/${template}`);
        await api('PUT', `/account/${ACCOUNTS.main.account}`, { name: 'Jane D.' });
        await api('POST', '/settings', { serviceUrl: 'https://new.example.com' });
        await select('Import from a file');
        await terminal.press('Enter');
        await terminal.waitFor('Open an Export File');
        await terminal.type(EXPORT_FILE);
        await terminal.press('Enter');
        await terminal.waitFor('Passphrase');
        await terminal.type(PASSPHRASE);
        await terminal.press('Enter');
        await terminal.waitFor('What will happen');
        await terminal.save(shot('import'));
        await terminal.press('F9');
        await terminal.waitFor('will be added');
        await terminal.save(shot('confirm'), { frame: 'Confirm' });
        await terminal.type('IMPORT');
        await terminal.press('Tab', 'Enter');
        await terminal.waitFor('are paused');
        await terminal.press('Escape');

        await select('Pause and start');
        await terminal.press('Enter');
        await terminal.waitFor('Is the old server stopped?');
        await terminal.save(shot('paused'));
        await terminal.press('Escape');

        await stageProblems();
        await select('Check and repair');
        await terminal.press('Enter');
        await terminal.waitFor('What was found');
        await terminal.save(shot('doctor'));
        await terminal.press('Escape');

        await select('Browse records');
        await terminal.press('Enter');
        await terminal.waitFor('Browse Only');
        // an OAuth2 app, which has a client secret to hide
        await terminal.press('ArrowDown', 'ArrowDown', 'ArrowDown');
        await terminal.press('F3');
        await terminal.type('oapp:c');
        await terminal.press('Enter');
        await terminal.waitFor('clientSecret');
        await terminal.save(shot('browse'));
        await terminal.press('Escape');
    } finally {
        await terminal.close();
        await setupShot(camera, env, shot('setup'));
        fs.rmSync(home, { recursive: true, force: true });
    }
};
