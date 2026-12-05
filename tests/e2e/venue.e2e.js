// @ts-check
/**
 * End-to-end: Admin sets up a venue in the staff app (D-073) on the real build, with its
 * security headers: name, type, colours, a logo made small on the device, then its tables; the
 * menu opens through a table link and nowhere else while the venue is private. No error and no
 * refused resource in the browser (the look editor's preview must respect the security policy).
 *
 *   npm run e2e
 */
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { chromium } from 'playwright';
import { startSite } from './site.js';
import { accountSql } from '../../tools/accounts/account.js';

const PASSWORD = 'correct horse battery';
/** A 1 × 1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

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

test('Admin creates a venue with its look and logo, adds tables, and its menu opens by a table link only', async () => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'fr-FR',
  });
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text()))
      errors.push(m.text());
  });
  await page.goto(`${site.url}/admin/`);
  await page.getByRole('button', { name: 'Première connexion ou code reçu' }).click();
  await page.locator('#su').fill('ahmed');
  await page.locator('#sc').fill('AAAAAAAA34');
  await page.locator('#sp').fill(PASSWORD);
  await page.locator('#sp2').fill(PASSWORD);
  await page.getByRole('button', { name: 'Choisir mon mot de passe' }).click();
  await page.getByRole('button', { name: 'Établissements', exact: true }).click();
  await page.getByRole('button', { name: 'Nouvel établissement' }).click();
  await page.getByLabel('Nom (français)').fill('Le Port Gourmand');
  assert.equal(await page.getByLabel('Adresse du menu').inputValue(), 'le-port-gourmand');
  await page.getByLabel('Téléphone (facultatif)').fill('54 313 334');
  await page.getByLabel('Couleur de la marque', { exact: true }).fill('#8b1e3f');
  await page.getByText('Sombre', { exact: true }).click();
  await page
    .getByLabel('Logo (carré, PNG ou JPEG)')
    .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  // The preview shows the chosen logo (as the security policy allows it).
  const preview = page.locator('.a-vpreview-logo');
  await preview.waitFor();
  assert.ok(
    await preview.evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth > 0),
    'the logo preview is drawn',
  );
  await page.getByRole('button', { name: 'Créer l’établissement' }).click();
  await page.getByText('est créé, en privé').waitFor();
  const card = page.locator('[data-venue="le-port-gourmand"]');
  assert.match(String(await card.textContent()), /Restaurant · En préparation .*Privé/);
  assert.ok(
    await card
      .locator('.a-vmark img')
      .evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth > 0),
    'the stored logo is served',
  );

  // Its tables, then the menu through table 1; the bare address stays closed.
  await card.getByRole('button', { name: 'Tables' }).click();
  await page.getByLabel('Numéros ou noms').fill('1-3');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByText('Ajoutée(s)').waitFor();
  const link = String(await page.locator('[data-table="1"] .a-link').textContent());
  const phone = await (
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      locale: 'fr-FR',
    })
  ).newPage();
  await phone.goto(link);
  await phone.getByRole('heading', { name: 'Le Port Gourmand' }).waitFor();
  await phone.getByText('Table 1').first().waitFor();
  await phone.goto(`${site.url}/le-port-gourmand`);
  await phone.getByText('Ce lien ne correspond à aucun menu').waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});
