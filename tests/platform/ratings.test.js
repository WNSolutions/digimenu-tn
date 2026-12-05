// @ts-check
/**
 * Ratings of the service (D-073): once served, the customer rates it once, 1 to 5 stars and an
 * optional comment; the Manager reads them in "Avis"; staff see the stars on the order; the
 * customer's own words are exported with their record and emptied when they are erased.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';
import { handleCreateOrder, handleOrderRating } from '../../platform/shell/src/orders-api.js';
import { eraseCustomer } from '../../platform/shell/src/customer-erase.js';
import { clearNotice } from '../../platform/shell/src/privacy.js';
import { localDayHour } from '../../platform/shell/src/clock.js';
import { seedSql, noticeSql } from '../../tools/seed/seed.js';
import { accountSql } from '../../tools/accounts/account.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://preview.example';
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
/** A time the demo café is open at. */
const OPEN = new Date('2026-11-18T10:30:00Z');
/** @type {Record<string, string>} */
const CODES = { amel: 'CCCCCCCC34', sami: 'DDDDDDDD34' };

async function setup() {
  clearCaches();
  clearManifests();
  clearNotice();
  const DB = createD1().migrate();
  DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', status: 'live' }));
  DB.exec(
    accountSql({ username: 'amel', name: 'Amel', role: 'manager', cafe: 'demo', code: CODES.amel }),
  );
  DB.exec(
    accountSql({ username: 'sami', name: 'Sami', role: 'staff', cafe: 'demo', code: CODES.sami }),
  );
  const env = /** @type {any} */ ({
    DB,
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: rnd(),
    FIELD_KEY: rnd(),
    LOOKUP_KEY: rnd(),
  });
  /** @param {string} p @param {any} [body] @param {string} [cookie] */
  const call = async (p, body, cookie) => {
    /** @type {Record<string, string>} */
    const headers = body ? { 'content-type': 'application/json', origin: ORIGIN } : {};
    if (cookie) headers.cookie = cookie;
    const res = await worker.fetch(
      new Request(ORIGIN + p, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
      { waitUntil() {} },
    );
    return { status: res.status, data: /** @type {any} */ (await res.json().catch(() => null)) };
  };
  /** @param {string} user */
  async function person(user) {
    const done = await worker.fetch(
      new Request(`${ORIGIN}/admin/api/auth/setup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({
          username: user,
          code: CODES[user],
          salt: rnd().slice(0, 24),
          iterations: 310_000,
          key: rnd(),
        }),
      }),
      env,
      { waitUntil() {} },
    );
    assert.equal(done.status, 200);
    const cookie = String(done.headers.get('set-cookie')).split(';')[0];
    return (/** @type {string} */ p, /** @type {any} */ body = undefined) => call(p, body, cookie);
  }
  const v = await DB.prepare(
    "SELECT v.id FROM variants v JOIN items i ON i.id = v.item_id WHERE json_extract(i.name, '$.fr') = 'Express'",
  ).first();
  /** @param {string} key @param {Date} [at] */
  const order = async (key, at = new Date()) => {
    const res = await handleCreateOrder(
      new Request('https://x/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          cafe: 'demo',
          clientKey: key,
          type: 'takeaway',
          channel: 'whatsapp_handoff',
          lines: [{ variantId: v?.id, qty: 1 }],
          noticeVersion: 1,
          lang: 'fr',
          customer: { firstName: 'Rim', phone: '22 333 444' },
          consents: { orderUpdates: true },
        }),
      }),
      env,
      // Sent while the demo café is open, whatever the time the tests run at; then dated `at`.
      OPEN,
    );
    assert.equal(res.status, 201);
    const o = /** @type {any} */ (await res.json());
    const id = o.order?.id ?? o.id;
    await DB.prepare('UPDATE orders SET day = ?1, created_at = ?2 WHERE id = ?3')
      .bind(localDayHour(new Date()).day, at.toISOString(), id)
      .run();
    return { id, number: o.number };
  };
  /** @param {any} body @param {Date} [now] */
  const rate = async (body, now = new Date()) => {
    const res = await handleOrderRating(
      new Request('https://x/api/orders/rating', { method: 'POST', body: JSON.stringify(body) }),
      env,
      now,
    );
    return { status: res.status, data: /** @type {any} */ (await res.json()) };
  };
  return { DB, env, call, person, order, rate };
}

test('a served order is rated once, 1 to 5 stars and a comment; the phone knows it rated', async () => {
  const s = await setup();
  const key = 'rate-test-000000001';
  const { id } = await s.order(key);
  const sami = await s.person('sami');
  assert.equal((await s.rate({ cafe: 'demo', key, stars: 5 })).data.error, 'not_served');
  await sami('/admin/api/orders/status', { cafe: 'demo', id, status: 'accepted' });
  await sami('/admin/api/orders/status', { cafe: 'demo', id, status: 'served' });

  for (const stars of [0, 6, 2.5, 'x'])
    assert.equal((await s.rate({ cafe: 'demo', key, stars })).status, 400, String(stars));
  const done = await s.rate({
    cafe: 'demo',
    key,
    stars: 4,
    comment: `  Très bon, merci !\u0007 ${'x'.repeat(600)}`,
  });
  assert.equal(done.status, 201);
  assert.deepEqual(done.data, { rated: 4 });
  const row = await s.DB.prepare('SELECT stars, comment FROM ratings WHERE order_id = ?1')
    .bind(id)
    .first();
  assert.equal(row?.stars, 4);
  assert.equal(String(row?.comment).length, 500, 'at most 500 characters');
  assert.ok(String(row?.comment).startsWith('Très bon, merci ! '), 'trimmed, no control character');
  assert.equal((await s.rate({ cafe: 'demo', key, stars: 1 })).data.error, 'already_rated');

  // The phone is told, so the form is not shown again; staff see the stars on the order.
  const news = await s.call(`/api/orders/status?cafe=demo&key=${key}`);
  assert.equal(news.data.rated, 4);
  const list = (await sami('/admin/api/orders?cafe=demo')).data.orders;
  assert.equal(list.find((/** @type {any} */ o) => o.id === id).rating, 4);

  // A day later it is too late.
  const late = 'rate-test-000000002';
  const old = await s.order(late, new Date(Date.now() - 25 * 60 * 60_000));
  await s.DB.prepare("UPDATE orders SET status = 'served' WHERE id = ?1").bind(old.id).run();
  assert.equal((await s.rate({ cafe: 'demo', key: late, stars: 5 })).data.error, 'too_late');

  // Where no privacy notice is published, the stars are kept and the words are not.
  const quiet = 'rate-test-000000003';
  const q = await s.order(quiet);
  await s.DB.prepare("UPDATE orders SET status = 'served' WHERE id = ?1").bind(q.id).run();
  s.DB.exec(
    'PRAGMA foreign_keys = OFF; DELETE FROM privacy_notice_versions; PRAGMA foreign_keys = ON;',
  );
  clearNotice();
  assert.equal(
    (await s.rate({ cafe: 'demo', key: quiet, stars: 3, comment: 'Bonjour' })).status,
    201,
  );
  const kept = await s.DB.prepare('SELECT stars, comment FROM ratings WHERE order_id = ?1')
    .bind(q.id)
    .first();
  assert.deepEqual({ ...kept }, { stars: 3, comment: '' });
});

test('the Manager reads the ratings in "Avis"; staff do not; erasing a customer empties their words', async () => {
  const s = await setup();
  const sami = await s.person('sami');
  const amel = await s.person('amel');
  for (const [i, stars] of [5, 4, 4, 2].entries()) {
    const key = `rate-avis-00000000${i}`;
    const { id } = await s.order(key);
    await sami('/admin/api/orders/status', { cafe: 'demo', id, status: 'accepted' });
    await sami('/admin/api/orders/status', { cafe: 'demo', id, status: 'served' });
    assert.equal(
      (await s.rate({ cafe: 'demo', key, stars, comment: stars === 2 ? 'Trop long' : '' })).status,
      201,
    );
  }
  assert.equal((await sami('/admin/api/ratings?cafe=demo')).status, 403);
  const avis = await amel('/admin/api/ratings?cafe=demo&days=30');
  assert.equal(avis.status, 200);
  assert.equal(avis.data.count, 4);
  assert.equal(avis.data.average, 3.8);
  assert.deepEqual(avis.data.perStar, { 1: 0, 2: 1, 3: 0, 4: 2, 5: 1 });
  assert.equal(avis.data.latest.length, 4);
  const words = avis.data.latest.find((/** @type {any} */ r) => r.stars === 2);
  assert.equal(words.comment, 'Trop long');
  assert.ok(words.number && words.takeaway === true);
  assert.ok(!JSON.stringify(avis.data).includes('Rim'), 'no name');
  assert.ok(!JSON.stringify(avis.data).includes('333'), 'no phone number');

  // The customer's export carries their ratings; erasing them empties their words.
  const customer = await s.DB.prepare('SELECT id, phone_idx FROM customers LIMIT 1').first();
  await eraseCustomer(/** @type {any} */ (s.env), /** @type {any} */ (customer), {
    suppress: false,
    now: new Date(),
  });
  const left = (await s.DB.prepare('SELECT stars, comment FROM ratings').all()).results;
  assert.equal(left.length, 4, 'the stars stay, with no one behind them');
  assert.ok(left.every((r) => r.comment === ''));
});
