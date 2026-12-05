// @ts-check
/**
 * End-to-end: an order from a table to the waiting screen (D-073). A customer sends an order;
 * the live waiting screen opens by itself; staff accept it with a ready time; the customer's
 * screen shows "En préparation" with the time; the waiting screen passes the accessibility check.
 *
 * Runs on this computer only (tests/e2e/site.js): no café hub here, so the phone falls back to
 * checking, and "Actualiser" asks at once.
 *
 *   npm run e2e
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { startSite } from './site.js';
import { accountSql } from '../../tools/accounts/account.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';

const PASSWORD = 'correct horse battery';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** @type {Awaited<ReturnType<typeof startSite>>} */
let site;
/** @type {import('playwright').Browser} */
let browser;

before(async () => {
  site = await startSite({
    sql: accountSql({
      username: 'amel',
      name: 'Amel',
      role: 'manager',
      cafe: 'demo',
      code: 'CCCCCCCC34',
    }),
  });
  // At the table, orders go straight to the staff screen; open round the clock, so the test
  // passes whatever the time it runs at.
  const always = JSON.stringify(
    Object.fromEntries(
      ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['00:00', '00:00']]]),
    ),
  );
  site.db.exec(
    `UPDATE config_versions SET body = json_set(body, '$.ordering.types.dine_in.channel', 'send_order', '$.hours', json('${always}')) WHERE cafe_id = 'cafe-demo';`,
  );
  clearCaches();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await site?.close();
});

/** @param {import('playwright').Page} page */
async function axe(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target).join(' ')})`);
}

test('a table order opens the live waiting screen; staff give a ready time; the customer sees it', async () => {
  const customer = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fr-FR',
    timezoneId: 'Africa/Tunis',
  });
  const phone = await customer.newPage();
  /** @type {string[]} */
  const errors = [];
  phone.on('pageerror', (e) => errors.push(String(e)));
  await phone.goto(`${site.url}/demo/t/5?k=7QF3K9`);
  await phone.locator('.dm-add').first().click();
  await phone.getByRole('button', { name: /^Ma liste, / }).click();
  await phone.locator('.dm-actions-stack .dm-prominent').first().click();
  await phone.getByRole('textbox', { name: 'Prénom' }).fill('Rim');
  await phone.getByRole('textbox', { name: 'Téléphone' }).fill('20 123 456');
  await phone.getByRole('button', { name: /^Envoyer la commande/ }).click();

  // The waiting screen opens by itself: sent, waiting for the staff.
  const sheet = phone.getByRole('dialog', { name: 'Ma commande' });
  await sheet.locator('.dm-track--sent').waitFor();
  const steps = sheet.getByRole('list', { name: 'Où en est votre commande' });
  assert.deepEqual(await steps.getByRole('listitem').allTextContents(), [
    'Envoyée',
    'En préparation',
    'Prête',
    'Servie',
  ]);
  assert.equal(await steps.locator('[aria-current="step"]').textContent(), 'Envoyée');
  const number = String(await sheet.locator('.dm-ticket-number').textContent());
  // One screen to leave: the checkout sheet under it is gone.
  await phone.locator('.dm-checkout').waitFor({ state: 'detached' });
  assert.equal(await phone.locator('dialog[open]').count(), 1);
  assert.deepEqual(await axe(phone), [], 'waiting screen, sent');

  // Staff accept it, ready in 20 minutes.
  const staff = await (
    await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' })
  ).newPage();
  await staff.goto(`${site.url}/admin/`);
  await staff.getByRole('button', { name: 'Première connexion ou code reçu' }).click();
  await staff.locator('#su').fill('amel');
  await staff.locator('#sc').fill('CCCCCCCC34');
  await staff.locator('#sp').fill(PASSWORD);
  await staff.locator('#sp2').fill(PASSWORD);
  await staff.getByRole('button', { name: 'Choisir mon mot de passe' }).click();
  const card = staff.locator('.a-order', { hasText: number });
  await card.getByRole('button', { name: '20 min' }).click();
  await card.getByText(/^Prête vers \d\d:\d\d$/).waitFor();

  // The customer's screen: being prepared, with the time.
  await sheet.getByRole('button', { name: 'Actualiser' }).click();
  await sheet.locator('.dm-track--accepted').waitFor();
  await sheet.getByText(/^Prête vers \d\d:\d\d \(dans (19|20) min environ\)$/).waitFor();
  assert.equal(await steps.locator('[aria-current="step"]').textContent(), 'En préparation');
  assert.deepEqual(await axe(phone), [], 'waiting screen, being prepared');

  // Ready: the bell, and the chip under the header says so once the sheet is closed.
  await card.getByRole('button', { name: 'Prête', exact: true }).click();
  await phone.waitForTimeout(5_100); // a tap right after another one waits 5 s
  await sheet.getByRole('button', { name: 'Actualiser' }).click();
  await sheet.locator('.dm-track--ready').waitFor();
  await phone.keyboard.press('Escape');
  await phone.getByRole('button', { name: new RegExp(`^Commande ${number}\\W*Prête$`) }).waitFor();

  // Served: the customer rates the service (D-073); the manager reads it in "Avis".
  await card.getByRole('button', { name: 'Servie', exact: true }).click();
  await phone.getByRole('button', { name: new RegExp(`^Commande ${number}`) }).click();
  await sheet.locator('.dm-track--served').waitFor();
  const rating = sheet.getByRole('group', { name: 'Comment s’est passé le service ?' });
  await rating.waitFor();
  assert.deepEqual(await axe(phone), [], 'waiting screen, served, with the rating');
  await sheet.getByRole('button', { name: 'Envoyer mon avis' }).click();
  await sheet.getByText('Choisissez d’abord une note, de 1 à 5 étoiles.').waitFor();
  await rating.locator('.dm-rate-star').nth(3).click();
  assert.equal(await rating.getByRole('radio', { name: '4 sur 5' }).isChecked(), true);
  await sheet
    .getByRole('textbox', { name: 'Un mot pour l’équipe (facultatif)' })
    .fill('Très bon accueil');
  await sheet.getByRole('button', { name: 'Envoyer mon avis' }).click();
  await sheet.getByText('Merci pour votre avis !').waitFor();
  await staff.getByRole('button', { name: 'Avis', exact: true }).click();
  await staff.getByText('Très bon accueil').waitFor();
  assert.equal(await staff.locator('.a-rate-average strong').textContent(), '4');
  assert.deepEqual(errors, []);
  await customer.close();
});
