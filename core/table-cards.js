// @ts-check
/**
 * QR table cards in the brand's table-tent design (D-060; US-32): one page per table, 100 × 145
 * mm with 3 mm bleed, emerald with a champagne frame, the table's QR code in emerald on an ivory
 * panel, "TABLE 07", the scan line in English and French, and the short address. The styles are
 * core/ui/table-cards.css. Used by the card tool for the deploy repository (tools/qr/cards.js,
 * a file to print) and the staff app's Tables tab (platform/admin/tables.js, printed from the
 * browser; D-073). No Node or browser API here.
 */
import { encodeQr } from './qr.js';

export const CARD_COLOURS = { emerald: '#004532', ivory: '#FBF7EE', champagne: '#C9A45C' };

/** "7" → "07"; other labels as written, in capitals. @param {string} label */
export function tableText(label) {
  return /^\d$/.test(label) ? `0${label}` : label.toUpperCase();
}

/**
 * The font sizes, in mm, that keep the name and the short address inside the card: a long name
 * is set smaller, and the short address stays on one line (a preview address is long).
 * @param {string} name
 * @param {string} short   "<host>/<slug>"
 */
export function cardSizes(name, short) {
  return {
    name: Math.min(7.2, 150 / Math.max(1, [...name].length)),
    short: Math.max(2.4, Math.min(3.7, (3.7 * 34) / [...short].length)),
  };
}

/**
 * The QR code's dark modules as one SVG path (a unit per module, no quiet zone: the ivory panel
 * is the quiet zone), with the size of the drawing.
 * @param {string} link
 */
export function qrPath(link) {
  const { rows } = encodeQr(link);
  let d = '';
  rows.forEach((row, y) => {
    for (const m of row.matchAll(/1+/g)) d += `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
  });
  return { d, size: rows.length };
}

/** @param {unknown} s */
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/**
 * The QR code as SVG markup, emerald modules, no background.
 * @param {string} link
 */
export function qrSvg(link) {
  const { d, size } = qrPath(link);
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><path fill="${CARD_COLOURS.emerald}" d="${d}"/></svg>`;
}

/**
 * The cards as one HTML document, one page per table (the card tool's file).
 * @param {object} o
 * @param {{ slug: string, name: string }} o.cafe
 * @param {{ label: string, link: string }[]} o.cards
 * @param {string} o.host      the links' host, for the short address under the code
 * @param {boolean} o.demo     marked DEMO (not for a real table)
 * @param {string} o.css       core/ui/table-cards.css
 * @param {string} [o.markSrc] where the DigiMenu mark is (an image address), or nothing for the
 *   wordmark only
 * @param {string} [o.fontCss] the @font-face rules for Jost
 */
export function cardsHtml({ cafe, cards, host, demo, css, markSrc, fontCss = '' }) {
  const short = `${host}/${cafe.slug}`;
  const size = cardSizes(cafe.name, short);
  const markImg = markSrc ? `<img class="mark" alt="" src="${esc(markSrc)}">` : '';
  const pages = cards.map(
    (c) => `<section class="card">
  <div class="frame"></div>
  ${demo ? '<span class="demo">DEMO</span>' : ''}
  <header class="brand">${markImg}<span class="word">DIGIMENU</span></header>
  <h1 class="name" style="font-size:${size.name.toFixed(2)}mm">${esc(cafe.name)}</h1>
  <div class="panel">
    ${qrSvg(c.link)}
    <p class="table">TABLE ${esc(tableText(c.label))}</p>
  </div>
  <p class="scan">Scan for the menu · Scannez pour le menu</p>
  <p class="short" style="font-size:${size.short.toFixed(2)}mm">${esc(short)}</p>
</section>`,
  );
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${demo ? 'DEMO · ' : ''}${esc(cafe.name)} · table cards</title>
<style>
${fontCss}
@page { size: 106mm 151mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #888; }
${css}
</style>
</head>
<body class="dm-cards">
${pages.join('\n')}
</body>
</html>
`;
}
