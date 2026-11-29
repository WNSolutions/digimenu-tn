// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import register, { photoOf } from '../client.js';

// Drawing (lazy, data-saving mode, failures) is the core's: core/app/item-extras.test.js. The
// server's check that the café has the photo: tests/platform/item-ext.test.js.

test('the item’s photo name, and nothing for anything else', () => {
  assert.equal(photoOf({ photo: 'jus-orange' }), 'jus-orange');
  for (const bad of [undefined, {}, { photo: '' }, { photo: 'A.webp' }, { photo: '../x' }, 'x'])
    assert.equal(photoOf(bad), null, JSON.stringify(bad));
  /** @type {[string, Function][]} */
  const got = [];
  register(
    /** @type {any} */ ({
      contribute: (/** @type {string} */ point, /** @type {Function} */ fn) =>
        got.push([point, fn]),
    }),
  );
  assert.deepEqual(
    got.map(([p]) => p),
    ['menu.itemMedia'],
  );
  assert.deepEqual(got[0][1]({ ext: { photo: 'express' } }), { photo: 'express' });
  assert.equal(got[0][1]({ ext: { photo: 'Express' } }), null);
});
