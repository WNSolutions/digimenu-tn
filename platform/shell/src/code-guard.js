// @ts-check
/**
 * Slows down guessing of table check codes (#17, ADR-0004, NFR-12).
 *
 * A check code is 6 characters of Crockford base32: about one chance in a billion per try. To
 * keep guessing impractical, every request that carries a table code (the menu's boot and a
 * dine-in order) counts against a limit per device address, café and table: 20 a minute, far
 * more than a table's customers reload. Above it, the code is treated as wrong for the rest of
 * the minute, whatever it is: the menu opens without the table, and an order is refused with
 * "ask your waiter". A guesser learns nothing, and gets at most about 29 000 tries a day per
 * table, instead of millions.
 *
 * It uses Cloudflare's Rate Limiting binding (`CODE_LIMIT`, wrangler.template.jsonc): counts are
 * kept by Cloudflare for a minute, per location, and nothing is stored by us; the address is
 * never written down. Without the binding (local tools, most tests) nothing is limited.
 */

/** @typedef {{ limit: (o: { key: string }) => Promise<{ success: boolean }> }} RateLimit */

/**
 * Whether this request may have its table code checked now.
 * @param {Request} request
 * @param {{ CODE_LIMIT?: RateLimit, ENVIRONMENT?: string }} env
 * @param {string} cafeId
 * @param {string} table   the table label, as sent
 * @param {{ perAddress?: boolean }} [o]   false: one counter whatever the address
 */
export async function codeCheckAllowed(request, env, cafeId, table, o = {}) {
  if (!env.CODE_LIMIT) return true;
  const address = o.perAddress === false ? '' : (request.headers.get('cf-connecting-ip') ?? '');
  try {
    // Preview and production share the account's counters: the environment keeps them apart.
    const key = `${env.ENVIRONMENT ?? ''}|${cafeId}|${table.toUpperCase()}|${address}`;
    return (await env.CODE_LIMIT.limit({ key })).success;
  } catch {
    // The limiter is a guard, not a gate: if it fails, customers still get their menu.
    return true;
  }
}
