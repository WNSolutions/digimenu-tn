// @ts-check
/**
 * Item extras (#29): what modules add to an item, from the item's own data (`item.ext.<module>`,
 * filled in the staff app's menu editor):
 *   menu.itemBadge   small labels under the item's name in the menu (at most 6), and all of
 *                    them in the item sheet;
 *   menu.itemDetail  blocks in the item sheet (e.g. "Tags are provided by the café");
 *   menu.itemMedia   the item's photo (M-08): a 64 px thumbnail at the leading end of its row,
 *                    the price moved under the description, and the enlarged photo at the top of
 *                    its sheet (16:9, at most 200 px high).
 *
 * Photos are the café's own files on the static site, `/media/<café>/items/<name>.thumb.webp` and
 * `<name>.webp`: a module gives a name, never an address. They load only as they come near the
 * screen. In data-saving mode (Save-Data) none loads until the customer taps "Afficher les
 * photos" (US-23), for this visit. A photo that fails is removed with its frame.
 *
 * Its own file, loaded only when a module contributes to these points: outside the core's size
 * budget. It imports nothing but its texts; the core passes what it needs (kit), so no code is
 * shared between files.
 *
 * A badge is `{ text, icon?: { paths } }`. The text is set as text; the icon is drawn from SVG
 * path data only (24 × 24, stroked like the core's icons), so nothing is ever parsed as HTML.
 * An icon is never the only carrier of meaning: the text is always there.
 */

import fr from '../i18n/photos/fr.json' with { type: 'json' };
import ar from '../i18n/photos/ar.json' with { type: 'json' };
import en from '../i18n/photos/en.json' with { type: 'json' };

const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]{1,400}$/;
const PHOTO = /^[a-z0-9][a-z0-9-]{0,60}$/;
const TEXTS = { fr, ar, en };
const SHOWN = 'dm:photos';
const SVG = 'http://www.w3.org/2000/svg';
const IN_LIST = 6;

/** @typedef {import('./context.js').Ctx} Ctx */
/** @typedef {import('../menu/snapshot.js').Item} Item */
/** @typedef {{ text: string, icon?: { paths: string[] } }} Badge */

/**
 * @typedef {object} Kit
 * @property {typeof import('./dom.js').h} h
 * @property {typeof import('./blocks.js').renderBlocks} renderBlocks
 */

/**
 * An icon from path data, or null when the data is not plain path data.
 * @param {unknown} paths
 * @returns {SVGSVGElement | null}
 */
export function badgeIcon(paths) {
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    paths.length > 12 ||
    !paths.every((p) => typeof p === 'string' && PATH.test(p))
  )
    return null;
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    class: 'dm-badge-icon',
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }))
    svg.setAttribute(k, v);
  for (const d of paths) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * What each module gives for this item at a point. A module that throws gives nothing.
 * @param {Ctx} ctx
 * @param {'menu.itemBadge' | 'menu.itemDetail'} point
 * @param {Item} item
 * @returns {{ key: string, list: any[] }[]}
 */
function collect(ctx, point, item) {
  const out = [];
  for (const { key, fn } of ctx.ext.itemPoints[point]) {
    const ext = item.ext?.[key];
    if (ext === undefined) continue;
    try {
      const list = fn({ ext, lang: ctx.lang, item: { id: item.id } });
      if (Array.isArray(list) && list.length) out.push({ key, list });
    } catch (err) {
      ctx.ext.report(`module ${key}: ${point} failed`, err);
    }
  }
  return out;
}

/**
 * An item's labels, or null.
 * @param {Ctx} ctx
 * @param {Item} item
 * @param {Kit} kit
 * @param {number} max
 */
export function badges(ctx, item, kit, max) {
  /** @type {Badge[]} */
  const list = collect(ctx, 'menu.itemBadge', item)
    .flatMap((c) => c.list)
    .filter((b) => b && typeof b.text === 'string' && b.text.trim())
    .slice(0, max);
  if (!list.length) return null;
  return kit.h(
    'ul',
    { class: 'dm-badges', role: 'list' },
    list.map((b) =>
      kit.h(
        'li',
        { class: 'dm-badge' },
        badgeIcon(b.icon?.paths),
        kit.h('span', null, b.text.trim().slice(0, 40)),
      ),
    ),
  );
}

/**
 * The item's photo name from the first module that gives a valid one, or null.
 * @param {Ctx} ctx
 * @param {Item} item
 */
