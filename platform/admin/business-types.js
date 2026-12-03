// @ts-check
/**
 * The types of business DigiMenu serves (D-073), as the staff app names them. The keys are
 * the configuration's `type` (core/schemas/cafe-config.schema.json; checked on the server by
 * platform/shell/src/info-api.js BUSINESS_TYPES). A configuration without one is a café.
 */

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const BUSINESS_TYPE_TEXT = {
  fr: {
    restaurant: 'Restaurant',
    cafe: 'Café',
    tea_room: 'Salon de thé',
    bakery: 'Pâtisserie ou boulangerie',
    fast_food: 'Restauration rapide',
    bar: 'Bar',
    hotel: 'Hôtel',
    other: 'Autre',
  },
  en: {
    restaurant: 'Restaurant',
    cafe: 'Café or coffee shop',
    tea_room: 'Tea room',
    bakery: 'Bakery or pastry shop',
    fast_food: 'Fast food',
    bar: 'Bar',
    hotel: 'Hotel',
    other: 'Other',
  },
};

/** The keys, in the order the staff app lists them. */
export const BUSINESS_TYPES = Object.keys(BUSINESS_TYPE_TEXT.fr);

/**
 * @param {string | undefined | null} type
 * @param {'fr' | 'en'} lang
 */
export function businessTypeName(type, lang) {
  const key = type && Object.hasOwn(BUSINESS_TYPE_TEXT.fr, type) ? type : 'cafe';
  return BUSINESS_TYPE_TEXT[lang][key];
}
