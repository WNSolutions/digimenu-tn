// @ts-check
/**
 * Tables added and removed from the staff app (D-073, #30, ADR-0004): codes, links, who may,
 * removing and putting back, a new code for a lost card, printed cards, and what customers get.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pbkdf2Sync } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';
import { expandLabels, newCode, CODE } from '../../platform/shell/src/table-codes.js';
import { seedSql } from '../../tools/seed/seed.js';
import { accountSql } from '../../tools/accounts/account.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://preview.example';
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');

test('labels: ranges, names with spaces, separators; codes in Crockford base32', () => {
  assert.deepEqual(expandLabels('9-12, T1-T2; Terrasse 1\nBar'), [
    '9',
    '10',
    '11',
    '12',
    'T1',
    'T2',
    'Terrasse-1',
    'Bar',
  ]);
  assert.deepEqual(expandLabels(' 1 - 3 '), ['1', '2', '3']);
  assert.throws(() => expandLabels('5-2'));
  assert.throws(() => expandLabels('1-500'));
  for (let i = 0; i < 50; i++) assert.match(newCode(), CODE);
});

async function setup(env0 = {}) {
  clearCaches();
  clearManifests();
  const DB = createD1().migrate();
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', status: 'live' }));
  for (const [username, role, code] of [
    ['amel', 'manager', 'CCCCCCCC34'],
    ['sami', 'staff', 'DDDDDDDD34'],
  ])
    DB.exec(accountSql({ username, name: username, role, cafe: 'demo', code }));
  const env = /** @type {any} */ ({
    DB,
    ASSETS: {
      fetch: async (/** @type {Request} */ r) =>
        new URL(r.url).pathname.endsWith('manifest.json')
          ? Response.json({
              version: '0.1.0',
              platformApi: 1,
              entry: '/r/0.1.0/app.js',
              css: '/r/0.1.0/app.css',
              modules: {},
            })
          : new Response('', { status: 404 }),
    },
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: rnd(),
    FIELD_KEY: rnd(),
    LOOKUP_KEY: rnd(),
    ...env0,
  });
  /** @param {string} user @param {string} code */
  async function person(user, code) {
    let cookie = '';
    /** @param {string} p @param {any} [body] */
    const call = async (p, body) => {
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
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: /** @type {any} */ (await res.json()) };
    };
    const salt = rnd().slice(0, 24);
    const key = pbkdf2Sync(
      'correct horse battery',
      Buffer.from(salt, 'base64'),
      310_000,
      32,
      'sha256',
    );
    const done = await call('/admin/api/auth/setup', {
      username: user,
      code,
      salt,
      iterations: 310_000,
      key: key.toString('base64'),
    });
    assert.equal(done.status, 200);
    return call;
  }
  /** The table as a customer's phone opens it. @param {string} link */
  const boot = async (link) => {
    const u = new URL(link);
    const res = await worker.fetch(
      new Request(
        `${ORIGIN}/api/boot?cafe=demo&t=${u.pathname.split('/').pop()}&k=${u.searchParams.get('k')}`,
      ),
      env,
      { waitUntil() {} },
    );
    return /** @type {any} */ (await res.json());
  };
  return { env, DB, person, boot };
}

