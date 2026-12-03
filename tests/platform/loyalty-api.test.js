// @ts-check
/**
 * loyalty (M-15) through the real Worker on an in-memory D1: joining at checkout, stamps on
 * staff confirmation only, the card page, counter stamps, rewards, a new phone, leaving.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pbkdf2Sync, generateKeyPairSync, createVerify } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../platform/shell/src/index.js';
import { handleCreateOrder } from '../../platform/shell/src/orders-api.js';
import { clearCaches } from '../../platform/shell/src/cafes.js';
import { clearNotice } from '../../platform/shell/src/privacy.js';
import { seedSql, noticeSql } from '../../tools/seed/seed.js';
import { accountSql } from '../../tools/accounts/account.js';
import { createD1 } from '../support/d1.js';
import jsQRModule from 'jsqr';
import { readCardQr, cardQr } from '../../modules/loyalty/server.js';
import { serverApi, runCustomerErase } from '../../platform/shell/src/module-host.js';
import { clearWalletToken } from '../../platform/shell/src/google-wallet.js';

/** @type {(data: Uint8ClampedArray, width: number, height: number) => { data: string } | null} */
const jsQR = /** @type {any} */ (jsQRModule).default ?? jsQRModule;

/** What a camera reads from the QR rows the card page draws. @param {string[]} rows */
function readQr(rows) {
  const scale = 4;
  const n = (rows.length + 8) * scale;
  const rgba = new Uint8ClampedArray(n * n * 4).fill(255);
  rows.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c !== '1') return;
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + 4) * scale + dy) * n + (x + 4) * scale + dx) * 4;
          rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
        }
    });
  });
  return jsQR(rgba, n, n)?.data ?? null;
}

const root = fileURLToPath(new URL('../../', import.meta.url));
const ORIGIN = 'https://preview.example';
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const ITER = 310_000;
// Wednesday 25 Nov 2026, 11:30 in Tunis: the demo café is open.
const OPEN = new Date('2026-11-25T10:30:00Z');

/** A test service account key (made for this run; never a real one). */
const WALLET_KEYS = generateKeyPairSync('rsa', { modulusLength: 2048 });
const WALLET_ENV = {
  GOOGLE_WALLET_ISSUER: '3388000000012345678',
  GOOGLE_WALLET_KEY: JSON.stringify({
    client_email: 'wallet@wns-test.iam.gserviceaccount.com',
    private_key: WALLET_KEYS.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  }),
};

