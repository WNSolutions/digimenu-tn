// @ts-check
/**
 * The Admin's businesses area (D-073): a venue set up in the staff app, valid as the deploy
 * repository's would be; its look, refused when unreadable; its logo and cover, checked and
 * served; private until made public with the venue's written OK (D-069).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearManifests } from '../../platform/shell/src/releases.js';
import { checkLook, imageKind, newConfig } from '../../platform/shell/src/venues-api.js';
import { slugFrom, darkPage } from '../../platform/admin/venues.js';
import { validate } from '../../tools/validate/schema.js';
import { seedSql } from '../../tools/seed/seed.js';
import { accountSql } from '../../tools/accounts/account.js';
import { createD1 } from '../support/d1.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://preview.example';
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const schema = JSON.parse(
  readFileSync(path.join(root, 'core/schemas/cafe-config.schema.json'), 'utf8'),
);
/** A 1 × 1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('addresses from names, dark pages, image kinds, and a valid configuration', () => {
  assert.equal(slugFrom("Café L'Étoile du Port"), 'cafe-l-etoile-du-port');
  assert.equal(slugFrom('  Jobi  '), 'jobi');
  assert.equal(slugFrom('x'.repeat(40)).length, 32);
  const bg = darkPage('#C98B2E');
  assert.match(bg, /^#[0-9A-F]{6}$/);
  assert.deepEqual(checkLook({ primaryColor: '#C98B2E', theme: { background: bg } }).problems, []);
  assert.equal(imageKind(PNG), 'png');
  assert.equal(imageKind(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')), 'webp');
  assert.equal(imageKind(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(imageKind(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  // Too light for buttons: refused with a deeper shade; an unreadable page refused too.
  const light = checkLook({ primaryColor: '#FFE600' });
  assert.equal(light.problems[0]?.code, 'contrast');
  assert.ok(light.problems[0]?.suggestion);
  const page = checkLook({
    primaryColor: '#1F6F5C',
    theme: { background: '#777777', text: '#888888' },
  });
  assert.equal(page.problems[0]?.code, 'theme_contrast');
  // What the staff app makes is valid against the same schema as the deploy repository's files.
  const config = newConfig({
    slug: 'le-port',
    names: { fr: 'Le Port', en: 'The Port' },
    type: 'restaurant',
    languages: ['fr', 'en'],
    branding: {
      primaryColor: '#1F6F5C',
      logo: 'up-0123456789ab.png',
      theme: { background: '#FFFFFF', cover: 'up-0123456789ab.jpg' },
    },
    phone: '+21654313334',
    address: { fr: 'Port de plaisance, Monastir' },
    release: '0.1.0',
  });
  assert.deepEqual(validate(schema, config), []);
});

async function setup() {
  clearCaches();
  clearManifests();
  const DB = createD1().migrate();
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', status: 'live' }));
  DB.exec(accountSql({ username: 'ahmed', name: 'Ahmed', role: 'admin', code: 'AAAAAAAA34' }));
  DB.exec(
    accountSql({
      username: 'amel',
      name: 'Amel',
      role: 'manager',
      cafe: 'demo',
      code: 'CCCCCCCC34',
    }),
  );
  const env = /** @type {any} */ ({
    DB,
    ASSETS: {
      fetch: async (/** @type {Request} */ r) =>
        new URL(r.url).pathname.endsWith('manifest.json')
          ? Response.json({
              version: '0.1.0',
              platformApi: 1,
              entry: '/r/0.1.0/app.js',
              css: '/r/0.1.0/app.css',
              modules: {},
            })
          : new Response('', { status: 404 }),
    },
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: rnd(),
    FIELD_KEY: rnd(),
    LOOKUP_KEY: rnd(),
  });
  /** @param {string} p @param {any} [body] @param {string} [cookie] @param {Record<string, string>} [extra] */
  const call = async (p, body, cookie, extra = {}) => {
    /** @type {Record<string, string>} */
    const headers =
      body !== undefined
        ? {
            origin: ORIGIN,
            ...(body instanceof Uint8Array
              ? { 'content-type': 'image/png' }
              : { 'content-type': 'application/json' }),
          }
        : {};
    if (cookie) headers.cookie = cookie;
    const res = await worker.fetch(
      new Request(ORIGIN + p, {
        method: body !== undefined ? 'POST' : 'GET',
        headers: { ...headers, ...extra },
        body: /** @type {any} */ (
          body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body)
        ),
      }),
      env,
      { waitUntil() {} },
    );
    const type = res.headers.get('content-type') ?? '';
    return {
      status: res.status,
      headers: res.headers,
      data: /** @type {any} */ (
        type.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer())
      ),
    };
  };
  /** @param {string} user @param {string} code */
  async function person(user, code) {
    const done = await worker.fetch(
      new Request(`${ORIGIN}/admin/api/auth/setup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({
          username: user,
          code,
          salt: rnd().slice(0, 24),
          iterations: 310_000,
          key: rnd(),
        }),
      }),
      env,
      { waitUntil() {} },
    );
    assert.equal(done.status, 200);
    const cookie = String(done.headers.get('set-cookie')).split(';')[0];
    return (/** @type {string} */ p, /** @type {any} */ body = undefined) => call(p, body, cookie);
  }
  return { DB, env, call, person };
}

test('Admin creates a private venue; only its tables open it until it is public with the written OK', async () => {
  const s = await setup();
  const amel = await s.person('amel', 'CCCCCCCC34');
  assert.equal((await amel('/admin/api/venues')).status, 403, 'Admin only');
  const ahmed = await s.person('ahmed', 'AAAAAAAA34');

  // Refusals: bad address, reserved word, no French name, unknown type, unreadable colour.
  const bad = await ahmed('/admin/api/venues', {
    slug: 'Admin!',
    names: { en: 'Only English' },
    type: 'casino',
    primaryColor: '#FFE600',
    phone: '123',
  });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.data.problems.map((/** @type {any} */ p) => `${p.field}:${p.code}`).sort(), [
    'names:bad_name',
    'phone:bad_phone',
    'primaryColor:contrast',
    'slug:bad_slug',
    'type:bad_type',
  ]);
  for (const slug of ['brand', 'media', 'demo']) {
    const r = await ahmed('/admin/api/venues', {
      slug,
      names: { fr: 'X' },
      type: 'cafe',
      primaryColor: '#1F6F5C',
    });
    assert.equal(r.data.problems[0].code, slug === 'demo' ? 'slug_taken' : 'bad_slug', slug);
  }

  const made = await ahmed('/admin/api/venues', {
    slug: 'le-port',
    names: { fr: 'Le Port', en: 'The Port' },
    languages: ['fr', 'en'],
    type: 'restaurant',
    primaryColor: '#1F6F5C',
    theme: { background: darkPage('#1F6F5C'), font: 'mohave' },
    phone: '+216 54 313 334',
    address: 'Port de plaisance, Monastir',
  });
  assert.equal(made.status, 201);
  assert.deepEqual(made.data, { slug: 'le-port', private: true, release: '0.1.0' });
  const list = (await ahmed('/admin/api/venues')).data.venues;
  const port = list.find((/** @type {any} */ v) => v.slug === 'le-port');
  assert.equal(port.private, true);
  assert.equal(port.type, 'restaurant');
  assert.equal(port.status, 'onboarding');
  assert.ok(port.look.theme.dark);
  const row = await s.DB.prepare(
    "SELECT body FROM config_versions WHERE cafe_id = 'cafe-le-port'",
  ).first();
  assert.deepEqual(validate(schema, JSON.parse(String(row?.body))), [], 'a valid configuration');

  // Private: the bare address is not found; a table link works; takeaway is refused.
  assert.equal((await s.call('/api/boot?cafe=le-port')).status, 404);
  await ahmed('/admin/api/tables/add', { cafe: 'le-port', labels: '1-2' });
  const link = (await ahmed('/admin/api/tables?cafe=le-port')).data.tables[0].link;
  const u = new URL(link);
  const boot = await s.call(`/api/boot?cafe=le-port&t=1&k=${u.searchParams.get('k')}`);
  assert.equal(boot.status, 200);
  assert.equal(boot.data.cafe.name.fr, 'Le Port');
  assert.equal(boot.data.menu.categories.length, 0, 'an empty menu to fill in Carte');

  // Public only with the written OK (D-069); then the address opens; private again closes it.
  assert.equal(
    (await ahmed('/admin/api/venues/visibility', { cafe: 'le-port', private: false })).data.error,
    'written_ok_needed',
  );
  assert.equal(
    (
      await ahmed('/admin/api/venues/visibility', {
        cafe: 'le-port',
        private: false,
        writtenOk: true,
      })
    ).status,
    200,
  );
  assert.equal((await s.call('/api/boot?cafe=le-port')).status, 200);
  await ahmed('/admin/api/venues/visibility', { cafe: 'le-port', private: true });
  assert.equal((await s.call('/api/boot?cafe=le-port')).status, 404);
  const audit = (
    await s.DB.prepare("SELECT action FROM audit_log WHERE category = 'venues' ORDER BY id").all()
  ).results.map((r) => r.action);
  assert.deepEqual(audit, ['venue_created', 'made_public', 'made_private']);
});

test('the look changes; a logo and a cover are checked, stored and served; removed again', async () => {
  const s = await setup();
  const ahmed = await s.person('ahmed', 'AAAAAAAA34');
  await ahmed('/admin/api/venues', {
    slug: 'le-port',
    names: { fr: 'Le Port' },
    type: 'cafe',
    primaryColor: '#1F6F5C',
  });

  // A logo: the image itself; not an image or too big are refused.
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
  assert.equal((await ahmed('/admin/api/venues/media?cafe=le-port&kind=logo', svg)).status, 415);
  const big = new Uint8Array(31 * 1024);
  big.set(PNG);
  assert.equal((await ahmed('/admin/api/venues/media?cafe=le-port&kind=logo', big)).status, 413);
  const logo = await ahmed('/admin/api/venues/media?cafe=le-port&kind=logo', new Uint8Array(PNG));
  assert.equal(logo.status, 200);
  assert.match(logo.data.name, /^up-[0-9a-f]{12}\.png$/);
  assert.equal(logo.data.look.logo, `/api/media/le-port/${logo.data.name}`);
  const served = await s.call(`/api/media/le-port/${logo.data.name}`);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.match(String(served.headers.get('cache-control')), /immutable/);
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(served.data), PNG);
  assert.equal((await s.call('/api/media/le-port/up-000000000000.png')).status, 404);
  assert.equal((await s.call('/api/media/le-port/..%2Fsecret')).status, 404);

  // A cover on a light page: kept on a white page theme; the look can change and keeps it.
  const cover = await ahmed('/admin/api/venues/media?cafe=le-port&kind=cover', new Uint8Array(PNG));
  assert.equal(cover.data.look.theme.cover, `/api/media/le-port/${cover.data.name}`);
  const look = await ahmed('/admin/api/venues/look', {
    cafe: 'le-port',
    primaryColor: '#8B1E3F',
    theme: null,
  });
  assert.equal(look.status, 200);
  assert.equal(
    look.data.look.theme.cover,
    `/api/media/le-port/${cover.data.name}`,
    'the cover stays',
  );
  assert.equal(
    (await ahmed('/admin/api/venues/look', { cafe: 'le-port', primaryColor: '#FFF7A0' })).status,
    422,
  );
  // Removing the cover takes the white page away with it.
  await ahmed('/admin/api/venues/media/remove', { cafe: 'le-port', kind: 'cover' });
  const now = (await ahmed('/admin/api/venues')).data.venues.find(
    (/** @type {any} */ v) => v.slug === 'le-port',
  );
  assert.equal(now.branding.theme, null);
  assert.equal(now.branding.primaryColor, '#8B1E3F');
  assert.ok(now.look.logo);
});
