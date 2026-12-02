// @ts-check
import assert from 'node:assert/strict';
import { test, before } from 'node:test';
import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';
import { seedSql } from '../../tools/seed/seed.js';
import { buildRelease } from '../../tools/release/build.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://digimenu.example';
/** @type {string} */
let site;

before(async () => {
  site = mkdtempSync(path.join(tmpdir(), 'dm-site-'));
  await buildRelease({ version: '0.1.0', out: site });
});

/** The asset layer, serving the built site from disk. */
const assets = {
  /** @param {Request} request */
  async fetch(request) {
    const p = new URL(request.url).pathname;
    const file = path.join(site, p === '/' ? 'index.html' : p);
    if (!existsSync(file) || !file.startsWith(site)) {
      return new Response(readFileSync(path.join(site, 'index.html')), {
        headers: { 'content-type': 'text/html' },
      });
    }
    return new Response(readFileSync(file));
  },
};

function setup() {
  clearCaches();
  clearManifests();
  const DB = createD1().migrate();
  DB.exec(
    seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', now: '2026-11-25T10:00:00Z' }),
  );
  /** @type {Promise<unknown>[]} */
  const waits = [];
  const env = /** @type {any} */ ({ DB, ASSETS: assets, ENVIRONMENT: 'test' });
  const ctx = { waitUntil: (/** @type {Promise<unknown>} */ p) => void waits.push(p) };
  /** @param {string} p @param {RequestInit} [init] */
  const call = (p, init) => worker.fetch(new Request(ORIGIN + p, init), env, ctx);
  return { DB, call, waits };
}

test('boot answers with the café, a valid table, the pinned release and the menu', async () => {
  const { call } = setup();
  const res = await call('/api/boot?cafe=demo&t=5&k=7qf3k9');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('set-cookie'), null, 'customer hosts set no cookies');
  const boot = await res.json();
  assert.equal(boot.v, 1);
  assert.equal(boot.cafe.slug, 'demo');
  assert.deepEqual(boot.table, { label: '5', valid: true, code: '7QF3K9' });
  assert.equal(boot.release.version, '0.1.0');
  assert.match(boot.release.entry, /^\/r\/0\.1\.0\/app\.[0-9a-f]{10}\.js$/);
  assert.equal(boot.menu.rev, 1);
  assert.ok(boot.menu.categories.length >= 6);
  assert.equal(boot.cafe.accent['--dm-cafe-accent'], '#1F6F5C');
  assert.equal(
    boot.cafe.logo,
    '/media/demo/logo.svg',
    'the logo is a static file, not a Worker call',
  );
  const wa = boot.modules.find((/** @type {any} */ m) => m.key === 'whatsapp_handoff');
  assert.match(wa.entry, /^\/r\/0\.1\.0\/m\/whatsapp_handoff\.[0-9a-f]{10}\.js$/);
  assert.equal(wa.texts.fr['action.label'], 'Commander par WhatsApp');
});

test('wrong code, unknown table and no table still open the menu', async () => {
  const { call } = setup();
  assert.deepEqual((await (await call('/api/boot?cafe=demo&t=5&k=AAAAAA')).json()).table, {
    label: '5',
    valid: false,
  });
  assert.equal((await (await call('/api/boot?cafe=demo&t=99&k=AAAAAA')).json()).table, null);
  assert.equal((await (await call('/api/boot?cafe=demo')).json()).table, null);
});

test('unknown café, bad slug and wrong method get a clear error', async () => {
  const { call } = setup();
  assert.equal((await call('/api/boot?cafe=nope')).status, 404);
  assert.equal((await call('/api/boot?cafe=../x')).status, 404);
  assert.equal((await call('/api/boot?cafe=demo', { method: 'POST' })).status, 405);
  assert.equal((await call('/api/unknown')).status, 404);
  assert.deepEqual(await (await call('/api/health')).json(), { ok: true, environment: 'test' });
});

