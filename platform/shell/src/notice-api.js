// @ts-check
/**
 * The privacy notice, Admin only (ADR-0010 §6, US-43, issue #19).
 *
 *   GET  /admin/api/notice   every version, newest first: texts, date, who published it
 *   POST /admin/api/notice   { basedOn, short, full, optIn, newPurpose }  publishes the next version
 *
 * A version is never changed or deleted: each save is the next number, and every consent keeps
 * pointing to the version the customer saw. Texts are in French and English (D-071); `{cafe}` is
 * replaced by the café's name on the menu, so the notice names the café alongside WNS.
 *
 * Customers see a new version at their next page load (the boot caches it 30 s per instance); an
 * order sent with the version replaced less than a minute ago is still accepted and recorded with
 * that version (privacy.js). A version that adds a new use or recipient of customer data
 * (`newPurpose`) shows how many customers agreed to offers under an earlier version: they are
 * asked again before any message uses the new purpose (US-43; the legal steps are Ahmed's).
 *
 * Every publication, and every refused attempt by another role, is a line in the audit log.
 */
import { json, problem } from './http.js';
import { currentAccount, sameOrigin } from './auth.js';
import { isoNow } from './clock.js';
import { ulid } from './ids.js';
import { clearNotice } from './privacy.js';

const LANGS = /** @type {const} */ (['fr', 'en']);
/** The opt-in boxes the checkout shows, each with its notice text. */
export const OPT_INS = /** @type {const} */ (['marketing', 'loyalty']);
/** Characters per language: 2–3 lines on a phone; a full notice; one checkbox line. */
export const NOTICE_LIMITS = { short: 400, full: 20_000, optIn: 200 };
const MAX_BODY = 160_000;
const HISTORY = 100;

/** @typedef {import('./auth.js').AuthEnv} NoticeEnv */
/** @typedef {{ short: Record<string, string>, full: Record<string, string>,
 *   optIn: Record<string, Record<string, string>> }} NoticeTexts */

/**
 * Trimmed text, line breaks kept (as "\n"), no other control characters.
 * @param {unknown} v
 */
const clean = (v) =>
  typeof v === 'string'
    ? v
        .replace(/\r\n?/g, '\n')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : '';

/**
 * The texts of a new version, or the fields to fix ("short.en", "optIn.loyalty.fr"…).
 * @param {any} input
 * @returns {{ texts: NoticeTexts, fields: string[] }}
 */
export function readTexts(input) {
  /** @type {string[]} */
  const fields = [];
  /** @param {any} source @param {string} name @param {number} max */
  const text = (source, name, max) => {
    /** @type {Record<string, string>} */
    const out = {};
    for (const lang of LANGS) {
      const value = clean(source?.[lang]);
      // The short notice and the boxes are one paragraph each.
      out[lang] = name === 'full' ? value : value.replace(/\s*\n\s*/g, ' ');
      if (!out[lang] || out[lang].length > max) fields.push(`${name}.${lang}`);
    }
    return out;
  };
  const texts = {
    short: text(input?.short, 'short', NOTICE_LIMITS.short),
    full: text(input?.full, 'full', NOTICE_LIMITS.full),
    optIn: Object.fromEntries(
      OPT_INS.map((p) => [p, text(input?.optIn?.[p], `optIn.${p}`, NOTICE_LIMITS.optIn)]),
    ),
  };
  return { texts, fields };
}

/**
 * @param {NoticeEnv} env
 * @param {{ action: string, target?: string | null, actor: string, role: string }} a
 * @param {Date} now
 */
function audit(env, a, now) {
  return env.DB.prepare(
    `INSERT INTO audit_log (id, category, action, cafe_id, target, actor, actor_role, record_count, at)
     VALUES (?1, 'privacy', ?2, NULL, ?3, ?4, ?5, 0, ?6)`,
  ).bind(ulid(now.getTime()), a.action, a.target ?? null, a.actor, a.role, isoNow(now));
}

