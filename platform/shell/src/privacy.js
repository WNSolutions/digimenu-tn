// @ts-check
/**
 * The current privacy notice (ADR-0010 §6): every edit is a new version; consents point to the
 * version the customer saw. Cached 30 s per Worker instance.
 */

/** How long a replaced version is still accepted: the caches' lifetime, with a margin. */
export const GRACE_MS = 60_000;

/** @type {{ at: number, value: import('./boot-body.js').PrivacyNotice | null } | null} */
let cache = null;

/**
 * @param {import('./d1.d.js').D1Database} db
 * @param {number} now
 */
export async function latestNotice(db, now) {
  if (cache && now - cache.at < 30_000) return cache.value;
  const row = await db
    .prepare(
      'SELECT version_no, short_text, full_text, opt_in_text FROM privacy_notice_versions ORDER BY version_no DESC LIMIT 1',
    )
    .first();
  const value = row
    ? {
        version: Number(row.version_no),
        short: JSON.parse(String(row.short_text)),
        full: JSON.parse(String(row.full_text)),
        optIn: JSON.parse(String(row.opt_in_text)),
      }
    : null;
  cache = { at: now, value };
  return value;
}

/**
 * The notice version to record with an order's consents: the one the customer saw, when it is
 * the current one, or when it was replaced less than a minute ago (pages loaded just before a
 * new version still show the old one for up to 30 s).
 * @param {import('./d1.d.js').D1Database} db
 * @param {unknown} shown   the version the checkout showed
 * @param {number} now
 * @returns {Promise<{ version: number } | { problem: 'no_privacy_notice' | 'notice_changed' }>}
 */
export async function acceptedNotice(db, shown, now) {
  const latest = await db
    .prepare(
      'SELECT version_no, published_at FROM privacy_notice_versions ORDER BY version_no DESC LIMIT 1',
    )
    .first();
  if (!latest) return { problem: 'no_privacy_notice' };
  const current = Number(latest.version_no);
  if (shown === current) return { version: current };
  // Replaced by the next version less than a minute ago: still what the customer read.
  const fresh = now - Date.parse(String(latest.published_at)) < GRACE_MS;
  if (shown === current - 1 && fresh) return { version: shown };
  return { problem: 'notice_changed' };
}

/** After a new version (this instance at once; the others within 30 s), and for tests. */
export function clearNotice() {
  cache = null;
}
