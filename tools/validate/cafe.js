#!/usr/bin/env node
// @ts-check
/**
 * Checks a café's onboarding folder before it is loaded (US-33, #25): the same files the seed
 * tool reads, checked all at once, with every problem named in plain words.
 *
 *   node tools/validate/cafe.js <folder> [--media <media folder>] [--live]
 *
 * <folder> holds info.json, menu.csv and tables.csv (the deploy repository's
 * cafes/<slug>/onboarding/, or the demo café). --media is the folder that holds <slug>/ with
 * the café's logo, cover and item photos (the deploy repository's media/). --live asks for what
 * a café needs to open: at least one table, and a check code on every table.
 *
 * Errors stop the load (exit code 1). Warnings are printed and do not fail.
 * Prints counts and file names only: never a table's check code.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { validate } from './schema.js';
import { importMenuCsv, parseCsv } from '../import/menu-csv.js';
import { buildSnapshot } from '../../core/menu/snapshot.js';
import { themeTokens, accentTokens } from '../../core/ui/accent.js';
import { needsWarnings } from '../../platform/shell/src/module-needs.js';
import { MODULE_CATALOG } from '../../platform/shell/src/module-catalog.js';
import { checkPhotos } from '../release/photos.js';
import { CODE } from '../tables/tables.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SCHEMA = JSON.parse(
  readFileSync(path.join(root, 'core/schemas/cafe-config.schema.json'), 'utf8'),
);
/** Settings of the core that sit with the modules in a configuration, but are not modules. */
const CORE_KEYS = ['languages', 'order_types', 'send_order'];
/** Modules that can carry an order (checkout.channel). */
const CHANNELS = ['send_order', 'whatsapp_handoff'];
/** The same rule as the boot page reads a table label from a link (at most 16 characters). */
const LABEL = /^[A-Za-z0-9][A-Za-z0-9-]{0,15}$/;
const LOGO_MAX = 30 * 1024;
const COVER_MAX = 120 * 1024;

/**
 * @typedef {object} CafeReport
 * @property {string} slug
 * @property {string[]} errors
 * @property {string[]} warnings
 * @property {{ categories: number, items: number, prices: number, tables: number,
 *   tablesWithCode: number, photos: number, missingTranslations: number }} counts
 */

/**
 * Checks one café folder.
 * @param {string} dir
 * @param {{ media?: string, live?: boolean }} [options]
 * @returns {CafeReport}
 */