/** @param {{ loyalty?: boolean, wallet?: boolean }} [o] */
async function setup(o = {}) {
  clearCaches();
  clearNotice();
  const DB = createD1().migrate();
  DB.exec(noticeSql(path.join(root, 'tools/seed/demo-privacy-notice.json')));
  // A real café (status live): a demo café's test orders never create customer records.
  DB.exec(seedSql({ dir: path.join(root, 'cafes/demo'), release: '0.1.0', status: 'live' }));
  if (o.wallet) {
    DB.exec(
      `UPDATE config_versions SET body = json_set(body, '$.modules.loyalty.settings.googleWallet', json('true'))`,
    );
  }
  if (o.loyalty === false) {
    DB.exec(
      `UPDATE config_versions SET body = json_set(body, '$.modules.loyalty.enabled', json('false'))`,
    );
  }
  DB.exec(
    accountSql({ username: 'amel', name: 'Amel', role: 'staff', cafe: 'demo', code: 'ABCDEFGH34' }),
  );
  const env = /** @type {any} */ ({
    DB,
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
    ADMIN_ON_MAIN_HOST: '1',
    AUTH_PEPPER: rnd(),
    FIELD_KEY: rnd(),
    LOOKUP_KEY: rnd(),
    ...(o.wallet ? WALLET_ENV : {}),
  });
  let cookie = '';
  /** @param {string} p @param {any} [body] */
  const call = async (p, body) => {
    /** @type {Record<string, string>} */
    const headers = {};
    if (body) {
      headers['content-type'] = 'application/json';
      headers.origin = ORIGIN;
    }
    if (cookie) headers.cookie = cookie;
    const res = await worker.fetch(
      new Request(ORIGIN + p, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
      { waitUntil() {} },
    );
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  const salt = rnd().slice(0, 24);
  const setup = await call('/admin/api/auth/setup', {
    username: 'amel',
    code: 'ABCDEFGH34',
    salt,
    iterations: ITER,
    key: pbkdf2Sync(
      'correct horse battery',
      Buffer.from(salt, 'base64'),
      ITER,
      32,
      'sha256',
    ).toString('base64'),
  });
  assert.equal(setup.status, 200);
  const express = await DB.prepare(
    "SELECT v.id, v.price FROM variants v JOIN items i ON i.id = v.item_id WHERE json_extract(i.name, '$.fr') = 'Express'",
  ).first();
  let n = 0;
  /** @param {Record<string, unknown>} [extra] */
  const order = async (extra = {}) => {
    const res = await handleCreateOrder(
      new Request('https://x/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          cafe: 'demo',
          clientKey: `loyalty-test-${String(++n).padStart(6, '0')}-key`,
          type: 'dine_in',
          channel: 'whatsapp_handoff',
          table: '5',
          code: '7QF3K9',
          lines: [{ variantId: express?.id, qty: 1 }],
          customer: { firstName: 'Sami', phone: '22 333 444' },
          consents: { orderUpdates: true },
          noticeVersion: 1,
          lang: 'fr',
          ...extra,
        }),
      }),
      env,
      OPEN,
    );
    return { status: res.status, data: await res.json() };
  };
  /** @param {string} id @param {string} status */
  const setStatus = (id, status) => call('/admin/api/orders/status', { cafe: 'demo', id, status });
  /** @param {string} route @param {any} body */
  const staff = (route, body) => call(`/admin/api/m/loyalty/${route}`, { cafe: 'demo', ...body });
  /** @param {string} route @param {any} body */
  const customer = (route, body) => call(`/api/m/loyalty/${route}`, { cafe: 'demo', ...body });
  return { DB, env, call, order, setStatus, staff, customer, clearCookie: () => (cookie = '') };
}

