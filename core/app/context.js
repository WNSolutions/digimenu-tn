// @ts-check
/**
 * Shared state of the customer page and the small helpers every view uses.
 */
import fr from '../i18n/fr.json' with { type: 'json' };
import en from '../i18n/en.json' with { type: 'json' };
import { translator, pick } from '../i18n.js';
import { formatPrice, formatShortPrice } from '../money.js';

/** @typedef {import('../i18n.js').Lang} Lang */
/** @typedef {import('../i18n.js').LocalizedText} LocalizedText */
/** @typedef {import('../menu/snapshot.js').Snapshot} Snapshot */
/** @typedef {import('../list.js').List} List */

/** @type {Record<Lang, import('../i18n.js').Texts>} */
export const TEXTS = { fr, en };

/**
 * What `/api/boot` returns (format 1). The platform shell builds it from the café's active
 * configuration, its table and its published menu snapshot.
 *
 * @typedef {object} Boot
 * @property {number} v
 * @property {{ slug: string, name: LocalizedText, logo?: string,
 *   languages: { enabled: Lang[], default: Lang },
 *   hours?: import('../hours.js').Hours, timeZone?: string,
 *   info?: { address?: LocalizedText, mapUrl?: string, phone?: string, social?: string[] },
 *   unavailable: 'grey' | 'hide', maxQtyPerLine: number, listMaxAgeHours?: number,
 *   accent?: Record<string, string>, prices?: 'full' | 'short',
 *   theme?: { dark: boolean, font?: string, cover?: string, logo?: 'plate' | 'bare' } }} cafe
 *   `theme`: the café's own theme (ADR-0014); its colours are in `accent` (`--dm-cafe-bg` …)
 * @property {{ label: string, valid: boolean, code?: string } | null} table
 * @property {Snapshot} menu
 * @property {{ savedAt: number } | null} [offline]   set by the boot page when this is the saved copy
 * @property {import('./extensions.js').BootModule[]} [modules]   only the modules switched on (MOD-03)
 * @property {{ types: Record<string, string[]>, dineInDetails: 'required' | 'optional' | 'none',
 *   paused?: boolean }} [ordering]   `paused`: staff paused new orders (#29)
 *   order types the café accepts, each with its channels (main one first)
 * @property {{ version: number, short: Record<string, string>, full: Record<string, string>,
 *   optIn: Record<string, Record<string, string>> } | null} [privacy]   the notice shown at checkout
 */

/**
 * @typedef {object} Ctx
 * @property {Boot} boot
 * @property {Lang} lang
 * @property {List} list
 * @property {Map<string, import('../menu/snapshot.js').Entry>} index
 * @property {(key: string, vars?: Record<string, string | number>) => string} t
 * @property {(text: LocalizedText | undefined) => { text: string, lang: Lang }} pick
 * @property {(millimes: number) => string} price
 * @property {(list: List) => void} setList
 * @property {(lang: Lang) => void} setLang
 * @property {(message: string) => void} announce
 * @property {() => Date} now
 * @property {() => ReturnType<typeof import('../list.js').checkList>} check   the list checked against the menu (cached)
 * @property {import('./extensions.js').Registry} ext   contributions of the enabled modules
 * @property {(item: import('../menu/snapshot.js').Item) => HTMLElement | null} [itemPhoto]
 *   the item's enlarged photo for its sheet, once item-extras.js has loaded (#29, M-08)
 * @property {(item: import('../menu/snapshot.js').Item) => HTMLElement | null} [itemExtras]
 *   modules' labels and blocks for the item sheet, once item-extras.js has loaded (#29)
 * @property {Storage | null} [storage]   the phone's localStorage, or null when refused
 * @property {(t: import('./order-store.js').Tracked, o?: { open?: boolean, extra?: Node[], opened?: () => void }) => void} [trackOrder]
 *   follow an order just sent ("Ma commande", order-track.js); `open` shows its waiting screen
 *   at once, with `extra` (the modules' blocks for the order just sent) under it (D-073)
 * @property {Promise<void>} ready   resolves once the enabled modules are registered
 */

/**
 * Builds the language-dependent parts of a context.
 * @param {Lang} lang
 * @param {'full' | 'short'} [prices]   the café's price style (`menu.prices`)
 */
export function langParts(lang, prices = 'full') {
  return {
    lang,
    t: translator(TEXTS[lang], TEXTS.fr),
    /** @param {LocalizedText | undefined} text */
    pick: (text) => pick(text, lang),
    price: prices === 'short' ? formatShortPrice : formatPrice,
  };
}
