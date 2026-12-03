#!/usr/bin/env node
// @ts-check
/**
 * Local dev server for the customer page, with the fictional demo café.
 *
 *   npm run dev            then open http://localhost:8787/demo/t/5?k=7QF3K9
 *
 * It serves what the Worker will serve, without Cloudflare:
 *   /<café>, /<café>/t/<table>   the static boot page (platform/shell/public/index.html)
 *   /boot.js                     its script
 *   /api/boot                    built from cafes/demo/ on every request (edit menu.csv, reload)
 *   /r/dev/app.css               core/ui/tokens.css + core/ui/menu.css
 *   /r/dev/m/<module>/<file>.js  customer code of an enabled module (modules/<module>/)
 *   /r/dev/<path>                files of core/ as they are (no bundling in dev)
 *   /media/<café>/<file>         a café's logo, from --media (as the deploy repo's media/ folder)
 *   /brand/brand.css, /brand/fonts/*   DigiMenu's brand layer (platform/brand, @fontsource)
 *   /brand/<file>                the DigiMenu logo files, from --brand (the deploy repo's brand/)
 *
 * A real café can be looked at before it goes live, without its files ever entering this
 * repository: `--cafe <folder>` seeds it from the private deploy repo's onboarding folder
 * (info.json, menu.csv, tables.csv), and `--media <folder>` serves that repo's media/.
 *
 * Local only: it listens on 127.0.0.1 unless --host is given.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadDemo } from '../demo/boot.js';
import { createD1 } from './d1.js';
import { seedSql, noticeSql } from '../seed/seed.js';
import worker from '../../platform/shell/src/index.js';
import { handleCreateOrder } from '../../platform/shell/src/orders-api.js';
import { accountSql } from '../accounts/account.js';
import { build } from 'esbuild';
import { BRAND_FONTS, THEME_FONT_FILES } from '../release/build.js';

/** @type {Date | null} */
let devNow = null;
/** Setup codes of the local demo manager and Admin (local dev server only, never deployed). */
const DEV_CODE = 'DEVCODE234';
const DEV_ADMIN_CODE = 'DEVADMIN34';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';

const HELP = `Usage: node tools/dev/server.js [--port 8787] [--host 127.0.0.1] [--now 2026-11-25T11:30:00+01:00]
       [--cafe <onboarding folder>]... [--media <media folder>] [--brand <brand folder>]
       [--origin <address>] [--keep-edits]

Serves the customer page of the demo café on your computer.
Open http://localhost:8787/demo/t/5?k=7QF3K9 (table 5), or /demo for the menu without a table.

  --cafe <folder>   also serve a café from its onboarding folder (info.json, menu.csv,
                    tables.csv), for example ../digimenu-deploy-monastir/cafes/<slug>/onboarding.
                    Repeat for several cafés. Open http://localhost:8787/<slug>.
  --media <folder>  serve café logos from this folder (<folder>/<slug>/<file>), for example
                    ../digimenu-deploy-monastir/media
  --brand <folder>  serve the DigiMenu logo files from this folder, for example
                    ../digimenu-deploy-monastir/brand (without it, the home page and the staff
                    sign-in show the name in plain text)
  --origin <address> the address written in table links and QR codes (Tables tab), for
                    example the preview's, for screenshots of the guides; default: this one
  --keep-edits      seed the cafés once: changes made in the staff app show on the menu, as
                    on the preview (practise the workshop tasks); a file edit needs a restart.
                    Without it, every menu load re-reads the files.
`;

/** Cafés seeded on top of the demo (--cafe), and the media folder (--media). */
const extra = {
  cafes: /** @type {string[]} */ ([]),
  media: /** @type {string | null} */ (null),
  brand: /** @type {string | null} */ (null),
  origin: /** @type {string | null} */ (null),
  keepEdits: false,
};

