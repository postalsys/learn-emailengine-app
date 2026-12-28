#!/usr/bin/env node

/**
 * Tells IndexNow (Bing and the search engines it shares with) which pages changed, after a deploy.
 *
 * The list is the live sitemap filtered by lastmod, the date of the last commit to each page, so
 * only pages changed in the last DAYS days are sent and an unrelated deploy sends little. The key
 * is public by design: the service checks that the same key is served by the site
 * (static/<key>.txt). A failure is reported and never fails the deploy.
 */

const SITE = 'https://learn.emailengine.app';
const KEY = '2f85c7466c4803134b5bff6b6fb804ba';
const DAYS = 2;

async function main() {
  const sitemap = await (await fetch(`${SITE}/sitemap.xml`, { cache: 'no-store' })).text();
  const since = new Date(Date.now() - DAYS * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)]
    .filter(([, url, lastmod]) => url.startsWith(`${SITE}/`) && lastmod >= since)
    .map(([, url]) => url);
  if (!urlList.length) {
    console.log('IndexNow: no page changed');
    return;
  }
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(SITE).host, key: KEY, urlList }),
  });
  console.log(`IndexNow: ${urlList.length} URLs, HTTP ${response.status}`);
}

main().catch((err) => console.error('IndexNow:', err.message));
