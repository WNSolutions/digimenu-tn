// @ts-check
/**
 * The Tables tab (#30, ADR-0004; D-073): add and remove the venue's tables, each with its
 * permanent link and QR code, and print their cards. A Manager, Maintainer or Admin:
 *
 * - adds tables by number or name ("9-12, T1-T4, Terrasse 1"): each new table gets its own code;
 *   a removed table added again comes back with its code, so its card works again;
 * - removes a table: its link stops opening the table (the menu opens without table ordering);
 * - gives a table a new code when its card is lost: the old card stops working;
 * - prints cards in the brand's table-tent design (core/table-cards.js, D-060), one page per
 *   table, 100 × 145 mm with 3 mm bleed; from a test address they are marked DEMO.
 *
 * QR codes are computed in the browser (core/qr.js), so the server spends no time on them.
 * Server: platform/shell/src/tables-api.js.
 */
import { encodeQr } from '../../core/qr.js';
import { cardSizes, qrPath, tableText } from '../../core/table-cards.js';

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const TABLES_TEXT = {
  fr: {
    tab: 'Tables',
    title: 'Tables et codes QR',
    intro:
      'Ajoutez ou retirez des tables. Chaque table a son lien et son code QR : imprimez les cartes ici, puis scannez-en une avec un téléphone pour vérifier qu’elle ouvre la bonne table.',
    count: '{n} table(s) en service.',
    addTitle: 'Ajouter des tables',
    addLabel: 'Numéros ou noms',
    addHelp:
      'Par exemple 9-12 (ajoute 9, 10, 11 et 12), T1-T4, ou Terrasse 1. Lettres, chiffres et tirets, 16 caractères au plus. Chaque nouvelle table reçoit son propre code.',
    add: 'Ajouter',
    added: 'Ajoutée(s) : {l}.',
    back: 'Remise(s) en service avec leur code (leur carte marche à nouveau) : {l}.',
    already: 'Déjà en service : {l}.',
    bad_range: 'Une plage va du plus petit au plus grand, 200 tables au plus (par exemple 1-20).',
    no_label: 'Écrivez au moins un numéro ou un nom.',
    bad_label: 'Pas un nom de table : {l}. Lettres, chiffres et tirets, 16 caractères au plus.',
    twice: 'Écrit deux fois : {l}.',
    too_many: '{max} tables au plus par établissement.',
    printTitle: 'Cartes à imprimer',
    printHelp:
      'Une page par table, au format chevalet 10 × 14,5 cm (avec 3 mm de fond perdu). Dans la fenêtre d’impression, choisissez « Enregistrer en PDF » pour l’imprimeur.',
    printTest:
      'Adresse de test : les cartes portent DEMO. Les cartes des vraies tables s’impriment depuis l’adresse de production.',
    printAll: 'Imprimer toutes les cartes ({n})',
    none: 'Aucune table pour cet établissement. Ajoutez-en ci-dessus.',
    table: 'Table {t}',
    printed: 'Carte imprimée le {d}',
    show: 'Code QR',
    hide: 'Masquer le code QR',
    open: 'Ouvrir',
    copy: 'Copier le lien',
    copied: 'Lien copié',
    print: 'Imprimer',
    newCode: 'Nouveau code',
    newCodeAsk:
      'Nouveau code pour la table {t} ? Utile si sa carte est perdue ou abîmée : l’ancienne carte ne marchera plus, imprimez la nouvelle.',
    newCodeDone: 'Table {t} : nouveau code. Imprimez sa nouvelle carte.',
    remove: 'Retirer',
    removeAsk:
      'Retirer la table {t} ? Son code QR n’ouvrira plus cette table (le menu s’ouvre, sans commande à table). Vous pourrez la remettre avec le même code.',
    removed: 'Table {t} retirée.',
    confirm: 'Confirmer',
    cancel: 'Annuler',
    off: 'Tables retirées ({n})',
    restore: 'Remettre',
    scan: 'Scannez pour le menu · Scan for the menu',
    qr: 'Code QR de la table {t}',
    error: 'Impossible d’afficher les tables. Réessayez.',
    failed: 'La modification n’a pas abouti. Réessayez.',
  },
  en: {
    tab: 'Tables',
    title: 'Tables and QR codes',
    intro:
      'Add or remove tables. Each table has its link and QR code: print the cards here, then scan one with a phone to check it opens the right table.',
    count: '{n} table(s) in use.',
    addTitle: 'Add tables',
    addLabel: 'Numbers or names',
    addHelp:
      'For example 9-12 (adds 9, 10, 11 and 12), T1-T4, or Terrace 1. Letters, digits and hyphens, 16 characters at most. Each new table gets its own code.',
    add: 'Add',
    added: 'Added: {l}.',
    back: 'Back in use with their code (their card works again): {l}.',
    already: 'Already in use: {l}.',
    bad_range: 'A range goes from the smallest to the largest, 200 tables at most (e.g. 1-20).',
    no_label: 'Write at least one number or name.',
    bad_label: 'Not a table name: {l}. Letters, digits and hyphens, 16 characters at most.',
    twice: 'Written twice: {l}.',
    too_many: '{max} tables at most per venue.',
    printTitle: 'Cards to print',
    printHelp:
      'One page per table, table-tent size 10 × 14.5 cm (with 3 mm bleed). In the print window, choose "Save as PDF" for the print shop.',
    printTest:
      'Test address: the cards say DEMO. Cards for real tables are printed from the production address.',
    printAll: 'Print all cards ({n})',
    none: 'No tables for this venue. Add some above.',
    table: 'Table {t}',
    printed: 'Card printed on {d}',
    show: 'QR code',
    hide: 'Hide the QR code',
    open: 'Open',
    copy: 'Copy the link',
    copied: 'Link copied',
    print: 'Print',
    newCode: 'New code',
    newCodeAsk:
      'New code for table {t}? For a lost or damaged card: the old card will stop working, print the new one.',
    newCodeDone: 'Table {t}: new code. Print its new card.',
    remove: 'Remove',
    removeAsk:
      'Remove table {t}? Its QR code will no longer open this table (the menu opens, without table ordering). You can put it back with the same code.',
    removed: 'Table {t} removed.',
    confirm: 'Confirm',
    cancel: 'Cancel',
    off: 'Removed tables ({n})',
    restore: 'Put back',
    scan: 'Scannez pour le menu · Scan for the menu',
    qr: 'QR code of table {t}',
    error: 'Could not show the tables. Try again.',
    failed: 'The change did not go through. Try again.',
  },
};

