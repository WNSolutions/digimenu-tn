// @ts-check
/**
 * Late-order reminders on the staff screen (D-073): when an order is late, and when the
 * reminder rings (5 minutes after the time it should have moved on, then every 5 minutes).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueOf, lateOrders, due, LATE_MS } from '../../platform/admin/late.js';
import { stepOf, readyNews, STEPS } from '../../core/app/order-track.js';

const T0 = Date.parse('2026-12-03T12:00:00Z');
const MIN = 60_000;
const iso = (/** @type {number} */ ms) => new Date(ms).toISOString();

/** @param {Partial<import('../../platform/admin/late.js').StaffOrder>} o */
const order = (o) => ({
  id: 'o1',
  number: 'A1',
  type: 'dine_in',
  status: 'received',
  table: '5',
  createdAt: iso(T0),
  ...o,
});

test('an order nobody takes is late 5 minutes after it arrived', () => {
  const o = order({});
  assert.deepEqual(dueOf(o, 15), { kind: 'waiting', due: T0 });
  assert.deepEqual(lateOrders([o], T0 + 4 * MIN + 59_000, 15), []);
  const [late] = lateOrders([o], T0 + 6 * MIN, 15);
  assert.equal(late.kind, 'waiting');
  assert.equal(late.minutes, 6);
  assert.equal(late.since, T0 + LATE_MS);
  // A WhatsApp order to confirm counts the same.
  assert.equal(lateOrders([order({ status: 'handoff' })], T0 + 6 * MIN, 15).length, 1);
});

test('an order being prepared is late 5 minutes after its ready time', () => {
  const o = order({
    status: 'accepted',
    acceptedAt: iso(T0 + MIN),
    readyBy: iso(T0 + 21 * MIN),
  });
  assert.deepEqual(lateOrders([o], T0 + 25 * MIN, 15), []);
  const [late] = lateOrders([o], T0 + 27 * MIN, 15);
  assert.equal(late.kind, 'cooking');
  assert.equal(late.minutes, 6, 'counted from the ready time');
  // Accepted before ready times existed: the venue's usual time from its acceptance.
  const old = order({ status: 'accepted', acceptedAt: iso(T0), readyBy: null });
  assert.deepEqual(dueOf(old, 10), { kind: 'cooking', due: T0 + 10 * MIN });
});

test('ready at a table and not served: late after 5 minutes; takeaway waits for its customer', () => {
  const at = order({ status: 'ready', readyAt: iso(T0) });
  assert.equal(lateOrders([at], T0 + 5 * MIN, 15)[0]?.kind, 'serving');
  const away = order({ status: 'ready', type: 'takeaway', readyAt: iso(T0) });
  assert.deepEqual(lateOrders([away], T0 + 60 * MIN, 15), []);
  for (const status of ['served', 'rejected', 'unconfirmed', 'cancelled'])
    assert.deepEqual(lateOrders([order({ status })], T0 + 60 * MIN, 15), [], status);
});

test('a reminder rings once, again every 5 minutes, and afresh for a new ready time', () => {
  const rung = new Map();
  const o = order({});
  const late = (/** @type {number} */ now, x = o) => lateOrders([x], now, 15);
  assert.equal(due(late(T0 + 5 * MIN), rung, T0 + 5 * MIN).length, 1, 'first time');
  assert.equal(due(late(T0 + 6 * MIN), rung, T0 + 6 * MIN).length, 0, 'not again at once');
  assert.equal(due(late(T0 + 10 * MIN), rung, T0 + 10 * MIN).length, 1, 'again after 5 minutes');
  // Taken, with a ready time: late again only 5 minutes after that time, and rings then.
  const taken = order({
    status: 'accepted',
    acceptedAt: iso(T0 + 11 * MIN),
    readyBy: iso(T0 + 26 * MIN),
  });
  assert.equal(due(late(T0 + 12 * MIN, taken), rung, T0 + 12 * MIN).length, 0);
  assert.equal(rung.size, 0, 'an order no longer late is forgotten');
  assert.equal(due(late(T0 + 31 * MIN, taken), rung, T0 + 31 * MIN).length, 1);
  // "+5 min" moved the time: a new reminder once that one passes too.
  const moved = { ...taken, readyBy: iso(T0 + 33 * MIN) };
  assert.equal(due(late(T0 + 32 * MIN, moved), rung, T0 + 32 * MIN).length, 0);
  assert.equal(due(late(T0 + 38 * MIN, moved), rung, T0 + 38 * MIN).length, 1);
});

test('the customer’s waiting screen: steps and the ready time (D-073)', () => {
  assert.deepEqual(STEPS, ['sent', 'accepted', 'ready', 'served']);
  assert.equal(stepOf('received'), 0);
  assert.equal(stepOf('handoff'), 0);
  assert.equal(stepOf('accepted'), 1);
  assert.equal(stepOf('ready'), 2);
  assert.equal(stepOf('served'), 3);
  assert.equal(stepOf('rejected'), -1);
  const t = { key: 'k', number: 'A1', at: T0, status: 'accepted', readyBy: iso(T0 + 20 * MIN) };
  assert.deepEqual(readyNews(t, T0 + 8 * MIN), { kind: 'at', at: T0 + 20 * MIN, minutes: 12 });
  assert.deepEqual(readyNews(t, T0 + 21 * MIN), { kind: 'soon' }, 'never a reproach');
  assert.equal(readyNews({ ...t, status: 'ready' }, T0), null);
  assert.equal(readyNews({ ...t, readyBy: undefined }, T0), null);
});
