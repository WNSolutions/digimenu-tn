// @ts-check
/**
 * The privacy notice editor, Admin only (ADR-0010 §6, US-43, issue #19): versions, refusals,
 * the order accepted with a version replaced a moment ago, the customers to ask again after a
 * new use, and the seed that only ever adds the first version. Through the real Worker.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pbkdf2Sync } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { handleCreateOrder } from '../../platform/shell/src/orders-api.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearNotice, latestNotice } from '../../platform/shell/src/privacy.js';
import { readTexts, NOTICE_LIMITS } from '../../platform/shell/src/notice-api.js';
import { seedSql, noticeSql } from '../../tools/seed/seed.js';
import { accountSql } from '../../tools/accounts/account.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://preview.example';
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const ITER = 310_000;
// A Wednesday morning: the demo café is open.
const OPEN = new Date('2026-11-18T10:30:00Z');

/** A complete set of texts, as the Admin screen sends them. @param {string} tag */
const texts = (tag) => ({
  short: {
    fr: `{cafe} et Why Not Solutions gardent votre prénom et votre numéro (${tag}).`,
    en: `{cafe} and Why Not Solutions keep your first name and number (${tag}).`,
  },
  full: {
    fr: 'Qui garde les données.\r\n\r\n\r\nComment demander une copie.',
    en: 'Who keeps the data.\n\nHow to ask for a copy.',
  },
  optIn: {
    marketing: { fr: 'Recevoir les offres de {cafe}', en: 'Receive offers from {cafe}' },
    loyalty: { fr: 'Rejoindre la fidélité', en: 'Join the loyalty card' },
  },
});

async function setup() {
  clearCaches();
  clearNotice();
  const DB = createD1().migrate();
  DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  // A real café (status live): only a real café's orders keep customer records and consents.
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', status: 'live' }));
  DB.exec(accountSql({ username: 'ahmed', name: 'Ahmed', role: 'admin', code: 'AAAAAAAA34' }));
  DB.exec(
    accountSql({
      username: 'amel',
      name: 'Amel',
      role: 'manager',
      cafe: 'demo',
      code: 'BBBBBBBB34',
    }),
  );
  const env = /** @type {any} */ ({
    DB,
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: rnd(),
    FIELD_KEY: rnd(),
    LOOKUP_KEY: rnd(),
  });

  /** A signed-in person. @param {string} user @param {string} code */
  async function person(user, code) {
    let cookie = '';
    /** @param {string} p @param {any} [body] @param {string} [origin] */
    const call = async (p, body, origin = ORIGIN) => {
      /** @type {Record<string, string>} */
      const headers = {};
      if (body) {
        headers['content-type'] = 'application/json';
        headers.origin = origin;
      }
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
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: await res.json() };
    };
    const salt = rnd().slice(0, 24);
    const key = pbkdf2Sync(
      'correct horse battery',
      Buffer.from(salt, 'base64'),
      ITER,
      32,
      'sha256',
    );
    const done = await call('/admin/api/auth/setup', {
      username: user,
      code,
      salt,
      iterations: ITER,
      key: key.toString('base64'),
    });
    assert.equal(done.status, 200);
    return call;
  }

  const v = await DB.prepare(
    "SELECT v.id FROM variants v JOIN items i ON i.id = v.item_id WHERE json_extract(i.name, '$.fr') = 'Express'",
  ).first();
  let n = 0;
  /** A takeaway order with details. @param {any} extra @param {Date} at */
  const order = (extra, at) =>
    handleCreateOrder(
      new Request('https://x/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          cafe: 'demo',
          clientKey: `notice-test-${String(++n).padStart(6, '0')}`,
          type: 'takeaway',
          channel: 'whatsapp_handoff',
          lines: [{ variantId: v?.id, qty: 1 }],
          noticeVersion: 1,
          lang: 'fr',
          customer: { firstName: 'Amél', phone: '20 123 456' },
          consents: { orderUpdates: true },
          ...extra,
        }),
      }),
      env,
      at,
    );
  return { DB, env, person, order };
}

