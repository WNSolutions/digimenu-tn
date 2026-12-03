// @ts-check
/**
 * The customers' ratings of the service (D-073), for the staff app's "Avis" tab.
 *
 *   GET /admin/api/ratings?cafe=<slug>&days=30     average, count per star, the latest ratings
 *
 * Who: the Manager and Admin. The comment is the customer's own words: shown with the order's
 * number, table and time, never with a name or a phone number. Ratings of test orders count
 * apart, so a venue that is not live yet sees its tests and nothing is mixed.
 */
import { json, problem } from './http.js';
import { currentAccount, roleIn } from './auth.js';
import { resolveCafe } from './cafes.js';
import { isoNow } from './clock.js';

const READ = ['manager', 'admin'];
const DAYS = [7, 30, 90, 365];
const LATEST = 50;

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {Date} [now]
 */
export async function handleRatings(request, env, now = new Date()) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed');
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const url = new URL(request.url);
  const cafe = await resolveCafe(env.DB, url.searchParams.get('cafe') ?? '', now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const role = roleIn(account, cafe.id);
  if (!role || !READ.includes(role)) return problem(403, 'forbidden');
  const asked = Number(url.searchParams.get('days'));
  const days = DAYS.includes(asked) ? asked : 30;
  const since = isoNow(new Date(now.getTime() - days * 86_400_000));
  // A venue not live yet: its tests; a live one: real ratings only.
  const test = cafe.status === 'live' ? 0 : 1;
  const where = `r.cafe_id = ?1 AND r.created_at >= ?2 ${test ? '' : 'AND r.is_test = 0'}`;
  const counts = (
    await env.DB.prepare(
      `SELECT r.stars, COUNT(*) AS n FROM ratings r WHERE ${where} GROUP BY r.stars`,
    )
      .bind(cafe.id, since)
      .all()
  ).results;
  /** @type {Record<string, number>} */
  const perStar = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const c of counts) perStar[String(c.stars)] = Number(c.n);
  const count = Object.values(perStar).reduce((a, b) => a + b, 0);
  const total = Object.entries(perStar).reduce((a, [s, n]) => a + Number(s) * n, 0);
  const latest = (
    await env.DB.prepare(
      `SELECT r.stars, r.comment, r.created_at, r.is_test, o.number, o.table_label, o.type
         FROM ratings r JOIN orders o ON o.id = r.order_id
        WHERE ${where} ORDER BY r.created_at DESC LIMIT ${LATEST}`,
    )
      .bind(cafe.id, since)
      .all()
  ).results.map((r) => ({
    stars: Number(r.stars),
    comment: String(r.comment ?? ''),
    at: String(r.created_at),
    number: String(r.number),
    table: r.table_label === null ? null : String(r.table_label),
    takeaway: r.type === 'takeaway',
    test: Number(r.is_test) === 1,
  }));
  return json(200, {
    days,
    test: test === 1,
    count,
    average: count ? Math.round((total / count) * 10) / 10 : null,
    perStar,
    latest,
  });
}
