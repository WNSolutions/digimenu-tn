// @ts-check
/**
 * Item extras (#29): labels drawn from modules' contributions, icons from path data only, a
 * failing module leaves the others drawn. A tiny stand-in for the browser's document is
 * enough: the file builds elements and nothing else.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgeIcon, badges, decorate, photoName, photoUrl } from './item-extras.js';

/** A minimal element: tag, attributes, children, text, classes, listeners. */
class El {
  /** @param {string} tag */
  constructor(tag) {
    this.tag = tag;
    /** @type {Record<string, string>} */
    this.attrs = {};
    /** @type {any[]} */
    this.children = [];
    this.dataset = {};
    /** @type {El | null} */
    this.parent = null;
    /** @type {Set<string>} */
    const classes = new Set();
    this.classList = {
      add: (/** @type {string} */ c) => classes.add(c),
      remove: (/** @type {string} */ c) => classes.delete(c),
      contains: (/** @type {string} */ c) => classes.has(c),
    };
    /** @type {Record<string, Function>} */
    this.on = {};
  }
  /** @param {string} k @param {string} v */
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  /** @param {...any} c */
  append(...c) {
    for (const x of c) if (x instanceof El) x.parent = this;
    this.children.push(...c);
  }
  /** @param {any} c */
  prepend(c) {
    if (c instanceof El) c.parent = this;
    this.children.unshift(c);
  }
  /** @param {any} c */
  before(c) {
    this.parent?.children.splice(this.parent.children.indexOf(this), 0, c);
    if (c instanceof El) c.parent = this.parent;
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  /** @param {string} type @param {Function} fn */
  addEventListener(type, fn) {
    this.on[type] = fn;
  }
  get text() {
    return this.children.map((c) => (typeof c === 'string' ? c : c.text)).join('');
  }
}
/** @type {any} */ (globalThis).document = {
  createElementNS: (/** @type {string} */ _ns, /** @type {string} */ tag) => new El(tag),
};

/** The core's h(), reduced: attributes and children (arrays flattened, nulls dropped). */
const h = /** @type {any} */ (
  (/** @type {string} */ tag, /** @type {any} */ attrs, /** @type {any[]} */ ...children) => {
    const el = new El(tag);
    for (const [k, v] of Object.entries(attrs ?? {}))
      if (typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, String(v));
    el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined));
    return el;
  }
);
const kit = {
  h,
  renderBlocks: /** @type {any} */ (
    (/** @type {any} */ _ctx, /** @type {any[]} */ blocks) =>
      blocks.map((b) => h('p', null, b.text))
  ),
};

/** @param {Record<string, { key: string, fn: Function }[]>} points @param {string[]} reports */
function ctx(points, reports = []) {
  return /** @type {any} */ ({
    lang: 'fr',
    ext: {
      itemPoints: { 'menu.itemBadge': [], 'menu.itemDetail': [], 'menu.itemMedia': [], ...points },
      report: (/** @type {string} */ m) => reports.push(m),
    },
    boot: { cafe: { slug: 'demo' }, menu: { categories: [] } },
  });
}

test('an icon is drawn from path data only; anything else is no icon', () => {
  const svg = /** @type {any} */ (badgeIcon(['M12 9v4', 'M12 17h.01']));
  assert.equal(svg.tag, 'svg');
  assert.equal(svg.attrs['aria-hidden'], 'true');
  assert.deepEqual(
    svg.children.map((/** @type {any} */ p) => p.attrs.d),
    ['M12 9v4', 'M12 17h.01'],
  );
  for (const bad of [
    ['<script>alert(1)</script>'],
    ['M0 0" onload="x'],
    ['url(#x)'],
    'M0 0',
    [],
    Array(13).fill('M0 0'),
    [42],
  ])
    assert.equal(badgeIcon(bad), null, JSON.stringify(bad));
});

