// @ts-check
/**
 * The café's tables (#30): each table's permanent link (ADR-0004) and its QR code, drawn on
 * screen. A Manager, Maintainer or Admin checks that a table's code opens the right table:
 * scan it with another phone. It is also the workshop's task 4 ("create and test a QR card").
 *
 * The cards to PRINT are not made here: they come from the card tool in the private deploy
 * repository (tools/qr/cards.js --print), which checks the domain and writes every printed link
 * to the printed-links log, so that every release is tested against them (#25).
 *
 * The QR code is computed in the browser (core/qr.js), so the server spends no time on it.
 */
import { encodeQr } from '../../core/qr.js';

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const TABLES_TEXT = {
  fr: {
    tab: 'Tables',
    title: 'Tables et codes QR',
    intro:
      'Le lien de chaque table et son code QR. Scannez le code avec un autre téléphone : le menu doit s’ouvrir sur la bonne table.',
    printNote:
      'Ces codes servent à vérifier. Les cartes à imprimer se font avec l’outil des cartes (guide du mainteneur) : chaque lien imprimé est noté, et chaque nouvelle version est testée avec.',
    none: 'Aucune table pour cet établissement.',
    table: 'Table {t}',
    off: 'désactivée',
    show: 'Voir le code QR',
    hide: 'Masquer le code QR',
    open: 'Ouvrir le lien',
    copy: 'Copier le lien',
    copied: 'Lien copié',
    scan: 'Scannez pour le menu · Scan for the menu',
    qr: 'Code QR de la table {t}',
    error: 'Impossible d’afficher les tables. Réessayez.',
  },
  en: {
    tab: 'Tables',
    title: 'Tables and QR codes',
    intro:
      "Each table's link and its QR code. Scan the code with another phone: the menu must open at the right table.",
    printNote:
      "These codes are for checking. Cards to print are made with the card tool (maintainer's guide): every printed link is recorded, and every new version is tested with it.",
    none: 'No tables for this venue.',
    table: 'Table {t}',
    off: 'switched off',
    show: 'Show the QR code',
    hide: 'Hide the QR code',
    open: 'Open the link',
    copy: 'Copy the link',
    copied: 'Link copied',
    scan: 'Scannez pour le menu · Scan for the menu',
    qr: 'QR code of table {t}',
    error: 'Could not show the tables. Try again.',
  },
};

/**
 * A QR code as an SVG: dark modules on white, with the quiet zone.
 * @param {string} text
 * @param {string} label
 */
export function qrSvg(text, label) {
  const { rows, size } = encodeQr(text);
  const n = size + 8;
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '1') d += `M${x + 4} ${y + 4}h1v1h-1z`;
  });
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: `0 0 ${n} ${n}`,
    class: 'a-qr',
    role: 'img',
    'aria-label': label,
    'shape-rendering': 'crispEdges',
  }))
    svg.setAttribute(k, v);
  const back = document.createElementNS(NS, 'rect');
  back.setAttribute('width', String(n));
  back.setAttribute('height', String(n));
  back.setAttribute('fill', '#fff');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(back, path);
  return svg;
}

/**
 * @param {HTMLElement} body
 * @param {import('./team.js').TeamDeps} d
 */
export async function tablesView(body, d) {
  const { h, lang } = d;
  const t = (/** @type {string} */ key, /** @type {Record<string, string>} */ vars = {}) =>
    (TABLES_TEXT[lang][key] ?? TABLES_TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars[k] ?? ''),
    );
  const res = await d.api(`/tables?cafe=${encodeURIComponent(d.cafe)}`);
  if (res.status === 401) return d.signedOut();
  if (res.status !== 200) return body.replaceChildren(h('p', { class: 'a-error' }, t('error')));
  const name = res.data.name ? res.data.name[lang] || res.data.name.fr || '' : '';

  const rows = res.data.tables.map(
    (/** @type {{ label: string, link: string, active: boolean }} */ tb) => {
      const card = h(
        'figure',
        { class: 'a-qrcard', hidden: true },
        h('p', { class: 'a-qrcard-name' }, name),
        qrSvg(tb.link, t('qr', { t: tb.label })),
        h('p', { class: 'a-qrcard-table' }, h('bdi', null, t('table', { t: tb.label }))),
        h('figcaption', { class: 'a-muted' }, t('scan')),
      );
      const note = h('span', { class: 'a-muted', role: 'status' });
      const toggle = h(
        'button',
        {
          type: 'button',
          class: 'a-btn',
          'aria-expanded': 'false',
          onclick: () => {
            card.hidden = !card.hidden;
            toggle.textContent = card.hidden ? t('show') : t('hide');
            toggle.setAttribute('aria-expanded', String(!card.hidden));
          },
        },
        t('show'),
      );
      return h(
        'section',
        { class: 'a-card a-stack', 'data-table': tb.label },
        h(
          'div',
          { class: 'a-row a-spread' },
          h('strong', null, h('bdi', null, t('table', { t: tb.label }))),
          tb.active ? null : h('span', { class: 'a-badge' }, t('off')),
        ),
        h('p', { class: 'a-link', dir: 'ltr' }, tb.link),
        h(
          'div',
          { class: 'a-row' },
          toggle,
          h('a', { class: 'a-btn', href: tb.link, target: '_blank', rel: 'noopener' }, t('open')),
          h(
            'button',
            {
              type: 'button',
              class: 'a-btn',
              onclick: async () => {
                try {
                  await navigator.clipboard.writeText(tb.link);
                  note.textContent = t('copied');
                } catch {
                  note.textContent = tb.link;
                }
              },
            },
            t('copy'),
          ),
          note,
        ),
        card,
      );
    },
  );

  body.replaceChildren(
    h(
      'section',
      { class: 'a-card a-stack' },
      h('h2', { class: 'a-title' }, t('title')),
      h('p', null, t('intro')),
      h('p', { class: 'a-muted' }, t('printNote')),
    ),
    ...(rows.length ? rows : [h('p', { class: 'a-muted' }, t('none'))]),
  );
}
