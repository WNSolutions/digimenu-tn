// @ts-check
/**
 * "Établissements" in the staff app, for Admin only (D-073): every venue DigiMenu serves, and a
 * new one set up in a few minutes from a phone. Name, address of its menu, type, languages,
 * colours (with a live preview, refused when unreadable), page style, display font, logo and
 * cover photo (made small enough on the phone before they are sent: logo ≤ 30 KB, cover
 * ≤ 120 KB). A new venue is private: its menu opens only through its table links, until Admin
 * makes it public with the venue's written OK recorded (D-069). Its details, hours, menu, tables,
 * team and modules are then set in their own tabs, one tap away.
 * Server: platform/shell/src/venues-api.js.
 */
import { accentTokens, themeTokens, mix, luminance } from '../../core/ui/accent.js';
import { BUSINESS_TYPES, BUSINESS_TYPE_TEXT, businessTypeName } from './business-types.js';

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const VENUES_TEXT = {
  fr: {
    tab: 'Établissements',
    title: 'Établissements',
    intro:
      'Chaque restaurant, café ou salon de thé servi par DigiMenu. Un nouvel établissement reste privé (son menu ne s’ouvre que par ses tables) jusqu’à ce que vous le rendiez public.',
    add: 'Nouvel établissement',
    none: 'Aucun établissement.',
    st_demo: 'Démo',
    st_onboarding: 'En préparation',
    st_live: 'En ligne',
    st_paused: 'En pause',
    private: 'Privé',
    public: 'Public',
    counts: '{t} table(s) · {i} article(s)',
    open: 'Ouvrir',
    look: 'Apparence',
    info: 'Infos',
    menu: 'Carte',
    tables: 'Tables',
    team: 'Équipe',
    seeMenu: 'Voir le menu',
    makePublic: 'Rendre public',
    makePrivate: 'Rendre privé',
    publicAsk:
      'Rendre {n} public ? Son menu s’ouvrira à son adresse, pour tout le monde. Seulement avec l’accord écrit de l’établissement (D-069).',
    writtenOk: 'L’accord écrit de l’établissement est enregistré',
    written_ok_needed: 'Cochez d’abord l’accord écrit de l’établissement.',
    privateAsk:
      'Rendre {n} privé ? Son adresse ne s’ouvrira plus ; ses cartes de table continueront de marcher.',
    confirm: 'Confirmer',
    cancel: 'Annuler',
    newTitle: 'Nouvel établissement',
    nameFr: 'Nom (français)',
    nameEn: 'Nom (anglais, facultatif)',
    english: 'Menu aussi en anglais',
    slug: 'Adresse du menu',
    slugHelp:
      'Lettres minuscules, chiffres et tirets. Elle est imprimée sur les cartes de table : choisissez-la bien, elle ne change plus ensuite.',
    type: 'Type d’établissement',
    phone: 'Téléphone (facultatif)',
    address: 'Adresse (facultatif)',
    lookTitle: 'Apparence',
    brand: 'Couleur de la marque',
    button: 'Couleur des boutons (facultatif)',
    sameButton: 'Boutons de la couleur de la marque',
    page: 'Style de la page',
    pageLight: 'Claire',
    pageDark: 'Sombre',
    pageColour: 'Autre couleur',
    background: 'Couleur de la page',
    text: 'Couleur du texte (facultatif)',
    font: 'Police des titres',
    fontNone: 'Standard',
    fontMohave: 'Mohave (titres hauts et étroits)',
    logoDraw: 'Logo',
    logoPlate: 'Sur une pastille',
    logoBare: 'Sans pastille (transparent)',
    logoFile: 'Logo (carré, PNG ou JPEG)',
    coverFile: 'Photo de couverture (paysage, facultatif)',
    remove: 'Retirer',
    imageHelp:
      'Les images sont réduites sur ce téléphone avant l’envoi. Pas de personne reconnaissable sans son accord écrit.',
    preview: 'Aperçu',
    previewTitle: 'Plats du jour',
    previewItem: 'Couscous au poisson',
    previewButton: 'Commander',
    create: 'Créer l’établissement',
    save: 'Enregistrer l’apparence',
    working: 'Envoi…',
    created:
      '{n} est créé, en privé. Suite : sa carte (Carte), ses tables et leurs codes QR (Tables), le compte du responsable (Équipe), ses horaires (Infos).',
    saved: 'Apparence enregistrée. Les clients la voient d’ici une minute.',
    unchanged: 'Rien n’a changé.',
    fix: 'Corrigez les points en rouge.',
    bad_slug: 'De 2 à 32 caractères : lettres minuscules, chiffres et tirets ; pas un mot réservé.',
    slug_taken: 'Cette adresse est déjà prise.',
    bad_name: 'Le nom en français est obligatoire, 60 caractères au plus.',
    bad_type: 'Choisissez un type.',
    bad_colour: 'Couleur non valide.',
    contrast: 'Trop clair pour des boutons lisibles. Essayez {s}.',
    theme_contrast:
      'Le texte ne se lit pas assez sur cette page : changez la couleur de la page ou du texte.',
    bad_phone: 'Numéro non valide, par exemple +216 54 313 334.',
    bad_text: '200 caractères au plus.',
    too_big: 'Image trop lourde même réduite : essayez une image plus simple.',
    not_an_image: 'Ce fichier n’est pas une image PNG, WebP ou JPEG.',
    imageFailed: 'L’image n’a pas pu être préparée : essayez un autre fichier.',
    error: 'Une erreur est survenue. Réessayez.',
  },
  en: {
    tab: 'Venues',
    title: 'Venues',
    intro:
      'Every restaurant, café or tea room DigiMenu serves. A new venue stays private (its menu opens only through its tables) until you make it public.',
    add: 'New venue',
    none: 'No venue.',
    st_demo: 'Demo',
    st_onboarding: 'Being set up',
    st_live: 'Live',
    st_paused: 'Paused',
    private: 'Private',
    public: 'Public',
    counts: '{t} table(s) · {i} item(s)',
    open: 'Open',
    look: 'Look',
    info: 'Info',
    menu: 'Menu',
    tables: 'Tables',
    team: 'Team',
    seeMenu: 'See the menu',
    makePublic: 'Make public',
    makePrivate: 'Make private',
    publicAsk:
      'Make {n} public? Its menu will open at its address, for everyone. Only with the venue’s written OK (D-069).',
    writtenOk: 'The venue’s written OK is recorded',
    written_ok_needed: 'First tick the venue’s written OK.',
    privateAsk: 'Make {n} private? Its address will no longer open; its table cards keep working.',
    confirm: 'Confirm',
    cancel: 'Cancel',
    newTitle: 'New venue',
    nameFr: 'Name (French)',
    nameEn: 'Name (English, optional)',
    english: 'Menu in English too',
    slug: 'Menu address',
    slugHelp:
      'Lowercase letters, digits and hyphens. It is printed on the table cards: choose it well, it does not change afterwards.',
    type: 'Type of venue',
    phone: 'Phone (optional)',
    address: 'Address (optional)',
    lookTitle: 'Look',
    brand: 'Brand colour',
    button: 'Button colour (optional)',
    sameButton: 'Buttons in the brand colour',
    page: 'Page style',
    pageLight: 'Light',
    pageDark: 'Dark',
    pageColour: 'Other colour',
    background: 'Page colour',
    text: 'Text colour (optional)',
    font: 'Title font',
    fontNone: 'Standard',
    fontMohave: 'Mohave (tall, narrow titles)',
    logoDraw: 'Logo',
    logoPlate: 'On a plate',
    logoBare: 'No plate (transparent)',
    logoFile: 'Logo (square, PNG or JPEG)',
    coverFile: 'Cover photo (landscape, optional)',
    remove: 'Remove',
    imageHelp:
      'Images are made smaller on this phone before they are sent. No recognisable person without their written consent.',
    preview: 'Preview',
    previewTitle: 'Dishes of the day',
    previewItem: 'Fish couscous',
    previewButton: 'Order',
    create: 'Create the venue',
    save: 'Save the look',
    working: 'Sending…',
    created:
      '{n} is created, private. Next: its menu (Menu), its tables and QR codes (Tables), the manager’s account (Team), its hours (Info).',
    saved: 'Look saved. Customers see it within a minute.',
    unchanged: 'Nothing changed.',
    fix: 'Fix the points in red.',
    bad_slug: '2 to 32 characters: lowercase letters, digits and hyphens; not a reserved word.',
    slug_taken: 'This address is already taken.',
    bad_name: 'The French name is required, 60 characters at most.',
    bad_type: 'Choose a type.',
    bad_colour: 'Not a valid colour.',
    contrast: 'Too light for readable buttons. Try {s}.',
    theme_contrast: 'The text is not readable enough on this page: change the page or text colour.',
    bad_phone: 'Not a valid number, for example +216 54 313 334.',
    bad_text: '200 characters at most.',
    too_big: 'Image too heavy even made smaller: try a simpler image.',
    not_an_image: 'This file is not a PNG, WebP or JPEG image.',
    imageFailed: 'The image could not be prepared: try another file.',
    error: 'Something went wrong. Try again.',
  },
};