test('joining at checkout makes a card; the token reaches this phone only, also on a retry', async () => {
  const s = await setup();
  const joined = await s.order({
    clientKey: 'loyalty-join-key-000001',
    consents: { orderUpdates: true, loyalty: true },
  });
  assert.equal(joined.status, 201);
  const card = joined.data.modules.loyalty;
  assert.equal(card.joined, true);
  assert.match(card.token, /^[A-Za-z0-9_-]{32}$/);
  assert.match(card.number, /^[A-Z0-9]{6}$/);
  assert.equal(card.stamps, 0);
  assert.equal(card.stampsNeeded, 10);
  assert.equal(joined.data.customerId, undefined, 'the customer id stays on the server');

  const retry = await s.order({
    clientKey: 'loyalty-join-key-000001',
    consents: { orderUpdates: true, loyalty: true },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.data.modules.loyalty.token, card.token, 'a retried order gets its card');

  const stored = await s.DB.prepare('SELECT token_sha256, token_ct FROM loyalty_cards').first();
  assert.notEqual(stored?.token_sha256, card.token);
  assert.doesNotMatch(String(stored?.token_ct), new RegExp(card.token));
  const consent = await s.DB.prepare(
    "SELECT granted FROM consents WHERE purpose = 'loyalty'",
  ).all();
  assert.deepEqual(
    consent.results.map((r) => r.granted),
    [1],
  );

  // Someone typing the same number on another phone learns nothing about the card.
  const other = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  assert.deepEqual(other.data.modules.loyalty, { known: true });
  const quiet = await s.order();
  assert.equal(quiet.data.modules, undefined);
  // The phone holding the card sees its stamps.
  const mine = await s.order({ modules: { loyalty: { token: card.token } } });
  assert.equal(mine.data.modules.loyalty.member, true);
  assert.equal(mine.data.modules.loyalty.number, card.number);
});

test('a stamp only when staff confirm; a rejected order takes it back; one stamp per order', async () => {
  const s = await setup();
  const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const token = joined.data.modules.loyalty.token;
  const page = () => s.customer('card', { token });
  assert.equal((await page()).data.stamps, 0, 'storing the order adds nothing');

  assert.equal((await s.setStatus(joined.data.id, 'accepted')).status, 200);
  assert.equal((await page()).data.stamps, 1);
  await s.setStatus(joined.data.id, 'accepted');
  assert.equal((await page()).data.stamps, 1, 'a second tap adds nothing');

  const second = await s.order({ channel: 'whatsapp_handoff' });
  await s.setStatus(second.data.id, 'unconfirmed');
  assert.equal((await page()).data.stamps, 1, '"Pas reçue" gives no stamp');
  await s.setStatus(second.data.id, 'accepted');
  assert.equal((await page()).data.stamps, 2, 'received after all: the stamp comes');
  await s.setStatus(second.data.id, 'rejected');
  assert.equal((await page()).data.stamps, 1, 'rejected: the stamp goes back');

  assert.equal((await s.customer('card', { token: 'x'.repeat(32) })).status, 404);
  assert.equal((await s.customer('card', { token: 'short' })).status, 404);
});

test('staff find a card, stamp at the counter (once per 10 minutes, with undo) and use a reward', async () => {
  const s = await setup();
  const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const { number, token } = joined.data.modules.loyalty;

  const byNumber = await s.staff('find', { number: number.toLowerCase().replace(/(...)/, '$1 ') });
  assert.equal(byNumber.status, 200);
  assert.equal(byNumber.data.firstName, 'Sami');
  assert.equal(byNumber.data.phoneLast3, '444');
  assert.equal(byNumber.data.phone, undefined);
  assert.equal((await s.staff('find', { phone: '+216 22 333 444' })).data.number, number);
  assert.equal((await s.staff('find', { phone: '22333445' })).status, 404);
  assert.equal((await s.staff('find', { number: 'AAAAAA' })).status, 404);

  const stamped = await s.staff('stamp', { number });
  assert.equal(stamped.data.stamps, 1);
  assert.equal(stamped.data.canUndo, true);
  const again = await s.staff('stamp', { number });
  assert.equal(again.status, 409);
  assert.equal(again.data.error, 'too_soon');
  const undone = await s.staff('undo', { number });
  assert.equal(undone.data.stamps, 0);
  assert.equal((await s.staff('undo', { number })).status, 409);

  assert.equal((await s.staff('redeem', { number })).data.error, 'no_reward');
  // Ten stamps: one from each of ten accepted takeaway orders (no per-table limit).
  for (let i = 0; i < 10; i++) {
    const o = await s.order({ type: 'takeaway', table: undefined, code: undefined });
    assert.equal(o.status, 201);
    await s.setStatus(o.data.id, 'accepted');
  }
  const full = await s.staff('find', { number });
  assert.equal(full.data.stamps, 10);
  assert.equal(full.data.rewards, 1);
  assert.deepEqual(full.data.reward, {
    fr: 'Un café offert',
    en: 'A free coffee',
  });
  const used = await s.staff('redeem', { number });
  assert.equal(used.data.stamps, 0);
  assert.equal(used.data.rewards, 0);
  assert.equal((await s.customer('card', { token })).data.stamps, 0);

  const audit = await s.DB.prepare("SELECT action FROM audit_log WHERE category = 'loyalty'").all();
  assert.deepEqual(
    audit.results.map((r) => r.action).sort(),
    ['find', 'find', 'find_by_phone', 'redeem', 'stamp', 'undo'],
    'every card opened, stamp, undo and reward is logged',
  );

  s.clearCookie();
  assert.equal((await s.staff('find', { number })).status, 401, 'signed-out staff get nothing');
});

test('a new phone opens the card with a one-time code from staff; the old link stops', async () => {
  const s = await setup();
  const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const { number, token } = joined.data.modules.loyalty;
  const given = await s.staff('transfer', { number });
  assert.equal(given.status, 200);
  assert.match(given.data.code, /^[A-Z0-9]{10}$/);

  assert.equal((await s.customer('claim', { code: 'AAAAAAAAAA' })).status, 422);
  const claimed = await s.customer('claim', {
    code: given.data.code.toLowerCase().replace(/(.{5})/, '$1-'),
  });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.data.number, number);
  assert.notEqual(claimed.data.token, token);
  assert.equal((await s.customer('card', { token })).status, 404, 'the old phone loses it');
  assert.equal((await s.customer('card', { token: claimed.data.token })).status, 200);
  assert.equal(
    (await s.customer('claim', { code: given.data.code })).status,
    422,
    'a code works once',
  );
});

