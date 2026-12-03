#!/usr/bin/env node
// @ts-check
/**
 * QR table cards (US-32, issue #13): one print page per table, in the brand's table-tent design
 * (D-060: 100 × 145 mm with 3 mm bleed, emerald with a champagne frame, the table's QR code in
 * emerald on an ivory panel, "TABLE 07", the scan line in English and French, and the short
 * address).
 *
 *   node tools/qr/cards.js                          demo cards for the demo café (HTML)
 *   node tools/qr/cards.js --pdf cards.pdf          the same as a PDF (needs Playwright)
 *   node tools/qr/cards.js --cafe <dir> --print --log printed-links.csv   cards to print
 *
 * Demo cards are marked "DEMO". Cards to print are refused until the link's domain answers as
 * the production server, and never made for the demo café; each printed link is appended to
 * the log (the private deploy repository keeps it, and CI re-opens every link). The same table
 * always gets the same link: it comes from the café's tables.csv (label and check code).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { cardsHtml, tableText, qrSvg, CARD_COLOURS } from '../../core/table-cards.js';
import { parseCsv } from '../import/menu-csv.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);

export { tableText, qrSvg, cardsHtml, CARD_COLOURS };

export const DEFAULT_BASE = 'https://digimenu.wnsolutions.tn';

const HELP = `Usage: node tools/qr/cards.js [options]

Makes QR table cards (100 × 145 mm, 3 mm bleed), one page per table.

  --cafe <folder>     café folder with info.json and tables.csv (default: cafes/demo)
  --base <url>        start of the links (default: ${DEFAULT_BASE})
  --tables <list>     only these tables, e.g. 1,2,5
  --mark <file.svg>   the DigiMenu mark to print above the café's name (brand kit file)
  --out <file.html>   where to write the cards (default: dist/cards/<café>.html)
  --pdf <file.pdf>    also write a PDF (uses Playwright)
  --print             cards to print: checks the domain is live, refuses the demo café,
                      and needs --log
  --log <file.csv>    printed-links log to append to (with --print)
`;

/**
 * The permanent table link (ADR-0004).
 * @param {string} base
 * @param {string} slug
 * @param {string} label
 * @param {string} code
 */
export function cardLink(base, slug, label, code) {
  return `${base.replace(/\/+$/, '')}/${slug}/t/${encodeURIComponent(label)}?k=${encodeURIComponent(code)}`;
}

/**
 * The café's tables from tables.csv ("label;code").
 * @param {string} dir
 * @returns {{ label: string, code: string }[]}
 */
export function readTables(dir) {
  const rows = parseCsv(readFileSync(path.join(dir, 'tables.csv'), 'utf8'));
  rows.shift();
  return rows
    .filter(([label]) => label?.trim())
    .map(([label, code]) => ({ label: label.trim(), code: (code ?? '').trim().toUpperCase() }));
}

/** The embedded fonts (SIL Open Font License), so the cards look the same everywhere. */
function fontFaces() {
  /** @param {string} pkg @param {string} file @param {string} family @param {number} weight @param {string} range */
  const face = (pkg, file, family, weight, range) => {
    const data = readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`)).toString(
      'base64',
    );
    return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${range}}`;
  };
  const latin =
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
  const latinExt =
    'U+0100-02AF,U+0304,U+0308,U+0329,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
  return [
    face('jost', 'jost-latin-400-normal.woff2', 'Jost', 400, latin),
    face('jost', 'jost-latin-ext-400-normal.woff2', 'Jost', 400, latinExt),
    face('jost', 'jost-latin-500-normal.woff2', 'Jost', 500, latin),
    face('jost', 'jost-latin-ext-500-normal.woff2', 'Jost', 500, latinExt),
  ].join('\n');
}

/**
 * Is the link's domain answering as the production server? (A table link printed before the
 * domain works would be a dead card on the table.)
 * @param {string} base
 * @param {typeof fetch} [doFetch]
 */
export async function domainIsLive(base, doFetch = fetch) {
  try {
    const res = await doFetch(`${base.replace(/\/+$/, '')}/api/health`, {
      signal: AbortSignal.timeout(10_000),
    });
    const body = /** @type {any} */ (await res.json());
    return res.ok && body?.ok === true && body?.environment === 'production';
  } catch {
    return false;
  }
}

