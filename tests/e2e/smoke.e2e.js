// @ts-check
/**
 * End-to-end smoke test on a phone (#14, MOD-13, NFR-01, NFR-02): the real release build, served
 * as in production (tests/e2e/site.js), opened in Chromium on a phone-sized screen with a slow
 * network and a slow processor.
 *
 *   npm run e2e        (needs Playwright's Chromium: npx playwright install chromium)
 *
 * 1. Page weight (NFR-01): the first visit, before photos, stays within 200 KB and 15 requests.
 * 2. Speed (NFR-02): the menu is usable within 3 s on typical 3G, 8 s on weak 3G, and 1.5 s
 *    on a repeat visit.
 * 3. The customer journey: open a table link, browse, switch to English, add to the list,
 *    reload (the list stays), show the list to the waiter. No error in the console.
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { chromium } from 'playwright';
import { startSite } from './site.js';

/** NFR-01 */
const BUDGET = { bytes: 200 * 1024, requests: 15 };
/** NFR-02: the networks and the slower processor of a typical customer's phone. */
const TYPICAL_3G = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const WEAK_3G = { latency: 400, downloadThroughput: 400e3 / 8, uploadThroughput: 400e3 / 8 };
const LIMITS = { typical: 3000, weak: 8000, repeat: 1500 };
const TABLE = '/demo/t/5?k=7QF3K9';
/** An item photo (NFR-03 counts them apart, loaded lazily after the text). */
const PHOTO = /\/media\/[^/]+\/items\//;

/** @type {Awaited<ReturnType<typeof startSite>>} */
let site;
/** @type {import('playwright').Browser} */
let browser;

before(async () => {
  site = await startSite();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await site?.close();
});

/**
 * A phone: 390 × 844, touch, French, with the given network and a 4× slower processor.
 * @param {typeof TYPICAL_3G} network
 */
async function phone(network) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    timezoneId: 'Africa/Tunis',
  });
  // During opening hours, whatever the time of the run (the demo café opens at 07:00).
  await context.clock.setFixedTime(new Date('2026-12-15T09:30:00Z'));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...network });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return { context, page, errors };
}

/**
 * Opens a table link and returns how long until the menu is usable (an item's + button).
 * @param {import('playwright').Page} page
 */
async function openMenu(page) {
  const start = Date.now();
  await page.goto(site.url + TABLE);
  await page.locator('.dm-add').first().waitFor({ state: 'visible' });
  return Date.now() - start;
}

test('first visit: within the page budget, usable fast on typical 3G, faster on a repeat visit', async () => {
  const { context, page, errors } = await phone(TYPICAL_3G);
  /** @type {{ url: string, bytes: number }[]} */
  const loaded = [];
  page.on('response', async (r) => {
    if (r.url().startsWith('data:')) return;
    const length = Number(r.headers()['content-length'] ?? (await r.body().catch(() => '')).length);
    loaded.push({ url: new URL(r.url()).pathname, bytes: length });
  });
  const first = await openMenu(page);
  await page.waitForLoadState('networkidle');
  const counted = loaded.filter((r) => !PHOTO.test(r.url));
  const bytes = counted.reduce((n, r) => n + r.bytes, 0);
  const summary = `${counted.length} requests, ${(bytes / 1024).toFixed(1)} KB before photos; usable after ${first} ms`;
  console.log(`First visit: ${summary}`);
  for (const r of counted) console.log(`  ${(r.bytes / 1024).toFixed(1).padStart(6)} KB  ${r.url}`);
  assert.ok(
    counted.length <= BUDGET.requests,
    `NFR-01: at most ${BUDGET.requests} requests (${summary})`,
  );
  assert.ok(bytes <= BUDGET.bytes, `NFR-01: at most 200 KB (${summary})`);
  assert.ok(
    first <= LIMITS.typical,
    `NFR-02: usable within ${LIMITS.typical} ms on typical 3G (${first} ms)`,
  );

  const again = await context.newPage();
  const cdp = await context.newCDPSession(again);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...TYPICAL_3G });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const repeat = await openMenu(again);
  console.log(`Repeat visit: usable after ${repeat} ms`);
  assert.ok(
    repeat <= LIMITS.repeat,
    `NFR-02: usable within ${LIMITS.repeat} ms on a repeat visit (${repeat} ms)`,
  );
  assert.deepEqual(errors, []);
  await context.close();
});

test('weak 3G: the menu is usable within 8 s', async () => {
  const { context, page, errors } = await phone(WEAK_3G);
  const time = await openMenu(page);
  console.log(`Weak 3G: usable after ${time} ms`);
  assert.ok(time <= LIMITS.weak, `NFR-02: usable within ${LIMITS.weak} ms on weak 3G (${time} ms)`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a customer opens the table, browses, switches to English, adds, reloads and shows the waiter', async () => {
  const { context, page, errors } = await phone(TYPICAL_3G);
  await openMenu(page);
  // The right table, from the link.
  await page
    .getByRole('button', { name: /Table 5/ })
    .first()
    .waitFor();

  // Browse: a category tab brings its section into view.
  await page.getByRole('link', { name: 'Thés et infusions', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Thés et infusions' }).waitFor({ state: 'visible' });
  // The section comes up under the bar of categories.
  await page.waitForFunction(() => {
    const h = [...document.querySelectorAll('h2')].find(
      (e) => e.textContent === 'Thés et infusions',
    );
    const top = h?.getBoundingClientRect().top ?? -1;
    return top >= 0 && top < window.innerHeight / 2;
  });

  // Switch to English: the whole menu follows, the page says so.
  await page
    .getByRole('button', { name: /^FR, Langue/ })
    .first()
    .click();
  await page.getByText('English', { exact: true }).first().click();
  await page.getByRole('heading', { name: 'Teas and infusions' }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');

  // Add to the list, reload: the list stays on this phone.
  await page.getByRole('button', { name: /^Add Espresso,/ }).click();
  const list = page.getByRole('button', { name: /^My list, 1 / });
  await list.waitFor();
  await page.reload();
  await list.waitFor();

  // Show the waiter: the table and the item, in large type.
  await page.getByRole('button', { name: /^My list/ }).click();
  await page.getByRole('button', { name: 'Show to the waiter' }).click();
  const waiter = page.getByRole('dialog', { name: 'For the waiter' });
  await waiter.getByText('Espresso').first().waitFor();
  assert.match(await waiter.innerText(), /Table\s*5/);
  assert.deepEqual(errors, []);
  await context.close();
});
