// @ts-check
/**
 * A café's item photos (#29, M-08), as the release build published them with the static site:
 * `/media/<café>/photos.json` lists each photo's thumbnail and enlarged file
 * (tools/release/photos.js). The menu editor offers these names, and an item may name only one
 * of them (items.ext.photos.photo). Customers' phones load the files straight from the static
 * site, so a photo never costs a Worker request.
 */

const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const FILE = /^[a-z0-9][a-z0-9-]{0,60}(\.thumb)?\.webp$/;

/**
 * @typedef {object} Photo
 * @property {string} thumb
 * @property {string} large
 * @property {number} w
 * @property {number} h
 */

/**
 * The café's photos, or none when the list is missing or not a list: the asset layer answers a
 * missing file with the boot page (single-page application mode), so a café without photos
 * gets HTML back.
 * @param {{ fetch: (r: Request) => Promise<Response> } | undefined} assets
 * @param {string} slug
 * @param {string} origin
 * @returns {Promise<Record<string, Photo>>}
 */
export async function cafePhotos(assets, slug, origin) {
  if (!assets) return {};
  try {
    const res = await assets.fetch(new Request(new URL(`/media/${slug}/photos.json`, origin)));
    if (!res.ok) return {};
    const body = /** @type {any} */ (await res.json());
    if (body?.v !== 1 || !body.photos || typeof body.photos !== 'object') return {};
    /** @type {Record<string, Photo>} */
    const out = {};
    for (const [name, p] of Object.entries(body.photos)) {
      if (
        NAME.test(name) &&
        FILE.test(p?.thumb) &&
        FILE.test(p?.large) &&
        Number.isInteger(p.w) &&
        Number.isInteger(p.h)
      )
        out[name] = { thumb: p.thumb, large: p.large, w: p.w, h: p.h };
    }
    return out;
  } catch {
    return {};
  }
}
