// @ts-check
/**
 * photos (M-08), customer side (issue #29, US-23).
 *
 * An item names one of the café's published photos (staff app, Carte, the item's "Photo"; stored
 * in items.ext.photos.photo). This gives the core that name; the core builds both addresses inside
 * the café's own media folder, so a module can never point a photo anywhere else, and draws them:
 * the thumbnail at the leading end of the item's row, the enlarged photo at the top of its sheet.
 * Loading rules (lazy, data-saving mode, a failed photo leaves no frame) are the core's
 * (core/app/item-extras.js).
 *
 * Imports nothing: everything comes from `api` (MOD-02). The type import is for the checker.
 */

/** @typedef {import('../../core/app/extensions.js').ModuleApi} ModuleApi */

const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;

/**
 * The item's photo name, or null.
 * @param {unknown} ext   items.ext.photos
 */
export function photoOf(ext) {
  const photo = /** @type {any} */ (ext)?.photo;
  return typeof photo === 'string' && NAME.test(photo) ? photo : null;
}

/** @param {ModuleApi} api */
export default function register(api) {
  api.contribute('menu.itemMedia', ({ ext }) => {
    const photo = photoOf(ext);
    return photo ? { photo } : null;
  });
}
