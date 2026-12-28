'use strict';

/* The forms and pages of each OAuth2 provider. Every app registered here is deleted again */

const { card, PUBLIC_URL } = require('../lib');

const REDIRECT_URL = `${PUBLIC_URL}/oauth`;
const GOOGLE_CLIENT = '123456789012-example.apps.googleusercontent.com';
const ENTRA_CLIENT = '00000000-1111-2222-3333-444444444444';
const ENTRA_TENANT = '99999999-8888-7777-6666-555555555555';
const SECRET = 'example-client-secret';
const SERVICE_ACCOUNT = {
    serviceClient: '104226123456789012345',
    serviceClientEmail: 'emailengine@emailengine-gmail-425411.iam.gserviceaccount.com',
    googleProjectId: 'emailengine-gmail-425411',
    // only has to look like a key: it is stored and never used to sign
    serviceKey: '-----BEGIN PRIVATE KEY-----\nMIIEexample\n-----END PRIVATE KEY-----\n'
};

module.exports = async ({ page, camera, api }) => {
    const created = [];
    const register = async data => {
        const { id } = await api('POST', '/oauth2', data);
        created.push(id);
        return `/admin/config/oauth/app/${encodeURIComponent(id)}`;
    };
    const form = provider => camera.open(`/admin/config/oauth/new?provider=${provider}`);
    const fill = async (name, clientId) => {
        await page.fill('input[name="name"]', name);
        await page.fill('input[name="clientId"]', clientId);
        await page.fill('input[name="clientSecret"]', SECRET);
        if (await page.locator('input[name="redirectUrl"]').count()) {
            await page.fill('input[name="redirectUrl"]', REDIRECT_URL);
        }
    };
    const fillServiceAccount = async () => {
        await page.fill('input[name="serviceClientEmail"]', SERVICE_ACCOUNT.serviceClientEmail);
        await page.fill('input[name="serviceClient"]', SERVICE_ACCOUNT.serviceClient);
        await page.fill('input[name="googleProjectId"]', SERVICE_ACCOUNT.googleProjectId);
        await page.fill('textarea[name="serviceKey"]', '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0...\n-----END PRIVATE KEY-----');
    };
    // the first card of an app's page has no heading of its own
    const summary = '.card:has(#appIdValue)';

    try {
        await form('gmail');
        await page.check('#baseScopesImap', { force: true });
        await fill('Production Gmail', GOOGLE_CLIENT);
        await camera.element('screenshots/providers/gmail-imap-app-form.png', [card('Connection'), card('Credentials')]);

        await form('gmail');
        await page.check('#baseScopesAPI', { force: true });
        await fill('Gmail API', GOOGLE_CLIENT);
        await page.fill('input[name="googleProjectId"]', SERVICE_ACCOUNT.googleProjectId);
        await camera.element('screenshots/providers/gmail-api-app-form.png', [card('Connection'), card('Change notifications')]);
        for (const name of ['calendarAccess', 'contactsAccess', 'tasksAccess']) {
            await page.click(`#${name}Toggle`);
            // the radio is hidden inside its label, which is what a person clicks
            await page.click(`label[for="${name}Write"]`);
        }
        await camera.element('screenshots/oauth2-pim-access.png', '#oauth-access');

        await form('gmailService');
        await page.fill('input[name="name"]', 'Workspace service account');
        await fillServiceAccount();
        await camera.element('screenshots/providers/gmail-service-app-form.png', [card('Connection'), card('Credentials')]);
        await page.click('label[for="authMethodExternalAccount"]');
        await camera.element('screenshots/providers/gmail-service-wif-credentials.png', card('Credentials'));

        await form('gmailService');
        await page.check('#baseScopesPubsub', { force: true });
        await page.fill('input[name="name"]', 'Gmail Pub/Sub');
        await fillServiceAccount();
        await camera.element('screenshots/providers/gmail-pubsub-app-form.png', [card('Connection'), card('Pub/Sub topic')]);

        await form('outlook');
        await page.check('#baseScopesAPI', { force: true });
        await fill('Microsoft 365', ENTRA_CLIENT);
        await camera.element('screenshots/providers/outlook-graph-app-form.png', [card('Connection'), card('Change notifications')]);

        // Shared mailboxes need two more scopes, typed in as chips
        const custom = page.locator('[data-tag-field]').first();
        for (const scope of ['Mail.ReadWrite.Shared', 'Mail.Send.Shared']) {
            await custom.locator('input[type="text"]').fill(scope);
            await custom.locator('input[type="text"]').press('Enter');
        }
        await camera.element('screenshots/providers/outlook-shared-scopes.png', '#oauth-access');

        await form('outlookService');
        await fill('Microsoft 365 service', ENTRA_CLIENT);
        await page.fill('input[name="authority"]', ENTRA_TENANT);
        await camera.element('screenshots/providers/outlook-service-app-form.png', [card('Access'), card('Credentials')]);

        await form('mailRu');
        await fill('Mail.ru', '0123456789abcdef0123456789abcdef');
        await camera.element('screenshots/providers/mailru-app-form.png', [card('Access'), card('Credentials')]);

        await camera.open(await register({
            provider: 'gmail', name: 'Production Gmail', enabled: true, baseScopes: 'imap', clientId: GOOGLE_CLIENT, clientSecret: SECRET, redirectUrl: REDIRECT_URL
        }));
        await camera.element('screenshots/providers/gmail-app-page.png', [summary, card('Access and scopes')]);

        await camera.open(await register({
            provider: 'mailRu', name: 'Mail.ru', enabled: true, clientId: '0123456789abcdef0123456789abcdef', clientSecret: SECRET, redirectUrl: REDIRECT_URL
        }));
        await camera.element('screenshots/providers/mailru-app-page.png', [summary, card('Access and scopes')]);

        await camera.open(await register({
            provider: 'gmailService',
            name: 'Workspace service account',
            baseScopes: 'imap',
            ...SERVICE_ACCOUNT
        }));
        await camera.element('screenshots/providers/gmail-service-app-page.png', [summary, card('Access and scopes')]);
        await page.locator('button', { hasText: 'Add account' }).first().click();
        await page.locator('#addServiceAccountModal .modal-content').waitFor({ state: 'visible' });
        await camera.element('screenshots/providers/gmail-service-add-account.png', '#addServiceAccountModal .modal-content', { overlay: true, keepFocus: true, margin: 0 });

        await camera.open(await register({
            provider: 'outlook',
            name: 'Microsoft 365',
            enabled: true,
            baseScopes: 'api',
            authority: 'organizations',
            clientId: ENTRA_CLIENT,
            clientSecret: SECRET,
            clientSecretExpiresAt: new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString().slice(0, 10),
            redirectUrl: REDIRECT_URL
        }));
        await camera.element('screenshots/providers/outlook-app-page.png', [summary, card('Access and scopes')]);
        await camera.element('screenshots/providers/outlook-secret-expiry.png', card('Credentials'));

        await camera.open(await register({
            provider: 'outlookService', name: 'Microsoft 365 service', baseScopes: 'api', authority: ENTRA_TENANT, clientId: ENTRA_CLIENT, clientSecret: SECRET
        }));
        await camera.element('screenshots/providers/outlook-service-app-page.png', [summary, card('Credentials')]);
    } finally {
        for (const id of created) {
            await api('DELETE', `/oauth2/${encodeURIComponent(id)}`).catch(() => {});
        }
    }
};