test('a first visit in the tab is counted once, by table and language, with no personal data', async () => {
  const { call, DB, waits } = setup();
  await call('/api/boot?cafe=demo&t=5&k=7QF3K9&lang=en&nv=1');
  await call('/api/boot?cafe=demo&t=5&k=7QF3K9&lang=en&nv=1');
  await call('/api/boot?cafe=demo&t=5&k=7QF3K9&lang=en');
  await call('/api/boot?cafe=demo&lang=ar&nv=1'); // not a DigiMenu language since D-071
  await Promise.all(waits);
  const rows = (
    await DB.prepare(
      "SELECT dim, value FROM analytics_counters WHERE metric = 'visit' ORDER BY dim",
    ).all()
  ).results;
  assert.deepEqual(
    rows.map((r) => [r.dim, r.value]),
    [
      ['-|-', 1],
      ['t5|en', 2],
    ],
  );
});

test('pages that are not /api go to the static assets', async () => {
  const { call } = setup();
  const page = await call('/demo/t/5?k=7QF3K9');
  assert.match(await page.text(), /<script type="module" src="\/boot.js">/);
});

test('the release build writes hashed files, a manifest and a CSP that allows only its own style', () => {
  const manifest = JSON.parse(readFileSync(path.join(site, 'r/0.1.0/manifest.json'), 'utf8'));
  assert.ok(existsSync(path.join(site, manifest.entry)));
  assert.ok(existsSync(path.join(site, manifest.css)));
  // What a module cannot work without travels with it, so the boot can leave it out.
  assert.deepEqual(manifest.modules.google_review.needs, ['reviewUrl']);
  assert.equal(manifest.modules.loyalty.needs, undefined);
  const headers = readFileSync(path.join(site, '_headers'), 'utf8');
  assert.match(headers, /script-src 'self';/);
  assert.match(headers, /style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
  assert.match(headers, /\/r\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  // The CSP blocks style attributes: release code must not write any.
  const core = readFileSync(path.join(site, manifest.entry), 'utf8');
  assert.doesNotMatch(core, /style=/);
  // Checkout, "Ma commande", the Info sheet and the modules' item labels (#29) are files of
  // their own, loaded only when needed; the core imports nothing at start.
  const parts = readdirSync(path.join(site, 'r/0.1.0'))
    .filter((f) => f.startsWith('part.'))
    .sort();
  assert.equal(parts.length, 4);
  assert.match(parts[0], /^part\.checkout\.[A-Z0-9]+\.js$/);
  assert.match(parts[1], /^part\.info-sheet\.[A-Z0-9]+\.js$/);
  assert.match(parts[2], /^part\.item-extras\.[A-Z0-9]+\.js$/);
  assert.match(parts[3], /^part\.order-track\.[A-Z0-9]+\.js$/);
  for (const part of parts) {
    assert.ok(core.includes(`import("./${part}")`));
    assert.doesNotMatch(readFileSync(path.join(site, 'r/0.1.0', part), 'utf8'), /style=|^import/);
  }
  assert.doesNotMatch(core, /(^|[;}])import\s*[{*"]/);
  // Customer pages may not use the camera; the staff app may (scanning loyalty cards).
  assert.match(headers, /\/\*\n(.*\n)*? {2}Permissions-Policy: camera=\(\)/);
  assert.match(
    headers,
    /\/admin\/\*\n(.*\n)*? {2}! Permissions-Policy\n {2}Permissions-Policy: camera=\(self\)/,
  );
  const scan = readFileSync(path.join(site, 'admin/scan.js'), 'utf8');
  assert.match(scan, /^\/\*! jsQR \d+\.\d+\.\d+ \| Apache License 2\.0/);
  assert.doesNotMatch(readFileSync(path.join(site, 'admin/admin.js'), 'utf8'), /jsQR/);
});

test('seeding again with --replace refreshes the menu and keeps the café row and its counters', async () => {
  const { call, DB, waits } = setup();
  await call('/api/boot?cafe=demo&t=5&k=7QF3K9&lang=fr&nv=1');
  await Promise.all(waits);
  // A tree kept from an earlier session's revision 2.
  DB.exec(
    `INSERT INTO menu_sources (cafe_id, rev, source, created_at) VALUES ('cafe-demo', 2, '{"categories":[]}', '2026-11-25T11:00:00Z');`,
  );
  DB.exec(
    seedSql({
      dir: path.join(root, 'cafes/demo'),
      release: '0.1.0',
      replace: true,
      now: '2026-11-26T10:00:00Z',
    }),
  );
  clearCaches();
  const boot = await (await call('/api/boot?cafe=demo&t=5&k=7QF3K9')).json();
  assert.equal(boot.menu.rev, 1);
  const stale = await DB.prepare(
    "SELECT COUNT(*) AS n FROM menu_sources WHERE cafe_id = 'cafe-demo' AND rev > 1",
  ).first();
  assert.equal(stale?.n, 0, 'no old revision can be restored over the next one');
  const counted = await DB.prepare(
    "SELECT SUM(value) AS n FROM analytics_counters WHERE cafe_id = 'cafe-demo'",
  ).first();
  assert.equal(counted?.n, 1);
});

test('fixtures all-on and all-off (MOD-03): off loads exactly what the core alone loads', async () => {
  const { DB, call } = setup();
  const catalog = (await import('../../platform/shell/src/module-catalog.js')).MODULE_CATALOG;
  const info = JSON.parse(readFileSync(path.join(root, 'cafes/demo/info.json'), 'utf8'));
  /** The demo café's configuration with its modules set as given. @param {any} modules */
  const boot = async (modules) => {
    DB.exec(
      `UPDATE config_versions SET body = json_set(body, '$.modules', json('${JSON.stringify(modules).replaceAll("'", "''")}')) WHERE cafe_id = 'cafe-demo';`,
    );
    clearCaches();
    return /** @type {any} */ (await (await call('/api/boot?cafe=demo&t=5&k=7QF3K9')).json());
  };
  // all-on: every module in the catalogue, with the demo's settings (which fill what each needs).
  const allOn = await boot(
    Object.fromEntries(
      Object.keys(catalog).map((k) => [k, { ...(info.modules[k] ?? {}), enabled: true }]),
    ),
  );
  const withCode = Object.entries(catalog)
    .filter(([, m]) => /** @type {any} */ (m).client)
    .map(([k]) => k)
    .sort();
  assert.deepEqual(allOn.modules.map((/** @type {any} */ m) => m.key).sort(), withCode);
  // all-off: every module switched off; core only: no modules at all.
  const allOff = await boot(
    Object.fromEntries(Object.keys(catalog).map((k) => [k, { enabled: false }])),
  );
  const coreOnly = await boot({});
  assert.deepEqual(allOff.modules, []);
  assert.deepEqual(coreOnly.modules, []);
  assert.deepEqual(allOff.release, coreOnly.release, 'the same files to load');
  const size = (/** @type {any} */ b) => Buffer.byteLength(JSON.stringify(b));
  assert.ok(
    Math.abs(size(allOff) - size(coreOnly)) <= 2048,
    `within 2 KB: ${size(allOff)} vs ${size(coreOnly)}`,
  );
  // Item data of a switched-off module stays stored, and never reaches the page.
  const exts = (/** @type {any} */ b) =>
    b.menu.categories.flatMap((/** @type {any} */ c) =>
      c.groups.flatMap((/** @type {any} */ g) =>
        g.items.filter((/** @type {any} */ it) => it.ext).map((/** @type {any} */ it) => it.ext),
      ),
    );
  assert.ok(
    exts(allOn).some((/** @type {any} */ e) => e.photos),
    'the demo has photos',
  );
  assert.deepEqual(exts(allOff), [], 'no trace when off');
  assert.ok(size(allOn) > size(allOff));
});

test('a café configuration written before D-071 never offers Arabic', async () => {
  const { DB, call } = setup();
  const row = /** @type {any} */ (
    await DB.prepare(
      "SELECT v.cafe_id, v.version_no, v.body FROM config_versions v JOIN cafes c ON c.id = v.cafe_id AND v.version_no = c.active_config_version WHERE c.slug = 'demo'",
    ).first()
  );
  const old = JSON.parse(String(row.body));
  old.languages = { enabled: ['fr', 'ar', 'en'], default: 'ar' };
  old.names = { ...old.names, ar: 'x' };
  await DB.prepare('UPDATE config_versions SET body = ?1 WHERE cafe_id = ?2 AND version_no = ?3')
    .bind(JSON.stringify(old), row.cafe_id, row.version_no)
    .run();
  clearCaches();
  const boot = await (await call('/api/boot?cafe=demo')).json();
  assert.deepEqual(boot.cafe.languages, { enabled: ['fr', 'en'], default: 'fr' });
});