test('Admin publishes the next version; earlier versions stay unchanged and readable', async () => {
  const s = await setup();
  const admin = await s.person('ahmed', 'AAAAAAAA34');
  const before = await admin('/admin/api/notice');
  assert.equal(before.status, 200);
  assert.deepEqual(
    before.data.versions.map((/** @type {any} */ x) => [x.version, x.publishedBy]),
    [[1, null]],
  );
  assert.deepEqual(before.data.limits, NOTICE_LIMITS);
  const v1 = before.data.versions[0];

  const sent = await admin('/admin/api/notice', { basedOn: 1, ...texts('v2') });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.version, 2);

  const after = await admin('/admin/api/notice');
  const [v2, old] = after.data.versions;
  assert.equal(v2.version, 2);
  assert.equal(v2.publishedBy, 'Ahmed');
  assert.equal(v2.newPurpose, false);
  assert.equal(v2.short.fr, texts('v2').short.fr, '{cafe} is kept: the menu fills it in');
  // Line breaks kept as "\n", at most one empty line between paragraphs.
  assert.equal(v2.full.fr, 'Qui garde les données.\n\nComment demander une copie.');
  assert.deepEqual(old, v1, 'version 1 is unchanged');
  assert.equal(after.data.askAgain, null);

  // Customers get it at once from this Worker (the others within 30 s).
  assert.equal((await latestNotice(/** @type {any} */ (s.DB), Date.now()))?.version, 2);
  const line = await s.DB.prepare(
    "SELECT action, target, actor_role FROM audit_log WHERE category = 'privacy'",
  ).first();
  assert.deepEqual({ ...line }, { action: 'notice_published', target: 'v2', actor_role: 'admin' });
});

test('refused: other roles, another site, missing or too long texts, a stale or unchanged version', async () => {
  const s = await setup();
  const manager = await s.person('amel', 'BBBBBBBB34');
  assert.equal((await manager('/admin/api/notice')).status, 404);
  assert.equal((await manager('/admin/api/notice', { basedOn: 1, ...texts('x') })).status, 404);
  const refused = await s.DB.prepare(
    "SELECT COUNT(*) AS n FROM audit_log WHERE category = 'privacy' AND action = 'refused'",
  ).first();
  assert.equal(refused?.n, 2, 'each attempt is logged');

  const admin = await s.person('ahmed', 'AAAAAAAA34');
  const elsewhere = await admin(
    '/admin/api/notice',
    { basedOn: 1, ...texts('x') },
    'https://evil.example',
  );
  assert.equal(elsewhere.status, 403);

  const missing = texts('x');
  missing.short.en = '   ';
  missing.optIn.loyalty.fr = '';
  missing.full.en = 'x'.repeat(NOTICE_LIMITS.full + 1);
  const invalid = await admin('/admin/api/notice', { basedOn: 1, ...missing });
  assert.equal(invalid.status, 422);
  assert.deepEqual(invalid.data.fields, ['short.en', 'full.en', 'optIn.loyalty.fr']);

  const stale = await admin('/admin/api/notice', { basedOn: 0, ...texts('x') });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.current, 1);

  assert.equal((await admin('/admin/api/notice', { basedOn: 1, ...texts('x') })).status, 201);
  const same = await admin('/admin/api/notice', { basedOn: 2, ...texts('x') });
  assert.equal(same.status, 400);
  assert.equal(same.data.error, 'unchanged');
  const versions = await s.DB.prepare('SELECT COUNT(*) AS n FROM privacy_notice_versions').first();
  assert.equal(versions?.n, 2);
});

test('the short notice and the boxes are one paragraph; the full notice keeps its paragraphs', () => {
  const x = texts('x');
  x.short.fr = '  Ligne un\n  ligne deux  ';
  const { texts: read, fields } = readTexts(x);
  assert.deepEqual(fields, []);
  assert.equal(read.short.fr, 'Ligne un ligne deux');
  assert.equal(read.full.en, 'Who keeps the data.\n\nHow to ask for a copy.');
  assert.deepEqual(Object.keys(read.optIn), ['marketing', 'loyalty']);
  assert.equal(readTexts(null).fields.length, 8, 'every text in both languages');
});

