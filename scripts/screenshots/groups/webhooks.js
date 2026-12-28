'use strict';

/* Webhook settings, webhook routes and the AI processing filter, which uses the same form */

const { card } = require('../lib');
const { ACCOUNTS } = require('../stage');

const ROUTES = {
    discord: {
        name: 'Bounces to Discord',
        description: 'Hard bounces posted to the #deliverability channel',
        targetUrl: 'https://discord.com/api/webhooks/000000000000000000/XXXXXXXXXXXXXXXXXXXX',
        filter: {
            events: ['messageBounce'],
            template: {
                embeds: [
                    {
                        title: 'Bounce: {{data.recipient|"unknown recipient"|truncate:256}}',
                        description: '{{data.response.message|"No reason given"|truncate:2000}}',
                        footer: { text: 'Account {{account|truncate:200}}' }
                    }
                ],
                allowed_mentions: { parse: [] }
            }
        }
    },
    slack: {
        name: 'Customer mail to Slack',
        description: 'New Inbox mail from customer domains, posted to #sales',
        // not in the shape of a real Slack URL: GitHub push protection takes that for a secret
        targetUrl: 'https://hooks.slack.com/services/T00000000/B00000000/your-webhook-token',
        filter: {
            events: ['messageNew'],
            accounts: [ACCOUNTS.sales.account],
            paths: ['\\Inbox'],
            conditions: [
                { field: 'data.from.address', op: 'endsWith', values: ['@customer.example', '@partner.example'] },
                { field: 'data.subject', op: 'notContains', values: ['out of office', 'automatic reply'] }
            ],
            template: {
                text: 'New email from {{data.from}}: {{data.subject|"(no subject)"}}',
                blocks: [
                    { type: 'section', text: { type: 'mrkdwn', text: '*From:* {{data.from}}\n*Subject:* {{data.subject|"(no subject)"|truncate:200}}' } },
                    { type: 'context', elements: [{ type: 'mrkdwn', text: 'Account {{account}}' }] }
                ]
            }
        }
    },
    zapier: {
        name: 'Invoices to Zapier',
        description: 'Inbox mail with a PDF that mentions an invoice, for the bookkeeping Zap',
        targetUrl: 'https://hooks.zapier.com/hooks/catch/000000/abcdef/',
        filter: {
            events: ['messageNew'],
            paths: ['\\Inbox'],
            conditions: [
                { field: 'data.subject', op: 'contains', values: ['invoice', 'receipt'] },
                { field: 'data.attachments.contentType', op: 'equals', values: ['application/pdf'] }
            ],
            fields: ['eventId', 'account', 'date', 'data.id', 'data.subject', 'data.from', 'data.attachments']
        }
    },
    legacy: {
        name: 'Legacy VIP filter',
        description: 'Created before 2.92.0, still runs scripts',
        targetUrl: 'https://hooks.example.com/vip',
        content: { fn: "return payload.event === 'messageNew' && payload.data?.from?.address === 'ceo@customer.example';" }
    }
};

const AI_FILTER = {
    accounts: [ACCOUNTS.support.account],
    conditions: [
        { field: 'data.from.address', op: 'notContains', values: ['noreply', 'no-reply', 'mailer-daemon'] },
        { field: 'data.subject', op: 'notContains', values: ['newsletter', 'unsubscribe'] }
    ]
};

