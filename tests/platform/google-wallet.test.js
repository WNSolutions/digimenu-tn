// @ts-check
/**
 * Google Wallet client (#43): settings, signed tokens, and calls that never throw.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import {
  walletConfig,
  signJwt,
  resourceId,
  patchObject,
  clearWalletToken,
} from '../../platform/shell/src/google-wallet.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = JSON.stringify({
  client_email: 'wallet@wns-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
const NOW = Date.parse('2026-12-03T10:00:00Z');

test('wallet cards are off without a valid issuer id and key', () => {
  assert.equal(walletConfig({}), null);
  assert.equal(walletConfig({ GOOGLE_WALLET_ISSUER: '3388000000012345678' }), null);
  assert.equal(walletConfig({ GOOGLE_WALLET_ISSUER: 'abc', GOOGLE_WALLET_KEY: KEY }), null);
  assert.equal(
    walletConfig({ GOOGLE_WALLET_ISSUER: '3388000000012345678', GOOGLE_WALLET_KEY: '{' }),
    null,
  );
  const cfg = walletConfig({
    GOOGLE_WALLET_ISSUER: ' 3388000000012345678 ',
    GOOGLE_WALLET_KEY: KEY,
  });
  assert.equal(cfg?.issuer, '3388000000012345678');
  assert.equal(cfg?.email, 'wallet@wns-test.iam.gserviceaccount.com');
  assert.equal(resourceId(/** @type {any} */ (cfg), 'card-01J'), '3388000000012345678.card-01J');
  assert.throws(() => resourceId(/** @type {any} */ (cfg), 'card/../x'));
});

test('tokens are RS256 and verify with the service account key', async () => {
  const cfg = /** @type {any} */ (
    walletConfig({ GOOGLE_WALLET_ISSUER: '3388000000012345678', GOOGLE_WALLET_KEY: KEY })
  );
  const jwt = await signJwt(cfg, { iss: cfg.email, aud: 'google' });
  const [head, body, sig] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url').toString()), {
    alg: 'RS256',
    typ: 'JWT',
  });
  assert.equal(JSON.parse(Buffer.from(body, 'base64url').toString()).aud, 'google');
  assert.ok(
    createVerify('RSA-SHA256')
      .update(`${head}.${body}`)
      .verify(publicKey, Buffer.from(sig, 'base64url')),
  );
});

test('a change: one access token, reused; a card never saved; Google or the network down', async () => {
  clearWalletToken();
  const cfg = /** @type {any} */ (
    walletConfig({ GOOGLE_WALLET_ISSUER: '3388000000012345678', GOOGLE_WALLET_KEY: KEY })
  );
  /** @type {string[]} */
  const seen = [];
  let status = 200;
  const fetcher = /** @type {any} */ (
    async (/** @type {string} */ url, /** @type {RequestInit} */ init) => {
      seen.push(`${init.method} ${url.split('?')[0]}`);
      if (url.startsWith('https://oauth2')) {
        assert.match(
          String(init.body),
          /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer/,
        );
        return Response.json({ access_token: 'tok', expires_in: 3600 });
      }
      assert.equal(/** @type {any} */ (init.headers).authorization, 'Bearer tok');
      return new Response('{}', { status });
    }
  );
  const id = '3388000000012345678.card-1';
  assert.deepEqual(await patchObject(cfg, id, { state: 'EXPIRED' }, { now: NOW, fetcher }), {
    ok: true,
    status: 200,
  });
  await patchObject(cfg, id, {}, { now: NOW + 1000, fetcher });
  assert.equal(seen.filter((s) => s.includes('oauth2')).length, 1, 'the token is reused');
  status = 404;
  assert.deepEqual(await patchObject(cfg, id, {}, { now: NOW, fetcher }), {
    ok: false,
    status: 404,
    error: 'not_saved',
  });
  status = 503;
  assert.equal((await patchObject(cfg, id, {}, { now: NOW, fetcher })).ok, false);
  const down = await patchObject(
    cfg,
    id,
    {},
    {
      now: NOW,
      fetcher: /** @type {any} */ (
        async () => {
          throw new Error('offline');
        }
      ),
    },
  );
  assert.deepEqual(down, { ok: false, status: 0, error: 'offline' });
});
