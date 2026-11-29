// @ts-check
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from './server.js';
import { enabledModules } from '../../platform/shell/src/boot-body.js';

const get = (/** @type {string} */ path) => handle('GET', new URL(path, 'http://localhost'));

test('table links and café pages get the static boot page', async () => {
  for (const path of ['/demo/t/5', '/demo/t/T1', '/demo', '/demo/']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(String(res.body), /<script type="module" src="\/boot.js">/);
  }
  // The root address is the landing page, as on Cloudflare (the same boot page shows it).
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(String(home.body), /<script type="module" src="\/boot.js">/);
});

test('café logos and the brand layer are served, never files outside their folders', async () => {
  const demoLogo = await get('/media/demo/logo.svg');
  assert.equal(demoLogo.status, 200, 'the demo café logo is in the public repository');
  assert.equal(demoLogo.type, 'image/svg+xml');
  assert.equal((await get('/media/jobi/logo.webp')).status, 404, 'no --media: no real café');
  assert.equal((await get('/media/demo/..%2F..%2Finfo.json')).status, 404);
  assert.equal((await get('/brand/brand.css')).status, 200);
  const font = await get('/brand/fonts/jost-latin-400-normal.woff2');
  assert.equal(font.status, 200);
  assert.equal(font.type, 'font/woff2');
  assert.equal((await get('/brand/fonts/../../package.json')).status, 404);
  assert.equal((await get('/brand/digimenu-logo-reversed.svg')).status, 404, 'no --brand');
});

test('/api/boot answers for the demo café and checks the table code', async () => {
  const ok = JSON.parse(String((await get('/api/boot?cafe=demo&t=5&k=7QF3K9')).body));
  assert.equal(ok.v, 1);
  assert.deepEqual(ok.table, { label: '5', valid: true, code: '7QF3K9' });
  assert.equal(ok.release.entry, '/r/dev/app/main.js');
  assert.ok(ok.menu.categories.length > 0);

  const wrongCode = JSON.parse(String((await get('/api/boot?cafe=demo&t=5&k=AAAAAA')).body));
  assert.deepEqual(wrongCode.table, { label: '5', valid: false });
  const unknownTable = JSON.parse(String((await get('/api/boot?cafe=demo&t=99')).body));
  assert.equal(unknownTable.table, null, 'an unknown table opens the menu as "no table"');
  assert.equal((await get('/api/boot?cafe=nope')).status, 404);
});

test('release files come from core/ only, never tests or files outside it', async () => {
  const main = await get('/r/dev/app/main.js');
  assert.equal(main.status, 200);
  assert.match(String(main.type), /javascript/);
  assert.match(String((await get('/r/dev/i18n/fr.json')).type), /json/);
  assert.match(String((await get('/r/dev/app.css')).body), /--dm-bg/);
  assert.equal((await get('/r/dev/money.test.js')).status, 404);
  assert.equal((await get('/r/dev/../package.json')).status, 404);
  assert.equal((await get('/r/dev/%2e%2e/package.json')).status, 404);
  assert.equal((await handle('POST', new URL('http://localhost/api/boot'))).status, 405);
});

test('enabled modules are listed in the boot answer and served from modules/', async () => {
  const boot = JSON.parse(String((await get('/api/boot?cafe=demo&t=5&k=7QF3K9')).body));
  const wa = boot.modules.find((/** @type {{ key: string }} */ m) => m.key === 'whatsapp_handoff');
  assert.equal(wa.entry, '/r/dev/m/whatsapp_handoff/client.js');
  assert.equal(wa.texts.fr['action.label'], 'Commander par WhatsApp');
  assert.equal(boot.release.modules, undefined, 'the module base path stays on the server');
  // A switched-off module is not listed (MOD-03). Every built module is on at the demo, so
  // the café's configuration switches one off here.
  const available = { photos: { entry: 'p.js', needs: [] }, loyalty: { entry: 'l.js', needs: [] } };
  assert.deepEqual(
    enabledModules(
      /** @type {any} */ ({ modules: { photos: { enabled: false }, loyalty: { enabled: true } } }),
      /** @type {any} */ (available),
    ).map((m) => m.key),
    ['loyalty'],
  );
  const code = await get('/r/dev/m/whatsapp_handoff/client.js');
  assert.equal(code.status, 200);
  assert.match(String(code.type), /javascript/);
  assert.equal((await get('/r/dev/m/whatsapp_handoff/tests/client.test.js')).status, 404);
  assert.equal((await get('/r/dev/m/whatsapp_handoff/module.json')).status, 404);
  assert.equal((await get('/r/dev/m/%2e%2e/core/money.js')).status, 404);
});
