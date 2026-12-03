// @ts-check
/**
 * "Avis" in the staff app (D-073): how customers rated the service, for the Manager and Admin.
 * The average and the count per star over 7, 30, 90 or 365 days, then the latest ratings with
 * the customer's words, the order's number, its table and when. No name, no phone number.
 * A venue that is not live yet sees its test ratings, marked as tests.
 * Server: platform/shell/src/ratings-api.js.
 */

/** @type {Record<'fr' | 'en', Record<string, string>>} */
export const RATINGS_TEXT = {
  fr: {
    tab: 'Avis',
    title: 'Avis des clients',
    intro:
      'Après une commande servie, le client peut noter le service de 1 à 5 étoiles et laisser un mot. Seuls le responsable et l’administrateur les voient.',
    period: 'Période',
    d7: '7 derniers jours',
    d30: '30 derniers jours',
    d90: '90 derniers jours',
    d365: '12 derniers mois',
    average: 'Note moyenne',
    count: '{n} avis',
    none: 'Pas encore d’avis sur cette période.',
    latest: 'Derniers avis',
    table: 'Table {t}',
    takeaway: 'À emporter',
    order: 'Commande {n}',
    test: 'essai',
    tests: 'L’établissement n’est pas encore en ligne : ces avis viennent de commandes d’essai.',
    stars: '{n} sur 5',
    noComment: 'Sans commentaire',
    error: 'Impossible d’afficher les avis. Réessayez.',
  },
  en: {
    tab: 'Ratings',
    title: 'Customer ratings',
    intro:
      'After an order is served, the customer can rate the service from 1 to 5 stars and leave a word. Only the manager and the administrator see them.',
    period: 'Period',
    d7: 'Last 7 days',
    d30: 'Last 30 days',
    d90: 'Last 90 days',
    d365: 'Last 12 months',
    average: 'Average rating',
    count: '{n} rating(s)',
    none: 'No ratings yet in this period.',
    latest: 'Latest ratings',
    table: 'Table {t}',
    takeaway: 'Takeaway',
    order: 'Order {n}',
    test: 'test',
    tests: 'The venue is not live yet: these ratings come from test orders.',
    stars: '{n} out of 5',
    noComment: 'No comment',
    error: 'Could not show the ratings. Try again.',
  },
};

/** "★★★★☆". @param {number} n */
export const starLine = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));

/**
 * @param {HTMLElement} body
 * @param {import('./team.js').TeamDeps} d
 */
export async function ratingsView(body, d) {
  const { h, lang } = d;
  const t = (/** @type {string} */ key, /** @type {Record<string, string>} */ vars = {}) =>
    (RATINGS_TEXT[lang][key] ?? RATINGS_TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars[k] ?? ''),
    );
  const content = h('div', { class: 'a-stack' });
  const period = /** @type {HTMLSelectElement} */ (
    h(
      'select',
      { class: 'a-input', id: 'rt-days', onchange: () => load() },
      ...[7, 30, 90, 365].map((n) => h('option', { value: n, selected: n === 30 }, t(`d${n}`))),
    )
  );
  body.replaceChildren(
    h(
      'section',
      { class: 'a-card a-stack' },
      h('h2', { class: 'a-title' }, t('title')),
      h('p', null, t('intro')),
      h('label', { class: 'a-label', for: 'rt-days' }, t('period'), period),
    ),
    content,
  );

  async function load() {
    const res = await d.api(
      `/ratings?cafe=${encodeURIComponent(d.cafe)}&days=${encodeURIComponent(period.value)}`,
    );
    if (res.status === 401) return d.signedOut();
    if (res.status !== 200)
      return content.replaceChildren(h('p', { class: 'a-error' }, t('error')));
    const r = res.data;
    const when = (/** @type {string} */ iso) =>
      new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-TN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        numberingSystem: 'latn',
      });
    const bars = [5, 4, 3, 2, 1].map((s) => {
      const n = Number(r.perStar[s] ?? 0);
      const bar = h('span', { class: 'a-rate-bar' }, h('span', { class: 'a-rate-fill' }));
      // Through the style object: the staff app's security policy refuses style attributes.
      /** @type {HTMLElement} */ (bar.firstElementChild).style.width =
        `${r.count ? Math.round((n / r.count) * 100) : 0}%`;
      return h(
        'li',
        { class: 'a-row a-rate-row' },
        h('span', { class: 'a-rate-label', 'aria-label': t('stars', { n: String(s) }) }, `${s} ★`),
        bar,
        h('span', { class: 'a-muted' }, String(n)),
      );
    });
    const parts = [
      r.test ? h('p', { class: 'a-card a-paused' }, t('tests')) : null,
      h(
        'section',
        { class: 'a-card a-stack' },
        h('p', { class: 'a-label' }, t('average')),
        r.count
          ? h(
              'p',
              { class: 'a-rate-average' },
              h(
                'strong',
                null,
                new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'fr-FR').format(r.average),
              ),
              h(
                'span',
                { class: 'a-rate-starsline', 'aria-label': t('stars', { n: String(r.average) }) },
                starLine(Math.round(r.average)),
              ),
              h('span', { class: 'a-muted' }, t('count', { n: String(r.count) })),
            )
          : h('p', { class: 'a-muted' }, t('none')),
        r.count ? h('ul', { class: 'a-stack a-rate-bars' }, ...bars) : null,
      ),
      r.latest.length
        ? h(
            'section',
            { class: 'a-card a-stack' },
            h('h2', { class: 'a-title' }, t('latest')),
            ...r.latest.map((/** @type {any} */ x) =>
              h(
                'article',
                { class: 'a-stack a-rate-item' },
                h(
                  'div',
                  { class: 'a-row a-spread' },
                  h(
                    'span',
                    { class: 'a-rate-starsline', 'aria-label': t('stars', { n: String(x.stars) }) },
                    starLine(x.stars),
                  ),
                  h(
                    'span',
                    { class: 'a-muted' },
                    `${t('order', { n: x.number })} · ${x.table ? t('table', { t: x.table }) : t('takeaway')} · ${when(x.at)}${x.test ? ` · ${t('test')}` : ''}`,
                  ),
                ),
                x.comment
                  ? h('p', { class: 'a-rate-comment' }, x.comment)
                  : h('p', { class: 'a-muted' }, t('noComment')),
              ),
            ),
          )
        : null,
    ];
    content.replaceChildren(...parts.filter((p) => p !== null));
  }
  await load();
}
