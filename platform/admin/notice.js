// @ts-check
/**
 * The Admin's "Confidentialité" tab (ADR-0010 §6, US-43, issue #19): the privacy notice customers
 * read before they give a first name and a phone number. Admin edits the short notice, the full
 * notice and the two opt-in boxes, in French and English, previews them as the checkout shows
 * them, and publishes the next version. Published versions are never changed: each stays
 * readable here, and every consent keeps the version the customer read (notice-api.js).
 */

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const NOTICE_TEXT = {
  fr: {
    tab: 'Confidentialité',
    title: 'Avis de confidentialité',
    intro:
      'Ce que les clients lisent avant de donner leur prénom et leur numéro. Chaque publication crée une nouvelle version : les anciennes restent lisibles, et chaque accord garde la version que le client a lue.',
    live: 'En ligne : version {v}, publiée le {d}{by}.',
    by: ' par {n}',
    none: 'Aucun avis publié : les établissements ne peuvent pas encore demander de coordonnées aux clients (les commandes sans coordonnées marchent).',
    askAgain:
      'La version {v} ajoute un usage ou un destinataire des données. {n} client(s) ont accepté les offres avec une version plus ancienne : redemandez leur accord avant d’utiliser ce nouvel usage.',
    newVersion: 'Nouvelle version ({v})',
    placeholder:
      'Écrivez {cafe} là où le nom de l’établissement doit apparaître : « {cafe} et Why Not Solutions gardent votre prénom… ». Les clients voient le texte de leur langue.',
    short: 'Avis court',
    shortHelp: '2 ou 3 lignes, juste au-dessus du bouton qui envoie la commande.',
    full: 'Avis complet',
    fullHelp:
      'Sous « Lire la notice complète » : qui garde les données, lesquelles, pourquoi, qui peut les recevoir, combien de temps, et comment demander une copie, une suppression ou ne plus recevoir d’offres. Une ligne vide sépare deux paragraphes.',
    marketing: 'Case « offres »',
    loyalty: 'Case « fidélité »',
    boxHelp: 'Une case non cochée au départ ; commander ne dépend jamais d’elle.',
    fr: 'Français',
    en: 'Anglais',
    count: '{n} / {max}',
    newPurpose: 'Cette version ajoute un usage ou un destinataire des données',
    newPurposeHelp:
      'Par exemple : donner les numéros aux établissements pour leurs propres offres. Les clients qui ont accepté avant devront être redemandés.',
    preview: 'Aperçu',
    hidePreview: 'Masquer l’aperçu',
    previewTitle: 'Comme au moment de commander, chez {cafe}',
    more: 'Lire la notice complète',
    publish: 'Publier la version {v}…',
    confirm:
      'Publier la version {v} ? Les clients la lisent à leur prochaine visite ; les accords déjà donnés gardent leur version. Une version publiée ne se modifie plus : pour corriger, publiez-en une autre.',
    confirmBtn: 'Publier',
    cancel: 'Annuler',
    published: 'Version {v} publiée. Les clients la voient d’ici une minute.',
    unchanged: 'Rien n’a changé depuis la version {v}.',
    changed: 'Une autre version vient d’être publiée. Rechargez l’onglet pour repartir d’elle.',
    reload: 'Recharger',
    invalid: 'À compléter ou à raccourcir : {f}.',
    versions: 'Versions',
    versionLine: 'Version {v} · {d}{by}',
    addsUse: 'ajoute un usage',
    read: 'Lire',
    close: 'Fermer',
    copy: 'Repartir de ce texte',
    copied: 'Texte de la version {v} copié dans le formulaire. Rien n’est publié.',
    error: 'Une erreur est survenue. Réessayez.',
  },
  en: {
    tab: 'Privacy',
    title: 'Privacy notice',
    intro:
      'What customers read before they give their first name and number. Each publication makes a new version: earlier ones stay readable, and every consent keeps the version the customer read.',
    live: 'Live: version {v}, published on {d}{by}.',
    by: ' by {n}',
    none: 'No notice published: venues cannot ask customers for their details yet (orders without details work).',
    askAgain:
      'Version {v} adds a new use or recipient of the data. {n} customer(s) agreed to offers under an earlier version: ask them again before using the new purpose.',
    newVersion: 'New version ({v})',
    placeholder:
      'Write {cafe} where the venue’s name should appear: “{cafe} and Why Not Solutions keep your first name…”. Customers see the text in their language.',
    short: 'Short notice',
    shortHelp: '2 or 3 lines, just above the button that sends the order.',
    full: 'Full notice',
    fullHelp:
      'Under “Read the full notice”: who keeps the data, which data, why, who may receive it, how long, and how to ask for a copy, a deletion or to stop offers. An empty line separates two paragraphs.',
    marketing: '“Offers” box',
    loyalty: '“Loyalty” box',
    boxHelp: 'An unticked box; ordering never depends on it.',
    fr: 'French',
    en: 'English',
    count: '{n} / {max}',
    newPurpose: 'This version adds a new use or recipient of the data',
    newPurposeHelp:
      'For example: giving numbers to venues for their own offers. Customers who agreed before must be asked again.',
    preview: 'Preview',
    hidePreview: 'Hide the preview',
    previewTitle: 'As when ordering, at {cafe}',
    more: 'Read the full notice',
    publish: 'Publish version {v}…',
    confirm:
      'Publish version {v}? Customers read it on their next visit; consents already given keep their version. A published version cannot be changed: to correct it, publish another.',
    confirmBtn: 'Publish',
    cancel: 'Cancel',
    published: 'Version {v} published. Customers see it within a minute.',
    unchanged: 'Nothing changed since version {v}.',
    changed: 'Another version was just published. Reload the tab to start from it.',
    reload: 'Reload',
    invalid: 'To fill in or shorten: {f}.',
    versions: 'Versions',
    versionLine: 'Version {v} · {d}{by}',
    addsUse: 'adds a use',
    read: 'Read',
    close: 'Close',
    copy: 'Start from this text',
    copied: 'Version {v}’s text copied into the form. Nothing is published.',
    error: 'Something went wrong. Try again.',
  },
};