test('leaving clears the stamps and records the choice; joining again starts a new card page', async () => {
  const s = await setup();
  const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const { number, token } = joined.data.modules.loyalty;
  await s.setStatus(joined.data.id, 'accepted');
  assert.equal((await s.customer('leave', { token, lang: 'en' })).data.left, true);
  assert.equal((await s.customer('card', { token })).status, 404);
  assert.equal((await s.staff('find', { number })).status, 404);
  const consents = await s.DB.prepare(
    "SELECT granted, language, source FROM consents WHERE purpose = 'loyalty' ORDER BY granted DESC",
  ).all();
  assert.deepEqual(
    consents.results.map((r) => [r.granted, r.source]),
    [
      [1, 'checkout'],
      [0, 'loyalty_card'],
    ],
  );
  const after = await s.order();
  await s.setStatus(after.data.id, 'accepted');

  const back = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const card = back.data.modules.loyalty;
  assert.equal(card.joined, true);
  assert.equal(card.number, number);
  assert.notEqual(card.token, token);
  assert.equal(card.stamps, 0, 'stamps from before leaving and while out do not come back');
});

test('switched off: no card, no answer in the order, and the routes answer 404', async () => {
  const s = await setup({ loyalty: false });
  const o = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  assert.equal(o.status, 201);
  assert.equal(o.data.modules, undefined);
  assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM loyalty_cards').first())?.n, 0);
  assert.equal(
    (await s.DB.prepare("SELECT COUNT(*) AS n FROM consents WHERE purpose = 'loyalty'").first())?.n,
    0,
    'no loyalty consent is recorded for a café without loyalty',
  );
  assert.equal((await s.customer('card', { token: 'x'.repeat(32) })).status, 404);
  assert.equal((await s.staff('find', { number: 'AAAAAA' })).status, 404);
  const cafe = await s.call('/admin/api/cafe?cafe=demo');
  assert.equal(cafe.data.modules.includes('loyalty'), false);
});

test('the card carries a signed QR code (never the phone or the secret); staff scan it', async () => {
  const s = await setup();
  const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
  const { number, token, qr } = joined.data.modules.loyalty;
  assert.ok(qr, 'the card comes with its QR code');
  assert.ok(Date.parse(qr.until) > OPEN.getTime() + 23 * 3_600_000, 'valid about a day');
  const text = readQr(qr.rows);
  assert.match(String(text), new RegExp(`^DMC1\\.${number}\\.[0-9A-Z]+\\.[A-Za-z0-9_-]{16}$`));
  assert.doesNotMatch(String(text), /22333444|\+216/, 'no phone number in the QR code');
  assert.doesNotMatch(String(text), new RegExp(token), 'no card secret in the QR code');
  const page = await s.customer('card', { token });
  const fresh = String(readQr(page.data.qr.rows));
  assert.ok(fresh.startsWith(`DMC1.${number}.`), 'the card page shows a fresh code for the card');

  const scanned = await s.staff('find', { qr: fresh });
  assert.equal(scanned.status, 200);
  assert.equal(scanned.data.number, number);
  const forged = fresh.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  assert.deepEqual((await s.staff('find', { qr: forged })).data, { error: 'bad_qr' });
  assert.deepEqual((await s.staff('find', { qr: 'https://example.org' })).data, {
    error: 'bad_qr',
  });
  assert.equal((await s.staff('stamp', { qr: forged })).status, 404, 'a forged code finds nothing');
  const audit = await s.DB.prepare(
    "SELECT action FROM audit_log WHERE category = 'loyalty' AND action = 'find_by_qr'",
  ).all();
  assert.equal(audit.results.length, 1);
});