module.exports = async ({ page, camera, api }) => {
    const ids = {};
    for (const [key, route] of Object.entries(ROUTES)) {
        ids[key] = (await api('POST', '/webhookRoutes', { enabled: true, ...route })).id;
    }
    await api('POST', '/settings', { openAiPreProcessingFilter: AI_FILTER });

    // The editors open at a fixed height; grown to their content, the whole template is visible
    const growEditors = () =>
        page.evaluate(() => {
            for (const id of ['filterTemplate', 'filterFields']) {
                const element = document.getElementById(id);
                if (element) {
                    element.style.height = `${element.scrollHeight + 4}px`;
                }
            }
        });

    // Opens the filter test, loads the messageNew example, changes it and runs the test
    const runFilterTest = async change => {
        const details = page.locator('details:has(#filter-test-run)');
        if (!(await details.evaluate(element => element.open))) {
            await details.locator('summary').click();
        }
        const options = await page.locator('#filter-test-event option').evaluateAll(list => list.map(option => option.value));
        await page.selectOption('#filter-test-event', options.find(value => /messageNew/i.test(value)) || options[0]);
        await page.waitForTimeout(300);
        const payload = JSON.parse(await page.inputValue('#filter-test-payload'));
        change(payload);
        await page.fill('#filter-test-payload', JSON.stringify(payload, null, 2));
        await page.click('#filter-test-run');
        await page.waitForSelector('#filter-test-result:not(.hidden)', { timeout: 10000 });
        await page.locator('#filter-test-payload').evaluate(element => {
            element.scrollTop = 0;
        });
    };
    const customerMessage = subject => payload => {
        payload.account = ACCOUNTS.sales.account;
        payload.data.from = { name: 'Ada Lovelace', address: 'ada@customer.example' };
        payload.data.subject = subject;
    };

    await camera.window('screenshots/webhooks/webhook-routes-list.png', { url: '/admin/webhooks', width: 1360 });

    const editSlack = `/admin/webhooks/webhook/${ids.slack}/edit`;
    await camera.content('screenshots/webhooks/webhook-route-form.png', { url: editSlack, until: '#route-events' });
    await camera.element('screenshots/webhooks/webhook-route-conditions.png', '#route-filters', { url: editSlack, width: 1400 });
    await camera.open(editSlack);
    await growEditors();
    await camera.element('screenshots/webhooks/webhook-route-template.png', '#route-payload');

    const testCard = 'details:has(#filter-test-run)';
    await camera.open(editSlack);
    await runFilterTest(customerMessage('Order 1234: new delivery date'));
    await camera.element('screenshots/webhooks/webhook-route-filter-test.png', testCard);
    await camera.open(editSlack);
    await runFilterTest(customerMessage('Automatic reply: Order 1234'));
    await camera.element('screenshots/webhooks/webhook-route-filter-test-skipped.png', testCard);

    for (const [key, file] of [['discord', 'webhook-route-discord'], ['zapier', 'webhook-route-fields']]) {
        await camera.open(`/admin/webhooks/webhook/${ids[key]}/edit`);
        await growEditors();
        await camera.element(`screenshots/webhooks/${file}.png`, '#route-payload');
    }
    await camera.content('screenshots/webhooks/webhook-route-detail.png', { url: `/admin/webhooks/webhook/${ids.slack}` });

    // Webhook settings, filled in for the shot and never saved
    await camera.open('/admin/config/webhooks');
    for (const id of ['notifyWebSafeHtml', 'notifyMarkdown', 'notifyNewContentOnly']) {
        await page.check(`[name="${id}"]`);
    }
    await camera.element('screenshots/webhooks/webhook-payload-contents.png', '#webhook-payload');
    await api('POST', '/settings', { webhookEvents: ['messageNew', 'messageBounce'] });
    await camera.open('/admin/config/webhooks');
    await camera.content('screenshots/webhooks/webhook-settings.png', { until: card('Default webhook') });
    await api('POST', '/settings', { webhookEvents: ['*'] });
    await page.fill('#webhookRouteTargetHosts', 'hooks.example.com\n*.example.net\ncrm.example.org:8443');
    await camera.element('screenshots/webhooks/webhook-route-target-hosts.png', '#route_target_hosts');

    // The AI page's examples are the message itself, not a webhook envelope
    await camera.open('/admin/config/ai');
    await runFilterTest(message => {
        message.account = ACCOUNTS.support.account;
        message.from = { name: 'Shop', address: 'noreply@shop.example' };
        message.subject = 'Your order has shipped';
    });
    await camera.element('screenshots/ai-filter.png', '.card:has(#filter-conditions)', { width: 1400 });
};