const LANGS = /** @type {const} */ (['fr', 'en']);
const BOXES = /** @type {const} */ (['marketing', 'loyalty']);

/**
 * @typedef {object} NoticeDeps
 * @property {(tag: string, attrs?: Record<string, any> | null, ...children: any[]) => HTMLElement} h
 * @property {'fr' | 'en'} lang
 * @property {(path: string, body?: any) => Promise<{ status: number, data: any }>} api
 * @property {{ fr?: string, en?: string }} cafeName   the café on screen, for the preview
 * @property {() => void} signedOut
 */

/**
 * @typedef {{ version: number, publishedAt: string, publishedBy: string | null,
 *   newPurpose: boolean, short: Record<string, string>, full: Record<string, string>,
 *   optIn: Record<string, Record<string, string>> }} Version
 */

/**
 * @param {HTMLElement} body
 * @param {NoticeDeps} d
 */
export async function noticeView(body, d) {
  const { h, lang } = d;
  const t = (/** @type {string} */ key, /** @type {Record<string, string | number>} */ vars = {}) =>
    (NOTICE_TEXT[lang][key] ?? NOTICE_TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars[k] ?? `{${k}}`),
    );
  const date = (/** @type {string} */ iso) =>
    new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-TN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      numberingSystem: 'latn',
    });

  const res = await d.api('/notice');
  if (res.status === 401) return d.signedOut();
  if (res.status !== 200) {
    body.replaceChildren(h('p', { class: 'a-error' }, t('error')));
    return;
  }
  /** @type {Version[]} */
  const versions = res.data.versions;
  /** @type {{ short: number, full: number, optIn: number }} */
  const limits = res.data.limits;
  const latest = versions[0] ?? null;
  const next = (latest?.version ?? 0) + 1;

  const message = h('p', { class: 'a-muted', role: 'status' });
  /** @param {string} text @param {'ok' | 'error' | 'muted'} [tone] */
  const say = (text, tone = 'muted') => {
    message.className = tone === 'ok' ? 'a-ok' : tone === 'error' ? 'a-error' : 'a-muted';
    message.textContent = text;
  };

  // ----- The form: one field per text and language, filled from the version on line.
  /** @type {Record<string, HTMLTextAreaElement | HTMLInputElement>} */
  const inputs = {};
  /**
   * @param {string} key   "short.fr", "optIn.marketing.en"…
   * @param {number} max
   * @param {'area' | 'big' | 'line'} kind
   */
  const field = (key, max, kind) => {
    const id = `notice-${key.replaceAll('.', '-')}`;
    const el = /** @type {HTMLTextAreaElement | HTMLInputElement} */ (
      h(kind === 'line' ? 'input' : 'textarea', {
        id,
        class: `a-input${kind === 'line' ? '' : ' a-input--area'}${kind === 'big' ? ' a-input--big' : ''}`,
        lang: key.slice(-2),
        maxlength: max,
        autocomplete: 'off',
        spellcheck: 'true',
      })
    );
    const counter = h('span', { class: 'a-muted a-help', 'aria-live': 'off' });
    const count = () => {
      counter.textContent = t('count', { n: el.value.length, max });
    };
    el.addEventListener('input', () => {
      count();
      el.removeAttribute('aria-invalid');
    });
    inputs[key] = el;
    return {
      set(/** @type {string} */ v) {
        el.value = v;
        count();
      },
      node: h(
        'label',
        { class: 'a-label', for: id },
        h('span', { class: 'a-row a-spread' }, t(key.slice(-2)), counter),
        el,
      ),
    };
  };
  /** @type {Record<string, { set: (v: string) => void }>} */
  const fields = {};
  /** @param {string} title @param {string} help @param {string} base @param {number} max @param {'area' | 'big' | 'line'} kind */
  const group = (title, help, base, max, kind) => {
    const made = LANGS.map((l) => {
      const f = field(`${base}.${l}`, max, kind);
      fields[`${base}.${l}`] = f;
      return f.node;
    });
    return h(
      'fieldset',
      { class: 'a-stack a-field a-fieldset' },
      h('legend', { class: 'a-subtitle' }, title),
      h('p', { class: 'a-muted a-help' }, help),
      ...made,
    );
  };
  const newPurpose = /** @type {HTMLInputElement} */ (
    h('input', { type: 'checkbox', id: 'notice-new-purpose' })
  );

  /** @param {Version | null} v */
  const fill = (v) => {
    for (const l of LANGS) {
      fields[`short.${l}`].set(v?.short?.[l] ?? '');
      fields[`full.${l}`].set(v?.full?.[l] ?? '');
      for (const b of BOXES) fields[`optIn.${b}.${l}`].set(v?.optIn?.[b]?.[l] ?? '');
    }
    newPurpose.checked = false;
  };
  const texts = () => ({
    short: Object.fromEntries(LANGS.map((l) => [l, inputs[`short.${l}`].value])),
    full: Object.fromEntries(LANGS.map((l) => [l, inputs[`full.${l}`].value])),
    optIn: Object.fromEntries(
      BOXES.map((b) => [
        b,
        Object.fromEntries(LANGS.map((l) => [l, inputs[`optIn.${b}.${l}`].value])),
      ]),
    ),
  });
  const label = (/** @type {string} */ key) => {
    const [part, box, l] = key.split('.');
    const what = part === 'optIn' ? t(box) : t(part);
    return `${what} (${t(l ?? box).toLowerCase()})`;
  };

  // ----- Preview: what the checkout shows, in both languages, at the café on screen.
  const preview = h('div', { class: 'a-stack', hidden: true });
  const showPreview = () => {
    const x = texts();
    preview.replaceChildren(
      ...LANGS.map((l) => {
        const cafe = d.cafeName[l] || d.cafeName.fr || 'Café';
        const named = (/** @type {string} */ s) => s.replaceAll('{cafe}', cafe);
        const full = h('p', { class: 'a-pre a-help', hidden: true }, named(x.full[l]));
        return h(
          'article',
          { class: 'a-card a-stack', lang: l },
          h('p', { class: 'a-label' }, t('previewTitle', { cafe }), ` · ${t(l)}`),
          ...BOXES.map((b) =>
            h(
              'label',
              { class: 'a-check' },
              h('input', { type: 'checkbox', disabled: true }),
              named(x.optIn[b][l]),
            ),
          ),
          h('p', { class: 'a-help' }, named(x.short[l])),
          h(
            'button',
            {
              type: 'button',
              class: 'a-btn a-btn--link',
              onclick: () => {
                full.hidden = !full.hidden;
              },
            },
            NOTICE_TEXT[l].more,
          ),
          full,
        );
      }),
    );
  };
  const previewBtn = h('button', {
    type: 'button',
    class: 'a-btn',
    onclick: () => {
      preview.hidden = !preview.hidden;
      if (!preview.hidden) showPreview();
      previewBtn.textContent = preview.hidden ? t('preview') : t('hidePreview');
    },
  });
  previewBtn.textContent = t('preview');
  for (const el of Object.values(inputs))
    el.addEventListener('input', () => !preview.hidden && showPreview());

  // ----- Publish, after one confirmation.
  const actions = h('div', { class: 'a-row' });
  const publishBtn = h(
    'button',
    { type: 'button', class: 'a-btn a-btn--main', onclick: () => confirmStep() },
    t('publish', { v: next }),
  );
  const resetActions = () => actions.replaceChildren(previewBtn, publishBtn);
  const confirmStep = () => {
    say('');
    actions.replaceChildren(
      h(
        'div',
        {
          class: 'a-card a-stack a-notice',
          role: 'alertdialog',
          'aria-label': t('publish', { v: next }),
        },
        h('p', { class: 'a-hist' }, t('confirm', { v: next })),
        h(
          'div',
          { class: 'a-row' },
          h(
            'button',
            { type: 'button', class: 'a-btn a-btn--main', onclick: publish },
            t('confirmBtn'),
          ),
          h('button', { type: 'button', class: 'a-btn', onclick: resetActions }, t('cancel')),
        ),
      ),
    );
    /** @type {HTMLElement | null} */ (actions.querySelector('.a-btn--main'))?.focus();
  };
  async function publish() {
    const sent = await d.api('/notice', {
      basedOn: latest?.version ?? 0,
      ...texts(),
      newPurpose: newPurpose.checked,
    });
    resetActions();
    if (sent.status === 401) return d.signedOut();
    if (sent.status === 201) {
      await noticeView(body, d);
      const status = body.querySelector('[role="status"]');
      if (status) {
        status.className = 'a-ok';
        status.textContent = t('published', { v: sent.data.version });
      }
      return;
    }
    if (sent.status === 422) {
      /** @type {string[]} */
      const bad = sent.data.fields ?? [];
      for (const k of bad) inputs[k]?.setAttribute('aria-invalid', 'true');
      inputs[bad[0]]?.focus();
      return say(t('invalid', { f: bad.map(label).join(', ') }), 'error');
    }
    if (sent.status === 400 && sent.data.error === 'unchanged')
      return say(t('unchanged', { v: latest?.version ?? 0 }), 'error');
    if (sent.status === 409) {
      say(t('changed'), 'error');
      message.append(
        ' ',
        h(
          'button',
          { type: 'button', class: 'a-btn a-btn--link', onclick: () => noticeView(body, d) },
          t('reload'),
        ),
      );
      return;
    }
    say(t('error'), 'error');
  }

  const form = h(
    'section',
    { class: 'a-card a-stack', 'aria-labelledby': 'notice-form-title' },
    h('h3', { class: 'a-subtitle', id: 'notice-form-title' }, t('newVersion', { v: next })),
    h('p', { class: 'a-muted a-help' }, t('placeholder')),
    group(t('short'), t('shortHelp'), 'short', limits.short, 'area'),
    group(t('full'), t('fullHelp'), 'full', limits.full, 'big'),
    group(t('marketing'), t('boxHelp'), 'optIn.marketing', limits.optIn, 'line'),
    group(t('loyalty'), t('boxHelp'), 'optIn.loyalty', limits.optIn, 'line'),
    h(
      'div',
      { class: 'a-stack' },
      h('label', { class: 'a-check', for: newPurpose.id }, newPurpose, t('newPurpose')),
      h('p', { class: 'a-muted a-help' }, t('newPurposeHelp')),
    ),
    actions,
    preview,
  );
  fill(latest);
  resetActions();

  // ----- History: every version, readable, never editable.
  const history = h(
    'section',
    { class: 'a-card a-stack', 'aria-labelledby': 'notice-history-title' },
    h('h3', { class: 'a-subtitle', id: 'notice-history-title' }, t('versions')),
    ...versions.map((v) => {
      const texts_ = h('div', { class: 'a-stack', hidden: true });
      const by = v.publishedBy ? t('by', { n: v.publishedBy }) : '';
      const toggle = h(
        'button',
        {
          type: 'button',
          class: 'a-btn',
          'aria-expanded': 'false',
          onclick: () => {
            texts_.hidden = !texts_.hidden;
            toggle.setAttribute('aria-expanded', String(!texts_.hidden));
            toggle.textContent = texts_.hidden ? t('read') : t('close');
            if (!texts_.hidden && !texts_.childElementCount) texts_.append(...readOnly(v));
          },
        },
        t('read'),
      );
      return h(
        'article',
        { class: 'a-stack a-version' },
        h(
          'div',
          { class: 'a-row a-spread' },
          h(
            'span',
            null,
            h('strong', null, t('versionLine', { v: v.version, d: date(v.publishedAt), by })),
            v.newPurpose ? h('span', { class: 'a-badge' }, t('addsUse')) : null,
          ),
          toggle,
        ),
        texts_,
      );
    }),
  );

  /** @param {Version} v */
  function readOnly(v) {
    /** @param {string} title @param {Record<string, string> | undefined} text */
    const part = (title, text) =>
      h(
        'div',
        { class: 'a-stack' },
        h('p', { class: 'a-label' }, title),
        ...LANGS.map((l) =>
          h(
            'p',
            { class: 'a-pre a-hist', lang: l },
            h('span', { class: 'a-muted' }, `${t(l)} · `),
            text?.[l] ?? '',
          ),
        ),
      );
    return [
      part(t('short'), v.short),
      part(t('full'), v.full),
      part(t('marketing'), v.optIn?.marketing),
      part(t('loyalty'), v.optIn?.loyalty),
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--link',
          onclick: () => {
            fill(v);
            say(t('copied', { v: v.version }), 'ok');
            inputs['short.fr'].focus();
          },
        },
        t('copy'),
      ),
    ];
  }

  const ask = res.data.askAgain;
  body.replaceChildren(
    h(
      'div',
      { class: 'a-stack' },
      h('h2', { class: 'a-title' }, t('title')),
      h('p', { class: 'a-muted' }, t('intro')),
      h(
        'p',
        { class: latest ? 'a-hist' : 'a-error' },
        latest
          ? t('live', {
              v: latest.version,
              d: date(latest.publishedAt),
              by: latest.publishedBy ? t('by', { n: latest.publishedBy }) : '',
            })
          : t('none'),
      ),
      ask && ask.customers > 0
        ? h(
            'p',
            { class: 'a-card a-notice a-hist' },
            t('askAgain', { v: ask.since, n: ask.customers }),
          )
        : null,
      message,
      form,
      versions.length ? history : null,
    ),
  );
}
