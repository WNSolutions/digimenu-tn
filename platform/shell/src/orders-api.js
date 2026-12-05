// @ts-check
/**
 * POST /api/orders           store an order (dine-in or takeaway), with customer and consent
 * GET  /api/orders/status    ?cafe=&key=<client key>: number and status of the phone's order, and
 *                            the time staff said it would be ready (D-073)
 * GET  /api/orders/live      ?cafe=&key=  (WebSocket) the phone hears its order's changes as they
 *                            happen, through the café hub (D-073)
 * POST /api/orders/rating    { cafe, key, stars, comment? } the customer rates the service of a
 *                            served order, once (D-073)
 *
 * The phone sends ids and quantities only; every price is recomputed here from the published
 * menu snapshot (client totals are ignored). The order, the customer record and the consent
 * records are written in one transaction (ADR-0010). A retry with the same client key returns
 * the same order (exactly one order per tap).
 */
import { json, problem } from './http.js';
import { resolveCafe, menuSnapshot, findTable } from './cafes.js';
import { tableStatus } from './boot-body.js';
import { localDayHour, isoNow } from './clock.js';
import { ulid } from './ids.js';
import { loadKeys, seal, lookupHash } from './crypto.js';
import { normalizePhone } from '../../../core/phone.js';
import { indexSnapshot, isOrderable } from '../../../core/menu/snapshot.js';
import { lineTotal, sum } from '../../../core/money.js';
import { cleanNote, NOTE_MAX } from '../../../core/list.js';
import { notifyHub, hubOf } from './cafe-hub.js';
import { openStatus } from '../../../core/hours.js';
import { runValidate, orderCards, runAfterStore } from './module-host.js';
import { acceptedNotice, latestNotice } from './privacy.js';
import { codeCheckAllowed } from './code-guard.js';

const MAX_BODY = 16_384;
const MAX_LINES = 50;
const CLIENT_KEY = /^[A-Za-z0-9_-]{16,64}$/;
const TABLE_LIMIT = { orders: 5, minutes: 10 };

/** @typedef {import('./d1.d.js').Env & { FIELD_KEY?: string, LOOKUP_KEY?: string, KEY_VERSION?: string }} OrdersEnv */

/**
 * @typedef {object} OrderRequest
 * @property {string} cafe
 * @property {string} clientKey
 * @property {'dine_in' | 'takeaway'} type
 * @property {string} channel
 * @property {string} [table]
 * @property {string} [code]
 * @property {{ variantId: string, qty: number, note?: string }[]} lines
 * @property {string} [note]
 * @property {string} [lang]
 * @property {{ firstName?: string, phone?: string }} [customer]
 * @property {{ orderUpdates?: boolean, marketing?: boolean, loyalty?: boolean }} [consents]
 * @property {number} [noticeVersion]
 * @property {Record<string, unknown>} [modules]   what enabled modules' checkout fields sent
 */

/** The channels a café configured for an order type (one module or two, D-063). */
function channelsFor(/** @type {any} */ config, /** @type {string} */ type) {
  const channel = config.ordering?.types?.[type]?.channel;
  const list = Array.isArray(channel) ? channel : channel ? [channel] : [];
  return list.filter((key) => config.modules?.[key]?.enabled);
}

/**
 * Prices the lines against the published menu.
 * @param {import('../../../core/menu/snapshot.js').Snapshot} menu
 * @param {OrderRequest['lines']} lines
 * @param {number} maxQty
 */
export function priceLines(menu, lines, maxQty) {
  const index = indexSnapshot(menu);
  /** @type {string[]} */
  const unavailable = [];
  const priced = [];
  for (const line of lines) {
    const entry = index.get(String(line?.variantId ?? ''));
    const qty = line?.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > maxQty) return { error: 'bad_quantity' };
    if (!entry || !isOrderable(entry)) {
      unavailable.push(String(line?.variantId ?? ''));
      continue;
    }
    const note = cleanNote(String(line.note ?? ''));
    priced.push({
      itemId: entry.item.id,
      variantId: entry.variant.id,
      name: entry.item.name,
      ...(entry.variant.name ? { variantName: entry.variant.name } : {}),
      qty,
      unitPrice: entry.variant.price,
      total: lineTotal(entry.variant.price, qty),
      ...(note ? { note } : {}),
    });
  }
  if (unavailable.length) return { error: 'unavailable', items: unavailable };
  return { lines: priced, total: sum(priced.map((l) => l.total)) };
}

/**
 * @param {Request} request
 * @param {OrdersEnv} env
 * @param {Date} [now]
 */
