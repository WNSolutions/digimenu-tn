// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTracked, saveTracked, nextCheck, KEEP_MS, FINAL } from './order-store.js';

/** A Storage-like map. */
function memory() {
  const m = new Map();
  return /** @type {Storage} */ (
    /** @type {unknown} */ ({
      getItem: (/** @type {string} */ k) => m.get(k) ?? null,
      setItem: (/** @type {string} */ k, /** @type {string} */ v) => m.set(k, String(v)),
      removeItem: (/** @type {string} */ k) => m.delete(k),
    })
  );
}

test('the last order is kept on this phone for 3 hours, per café', () => {
  const s = memory();
  const at = Date.parse('2026-11-25T12:00:00Z');
  saveTracked(s, 'demo', { key: 'k'.repeat(20), number: 'A12', at, status: 'accepted' });
  assert.deepEqual(loadTracked(s, 'demo', at + 60_000), {
    key: 'k'.repeat(20),
    number: 'A12',
    at,
    status: 'accepted',
  });
  assert.equal(loadTracked(s, 'other', at), null, 'another café does not see it');
  assert.equal(loadTracked(s, 'demo', at + KEEP_MS + 1), null, 'too old');
  assert.equal(loadTracked(s, 'demo', at - 1), null, 'a clock that went back');
  saveTracked(s, 'demo', null);
  assert.equal(loadTracked(s, 'demo', at), null);
  assert.equal(loadTracked(null, 'demo', at), null, 'no storage');
});

test('a damaged or strange entry is ignored or read safely', () => {
  const s = memory();
  s.setItem('dm:demo:order', '{not json');
  assert.equal(loadTracked(s, 'demo', 0), null);
  s.setItem('dm:demo:order', JSON.stringify({ key: 'k', number: 12, at: 0 }));
  assert.equal(loadTracked(s, 'demo', 0), null);
  s.setItem('dm:demo:order', JSON.stringify({ key: 'k', number: 'A1', at: 0, status: '<b>' }));
  assert.equal(loadTracked(s, 'demo', 0)?.status, 'received');
});

test('without the live line: a check every 30 seconds for the first hour (D-073)', () => {
  const t = { key: 'k'.repeat(20), number: 'A1', at: 0, status: 'received' };
  assert.equal(nextCheck(t, 0), 30_000);
  assert.equal(nextCheck({ ...t, checked: 40_000 }, 50_000), 20_000);
  assert.equal(nextCheck({ ...t, checked: 40_000 }, 90_000), 0, 'due: the page was hidden');
  assert.equal(nextCheck({ ...t, checked: 59 * 60_000 }, 60 * 60_000 + 1), null, 'then tap');
  assert.deepEqual(FINAL, ['served', 'rejected', 'cancelled'], '"unconfirmed" can still change');
});

test('when it was last checked is kept with the order', () => {
  const s = memory();
  const t = { key: 'k'.repeat(20), number: 'A1', at: 1000, status: 'accepted', checked: 5000 };
  saveTracked(s, 'demo', t);
  assert.deepEqual(loadTracked(s, 'demo', 6000), t);
  saveTracked(s, 'demo', { ...t, checked: 10 });
  assert.equal(loadTracked(s, 'demo', 6000)?.checked, undefined, 'a check before the order');
  // The ready time staff gave (D-073) is kept; a broken one is not.
  saveTracked(s, 'demo', { ...t, readyBy: '2026-12-03T13:45:00Z' });
  assert.equal(loadTracked(s, 'demo', 6000)?.readyBy, '2026-12-03T13:45:00Z');
  saveTracked(s, 'demo', { ...t, readyBy: 'soon' });
  assert.equal(loadTracked(s, 'demo', 6000)?.readyBy, undefined);
});
