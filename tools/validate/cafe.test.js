// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCafe, formatReport } from './cafe.js';

const demoDir = fileURLToPath(new URL('../../cafes/demo', import.meta.url));

/** A copy of the demo café as a real café's folder: cafes/<slug>/onboarding + media/<slug>. */
function realCafe(slug = 'essai') {
  const repo = mkdtempSync(path.join(tmpdir(), 'dm-onboard-'));
  const dir = path.join(repo, 'cafes', slug, 'onboarding');
  mkdirSync(dir, { recursive: true });
  for (const f of ['menu.csv', 'tables.csv']) cpSync(path.join(demoDir, f), path.join(dir, f));
  const info = JSON.parse(readFileSync(path.join(demoDir, 'info.json'), 'utf8'));
  info.slug = slug;
  info.status = 'onboarding';
  writeFileSync(path.join(dir, 'info.json'), JSON.stringify(info));
  cpSync(path.join(demoDir, 'media'), path.join(repo, 'media', slug), { recursive: true });
  return { dir, media: path.join(repo, 'media'), info };
}

test('the demo café is ready; the report names counts, never check codes', () => {
  const r = checkCafe(demoDir);
  assert.deepEqual(r.errors, []);
  assert.equal(r.counts.tables, 12);
  assert.equal(r.counts.tablesWithCode, 12);
  assert.ok(r.counts.items > 0);
  const text = formatReport(r);
  assert.match(text, /Ready to load/);
  for (const line of readFileSync(path.join(demoDir, 'tables.csv'), 'utf8').split('\n').slice(1))
    if (line) assert.ok(!text.includes(line.split(';')[1]), 'no check code in the report');
});

test('a real café folder with its media in media/<slug>/ is ready, and --live too', () => {
  const c = realCafe();
  assert.deepEqual(checkCafe(c.dir, { media: c.media }).errors, []);
  assert.deepEqual(checkCafe(c.dir, { media: c.media, live: true }).errors, []);
});

test('every problem is found at once, in plain words', () => {
  const c = realCafe();
  const info = { ...c.info, slug: 'autre' };
  info.languages = { enabled: ['fr'], default: 'en' };
  info.modules = { ...info.modules, mystery: { enabled: true }, send_order: { enabled: false } };
  info.modules.loyalty = { enabled: true, settings: { stampsNeeded: 1 } };
  writeFileSync(path.join(c.dir, 'info.json'), JSON.stringify(info));
  const menu = readFileSync(path.join(c.dir, 'menu.csv'), 'utf8').split('\n');
  menu[1] = menu[1].replace('1,500', '1500');
  writeFileSync(path.join(c.dir, 'menu.csv'), menu.join('\n'));
  writeFileSync(path.join(c.dir, 'tables.csv'), 'label;code\n1;7QF3K2\n1;M4XH8D\nT 2;OOOOOO\n3;\n');
  const r = checkCafe(c.dir, { media: c.media, live: true });
  const has = (/** @type {RegExp} */ re) =>
    assert.ok(
      r.errors.some((e) => re.test(e)),
      `${re}\n${r.errors.join('\n')}`,
    );
  has(/folder is "essai" but info.json says slug "autre"/);
  has(/default language "en" is not among/);
  has(/modules\.mystery is not a module/);
  has(/goes through "send_order", which is not switched on/);
  has(/modules\.loyalty\.settings\/stampsNeeded: should be at least 2/);
  has(/menu\.csv row 2: "Express": "1500" could mean/);
  has(/table "1" appears twice/);
  has(/"T 2" is not a table label/);
  has(/1 table\(s\) have no check code/);
});

test('missing media and too heavy files are errors; without --media they are warnings', () => {
  const c = realCafe();
  writeFileSync(path.join(c.media, 'essai', 'logo.svg'), 'x'.repeat(31 * 1024));
  const r = checkCafe(c.dir, { media: c.media });
  assert.ok(
    r.errors.some((e) => /logo media\/essai\/logo\.svg weighs 31 KB: at most 30 KB/.test(e)),
  );
  const none = checkCafe(c.dir, { media: path.join(c.media, '..', 'nothing') });
  assert.ok(
    none.errors.some((e) =>
      /photo "express", but media\/essai\/items\/express\.webp is missing/.test(e),
    ),
  );
});

test('a café with no tables yet can be checked, but not opened', () => {
  const c = realCafe();
  writeFileSync(path.join(c.dir, 'tables.csv'), 'label;code\n');
  assert.deepEqual(checkCafe(c.dir, { media: c.media }).errors, []);
  assert.ok(
    checkCafe(c.dir, { media: c.media, live: true }).errors.some((e) => /no table yet/.test(e)),
  );
});

test('the onboarding template, copied to a folder of its slug, is ready to fill in', () => {
  const repo = mkdtempSync(path.join(tmpdir(), 'dm-template-'));
  const dir = path.join(repo, 'cafes', 'mon-cafe', 'onboarding');
  cpSync(fileURLToPath(new URL('../../cafes/_template', import.meta.url)), dir, {
    recursive: true,
  });
  const r = checkCafe(dir);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /no table yet/.test(w)));
});