export async function handleCreateOrder(request, env, now = new Date()) {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY) return problem(413, 'too_large');
  /** @type {OrderRequest} */
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return problem(413, 'too_large');
    body = JSON.parse(text);
  } catch {
    return problem(400, 'bad_request');
  }
  if (!body || typeof body !== 'object' || !CLIENT_KEY.test(String(body.clientKey ?? ''))) {
    return problem(400, 'bad_request');
  }
  if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > MAX_LINES) {
    return problem(400, 'bad_request');
  }

  const cafe = await resolveCafe(env.DB, String(body.cafe ?? ''), now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  if (cafe.status === 'paused') return problem(409, 'paused');
  const config = /** @type {any} */ (cafe.config);

  // Idempotency first: a retry of a stored order gets the same answer, whatever changed since.
  const existing = await findByClientKey(env, cafe, body.clientKey);
  if (existing) return json(200, await withModules(env, cafe, existing, body, false, now));
  // Staff paused new orders in a rush (#29): the list goes to the waiter instead.
  if (cafe.orderingPausedAt) return problem(409, 'ordering_paused');

  const type = body.type;
  if (type !== 'dine_in' && type !== 'takeaway') return problem(400, 'bad_request');
  // Not public yet (D-073): only its tables order (their links check the table code below).
  if (cafe.private && type !== 'dine_in') return problem(404, 'unknown_cafe');
  const channels = channelsFor(config, type);
  if (!channels.includes(String(body.channel))) return problem(409, 'ordering_off');

  const hours = openStatus(config.hours, now, config.timeZone);
  if (hours && !hours.open) return problem(409, 'closed');

  /** @type {string | null} */
  let tableLabel = null;
  if (type === 'dine_in') {
    const label = String(body.table ?? '')
      .trim()
      .slice(0, 16);
    const row = label ? await findTable(env.DB, cafe.id, label) : null;
    // Too many table codes from this device in the last minute (#17): ask the waiter.
    if (row && !(await codeCheckAllowed(request, env, cafe.id, String(row.label))))
      return problem(429, 'too_many_codes');
    const table = tableStatus(row, body.code ? String(body.code) : null);
    if (!table?.valid) return problem(422, 'table_code');
    tableLabel = table.label;
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM orders WHERE cafe_id = ?1 AND table_label = ?2 AND created_at > ?3`,
    )
      .bind(cafe.id, tableLabel, isoNow(new Date(now.getTime() - TABLE_LIMIT.minutes * 60_000)))
      .first();
    if (Number(recent?.n ?? 0) >= TABLE_LIMIT.orders) return problem(429, 'too_many_orders');
  }

  const menu = await menuSnapshot(env.DB, cafe.id, cafe.menuRev);
  if (!menu) return problem(503, 'not_published');
  const priced = priceLines(menu, body.lines, config.ordering?.maxQtyPerLine ?? 20);
  if ('error' in priced) return json(422, priced);
  if (config.ordering?.maxOrderTotal && priced.total > config.ordering.maxOrderTotal) {
    return problem(422, 'total_too_large');
  }
  const note = cleanNote(String(body.note ?? ''));
  if (Array.from(String(body.note ?? '')).length > NOTE_MAX * 2) return problem(400, 'bad_request');

  // Customer details: required for takeaway, and for dine-in unless the café made them optional.
  const detailsRequired =
    type === 'takeaway' || (config.ordering?.dineInDetails ?? 'required') === 'required';
  const firstName = String(body.customer?.firstName ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const phoneInput = String(body.customer?.phone ?? '').trim();
  const phone = phoneInput ? normalizePhone(phoneInput) : null;
  const hasDetails = Boolean(firstName || phoneInput);
  if (
    (detailsRequired || hasDetails) &&
    (!firstName || Array.from(firstName).length > 40 || !phone)
  ) {
    return problem(422, 'customer_details');
  }
  // "none": this café takes dine-in orders without any customer details, and keeps none.
  if (type === 'dine_in' && config.ordering?.dineInDetails === 'none' && hasDetails) {
    return problem(422, 'customer_details');
  }

  // Modules check their checkout input and say what to keep with the order (#29). Fail-closed.
  const checked = await runValidate(
    env,
    cafe,
    { type, total: priced.total },
    body.modules && typeof body.modules === 'object' ? body.modules : {},
    now,
  );
  if ('refused' in checked)
    return json(422, { error: 'module', module: checked.refused, code: checked.code });

  const lang = ['fr', 'en'].includes(String(body.lang)) ? String(body.lang) : 'fr';
  const at = isoNow(now);
  const { day } = localDayHour(now, config.timeZone);
  const orderId = ulid(now.getTime());
  /** @type {import('./d1.d.js').D1PreparedStatement[]} */
  const writes = [];
  /** @type {string | null} */
  let phoneIdx = null;
  /** @type {string | null} */
  let contactCt = null;
  /** The privacy notice version the customer saw (privacy.js acceptedNotice). */
  let noticeVersion = 0;

  // Test orders (a demo or practice café) never create customer records (ADR-0010 §10): the
  // checkout works as at a real café, but the details and choices typed are not kept.
  if (phone && cafe.status !== 'demo') {
    const keys = await loadKeys(env);
    if (!keys) return problem(503, 'customer_data_unavailable');
    const notice = await acceptedNotice(env.DB, Number(body.noticeVersion), now.getTime());
    if ('problem' in notice)
      return problem(notice.problem === 'no_privacy_notice' ? 503 : 409, notice.problem);
    noticeVersion = notice.version;
    phoneIdx = await lookupHash(keys, phone);
    const pii = await seal(keys, { firstName, phone });
    contactCt = await seal(keys, { firstName, phone });
    writes.push(
      env.DB.prepare(
        `INSERT INTO customers (id, phone_idx, pii_ct, phone_last3, key_version, first_order_at, last_order_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
         ON CONFLICT (phone_idx) DO UPDATE SET pii_ct = excluded.pii_ct, key_version = excluded.key_version, last_order_at = excluded.last_order_at`,
      ).bind(ulid(now.getTime()), phoneIdx, pii, phone.slice(-3), keys.version, at),
    );
  }

  const status = body.channel === 'whatsapp_handoff' ? 'handoff' : 'received';
  const counter = await env.DB.prepare(
    `INSERT INTO order_counters (cafe_id, day, n) VALUES (?1, ?2, 1)
     ON CONFLICT (cafe_id, day) DO UPDATE SET n = n + 1 RETURNING n`,
  )
    .bind(cafe.id, day)
    .first();
  const number = `A${Number(counter?.n ?? 0)}`;

  writes.push(
    env.DB.prepare(
      `INSERT INTO orders (id, cafe_id, client_key, day, number, type, channel, status, table_label, lines, note, total,
                           customer_id, contact_ct, lang, release, menu_rev, is_test, created_at, ext)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12,
               (SELECT id FROM customers WHERE phone_idx = ?13), ?14, ?15, ?16, ?17, ?18, ?19, ?20)`,
    ).bind(
      orderId,
      cafe.id,
      body.clientKey,
      day,
      number,
      type,
      String(body.channel),
      status,
      tableLabel,
      JSON.stringify(priced.lines),
      note,
      priced.total,
      phoneIdx,
      contactCt,
      lang,
      cafe.pinnedRelease,
      cafe.menuRev,
      cafe.status === 'demo',
      at,
      JSON.stringify(checked.ext),
    ),
  );

  if (phoneIdx) {
    const notice = noticeVersion;
    for (const [purpose, granted] of /** @type {const} */ ([
      ['order_updates', Boolean(body.consents?.orderUpdates)],
      ['marketing', Boolean(body.consents?.marketing)],
      // Joining loyalty is recorded only when ticked; leaving is done from the card (ADR-0013).
      ...(body.consents?.loyalty === true && config.modules?.loyalty?.enabled
        ? [['loyalty', true]]
        : []),
    ])) {
      writes.push(
        env.DB.prepare(
          `INSERT INTO consents (id, customer_id, cafe_id, order_id, purpose, granted, notice_version, language, source, at)
           VALUES (?1, (SELECT id FROM customers WHERE phone_idx = ?2), ?3, ?4, ?5, ?6, ?7, ?8, 'checkout', ?9)`,
        ).bind(ulid(now.getTime()), phoneIdx, cafe.id, orderId, purpose, granted, notice, lang, at),
      );
    }
  }

  try {
    await env.DB.batch(writes);
  } catch (err) {
    // Two taps raced: the other one stored the order.
    const raced = await findByClientKey(env, cafe, body.clientKey);
    if (raced) return json(200, await withModules(env, cafe, raced, body, false, now));
    throw err;
  }
  const customer = phoneIdx
    ? await env.DB.prepare('SELECT id FROM customers WHERE phone_idx = ?1').bind(phoneIdx).first()
    : null;
  const stored = {
    id: orderId,
    number,
    status,
    type,
    total: priced.total,
    lines: priced.lines,
    note,
    table: tableLabel,
    customerId: customer ? String(customer.id) : null,
    ...cardsOf(config, checked.ext),
  };
  // Every staff device of the café hears about it at once (café hub; never fails the order).
  await notifyHub(env, cafe.id, { type: 'order', id: orderId, number });
  return json(201, await withModules(env, cafe, stored, body, true, now));
}

/**
 * The answer to the phone, with what enabled modules add (order.afterStore, fail-open).
 * The customer id stays on the server.
 * @param {OrdersEnv} env
 * @param {any} cafe
 * @param {NonNullable<Awaited<ReturnType<typeof findByClientKey>>>} order
 * @param {OrderRequest} body
 * @param {boolean} isNew
 * @param {Date} now
 */
async function withModules(env, cafe, order, body, isNew, now) {
  const { customerId, type, ...answer } = order;
  const modules = await runAfterStore(
    env,
    cafe,
    {
      order: {
        id: order.id,
        number: order.number,
        status: order.status,
        type,
        total: order.total,
        customerId,
        isNew,
      },
      consents: { ...(body.consents ?? {}) },
      inputs: body.modules && typeof body.modules === 'object' ? body.modules : {},
    },
    now,
  );
  return Object.keys(modules).length ? { ...answer, modules } : answer;
}

/**
 * @param {OrdersEnv} env
 * @param {{ id: string, config: any }} cafe
 * @param {string} clientKey
 */
async function findByClientKey(env, cafe, clientKey) {
  const row = await env.DB.prepare(
    `SELECT id, number, status, type, total, lines, note, table_label, customer_id, ext, reject_reason FROM orders WHERE cafe_id = ?1 AND client_key = ?2`,
  )
    .bind(cafe.id, clientKey)
    .first();
  if (!row) return null;
  return {
    id: String(row.id),
    number: String(row.number),
    status: String(row.status),
    type: String(row.type),
    total: Number(row.total),
    lines: JSON.parse(String(row.lines)),
    note: String(row.note),
    table: row.table_label === null ? null : String(row.table_label),
    customerId: row.customer_id === null ? null : String(row.customer_id),
    ...(row.reject_reason ? { rejectReason: String(row.reject_reason) } : {}),
    ...cardsOf(cafe.config, JSON.parse(String(row.ext ?? '{}'))),
  };
}

/**
 * What "Ma commande" needs of the phone's order (D-073): no lines, no customer.
 * @param {OrdersEnv} env
 * @param {{ id: string }} cafe
 * @param {string} clientKey
 */
async function phoneOrder(env, cafe, clientKey) {
  const row = await env.DB.prepare(
    `SELECT o.id, o.number, o.status, o.reject_reason, o.ready_by, o.created_at, o.is_test,
            r.stars AS rated
       FROM orders o LEFT JOIN ratings r ON r.order_id = o.id
      WHERE o.cafe_id = ?1 AND o.client_key = ?2`,
  )
    .bind(cafe.id, clientKey)
    .first();
  if (!row) return null;
  return {
    id: String(row.id),
    number: String(row.number),
    status: String(row.status),
    ...(row.reject_reason ? { rejectReason: String(row.reject_reason) } : {}),
    readyBy: row.ready_by ? String(row.ready_by) : null,
    createdAt: String(row.created_at),
    isTest: Number(row.is_test) === 1,
    rated: row.rated === null || row.rated === undefined ? null : Number(row.rated),
  };
}

/** Statuses after which an order changes no more. */
const CLOSED = ['served', 'rejected', 'cancelled'];
/** A phone follows its order for 3 hours (core/app/order-store.js KEEP_MS). */
const FOLLOW_MS = 3 * 60 * 60_000;

/**
 * What the phone is told about its order: number, status, why refused, when it will be ready,
 * and the stars it gave once served (so the form is not shown again).
 * @param {{ number: string, status: string, rejectReason?: string, readyBy: string | null, rated?: number | null }} order
 */
export function orderNews(order) {
  const reason = order.status === 'rejected' ? order.rejectReason : null;
  const readyBy = ['accepted', 'ready'].includes(order.status) ? order.readyBy : null;
  return {
    number: order.number,
    status: order.status,
    ...(reason ? { reason } : {}),
    ...(readyBy ? { readyBy } : {}),
    ...(order.rated ? { rated: order.rated } : {}),
  };
}

/** A rating's comment: the customer's own words, at most this long. */
export const RATING_COMMENT_MAX = 500;
/** A served order can be rated for this long after it was sent. */
const RATE_WITHIN_MS = 24 * 60 * 60_000;

/**
 * The customer rates the service of a served order (D-073): 1 to 5 stars and an optional
 * comment, once. Never tied to the Google review invitation or anything else.
 * @param {Request} request
 * @param {OrdersEnv} env
 * @param {Date} [now]
 */
export async function handleOrderRating(request, env, now = new Date()) {
  /** @type {any} */
  let body;
  try {
    const text = await request.text();
    body = text.length > 4096 ? null : JSON.parse(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') return problem(400, 'bad_request');
  const key = String(body.key ?? '');
  const stars = Number(body.stars);
  if (!CLIENT_KEY.test(key) || !Number.isInteger(stars) || stars < 1 || stars > 5)
    return problem(400, 'bad_request');
  // Their own words are kept only where a privacy notice is published (ADR-0010 §11): before
  // that, a venue collects nothing a customer writes about themselves; the stars alone count.
  const words = (await latestNotice(env.DB, now.getTime())) ? String(body.comment ?? '') : '';
  const comment = Array.from(
    words
      // Control characters out (line breaks stay).
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
      .trim(),
  )
    .slice(0, RATING_COMMENT_MAX)
    .join('');
  const cafe = await resolveCafe(env.DB, String(body.cafe ?? ''), now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const order = await phoneOrder(env, cafe, key);
  if (!order) return problem(404, 'unknown_order');
  if (order.status !== 'served') return problem(409, 'not_served');
  if (now.getTime() - Date.parse(order.createdAt) > RATE_WITHIN_MS) return problem(410, 'too_late');
  const done = await env.DB.prepare(
    `INSERT INTO ratings (order_id, cafe_id, stars, comment, is_test, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (order_id) DO NOTHING`,
  )
    .bind(order.id, cafe.id, stars, comment, order.isTest ? 1 : 0, isoNow(now))
    .run();
  if (Number(done?.meta?.changes ?? 1) !== 1) return problem(409, 'already_rated');
  return json(201, { rated: stars });
}

/**
 * The modules' lines of an order (e.g. "Paiement : carte bancaire"), in the answer to the phone,
 * so a WhatsApp message carries them too (#29). Nothing when there are none.
 * @param {any} config
 * @param {Record<string, unknown>} ext
 */
function cardsOf(config, ext) {
  const cards = orderCards(config, ext);
  return cards.length ? { cards } : {};
}

/**
 * @param {Request} request
 * @param {OrdersEnv} env
 * @param {Date} [now]
 */
export async function handleOrderStatus(request, env, now = new Date()) {
  const url = new URL(request.url);
  const key = url.searchParams.get('key') ?? '';
  if (!CLIENT_KEY.test(key)) return problem(400, 'bad_request');
  const cafe = await resolveCafe(env.DB, url.searchParams.get('cafe') ?? '', now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const order = await phoneOrder(env, cafe, key);
  if (!order) return problem(404, 'unknown_order');
  // Why it was refused, when staff said (#15); when it will be ready (D-073).
  return json(200, orderNews(order));
}

/**
 * The phone's live line to its order (D-073): a WebSocket through the café hub, open while the
 * customer waits. Refused for an order that changes no more or is older than 3 hours, and for
 * an order's key opening too many (the table-code limiter, #17; counted per order, not per
 * address: a room full of customers shares the venue's Wi-Fi address). Where there is no hub (local server,
 * tests) the phone checks now and then instead.
 * @param {Request} request
 * @param {OrdersEnv & { CODE_LIMIT?: import('./code-guard.js').RateLimit, ENVIRONMENT?: string }} env
 * @param {Date} [now]
 */
export async function handleOrderLive(request, env, now = new Date()) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return problem(403, 'forbidden');
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
    return problem(426, 'websocket_expected');
  const key = url.searchParams.get('key') ?? '';
  if (!CLIENT_KEY.test(key)) return problem(400, 'bad_request');
  const cafe = await resolveCafe(env.DB, url.searchParams.get('cafe') ?? '', now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  if (!(await codeCheckAllowed(request, env, cafe.id, `live:${key}`, { perAddress: false })))
    return problem(429, 'too_many');
  const order = await phoneOrder(env, cafe, key);
  if (!order) return problem(404, 'unknown_order');
  if (CLOSED.includes(order.status) || now.getTime() - Date.parse(order.createdAt) > FOLLOW_MS)
    return problem(410, 'order_closed');
  const hub = hubOf(env, cafe.id);
  if (!hub) return problem(501, 'no_hub');
  return hub.fetch(
    new Request(`https://hub/connect?order=${encodeURIComponent(order.id)}`, request),
  );
}
