#!/usr/bin/env node

/**
 * Renders static/img/social-card.png from card.html, the image shown when a docs page is shared
 * (themeConfig.image). Edit the markup there, run this, look at the image, commit it.
 *
 * Needs a downloaded Chromium: npx playwright install chromium. The font comes from Google Fonts
 * while rendering; readers never load it.
 */

const path = require('path');
const { pathToFileURL } = require('url');

let playwright;
try {
  playwright = require(process.env.PLAYWRIGHT || 'playwright');
} catch (err) {
  playwright = require('@playwright/test');
}

const OUTPUT = path.join(__dirname, '..', '..', 'static', 'img', 'social-card.png');

async function main() {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(pathToFileURL(path.join(__dirname, 'card.html')).href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: OUTPUT });
    console.log(`Wrote ${path.relative(process.cwd(), OUTPUT)}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
