// @ts-check
/**
 * No café-specific code (MOD-15): the toolkit's runtime code (core/, platform/, modules/) never
 * names a real café. A café differs only by its data and configuration.
 *
 * Real cafés' slugs are not in this public repository (D-022). The check reads them from
 * `CAFE_SLUGS` (comma-separated), which the private deploy repository sets from its own `cafes/`
 * folders when it runs this file; here it also checks any café folder other than the demo. The
 * demo café is part of the toolkit itself, so its slug is not checked.
 *
 * To fix a failure: move the café's difference into its configuration (`cafes/<café>/info.json`)
 * or a module setting, and remove the name from the code.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SLUG = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;
const CODE = /\.(js|mjs|json|css|html)$/;

/**
 * Where a café's slug appears as a word of its own in a text: quoted, or between slashes.
 * @param {string} text
 * @param {string[]} slugs
 */
export function slugHits(text, slugs) {
  return slugs.filter((s) => new RegExp(`['"\`/]${s}['"\`/]`).test(text));
}

/** @param {string} dir @returns {string[]} */
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory())
      return name === 'tests' || name === 'node_modules' ? [] : files(p);
    return CODE.test(name) && !name.endsWith('.test.js') ? [p] : [];
  });
}

test('the check finds a café named in code, quoted or in a path', () => {
  assert.deepEqual(slugHits("if (cafe.slug === 'jobi') return;", ['jobi']), ['jobi']);
  assert.deepEqual(slugHits('fetch(`/media/jobi/logo.webp`)', ['jobi']), ['jobi']);
  assert.deepEqual(slugHits('const jobiStyle = 1; // a word, not a slug', ['jobi']), []);
});

test('no real café is named in core/, platform/ or modules/ (MOD-15)', () => {
  const fromEnv = (process.env.CAFE_SLUGS ?? '').split(',').map((s) => s.trim());
  const fromFolders = readdirSync(path.join(root, 'cafes')).filter(
    (n) =>
      n !== 'demo' && !n.startsWith('_') && statSync(path.join(root, 'cafes', n)).isDirectory(),
  );
  const slugs = [...new Set([...fromEnv, ...fromFolders])].filter(
    (s) => SLUG.test(s) && s !== 'demo',
  );
  /** @type {string[]} */
  const found = [];
  for (const dir of ['core', 'platform', 'modules'])
    for (const file of files(path.join(root, dir)))
      for (const slug of slugHits(readFileSync(file, 'utf8'), slugs))
        found.push(`${path.relative(root, file)} names "${slug}"`);
  assert.deepEqual(found, [], 'move the café-specific part into its configuration');
});
