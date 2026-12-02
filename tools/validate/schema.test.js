// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { validate } from './schema.js';

const cafeSchema = JSON.parse(
  readFileSync(new URL('../../core/schemas/cafe-config.schema.json', import.meta.url), 'utf8'),
);
const demo = () =>
  JSON.parse(readFileSync(new URL('../../cafes/demo/info.json', import.meta.url), 'utf8'));

test('the demo café passes the café schema', () => {
  assert.deepEqual(validate(cafeSchema, demo()), []);
});

test('each problem is named with its place in the file', () => {
  const bad = demo();
  bad.slug = 'admin';
  bad.languages.enabled = ['fr', 'ar'];
  bad.hours.mon = [['25:00', '23:00']];
  bad.info.mapUrl = 'not a link';
  bad.modules['Bad Key'] = { enabled: true };
  bad.surprise = 1;
  delete bad.release;
  const errors = validate(cafeSchema, bad);
  const at = (/** @type {string} */ p) => errors.filter((e) => e.path === p).map((e) => e.message);
  assert.match(at('/slug').join(), /reserved/);
  assert.match(at('/languages/enabled/1').join(), /one of "fr", "en"/);
  assert.match(at('/hours/mon/0/0').join(), /expected form/);
  assert.match(at('/info/mapUrl').join(), /web address/);
  assert.match(at('/modules/Bad Key').join(), /not an allowed name/);
  assert.match(at('/surprise').join(), /not a known field/);
  assert.match(at('/').join(), /"release" is missing/);
});

test('types, lengths, ranges, arrays, oneOf and const', () => {
  const schema = {
    type: 'object',
    properties: {
      n: { type: 'integer', minimum: 1, maximum: 3 },
      s: { type: 'string', minLength: 2, maxLength: 3 },
      a: { type: 'array', items: { type: 'string' }, minItems: 1, uniqueItems: true },
      o: { oneOf: [{ type: 'string' }, { type: 'array' }] },
      c: { const: 0 },
    },
  };
  assert.deepEqual(validate(schema, { n: 2, s: 'ab', a: ['x'], o: 'x', c: 0 }), []);
  const errors = validate(schema, { n: 2.5, s: 'abcd', a: ['x', 'x'], o: 1, c: 1 });
  assert.deepEqual(
    errors.map((e) => e.path),
    ['/n', '/s', '/a', '/o', '/c'],
  );
});

test('a keyword the checker does not know is reported, never ignored', () => {
  const errors = validate({ type: 'object', properties: { x: { multipleOf: 2 } } }, { x: 3 });
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /"multipleOf" is not supported/);
});
