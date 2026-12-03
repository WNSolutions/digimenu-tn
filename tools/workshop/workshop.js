#!/usr/bin/env node
// @ts-check
/**
 * Practice cafés for the youth workshops (#30, US-33): one fictional café per pair of
 * participants, each a copy of the demo café with one planted error to find and fix, and a
 * Manager account with a one-time code. One command prepares them, and the same command resets
 * them between groups (orders, menu history and passwords wiped; new codes; new errors).
 *
 *   node tools/workshop/workshop.js --groups 10 --release 0.23.0-preview.1 \
 *     --base https://digimenu-preview.example.workers.dev --out workshop.sql --sheet sheet.md
 *   node tools/workshop/workshop.js --repin --release <x.y.z> --out repin.sql
 *
 * The practice cafés are `atelier-01` to `atelier-NN`, with the demo café's menu, tables (its
 * public check codes) and modules, and the status `demo`. Their orders go to the staff screen,
 * at the table, without any customer details (`dineInDetails: "none"`; WhatsApp and loyalty
 * off): they never hold a participant's name or phone number. They exist on the PREVIEW only (the deploy repository's
 * Workshop workflow refuses production). `--repin` moves them to the release the demo café was
 * just seeded on, as each preview deploy does.
 *
 * The trainer's sheet lists each café: its link (table 3), its Manager account and one-time
 * code, and the planted error with its fix. It holds one-time codes: the workflow shows it only
 * in its own run summary.
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { seedSql } from '../seed/seed.js';
import { accountSql, setupCode } from '../accounts/account.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const RELEASE = /^[0-9A-Za-z.-]{1,40}$/;

/** @param {unknown} v */
const sql = (v) => (v === null ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`);

/** @param {number} i */
export const slugOf = (i) => `atelier-${String(i).padStart(2, '0')}`;
/** @param {number} i */
export const userOf = (i) => `atelier${String(i).padStart(2, '0')}`;

/**
 * The errors to plant, one per café in turn. Each changes the demo menu's spreadsheet and says
 * what the participant should find and how to fix it in the staff app.
 * @type {{ key: string, plant: (rows: string[][], col: Record<string, number>) => void,
 *   find: string, fix: string }[]}
 */
export const ERRORS = [
  {
    key: 'price',
    plant: (rows, col) => {
      const r = rows.find((x) => x[col.item_fr] === 'Express');
      if (r) r[col.price] = '15,000';
    },
    find: 'Express costs 15,000 DT instead of 1,500 DT',
    fix: 'Carte → Express → Modifier → price 1,500 → Enregistrer',
  },
  {
    key: 'translation',
    plant: (rows, col) => {
      const r = rows.find((x) => x[col.item_fr] === 'Thé vert');
      if (r) r[col.item_en] = '';
    },
    find: 'In English, "Thé vert" shows in French (its English name is missing)',
    fix: 'Carte → Thé vert → Modifier → Nom (anglais): Green tea → Enregistrer',
  },
  {
    key: 'item',
    plant: (rows, col) => {
      const juices = rows.find((x) => x[col.group_fr] === 'Fraîches');
      const r = rows.find((x) => x[col.item_fr] === 'Croissant');
      if (r && juices)
        for (const c of ['category_fr', 'category_en', 'group_fr', 'group_en'])
          r[col[c]] = juices[col[c]];
    },
    find: '"Croissant" is in the drinks ("Jus et boissons › Fraîches")',
    fix: 'Carte → Croissant → Modifier → Ranger dans: Viennoiseries et douceurs → Enregistrer',
  },
];

/**
 * The demo café's spreadsheet with one error planted.
 * @param {string} csv
 * @param {typeof ERRORS[number]} error
 */
export function plantError(csv, error) {
  const nl = csv.includes('\r\n') ? '\r\n' : '\n';
  const lines = csv.split(nl).filter((l) => l !== '');
  const header = lines[0].split(';');
  /** @type {Record<string, number>} */
  const col = Object.fromEntries(header.map((h, i) => [h.trim(), i]));
  const rows = lines.slice(1).map((l) => l.split(';'));
  error.plant(rows, col);
  return [lines[0], ...rows.map((r) => r.join(';'))].join(nl) + nl;
}

/**
 * One practice café's onboarding folder, written to `dir`.
 * @param {number} i
 * @param {string} dir
 */
export function practiceFolder(i, dir) {
  const demo = path.join(root, 'cafes/demo');
  const info = JSON.parse(readFileSync(path.join(demo, 'info.json'), 'utf8'));
  const n = String(i).padStart(2, '0');
  const folder = path.join(dir, slugOf(i));
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, 'info.json'),
    JSON.stringify(
      {
        ...info,
        slug: slugOf(i),
        status: 'demo',
        names: { fr: `Café Atelier ${n}`, en: `Workshop Café ${n}` },
        // Participants' orders go to their staff screen (Commandes), at the table, and carry no
        // customer details: never a name, a phone number or a consent from a participant.
        ordering: {
          ...info.ordering,
          types: { dine_in: { channel: 'send_order' } },
          dineInDetails: 'none',
        },
        modules: {
          ...info.modules,
          whatsapp_handoff: { ...info.modules.whatsapp_handoff, enabled: false },
          loyalty: { ...info.modules.loyalty, enabled: false },
        },
      },
      null,
      2,
    ),
  );
  const error = ERRORS[(i - 1) % ERRORS.length];
  writeFileSync(
    path.join(folder, 'menu.csv'),
    plantError(readFileSync(path.join(demo, 'menu.csv'), 'utf8'), error),
  );
  cpSync(path.join(demo, 'tables.csv'), path.join(folder, 'tables.csv'));
  return { folder, error, tables: readFileSync(path.join(demo, 'tables.csv'), 'utf8') };
}

/**
 * Everything a practice café's previous group left: orders, consents, counters, loyalty, menu
 * history. Only for practice cafés (`atelier-NN`, status demo), never anything else.
 * @param {string} slug
 */
export function wipeSql(slug) {
  if (!/^atelier-\d{2}$/.test(slug)) throw new Error(`not a practice café: ${slug}`);
  const id = sql(`cafe-${slug}`);
  const only = `cafe_id = ${id} AND ${id} IN (SELECT id FROM cafes WHERE status = 'demo')`;
  return [
    'consents',
    'loyalty_ledger',
    'loyalty_cards',
    'orders',
    'order_counters',
    'analytics_counters',
    'menu_changes',
    'menu_sources',
  ].map((t) => `DELETE FROM ${t} WHERE ${only};`);
}

/**
 * The practice cafés' accounts: one Manager each, with a new one-time code; any password from
 * an earlier group is erased and its sessions signed out.
 * @param {number} i
 * @param {string} code
 */
export function practiceAccountSql(i, code) {
  const username = userOf(i);
  return [
    accountSql({
      username,
      name: `Atelier ${String(i).padStart(2, '0')}`,
      role: 'manager',
      cafe: slugOf(i),
      code,
    }),
    `UPDATE users SET password_hash = NULL, must_change_password = 1, failed_count = 0, locked_until = NULL WHERE username = ${sql(username)};`,
    `UPDATE sessions SET revoked_at = ${sql(new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'))} WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE username = ${sql(username)});`,
  ].join('\n');
}

/**
 * SQL that moves every practice café to `release` (each preview deploy, after the demo café).
 * @param {string} release
 * @param {string} [now]
 */
export function repinSql(release, now = new Date().toISOString()) {
  if (!RELEASE.test(release)) throw new Error('bad release');
  const at = now.replace(/\.\d{3}Z$/, 'Z');
  const practice = `slug GLOB 'atelier-[0-9][0-9]' AND status = 'demo'`;
  return [
    `INSERT OR IGNORE INTO release_pins (id, cafe_id, release, previous_release, pinned_by, reason, config_version, pinned_at) SELECT 'pin-' || slug || '-' || ${sql(at)}, id, ${sql(release)}, pinned_release, 'deploy', 'practice café follows the demo', active_config_version, ${sql(at)} FROM cafes WHERE ${practice} AND pinned_release != ${sql(release)};`,
    `UPDATE cafes SET pinned_release = ${sql(release)} WHERE ${practice};`,
  ].join('\n');
}

/**
 * The whole preparation (or reset) of `groups` practice cafés.
 * @param {{ groups: number, release: string, base: string, now?: string }} o
 */
export function workshop({ groups, release, base, now = new Date().toISOString() }) {
  if (!Number.isInteger(groups) || groups < 1 || groups > 30) throw new Error('--groups: 1 to 30');
  if (!RELEASE.test(release)) throw new Error('--release: a release on the preview');
  const dir = mkdtempSync(path.join(tmpdir(), 'dm-workshop-'));
  const lines = [
    `-- Workshop practice cafés (${groups}), release ${release}. tools/workshop/workshop.js`,
  ];
  /** @type {{ slug: string, user: string, code: string, link: string, error: typeof ERRORS[number] }[]} */
  const cafes = [];
  for (let i = 1; i <= groups; i++) {
    const { folder, error, tables } = practiceFolder(i, dir);
    lines.push(...wipeSql(slugOf(i)));
    lines.push(seedSql({ dir: folder, release, replace: true, now, status: 'demo' }));
    const code = setupCode();
    lines.push(practiceAccountSql(i, code));
    const row = tables
      .split(/\r?\n/)
      .map((l) => l.split(/[;,]/))
      .find((r) => r[0] === '3');
    const link = `${base.replace(/\/+$/, '')}/${slugOf(i)}/t/3?k=${row?.[1] ?? ''}`;
    cafes.push({ slug: slugOf(i), user: userOf(i), code, link, error });
  }
  const sheet = [
    `## Workshop: ${groups} practice cafés ready (release ${release})`,
    '',
    'Each pair gets one line. Staff app: the same address, then `/admin/`, **Première connexion ou code reçu**: the username, the code, then a password of their own. Codes work once, for 7 days. Running this again resets every café and gives new codes.',
    '',
    '| Café | Table 3 link | Manager | One-time code | Planted error (for the trainer) | Fix |',
    '|---|---|---|---|---|---|',
    ...cafes.map(
      (c) =>
        `| \`${c.slug}\` | ${c.link} | \`${c.user}\` | **\`${c.code}\`** | ${c.error.find} | ${c.error.fix} |`,
    ),
    '',
  ].join('\n');
  return { sql: lines.join('\n') + '\n', sheet, cafes };
}

function run() {
  const { values } = parseArgs({
    options: {
      groups: { type: 'string', default: '10' },
      release: { type: 'string' },
      base: { type: 'string', default: '' },
      out: { type: 'string' },
      sheet: { type: 'string' },
      repin: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help || !values.release || !values.out) {
    process.stdout.write(
      'Usage: node tools/workshop/workshop.js --groups 10 --release <x.y.z> --base <preview url> --out workshop.sql --sheet sheet.md\n' +
        '       node tools/workshop/workshop.js --repin --release <x.y.z> --out repin.sql\n',
    );
    process.exit(values.help ? 0 : 1);
  }
  if (values.repin) {
    writeFileSync(values.out, repinSql(values.release) + '\n');
    return;
  }
  if (!values.sheet || !/^https:\/\//.test(values.base))
    throw new Error('--sheet and an https --base are needed');
  const result = workshop({
    groups: Number(values.groups),
    release: values.release,
    base: values.base,
  });
  writeFileSync(values.out, result.sql);
  writeFileSync(values.sheet, result.sheet);
  process.stdout.write(`${result.cafes.length} practice cafés written to ${values.out}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) run();
