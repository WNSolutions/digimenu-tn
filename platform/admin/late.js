// @ts-check
/**
 * Late orders (D-073): when an order is 5 minutes late, every staff device of the venue (the
 * servers and the manager) is reminded, with a banner, a sound, a vibration and a phone
 * notification, again every 5 minutes until someone moves the order on.
 *
 * An order is late:
 * - when nobody has taken it (new, or sent by WhatsApp) 5 minutes after it arrived;
 * - when it is being prepared 5 minutes after the ready time staff gave when accepting it (or
 *   moved with "+5 min"); an order accepted before ready times existed uses the venue's usual
 *   time from its acceptance;
 * - when it is ready at a table and not served 5 minutes after it was ready.
 * Takeaway orders waiting for their customer at the counter are not late.
 *
 * Pure: the staff app (admin.js) calls `lateOrders` on its list every 15 seconds and `due` to
 * know which reminders to ring now.
 */

export const LATE_MS = 5 * 60_000;
/** A reminder rings again this long after the last one, while the order stays late. */
export const AGAIN_MS = 5 * 60_000;

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const LATE_TEXT = {
  fr: {
    readyIn: 'Prête dans',
    min: '{n} min',
    more: '+5 min',
    readyBy: 'Prête vers {t}',
    k_waiting: 'attend depuis {n} min',
    k_cooking: 'en retard de {n} min',
    k_serving: 'prête depuis {n} min, à servir',
    banner1: 'Commande {o} {k}',
    bannerN: '{n} commandes en retard',
    see: 'Voir',
    notifyTitle: 'Commande en retard',
    late: 'En retard',
    tableShort: 'table {t}',
  },
  en: {
    readyIn: 'Ready in',
    min: '{n} min',
    more: '+5 min',
    readyBy: 'Ready by {t}',
    k_waiting: 'waiting for {n} min',
    k_cooking: '{n} min late',
    k_serving: 'ready for {n} min, to serve',
    banner1: 'Order {o} {k}',
    bannerN: '{n} late orders',
    see: 'See',
    notifyTitle: 'Late order',
    late: 'Late',
    tableShort: 'table {t}',
  },
};

/**
 * @typedef {object} StaffOrder
 * @property {string} id
 * @property {string} number
 * @property {string} type     dine_in or takeaway
 * @property {string} status
 * @property {string | null} [table]
 * @property {string} createdAt
 * @property {string | null} [acceptedAt]
 * @property {string | null} [readyBy]
 * @property {string | null} [readyAt]
 */

/**
 * @typedef {object} Late
 * @property {StaffOrder} order
 * @property {'waiting' | 'cooking' | 'serving'} kind
 * @property {number} since     when it became late (ms)
 * @property {number} minutes   how late, counted from the time it should have moved on
 */

/** @param {string | null | undefined} iso */
const ms = (iso) => (iso ? Date.parse(iso) : NaN);

/**
 * When an order should have moved on, and what it waits for; null when it waits for nothing.
 * @param {StaffOrder} o
 * @param {number} prepMinutes   the venue's usual time
 * @returns {{ kind: Late['kind'], due: number } | null}
 */
export function dueOf(o, prepMinutes) {
  if (o.status === 'received' || o.status === 'handoff')
    return { kind: 'waiting', due: ms(o.createdAt) };
  if (o.status === 'accepted') {
    const due = Number.isNaN(ms(o.readyBy))
      ? ms(o.acceptedAt) + prepMinutes * 60_000
      : ms(o.readyBy);
    return Number.isNaN(due) ? null : { kind: 'cooking', due };
  }
  if (o.status === 'ready' && o.type === 'dine_in' && !Number.isNaN(ms(o.readyAt)))
    return { kind: 'serving', due: ms(o.readyAt) };
  return null;
}

/**
 * The orders that are late now, the latest first.
 * @param {StaffOrder[]} orders
 * @param {number} now
 * @param {number} prepMinutes
 * @returns {Late[]}
 */
export function lateOrders(orders, now, prepMinutes) {
  /** @type {Late[]} */
  const out = [];
  for (const order of orders) {
    const d = dueOf(order, prepMinutes);
    if (!d || Number.isNaN(d.due)) continue;
    const since = d.due + LATE_MS;
    if (now < since) continue;
    out.push({ order, kind: d.kind, since, minutes: Math.floor((now - d.due) / 60_000) });
  }
  return out.sort((a, b) => a.since - b.since);
}

/**
 * Which late orders to ring for now: the first time each is late, then every 5 minutes. The
 * key carries the stage and its due time, so a new ready time or a new stage rings afresh.
 * @param {Late[]} late
 * @param {Map<string, number>} rung   key → when it last rang (updated here)
 * @param {number} now
 * @returns {Late[]}
 */
export function due(late, rung, now) {
  /** @type {Late[]} */
  const out = [];
  const keep = new Set();
  for (const l of late) {
    const key = `${l.order.id}|${l.kind}|${l.since}`;
    keep.add(key);
    const last = rung.get(key);
    if (last === undefined || now - last >= AGAIN_MS) {
      rung.set(key, now);
      out.push(l);
    }
  }
  // Orders no longer late are forgotten, so the map stays small.
  for (const key of [...rung.keys()]) if (!keep.has(key)) rung.delete(key);
  return out;
}
