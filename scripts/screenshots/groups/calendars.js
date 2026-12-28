'use strict';

/* Calendars, contacts and tasks of an account, read from the local CalDAV and CardDAV server */

const { ACCOUNTS } = require('../stage');

module.exports = async ({ page, camera, event, dav }) => {
    const base = `/admin/accounts/${ACCOUNTS.main.account}`;
    await camera.content('screenshots/pim-calendars.png', { url: `${base}/calendars`, settle: 1500 });
    await camera.content('screenshots/pim-event.png', {
        url: `${base}/calendar/${encodeURIComponent(event.calendar)}/event/${encodeURIComponent(event.event)}`,
        settle: 1000
    });
    await camera.content('screenshots/pim-contacts.png', { url: `${base}/contacts`, settle: 1500, width: 1360 });
    await camera.content('screenshots/pim-tasks.png', { url: `${base}/tasks`, settle: 1500 });

    // the account page names the server the data came from
    camera.replacements.push([`${dav.url}`, 'https://dav.example.com/']);
    await camera.element('screenshots/pim-account-card.png', '#calendar-contacts', { url: base });

    await camera.open(`${base}/edit`);
    await camera.element('screenshots/pim-sync-settings.png', '.card:has(#ee-edit-pim)');
};
