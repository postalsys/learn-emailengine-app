'use strict';

/* The MCP settings, the connection setup, the consent prompt and mcp-scoped access tokens */

const crypto = require('crypto');
const { EE_URL, PUBLIC_URL, card, pickAccount } = require('../lib');
const { ACCOUNTS } = require('../stage');

// Shown in place of the token the page generates
const REDACTED = 'YOUR_ACCESS_TOKEN';

module.exports = async ({ page, camera, api }) => {
    await api('POST', '/settings', { mcpEnabled: true, mcpOAuthEnabled: true, tokenAuditLog: true });
    const account = ACCOUNTS.main.account;

    await camera.content('screenshots/mcp-settings.png', { url: '/admin/config/mcp', until: card('Endpoint') });

    // Desktop and self-hosted agents: a token and the client configuration in one step
    await camera.open('/admin/config/mcp');
    await page.fill('#mcpGenLabel', 'Claude Code on my laptop');
    await pickAccount(page, 'mcpGenAccount', account);
    await page.check('#mcpGen_mail_read', { force: true });
    await camera.element('screenshots/mcp-connect-token.png', '#mcp-connect');

    await camera.open('/admin/config/mcp');
    await page.fill('#mcpGenLabel', 'Claude Code on my laptop');
    await page.click('#mcpGenSubmit');
    await page.waitForSelector('#mcpGenResult:not(.hidden)', { timeout: 15000 });
    const token = (await page.locator('#mcpGenResult').innerHTML()).match(/\b[0-9a-f]{64}\b/)[0];
    await camera.rewrite([[token, REDACTED]]);
    await camera.element('screenshots/mcp-connect-generated.png', '#mcpGenResult');

    await camera.open('/admin/config/mcp');
    await page.click('#mcp-connect-oauth-tab');
    await camera.element('screenshots/mcp-connect-oauth.png', '#mcp-connect');

    await camera.open('/admin/config/mcp');
    await page.evaluate(() => {
        for (const details of document.querySelectorAll('details')) {
            details.open = details.querySelector('summary').textContent.includes('Tools an agent can be offered');
        }
    });
    await camera.element('screenshots/mcp-tools-catalog.png', 'details:has(summary:text-matches("Tools an agent can be offered"))', { maxHeight: 760 });

    // The consent prompt, asked for the way a client does: register, then open the authorize page
    const redirectUri = 'https://claude.ai/api/mcp/auth_callback';
    const registration = await fetch(`${EE_URL}/mcp/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ redirect_uris: [redirectUri], client_name: 'Claude' })
    });
    if (!registration.ok) {
        throw new Error(`MCP client registration: HTTP ${registration.status} ${await registration.text()}`);
    }
    const params = new URLSearchParams({
        client_id: (await registration.json()).client_id,
        redirect_uri: redirectUri,
        response_type: 'code',
        state: crypto.randomBytes(12).toString('base64url'),
        code_challenge: crypto.createHash('sha256').update(crypto.randomBytes(48)).digest('base64url'),
        code_challenge_method: 'S256',
        resource: `${PUBLIC_URL}/mcp`
    });
    await camera.open(`/admin/mcp/authorize?${params}`);
    // a level that can send, so the sending safeguards show, with both on as the docs recommend
    await page.check('#mail_mail', { force: true });
    await page.check('#consentReplyOnly');
    await page.check('#consentSendLimitEnabled');
    await camera.element('screenshots/mcp-oauth-consent.png', '.max-w-xl > .card', { margin: 32 });

    await camera.open('/admin/tokens/new');
    await page.fill('#description', 'Inbox triage agent');
    await page.uncheck('#scopesAPI');
    await page.check('#scopesMcp');
    await pickAccount(page, 'account', account);
    await page.waitForTimeout(500);
    await camera.element('screenshots/mcp-token-form.png', '#accessCard');

    // the admin form can mint every shape the list should show, so it is asked rather than the API
    const mint = payload => page.evaluate(data => window.uiPostJson('/admin/tokens/new', data), payload);
    const groups = ['account', 'mailbox', 'message', 'outbox', 'template'];
    await mint({ description: 'MCP: Inbox triage agent', scopes: ['mcp'], account, permissions: { actions: ['read', 'write', 'send'], groups: [...groups, 'submit'] } });
    await mint({ description: 'MCP: Claude', scopes: ['mcp'], account: '', permissions: { actions: ['read'], groups } });
    await camera.window('screenshots/mcp-tokens-list.png', { url: '/admin/tokens?scope=mcp-manage&scope=mcp', height: 640, width: 1360 });
};