const NS = 'http://www.w3.org/2000/svg';

/**
 * An SVG element with its attributes.
 * @param {string} tag
 * @param {Record<string, string>} attrs
 */
function svgEl(tag, attrs) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/**
 * A QR code as an SVG: dark modules on white, with the quiet zone (to check on screen).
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
  const svg = svgEl('svg', {
    viewBox: `0 0 ${n} ${n}`,
    class: 'a-qr',
    role: 'img',
    'aria-label': label,
    'shape-rendering': 'crispEdges',
  });
  svg.append(
    svgEl('rect', { width: String(n), height: String(n), fill: '#fff' }),
    svgEl('path', { d, fill: '#000' }),
  );
  return svg;
}

/**
 * The cards to print, one page per table, in the brand's table-tent design
 * (core/ui/table-cards.css, imported by admin.css).
 * @param {(tag: string, attrs?: Record<string, any> | null, ...children: any[]) => HTMLElement} h
 * @param {{ slug: string, name: string, host: string, demo: boolean }} cafe
 * @param {{ label: string, link: string }[]} tables
 */
export function printCards(h, cafe, tables) {
  const short = `${cafe.host}/${cafe.slug}`;
  const size = cardSizes(cafe.name, short);
  const sheet = h('div', { class: 'dm-cards a-print', 'aria-hidden': 'true' });
  for (const tb of tables) {
    const { d, size: n } = qrPath(tb.link);
    const qr = svgEl('svg', {
      class: 'qr',
      viewBox: `0 0 ${n} ${n}`,
      'shape-rendering': 'crispEdges',
    });
    qr.append(svgEl('path', { d, fill: '#004532' }));
    const brand = h('p', { class: 'brand' }, h('span', { class: 'word' }, 'DIGIMENU'));
    brand.prepend(
      h('img', {
        class: 'mark',
        alt: '',
        src: '/brand/digimenu-mark-reversed.svg',
        // A build without the brand files: the word alone.
        onerror: (/** @type {Event} */ e) => /** @type {HTMLElement} */ (e.target).remove(),
      }),
    );
    const name = h('p', { class: 'name' }, cafe.name);
    // Set through the style object: the staff app's security policy refuses style attributes.
    name.style.fontSize = `${size.name.toFixed(2)}mm`;
    const address = h('p', { class: 'short' }, short);
    address.style.fontSize = `${size.short.toFixed(2)}mm`;
    sheet.append(
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'frame' }),
        cafe.demo ? h('span', { class: 'demo' }, 'DEMO') : null,
        brand,
        name,
        h(
          'div',
          { class: 'panel' },
          qr,
          h('p', { class: 'table' }, `TABLE ${tableText(tb.label)}`),
        ),
        h('p', { class: 'scan' }, 'Scan for the menu · Scannez pour le menu'),
        address,
      ),
    );
  }
  return sheet;
}