/**
 * Makes the cards. Returns what was written, or throws with a message for the maintainer.
 * @param {{ cafe?: string, base?: string, tables?: string, mark?: string, out?: string,
 *   print?: boolean, log?: string, now?: Date }} o
 * @param {{ fetch?: typeof fetch }} [deps]
 */
export async function makeCards(o, deps = {}) {
  const dir = path.resolve(o.cafe ?? path.join(root, 'cafes/demo'));
  const info = JSON.parse(readFileSync(path.join(dir, 'info.json'), 'utf8'));
  const base = o.base ?? DEFAULT_BASE;
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/.test(base))
    throw new Error(`--base must be an https address without a path, e.g. ${DEFAULT_BASE}`);
  if (o.print) {
    if (info.status === 'demo') throw new Error('The demo café gets demo cards only.');
    if (!o.log) throw new Error('--print needs --log <printed-links.csv>.');
    if (!(await domainIsLive(base, deps.fetch))) {
      throw new Error(
        `${base} does not answer as the production server yet: cards to print are refused until the domain is live.`,
      );
    }
  }
  const wanted = o.tables ? new Set(o.tables.split(',').map((t) => t.trim())) : null;
  const all = readTables(dir);
  const unknown = wanted ? [...wanted].filter((w) => !all.some((t) => t.label === w)) : [];
  if (unknown.length) throw new Error(`No such table in tables.csv: ${unknown.join(', ')}.`);
  const tables = all.filter((t) => !wanted || wanted.has(t.label));
  if (!tables.length) throw new Error('No tables to print (check tables.csv and --tables).');
  const missing = tables.filter((t) => !/^[A-Z0-9]{4,16}$/.test(t.code));
  if (missing.length)
    throw new Error(`Tables without a check code: ${missing.map((t) => t.label).join(', ')}.`);

  const cards = tables.map((t) => ({
    label: t.label,
    link: cardLink(base, info.slug, t.label, t.code),
  }));
  const html = cardsHtml({
    cafe: { slug: info.slug, name: info.names?.fr ?? info.slug },
    cards,
    host: new URL(base).host,
    demo: !o.print,
    markSrc: o.mark
      ? `data:image/svg+xml;base64,${Buffer.from(readFileSync(o.mark, 'utf8')).toString('base64')}`
      : undefined,
    fontCss: fontFaces(),
    css: readFileSync(path.join(root, 'core/ui/table-cards.css'), 'utf8'),
  });
  const out = path.resolve(o.out ?? path.join(root, 'dist/cards', `${info.slug}.html`));
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, html);

  if (o.print && o.log) {
    const at = (o.now ?? new Date()).toISOString();
    if (!existsSync(o.log)) writeFileSync(o.log, 'printed_at,cafe,table,link\n');
    appendFileSync(
      o.log,
      cards.map((c) => [at, info.slug, c.label, c.link].map(csvCell).join(',') + '\n').join(''),
    );
  }
  return { out, cards };
}

/** @param {string} v */
function csvCell(v) {
  return /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

/**
 * Prints the HTML to a PDF with Playwright's Chromium (no extra PDF library).
 * @param {string} htmlFile
 * @param {string} pdfFile
 */
export async function toPdf(htmlFile, pdfFile) {
  /** @type {any} */
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    throw new Error('--pdf needs Playwright. Or open the HTML file and print it to PDF.');
  }
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`file://${path.resolve(htmlFile)}`);
    await page.pdf({ path: pdfFile, preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}

async function run() {
  const { values } = parseArgs({
    options: {
      cafe: { type: 'string' },
      base: { type: 'string' },
      tables: { type: 'string' },
      mark: { type: 'string' },
      out: { type: 'string' },
      pdf: { type: 'string' },
      print: { type: 'boolean', default: false },
      log: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  try {
    const { out, cards } = await makeCards(values);
    process.stdout.write(
      `${values.print ? 'Cards to print' : 'DEMO cards'}: ${cards.length} → ${out}\n`,
    );
    if (values.pdf) {
      await toPdf(out, values.pdf);
      process.stdout.write(`PDF → ${values.pdf}\n`);
    }
    if (values.print) process.stdout.write(`Printed links appended to ${values.log}\n`);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : err}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) run();