/** The largest image the server takes (venues-api.js MEDIA_MAX). */
const MAX = { logo: 30 * 1024, cover: 120 * 1024 };

/**
 * A venue's address from its name: "Café L'Étoile" → "cafe-l-etoile".
 * @param {string} name
 */
export function slugFrom(name) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
}

/**
 * A dark page in the brand's colour: deep enough for light text.
 * @param {string} brand
 */
export function darkPage(brand) {
  let bg = mix(brand, '#000000', 0.78);
  for (let k = 0.78; luminance(bg) > 0.03 && k < 0.95; k += 0.03) bg = mix(brand, '#000000', k);
  return bg.toUpperCase();
}

/**
 * An image made small enough to send: drawn on a canvas at decreasing sizes and qualities until
 * it fits (WebP where the browser makes it, else PNG for a logo, JPEG for a cover).
 * @param {File} file
 * @param {'logo' | 'cover'} kind
 * @returns {Promise<Blob | null>}
 */
export async function prepareImage(file, kind) {
  const bitmap = await createImageBitmap(file);
  const sides = kind === 'logo' ? [512, 384, 256, 192, 128] : [1600, 1280, 1024, 800, 640];
  const qualities = [0.86, 0.76, 0.66, 0.56];
  const canvas = document.createElement('canvas');
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  /** @param {string} type @param {number} [q] @returns {Promise<Blob | null>} */
  const encode = (type, q) => new Promise((ok) => canvas.toBlob(ok, type, q));
  for (const side of sides) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of qualities) {
      const webp = await encode('image/webp', q);
      if (webp?.type === 'image/webp' && webp.size <= MAX[kind]) return webp;
      if (webp?.type !== 'image/webp') break; // this browser cannot make WebP
    }
    if (kind === 'logo') {
      const png = await encode('image/png');
      if (png && png.size <= MAX.logo) return png;
    } else {
      for (const q of qualities) {
        const jpeg = await encode('image/jpeg', q);
        if (jpeg && jpeg.size <= MAX.cover) return jpeg;
      }
    }
  }
  return null;
}

