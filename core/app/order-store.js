// @ts-check
/**
 * "Ma commande", the part that stays in the core (issue #26): the phone's last order at a café,
 * kept on this phone for 3 hours, and when to check its status. The waiting screen is in
 * order-track.js, loaded only once the phone has an order to follow.
 *
 * Since D-073 the phone hears its order's changes live, through the café hub (one connection
 * per wait). Where it cannot (no hub, or the line is down), it checks every 30 seconds while the
 * page is seen, for the first hour after sending; after that the customer refreshes. This
 * replaces the Tech Lead's A4 limit of 3 automatic checks (Q32).
 */

const MIN = 60_000;
export const KEEP_MS = 180 * MIN;
/** Without the live line: a check this often, for this long after sending (D-073). */
export const CHECK_EVERY = 30_000;
export const CHECK_FOR = 60 * MIN;
/** Statuses after which nothing changes any more ("unconfirmed" can still be accepted). */
export const FINAL = ['served', 'rejected', 'cancelled'];
export const KNOWN = ['received', 'handoff', 'accepted', 'ready', 'unconfirmed', ...FINAL];

/**
 * @typedef {object} Tracked
 * @property {string} key       the order's client key
 * @property {string} number    number of the day
 * @property {number} at        when it was sent (ms)
 * @property {string} status
 * @property {number} [checked] when its status was last asked (ms)
 * @property {string} [reason]   why staff refused it (#15): sold_out, kitchen_closed, duplicate, other
 * @property {string} [readyBy]  when staff said it would be ready (D-073), ISO time
 * @property {number} [rated]    the stars this phone gave the service, once served (D-073)
 */

/** @param {string} cafe */
const storeKey = (cafe) => `dm:${cafe}:order`;

/**
 * The order this phone sent last at this café, if recent.
 * @param {Storage | null} storage
 * @param {string} cafe
 * @param {number} now
 * @returns {Tracked | null}
 */
export function loadTracked(storage, cafe, now) {
  try {
    const t = JSON.parse(storage?.getItem(storeKey(cafe)) ?? 'null');
    if (
      !t ||
      typeof t.key !== 'string' ||
      typeof t.number !== 'string' ||
      typeof t.at !== 'number' ||
      now - t.at > KEEP_MS ||
      now < t.at
    )
      return null;
    return {
      key: t.key,
      number: t.number,
      at: t.at,
      status: KNOWN.includes(t.status) ? t.status : 'received',
      ...(typeof t.checked === 'number' && t.checked >= t.at ? { checked: t.checked } : {}),
      ...(typeof t.reason === 'string' && /^[a-z_]{1,20}$/.test(t.reason)
        ? { reason: t.reason }
        : {}),
      ...(typeof t.readyBy === 'string' && !isNaN(Date.parse(t.readyBy))
        ? { readyBy: t.readyBy }
        : {}),
      ...(t.rated >= 1 && t.rated <= 5 ? { rated: Math.round(t.rated) } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * @param {Storage | null} storage
 * @param {string} cafe
 * @param {Tracked | null} t   null forgets it
 */
export function saveTracked(storage, cafe, t) {
  try {
    if (t) storage?.setItem(storeKey(cafe), JSON.stringify(t));
    else storage?.removeItem(storeKey(cafe));
  } catch {
    /* storage blocked: followed for this visit only */
  }
}

/**
 * The next check without the live line, in ms from now, or null after the first hour: 30 s
 * after the last one, so reloading the page never adds one.
 * @param {Tracked} t
 * @param {number} now
 */
export function nextCheck(t, now) {
  if (now - t.at > CHECK_FOR) return null;
  return Math.max(0, Math.max(t.checked ?? t.at, t.at) + CHECK_EVERY - now);
}
