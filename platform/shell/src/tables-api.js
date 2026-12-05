// @ts-check
/**
 * The Tables tab (#30, ADR-0004; D-073): each table's permanent link and QR code, and tables
 * added and removed from the staff app.
 *
 *   GET  /admin/api/tables?cafe=<slug>                  the tables and their links
 *   POST /admin/api/tables/add       { cafe, labels }    "9-12, T1, Terrasse 1": new tables, each
 *                                                        with its own code; a removed one comes back
 *                                                        with its code (its card still works)
 *   POST /admin/api/tables/remove    { cafe, label }     the link stops opening the table
 *   POST /admin/api/tables/new-code  { cafe, label }     a lost card: a new code, the old card stops
 *   POST /admin/api/tables/printed   { cafe, labels }    cards printed from the staff app (noted)
 *
 * Who: a Manager, a Maintainer setting a café up, and Admin. A table is never deleted: orders
 * keep its label, and a label always means the same table (data model). Removing one only
 * switches it off; adding it again switches it back on with the same code. Every change is in
 * the audit log (who, when, which tables); codes are never written there or in a response
 * other than inside the table's own link.
 */
import { json, problem } from './http.js';
import { currentAccount, roleIn, sameOrigin } from './auth.js';
import { resolveCafe } from './cafes.js';
import { isoNow } from './clock.js';
import { ulid } from './ids.js';
import { LABEL, expandLabels, newCode } from './table-codes.js';

const MANAGE = ['manager', 'maintainer', 'admin'];
/** At most this many tables per café, and per request. */
export const MAX_TABLES = 200;