const root = fileURLToPath(new URL('../../', import.meta.url));
const CORE = path.join(root, 'core');
const PUBLIC = path.join(root, 'platform/shell/public');
const MODULES = path.join(root, 'modules');
const RELEASE = {
  version: 'dev',
  entry: '/r/dev/app/main.js',
  css: '/r/dev/app.css',
  modules: '/r/dev/m/',
};

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/**
 * Handles one request. Exported for tests.
 * @param {string} method
 * @param {URL} url
 * @param {string | Buffer} [body]
 * @param {Record<string, string>} [headers]
 * @returns {Promise<{ status: number, type?: string, body?: string | Buffer, location?: string, cookie?: string }>}
 */
export async function handle(method, url, body, headers = {}) {
  const p = url.pathname;
  if (p.startsWith('/api/') || p.startsWith('/admin/api/')) return api(method, url, body, headers);
  if (p === '/admin' || p === '/admin/') return file(path.join(root, 'platform/admin/index.html'));
  if (p === '/admin/admin.css') {
    const css = await Promise.all([
      readFile(path.join(CORE, 'ui/tokens.css'), 'utf8'),
      readFile(path.join(root, 'platform/brand/brand.css'), 'utf8'),
      readFile(path.join(CORE, 'ui/table-cards.css'), 'utf8'),
      readFile(path.join(root, 'platform/admin/admin.css'), 'utf8'),
    ]);
    return { status: 200, type: TYPES['.css'], body: css.join('\n') };
  }
  if (p === '/admin/admin.js' || p === '/admin/scan.js' || p === '/admin/sw.js') {
    const out = await build({
      entryPoints: [path.join(root, 'platform/admin', p.slice('/admin/'.length))],
      bundle: true,
      format: 'esm',
      write: false,
      logLevel: 'silent',
    });
    return { status: 200, type: TYPES['.js'], body: out.outputFiles[0].text };
  }
  if (method !== 'GET' && method !== 'HEAD') return { status: 405 };

  if (p === '/') return file(path.join(PUBLIC, 'index.html'));
  if (p === '/boot.js') return file(path.join(PUBLIC, 'boot.js'));
  if (p.startsWith('/media/')) {
    const rest = decodeURIComponent(p.slice('/media/'.length));
    // The demo café's logo is in the public repository; real cafés' come from --media.
    if (rest.startsWith('demo/')) return inside(path.join(root, 'cafes/demo/media'), rest.slice(5));
    return extra.media ? inside(extra.media, rest) : { status: 404 };
  }
  if (p.startsWith('/fonts/')) {
    const font = THEME_FONT_FILES.find((f) => path.basename(f) === p.slice('/fonts/'.length));
    return font ? file(path.join(root, font)) : { status: 404 };
  }
  if (p === '/brand/brand.css') return file(path.join(root, 'platform/brand/brand.css'));
  if (p.startsWith('/brand/fonts/')) {
    const name = p.slice('/brand/fonts/'.length);
    const font = BRAND_FONTS.find((f) => path.basename(f) === name);
    return font ? file(path.join(root, font)) : { status: 404 };
  }
  if (p.startsWith('/brand/')) {
    return extra.brand
      ? inside(extra.brand, decodeURIComponent(p.slice('/brand/'.length)))
      : { status: 404 };
  }
  if (p === '/r/dev/app.css') {
    const css = await Promise.all([
      readFile(path.join(CORE, 'ui/tokens.css'), 'utf8'),
      readFile(path.join(CORE, 'ui/menu.css'), 'utf8'),
    ]);
    return { status: 200, type: TYPES['.css'], body: css.join('\n') };
  }
  if (p.startsWith('/r/dev/m/')) {
    const target = path.normalize(
      path.join(MODULES, decodeURIComponent(p.slice('/r/dev/m/'.length))),
    );
    const inside =
      target.startsWith(MODULES + path.sep) &&
      path.relative(MODULES, target).split(path.sep).length === 2;
    if (!inside || !target.endsWith('.js')) return { status: 404 };
    return file(target);
  }
  if (p.startsWith('/r/dev/')) {
    const target = path.normalize(path.join(CORE, decodeURIComponent(p.slice('/r/dev/'.length))));
    if (!target.startsWith(CORE + path.sep) || target.endsWith('.test.js')) return { status: 404 };
    return file(target);
  }
  if (/^\/[a-z0-9][a-z0-9-]{0,30}[a-z0-9](\/t\/[^/]+|\/[a-z]{2,20})?\/?$/.test(p)) {
    return file(path.join(PUBLIC, 'index.html'));
  }
  return { status: 404, type: TYPES['.html'], body: 'Not found' };
}