/**
 * @typedef {object} VenuesDeps
 * @property {(tag: string, attrs?: Record<string, any> | null, ...children: any[]) => HTMLElement} h
 * @property {'fr' | 'en'} lang
 * @property {(path: string, body?: any) => Promise<{ status: number, data: any }>} api
 * @property {(path: string, blob: Blob) => Promise<{ status: number, data: any }>} upload
 * @property {(slug: string, view: string) => void} open   shows that venue in that tab
 * @property {() => Promise<void>} reload                  the venues list of the staff app
 * @property {() => void} signedOut
 */

/**
 * @param {HTMLElement} body
 * @param {VenuesDeps} d
 */
export async function venuesView(body, d) {
  const { h, lang } = d;
  const t = (/** @type {string} */ key, /** @type {Record<string, string>} */ vars = {}) =>
    (VENUES_TEXT[lang][key] ?? VENUES_TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars[k] ?? ''),
    );
  let uid = 0;
  const id = (/** @type {string} */ p) => `vn-${p}-${++uid}`;
  /** @param {any} text */
  const pick = (text) => (text ? text[lang] || text.fr || '' : '');
  let said = { text: '', tone: 'ok' };

  async function load() {
    const res = await d.api('/venues');
    if (res.status === 401) return d.signedOut();
    if (res.status !== 200) return body.replaceChildren(h('p', { class: 'a-error' }, t('error')));
    list(res.data);
  }

  /**
   * A labelled field with its problem slot.
   * @param {string} label @param {HTMLElement} el @param {string} [help]
   */
  function field(label, el, help) {
    const i = el.id || id('f');
    el.id = i;
    const slot = h('p', { class: 'a-error', hidden: true, role: 'alert' });
    return {
      slot,
      node: h(
        'div',
        { class: 'a-stack a-field' },
        h('label', { class: 'a-label', for: i }, label, el),
        help ? h('p', { class: 'a-muted a-help' }, help) : null,
        slot,
      ),
    };
  }

  /**
   * The look editor: colours, page, font, logo drawing, images, with a live preview. Used to
   * create a venue and to change one.
   * @param {{ name: () => string, branding?: any, logoUrl?: string | null, coverUrl?: string | null }} v
   */
  function lookEditor(v) {
    const b = v.branding ?? {};
    const theme = b.theme ?? null;
    const brand = /** @type {HTMLInputElement} */ (
      h('input', { type: 'color', class: 'a-colour', value: b.primaryColor ?? '#1F6F5C' })
    );
    const sameButton = /** @type {HTMLInputElement} */ (
      h('input', { type: 'checkbox', checked: !b.buttonColor })
    );
    const button = /** @type {HTMLInputElement} */ (
      h('input', {
        type: 'color',
        class: 'a-colour',
        value: b.buttonColor ?? b.primaryColor ?? '#1F6F5C',
      })
    );
    const name = `vn-page-${++uid}`;
    const initialPage =
      !theme || (theme.background === '#FFFFFF' && !theme.font && !theme.text)
        ? 'light'
        : theme.background === darkPage(b.primaryColor ?? '#1F6F5C')
          ? 'dark'
          : 'colour';
    /** @param {string} value */
    const pageRadio = (value) =>
      /** @type {HTMLInputElement} */ (
        h('input', { type: 'radio', name, value, checked: value === initialPage })
      );
    const pages = {
      light: pageRadio('light'),
      dark: pageRadio('dark'),
      colour: pageRadio('colour'),
    };
    const background = /** @type {HTMLInputElement} */ (
      h('input', { type: 'color', class: 'a-colour', value: theme?.background ?? '#2A1117' })
    );
    const ownText = /** @type {HTMLInputElement} */ (
      h('input', { type: 'checkbox', checked: Boolean(theme?.text) })
    );
    const text = /** @type {HTMLInputElement} */ (
      h('input', { type: 'color', class: 'a-colour', value: theme?.text ?? '#F6EEDC' })
    );
    const font = /** @type {HTMLSelectElement} */ (
      h(
        'select',
        { class: 'a-input' },
        h('option', { value: '', selected: !theme?.font }, t('fontNone')),
        h('option', { value: 'mohave', selected: theme?.font === 'mohave' }, t('fontMohave')),
      )
    );
    const logoName = `vn-logo-${++uid}`;
    const plate = /** @type {HTMLInputElement} */ (
      h('input', { type: 'radio', name: logoName, value: 'plate', checked: theme?.logo !== 'bare' })
    );
    const bare = /** @type {HTMLInputElement} */ (
      h('input', { type: 'radio', name: logoName, value: 'bare', checked: theme?.logo === 'bare' })
    );
    const logoFile = /** @type {HTMLInputElement} */ (
      h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'a-input' })
    );
    const coverFile = /** @type {HTMLInputElement} */ (
      h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'a-input' })
    );
    /** @type {{ logo: string | null, cover: string | null }} */
    const shown = { logo: v.logoUrl ?? null, cover: v.coverUrl ?? null };
    /** Images chosen, prepared and waiting to be sent. @type {{ logo?: Blob, cover?: Blob }} */
    const chosen = {};
    /** Images to take away on save. @type {{ logo?: boolean, cover?: boolean }} */
    const removed = {};

    // ---- The preview: the top of the menu in this look -------------------------------------
    const preview = h('div', { class: 'a-vpreview' });
    const colourSlot = h('p', { class: 'a-error', hidden: true, role: 'alert' });

    /** The look as the server takes it. */
    const value = () => {
      const page = Object.entries(pages).find(([, r]) => r.checked)?.[0] ?? 'light';
      const bg =
        page === 'dark'
          ? darkPage(brand.value)
          : page === 'colour'
            ? background.value.toUpperCase()
            : null;
      // What the editor does not show is kept: the rule colour, and the card colour while the
      // page colour stays the same.
      const keep = {
        ...(theme?.line ? { line: theme.line } : {}),
        ...(theme?.surface && bg === theme.background ? { surface: theme.surface } : {}),
      };
      const themeOut =
        bg || font.value || bare.checked
          ? {
              background: bg ?? '#FFFFFF',
              ...keep,
              ...(page === 'colour' && ownText.checked ? { text: text.value.toUpperCase() } : {}),
              ...(font.value ? { font: font.value } : {}),
              ...(bare.checked ? { logo: 'bare' } : {}),
            }
          : null;
      const out = {
        primaryColor: brand.value.toUpperCase(),
        ...(sameButton.checked ? {} : { buttonColor: button.value.toUpperCase() }),
        theme: themeOut,
      };
      // On its own page a brand colour may not stand out as a button (a dark red on a dark
      // page): the buttons then take the nearest shade that does, as the preview shows.
      if (themeOut && sameButton.checked) {
        const themed = themeTokens({ ...out, theme: themeOut });
        const shade = themed.tokens['--dm-cafe-t-accent'];
        if (themed.errors.length && shade) {
          const fixed = { ...out, buttonColor: shade.toUpperCase() };
          if (!themeTokens({ ...fixed, theme: themeOut }).errors.length) return fixed;
        }
      }
      return out;
    };

    function draw() {
      const look = value();
      background.closest('.a-field')?.toggleAttribute('hidden', !pages.colour.checked);
      text.closest('.a-field')?.toggleAttribute('hidden', !pages.colour.checked);
      text.disabled = !ownText.checked;
      button.disabled = sameButton.checked;
      const accent = accentTokens(look);
      const themed = look.theme
        ? themeTokens({ ...look, theme: /** @type {any} */ (look.theme) })
        : { tokens: {}, errors: [], dark: false };
      const tok = { ...accent.tokens, ...themed.tokens };
      const pageBg = tok['--dm-cafe-bg'] ?? '#FFFFFF';
      const ink = tok['--dm-cafe-ink'] ?? '#1A1A1A';
      const fill = tok['--dm-cafe-t-accent'] ?? tok['--dm-cafe-accent'] ?? look.primaryColor;
      const onFill = tok['--dm-cafe-t-on-accent'] ?? tok['--dm-cafe-on-accent'] ?? '#FFFFFF';
      const accentText =
        tok['--dm-cafe-t-accent-text'] ?? tok['--dm-cafe-accent-text'] ?? look.primaryColor;
      // Checked as the server does: on its own page when it has one, else on the default page.
      const problem = look.theme
        ? themed.errors.length
          ? t('theme_contrast')
          : ''
        : accent.errors.length
          ? t('contrast', { s: accent.suggestion ?? '' })
          : '';
      colourSlot.textContent = problem;
      colourSlot.hidden = !problem;
      const cover = h('div', { class: 'a-vpreview-cover' });
      if (shown.cover) cover.style.backgroundImage = `url("${shown.cover}")`;
      const logo = shown.logo
        ? h('img', {
            class: `a-vpreview-logo${look.theme?.logo === 'bare' ? ' is-bare' : ''}`,
            src: shown.logo,
            alt: '',
          })
        : null;
      const title = h('p', { class: 'a-vpreview-title' }, v.name() || '—');
      const section = h('p', { class: 'a-vpreview-section' }, t('previewTitle'));
      const item = h('p', { class: 'a-vpreview-item' }, t('previewItem'));
      const price = h('p', { class: 'a-vpreview-price' }, '18,5 DT');
      const order = h('span', { class: 'a-vpreview-btn' }, t('previewButton'));
      // Through the style object: the staff app's security policy refuses style attributes.
      preview.style.background = pageBg;
      preview.style.color = ink;
      for (const el of [title, section]) {
        if (look.theme?.font === 'mohave') el.style.fontFamily = '"DM Mohave", var(--dm-font)';
      }
      section.style.color = accentText;
      if (look.theme?.line) section.style.borderColor = look.theme.line;
      order.style.background = fill;
      order.style.color = onFill;
      price.style.color = ink;
      preview.replaceChildren(cover, ...(logo ? [logo] : []), title, section, item, price, order);
    }

    /**
     * @param {'logo' | 'cover'} kind
     * @param {HTMLInputElement} input
     * @param {HTMLElement} slot
     */
    const onFile = (kind, input, slot) =>
      input.addEventListener('change', async () => {
        slot.hidden = true;
        const file = input.files?.[0];
        if (!file) return;
        try {
          const blob = await prepareImage(file, kind);
          if (!blob) throw new Error('too big');
          chosen[kind] = blob;
          delete removed[kind];
          // As a data: address: the staff app's security policy allows no blob: images.
          shown[kind] = await new Promise((ok, no) => {
            const reader = new FileReader();
            reader.onload = () => ok(String(reader.result));
            reader.onerror = () => no(reader.error);
            reader.readAsDataURL(blob);
          });
          draw();
        } catch {
          slot.textContent = t('imageFailed');
          slot.hidden = false;
          input.value = '';
        }
      });
    const logoField = field(t('logoFile'), logoFile);
    const coverField = field(t('coverFile'), coverFile, t('imageHelp'));
    onFile('logo', logoFile, logoField.slot);
    onFile('cover', coverFile, coverField.slot);
    /** @param {'logo' | 'cover'} kind */
    const removeButton = (kind) =>
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--link',
          onclick: () => {
            removed[kind] = true;
            delete chosen[kind];
            shown[kind] = null;
            (kind === 'logo' ? logoFile : coverFile).value = '';
            draw();
          },
        },
        t('remove'),
      );

    for (const el of [
      brand,
      sameButton,
      button,
      background,
      ownText,
      text,
      font,
      plate,
      bare,
      ...Object.values(pages),
    ])
      el.addEventListener('input', draw);
    for (const el of [sameButton, ownText, plate, bare, font, ...Object.values(pages)])
      el.addEventListener('change', draw);

    const radio = (/** @type {HTMLInputElement} */ r, /** @type {string} */ label) =>
      h('label', { class: 'a-check' }, r, label);
    const node = h(
      'div',
      { class: 'a-stack' },
      h('h3', { class: 'a-subtitle' }, t('lookTitle')),
      field(t('brand'), brand).node,
      h('label', { class: 'a-check' }, sameButton, t('sameButton')),
      field(t('button'), button).node,
      h(
        'fieldset',
        { class: 'a-stack a-choices a-field' },
        h('legend', { class: 'a-label' }, t('page')),
        radio(pages.light, t('pageLight')),
        radio(pages.dark, t('pageDark')),
        radio(pages.colour, t('pageColour')),
      ),
      field(t('background'), background).node,
      h(
        'div',
        { class: 'a-stack a-field' },
        h('label', { class: 'a-check' }, ownText, t('text')),
        text,
      ),
      field(t('font'), font).node,
      h(
        'fieldset',
        { class: 'a-stack a-choices a-field' },
        h('legend', { class: 'a-label' }, t('logoDraw')),
        radio(plate, t('logoPlate')),
        radio(bare, t('logoBare')),
      ),
      logoField.node,
      shown.logo ? removeButton('logo') : null,
      coverField.node,
      shown.cover ? removeButton('cover') : null,
      h('p', { class: 'a-label' }, t('preview')),
      preview,
      colourSlot,
    );
    draw();
    return {
      node,
      value,
      redraw: draw,
      chosen,
      removed,
      /** @param {{ field: string, code: string, suggestion?: string }} p */
      show: (p) => {
        colourSlot.textContent = t(p.code, { s: p.suggestion ?? '' });
        colourSlot.hidden = false;
      },
    };
  }

  /**
   * Sends the images chosen or removed in the editor.
   * @param {string} slug
   * @param {ReturnType<typeof lookEditor>} editor
   * @returns {Promise<string>}   a problem code, or ''
   */
  async function sendImages(slug, editor) {
    for (const kind of /** @type {const} */ (['logo', 'cover'])) {
      const blob = editor.chosen[kind];
      if (blob) {
        const res = await d.upload(
          `/venues/media?cafe=${encodeURIComponent(slug)}&kind=${kind}`,
          blob,
        );
        if (res.status === 401) {
          d.signedOut();
          return 'error';
        }
        if (res.status !== 200) return res.data?.error ?? 'error';
        delete editor.chosen[kind];
      } else if (editor.removed[kind]) {
        const res = await d.api('/venues/media/remove', { cafe: slug, kind });
        if (res.status !== 200) return 'error';
        delete editor.removed[kind];
      }
    }
    return '';
  }

  // ---- A new venue ---------------------------------------------------------------------------
  function createView() {
    const nameFr = /** @type {HTMLInputElement} */ (
      h('input', { class: 'a-input', maxlength: 60, autocomplete: 'organization', lang: 'fr' })
    );
    const english = /** @type {HTMLInputElement} */ (
      h('input', { type: 'checkbox', checked: true })
    );
    const nameEn = /** @type {HTMLInputElement} */ (
      h('input', { class: 'a-input', maxlength: 60, lang: 'en' })
    );
    const slug = /** @type {HTMLInputElement} */ (
      h('input', {
        class: 'a-input',
        maxlength: 32,
        autocapitalize: 'none',
        autocomplete: 'off',
        spellcheck: 'false',
        dir: 'ltr',
      })
    );
    let slugTouched = false;
    slug.addEventListener('input', () => (slugTouched = true));
    const type = /** @type {HTMLSelectElement} */ (
      h(
        'select',
        { class: 'a-input' },
        ...BUSINESS_TYPES.map((k) =>
          h('option', { value: k, selected: k === 'restaurant' }, BUSINESS_TYPE_TEXT[lang][k]),
        ),
      )
    );
    const phone = /** @type {HTMLInputElement} */ (
      h('input', { class: 'a-input', type: 'tel', autocomplete: 'tel', dir: 'ltr' })
    );
    const address = /** @type {HTMLInputElement} */ (
      h('input', { class: 'a-input', maxlength: 200, autocomplete: 'street-address' })
    );
    const fields = {
      names: field(t('nameFr'), nameFr),
      nameEn: field(t('nameEn'), nameEn),
      slug: field(t('slug'), slug, `${location.origin}/…  ${t('slugHelp')}`),
      type: field(t('type'), type),
      phone: field(t('phone'), phone),
      address: field(t('address'), address),
    };
    const editor = lookEditor({ name: () => nameFr.value.trim() });
    nameFr.addEventListener('input', () => {
      if (!slugTouched) slug.value = slugFrom(nameFr.value);
      editor.redraw();
    });
    english.addEventListener('change', () =>
      fields.nameEn.node.toggleAttribute('hidden', !english.checked),
    );
    const message = h('p', { role: 'status', hidden: true });
    const submit = /** @type {HTMLButtonElement} */ (
      h('button', { type: 'submit', class: 'a-btn a-btn--main' }, t('create'))
    );
    const form = h(
      'form',
      { class: 'a-card a-stack', novalidate: true },
      h('h2', { class: 'a-title' }, t('newTitle')),
      fields.names.node,
      h('label', { class: 'a-check' }, english, t('english')),
      fields.nameEn.node,
      fields.slug.node,
      fields.type.node,
      fields.phone.node,
      fields.address.node,
      editor.node,
      message,
      h(
        'div',
        { class: 'a-row' },
        submit,
        h('button', { type: 'button', class: 'a-btn', onclick: () => load() }, t('cancel')),
      ),
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      for (const f of Object.values(fields)) f.slot.hidden = true;
      message.hidden = true;
      submit.disabled = true;
      submit.textContent = t('working');
      const look = editor.value();
      const res = await d.api('/venues', {
        slug: slug.value.trim(),
        names: {
          fr: nameFr.value,
          ...(english.checked ? { en: nameEn.value || nameFr.value } : {}),
        },
        languages: english.checked ? ['fr', 'en'] : ['fr'],
        type: type.value,
        phone: phone.value,
        address: address.value,
        ...look,
      });
      submit.disabled = false;
      submit.textContent = t('create');
      if (res.status === 401) return d.signedOut();
      if (res.status === 422) {
        for (const p of res.data.problems ?? []) {
          const where =
            p.field === 'names'
              ? fields.names
              : /** @type {Record<string, { slot: HTMLElement }>} */ (fields)[p.field];
          if (where) {
            where.slot.textContent = t(p.code, { s: p.suggestion ?? '' });
            where.slot.hidden = false;
          } else editor.show(p);
        }
        message.className = 'a-error';
        message.textContent = t('fix');
        message.hidden = false;
        return;
      }
      if (res.status !== 201) {
        message.className = 'a-error';
        message.textContent = t('error');
        message.hidden = false;
        return;
      }
      const problem = await sendImages(res.data.slug, editor);
      await d.reload();
      said = {
        text: problem ? t(problem) : t('created', { n: nameFr.value.trim() }),
        tone: problem ? 'error' : 'ok',
      };
      await load();
    });
    body.replaceChildren(form);
    nameFr.focus();
  }

  // ---- The list ------------------------------------------------------------------------------
  /** @param {any} data */
  function list(data) {
    const message = h('p', { role: 'status', class: said.tone === 'ok' ? 'a-ok' : 'a-error' });
    message.textContent = said.text;
    message.hidden = !said.text;
    said = { text: '', tone: 'ok' };

    /** @param {any} v */
    const card = (v) => {
      const name = pick(v.name) || v.slug;
      const ask = h('div', { class: 'a-stack a-ask', hidden: true });
      const lookBox = h('div', { class: 'a-stack', hidden: true });
      const mark = h('span', { class: 'a-vmark' });
      mark.style.background =
        v.look?.accent?.['--dm-cafe-accent'] ?? v.branding.primaryColor ?? '#004532';
      if (v.look?.logo) mark.append(h('img', { src: v.look.logo, alt: '', width: 48, height: 48 }));
      else mark.append(h('span', { 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase()));
      const go = (/** @type {string} */ view) =>
        h(
          'button',
          { type: 'button', class: 'a-btn', onclick: () => d.open(v.slug, view) },
          t(view === 'orders' ? 'open' : view),
        );

      const visibility = () => {
        if (v.private) {
          const ok = /** @type {HTMLInputElement} */ (
            h('input', { type: 'checkbox', checked: Boolean(v.writtenOk) })
          );
          const note = h('p', { class: 'a-error', role: 'alert', hidden: true });
          const yes = /** @type {HTMLButtonElement} */ (
            h('button', { type: 'button', class: 'a-btn a-btn--main' }, t('confirm'))
          );
          yes.addEventListener('click', async () => {
            if (!ok.checked) {
              note.textContent = t('written_ok_needed');
              note.hidden = false;
              return;
            }
            yes.disabled = true;
            const res = await d.api('/venues/visibility', {
              cafe: v.slug,
              private: false,
              writtenOk: true,
            });
            if (res.status === 401) return d.signedOut();
            await load();
          });
          ask.replaceChildren(
            h('p', null, t('publicAsk', { n: name })),
            h('label', { class: 'a-check' }, ok, t('writtenOk')),
            note,
            h(
              'div',
              { class: 'a-row' },
              yes,
              h(
                'button',
                { type: 'button', class: 'a-btn', onclick: () => (ask.hidden = true) },
                t('cancel'),
              ),
            ),
          );
        } else {
          const yes = /** @type {HTMLButtonElement} */ (
            h('button', { type: 'button', class: 'a-btn a-btn--danger' }, t('confirm'))
          );
          yes.addEventListener('click', async () => {
            yes.disabled = true;
            const res = await d.api('/venues/visibility', { cafe: v.slug, private: true });
            if (res.status === 401) return d.signedOut();
            await load();
          });
          ask.replaceChildren(
            h('p', null, t('privateAsk', { n: name })),
            h(
              'div',
              { class: 'a-row' },
              yes,
              h(
                'button',
                { type: 'button', class: 'a-btn', onclick: () => (ask.hidden = true) },
                t('cancel'),
              ),
            ),
          );
        }
        ask.hidden = false;
      };

      const editLook = () => {
        if (!lookBox.hidden) return void (lookBox.hidden = true);
        const editor = lookEditor({
          name: () => name,
          branding: v.branding,
          logoUrl: v.look?.logo ?? null,
          coverUrl: v.look?.theme?.cover ?? null,
        });
        const note = h('p', { role: 'status', hidden: true });
        const save = /** @type {HTMLButtonElement} */ (
          h('button', { type: 'button', class: 'a-btn a-btn--main' }, t('save'))
        );
        save.addEventListener('click', async () => {
          save.disabled = true;
          note.hidden = true;
          const res = await d.api('/venues/look', { cafe: v.slug, ...editor.value() });
          if (res.status === 401) return d.signedOut();
          if (res.status === 422) {
            for (const p of res.data.problems ?? []) editor.show(p);
            save.disabled = false;
            return;
          }
          const problem = res.status === 200 ? await sendImages(v.slug, editor) : 'error';
          save.disabled = false;
          if (problem) {
            note.className = 'a-error';
            note.textContent = t(problem);
            note.hidden = false;
            return;
          }
          await d.reload();
          said = { text: `${name} : ${t('saved')}`, tone: 'ok' };
          await load();
        });
        lookBox.replaceChildren(editor.node, note, save);
        lookBox.hidden = false;
      };

      return h(
        'section',
        { class: 'a-card a-stack', 'data-venue': v.slug },
        h(
          'div',
          { class: 'a-row a-vhead' },
          mark,
          h(
            'div',
            { class: 'a-stack a-vtitle' },
            h('h3', { class: 'a-subtitle' }, name),
            h(
              'p',
              { class: 'a-muted' },
              `${businessTypeName(v.type, lang)} · ${t(`st_${v.status}`)} · ${t('counts', { t: String(v.tables), i: String(v.items) })}`,
            ),
          ),
          h(
            'span',
            { class: `a-badge${v.private ? '' : ' a-badge--on'}` },
            v.private ? t('private') : t('public'),
          ),
        ),
        h('p', { class: 'a-link', dir: 'ltr' }, `${location.origin}/${v.slug}`),
        h(
          'div',
          { class: 'a-row' },
          go('orders'),
          h('button', { type: 'button', class: 'a-btn', onclick: editLook }, t('look')),
          go('info'),
          go('menu'),
          go('tables'),
          go('team'),
        ),
        h(
          'div',
          { class: 'a-row' },
          v.private
            ? null
            : h(
                'a',
                {
                  class: 'a-btn a-btn--link',
                  href: `/${v.slug}`,
                  target: '_blank',
                  rel: 'noopener',
                },
                t('seeMenu'),
              ),
          v.status === 'demo'
            ? null
            : h(
                'button',
                { type: 'button', class: 'a-btn a-btn--link', onclick: visibility },
                v.private ? t('makePublic') : t('makePrivate'),
              ),
        ),
        ask,
        lookBox,
      );
    };

    body.replaceChildren(
      h(
        'section',
        { class: 'a-card a-stack' },
        h('h2', { class: 'a-title' }, t('title')),
        h('p', null, t('intro')),
        h('button', { type: 'button', class: 'a-btn a-btn--main', onclick: createView }, t('add')),
      ),
      message,
      ...(data.venues.length ? data.venues.map(card) : [h('p', { class: 'a-muted' }, t('none'))]),
    );
  }

  await load();
}
