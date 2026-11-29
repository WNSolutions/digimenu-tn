// @ts-check
/**
 * payment_choice (M-04), customer side (issue #29, US-18).
 *
 * At checkout: "Vous paierez comment ?" with the ways the café accepts (settings.methods:
 * cash, card, mobile; nothing chosen first). The answer goes to the server hook, which checks it
 * and keeps it with the order; staff read it on the order card. No payment happens online.
 * Required or not is the café's setting (settings.required).
 *
 * Imports nothing: everything comes from `api` (MOD-02).
 */

/** @typedef {import('../../core/app/extensions.js').ModuleApi} ModuleApi */

export const METHODS = /** @type {const} */ (['cash', 'card', 'mobile']);

/**
 * The café's methods, in the fixed order; cash and card when not set.
 * @param {any} settings
 */
export function methodsOf(settings) {
  const set = new Set(Array.isArray(settings?.methods) ? settings.methods : ['cash', 'card']);
  return METHODS.filter((m) => set.has(m));
}

/** @param {ModuleApi} api */
export default function register(api) {
  const methods = methodsOf(api.settings);
  // One way or none: nothing to choose, so nothing is asked (the server agrees).
  if (methods.length < 2) return;
  api.contribute('checkout.fields', ({ lang }) => {
    const t = api.texts(lang);
    return {
      fields: [
        {
          kind: 'choice',
          name: 'method',
          legend: t('legend'),
          required: api.settings?.required === true,
          options: methods.map((m) => ({ value: m, label: t(`method.${m}`) })),
        },
      ],
    };
  });
}
