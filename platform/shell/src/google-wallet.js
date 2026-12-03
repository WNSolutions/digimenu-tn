// @ts-check
/**
 * Google Wallet for the loyalty card (issue #43, ADR-0013 §6, US-50): a "Save to Google Wallet"
 * link signed by the WNS service account, and updates of a saved card through the Google Wallet
 * API. Free; Google shows cards as "[TEST ONLY]" until it grants the issuer publishing access.
 *
 * Settings, from the deploy repository (never in this repository, never sent to a browser):
 * - GOOGLE_WALLET_ISSUER   the issuer id from the Google Pay & Wallet Console (a Worker variable)
 * - GOOGLE_WALLET_KEY      the service account's JSON key, as downloaded (a Worker secret)
 * Without both, wallet cards are off and nothing here is called.
 *
 * Every call to Google is fail-open for the caller: an error is returned, never thrown into an
 * order or a stamp. The access token is kept in memory for its lifetime (about an hour).
 */

const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://walletobjects.googleapis.com/walletobjects/v1';
const SAVE = 'https://pay.google.com/gp/v/save/';
/** Google's resource ids: issuer id, a dot, then letters, digits, ".", "_" or "-". */
const SUFFIX = /^[A-Za-z0-9._-]{1,100}$/;

/** @typedef {{ issuer: string, email: string, key: string }} WalletConfig */
/** @typedef {{ ok: true, status: number } | { ok: false, status: number, error: string }} WalletAnswer */

/**
 * The wallet settings, or null when wallet cards are off.
 * @param {{ GOOGLE_WALLET_ISSUER?: string, GOOGLE_WALLET_KEY?: string }} env
 * @returns {WalletConfig | null}
 */
export function walletConfig(env) {
  const issuer = String(env.GOOGLE_WALLET_ISSUER ?? '').trim();
  if (!/^\d{6,25}$/.test(issuer) || !env.GOOGLE_WALLET_KEY) return null;
  try {
    const json = JSON.parse(env.GOOGLE_WALLET_KEY);
    if (typeof json.client_email !== 'string' || typeof json.private_key !== 'string') return null;
    return { issuer, email: json.client_email, key: json.private_key };
  } catch {
    return null;
  }
}

/** @param {Uint8Array | string} data */
function b64url(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** @type {Map<string, CryptoKey>} */
const keys = new Map();

/** The service account's private key (PEM, PKCS#8), imported once per instance. @param {string} pem */
async function signingKey(pem) {
  const known = keys.get(pem);
  if (known) return known;
  const body = pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  keys.set(pem, key);
  return key;
}

/**
 * A JSON Web Token signed with RS256.
 * @param {WalletConfig} cfg
 * @param {Record<string, unknown>} claims
 */
export async function signJwt(cfg, claims) {
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    await signingKey(cfg.key),
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(new Uint8Array(signature))}`;
}

/**
 * Resource ids: `<issuer>.<suffix>`.
 * @param {WalletConfig} cfg
 * @param {string} suffix
 */
export function resourceId(cfg, suffix) {
  if (!SUFFIX.test(suffix)) throw new Error('bad wallet id');
  return `${cfg.issuer}.${suffix}`;
}

/**
 * The "Save to Google Wallet" link: the class (created on first save) and the card.
 * @param {WalletConfig} cfg
 * @param {{ loyaltyClass: Record<string, unknown>, loyaltyObject: Record<string, unknown> }} p
 * @param {number} now   ms
 */
export async function saveUrl(cfg, { loyaltyClass, loyaltyObject }, now) {
  const jwt = await signJwt(cfg, {
    iss: cfg.email,
    aud: 'google',
    typ: 'savetowallet',
    iat: Math.floor(now / 1000),
    payload: { loyaltyClasses: [loyaltyClass], loyaltyObjects: [loyaltyObject] },
  });
  return SAVE + jwt;
}

/** @type {{ email: string, token: string, until: number } | null} */
let access = null;

/**
 * An access token for the Google Wallet API (service account, JWT bearer grant).
 * @param {WalletConfig} cfg
 * @param {number} now
 * @param {typeof fetch} fetcher
 */
async function accessToken(cfg, now, fetcher) {
  if (access && access.email === cfg.email && access.until > now + 60_000) return access.token;
  const iat = Math.floor(now / 1000);
  const assertion = await signJwt(cfg, {
    iss: cfg.email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat,
    exp: iat + 3600,
  });
  const res = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const data = /** @type {{ access_token?: string, expires_in?: number }} */ (await res.json());
  if (!data.access_token) throw new Error('token missing');
  access = {
    email: cfg.email,
    token: data.access_token,
    until: now + Number(data.expires_in ?? 3600) * 1000,
  };
  return access.token;
}

/**
 * Changes a saved card (PATCH). A card the customer never saved answers 404: nothing to do.
 * @param {WalletConfig} cfg
 * @param {string} id      the full resource id
 * @param {Record<string, unknown>} changes
 * @param {{ now: number, fetcher?: typeof fetch }} o
 * @returns {Promise<WalletAnswer>}
 */
export async function patchObject(cfg, id, changes, { now, fetcher = fetch }) {
  try {
    const token = await accessToken(cfg, now, fetcher);
    const res = await fetcher(`${API}/loyaltyObject/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(changes),
    });
    if (res.ok) return { ok: true, status: res.status };
    if (res.status === 401) access = null;
    return { ok: false, status: res.status, error: res.status === 404 ? 'not_saved' : 'google' };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : 'network' };
  }
}

/** For tests: forget the cached token. */
export function clearWalletToken() {
  access = null;
}
