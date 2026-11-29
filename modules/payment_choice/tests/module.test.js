// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import register, { methodsOf, METHODS } from '../client.js';
import { validate, orderCard } from '../server.js';

// The order flow end to end (refusal, storage, staff card) is in tests/platform/orders-api.test.js.

/** @type {Record<string, Record<string, string>>} */
const texts = Object.fromEntries(
  ['fr', 'ar', 'en'].map((lang) => [
    lang,
    JSON.parse(readFileSync(new URL(`../i18n/${lang}.json`, import.meta.url), 'utf8')),
  ]),
);

/** @param {any} settings */
function fields(settings, lang = 'fr') {
  /** @type {any[]} */
  const got = [];
  register(
    /** @type {any} */ ({
      key: 'payment_choice',
      settings,
      texts: (/** @type {string} */ l) => (/** @type {string} */ k) => texts[l][k] ?? k,
      contribute: (/** @type {string} */ point, /** @type {Function} */ fn) =>
        got.push([point, fn]),
    }),
  );
  return got.map(([point, fn]) => [point, fn({ lang, type: 'dine_in', table: '5' })]);
}

test('the question offers what the café accepts, in a fixed order, none chosen', () => {
  assert.deepEqual(fields({ methods: ['card', 'cash'] }), [
    [
      'checkout.fields',
      {
        fields: [
          {
            kind: 'choice',
            name: 'method',
            legend: 'Vous paierez comment ?',
            required: false,
            options: [
              { value: 'cash', label: 'Espèces' },
              { value: 'card', label: 'Carte bancaire' },
            ],
          },
        ],
      },
    ],
  ]);
  assert.equal(
    fields({ methods: ['mobile', 'cash'], required: true }, 'ar')[0][1].fields[0].required,
    true,
  );
  assert.equal(
    fields({ methods: ['mobile', 'cash'] }, 'ar')[0][1].fields[0].options[1].label,
    'الدفع عبر الهاتف',
  );
  assert.deepEqual(methodsOf({}), ['cash', 'card'], 'default');
  assert.deepEqual(fields({ methods: [] }), [], 'nothing accepted: nothing asked');
  assert.deepEqual(fields({ methods: ['cash'], required: true }), [], 'one way: nothing to choose');
});

test('the server keeps an accepted answer, refuses anything else, and needs one when required', async () => {
  const api = { settings: { methods: ['cash', 'card'] } };
  assert.deepEqual(await validate(api, { input: { method: 'cash' } }), { ext: { method: 'cash' } });
  assert.deepEqual(await validate(api, { input: null }), {});
  assert.deepEqual(await validate(api, { input: {} }), {});
  assert.deepEqual(await validate(api, { input: { method: 'mobile' } }), {
    refuse: 'payment_method',
  });
  assert.deepEqual(await validate(api, { input: { method: ['cash'] } }), {
    refuse: 'payment_method',
  });
  assert.deepEqual(await validate({ settings: { required: true } }, { input: null }), {
    refuse: 'payment_required',
  });
  // One way left (or none): the phone asked nothing, so no answer is fine even when required.
  for (const methods of [['cash'], []])
    assert.deepEqual(
      await validate({ settings: { methods, required: true } }, { input: null }),
      {},
    );
  assert.deepEqual(
    await validate({ settings: { methods: ['cash'] } }, { input: { method: 'card' } }),
    { refuse: 'payment_method' },
  );
  assert.deepEqual(orderCard({ ext: { method: 'mobile' } }), {
    fr: 'Paiement : paiement mobile',
    ar: 'الدفع: الدفع عبر الهاتف',
  });
  assert.equal(orderCard({ ext: {} }), null);
});

test('texts and settings name the same methods in all three languages', () => {
  const keys = Object.keys(texts.fr).sort();
  assert.deepEqual(Object.keys(texts.ar).sort(), keys);
  assert.deepEqual(Object.keys(texts.en).sort(), keys);
  const schema = JSON.parse(
    readFileSync(new URL('../settings.schema.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(schema.properties.methods.items.enum, [...METHODS]);
  for (const m of METHODS)
    assert.ok(texts.fr[`method.${m}`] && schema.properties.methods['x-enumLabels'][m].ar);
});
