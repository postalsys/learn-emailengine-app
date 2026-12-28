'use strict';

/* Templates, the send queue, suppression lists and access tokens */

const { card, waitFor } = require('../lib');
const { ACCOUNTS, addFailingAccount } = require('../stage');

module.exports = async context => {
    const { page, camera, api, sleep } = context;
    await addFailingAccount(context);
    const { id } = await api('POST', '/templates/template', {
        account: null,
        name: 'Welcome email',
        description: 'Greeting sent to new users',
        format: 'html',
        content: {
            subject: 'Welcome to Example App, {{params.name}}!',
            previewText: 'Your account is ready',
            html: '<p>Hello {{params.name}},</p>\n<p>Thanks for signing up. Your account is ready to use.</p>\n<p>The Example App team</p>'
        }
    });
    await api('POST', '/templates/template', {
        account: null,
        name: 'Password reset',
        description: 'Link to choose a new password',
        format: 'markdown',
        content: { subject: 'Reset your password', html: 'Hello {{params.name}},\n\n[Choose a new password]({{params.resetUrl}})' }
    });
    await camera.window('screenshots/templates-list.png', { url: '/admin/templates', height: 560 });
    await camera.content('screenshots/template-editor.png', { url: `/admin/templates/template/${id}/edit`, settle: 1500 });

    await camera.window('screenshots/queue-browser-overview.png', { url: '/admin/queues', settle: 1500 });
    await camera.content('screenshots/queue-browser-failed-messages.png', { url: '/admin/queues/submit?state=failed', settle: 1500, width: 1360 });

    await page.locator('a[href^="/admin/queues/submit/jobs/"]').first().click();
    await camera.content('screenshots/queue-browser-entry.png', { settle: 1000 });

    // The webhook receiver refused the messageFailed event
    await camera.open('/admin/queues/notify?state=failed');
    await page.locator('a[href^="/admin/queues/notify/jobs/"]').first().click();
    await camera.content('screenshots/webhooks/webhook-failed-delivery.png', { settle: 1000 });

    for (const [list, recipient, reason] of [
        ['newsletter', 'bounced@example.com', 'Hard bounce: 550 5.1.1 user unknown'],
        ['newsletter', 'left@example.net', 'Unsubscribed'],
        ['newsletter', 'complaints@example.org', 'Marked as spam'],
        ['transactional', 'invalid@example.com', 'Hard bounce: 550 mailbox unavailable']
    ]) {
        await api('POST', `/blocklist/${list}`, { account: ACCOUNTS.main.account, recipient, reason });
    }
    await camera.window('screenshots/suppression-lists.png', { url: '/admin/suppression-lists', height: 560 });
    await camera.content('screenshots/suppression-list-entries.png', { url: '/admin/suppression-lists/list/newsletter' });

    // The page behind the unsubscribe link of a mail merge message
    await api('POST', `/account/${ACCOUNTS.main.account}/submit`, {
        subject: 'December news',
        html: '<p>What is new this month.</p>',
        listId: 'newsletter',
        mailMerge: [{ to: { name: 'Ada Lovelace', address: 'ada@example.com' } }]
    });
    const link = await waitFor('the mail merge message', async () => {
        const { messages } = await api('GET', `/account/${ACCOUNTS.main.account}/messages?path=INBOX&pageSize=20`);
        const message = messages.find(entry => entry.subject === 'December news');
        const headers = message && (await api('GET', `/account/${ACCOUNTS.main.account}/message/${message.id}`)).headers;
        return headers && [].concat(headers['list-unsubscribe'] || []).join(' ').match(/<(https:[^>]+)>/);
    });
    const { pathname, search } = new URL(link[1].replace(/\s+/g, ''));
    await camera.element('screenshots/unsubscribe-page.png', 'main.ee-card', { url: pathname + search, margin: 40 });

    await camera.open('/admin/gateways/new');
    for (const [field, value] of Object.entries({ name: 'Transactional relay', gateway: 'transactional-relay', host: 'smtp.relay.example.com', port: '587', user: 'emailengine', pass: 'example-password' })) {
        await page.fill(`#${field}`, value);
    }
    await camera.content('screenshots/gateway-form.png');

    // Access tokens: the form as it opens, with a description, an expiry and a send limit
    await camera.open('/admin/tokens/new');
    await page.fill('#description', 'Production API token');
    await page.selectOption('#tokenExpiresIn', '90d');
    await page.check('#tokenSendLimitEnabled');
    await camera.content('screenshots/token-new-form.png');
    await page.click('#token-form button[type="submit"]');
    await page.waitForFunction(() => !!(document.getElementById('showTokenValue') || {}).value, null, { timeout: 20000 });

    // A token narrowed with a preset, used for the audit log below
    await camera.open('/admin/tokens/new');
    await page.fill('#description', 'Reporting service');
    await page.check('#permissionsEnabled');
    await page.locator('#permissionPresetRow').getByText('Read only', { exact: true }).click();
    await camera.element('screenshots/token-permissions-editor.png', '#accessCard', { maxHeight: 712 });
    await page.click('#token-form button[type="submit"]');
    await page.waitForFunction(() => !!(document.getElementById('showTokenValue') || {}).value, null, { timeout: 20000 });
    const token = await page.inputValue('#showTokenValue');
    await camera.window('screenshots/tokens-list.png', { url: '/admin/tokens', height: 560, width: 1360 });

    // The audit log of that token, with a few requests in it
    await api('POST', '/settings', { tokenAuditLog: true });
    await sleep(12000); // the switch is read through a short-lived settings cache
    const { apiClient } = require('../lib');
    const asToken = apiClient(token);
    const { account } = ACCOUNTS.main;
    await asToken('GET', `/account/${account}`);
    await asToken('GET', `/account/${account}/mailboxes`);
    await asToken('GET', `/account/${account}/messages?path=INBOX&pageSize=5`);
    await asToken('GET', '/stats');
    // refused: the preset does not allow sending
    await asToken('POST', `/account/${account}/submit`, { to: [{ address: 'ada@example.com' }], subject: 'Report', text: 'Attached.' }).catch(() => {});
    const { tokens } = await api('GET', '/tokens');
    const entry = tokens.find(item => item.description === 'Reporting service');
    await camera.element('screenshots/token-audit-log.png', card('Activity'), { url: `/admin/tokens/token/${entry.id}`, settle: 1000 });
};