/** @param {Request} request */
async function readBody(request) {
  try {
    const text = await request.text();
    return text.length > MAX_BODY ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * @param {Request} request
 * @param {NoticeEnv} env
 * @param {Date} [now]
 */
export async function handleNotice(request, env, now = new Date()) {
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const write = request.method === 'POST';
  if (!account.roles.some((r) => r.role === 'admin')) {
    // For any other role the screen does not exist; the attempt is still logged.
    await audit(
      env,
      { action: 'refused', actor: account.id, role: account.roles[0]?.role ?? 'none' },
      now,
    ).run();
    return problem(404, 'not_found');
  }
  if (!write) return json(200, await history(env));
  if (!sameOrigin(request)) return problem(403, 'forbidden');

  const input = await readBody(request);
  if (!input) return problem(400, 'bad_request');
  const { texts, fields } = readTexts(input);
  if (fields.length) return json(422, { error: 'invalid', fields });

  const latest = await env.DB.prepare(
    'SELECT version_no, short_text, full_text, opt_in_text FROM privacy_notice_versions ORDER BY version_no DESC LIMIT 1',
  ).first();
  const current = latest ? Number(latest.version_no) : 0;
  // Someone published while this one was editing: they read the new version first.
  if (Number(input.basedOn ?? -1) !== current) return json(409, { error: 'changed', current });
  if (
    latest &&
    String(latest.short_text) === JSON.stringify(texts.short) &&
    String(latest.full_text) === JSON.stringify(texts.full) &&
    String(latest.opt_in_text) === JSON.stringify(texts.optIn)
  )
    return problem(400, 'unchanged');

  const version = current + 1;
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO privacy_notice_versions (version_no, short_text, full_text, opt_in_text, published_at, published_by, new_purpose)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      ).bind(
        version,
        JSON.stringify(texts.short),
        JSON.stringify(texts.full),
        JSON.stringify(texts.optIn),
        isoNow(now),
        account.id,
        input.newPurpose === true ? 1 : 0,
      ),
      audit(
        env,
        { action: 'notice_published', target: `v${version}`, actor: account.id, role: 'admin' },
        now,
      ),
    ]);
  } catch {
    // Two Admins published at the same moment: the other one has this number.
    return json(409, { error: 'changed', current: version });
  }
  clearNotice();
  return json(201, { version });
}

/**
 * Every version, newest first, and the customers to ask again after a new use or recipient.
 * @param {NoticeEnv} env
 */
async function history(env) {
  const rows = (
    await env.DB.prepare(
      `SELECT n.version_no, n.short_text, n.full_text, n.opt_in_text, n.published_at, n.new_purpose,
              u.display_name AS published_by
         FROM privacy_notice_versions n LEFT JOIN users u ON u.id = n.published_by
        ORDER BY n.version_no DESC LIMIT ${HISTORY}`,
    ).all()
  ).results;
  const versions = rows.map((r) => ({
    version: Number(r.version_no),
    publishedAt: String(r.published_at),
    publishedBy: r.published_by ? String(r.published_by) : null,
    newPurpose: Boolean(r.new_purpose),
    short: JSON.parse(String(r.short_text)),
    full: JSON.parse(String(r.full_text)),
    optIn: JSON.parse(String(r.opt_in_text)),
  }));
  const since = versions.find((v) => v.newPurpose)?.version ?? null;
  return {
    versions,
    limits: NOTICE_LIMITS,
    askAgain: since === null ? null : { since, customers: await agreedBefore(env, since) },
  };
}

/**
 * Customers whose current choice at some café is "yes to offers", given under a version older
 * than `version`. A count only: names and numbers stay in the Customers tab.
 * @param {NoticeEnv} env
 * @param {number} version
 */
async function agreedBefore(env, version) {
  const row = await env.DB.prepare(
    `SELECT COUNT(DISTINCT customer_id) AS n FROM (
       SELECT customer_id, granted, notice_version,
              ROW_NUMBER() OVER (PARTITION BY customer_id, cafe_id ORDER BY at DESC, id DESC) AS rn
         FROM consents WHERE purpose = 'marketing')
      WHERE rn = 1 AND granted = 1 AND notice_version < ?1`,
  )
    .bind(version)
    .first();
  return Number(row?.n ?? 0);
}