test('labels: text always, at most the limit, from each module with data for the item; a failing module is reported and skipped', () => {
  const reports = /** @type {string[]} */ ([]);
  const c = ctx(
    {
      'menu.itemBadge': [
        {
          key: 'broken',
          fn: () => {
            throw new Error('boom');
          },
        },
        {
          key: 'dietary_tags',
          fn: (/** @type {any} */ { ext }) =>
            ext.tags.map((/** @type {string} */ x) => ({ text: x, icon: { paths: ['M0 0h1'] } })),
        },
        { key: 'other', fn: () => [{ text: '   ' }, { text: 'Nouveau' }] },
      ],
    },
    reports,
  );
  const item = /** @type {any} */ ({
    id: 'i1',
    ext: { broken: {}, dietary_tags: { tags: ['Vegan', 'Épicé'] }, other: {} },
  });
  const ul = /** @type {any} */ (badges(c, item, kit, 2));
  assert.equal(ul.tag, 'ul');
  assert.deepEqual(
    ul.children.map((/** @type {any} */ li) => li.text),
    ['Vegan', 'Épicé'],
  );
  assert.equal(ul.children[0].children[0].tag, 'svg');
  assert.deepEqual(reports, ['module broken: menu.itemBadge failed']);
  const all = /** @type {any} */ (badges(c, item, kit, 50));
  assert.deepEqual(
    all.children.map((/** @type {any} */ li) => li.text),
    ['Vegan', 'Épicé', 'Nouveau'],
    'blank text is never drawn',
  );
  // A module with no data for this item is not even asked.
  assert.equal(
    /** @type {any} */ (badges(c, /** @type {any} */ ({ id: 'i2', ext: { other: {} } }), kit, 6))
      .children.length,
    1,
  );
  assert.equal(badges(c, /** @type {any} */ ({ id: 'i3' }), kit, 6), null);
});

test("decorate: labels under the items' names, and the sheet's extras with the modules' blocks", () => {
  const c = ctx({
    'menu.itemBadge': [{ key: 'dietary_tags', fn: () => [{ text: 'Vegan' }] }],
    'menu.itemDetail': [
      { key: 'dietary_tags', fn: () => [{ kind: 'text', text: 'Demandez au personnel.' }] },
    ],
  });
  const tagged = { id: 'i1', ext: { dietary_tags: { tags: ['vegan'] } } };
  c.boot.menu.categories = [{ groups: [{ items: [tagged, { id: 'i2' }] }] }];
  const text1 = new El('div');
  const text2 = new El('div');
  const li = (/** @type {string} */ id, /** @type {El} */ text) =>
    Object.assign(new El('li'), { dataset: { item: id }, querySelector: () => text });
  const root = /** @type {any} */ ({ querySelectorAll: () => [li('i1', text1), li('i2', text2)] });
  decorate(root, c, kit);
  assert.equal(text1.children.length, 1);
  assert.equal(text1.text, 'Vegan');
  assert.equal(text2.children.length, 0, 'no data, no label');
  const extras = /** @type {any} */ (c.itemExtras(tagged));
  assert.equal(extras.text, 'VeganDemandez au personnel.');
  assert.equal(c.itemExtras({ id: 'i2' }), null);
});

/** The menu as the page draws it: one section holding the items' rows. */
function menuWith(/** @type {string[]} */ ids) {
  const root = new El('main');
  const section = new El('section');
  root.append(section);
  const rows = ids.map((id) => {
    const li = new El('li');
    li.dataset = { item: id };
    const text = new El('div');
    li.append(text);
    /** @type {any} */ (li).querySelector = (/** @type {string} */ sel) =>
      sel === '.dm-photo' ? li.children.find((c) => c.attrs?.class === 'dm-photo') : text;
    section.append(li);
    return li;
  });
  /** @type {any} */ (root).querySelectorAll = () => rows;
  /** @type {any} */ (root).querySelector = () => section;
  return { root: /** @type {any} */ (root), rows };
}

