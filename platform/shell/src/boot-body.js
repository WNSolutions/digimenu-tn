// @ts-check
/**
 * Builds the `/api/boot` answer (format 1, core/app/context.js `Boot`) from a café's active
 * configuration. Pure: the Worker and the local dev server both use it, so they cannot drift.
 */
import { missingNeeds } from './module-needs.js';
import { accentTokens, themeTokens, THEME_FONTS } from '../../../core/ui/accent.js';
import { cafeLanguages } from '../../../core/i18n.js';

/** @typedef {import('../../../core/app/context.js').Boot} Boot */
/** @typedef {import('../../../core/app/extensions.js').BootModule} BootModule */

/**
 * The parts of the café configuration (core/schemas/cafe-config.schema.json) the boot reads.
 * @typedef {object} CafeConfig
 * @property {string} slug
 * @property {import('../../../core/i18n.js').LocalizedText} names
 * @property {{ enabled: import('../../../core/i18n.js').Lang[], default: import('../../../core/i18n.js').Lang }} languages
 * @property {{ unavailable?: 'grey' | 'hide', prices?: 'full' | 'short' }} [menu]
 * @property {{ address?: import('../../../core/i18n.js').LocalizedText, mapUrl?: string,
 *   phone?: string, social?: string[] }} [info]
 * @property {import('../../../core/hours.js').Hours} [hours]
 * @property {string} [timeZone]
 * @property {{ primaryColor: string, buttonColor?: string, logo?: string, theme?: CafeTheme }} branding
 * @property {{ maxQtyPerLine?: number, listMaxAgeHours?: number }} [ordering]
 * @property {Record<string, { enabled: boolean, settings?: Record<string, unknown> }>} [modules]
 * @property {string} [status]
 * @property {string} [type]   the type of business (D-073); missing means a café
 */

/**
 * A café's own theme (ADR-0014): see `branding.theme` in cafe-config.schema.json.
 * @typedef {{ background: string, surface?: string, text?: string, line?: string,
 *   font?: string, cover?: string, logo?: 'plate' | 'bare' }} CafeTheme
 */

/**
 * The privacy notice shown at checkout (ADR-0010), in the boot answer so checkout needs no
 * extra call. Texts are LocalizedText; `version` is sent back with the order.
 * @typedef {{ version: number, short: Record<string, string>, full: Record<string, string>,
 *   optIn: Record<string, Record<string, string>> }} PrivacyNotice
 */

/**
 * Order types the café accepts, each with its channels (enabled modules only), and whether
 * dine-in needs a name and phone.
 * @param {CafeConfig & { ordering?: any }} config
 */
export function orderingInfo(config) {
  /** @type {Record<string, string[]>} */
  const types = {};
  for (const [type, value] of Object.entries(config.ordering?.types ?? {})) {
    const channel = /** @type {any} */ (value).channel;
    const list = (Array.isArray(channel) ? channel : [channel]).filter(
      (key) => key && config.modules?.[key]?.enabled,
    );
    if (list.length) types[type] = list;
  }
  return { types, dineInDetails: config.ordering?.dineInDetails ?? 'required' };
}

/**
 * Which table the link names, and whether its check code is right. An unknown or retired table
 * still opens the menu, as "no table" (ADR-0004).
 * @param {{ label: string, check_code: string, active: number | boolean } | null} row
 * @param {string | null} code
 * @returns {{ label: string, valid: boolean, code?: string } | null}
 *   `code` comes back only when it is right, so the page can send it with the order.
 */
export function tableStatus(row, code) {
  if (!row || !row.active) return null;
  const valid = Boolean(code) && String(code).toUpperCase() === row.check_code;
  return { label: row.label, valid, ...(valid ? { code: row.check_code } : {}) };
}

/**
 * The café's public information for the customer's "Info" sheet (C-06): address, map link,
 * business phone and social links, as the café published them. Null when there is none.
 * @param {CafeConfig} config
 */
export function publicInfo(config) {
  const i = config.info ?? {};
  const out = {
    ...(i.address ? { address: i.address } : {}),
    ...(i.mapUrl ? { mapUrl: i.mapUrl } : {}),
    ...(i.phone ? { phone: i.phone } : {}),
    ...(i.social?.length ? { social: i.social } : {}),
  };
  return Object.keys(out).length ? out : null;
}

/** @param {ReturnType<typeof publicInfo>} info */
const withInfo = (info) => (info ? { info } : {});

/**
 * Only enabled modules whose customer code is in the release (MOD-03: off means zero bytes),
 * and that have every setting they need (`needs`, module-needs.js).
 * @param {CafeConfig} config
 * @param {Record<string, { entry?: string, texts?: BootModule['texts'], needs?: string[] }>} available
 * @returns {BootModule[]}
 */
export function enabledModules(config, available) {
  return Object.entries(config.modules ?? {})
    .filter(
      ([key, m]) =>
        m.enabled && available[key] && missingNeeds(m.settings, available[key].needs).length === 0,
    )
    .map(([key, m]) => ({
      key,
      ...(available[key].entry ? { entry: available[key].entry } : {}),
      settings: m.settings ?? {},
      texts: available[key].texts ?? {},
    }));
}

/** A plain file name at the top of the café's media folder: the release build publishes those
 * files only (tools/release/build.js), so anything else would be a broken image. */
