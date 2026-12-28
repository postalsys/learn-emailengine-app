'use strict';

/* The dashboard, account pages, the hosted authentication form and the message browser */

const { card, waitFor, EE_URL } = require('../lib');
const { ACCOUNTS, THREAD_SUBJECT, addFailingAccount } = require('../stage');

module.exports = async context => {
    const { page, camera, api, mailboxes } = context;
    await camera.window('screenshots/dashboard.png', { url: '/admin' });
    await addFailingAccount(context);
    // the failing account is retried now and then, and is "Connecting" for that moment
    await waitFor('the failed account in the list', async () => {
        await camera.open('/admin/accounts');
        return (await page.locator('main').innerText()).includes('Connection failed');
    });
    await page.locator('.ee-bulk-select').nth(0).check();
    await page.locator('.ee-bulk-select').nth(2).check();
    // the footer would show behind the bar
    await page.locator('footer').evaluate(el => (el.style.visibility = 'hidden'));
    await camera.content('screenshots/accounts-bulk-actions.png');
    await camera.window('screenshots/account-page.png', { url: `/admin/accounts/${ACCOUNTS.main.account}`, height: 980 });

    // Extra IMAP connections, for watching the Junk folder of a test mailbox
    await api('PUT', `/account/${ACCOUNTS.support.account}`, { subconnections: ['Junk'] });
    await waitFor(
        'the sub-connection to open',
        async () => {
            await camera.open(`/admin/accounts/${ACCOUNTS.support.account}`);
            return /Subconnections[\s\S]*Junk\s+Connected/.test(await page.locator(card('IMAP')).innerText());
        },
        { interval: 2000 }
    );
    await camera.element('screenshots/account-subconnections.png', card('IMAP'));

    // The hosted form offers a button for each OAuth2 app, so two stub apps are registered for it
    const apps = [];
    for (const app of [
        { provider: 'gmail', name: 'Gmail', clientId: 'example.apps.googleusercontent.com' },
        { provider: 'outlook', name: 'Outlook', clientId: '00000000-1111-2222-3333-444444444444', authority: 'common' }
    ]) {
        apps.push((await api('POST', '/oauth2', { ...app, enabled: true, clientSecret: 'example', redirectUrl: `${EE_URL}/oauth`, baseScopes: 'imap' })).id);
    }
    // the generated link carries the public address of the instance, which nothing here answers at
    const formUrl = async data => {
        const { url } = await api('POST', '/authentication/form', { redirectUrl: 'https://app.example.com/settings', ...data });
        const { pathname, search } = new URL(url);
        return pathname + search;
    };
    const { name, email } = ACCOUNTS.main;
    const FORM = 'main.ee-card';

    await camera.element('screenshots/hosted-form-provider-choice.png', FORM, { url: await formUrl({ name, email }), margin: 40 });
    await camera.open(await formUrl({ name, email: mailboxes.main.user, type: 'imap', skipServerSettings: false }));
    await camera.element('screenshots/hosted-form-password.png', FORM, { margin: 40 });
    await page.fill('#password', mailboxes.main.pass);
    await page.click('form[action="/accounts/new/imap"] button[type="submit"]');
    await page.waitForSelector('#imap_host', { timeout: 60000 });
    const { imap, smtp, user, pass } = mailboxes.main;
    for (const [selector, value] of [
        ['#imap_auth_user', user], ['#imap_auth_pass', pass], ['#imap_host', imap.host], ['#imap_port', String(imap.port)],
        ['#smtp_auth_user', user], ['#smtp_auth_pass', pass], ['#smtp_host', smtp.host], ['#smtp_port', String(smtp.port)]
    ]) {
        await page.fill(selector, value);
    }
    await page.locator('#imap_secure').setChecked(true);
    await page.locator('#smtp_secure').setChecked(false);
    await camera.element('screenshots/hosted-form-server-settings.png', FORM, { margin: 40 });

    // Titled buttons, as an app's "Title in the form" makes them
    for (const [index, title] of [[0, 'Gmail'], [1, 'Microsoft 365']]) {
        await api('PUT', `/oauth2/${apps[index]}`, { title });
    }
    await camera.element('screenshots/providers/hosted-form-oauth-choices.png', FORM, { url: await formUrl({ name, email }), margin: 40 });
    for (const id of apps) {
        await api('DELETE', `/oauth2/${id}`);
    }

    // The message browser: a reply whose quoted thread is folded, then unfolded
    await camera.open(`/admin/accounts/${ACCOUNTS.main.account}/browse`);
    await page.locator('.ee-message-item', { hasText: THREAD_SUBJECT }).first().click({ timeout: 60000 });
    await page.locator('details.ee-collapsed-thread').waitFor({ state: 'visible', timeout: 30000 });
    await camera.element('screenshots/web-safe-html-collapsed.png', '#email-client');
    await page.locator('summary.ee-collapsed-thread-toggle').click();
    await camera.element('screenshots/web-safe-html-expanded.png', '#email-client');
    await page.locator('.ee-compose, .ee-toolbar, #email-client').getByText('New content', { exact: true }).first().click();
    await page.waitForTimeout(1500);
    await camera.element('screenshots/web-safe-html-new-content.png', '#email-client');

    // The export dialog with a finished export
    const { account } = ACCOUNTS.main;
    const day = offset => new Date(Date.now() + offset * 24 * 3600 * 1000).toISOString();
    const { exportId } = await api('POST', `/account/${account}/export`, { folders: ['INBOX'], startDate: day(-30), endDate: day(1) });
    await waitFor('the export', async () => (await api('GET', `/account/${account}/export/${exportId}`)).status === 'completed');
    await camera.open(`/admin/accounts/${account}`);
    await page.click('#request-export');
    await page.locator('#export-download-section').waitFor({ state: 'visible' });
    await camera.element('screenshots/account-export-dialog.png', '#exportModal .modal-content', { overlay: true, margin: 0 });
};