/** @param {Request} request */
async function readBody(request) {
  try {
    const text = await request.text();
    return text.length > 8192 ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * @template T
 * @param {T[]} list
 * @param {number} size
 * @returns {T[][]}
 */
function chunks(list, size) {
  /** @type {T[][]} */
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * 1, 2, … 10, then T1, T2: numbers in order, then the rest.
 * @param {string} a
 * @param {string} b
 */
const byLabel = (a, b) => a.localeCompare(b, 'fr', { numeric: true });

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv & { PUBLIC_ORIGIN?: string }} env
 * @param {string} route   "tables" or "tables/<action>"
 * @param {Date} [now]
 */
export async function handleTables(request, env, route, now = new Date()) {
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const write = request.method === 'POST';
  if (write && !sameOrigin(request)) return problem(403, 'forbidden');
  if (!write && request.method !== 'GET') return problem(405, 'method_not_allowed');
  const input = write ? await readBody(request) : null;
  if (write && (!input || typeof input !== 'object')) return problem(400, 'bad_request');
  const url = new URL(request.url);
  const slug = String(write ? (input.cafe ?? '') : (url.searchParams.get('cafe') ?? ''));
  const cafe = await resolveCafe(env.DB, slug, now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const role = roleIn(account, cafe.id);
  if (!role || !MANAGE.includes(role)) return problem(403, 'forbidden');

  const rows =
    /** @type {{ label: string, check_code: string, active: number, code_version: number, printed_at: string | null }[]} */ (
      /** @type {unknown} */ (
        (
          await env.DB.prepare(
            'SELECT label, check_code, active, code_version, printed_at FROM tables WHERE cafe_id = ?1',
          )
            .bind(cafe.id)
            .all()
        ).results
      )
    );
  /** @param {string} label */
  const find = (label) => rows.find((r) => r.label.toLowerCase() === label.toLowerCase());

  // The link's host comes from the deployment (PUBLIC_ORIGIN), never from code; on the single
  // preview host it is this one.
  if (route === 'tables' && !write) {
    const base = String(env.PUBLIC_ORIGIN || url.origin).replace(/\/+$/, '');
    const tables = rows
      .map((r) => ({
        label: String(r.label),
        active: Number(r.active) === 1,
        link: `${base}/${cafe.slug}/t/${encodeURIComponent(String(r.label))}?k=${encodeURIComponent(String(r.check_code))}`,
        newCodes: Number(r.code_version) - 1,
        printedAt: r.printed_at === null ? null : String(r.printed_at),
      }))
      .sort((a, b) => byLabel(a.label, b.label));
    return json(200, {
      cafe: cafe.slug,
      name: cafe.config.names ?? null,
      // A card printed from a test address is marked DEMO (it is not for a real table).
      test: !env.PUBLIC_ORIGIN || cafe.status === 'demo',
      max: MAX_TABLES,
      tables,
    });
  }

  if (!write) return problem(404, 'not_found');
  const at = isoNow(now);
  /**
   * @param {string} action
   * @param {string[]} labels
   */
  const audit = (action, labels) =>
    env.DB.prepare(
      `INSERT INTO audit_log (id, category, action, cafe_id, target, actor, actor_role, record_count, at)
       VALUES (?1, 'tables', ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    ).bind(
      ulid(now.getTime()),
      action,
      cafe.id,
      labels.join(',').slice(0, 500),
      account.id,
      role,
      labels.length,
      at,
    );

  if (route === 'tables/add') {
    /** @type {string[]} */
    let labels;
    try {
      labels = expandLabels(String(input.labels ?? ''));
    } catch {
      return json(422, { error: 'bad_range' });
    }
    if (!labels.length) return json(422, { error: 'no_label' });
    const bad = labels.filter((l) => !LABEL.test(l));
    if (bad.length) return json(422, { error: 'bad_label', labels: bad.slice(0, 5) });
    const seen = new Set();
    const twice = labels.filter((l) => {
      const k = l.toLowerCase();
      if (seen.has(k)) return true;
      seen.add(k);
      return false;
    });
    if (twice.length) return json(422, { error: 'twice', labels: twice.slice(0, 5) });
    /** @type {string[]} */
    const added = [];
    /** @type {string[]} */
    const back = [];
    /** @type {string[]} */
    const already = [];
    for (const label of labels) {
      const row = find(label);
      if (!row) added.push(label);
      else if (Number(row.active) === 1) already.push(row.label);
      else back.push(row.label);
    }
    if (rows.length + added.length > MAX_TABLES)
      return json(422, { error: 'too_many', max: MAX_TABLES });
    // Several tables per statement: the free plan allows few queries per request, and a
    // statement at most 100 values.
    const statements = [
      ...chunks(added, 30).map((part) =>
        env.DB.prepare(
          `INSERT INTO tables (cafe_id, label, check_code, code_version, active) VALUES ${part
            .map((_, i) => `(?1, ?${2 + 2 * i}, ?${3 + 2 * i}, 1, 1)`)
            .join(', ')}`,
        ).bind(cafe.id, ...part.flatMap((label) => [label, newCode()])),
      ),
      ...chunks(back, 90).map((part) =>
        env.DB.prepare(
          `UPDATE tables SET active = 1 WHERE cafe_id = ?1 AND label IN (${part
            .map((_, i) => `?${2 + i}`)
            .join(', ')})`,
        ).bind(cafe.id, ...part),
      ),
    ];
    if (statements.length)
      await env.DB.batch([...statements, audit('tables_added', [...added, ...back])]);
    return json(200, { added, back, already });
  }

  const label = String(input.label ?? '');
  if (route === 'tables/remove' || route === 'tables/new-code') {
    const row = find(label);
    if (!row) return problem(404, 'unknown_table');
    if (route === 'tables/remove') {
      if (Number(row.active) !== 1) return json(200, { label: row.label, unchanged: true });
      await env.DB.batch([
        env.DB.prepare('UPDATE tables SET active = 0 WHERE cafe_id = ?1 AND label = ?2').bind(
          cafe.id,
          row.label,
        ),
        audit('tables_removed', [row.label]),
      ]);
      return json(200, { label: row.label });
    }
    // A lost or damaged card: a new code; the old card no longer opens the table.
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE tables SET check_code = ?3, code_version = code_version + 1, printed_at = NULL
          WHERE cafe_id = ?1 AND label = ?2`,
      ).bind(cafe.id, row.label, newCode()),
      audit('table_new_code', [row.label]),
    ]);
    return json(200, { label: row.label });
  }

  if (route === 'tables/printed') {
    /** @type {string[]} */
    const labels = Array.isArray(input.labels) ? input.labels.slice(0, MAX_TABLES).map(String) : [];
    const known = [
      ...new Set(
        labels
          .map((l) => find(l))
          .filter((r) => r && Number(r.active) === 1)
          .map((r) => String(r?.label)),
      ),
    ];
    if (!known.length) return problem(400, 'bad_request');
    await env.DB.batch([
      ...chunks(known, 90).map((part) =>
        env.DB.prepare(
          `UPDATE tables SET printed_at = ?2 WHERE cafe_id = ?1 AND label IN (${part
            .map((_, i) => `?${3 + i}`)
            .join(', ')})`,
        ).bind(cafe.id, at, ...part),
      ),
      audit('tables_printed', known),
    ]);
    return json(200, { printed: known.length });
  }
  return problem(404, 'not_found');
}