/**
 * The real Worker (platform/shell) on an in-memory D1 with the demo café, re-seeded on every
 * boot so an edit to cafes/demo/menu.csv shows on the next reload. Orders stay until restart.
 * The keys are random for each run: nothing typed here is kept.
 */
/** @type {{ DB: ReturnType<typeof createD1>, env: Record<string, unknown> } | null} */
let local = null;
function localWorker() {
  if (!local) {
    const DB = createD1().migrate();
    DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
    const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
    // The demo café must exist before accounts point at it; boots re-seed it with --replace.
    DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: 'dev' }));
    for (const dir of extra.cafes) DB.exec(seedSql({ dir, release: 'dev' }));
    // Local only: a demo manager with a fixed setup code (printed at start).
    DB.exec(
      accountSql({
        username: 'demo-manager',
        name: 'Demo manager',
        role: 'manager',
        cafe: 'demo',
        code: DEV_CODE,
      }),
    );
    // And a Manager for each café folder given with --cafe: <slug>-manager, the same code.
    for (const dir of extra.cafes) {
      const slug = JSON.parse(readFileSync(path.join(dir, 'info.json'), 'utf8')).slug;
      DB.exec(
        accountSql({
          username: `${slug}-manager`,
          name: `${slug} manager`,
          role: 'manager',
          cafe: slug,
          code: DEV_CODE,
        }),
      );
    }
    DB.exec(
      accountSql({
        username: 'demo-admin',
        name: 'Demo Admin',
        role: 'admin',
        code: DEV_ADMIN_CODE,
      }),
    );
    local = {
      DB,
      env: {
        DB,
        ASSETS: devAssets,
        ENVIRONMENT: 'dev',
        ADMIN_ON_MAIN_HOST: '1',
        ...(extra.origin ? { PUBLIC_ORIGIN: extra.origin } : {}),
        AUTH_PEPPER: key(),
        FIELD_KEY: key(),
        LOOKUP_KEY: key(),
      },
    };
  }
  return local;
}

/** The asset layer as the Worker sees it: only the dev release manifest is needed. */
const devAssets = {
  /** @param {Request} request */
  async fetch(request) {
    if (new URL(request.url).pathname !== '/r/dev/manifest.json')
      return new Response('', { status: 404 });
    const modules = Object.fromEntries(
      loadDemo().modules.map((m) => [
        m.key,
        { entry: `/r/dev/m/${m.key}/client.js`, texts: m.texts },
      ]),
    );
    return Response.json({
      version: 'dev',
      platformApi: 1,
      entry: RELEASE.entry,
      css: RELEASE.css,
      modules,
    });
  },
};

/**
 * @param {string} method
 * @param {URL} url
 * @param {string | Buffer} [body]
 * @param {Record<string, string>} [headers]
 */
async function api(method, url, body, headers = {}) {
  const { DB, env } = localWorker();
  if (url.pathname === '/api/boot' && !extra.keepEdits) {
    DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: 'dev', replace: true }));
    for (const dir of extra.cafes) DB.exec(seedSql({ dir, release: 'dev', replace: true }));
    clearCaches();
    clearManifests();
  }
  // The browser's headers go through (origin, cookie, content type), as on Cloudflare.
  const request = new Request(url, {
    method,
    headers,
    ...(body && body.length && method !== 'GET' && method !== 'HEAD'
      ? { body: /** @type {BodyInit} */ (/** @type {unknown} */ (body)) }
      : {}),
  });
  // --now (dev only): pretend it is another time, to try ordering at night.
  const response =
    devNow && url.pathname === '/api/orders' && method === 'POST'
      ? await handleCreateOrder(request, /** @type {any} */ (env), devNow)
      : await worker.fetch(request, /** @type {any} */ (env), { waitUntil: () => {} });
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? undefined,
    cookie: response.headers.get('set-cookie') ?? undefined,
    // As bytes: an uploaded image (D-073) is served as it was stored.
    body: Buffer.from(await response.arrayBuffer()),
  };
}