export function checkCafe(dir, options = {}) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  const counts = {
    categories: 0,
    items: 0,
    prices: 0,
    tables: 0,
    tablesWithCode: 0,
    photos: 0,
    missingTranslations: 0,
  };
  const read = (/** @type {string} */ name) => {
    const file = path.join(dir, name);
    if (!existsSync(file)) {
      errors.push(`${name} is missing.`);
      return null;
    }
    return readFileSync(file, 'utf8');
  };

  const infoText = read('info.json');
  const menuText = read('menu.csv');
  const tablesText = read('tables.csv');
  /** @type {any} */
  let info = null;
  if (infoText !== null) {
    try {
      info = JSON.parse(infoText);
    } catch (e) {
      errors.push(`info.json is not valid JSON: ${/** @type {Error} */ (e).message}`);
    }
  }
  const slug = typeof info?.slug === 'string' ? info.slug : '';
  const report = () => ({ slug, errors, warnings, counts });
  if (!info) return report();
  // The café's media: <media>/<slug>/ in the deploy repository, or the folder's own media/
  // (the demo café keeps its invented logo and photos next to its files).
  const own = path.join(dir, 'media');
  const mediaDir =
    options.media && slug ? path.join(options.media, slug) : existsSync(own) ? own : null;
  const shown = options.media ? `media/${slug}` : `${path.basename(path.resolve(dir))}/media`;

  // 1. The configuration's shape (core/schemas/cafe-config.schema.json).
  for (const e of validate(SCHEMA, info)) errors.push(`info.json ${e.path}: ${e.message}.`);

  // 2. The folder is named after the slug (cafes/<slug>/ or cafes/<slug>/onboarding/).
  const base = path.basename(path.resolve(dir));
  const folder = base === 'onboarding' ? path.basename(path.dirname(path.resolve(dir))) : base;
  if (slug && folder !== slug)
    errors.push(
      `The folder is "${folder}" but info.json says slug "${slug}": they must be the same.`,
    );
  if (options.live && ['demo', 'fixture'].includes(info.status))
    errors.push(`A café to open cannot have status "${info.status}".`);

  // 3. Rules the schema cannot express (its $comment): languages, channels, modules.
  const langs = info.languages;
  if (langs && Array.isArray(langs.enabled) && !langs.enabled.includes(langs.default))
    errors.push(`The default language "${langs.default}" is not among the café's languages.`);
  const modules = info.modules && typeof info.modules === 'object' ? info.modules : {};
  const on = (/** @type {string} */ key) => Boolean(modules[key]?.enabled);
  for (const [type, t] of Object.entries(info.ordering?.types ?? {})) {
    for (const channel of [/** @type {any} */ (t)?.channel].flat()) {
      if (typeof channel !== 'string') continue;
      if (!CHANNELS.includes(channel))
        errors.push(
          `Order type "${type}": "${channel}" cannot carry orders (use ${CHANNELS.join(' or ')}).`,
        );
      else if (!on(channel))
        errors.push(
          `Order type "${type}" goes through "${channel}", which is not switched on in modules.`,
        );
    }
  }
  for (const [key, m] of Object.entries(modules)) {
    const entry = MODULE_CATALOG[key];
    if (!entry && !CORE_KEYS.includes(key)) {
      errors.push(`modules.${key} is not a module of this toolkit.`);
      continue;
    }
    if (!entry || !m?.enabled) continue;
    for (const need of entry.requires ?? [])
      if (!on(need) && !CORE_KEYS.includes(need))
        errors.push(`${key} needs the module ${need} switched on.`);
    const anyOf = entry.requiresAnyOf ?? [];
    if (anyOf.length && !anyOf.some(on))
      errors.push(`${key} needs one of ${anyOf.join(', ')} switched on.`);
    for (const other of entry.conflicts ?? [])
      if (on(other)) errors.push(`${key} cannot be switched on together with ${other}.`);
    const settingsSchema = settingsSchemaOf(key);
    if (settingsSchema && m.settings !== undefined)
      for (const e of validate(settingsSchema, m.settings))
        errors.push(`modules.${key}.settings${e.path === '/' ? '' : e.path}: ${e.message}.`);
  }
  const needs = Object.fromEntries(
    Object.entries(MODULE_CATALOG).map(([k, e]) => [k, /** @type {any} */ (e).needs ?? []]),
  );
  warnings.push(...needsWarnings(info, needs));
  if (on('loyalty') && info.ordering?.dineInDetails === 'none' && !info.ordering?.types?.takeaway)
    warnings.push(
      'loyalty is on, but no order ever asks for a phone number (dineInDetails "none", no takeaway): nobody can join the card.',
    );
  if (
    on('loyalty') &&
    info.modules?.loyalty?.settings?.googleWallet === true &&
    !info.branding?.walletLogo
  )
    warnings.push(
      "loyalty offers Google Wallet, but branding.walletLogo is not set: the wallet card shows the DigiMenu icon instead of the café's logo.",
    );

  // 4. Colours: the accent, and the café's theme if it has one (ADR-0012, ADR-0014).
  if (info.branding?.primaryColor) {
    const accent = accentTokens(info.branding);
    errors.push(...accent.errors.map((e) => `Colours: ${e}`));
    warnings.push(...accent.warnings.map((w) => `Colours: ${w}`));
    if (info.branding.theme) {
      const theme = themeTokens(info.branding);
      errors.push(...theme.errors.map((e) => `Theme: ${e}`));
      warnings.push(...theme.warnings.map((w) => `Theme: ${w}`));
    }
  }

  // 5. The menu, read exactly as the seed tool reads it.
  if (menuText !== null) {
    const imported = importMenuCsv(menuText, {
      languages: langs?.enabled ?? ['fr'],
      cafe: slug || 'cafe',
    });
    for (const p of imported.skipped) errors.push(`menu.csv row ${p.row}: ${p.message}`);
    for (const p of imported.warnings) warnings.push(`menu.csv row ${p.row}: ${p.message}`);
    counts.categories = imported.counts.categories;
    counts.items = imported.counts.items;
    counts.prices = imported.counts.variants;
    counts.missingTranslations = imported.missing.length;
    if (imported.missing.length)
      warnings.push(
        `${imported.missing.length} menu text(s) have no translation (the French is shown), e.g. ${imported.missing
          .slice(0, 3)
          .map((m) => `${m.lang.toUpperCase()} ${m.where}`)
          .join('; ')}.`,
      );
    if (!imported.skipped.length) {
      const { problems } = buildSnapshot(imported.source, 1);
      errors.push(...problems.map((p) => `Menu: ${p}`));
    }
    if (imported.counts.items === 0) errors.push('menu.csv has no item.');
    // Photos named in the menu must exist, checked (size, thumbnail) like the release build.
    const named = new Set();
    for (const c of imported.source.categories)
      for (const g of c.groups)
        for (const i of g.items) {
          const photo = /** @type {any} */ (i).ext?.photos?.photo;
          if (photo) named.add(photo);
        }
    if (named.size && !mediaDir)
      warnings.push(`${named.size} photo(s) named in menu.csv; not checked (no --media folder).`);
    if (named.size && mediaDir) {
      const checked = checkPhotos(path.join(mediaDir, 'items'));
      errors.push(...checked.problems.map((p) => `${shown}/items/${p}`));
      for (const name of named)
        if (!Object.hasOwn(checked.photos, name))
          errors.push(
            `menu.csv names the photo "${name}", but ${shown}/items/${name}.webp is missing.`,
          );
      counts.photos = named.size;
    }
  }

  // 6. Logo and cover files (media/<slug>/), with their size limits.
  const files = [
    ['logo', info.branding?.logo, LOGO_MAX],
    ['cover', info.branding?.theme?.cover, COVER_MAX],
    ['wallet logo', info.branding?.walletLogo, LOGO_MAX],
  ];
  for (const [what, name, max] of files) {
    if (typeof name !== 'string') continue;
    if (!mediaDir) {
      warnings.push(`The ${what} (${name}) is not checked (no --media folder).`);
      continue;
    }
    const file = path.join(mediaDir, String(name));
    if (!existsSync(file)) errors.push(`The ${what} ${shown}/${name} is missing.`);
    else if (statSync(file).size > Number(max))
      errors.push(
        `The ${what} ${shown}/${name} weighs ${Math.ceil(statSync(file).size / 1024)} KB: at most ${Number(max) / 1024} KB.`,
      );
  }

  // 7. Tables: unique labels that fit in a link, one check code each (ADR-0004).
  if (tablesText !== null) {
    const rows = parseCsv(tablesText);
    const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
    if (header[0] !== 'label' || header[1] !== 'code')
      errors.push('tables.csv must start with the line "label;code".');
    const labels = new Set();
    const codes = new Set();
    let withCode = 0;
    rows.forEach((cells, i) => {
      const label = (cells[0] ?? '').trim();
      const code = (cells[1] ?? '').trim().toUpperCase();
      if (!label && !code) return;
      const row = i + 2;
      counts.tables += 1;
      if (!LABEL.test(label))
        errors.push(
          `tables.csv row ${row}: "${label}" is not a table label (letters, digits and hyphens, at most 16).`,
        );
      else if (labels.has(label.toLowerCase()))
        errors.push(`tables.csv row ${row}: table "${label}" appears twice.`);
      labels.add(label.toLowerCase());
      if (!code) return;
      withCode += 1;
      if (!CODE.test(code))
        errors.push(`tables.csv row ${row}: table "${label}" has a check code of the wrong form.`);
      else if (codes.has(code))
        errors.push(
          `tables.csv row ${row}: table "${label}" has the same check code as another table.`,
        );
      else counts.tablesWithCode += 1;
      codes.add(code);
    });
    const missing = counts.tables - withCode;
    if (counts.tables === 0)
      (options.live ? errors : warnings).push(
        'tables.csv has no table yet: add them with tools/tables/tables.js once the café has counted them.',
      );
    else if (missing > 0)
      (options.live ? errors : warnings).push(
        `${missing} table(s) have no check code: run tools/tables/tables.js --fill.`,
      );
  }
  return report();
}