test('a card QR code expires after 24 hours and only works in its own café', async () => {
  const s = await setup();
  const cafe = { id: 'cafe-demo', slug: 'demo', status: 'demo', config: {} };
  const at = new Date('2026-12-01T10:00:00Z');
  const api = await serverApi(s.env, cafe, 'loyalty', at);
  const { qr } = /** @type {any} */ (await cardQr(api, 'K7PX3A'));
  const text = String(readQr(qr.rows));
  assert.deepEqual(await readCardQr(api, text), { number: 'K7PX3A' });
  const later = await serverApi(s.env, cafe, 'loyalty', new Date('2026-12-02T11:00:00Z'));
  assert.deepEqual(await readCardQr(later, text), { error: 'qr_expired' });
  const other = await serverApi(s.env, { ...cafe, id: 'cafe-other' }, 'loyalty', at);
  assert.deepEqual(await readCardQr(other, text), { error: 'bad_qr' });
});

/**
 * Google, as the Worker sees it: an access token, then each wallet card change.
 * @param {(url: string, init: RequestInit) => Response | undefined} [answer]
 */
function fakeGoogle(answer) {
  /** @type {{ url: string, method: string, body: any }[]} */
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (
    async (/** @type {string} */ url, /** @type {RequestInit} */ init = {}) => {
      const body =
        typeof init.body === 'string' && init.body.startsWith('{')
          ? JSON.parse(init.body)
          : init.body;
      calls.push({ url: String(url), method: String(init.method ?? 'GET'), body });
      const given = answer?.(String(url), init);
      if (given) return given;
      if (String(url).startsWith('https://oauth2.googleapis.com/'))
        return Response.json({ access_token: 'test-token', expires_in: 3600 });
      return Response.json({});
    }
  );
  return {
    calls,
    restore: () => (globalThis.fetch = real),
    patches: () => calls.filter((c) => c.method === 'PATCH'),
  };
}

/** The claims of a signed link, after checking its signature with the test key. @param {string} url */
function linkClaims(url) {
  const jwt = url.slice('https://pay.google.com/gp/v/save/'.length);
  const [head, body, sig] = jwt.split('.');
  const ok = createVerify('RSA-SHA256')
    .update(`${head}.${body}`)
    .verify(WALLET_KEYS.publicKey, Buffer.from(sig, 'base64url'));
  assert.ok(ok, 'signed with the service account key');
  return JSON.parse(Buffer.from(body, 'base64url').toString());
}

