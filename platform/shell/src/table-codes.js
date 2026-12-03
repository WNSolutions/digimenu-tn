// @ts-check
/**
 * Table labels and check codes (ADR-0004), shared by the staff app's Tables tab
 * (tables-api.js) and the table tool for the deploy repository (tools/tables/tables.js).
 * No Node or Worker API beyond WebCrypto, so both run it.
 */

/** Crockford base32: digits and capitals without I, L, O and U. */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** A check code: 6 characters of that alphabet. */
export const CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/;
/** A table label as a link carries it: letters, digits and hyphens, at most 16 characters. */
export const LABEL = /^[A-Za-z0-9][A-Za-z0-9-]{0,15}$/;
/** At most this many tables in one range ("1-200"). */
export const MAX_RANGE = 200;

/**
 * A new random check code. 32 divides 256, so each character is uniform.
 * @param {(n: number) => Uint8Array} [random]
 */
export function newCode(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return Array.from(random(6), (b) => ALPHABET[b % 32]).join('');
}

/**
 * Expands "1-12,T1-T4,Bar" into labels: a range keeps its prefix and counts its number.
 * Spaces inside a name become hyphens ("Terrasse 1" → "Terrasse-1"), as a link cannot carry
 * them; commas and semicolons separate.
 * @param {string} spec
 * @returns {string[]}
 */
export function expandLabels(spec) {
  /** @type {string[]} */
  const out = [];
  for (const part of spec
    .split(/[,;\n]/)
    .map((p) =>
      p
        .trim()
        .replace(/\s*-\s*/g, '-')
        .replace(/\s+/g, '-'),
    )
    .filter(Boolean)) {
    const range = /^([A-Za-z]*)(\d+)-\1?(\d+)$/.exec(part);
    if (range) {
      const [, prefix, from, to] = range;
      const a = Number(from);
      const b = Number(to);
      if (b < a || b - a > MAX_RANGE - 1)
        throw new Error(`"${part}" is not a range of at most ${MAX_RANGE} tables.`);
      for (let n = a; n <= b; n += 1) out.push(`${prefix}${n}`);
    } else out.push(part);
  }
  return out;
}
