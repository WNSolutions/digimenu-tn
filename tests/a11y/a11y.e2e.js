// @ts-check
/**
 * Accessibility (NFR-07, WCAG 2.1 AA; CI stage 11): axe-core in Chromium on a phone, on the
 * customer pages in French and English and on the staff app, through the real release build
 * (tests/e2e/site.js). Any violation fails, with the rule, the page and the elements named.
 *
 *   npm run e2e
 *
 * Automated checks find about a third of real problems: a quick check on a real phone with
 * VoiceOver or TalkBack before each release still matters (tests/a11y/README.md).
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { startSite } from '../e2e/site.js';
import { accountSql } from '../../tools/accounts/account.js';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const TABLE = '/demo/t/5?k=7QF3K9';
const PASSWORD = 'correct horse battery';

/** @type {Awaited<ReturnType<typeof startSite>>} */
let site;
/** @type {import('playwright').Browser} */
let browser;

before(async () => {
  site = await startSite({
    sql: accountSql({ username: 'ahmed', name: 'Ahmed', role: 'admin', code: 'AAAAAAAA34' }),
  });
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await site?.close();
});

/** @param {string} locale */
async function phone(locale = 'fr-FR') {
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

/**
 * The violations on the page as it is now, one line each.
 * @param {import('playwright').Page} page
 * @param {string} where
 */
async function check(page, where) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map(
    (v) =>
      `${where}: ${v.id} (${v.impact}) ${v.help}\n    ${v.nodes
        .slice(0, 4)
        .map((n) => n.target.join(' '))
        .join('\n    ')}`,
  );
}

test('customer pages: menu, item, list, show-to-waiter and checkout, in French and English', async () => {
  /** @type {string[]} */
  const found = [];
  for (const locale of ['fr-FR', 'en-GB']) {
    const { context, page } = await phone(locale);
    const en = locale.startsWith('en');
    await page.goto(site.url + TABLE);
    await page.locator('.dm-add').first().waitFor();
    if (en && (await page.evaluate(() => document.documentElement.lang)) !== 'en') {
      await page
        .getByRole('button', { name: /^FR, Langue/ })
        .first()
        .click();
      await page.getByText('English', { exact: true }).first().click();
      await page.getByRole('heading', { name: 'Teas and infusions' }).waitFor();
    }
    found.push(...(await check(page, `${locale} menu`)));

    await page.locator('.dm-item-open').first().click();
    await page.getByRole('dialog').first().waitFor();
    found.push(...(await check(page, `${locale} item sheet`)));
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').first().waitFor({ state: 'hidden' });

    await page.locator('.dm-add').first().click();
    await page.getByRole('button', { name: en ? /^My list, 1 / : /^Ma liste, 1 / }).click();
    await page.getByRole('dialog').first().waitFor();
    found.push(...(await check(page, `${locale} list`)));

    await page
      .getByRole('button', { name: en ? 'Show to the waiter' : 'Montrer au serveur' })
      .click();
    await page.getByRole('dialog', { name: en ? 'For the waiter' : 'Pour le serveur' }).waitFor();
    found.push(...(await check(page, `${locale} show to the waiter`)));
    await page.keyboard.press('Escape');

    await page.goto(site.url + TABLE);
    await page.getByRole('button', { name: en ? /^My list, 1 / : /^Ma liste, 1 / }).click();
    await page.locator('.dm-actions-stack .dm-prominent').first().click();
    await page.locator('.dm-checkout').waitFor();
    found.push(...(await check(page, `${locale} checkout`)));
    await context.close();
  }
  assert.deepEqual(found, [], `\n${found.join('\n')}`);
});

test('staff app: sign-in, first sign-in, orders, menu, the privacy notice, tables and a new venue', async () => {
  /** @type {string[]} */
  const found = [];
  const { context, page } = await phone();
  await page.goto(`${site.url}/admin/`);
  await page.locator('#u').waitFor();
  found.push(...(await check(page, 'sign-in')));
  await page.getByRole('button', { name: 'Première connexion ou code reçu' }).click();
  await page.locator('#su').waitFor();
  found.push(...(await check(page, 'first sign-in')));
  await page.locator('#su').fill('ahmed');
  await page.locator('#sc').fill('AAAAAAAA34');
  await page.locator('#sp').fill(PASSWORD);
  await page.locator('#sp2').fill(PASSWORD);
  await page.getByRole('button', { name: 'Choisir mon mot de passe' }).click();
  await page.getByRole('button', { name: 'Commandes', exact: true }).click();
  await page.waitForTimeout(300);
  found.push(...(await check(page, 'orders')));
  await page.getByRole('button', { name: 'Carte', exact: true }).click();
  await page.waitForTimeout(300);
  found.push(...(await check(page, 'menu')));
  await page.getByRole('button', { name: 'Confidentialité', exact: true }).click();
  await page.getByRole('heading', { name: 'Avis de confidentialité' }).waitFor();
  found.push(...(await check(page, 'privacy notice')));
  await page.getByRole('button', { name: 'Tables', exact: true }).click();
  await page.getByRole('heading', { name: 'Ajouter des tables' }).waitFor();
  found.push(...(await check(page, 'tables')));
  await page.getByRole('button', { name: 'Établissements', exact: true }).click();
  await page.getByRole('button', { name: 'Nouvel établissement' }).click();
  await page.getByRole('heading', { name: 'Nouvel établissement' }).waitFor();
  found.push(...(await check(page, 'new venue')));
  await context.close();
  assert.deepEqual(found, [], `\n${found.join('\n')}`);
});
