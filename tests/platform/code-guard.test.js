// @ts-check
/**
 * Table-code guesses are slowed (#17, ADR-0004): at most 20 requests carrying a table code per
 * device, café and table a minute; above it the code counts as wrong (boot) or the order is
 * refused with "ask your waiter" (orders). Through the real Worker, with a stand-in for
 * Cloudflare's Rate Limiting binding.
 */
import assert from 'node:assert/strict';
import { test, before } from 'node:test';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { handleCreateOrder } from '../../platform/shell/src/orders-api.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';
import { clearNotice } from '../../platform/shell/src/privacy.js';
import { seedSql, noticeSql } from '../../tools/seed/seed.js';
import { buildRelease } from '../../tools/release/build.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://digimenu.example';
// A Wednesday morning: the demo café is open.
const OPEN = new Date('2026-11-18T10:30:00Z');
/** @type {string} */
let site;

before(async () => {
  site = mkdtempSync(path.join(tmpdir(), 'dm-site-'));
  await buildRelease({ version: '0.1.0', out: site });
});

const assets = {
  /** @param {Request} request */
  async fetch(request) {
    const p = new URL(request.url).pathname;
    const file = path.join(site, p);
    return existsSync(file) && file.startsWith(site)
      ? new Response(readFileSync(file))
      : new Response(readFileSync(path.join(site, 'index.html')));
  },
};

/** Cloudflare's Rate Limiting binding, as documented: a refused call does not count. */
function limiter(max = 20) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  /** @type {string[]} */
  const keys = [];
  return {
    keys,
    /** @param {{ key: string }} o */
    async limit({ key }) {
      keys.push(key);
      const n = counts.get(key) ?? 0;
      if (n >= max) return { success: false };
      counts.set(key, n + 1);
      return { success: true };
    },
  };
}

/** @param {any} [CODE_LIMIT] */
function setup(CODE_LIMIT = limiter()) {
  clearCaches();
  clearManifests();
  clearNotice();
  const DB = createD1().migrate();
  DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0' }));
  const env = /** @type {any} */ ({ DB, ASSETS: assets, ENVIRONMENT: 'test', CODE_LIMIT });
  /** The menu opened from a table link, from one device. @param {string} query @param {string} [ip] */
  const boot = async (query, ip = '198.51.100.7') => {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/boot?cafe=demo&${query}`, {
        headers: { 'cf-connecting-ip': ip },
      }),
      env,
      { waitUntil() {} },
    );
    return (await res.json()).table;
  };
  return { DB, env, boot, CODE_LIMIT };
}

test('after 20 table codes in a minute from one device, even the right code counts as wrong', async () => {
  const s = setup();
  for (let i = 0; i < 19; i++) assert.equal((await s.boot(`t=5&k=ZZZZZ${i % 10}`)).valid, false);
  // The 20th is still checked: the right code works.
  assert.deepEqual(await s.boot('t=5&k=7qf3k9'), { label: '5', valid: true, code: '7QF3K9' });
  // Above the limit, the right code says nothing: the menu opens without the table.
  assert.deepEqual(await s.boot('t=5&k=7qf3k9'), { label: '5', valid: false });

  // Another device, or another table, has its own count.
  assert.equal((await s.boot('t=5&k=7QF3K9', '203.0.113.9')).valid, true);
  assert.equal((await s.boot('t=3&k=ZZZZZZ')).valid, false);
  assert.equal(s.CODE_LIMIT.keys.at(-1), 'test|cafe-demo|3|198.51.100.7');

  // A link without a code, or to a table that does not exist, is never counted.
  const before = s.CODE_LIMIT.keys.length;
  await s.boot('t=5');
  await s.boot('t=999&k=7QF3K9');
  await s.boot('');
  assert.equal(s.CODE_LIMIT.keys.length, before);
  // The address is never written down, in any table.
  const tables = (
    await s.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
  ).results.map((r) => String(r.name));
  for (const t of tables) {
    const rows = await s.DB.prepare(`SELECT * FROM "${t}"`).all();
    assert.doesNotMatch(JSON.stringify(rows.results), /198\.51\.100\.7/, t);
  }
});

test('an order above the limit is refused with "ask your waiter", before its code is checked', async () => {
  const s = setup(limiter(2));
  const v = await s.DB.prepare(
    "SELECT v.id FROM variants v JOIN items i ON i.id = v.item_id WHERE json_extract(i.name, '$.fr') = 'Express'",
  ).first();
  let n = 0;
  const order = (/** @type {string} */ code) =>
    handleCreateOrder(
      new Request('https://x/api/orders', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.7' },
        body: JSON.stringify({
          cafe: 'demo',
          clientKey: `code-guard-${String(++n).padStart(6, '0')}`,
          type: 'dine_in',
          channel: 'send_order',
          table: '5',
          code,
          lines: [{ variantId: v?.id, qty: 1 }],
          lang: 'fr',
          customer: { firstName: 'Test', phone: '20 123 456' },
          noticeVersion: 1,
        }),
      }),
      s.env,
      OPEN,
    );
  assert.equal((await order('ZZZZZZ')).status, 422);
  assert.equal((await order('7QF3K9')).status, 201);
  const refused = await order('7QF3K9');
  assert.equal(refused.status, 429);
  assert.equal((await refused.json()).error, 'too_many_codes');
});

test('without the binding, or if it fails, nothing is limited', async () => {
  const none = setup(null);
  for (let i = 0; i < 25; i++) assert.equal((await none.boot('t=5&k=7QF3K9')).valid, true);
  const broken = setup({
    async limit() {
      throw new Error('limiter down');
    },
  });
  assert.equal((await broken.boot('t=5&k=7QF3K9')).valid, true);
});
