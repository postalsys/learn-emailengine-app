'use strict';

/* An instance nobody has configured yet: before the license, before the first account and OAuth2 app */

const { card } = require('../lib');
const { startTrial, PUBLIC_URL } = require('../stage');

module.exports = async ({ page, camera, api }) => {
    await camera.window('screenshots/license-trial-button.png', { url: '/admin', height: 640 });
    await startTrial(page, camera, api);
    // the trial request names the address the instance runs at, so the example one is set after it
    await api('POST', '/settings', { serviceUrl: PUBLIC_URL });
    await camera.element('screenshots/license-config-page.png', card('Current license'), { url: '/admin/config/license' });

    // OAuth2 app, from the empty list to the registered app
    await camera.open('/admin/config/oauth');
    await page.click('#create-app-dropdown');
    await page.waitForSelector('.dropdown-menu [href*="provider="]', { state: 'visible' });
    await camera.window('oauth2-setup/02-oauth2-add-app-menu.png', { height: 560, keepFocus: true });

    await camera.open('/admin/config/oauth/new?provider=outlook');
    await camera.element('oauth2-setup/03-oauth2-outlook-form-empty.png', [card('Application'), card('Access')]);
    await page.fill('input[name="name"]', 'Production Outlook');
    await page.fill('input[name="clientId"]', '00000000-1111-2222-3333-444444444444');
    await page.fill('input[name="clientSecret"]', 'example-client-secret');
    await page.fill('input[name="redirectUrl"]', `${PUBLIC_URL}/oauth`);
    await camera.element('oauth2-setup/04-oauth2-outlook-form-filled.png', [card('Credentials'), card('Sign-in')]);
    await page.locator('button[type="submit"]', { hasText: 'Register app' }).click();
    await page.waitForURL(/\/admin\/config\/oauth\/app\//);
    await camera.window('oauth2-setup/05-oauth2-app-created.png', { height: 700 });
    const appId = await page.locator('#appIdValue').inputValue();
    await camera.window('oauth2-setup/06-oauth2-config-with-app.png', { url: '/admin/config/oauth', height: 560, width: 1360 });
    await api('DELETE', `/oauth2/${encodeURIComponent(appId)}`);
};