test('a photo: the first valid name from a module, always inside the café’s own folder', () => {
  const reports = /** @type {string[]} */ ([]);
  const c = ctx(
    {
      'menu.itemMedia': [
        {
          key: 'broken',
          fn: () => {
            throw new Error('x');
          },
        },
        { key: 'odd', fn: () => ({ photo: '../../etc/passwd' }) },
        { key: 'photos', fn: (/** @type {any} */ x) => ({ photo: x.ext.photo }) },
      ],
    },
    reports,
  );
  const item = { id: 'i1', ext: { broken: {}, odd: {}, photos: { photo: 'express' } } };
  assert.equal(photoName(c, /** @type {any} */ (item)), 'express');
  assert.deepEqual(reports, ['module broken: menu.itemMedia failed']);
  assert.equal(photoName(c, /** @type {any} */ ({ id: 'i2' })), null, 'no data, no photo');
  assert.equal(photoUrl(c, 'express', true), '/media/demo/items/express.thumb.webp');
  assert.equal(photoUrl(c, 'express', false), '/media/demo/items/express.webp');
});

const photoPoint = {
  'menu.itemMedia': [
    { key: 'photos', fn: (/** @type {any} */ x) => (x.ext.photo ? { photo: x.ext.photo } : null) },
  ],
};

test('decorate: the thumbnail leads its row, lazily; a failed photo goes with its frame', () => {
  const c = ctx(photoPoint);
  const withPhoto = { id: 'i1', ext: { photos: { photo: 'express' } } };
  c.boot.menu.categories = [{ groups: [{ items: [withPhoto, { id: 'i2' }] }] }];
  const { root, rows } = menuWith(['i1', 'i2']);
  decorate(root, c, kit);
  const img = rows[0].children[0];
  assert.equal(img.tag, 'img');
  assert.deepEqual(img.attrs, {
    class: 'dm-photo',
    src: '/media/demo/items/express.thumb.webp',
    alt: '',
    loading: 'lazy',
    decoding: 'async',
  });
  assert.ok(rows[0].classList.contains('dm-item--photo'));
  assert.equal(rows[1].children.length, 1, 'no photo: the row is unchanged');
  // The sheet's photo.
  const large = /** @type {any} */ (c.itemPhoto(withPhoto));
  assert.equal(large.attrs.src, '/media/demo/items/express.webp');
  assert.equal(large.attrs.class, 'dm-itemsheet-photo');
  assert.equal(c.itemPhoto({ id: 'i2' }), null);
  // The file fails: no empty frame.
  img.on.error();
  assert.equal(rows[0].children.length, 1);
  assert.ok(!rows[0].classList.contains('dm-item--photo'));
});

test('data-saving mode: no photo loads until "Afficher les photos" is tapped', () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: { connection: { saveData: true } },
    configurable: true,
  });
  try {
    const c = ctx(photoPoint);
    const withPhoto = { id: 'i1', ext: { photos: { photo: 'express' } } };
    c.boot.menu.categories = [{ groups: [{ items: [withPhoto] }] }];
    const { root, rows } = menuWith(['i1']);
    decorate(root, c, kit);
    assert.equal(rows[0].children.length, 1, 'no photo yet');
    assert.equal(c.itemPhoto(withPhoto), null, 'not in the sheet either');
    const notice = root.children[0];
    assert.equal(notice.attrs.class, 'dm-photos-off');
    assert.equal(
      notice.text,
      'Économie de données activée : les photos ne sont pas chargées.Afficher les photos',
    );
    notice.children[1].on.click();
    assert.equal(root.children.length, 1, 'the notice is gone');
    assert.equal(rows[0].children[0].attrs.src, '/media/demo/items/express.thumb.webp');
    assert.ok(c.itemPhoto(withPhoto));
  } finally {
    if (was) Object.defineProperty(globalThis, 'navigator', was);
  }
});
