'use strict';

/* Configuration pages. The servers are switched on for the shot and off again after it */

const { card } = require('../lib');

module.exports = async ({ page, camera, api }) => {
    await api('POST', '/settings', { smtpServerEnabled: true, imapProxyServerEnabled: true });
    await camera.content('screenshots/smtp-interface-config.png', { url: '/admin/config/smtp', until: card('Authentication') });

    await camera.content('screenshots/imap-proxy-config.png', { url: '/admin/config/imap-proxy', until: card('Authentication') });
    await api('POST', '/settings', { smtpServerEnabled: false, imapProxyServerEnabled: false });

    await camera.content('screenshots/logging-config.png', { url: '/admin/config/logging' });
    await camera.element('screenshots/processing-imap-accounts.png', '#imap_settings', { url: '/admin/config/email-processing' });

    // on for a moment only, so that no email is sent to the AI provider with this made-up key
    await api('POST', '/settings', { generateEmailSummary: true, openAiAPIKey: 'sk-example-000000000000000000000000' });
    await camera.open('/admin/config/ai');
    await api('POST', '/settings', { generateEmailSummary: false, openAiAPIKey: '' });
    await camera.content('screenshots/ai-config.png', { until: card('AI provider') });
    await page.locator('#prompt_settings').scrollIntoViewIfNeeded();
    await camera.element('screenshots/ai-prompt-editor.png', '#prompt_settings', { settle: 1500 });

    await camera.content('screenshots/workers-page.png', { url: '/admin/internals', settle: 1500, maxHeight: 900 });
    await camera.element('screenshots/admin-account-security.png', card('Sign-in methods'), { url: '/admin/account/security' });
    await camera.element('screenshots/security-access-control.png', card('Access control'), { url: '/admin/config/security' });
};
