// @ts-check
/**
 * payment_choice (M-04), server side (issue #29, US-18).
 *
 * order.validate: the customer's answer must be one of the ways the café accepts; it is kept
 * with the order (orders.ext.payment_choice.method). No answer is fine unless the café made the
 * choice required (and only while at least two ways are offered, since the phone asks nothing
 * otherwise). Fail-closed: anything else refuses the order, and the phone says so.
 * orderCard: what staff read on the order card, in French and Arabic.
 *
 * Imports nothing from the platform (MOD-02); the list is repeated from client.js on purpose.
 */

const METHODS = ['cash', 'card', 'mobile'];
const NAMES = {
  cash: { fr: 'espèces', ar: 'نقدًا' },
  card: { fr: 'carte bancaire', ar: 'بطاقة بنكية' },
  mobile: { fr: 'paiement mobile', ar: 'الدفع عبر الهاتف' },
};

/** @param {any} settings */
const accepted = (settings) =>
  METHODS.filter((m) =>
    (Array.isArray(settings?.methods) ? settings.methods : ['cash', 'card']).includes(m),
  );

/**
 * @param {{ settings: any }} api
 * @param {{ input: unknown }} c
 * @returns {Promise<{ ext?: { method: string } } | { refuse: string }>}
 */
export async function validate(api, { input }) {
  const method = /** @type {any} */ (input)?.method;
  // With fewer than two ways left (e.g. only cash today), the phone asks nothing: never refuse
  // an order for an answer it could not give.
  const asked = accepted(api.settings).length > 1;
  if (method === undefined || method === null || method === '')
    return asked && api.settings?.required === true ? { refuse: 'payment_required' } : {};
  if (typeof method !== 'string' || !accepted(api.settings).includes(method))
    return { refuse: 'payment_method' };
  return { ext: { method } };
}

/**
 * @param {{ ext: unknown }} c
 * @returns {{ fr: string, ar: string } | null}
 */
export function orderCard({ ext }) {
  const method = /** @type {any} */ (ext)?.method;
  const name = Object.hasOwn(NAMES, method)
    ? NAMES[/** @type {keyof typeof NAMES} */ (method)]
    : null;
  return name ? { fr: `Paiement : ${name.fr}`, ar: `الدفع: ${name.ar}` } : null;
}