export function photoName(ctx, item) {
  for (const { key, fn } of ctx.ext.itemPoints['menu.itemMedia']) {
    const ext = item.ext?.[key];
    if (ext === undefined) continue;
    try {
      const media = fn({ ext, lang: ctx.lang, item: { id: item.id } });
      if (typeof media?.photo === 'string' && PHOTO.test(media.photo)) return media.photo;
    } catch (err) {
      ctx.ext.report(`module ${key}: menu.itemMedia failed`, err);
    }
  }
  return null;
}

/**
 * Where a photo is: always inside the café's own media folder.
 * @param {Ctx} ctx
 * @param {string} name
 * @param {boolean} thumb
 */
export const photoUrl = (ctx, name, thumb) =>
  `/media/${ctx.boot.cafe.slug}/items/${name}${thumb ? '.thumb' : ''}.webp`;

/** True when the phone asks to save data and the customer has not asked for photos this visit. */
function savingData() {
  const nav = /** @type {any} */ (navigator);
  if (nav.connection?.saveData !== true) return false;
  try {
    return sessionStorage.getItem(SHOWN) !== '1';
  } catch {
    return true;
  }
}

/**
 * A photo element that removes itself, with what it was added for, when the file fails.
 * @param {Kit} kit
 * @param {string} cls
 * @param {string} src
 * @param {() => void} onFail
 */
function photo(kit, cls, src, onFail) {
  const img = /** @type {HTMLImageElement} */ (
    kit.h('img', { class: cls, src, alt: '', loading: 'lazy', decoding: 'async' })
  );
  img.addEventListener('error', onFail, { once: true });
  return img;
}

/**
 * Adds the labels to the menu on screen, and gives the item sheet its extras.
 * @param {HTMLElement} root   the menu
 * @param {Ctx} ctx
 * @param {Kit} kit
 */
export function decorate(root, ctx, kit) {
  /** @type {Map<string, Item>} */
  const items = new Map();
  for (const c of ctx.boot.menu.categories)
    for (const g of c.groups) for (const it of g.items) if (it.ext) items.set(it.id, it);
  /** @type {{ li: HTMLElement, name: string }[]} */
  const withPhoto = [];
  for (const li of /** @type {NodeListOf<HTMLElement>} */ (
    root.querySelectorAll('li[data-item]')
  )) {
    const item = items.get(li.dataset.item ?? '');
    if (!item) continue;
    const row = badges(ctx, item, kit, IN_LIST);
    if (row) li.querySelector('.dm-item-text')?.append(row);
    const name = photoName(ctx, item);
    if (name) withPhoto.push({ li, name });
  }

  // Photos: now, or once the customer asks for them in data-saving mode.
  let photosOn = !savingData();
  const drawPhotos = () => {
    for (const { li, name } of withPhoto) {
      li.classList.add('dm-item--photo');
      li.prepend(
        photo(kit, 'dm-photo', photoUrl(ctx, name, true), () => {
          li.querySelector('.dm-photo')?.remove();
          li.classList.remove('dm-item--photo');
        }),
      );
    }
  };
  if (withPhoto.length && photosOn) drawPhotos();
  else if (withPhoto.length) {
    const t = TEXTS[ctx.lang] ?? fr;
    const notice = kit.h(
      'div',
      { class: 'dm-photos-off' },
      kit.h('p', null, t.saveData),
      kit.h(
        'button',
        {
          type: 'button',
          class: 'dm-plain',
          onclick: () => {
            try {
              sessionStorage.setItem(SHOWN, '1');
            } catch {
              // This visit only, then.
            }
            photosOn = true;
            notice.remove();
            drawPhotos();
          },
        },
        t.show,
      ),
    );
    root.querySelector('section')?.before(notice);
  }

  ctx.itemPhoto = (item) => {
    const name = photosOn ? photoName(ctx, item) : null;
    if (!name) return null;
    const img = photo(kit, 'dm-itemsheet-photo', photoUrl(ctx, name, false), () => img.remove());
    return img;
  };
  ctx.itemExtras = (item) => {
    if (!item.ext) return null;
    const all = badges(ctx, item, kit, 50);
    const blocks = collect(ctx, 'menu.itemDetail', item).flatMap((c) =>
      kit.renderBlocks(ctx, c.list, { key: c.key, replace: () => {} }),
    );
    return all || blocks.length
      ? kit.h('div', { class: 'dm-itemsheet-extras' }, all, blocks)
      : null;
  };
}