test('Google Wallet: a signed link with the card, its stamps and a QR code; no name or phone', async () => {
  clearWalletToken();
  const google = fakeGoogle();
  try {
    const s = await setup({ wallet: true });
    const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
    const { token, number } = joined.data.modules.loyalty;
    const page = await s.customer('card', { token });
    assert.match(page.data.googleWallet, /^https:\/\/pay\.google\.com\/gp\/v\/save\//);
    const claims = linkClaims(page.data.googleWallet);
    assert.equal(claims.iss, 'wallet@wns-test.iam.gserviceaccount.com');
    assert.equal(claims.typ, 'savetowallet');
    const [cls] = claims.payload.loyaltyClasses;
    const [obj] = claims.payload.loyaltyObjects;
    assert.equal(cls.id, '3388000000012345678.digimenu-demo');
    assert.equal(cls.issuerName, 'Café Démo Jasmin');
    assert.equal(cls.hexBackgroundColor, '#1F6F5C');
    assert.equal(cls.programLogo.sourceUri.uri, `${ORIGIN}/brand/apple-touch-icon-180.png`);
    assert.match(obj.id, /^3388000000012345678\.card-[0-9A-Z]{26}$/);
    assert.equal(obj.classId, cls.id);
    assert.equal(obj.accountId, number);
    assert.equal(obj.loyaltyPoints.balance.string, '0 / 10');
    assert.match(obj.barcode.value, new RegExp(`^DMW1\\.${number}\\.[A-Za-z0-9_+/=-]{16}$`));
    assert.equal(obj.linksModuleData.uris[0].uri, `${ORIGIN}/demo/carte`);
    const text = JSON.stringify(claims);
    assert.doesNotMatch(text, /Sami|22 ?333 ?444|\+216|444/);
    assert.doesNotMatch(text, new RegExp(token));

    // Staff scan the wallet card's code (it does not expire); a changed code is refused.
    assert.equal((await s.staff('find', { qr: obj.barcode.value })).data.number, number);
    assert.equal(
      (
        await s.staff('find', {
          qr: obj.barcode.value.replace(/.$/, (/** @type {string} */ c) => (c === '0' ? '1' : '0')),
        })
      ).status,
      422,
    );
    assert.equal(google.calls.length, 0, 'making the link calls nobody');
  } finally {
    google.restore();
  }
});

test('Google Wallet: each stamp reaches the card; a failure blocks nothing and is sent again', async () => {
  clearWalletToken();
  let down = false;
  const google = fakeGoogle((url) =>
    down && url.includes('walletobjects') ? new Response('{}', { status: 503 }) : undefined,
  );
  try {
    const s = await setup({ wallet: true });
    const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
    const { token, number } = joined.data.modules.loyalty;
    await s.customer('card', { token });
    await s.setStatus(joined.data.id, 'accepted');
    const [first] = google.patches();
    assert.match(first.url, /\/walletobjects\/v1\/loyaltyObject\/3388000000012345678\.card-/);
    assert.equal(first.body.loyaltyPoints.balance.string, '1 / 10');
    assert.equal(
      google.calls.filter((c) => c.url.startsWith('https://oauth2')).length,
      1,
      'one access token',
    );

    // Google is down: the counter stamp still works, and the change waits.
    down = true;
    const stamped = await s.staff('stamp', { number });
    assert.equal(stamped.status, 200);
    assert.equal(stamped.data.stamps, 2);
    down = false;
    const before = google.patches().length;
    await s.customer('card', { token });
    const resent = google.patches().slice(before);
    assert.equal(resent.length, 1, 'opening the card sends what Google missed');
    assert.equal(resent[0].body.loyaltyPoints.balance.string, '2 / 10');
    await s.customer('card', { token });
    assert.equal(google.patches().length, before + 1, 'nothing more to send');

    // Leaving expires the wallet card.
    await s.customer('leave', { token, lang: 'fr' });
    assert.deepEqual(google.patches().at(-1)?.body, { state: 'EXPIRED' });
  } finally {
    google.restore();
  }
});

test('Google Wallet off (café setting or no issuer): no link and no call to Google', async () => {
  clearWalletToken();
  const google = fakeGoogle();
  try {
    const off = await setup();
    const joined = await off.order({ consents: { orderUpdates: true, loyalty: true } });
    const page = await off.customer('card', { token: joined.data.modules.loyalty.token });
    assert.equal(page.status, 200);
    assert.equal(page.data.googleWallet, undefined);
    await off.setStatus(joined.data.id, 'accepted');
    assert.equal(google.calls.length, 0);
  } finally {
    google.restore();
  }
});

test('Google Wallet: deleting the customer expires the wallet card before the card goes', async () => {
  clearWalletToken();
  const google = fakeGoogle();
  try {
    const s = await setup({ wallet: true });
    const joined = await s.order({ consents: { orderUpdates: true, loyalty: true } });
    await s.customer('card', { token: joined.data.modules.loyalty.token });
    const card = await s.DB.prepare(
      'SELECT customer_id, google_object_id FROM loyalty_cards',
    ).first();
    const erased = await runCustomerErase(s.env, String(card?.customer_id), OPEN);
    assert.ok(Number(erased.loyalty) > 0);
    assert.deepEqual(google.patches().at(-1), {
      url: `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(String(card?.google_object_id))}`,
      method: 'PATCH',
      body: { state: 'EXPIRED' },
    });
    assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM loyalty_cards').first())?.n, 0);
  } finally {
    google.restore();
  }
});
