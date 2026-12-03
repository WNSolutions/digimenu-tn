// @ts-check
/**
 * Page snapshots (CI stage 8, MOD-06): what a customer's phone shows, written as the page's
 * accessibility tree (headings, buttons, texts, prices), for the demo café and the all-on and
 * all-off fixtures, in French and English: the menu at a table, the list with a fixed basket,
 * and the checkout for each order type. A change fails until the snapshot is updated on purpose:
 *
 *   UPDATE_SNAPSHOTS=1 npm run e2e      then say why in the CHANGELOG (tests/snapshot/README.md)
 *
 * The accessibility tree is what a screen reader reads: stable across machines and fonts, and
 * readable in a pull request, unlike pixels.
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startSite } from '../e2e/site.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { MODULE_CATALOG } from '../../platform/shell/src/module-catalog.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const DIR = fileURLToPath(new URL('./menu/', import.meta.url));
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';
const TABLE = '/demo/t/5?k=7QF3K9';

/** @type {Awaited<ReturnType<typeof startSite>>} */
let site;
/** @type {import('playwright').Browser} */
let browser;
const demo = JSON.parse(readFileSync(path.join(root, 'cafes/demo/info.json'), 'utf8'));

before(async () => {
  site = await startSite();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await site?.close();
});

/** The demo café with its modules set as given. @param {Record<string, unknown>} modules */
function setModules(modules) {
  site.db.exec(
    `UPDATE config_versions SET body = json_set(body, '$.modules', json('${JSON.stringify(modules).replaceAll("'", "''")}')) WHERE cafe_id = 'cafe-demo';`,
  );
  clearCaches();
}

const FIXTURES = {
  demo: demo.modules,
  'all-on': Object.fromEntries(
    Object.keys(MODULE_CATALOG).map((k) => [k, { ...(demo.modules[k] ?? {}), enabled: true }]),
  ),
  'all-off': Object.fromEntries(Object.keys(MODULE_CATALOG).map((k) => [k, { enabled: false }])),
};

/**
 * Compares with the stored snapshot, or writes it (UPDATE_SNAPSHOTS=1, or a new one).
 * @param {string} name
 * @param {string} text
 * @param {string[]} changed
 */
function compare(name, text, changed) {
  const file = path.join(DIR, `${name}.yml`);
  if (UPDATE || !existsSync(file)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, `${text.trim()}\n`);
    return;
  }
  const before = readFileSync(file, 'utf8').trim().split('\n');
  const now = text.trim().split('\n');
  if (before.join('\n') === now.join('\n')) return;
  // The first lines that differ, so the failure says what changed.
  const at = before.findIndex((line, i) => line !== now[i]);
  changed.push(
    `${name}, line ${at + 1}:\n    was: ${before[at] ?? '(end)'}\n    now: ${now[at] ?? '(end)'}`,
  );
}

/** A phone at the given language, during opening hours. @param {string} locale */
async function phone(locale) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale,
    timezoneId: 'Africa/Tunis',
  });
  await context.clock.setFixedTime(new Date('2026-12-15T09:30:00Z'));
  return { context, page: await context.newPage() };
}

for (const [fixture, modules] of Object.entries(FIXTURES)) {
  test(`${fixture}: menu, list and checkout as a phone reads them, in French and English`, async () => {
    setModules(modules);
    /** @type {string[]} */
    const changed = [];
    for (const lang of ['fr', 'en']) {
      const { context, page } = await phone(lang === 'fr' ? 'fr-FR' : 'en-GB');
      await page.goto(site.url + TABLE);
      await page.locator('.dm-item').first().waitFor();
      if (lang === 'en' && (await page.evaluate(() => document.documentElement.lang)) !== 'en') {
        await page.locator('.dm-langbtn').click();
        await page.getByText('English', { exact: true }).first().click();
        await page.locator('html[lang="en"]').waitFor();
      }
      await page.waitForLoadState('networkidle');
      compare(`${fixture}.${lang}.menu`, await page.locator('body').ariaSnapshot(), changed);

      // A fixed basket: two of the first item, one of the third.
      const add = page.locator('.dm-add');
      await add.nth(0).click();
      await add.nth(0).click();
      await add.nth(2).click();
      const listButton = page.getByRole('button', { name: /^(Ma liste|My list), / });
      await listButton.click();
      const sheet = page.getByRole('dialog').first();
      await sheet.waitFor();
      compare(`${fixture}.${lang}.list`, await sheet.ariaSnapshot(), changed);

      // Checkout from the table (dine-in), when the café takes orders.
      const order = sheet
        .locator('.dm-actions-stack .dm-prominent')
        .filter({ hasNotText: /Montrer au serveur|Show to the waiter/ })
        .first();
      if (await order.count()) {
        await order.click();
        await page.locator('.dm-checkout').waitFor();
        compare(
          `${fixture}.${lang}.checkout-dine-in`,
          await page.getByRole('dialog').last().ariaSnapshot(),
          changed,
        );
      }

      // Checkout to take away (the menu without a table), when the café offers it.
      await page.goto(`${site.url}/demo`);
      await listButton.click();
      const away = page
        .getByRole('dialog')
        .first()
        .locator('.dm-actions-stack .dm-prominent')
        .filter({ hasNotText: /Montrer au serveur|Show to the waiter/ })
        .first();
      if (await away.count()) {
        await away.click();
        await page.locator('.dm-checkout').waitFor();
        compare(
          `${fixture}.${lang}.checkout-takeaway`,
          await page.getByRole('dialog').last().ariaSnapshot(),
          changed,
        );
      }
      await context.close();
    }
    assert.deepEqual(
      changed,
      [],
      `\n${changed.join('\n')}\nThese snapshots changed (tests/snapshot/menu/). If on purpose: UPDATE_SNAPSHOTS=1 npm run e2e, and say why in the CHANGELOG.`,
    );
  });
}