test('a Manager adds tables with their codes, removes one, puts it back, gives one a new code', async () => {
  const { DB, person, boot } = await setup();
  const amel = await person('amel', 'CCCCCCCC34');
  const before = await amel('/admin/api/tables?cafe=demo');
  assert.equal(before.status, 200);
  const n = before.data.tables.length;
  assert.equal(before.data.test, true, 'a test address: cards are marked DEMO');

  // Adding: new tables get their own code; one already there is said so.
  const add = await amel('/admin/api/tables/add', { cafe: 'demo', labels: '40-42, Terrasse 1, 5' });
  assert.equal(add.status, 200);
  assert.deepEqual(add.data, { added: ['40', '41', '42', 'Terrasse-1'], back: [], already: ['5'] });
  const list = (await amel('/admin/api/tables?cafe=demo')).data.tables;
  assert.equal(list.length, n + 4);
  const t41 = list.find((/** @type {any} */ t) => t.label === '41');
  assert.match(t41.link, /^https:\/\/preview\.example\/demo\/t\/41\?k=[0-9A-HJKMNP-TV-Z]{6}$/);
  assert.equal((await boot(t41.link)).table?.valid, true, 'the new link opens table 41');
  const codes = list.map((/** @type {any} */ t) => new URL(t.link).searchParams.get('k'));
  assert.equal(new Set(codes).size, codes.length, 'every table has its own code');

  // Refused: bad names, twice, nothing.
  for (const [labels, error] of [
    ['a b c d e f g h i j k l m n o p q', 'bad_label'],
    ['7, 7', 'twice'],
    [' , ', 'no_label'],
    ['9-3', 'bad_range'],
  ]) {
    const r = await amel('/admin/api/tables/add', { cafe: 'demo', labels });
    assert.equal(r.status, 422);
    assert.equal(r.data.error, error, labels);
  }

  // Removing: the link stops opening the table; adding it again brings the same code back.
  assert.equal((await amel('/admin/api/tables/remove', { cafe: 'demo', label: '41' })).status, 200);
  assert.equal((await boot(t41.link)).table, null, 'a removed table does not open');
  const again = await amel('/admin/api/tables/add', { cafe: 'demo', labels: '41' });
  assert.deepEqual(again.data.back, ['41']);
  assert.equal((await boot(t41.link)).table?.valid, true, 'its card works again');

  // A lost card: a new code; the old card stops working, the new link works.
  await amel('/admin/api/tables/printed', { cafe: 'demo', labels: ['41'] });
  let row = (await amel('/admin/api/tables?cafe=demo')).data.tables.find(
    (/** @type {any} */ t) => t.label === '41',
  );
  assert.ok(row.printedAt, 'the printed card is noted');
  assert.equal(
    (await amel('/admin/api/tables/new-code', { cafe: 'demo', label: '41' })).status,
    200,
  );
  row = (await amel('/admin/api/tables?cafe=demo')).data.tables.find(
    (/** @type {any} */ t) => t.label === '41',
  );
  assert.notEqual(row.link, t41.link);
  assert.equal(row.newCodes, 1);
  assert.equal(row.printedAt, null, 'the new card is not printed yet');
  assert.equal((await boot(t41.link)).table?.valid, false, 'the old card no longer orders');
  assert.equal((await boot(row.link)).table?.valid, true);

  // Every change is in the audit log, without a code.
  const audit = (
    await DB.prepare(
      "SELECT action, target FROM audit_log WHERE category = 'tables' ORDER BY id",
    ).all()
  ).results.map((r) => `${r.action}:${r.target}`);
  assert.deepEqual(audit, [
    'tables_added:40,41,42,Terrasse-1',
    'tables_removed:41',
    'tables_added:41',
    'tables_printed:41',
    'table_new_code:41',
  ]);
  const codeNow = new URL(row.link).searchParams.get('k') ?? '';
  assert.ok(!audit.join(' ').includes(codeNow));
});

test('staff cannot change tables; production links use the public address; at most 200', async () => {
  const { DB, person } = await setup({ PUBLIC_ORIGIN: 'https://digimenu.example' });
  const sami = await person('sami', 'DDDDDDDD34');
  assert.equal((await sami('/admin/api/tables?cafe=demo')).status, 403);
  assert.equal((await sami('/admin/api/tables/add', { cafe: 'demo', labels: '50' })).status, 403);
  const amel = await person('amel', 'CCCCCCCC34');
  const list = await amel('/admin/api/tables?cafe=demo');
  assert.ok(list.data.tables[0].link.startsWith('https://digimenu.example/demo/t/'));
  assert.equal(list.data.test, false, 'a live venue on the production address: real cards');
  const n = list.data.tables.length;
  const many = await amel('/admin/api/tables/add', {
    cafe: 'demo',
    labels: `100-${100 + 200 - n}`,
  });
  assert.equal(many.status, 422);
  assert.equal(many.data.error, 'too_many');
  const count = await DB.prepare(
    "SELECT COUNT(*) AS n FROM tables WHERE cafe_id = 'cafe-demo'",
  ).first();
  assert.equal(Number(count?.n), n, 'nothing added');
  assert.equal((await amel('/admin/api/tables/remove', { cafe: 'demo', label: 'zz' })).status, 404);
  // Many at once (a restaurant's whole room): a few statements, every table with its own code.
  const room = await amel('/admin/api/tables/add', { cafe: 'demo', labels: 'R1-R120' });
  assert.equal(room.data.added.length, 120);
  const all = (await amel('/admin/api/tables?cafe=demo')).data.tables;
  const codes = all.map((/** @type {any} */ t) => new URL(t.link).searchParams.get('k'));
  assert.equal(new Set(codes).size, n + 120);
  const printed = await amel('/admin/api/tables/printed', {
    cafe: 'demo',
    labels: all.map((/** @type {any} */ t) => t.label),
  });
  assert.equal(printed.data.printed, n + 120);
  const left = await DB.prepare(
    "SELECT COUNT(*) AS n FROM tables WHERE cafe_id = 'cafe-demo' AND printed_at IS NULL",
  ).first();
  assert.equal(Number(left?.n), 0);
});