/**
 * A file inside `base`, never outside it.
 * @param {string} base
 * @param {string} rest
 */
function inside(base, rest) {
  const dir = path.resolve(base);
  const target = path.normalize(path.join(dir, rest));
  return target.startsWith(dir + path.sep) ? file(target) : { status: 404 };
}

/** @param {string} target */
async function file(target) {
  try {
    const body = await readFile(target);
    return { status: 200, type: TYPES[path.extname(target)] ?? 'application/octet-stream', body };
  } catch {
    return { status: 404 };
  }
}

function run() {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: '8787' },
      host: { type: 'string', default: '127.0.0.1' },
      now: { type: 'string' },
      cafe: { type: 'string', multiple: true, default: [] },
      media: { type: 'string' },
      brand: { type: 'string' },
      origin: { type: 'string' },
      'keep-edits': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  if (values.now) devNow = new Date(values.now);
  extra.cafes = (values.cafe ?? []).map((dir) => path.resolve(dir));
  extra.media = values.media ? path.resolve(values.media) : null;
  extra.brand = values.brand ? path.resolve(values.brand) : null;
  if (values.origin && !/^https?:\/\/[^/]+$/.test(values.origin)) {
    process.stderr.write(
      '--origin: an address like https://digimenu.example.org, without a path\n',
    );
    process.exitCode = 1;
    return;
  }
  extra.origin = values.origin ?? null;
  extra.keepEdits = values['keep-edits'] ?? false;
  for (const dir of extra.cafes) {
    const cafe = loadDemo(dir);
    if (cafe.errors.length) {
      process.stderr.write(`${dir} has problems:\n  ${cafe.errors.join('\n  ')}\n`);
      process.exitCode = 1;
      return;
    }
    for (const w of cafe.warnings) process.stderr.write(`${cafe.info.slug}: warning: ${w}\n`);
  }
  const demo = loadDemo();
  if (demo.errors.length) {
    process.stderr.write(`The demo café has problems:\n  ${demo.errors.join('\n  ')}\n`);
    process.exitCode = 1;
    return;
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      /** @type {Record<string, string>} */
      const headers = {};
      for (const name of ['origin', 'cookie', 'content-type', 'user-agent']) {
        const value = req.headers[name];
        if (typeof value === 'string') headers[name] = value;
      }
      /** @type {Buffer[]} */
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      // As bytes: an image upload (D-073) must arrive as it was sent.
      const out = await handle(req.method ?? 'GET', url, Buffer.concat(chunks), headers);
      res.statusCode = out.status;
      if (out.type) res.setHeader('content-type', out.type);
      if (out.location) res.setHeader('location', out.location);
      if ('cookie' in out && out.cookie) res.setHeader('set-cookie', out.cookie);
      res.setHeader('cache-control', 'no-store');
      res.end(req.method === 'HEAD' ? undefined : out.body);
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  });
  server.listen(Number(values.port), values.host, () => {
    process.stdout.write(
      `Demo café: http://localhost:${values.port}/demo/t/5?k=7QF3K9\n` +
        `Staff app: http://localhost:${values.port}/admin/ (first sign-in: demo-manager, code ${DEV_CODE}; or demo-admin, code ${DEV_ADMIN_CODE})\n` +
        extra.cafes
          .map((dir) => {
            const slug = loadDemo(dir).info.slug;
            return `Also: http://localhost:${values.port}/${slug} (Manager: ${slug}-manager, the same code)\n`;
          })
          .join(''),
    );
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) run();