/** @param {string} key */
function settingsSchemaOf(key) {
  const file = path.join(root, 'modules', key, 'settings.schema.json');
  if (!existsSync(file)) return null;
  const schema = JSON.parse(readFileSync(file, 'utf8'));
  // Labels for the staff app (x-…) are not validation keywords.
  return strip(schema);
}

/** @param {any} v @returns {any} */
function strip(v) {
  if (Array.isArray(v)) return v.map(strip);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(
    Object.entries(v)
      .filter(([k]) => !k.startsWith('x-'))
      .map(([k, x]) => [
        k,
        k === 'properties'
          ? Object.fromEntries(Object.entries(x).map(([n, s]) => [n, strip(s)]))
          : strip(x),
      ]),
  );
}

/**
 * The report a maintainer reads.
 * @param {CafeReport} r
 */
export function formatReport(r) {
  const c = r.counts;
  const lines = [
    `Café "${r.slug || '?'}": ${c.items} items (${c.prices} prices) in ${c.categories} categories, ${c.tables} table(s) (${c.tablesWithCode} with a check code)${c.photos ? `, ${c.photos} photo(s)` : ''}.`,
  ];
  if (r.errors.length) {
    lines.push('', `${r.errors.length} error(s) to fix:`);
    for (const e of r.errors) lines.push(`  ✗ ${e}`);
  }
  if (r.warnings.length) {
    lines.push('', `${r.warnings.length} warning(s):`);
    for (const w of r.warnings) lines.push(`  ! ${w}`);
  }
  lines.push('', r.errors.length ? 'Not ready.' : 'Ready to load.');
  return lines.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { values, positionals } = parseArgs({
    options: {
      media: { type: 'string' },
      live: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });
  if (values.help || positionals.length !== 1) {
    console.log(
      'Usage: node tools/validate/cafe.js <folder> [--media <folder>] [--live]\n\nChecks a café folder (info.json, menu.csv, tables.csv) and its media in <media>/<slug>/.\n--live: also what a café needs to open (tables, each with a check code).',
    );
    process.exit(values.help ? 0 : 2);
  }
  const r = checkCafe(positionals[0], { media: values.media, live: values.live });
  console.log(formatReport(r));
  process.exit(r.errors.length ? 1 : 0);
}
