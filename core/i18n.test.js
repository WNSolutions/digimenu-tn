// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import {
  translator,
  pick,
  cafeLanguages,
  chooseLanguage,
  fill,
  isLang,
  missingTranslations,
  LANGS,
} from './i18n.js';

/** @param {string} lang @returns {Record<string, string>} */
const load = (lang) => ({
  ...JSON.parse(readFileSync(new URL(`./i18n/${lang}.json`, import.meta.url), 'utf8')),
  // Parts that load on their own keep their texts in their own folders, loaded with them:
  // "Ma commande" (core/app/order-track.js) and the café's Info sheet (core/app/info-sheet.js).
  ...JSON.parse(readFileSync(new URL(`./i18n/order/${lang}.json`, import.meta.url), 'utf8')),
  ...JSON.parse(readFileSync(new URL(`./i18n/info/${lang}.json`, import.meta.url), 'utf8')),
});
const texts = Object.fromEntries(LANGS.map((l) => [l, load(l)]));

test('DigiMenu shows French and English only (D-071, ADR-0015)', () => {
  assert.deepEqual([...LANGS], ['fr', 'en']);
  assert.equal(isLang('ar'), false);
  for (const dir of ['', 'order/', 'info/', 'photos/']) {
    assert.equal(existsSync(new URL(`./i18n/${dir}ar.json`, import.meta.url)), false);
  }
});

test('French and English have exactly the same text keys', () => {
  assert.deepEqual(Object.keys(texts.en).sort(), Object.keys(texts.fr).sort());
});

test('every translation uses the same {placeholders} as French, and none is empty', () => {
  /** @param {string} s */
  const slots = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const [key, frText] of Object.entries(texts.fr)) {
    for (const lang of LANGS) {
      const value = texts[lang][key];
      assert.ok(typeof value === 'string' && value.trim() !== '', `${lang}: "${key}" is empty`);
      assert.equal(
        slots(value),
        slots(frText),
        `${lang}: "${key}" placeholders differ from French`,
      );
    }
  }
});

test('translator fills placeholders and falls back to French, then to the key', () => {
  const t = translator({ hello: 'Hello {name}' }, { hello: 'Bonjour {name}', bye: 'Au revoir' });
  assert.equal(t('hello', { name: 'Amel' }), 'Hello Amel');
  assert.equal(t('bye'), 'Au revoir');
  assert.equal(t('nope'), 'nope');
  assert.equal(fill('{a} et {b}', { a: 1 }), '1 et {b}');
});

test('pick returns the language actually used, with the French fallback', () => {
  const name = { fr: 'Bambalouni', en: 'Tunisian doughnut' };
  assert.deepEqual(pick(name, 'en'), { text: 'Tunisian doughnut', lang: 'en' });
  assert.deepEqual(pick({ fr: 'Bambalouni' }, 'en'), { text: 'Bambalouni', lang: 'fr' });
  assert.deepEqual(pick({ fr: 'Thé', en: '  ' }, 'en'), { text: 'Thé', lang: 'fr' });
  assert.deepEqual(pick(undefined, 'en'), { text: '', lang: 'en' });
});

test('chooseLanguage: saved choice, then the phone, then the café default', () => {
  const cafe = () => ({
    enabled: /** @type {import('./i18n.js').Lang[]} */ (['fr', 'en']),
    default: /** @type {const} */ ('fr'),
  });
  assert.equal(chooseLanguage(cafe(), 'en', ['fr-FR']), 'en');
  assert.equal(chooseLanguage(cafe(), 'de', ['en-GB', 'fr']), 'en');
  assert.equal(chooseLanguage(cafe(), null, ['de-DE', 'it']), 'fr');
  assert.equal(chooseLanguage({ enabled: ['fr'], default: 'fr' }, 'en', ['en-US']), 'fr');
  assert.equal(chooseLanguage({ enabled: ['fr', 'en'], default: 'en' }, null, []), 'en');
});

test('a phone or café file that still says Arabic falls back to French or English', () => {
  const old = /** @type {any} */ ({ enabled: ['fr', 'ar', 'en'], default: 'ar' });
  assert.equal(chooseLanguage(old, 'ar', ['ar-TN']), 'fr');
  assert.equal(chooseLanguage(old, 'ar', ['ar-TN', 'en']), 'en');
});

test('language checks', () => {
  assert.equal(isLang('fr'), true);
  assert.equal(isLang('en'), true);
  assert.equal(isLang('de'), false);
});

test('missingTranslations lists each enabled language without text', () => {
  const missing = missingTranslations(
    [
      { where: 'item "Bsissa"', text: { fr: 'Bsissa' } },
      { where: 'item "Thé"', text: { fr: 'Thé', en: 'Tea' } },
      { where: 'none', text: undefined },
    ],
    ['fr', 'en'],
  );
  assert.deepEqual(missing, [{ where: 'item "Bsissa"', lang: 'en' }]);
});

test('cafeLanguages leaves out a language DigiMenu no longer shows, and is never empty', () => {
  assert.deepEqual(cafeLanguages({ enabled: ['fr', 'ar', 'en'], default: 'ar' }), {
    enabled: ['fr', 'en'],
    default: 'fr',
  });
  assert.deepEqual(cafeLanguages({ enabled: ['en', 'fr'], default: 'en' }), {
    enabled: ['en', 'fr'],
    default: 'en',
  });
  assert.deepEqual(cafeLanguages({ enabled: ['ar'], default: 'ar' }), {
    enabled: ['fr'],
    default: 'fr',
  });
  assert.deepEqual(cafeLanguages(undefined), { enabled: ['fr'], default: 'fr' });
});