test('an order shown the version replaced less than a minute ago is accepted with that version', async () => {
  const s = await setup();
  const at = (/** @type {number} */ seconds) => new Date(OPEN.getTime() + seconds * 1000);
  s.DB.exec(
    `INSERT INTO privacy_notice_versions (version_no, short_text, full_text, opt_in_text, published_at)
     VALUES (2, '{"fr":"v2","en":"v2"}', '{"fr":"v2","en":"v2"}', '{}', '${OPEN.toISOString()}')`,
  );
  const graced = await s.order({ consents: { orderUpdates: true, marketing: true } }, at(30));
  assert.equal(graced.status, 201);
  const consents = (
    await s.DB.prepare('SELECT purpose, notice_version FROM consents ORDER BY purpose').all()
  ).results.map((r) => [r.purpose, r.notice_version]);
  assert.deepEqual(consents, [
    ['marketing', 1],
    ['order_updates', 1],
  ]);

  const late = await s.order({}, at(90));
  assert.equal(late.status, 409);
  assert.equal(/** @type {any} */ (await late.json()).error, 'notice_changed');
  assert.equal((await s.order({ noticeVersion: 2 }, at(90))).status, 201);
  assert.equal((await s.order({ noticeVersion: 3 }, at(90))).status, 409, 'no such version');
  assert.equal((await s.order({ noticeVersion: 'x' }, at(90))).status, 409);
});

test('a version with a new use counts the customers who agreed to offers under an earlier one', async () => {
  const s = await setup();
  const at = (/** @type {number} */ minutes) => new Date(OPEN.getTime() + minutes * 60_000);
  // Amél agrees to offers (v1); Karim agrees, then orders again without ticking (no longer).
  await s.order({ consents: { orderUpdates: true, marketing: true } }, at(0));
  await s.order(
    {
      customer: { firstName: 'Karim', phone: '55 987 321' },
      consents: { orderUpdates: true, marketing: true },
    },
    at(1),
  );
  await s.order({ customer: { firstName: 'Karim', phone: '55 987 321' } }, at(2));

  const admin = await s.person('ahmed', 'AAAAAAAA34');
  const sent = await admin('/admin/api/notice', { basedOn: 1, ...texts('v2'), newPurpose: true });
  assert.equal(sent.status, 201);
  const view = await admin('/admin/api/notice');
  assert.equal(view.data.versions[0].newPurpose, true);
  assert.deepEqual(view.data.askAgain, { since: 2, customers: 1 });

  // Someone agreeing under the new version is not counted.
  const sana = await s.order(
    {
      customer: { firstName: 'Sana', phone: '98 111 222' },
      consents: { orderUpdates: true, marketing: true },
      noticeVersion: 2,
    },
    at(3),
  );
  assert.equal(sana.status, 201);
  assert.equal((await admin('/admin/api/notice')).data.askAgain.customers, 1);
});

test('the seed adds only the first version: later ones are published by Admin, never by a file', async () => {
  const s = await setup();
  const admin = await s.person('ahmed', 'AAAAAAAA34');
  assert.equal((await admin('/admin/api/notice', { basedOn: 1, ...texts('v2') })).status, 201);
  // A deploy runs the seed again, with the demo file (version 1) or any other file.
  s.DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  const rows = (
    await s.DB.prepare('SELECT version_no FROM privacy_notice_versions ORDER BY version_no').all()
  ).results.map((r) => r.version_no);
  assert.deepEqual(rows, [1, 2]);
  const empty = createD1().migrate();
  empty.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  const first = await empty.prepare('SELECT COUNT(*) AS n FROM privacy_notice_versions').first();
  assert.equal(first?.n, 1, 'an empty database gets the first version');
});
