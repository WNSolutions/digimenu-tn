// @ts-check
/**
 * The whole site as Cloudflare serves it, on this computer, for the end-to-end tests (#14):
 * the real release build (tools/release/build.js) as static assets, the real Worker
 * (platform/shell) on an in-memory D1 with the demo café, the `_headers` rules (Content
 * Security Policy, caching) and gzip, like the production edge.
 *
 * Nothing leaves the computer; the keys are random for each run.
 */
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import worker from '../../platform/shell/src/index.js';
import { buildRelease } from '../../tools/release/build.js';
import { seedSql, noticeSql } from '../../tools/seed/seed.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
});
const COMPRESS = /^(text\/|application\/json|image\/svg)/;

/**
 * The rules of a `_headers` file: path patterns ("/r/*") with headers to set or remove.
 * @param {string} text
 * @returns {{ pattern: string, set: [string, string][], remove: string[] }[]}
 */
export function parseHeaders(text) {
  /** @type {{ pattern: string, set: [string, string][], remove: string[] }[]} */
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    if (!line.startsWith(' ')) rules.push({ pattern: line.trim(), set: [], remove: [] });
    else if (line.trim().startsWith('!')) rules.at(-1)?.remove.push(line.trim().slice(1).trim());
    else {
      const i = line.indexOf(':');
      rules.at(-1)?.set.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}

/** @param {string} pattern @param {string} p */
const matches = (pattern, p) =>
  pattern.endsWith('*') ? p.startsWith(pattern.slice(0, -1)) : p === pattern;

/**
 * Static assets as Workers Assets serves them: the file, `index.html` for a folder, and the
 * site's `index.html` for any other path (single-page application).
 * @param {string} dir
 */
function assets(dir) {
  return {
    /** @param {Request} request */
    async fetch(request) {
      const p = decodeURIComponent(new URL(request.url).pathname);
      let file = path.normalize(path.join(dir, p));
      if (!file.startsWith(dir)) return new Response('Not found', { status: 404 });
      if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!existsSync(file)) file = path.join(dir, 'index.html');
      return new Response(readFileSync(file), {
        headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' },
      });
    },
  };
}

/**
 * Builds the release and starts the site on a free port.
 * @param {{ version?: string, sql?: string, cafes?: string[], media?: string, status?: string }} [options]
 *   `sql`: more rows for this run only, such as a test account (tools/accounts/account.js with a
 *   test code). `cafes`: café folders to serve besides the demo (a real café's, from the private
 *   deploy repository, for its own page budget), with their logos and photos in `media`
 *   (one folder per slug, as `build.js --media` takes it), seeded with `status` (default live).
 * @returns {Promise<{ url: string, close: () => Promise<void>, db: ReturnType<typeof createD1> }>}
 *   `db`: the in-memory database, to change a café's settings during a test (then clearCaches)
 */
export async function startSite({
  version = '0.0.0-e2e',
  sql = '',
  cafes = [],
  media,
  status = 'live',
} = {}) {
  const out = mkdtempSync(path.join(tmpdir(), 'dm-e2e-site-'));
  await buildRelease({ version, out, media });
  const rules = parseHeaders(readFileSync(path.join(out, '_headers'), 'utf8'));
  const DB = createD1().migrate();
  DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: version }));
  for (const dir of cafes) DB.exec(seedSql({ dir, release: version, status }));
  if (sql) DB.exec(sql);
  const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
  const env = {
    DB,
    ASSETS: assets(out),
    ENVIRONMENT: 'e2e',
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: key(),
    FIELD_KEY: key(),
    LOOKUP_KEY: key(),
    KEY_VERSION: '1',
  };

  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
      /** @type {Record<string, string>} */
      const headers = {};
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers[k] = v;
      const request = new Request(url, {
        method: req.method,
        headers,
        ...(body.length && req.method !== 'GET' && req.method !== 'HEAD' ? { body } : {}),
      });
      const response = await worker.fetch(/** @type {any} */ (request), /** @type {any} */ (env), {
        waitUntil: () => {},
      });
      const out = new Headers(response.headers);
      for (const rule of rules) {
        if (!matches(rule.pattern, url.pathname)) continue;
        for (const name of rule.remove) out.delete(name);
        for (const [name, value] of rule.set) out.set(name, value);
      }
      let payload = Buffer.from(await response.arrayBuffer());
      if (
        COMPRESS.test(out.get('content-type') ?? '') &&
        /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))
      ) {
        payload = gzipSync(payload, { level: 9 });
        out.set('content-encoding', 'gzip');
      }
      out.set('content-length', String(payload.length));
      res.writeHead(response.status, Object.fromEntries(out));
      res.end(payload);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(String(err));
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    db: DB,
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}