/** "03/12/2026". @param {string} iso */
const day = (iso) =>
  new Date(iso).toLocaleDateString('fr-TN', { day: '2-digit', month: '2-digit', year: 'numeric' });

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
  /** What the last change did, kept across the redraw that follows it. */
  let said = { text: '', tone: 'ok' };

  async function load() {
    const res = await d.api(`/tables?cafe=${encodeURIComponent(d.cafe)}`);
    if (res.status === 401) return d.signedOut();
    if (res.status !== 200) return body.replaceChildren(h('p', { class: 'a-error' }, t('error')));
    draw(res.data);
  }

  /**
   * @param {string} path
   * @param {Record<string, unknown>} input
   */
  async function change(path, input) {
    const res = await d.api(`/tables/${path}`, { cafe: d.cafe, ...input });
    if (res.status === 401) {
      d.signedOut();
      return null;
    }
    return res;
  }

  /**
   * @param {{ cafe: string, name: any, test: boolean, max: number,
   *   tables: { label: string, link: string, active: boolean, printedAt: string | null }[] }} data
   */
  function draw(data) {
    const name = data.name ? data.name[lang] || data.name.fr || data.cafe : data.cafe;
    const active = data.tables.filter((tb) => tb.active);
    const off = data.tables.filter((tb) => !tb.active);
    const message = h('p', { role: 'status', class: said.tone === 'ok' ? 'a-ok' : 'a-error' });
    message.textContent = said.text;
    message.hidden = !said.text;
    /** @param {string} text @param {'ok' | 'error'} [tone] */
    const say = (text, tone = 'ok') => {
      said = { text, tone };
      message.className = tone === 'ok' ? 'a-ok' : 'a-error';
      message.textContent = text;
      message.hidden = !text;
    };
    /** Shows the change's result after the list is drawn again. @param {string} text @param {'ok' | 'error'} [tone] */
    const after = async (text, tone = 'ok') => {
      said = { text, tone };
      await load();
    };

    /** @param {{ label: string, link: string }[]} tables */
    const print = async (tables) => {
      if (!tables.length) return;
      const sheet = printCards(
        h,
        { slug: data.cafe, name, host: new URL(tables[0].link).host, demo: data.test },
        tables,
      );
      document.querySelector('.a-print')?.remove();
      document.body.append(sheet);
      document.documentElement.classList.add('a-printing');
      const done = () => {
        document.documentElement.classList.remove('a-printing');
        sheet.remove();
        window.removeEventListener('afterprint', done);
      };
      window.addEventListener('afterprint', done);
      // Noted so the tab can say when each card was printed, and warn before a new code.
      await change('printed', { labels: tables.map((tb) => tb.label) });
      window.print();
    };

    // ---- Add tables ----
    const field = /** @type {HTMLInputElement} */ (
      h('input', {
        class: 'a-input',
        id: 'tb-add',
        autocomplete: 'off',
        autocapitalize: 'characters',
        maxlength: 300,
        placeholder: '9-12, T1-T4',
      })
    );
    const addButton = h('button', { type: 'submit', class: 'a-btn a-btn--main' }, t('add'));
    const addForm = h(
      'form',
      { class: 'a-card a-stack', novalidate: true },
      h('h2', { class: 'a-title' }, t('addTitle')),
      h(
        'div',
        { class: 'a-stack a-field' },
        h('label', { class: 'a-label', for: 'tb-add' }, t('addLabel'), field),
        h('p', { class: 'a-muted a-help' }, t('addHelp')),
      ),
      addButton,
    );
    addForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      /** @type {HTMLButtonElement} */ (addButton).disabled = true;
      const res = await change('add', { labels: field.value });
      /** @type {HTMLButtonElement} */ (addButton).disabled = false;
      if (!res) return;
      if (res.status === 422)
        return say(
          t(res.data.error, { l: (res.data.labels ?? []).join(', '), max: String(data.max) }),
          'error',
        );
      if (res.status !== 200) return say(t('failed'), 'error');
      const parts = [
        res.data.added.length ? t('added', { l: res.data.added.join(', ') }) : '',
        res.data.back.length ? t('back', { l: res.data.back.join(', ') }) : '',
        res.data.already.length ? t('already', { l: res.data.already.join(', ') }) : '',
      ];
      await after(parts.filter(Boolean).join(' '));
    });

    // ---- One table ----
    /** @param {{ label: string, link: string, printedAt: string | null }} tb */
    const row = (tb) => {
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
      // A change that cannot be undone by itself is asked first, in the card.
      const ask = h('div', { class: 'a-stack a-ask', hidden: true });
      /**
       * @param {string} question
       * @param {() => Promise<void>} action
       */
      const confirmFirst = (question, action) => {
        const yes = h('button', { type: 'button', class: 'a-btn a-btn--danger' }, t('confirm'));
        yes.addEventListener('click', async () => {
          /** @type {HTMLButtonElement} */ (yes).disabled = true;
          await action();
        });
        ask.replaceChildren(
          h('p', null, question),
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
        ask.hidden = false;
        yes.focus();
      };
      return h(
        'section',
        { class: 'a-card a-stack', 'data-table': tb.label },
        h(
          'div',
          { class: 'a-row a-spread' },
          h('h3', { class: 'a-subtitle' }, h('bdi', null, t('table', { t: tb.label }))),
          tb.printedAt
            ? h('span', { class: 'a-muted' }, t('printed', { d: day(tb.printedAt) }))
            : null,
        ),
        h('p', { class: 'a-link', dir: 'ltr' }, tb.link),
        h(
          'div',
          { class: 'a-row' },
          toggle,
          h('button', { type: 'button', class: 'a-btn', onclick: () => print([tb]) }, t('print')),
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
        // Changes that cannot be undone by themselves: quieter, and asked first.
        h(
          'div',
          { class: 'a-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'a-btn a-btn--link',
              onclick: () =>
                confirmFirst(t('newCodeAsk', { t: tb.label }), async () => {
                  const res = await change('new-code', { label: tb.label });
                  if (res)
                    await after(
                      res.status === 200 ? t('newCodeDone', { t: tb.label }) : t('failed'),
                      res.status === 200 ? 'ok' : 'error',
                    );
                }),
            },
            t('newCode'),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'a-btn a-btn--link',
              onclick: () =>
                confirmFirst(t('removeAsk', { t: tb.label }), async () => {
                  const res = await change('remove', { label: tb.label });
                  if (res)
                    await after(
                      res.status === 200 ? t('removed', { t: tb.label }) : t('failed'),
                      res.status === 200 ? 'ok' : 'error',
                    );
                }),
            },
            t('remove'),
          ),
        ),
        ask,
        card,
      );
    };

    const removed = off.length
      ? h(
          'details',
          { class: 'a-card a-stack' },
          h('summary', null, t('off', { n: String(off.length) })),
          ...off.map((tb) =>
            h(
              'div',
              { class: 'a-row a-spread', 'data-table': tb.label },
              h('span', null, h('bdi', null, t('table', { t: tb.label }))),
              h(
                'button',
                {
                  type: 'button',
                  class: 'a-btn',
                  onclick: async () => {
                    const res = await change('add', { labels: tb.label });
                    if (res)
                      await after(
                        res.status === 200 ? t('back', { l: tb.label }) : t('failed'),
                        res.status === 200 ? 'ok' : 'error',
                      );
                  },
                },
                t('restore'),
              ),
            ),
          ),
        )
      : null;

    const parts = [
      h(
        'section',
        { class: 'a-card a-stack' },
        h('h2', { class: 'a-title' }, t('title')),
        h('p', null, t('intro')),
        h('p', { class: 'a-muted' }, t('count', { n: String(active.length) })),
      ),
      addForm,
      message,
      active.length
        ? h(
            'section',
            { class: 'a-card a-stack' },
            h('h2', { class: 'a-title' }, t('printTitle')),
            h('p', { class: 'a-muted a-help' }, t('printHelp')),
            data.test ? h('p', { class: 'a-muted a-help' }, t('printTest')) : null,
            h(
              'button',
              { type: 'button', class: 'a-btn a-btn--main', onclick: () => print(active) },
              t('printAll', { n: String(active.length) }),
            ),
          )
        : null,
      ...(active.length ? active.map(row) : [h('p', { class: 'a-muted' }, t('none'))]),
      removed,
    ];
    body.replaceChildren(...parts.filter((p) => p !== null));
    said = { text: '', tone: 'ok' };
  }

  await load();
}
