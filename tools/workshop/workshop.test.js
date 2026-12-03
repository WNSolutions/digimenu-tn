// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERRORS, plantError, workshop, wipeSql, repinSql } from './workshop.js';
import { importMenuCsv } from '../import/menu-csv.js';
import { seedSql } from '../seed/seed.js';
import { createD1 } from '../../tests/support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const csv = readFileSync(path.join(root, 'cafes/demo/menu.csv'), 'utf8');
const BASE = 'https://preview.example';

/** @param {string} text @param {string} fr */
const itemOf = (text, fr) =>
  importMenuCsv(text)
    .source.categories.flatMap((c) => c.groups.map((g) => ({ c, g })))
    .flatMap(({ c, g }) => g.items.map((it) => ({ c, g, it })))
    .find((x) => x.it.name.fr === fr);

test('each planted error changes one thing, and the menu still imports cleanly', () => {
  const [price, translation, item] = ERRORS.map((e) => plantError(csv, e));
  for (const planted of [price, translation, item])
    assert.deepEqual(importMenuCsv(planted).skipped, []);
  assert.equal(itemOf(price, 'Express')?.it.variants[0].price, 15000);
  assert.equal(itemOf(csv, 'Express')?.it.variants[0].price, 1500, 'the demo is untouched');
  assert.equal(itemOf(translation, 'Thé vert')?.it.name.en, undefined);
  assert.equal(itemOf(item, 'Croissant')?.c.title.fr, 'Jus et boissons');
  assert.equal(itemOf(item, 'Croissant')?.g.title?.fr, 'Fraîches');
});

test('practice cafés: prepared, then reset between groups with new codes and nothing left over', async () => {
  const DB = createD1().migrate();
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0' }));
  const first = workshop({ groups: 3, release: '0.1.0', base: BASE });
  DB.exec(first.sql);
  const cafes = (
    await DB.prepare(
      "SELECT slug, status, pinned_release FROM cafes WHERE slug LIKE 'atelier-%' ORDER BY slug",
    ).all()
  ).results;
  assert.deepEqual(
    cafes.map((c) => ({ ...c })),
    ['atelier-01', 'atelier-02', 'atelier-03'].map((slug) => ({
      slug,
      status: 'demo',
      pinned_release: '0.1.0',
    })),
  );
  assert.deepEqual(
    first.cafes.map((c) => [c.user, c.error.key]),
    [
      ['atelier01', 'price'],
      ['atelier02', 'translation'],
      ['atelier03', 'item'],
    ],
  );
  assert.equal(
    first.cafes[0].link,
    `${BASE}/atelier-01/t/3?k=QR4T9W`.replace('QR4T9W', first.cafes[0].link.split('k=')[1]),
  );
  assert.match(first.sheet, /\| `atelier01` \| \*\*`[A-Z0-9]{10}`\*\* \|/);
  const manager = await DB.prepare(
    "SELECT m.role, m.cafe_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.username = 'atelier02'",
  ).first();
  assert.deepEqual({ ...manager }, { role: 'manager', cafe_id: 'cafe-atelier-02' });

  // Group A works: an order, a password, a session, a menu change.
  const id = "(SELECT id FROM users WHERE username = 'atelier01')";
  DB.exec(`
    UPDATE users SET password_hash = 'x', must_change_password = 0 WHERE id = ${id};
    INSERT INTO sessions (token_sha256, user_id, remember, created_at, last_seen_at, expires_at) VALUES ('t1', ${id}, 0, '2026-12-15T09:00:00Z', '2026-12-15T09:00:00Z', '2026-12-15T21:00:00Z');
    INSERT INTO menu_changes (id, cafe_id, rev, entity, entity_id, field, before, after, actor_role, source, at) VALUES ('c1', 'cafe-atelier-01', 2, 'item', 'x', 'price', '1', '2', 'manager', 'editor', '2026-12-15T10:00:00Z');
  `);
  // Group B: the same command.
  const second = workshop({ groups: 3, release: '0.1.0', base: BASE });
  DB.exec(second.sql);
  assert.notEqual(second.cafes[0].code, first.cafes[0].code, 'new codes');
  const user = await DB.prepare(
    "SELECT password_hash FROM users WHERE username = 'atelier01'",
  ).first();
  assert.equal(user?.password_hash, null, 'group A’s password is gone');
  const live = await DB.prepare(
    "SELECT COUNT(*) AS n FROM sessions WHERE token_sha256 = 't1' AND revoked_at IS NULL",
  ).first();
  assert.equal(live?.n, 0, 'group A is signed out');
  const left = await DB.prepare("SELECT COUNT(*) AS n FROM menu_changes WHERE id = 'c1'").first();
  assert.equal(left?.n, 0, 'menu history wiped');
  const demo = await DB.prepare("SELECT COUNT(*) AS n FROM cafes WHERE slug = 'demo'").first();
  assert.equal(demo?.n, 1, 'the demo café is untouched');
});

test('only practice cafés are ever wiped; each deploy moves them with the demo', async () => {
  assert.throws(() => wipeSql('demo'), /not a practice café/);
  assert.throws(() => wipeSql('jobi'), /not a practice café/);
  for (const line of wipeSql('atelier-01')) assert.match(line, /status = 'demo'/);

  const DB = createD1().migrate();
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0' }));
  DB.exec(workshop({ groups: 2, release: '0.1.0', base: BASE }).sql);
  DB.exec(
    "INSERT INTO releases (version, status, platform_api, data_schema_min, data_schema_max, added_at) VALUES ('0.2.0', 'stable', 1, 1, 1, '2026-12-14T08:00:00Z');",
  );
  DB.exec(repinSql('0.2.0', '2026-12-14T08:00:00Z'));
  const pins = (await DB.prepare('SELECT slug, pinned_release FROM cafes ORDER BY slug').all())
    .results;
  assert.deepEqual(
    pins.map((p) => [p.slug, p.pinned_release]),
    [
      ['atelier-01', '0.2.0'],
      ['atelier-02', '0.2.0'],
      ['demo', '0.1.0'],
    ],
  );
  const history = await DB.prepare(
    "SELECT COUNT(*) AS n FROM release_pins WHERE release = '0.2.0' AND pinned_by = 'deploy'",
  ).first();
  assert.equal(history?.n, 2);
});

test('a practice café passes the café validator and never asks a participant for details', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { practiceFolder } = await import('./workshop.js');
  const { checkCafe } = await import('../validate/cafe.js');
  const { folder } = practiceFolder(1, mkdtempSync(path.join(tmpdir(), 'dm-atelier-')));
  const r = checkCafe(folder);
  const info = JSON.parse(readFileSync(path.join(folder, 'info.json'), 'utf8'));
  assert.deepEqual(info.ordering.types, { dine_in: { channel: 'send_order' } });
  assert.equal(info.ordering.dineInDetails, 'none');
  assert.equal(info.modules.loyalty.enabled, false);
  assert.equal(info.modules.whatsapp_handoff.enabled, false);
  assert.deepEqual(r.errors, []);
});