const LOGO_FILE = /^[a-z0-9][a-z0-9._-]*\.(svg|png|webp)$/;
/** An image uploaded in the staff app (D-073): served by the Worker from the database. */
const UPLOADED = /^up-[0-9a-f]{12}\.(png|webp|jpg)$/;

/**
 * Where the café's logo is served: the deployment's media folder is published with the static
 * site (`/media/<café>/<file>`), so a logo never costs a Worker request.
 * @param {CafeConfig} config
 * @returns {string | null}
 */
export function logoUrl(config) {
  return mediaUrl(config, config.branding?.logo);
}

/**
 * @param {CafeConfig} config
 * @param {string | undefined} file
 */
function mediaUrl(config, file) {
  if (file && UPLOADED.test(file)) return `/api/media/${config.slug}/${file}`;
  return file && LOGO_FILE.test(file) ? `/media/${config.slug}/${file}` : null;
}

/**
 * The theme as the page needs it: colours go with the accent tokens; this says whether the
 * page is dark, which display font, the cover photo and how the logo is drawn.
 * @param {CafeConfig} config
 * @param {boolean} dark
 */
export function themeInfo(config, dark) {
  const theme = config.branding?.theme;
  if (!theme) return null;
  const cover = mediaUrl(config, theme.cover);
  return {
    dark,
    ...(theme.font && /** @type {readonly string[]} */ (THEME_FONTS).includes(theme.font)
      ? { font: theme.font }
      : {}),
    ...(cover ? { cover } : {}),
    logo: /** @type {'bare' | 'plate'} */ (theme.logo === 'bare' ? 'bare' : 'plate'),
  };
}

/**
 * The café's look (ADR-0014): its colour tokens (contrast-checked), its theme if it has a valid
 * one, and its logo. The customer menu and, since D-072, the staff app wear it.
 * @param {CafeConfig} config
 */
export function cafeLook(config) {
  const logo = logoUrl(config);
  const theme = themeTokens(config.branding);
  const themed = theme.errors.length === 0 ? themeInfo(config, theme.dark) : null;
  return {
    accent: { ...accentTokens(config.branding).tokens, ...(themed ? theme.tokens : {}) },
    ...(themed ? { theme: themed } : {}),
    ...(logo ? { logo } : {}),
  };
}

/** Menus as customers get them, per published menu and set of modules switched on. */
const shown = new WeakMap();

/**
 * The menu with each item's module data kept only for the modules switched on (MOD-03: a module
 * that is off leaves no trace on the customer's page). The stored menu keeps everything, ready
 * if the module is switched on again. Built once per published menu and set of modules.
 * @param {any} menu
 * @param {string[]} keys
 */
export function menuFor(menu, keys) {
  if (!menu?.categories) return menu;
  const id = keys.slice().sort().join(',');
  const byKeys = shown.get(menu) ?? new Map();
  shown.set(menu, byKeys);
  const hit = byKeys.get(id);
  if (hit) return hit;
  const on = new Set(keys);
  const item = (/** @type {any} */ it) => {
    if (!it.ext) return it;
    const { ext, ...rest } = it;
    const kept = Object.entries(ext).filter(([k]) => on.has(k));
    return kept.length ? { ...rest, ext: Object.fromEntries(kept) } : rest;
  };
  const out = {
    ...menu,
    categories: menu.categories.map((/** @type {any} */ c) => ({
      ...c,
      groups: c.groups.map((/** @type {any} */ g) => ({ ...g, items: g.items.map(item) })),
    })),
  };
  byKeys.set(id, out);
  return out;
}

/**
 * @param {object} input
 * @param {CafeConfig} input.config
 * @param {{ label: string, valid: boolean } | null} input.table
 * @param {import('../../../core/menu/snapshot.js').Snapshot} input.menu
 * @param {{ version: string, entry: string, css: string }} input.release
 * @param {BootModule[]} input.modules
 * @param {PrivacyNotice | null} [input.privacy]
 * @param {boolean} [input.paused]   staff paused new orders (#29)
 * @returns {Boot & { release: { version: string, entry: string, css: string } }}
 */
export function bootBody({
  config,
  table,
  menu,
  release,
  modules,
  privacy = null,
  paused = false,
}) {
  const look = cafeLook(config);
  return {
    v: 1,
    release,
    cafe: {
      slug: config.slug,
      name: config.names,
      ...(look.logo ? { logo: look.logo } : {}),
      languages: cafeLanguages(config.languages),
      ...(config.hours ? { hours: config.hours } : {}),
      timeZone: config.timeZone ?? 'Africa/Tunis',
      ...withInfo(publicInfo(config)),
      unavailable: config.menu?.unavailable ?? 'grey',
      maxQtyPerLine: config.ordering?.maxQtyPerLine ?? 20,
      ...(config.ordering?.listMaxAgeHours
        ? { listMaxAgeHours: config.ordering.listMaxAgeHours }
        : {}),
      accent: look.accent,
      ...(look.theme ? { theme: look.theme } : {}),
      ...(config.menu?.prices === 'short' ? { prices: 'short' } : {}),
    },
    table,
    menu: menuFor(
      menu,
      modules.map((m) => m.key),
    ),
    modules,
    ordering: { ...orderingInfo(config), ...(paused ? { paused: true } : {}) },
    privacy,
  };
}
