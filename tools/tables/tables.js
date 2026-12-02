#!/usr/bin/env node
// @ts-check
/**
 * A café's table list (tables.csv: "label;code"), with a check code for every table
 * (ADR-0004: 6 characters, Crockford base32, random per table).
 *
 *   node tools/tables/tables.js <tables.csv> --add 1-12,T1-T4   adds tables, each with a new code
 *   node tools/tables/tables.js <tables.csv> --fill             gives a code to tables without one
 *
 * An existing table's code is never changed: it is printed on its card. A label is never added
 * twice. The file is written in place; the output names tables only, never their codes.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseCsv } from '../import/menu-csv.js';

/** Crockford base32: digits and capitals without I, L, O and U. */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** A check code: 6 characters of that alphabet. */
export const CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/;

/**
 * A new random check code. 32 divides 256, so each character is uniform.
 * @param {(n: number) => Uint8Array} [random]
 */
export function newCode(random = (n) => randomBytes(n)) {
  return Array.from(random(6), (b) => ALPHABET[b % 32]).join('');
}

/**
 * Expands "1-12,T1-T4,Bar" into labels: a range keeps its prefix and counts its number.
 * @param {string} spec
 * @returns {string[]}
 */
export function expandLabels(spec) {
  /** @type {string[]} */
  const out = [];
  for (const part of spec
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)) {
    const range = /^([A-Za-z]*)(\d+)-\1?(\d+)$/.exec(part);
    if (range) {
      const [, prefix, from, to] = range;
      const a = Number(from);
      const b = Number(to);
      if (b < a || b - a > 199) throw new Error(`"${part}" is not a range of at most 200 tables.`);
      for (let n = a; n <= b; n += 1) out.push(`${prefix}${n}`);
    } else out.push(part);
  }
  return out;
}

/**
 * @param {string} text  the current tables.csv ("" for a new one)
 * @param {{ add?: string[], fill?: boolean }} change
 * @param {() => string} [code]
 * @returns {{ text: string, added: string[], filled: string[] }}
 */
export function updateTables(text, change, code = newCode) {
  const rows = text.trim() ? parseCsv(text) : [['label', 'code']];
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  if (header[0] !== 'label' || header[1] !== 'code')
    throw new Error('tables.csv must start with the line "label;code".');
  /** @type {[string, string][]} */
  const tables = rows
    .map(
      (r) =>
        /** @type {[string, string]} */ ([(r[0] ?? '').trim(), (r[1] ?? '').trim().toUpperCase()]),
    )
    .filter(([label]) => label);
  const used = new Set(tables.map(([, c]) => c).filter(Boolean));
  const fresh = () => {
    let c = code();
    while (used.has(c)) c = code();
    used.add(c);
    return c;
  };
  /** @type {string[]} */
  const filled = [];
  if (change.fill)
    for (const t of tables)
      if (!t[1]) {
        t[1] = fresh();
        filled.push(t[0]);
      }
  /** @type {string[]} */
  const added = [];
  const labels = new Set(tables.map(([l]) => l.toLowerCase()));
  for (const label of change.add ?? []) {
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,15}$/.test(label))
      throw new Error(`"${label}" is not a table label (letters, digits and hyphens, at most 16).`);
    if (labels.has(label.toLowerCase()))
      throw new Error(`Table "${label}" is already in the list.`);
    labels.add(label.toLowerCase());
    tables.push([label, fresh()]);
    added.push(label);
  }
  const out = ['label;code', ...tables.map(([l, c]) => `${l};${c}`)].join('\n') + '\n';
  return { text: out, added, filled };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { values, positionals } = parseArgs({
    options: {
      add: { type: 'string' },
      fill: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });
  if (values.help || positionals.length !== 1 || (!values.add && !values.fill)) {
    console.log(
      'Usage: node tools/tables/tables.js <tables.csv> (--add 1-12,T1-T4 | --fill)\n\n--add: new tables, each with a new check code. --fill: a code for tables without one.\nExisting codes never change; codes are never printed.',
    );
    process.exit(values.help ? 0 : 2);
  }
  const file = positionals[0];
  try {
    const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const r = updateTables(before, {
      add: values.add ? expandLabels(values.add) : [],
      fill: values.fill,
    });
    writeFileSync(file, r.text);
    if (r.added.length) console.log(`Added ${r.added.length} table(s): ${r.added.join(', ')}.`);
    if (r.filled.length) console.log(`New check code for: ${r.filled.join(', ')}.`);
    if (!r.added.length && !r.filled.length) console.log('Nothing to change.');
  } catch (e) {
    console.error(/** @type {Error} */ (e).message);
    process.exit(1);
  }
}
