// @ts-check
/**
 * End-to-end: the privacy notice editor (#19, US-43). Admin signs in for the first time, opens
 * Confidentialité, writes the next version with the café's name, previews it, publishes it after
 * one confirmation; a customer's checkout then shows it with the café's name filled in.
 *
 * Runs on this computer only: an in-memory database, the demo café and a test account with a
 * test code (tests/e2e/site.js).
 *
 *   npm run e2e
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { chromium } from 'playwright';
import { startSite } from './site.js';
import { accountSql } from '../../tools/accounts/account.js';

const PASSWORD = 'correct horse battery';
const SHORT_FR =
  '{cafe} et Why Not Solutions gardent votre prénom et votre numéro pour la commande.';
const SHORT_EN = '{cafe} and Why Not Solutions keep your first name and number for the order.';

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

/** A phone in French, during the demo café's opening hours. */
async function phone() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    timezoneId: 'Africa/Tunis',
  });
  await context.clock.setFixedTime(new Date('2026-12-15T09:30:00Z'));
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { context, page, errors };
}

test('Admin publishes a new privacy notice; the checkout shows it with the café’s name', async () => {
  const admin = await phone();
  const page = admin.page;
  await page.goto(`${site.url}/admin/`);
  await page.getByRole('button', { name: 'Première connexion ou code reçu' }).click();
  await page.locator('#su').fill('ahmed');
  await page.locator('#sc').fill('AAAAAAAA34');
  await page.locator('#sp').fill(PASSWORD);
  await page.locator('#sp2').fill(PASSWORD);
  await page.getByRole('button', { name: 'Choisir mon mot de passe' }).click();

  await page.getByRole('button', { name: 'Confidentialité', exact: true }).click();
  await page.getByRole('heading', { name: 'Avis de confidentialité' }).waitFor();
  await page.getByText(/^En ligne : version 1, publiée le/).waitFor();

  // Write version 2 from version 1's texts.
  await page.locator('#notice-short-fr').fill(SHORT_FR);
  await page.locator('#notice-short-en').fill(SHORT_EN);
  await page.getByRole('button', { name: 'Aperçu' }).click();
  await page
    .getByText('Café Démo Jasmin et Why Not Solutions gardent votre prénom', { exact: false })
    .first()
    .waitFor();

  // An empty text is refused before anything is published.
  await page.locator('#notice-optIn-loyalty-en').fill('');
  await page.getByRole('button', { name: 'Publier la version 2…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByText(/^À compléter ou à raccourcir : Case « fidélité » \(anglais\)\.$/).waitFor();
  assert.equal(await page.locator('#notice-optIn-loyalty-en').getAttribute('aria-invalid'), 'true');

  await page.locator('#notice-optIn-loyalty-en').fill("Join this café's loyalty card");
  await page.getByRole('button', { name: 'Publier la version 2…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByText('Version 2 publiée.', { exact: false }).waitFor();
  await page.getByText(/^En ligne : version 2, publiée le .* par Ahmed\.$/).waitFor();
  // Version 1 is still there, readable.
  await page.getByText(/^Version 1 · /).waitFor();
  assert.deepEqual(admin.errors, []);
  await admin.context.close();

  // A customer orders to take away: the checkout shows version 2, naming the café.
  const customer = await phone();
  const c = customer.page;
  await c.goto(`${site.url}/demo`);
  await c.locator('.dm-add').first().click();
  await c.getByRole('button', { name: /^Ma liste, 1 / }).click();
  await c.getByRole('button', { name: 'Commander par WhatsApp' }).click();
  await c
    .getByText(
      'Café Démo Jasmin et Why Not Solutions gardent votre prénom et votre numéro pour la commande.',
    )
    .waitFor();
  assert.deepEqual(customer.errors, []);
  await customer.context.close();
});
