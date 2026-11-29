// @ts-check
/**
 * Item photos (#29, M-08): the files a café's media folder holds under `items/`, checked before
 * they are published with the static site (so a photo never costs a Worker request).
 *
 *   media/<café>/items/<name>.webp         enlarged photo, for the item sheet: at most 120 KB
 *   media/<café>/items/<name>.thumb.webp   thumbnail, for the menu row: at most 30 KB
 *
 * WebP only, as the deploy repository's media rules say. Every photo needs both files. `<name>`
 * is what the menu editor offers for an item (items.ext.photos.photo); the customer page builds
 * both addresses from it.
 *
 * The sizes are read from the files' own headers: no image library, nothing is decoded.
 */

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

export const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const FILE = /^([a-z0-9][a-z0-9-]{0,60})(\.thumb)?\.webp$/;
export const LIMITS = {
  thumb: { bytes: 30 * 1024, minSide: 96, maxSide: 512 },
  large: { bytes: 120 * 1024, minSide: 320, maxSide: 1600 },
};

/**
 * Width and height of a WebP file, from its header; null for anything else.
 * @param {Uint8Array} b
 * @returns {{ type: 'webp', w: number, h: number } | null}
 */
export function imageSize(b) {
  const ascii = (/** @type {number} */ at, /** @type {number} */ n) =>
    String.fromCharCode(...b.subarray(at, at + n));
  // WebP: RIFF....WEBP then a VP8 (lossy), VP8L (lossless) or VP8X (extended) chunk.
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a)
      return {
        type: 'webp',
        w: (b[26] | (b[27] << 8)) & 0x3fff,
        h: (b[28] | (b[29] << 8)) & 0x3fff,
      };
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { type: 'webp', w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X')
      return {
        type: 'webp',
        w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)),
        h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)),
      };
    return null;
  }
  return null;
}

/**
 * @typedef {object} Photo
 * @property {string} thumb   file name of the thumbnail
 * @property {string} large   file name of the enlarged photo
 * @property {number} w       the enlarged photo's width and height, in pixels
 * @property {number} h
 */

/**
 * The photos in a café's `items/` folder, with every problem in words. A folder that does not
 * exist has no photos and no problems.
 * @param {string} dir
 * @returns {{ photos: Record<string, Photo>, problems: string[] }}
 */
export function checkPhotos(dir) {
  /** @type {Record<string, Partial<Record<'thumb' | 'large', { file: string, w: number, h: number }>>>} */
  const found = {};
  /** @type {string[]} */
  const problems = [];
  if (!existsSync(dir)) return { photos: {}, problems };
  for (const file of readdirSync(dir).sort()) {
    if (file.startsWith('.') || file === 'README.md') continue;
    const m = FILE.exec(file);
    if (!m) {
      problems.push(
        `${file}: photos are WebP files named <name>.webp and <name>.thumb.webp (lowercase letters, digits, hyphens)`,
      );
      continue;
    }
    const [, name, thumb] = m;
    const kind = thumb ? 'thumb' : 'large';
    const limit = LIMITS[kind];
    const bytes = statSync(path.join(dir, file)).size;
    const size = imageSize(readFileSync(path.join(dir, file)));
    if (!size) {
      problems.push(`${file}: not a WebP image`);
      continue;
    }
    if (bytes > limit.bytes)
      problems.push(
        `${file}: ${Math.ceil(bytes / 1024)} KB, the ${kind === 'thumb' ? 'thumbnail' : 'enlarged photo'} limit is ${limit.bytes / 1024} KB`,
      );
    const side = Math.max(size.w, size.h);
    const short = Math.min(size.w, size.h);
    if (short < limit.minSide || side > limit.maxSide)
      problems.push(
        `${file}: ${size.w} × ${size.h} px; ${kind === 'thumb' ? 'thumbnails' : 'enlarged photos'} are ${limit.minSide} to ${limit.maxSide} px a side`,
      );
    if (found[name]?.[kind]) problems.push(`${file}: ${name} already has a ${kind} file`);
    (found[name] ??= {})[kind] = { file, w: size.w, h: size.h };
  }
  /** @type {Record<string, Photo>} */
  const photos = {};
  for (const [name, f] of Object.entries(found)) {
    if (!f.thumb || !f.large) {
      problems.push(`${name}: needs both ${name}.webp and ${name}.thumb.webp`);
      continue;
    }
    photos[name] = { thumb: f.thumb.file, large: f.large.file, w: f.large.w, h: f.large.h };
  }
  return { photos, problems };
}
