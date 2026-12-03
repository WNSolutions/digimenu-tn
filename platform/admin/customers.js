// @ts-check
/**
 * The Admin's "Clients" tab (ADR-0010, issue #23): search, one person's record, their file,
 * withdrawing offers, deletion on request after two confirmations, and the bulk export built
 * here in the browser (the server keeps no file). The server logs every step.
 */

/** @type {Record<string, Record<string, string>>} */
export const CUSTOMER_TEXT = {
  fr: {
    tab: 'Clients',
    q: 'Téléphone, 3 derniers chiffres ou prénom',
    allCafes: 'Tous les établissements',
    anyChoice: 'Tous les choix',
    marketing: 'Accepte les offres',
    loyalty: 'Membre fidélité',
    search: 'Chercher',
    more: 'Afficher plus',
    none: 'Aucun client trouvé.',
    exportAll: 'Exporter tout (CSV)',
    exporting: 'Export en cours… {n}',
    exported: '{n} clients exportés.',
    open: 'Ouvrir',
    back: 'Retour à la liste',
    orders: '{n} commande(s)',
    last: 'dernière le {d}',
    phone: 'Téléphone',
    since: 'Client depuis le {d}',
    optIns: 'Choix actuels',
    offersAt: 'offres : {c}',
    loyaltyAt: 'fidélité : {c}',
    noOptIn: 'aucune offre, pas de fidélité',
    history: 'Commandes',
    consents: 'Historique des choix',
    yes: 'oui',
    no: 'non',
    cards: 'Cartes de fidélité',
    exportOne: 'Exporter ce client (JSON)',
    withdraw: 'Retirer les offres · {c}',
    withdrawn: 'Offres retirées.',
    delete: 'Supprimer ce client…',
    deleteWarn:
      'Suppression définitive : prénom, téléphone, choix et carte de fidélité sont effacés ; les commandes restent sans nom, pour les comptes. Vérifiez d’abord que la personne contrôle ce numéro. Cela ne peut pas être annulé.',
    deleteConfirm: 'Tapez les 3 derniers chiffres du numéro pour confirmer',
    deleteBtn: 'Supprimer définitivement',
    deleted: 'Client supprimé. {n} commande(s) rendues anonymes.',
    mismatch: 'Les 3 chiffres ne correspondent pas.',
    badPhone: 'Numéro non valable.',
    error: 'Une erreur est survenue. Réessayez.',
    p_marketing: 'offres',
    p_order_updates: 'suivi de la commande',
    p_loyalty: 'fidélité',
    s_checkout: 'à la commande',
    s_admin: 'par Admin',
    s_loyalty_card: 'depuis la carte',
    c_active: 'active',
    c_left: 'quittée',
    testTitle: 'Données laissées par des commandes de test',
    testText:
      'Avant le 3 décembre, les commandes passées dans les établissements de démonstration et d’entraînement gardaient le prénom, le numéro et les choix tapés : {o} commande(s) de test en gardent encore. {n} client(s) n’ont commandé que là ; {m} autre(s) ont aussi commandé dans un vrai établissement et ne perdent que ce que leurs commandes de test ont ajouté. Les commandes restent, sans nom ; les numéros ne sont pas bloqués.',
    testBtn: 'Supprimer ces données…',
    testWarn: 'Suppression définitive, sans retour possible. Tapez SUPPRIMER pour confirmer.',
    testConfirm: 'Tapez SUPPRIMER',
    testDone: '{n} client(s) supprimé(s), {o} commande(s) rendue(s) anonyme(s).',
  },
  en: {
    tab: 'Customers',
    q: 'Phone, last 3 digits or first name',
    allCafes: 'All venues',
    anyChoice: 'All choices',
    marketing: 'Accepts offers',
    loyalty: 'Loyalty member',
    search: 'Search',
    more: 'Show more',
    none: 'No customer found.',
    exportAll: 'Export all (CSV)',
    exporting: 'Exporting… {n}',
    exported: '{n} customers exported.',
    open: 'Open',
    back: 'Back to the list',
    orders: '{n} order(s)',
    last: 'last on {d}',
    phone: 'Phone',
    since: 'Customer since {d}',
    optIns: 'Current choices',
    offersAt: 'offers: {c}',
    loyaltyAt: 'loyalty: {c}',
    noOptIn: 'no offers, no loyalty',
    history: 'Orders',
    consents: 'History of choices',
    yes: 'yes',
    no: 'no',
    cards: 'Loyalty cards',
    exportOne: 'Export this customer (JSON)',
    withdraw: 'Withdraw offers · {c}',
    withdrawn: 'Offers withdrawn.',
    delete: 'Delete this customer…',
    deleteWarn:
      'Permanent deletion: first name, phone, choices and loyalty card are erased; the orders stay without a name, for the accounts. First check that the person controls this number. This cannot be undone.',
    deleteConfirm: 'Type the last 3 digits of the number to confirm',
    deleteBtn: 'Delete permanently',
    deleted: 'Customer deleted. {n} order(s) made anonymous.',
    mismatch: 'The 3 digits do not match.',
    badPhone: 'Not a valid number.',
    error: 'Something went wrong. Try again.',
    p_marketing: 'offers',
    p_order_updates: 'order updates',
    p_loyalty: 'loyalty',
    s_checkout: 'at ordering',
    s_admin: 'by Admin',
    s_loyalty_card: 'from the card',
    c_active: 'active',
    c_left: 'left',
    testTitle: 'Data left by test orders',
    testText:
      'Before 3 December, orders at the demo and practice venues kept the first name, number and choices typed: {o} test order(s) still do. {n} customer(s) ordered only there; {m} other(s) also ordered at a real venue and lose only what their test orders added. The orders stay, without a name; the numbers are not blocked.',
    testBtn: 'Delete this data…',
    testWarn: 'Permanent deletion, cannot be undone. Type SUPPRIMER to confirm.',
    testConfirm: 'Type SUPPRIMER',
    testDone: '{n} customer(s) deleted, {o} order(s) made anonymous.',
  },
};

/**
 * @typedef {object} Deps
 * @property {(tag: string, attrs?: Record<string, any> | null, ...children: any[]) => HTMLElement} h
 * @property {'fr' | 'en'} lang
 * @property {(path: string, body?: any) => Promise<{ status: number, data: any }>} api
 * @property {{ slug: string, name: any }[]} cafes
 * @property {(millimes: number) => string} price
 * @property {() => void} signedOut
 */

/** One CSV cell. @param {unknown} v */
const cell = (v) => {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** Offers the browser a file to save; nothing stays on the server. @param {string} name @param {string} text @param {string} type */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * @param {HTMLElement} body
 * @param {Deps} d
 */
export function customersView(body, d) {
  const { h, lang } = d;
  const t = (/** @type {string} */ key, /** @type {Record<string, string | number>} */ vars = {}) =>
    (CUSTOMER_TEXT[lang][key] ?? CUSTOMER_TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars[k] ?? ''),
    );
  const date = (/** @type {string} */ iso) =>
    new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-TN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      numberingSystem: 'latn',
    });
  const cafeName = (/** @type {string} */ slug) => {
    const c = d.cafes.find((x) => x.slug === slug);
    return (c?.name?.[lang] || c?.name?.fr || slug) ?? slug;
  };
  const message = h('p', { class: 'a-muted', role: 'status' });
  /** @param {string} text @param {'ok' | 'error' | 'muted'} [tone] */
  const say = (text, tone = 'muted') => {
    message.className = tone === 'ok' ? 'a-ok' : tone === 'error' ? 'a-error' : 'a-muted';
    message.textContent = text;
  };

  const q = h('input', {
    class: 'a-input',
    id: 'cust-q',
    dir: 'auto',
    autocomplete: 'off',
    maxlength: 60,
  });
  const cafe = h(
    'select',
    { class: 'a-input', 'aria-label': t('allCafes') },
    h('option', { value: '' }, t('allCafes')),
    ...d.cafes.map((c) => h('option', { value: c.slug }, cafeName(c.slug))),
  );
  const optin = h(
    'select',
    { class: 'a-input', 'aria-label': t('anyChoice') },
    h('option', { value: '' }, t('anyChoice')),
    h('option', { value: 'marketing' }, t('marketing')),
    h('option', { value: 'loyalty' }, t('loyalty')),
  );
  const results = h('div', { class: 'a-stack' });
  const value = (/** @type {HTMLElement} */ el) => /** @type {HTMLInputElement} */ (el).value;

  const query = (/** @type {string} */ cursor = '') => {
    const p = new URLSearchParams();
    if (value(q).trim()) p.set('q', value(q).trim());
    if (value(cafe)) p.set('cafe', value(cafe));
    if (value(optin)) p.set('optin', value(optin));
    if (cursor) p.set('cursor', cursor);
    return `/customers?${p}`;
  };

  /** @param {boolean} append @param {string} [cursor] */
  async function search(append, cursor) {
    const res = await d.api(query(cursor));
    if (res.status === 401) return d.signedOut();
    if (res.status === 422) return say(t('badPhone'), 'error');
    if (res.status !== 200) return say(t('error'), 'error');
    say('');
    const rows = res.data.customers.map((/** @type {any} */ c) =>
      h(
        'article',
        { class: 'a-card a-row a-spread' },
        h(
          'div',
          { class: 'a-stack' },
          h('strong', null, c.firstName || '—', ' ', h('bdi', { dir: 'ltr' }, c.phone)),
          h(
            'span',
            { class: 'a-muted' },
            [
              c.cafes.map(cafeName).join(', '),
              t('orders', { n: c.orders }),
              t('last', { d: date(c.lastOrderAt) }),
            ].join(' · '),
          ),
          optInLine(c.optIns),
        ),
        h('button', { type: 'button', class: 'a-btn', onclick: () => detail(c.id) }, t('open')),
      ),
    );
    if (!append) results.replaceChildren();
    results.querySelector('.cust-more')?.remove();
    if (!append && !rows.length) results.append(h('p', { class: 'a-muted' }, t('none')));
    results.append(...rows);
    if (res.data.next) {
      results.append(
        h(
          'button',
          { type: 'button', class: 'a-btn cust-more', onclick: () => search(true, res.data.next) },
          t('more'),
        ),
      );
    }
  }

  /** @param {Record<string, string[]>} optIns */
  function optInLine(optIns) {
    const parts = [];
    if (optIns.marketing?.length)
      parts.push(t('offersAt', { c: optIns.marketing.map(cafeName).join(', ') }));
    if (optIns.loyalty?.length)
      parts.push(t('loyaltyAt', { c: optIns.loyalty.map(cafeName).join(', ') }));
    return h('span', { class: 'a-muted' }, parts.length ? parts.join(' · ') : t('noOptIn'));
  }

  async function exportAll() {
    const lines = [
      ['id', 'first_name', 'phone', 'first_order_at', 'last_order_at', 'offers', 'loyalty'].join(
        ',',
      ),
    ];
    let cursor = '';
    let n = 0;
    for (;;) {
      const p = new URLSearchParams();
      if (value(cafe)) p.set('cafe', value(cafe));
      if (cursor) p.set('cursor', cursor);
      const res = await d.api(`/customers/export?${p}`);
      if (res.status !== 200) return say(t('error'), 'error');
      for (const c of res.data.customers) {
        lines.push(
          [
            c.id,
            c.firstName,
            c.phone,
            c.firstOrderAt,
            c.lastOrderAt,
            (c.optIns.marketing ?? []).join(' '),
            (c.optIns.loyalty ?? []).join(' '),
          ]
            .map(cell)
            .join(','),
        );
      }
      n += res.data.customers.length;
      say(t('exporting', { n }));
      if (!res.data.next) break;
      cursor = res.data.next;
    }
    // The byte-order mark lets spreadsheet programs read accented names correctly.
    download(`clients-${value(cafe) || 'all'}.csv`, '﻿' + lines.join('\r\n') + '\r\n', 'text/csv');
    say(t('exported', { n }), 'ok');
  }

  /** @param {string} id */
  async function detail(id) {
    const res = await d.api(`/customers/${id}`);
    if (res.status === 401) return d.signedOut();
    if (res.status !== 200) return say(t('error'), 'error');
    drawDetail(res.data);
  }

  /** @param {any} r */
  function drawDetail(r) {
    const c = r.customer;
    const confirm = h('input', {
      class: 'a-input',
      id: 'cust-confirm',
      inputmode: 'numeric',
      maxlength: 3,
      dir: 'ltr',
      autocomplete: 'off',
    });
    const deleteBtn = /** @type {HTMLButtonElement} */ (
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--danger',
          disabled: true,
          onclick: async () => {
            deleteBtn.disabled = true;
            const res = await d.api(`/customers/${c.id}/delete`, { confirm: value(confirm) });
            if (res.status === 200) {
              body.replaceChildren(top, message, results);
              await search(false);
              say(t('deleted', { n: res.data.ordersAnonymised }), 'ok');
            } else {
              say(t(res.data?.error === 'confirm_mismatch' ? 'mismatch' : 'error'), 'error');
              deleteBtn.disabled = false;
            }
          },
        },
        t('deleteBtn'),
      )
    );
    confirm.addEventListener('input', () => {
      deleteBtn.disabled = !/^\d{3}$/.test(value(confirm));
    });
    const deleteBox = h(
      'div',
      { class: 'a-stack', hidden: true },
      h('p', { class: 'a-error' }, t('deleteWarn')),
      h('label', { class: 'a-label', for: 'cust-confirm' }, t('deleteConfirm')),
      confirm,
      deleteBtn,
    );
    const offers = (c.optIns.marketing ?? []).map((/** @type {string} */ slug) =>
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn',
          onclick: async () => {
            const res = await d.api(`/customers/${c.id}/consent`, {
              cafe: slug,
              purpose: 'marketing',
            });
            if (res.status !== 200) return say(t('error'), 'error');
            say(t('withdrawn'), 'ok');
            drawDetail(res.data);
          },
        },
        t('withdraw', { c: cafeName(slug) }),
      ),
    );
    const cards = r.modules?.loyalty?.cards ?? [];
    body.replaceChildren(
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--link',
          onclick: () => {
            body.replaceChildren(top, message, results);
          },
        },
        t('back'),
      ),
      message,
      h(
        'article',
        { class: 'a-card a-stack' },
        h('strong', { class: 'a-number' }, c.firstName || '—'),
        h(
          'p',
          null,
          h('span', { class: 'a-muted' }, t('phone')),
          ' ',
          h('bdi', { dir: 'ltr' }, c.phone),
        ),
        h('p', { class: 'a-muted' }, t('since', { d: date(c.firstOrderAt) })),
        h('p', null, h('strong', null, t('optIns')), ' · ', optInLine(c.optIns)),
        h(
          'div',
          { class: 'a-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'a-btn a-btn--main',
              onclick: async () => {
                const res = await d.api(`/customers/${c.id}/export`);
                if (res.status !== 200) return say(t('error'), 'error');
                download(
                  `customer-${c.id}.json`,
                  JSON.stringify(res.data, null, 2),
                  'application/json',
                );
              },
            },
            t('exportOne'),
          ),
          ...offers,
        ),
      ),
      h('h2', { class: 'a-cat' }, t('history')),
      h(
        'ul',
        { class: 'a-lines' },
        ...r.orders.map((/** @type {any} */ o) =>
          h(
            'li',
            null,
            h('span', null, `${date(o.at)} · ${cafeName(o.cafe)} · ${o.number}`),
            h('bdi', null, d.price(o.total)),
          ),
        ),
      ),
      h('h2', { class: 'a-cat' }, t('consents')),
      h(
        'ul',
        { class: 'a-lines' },
        ...r.consents.map((/** @type {any} */ k) =>
          h(
            'li',
            null,
            h('span', null, `${date(k.at)} · ${cafeName(k.cafe)} · ${t(`p_${k.purpose}`)}`),
            h('span', null, `${k.granted ? t('yes') : t('no')} · ${t(`s_${k.source}`)}`),
          ),
        ),
      ),
      ...(cards.length
        ? [
            h('h2', { class: 'a-cat' }, t('cards')),
            h(
              'ul',
              { class: 'a-lines' },
              ...cards.map((/** @type {any} */ k) =>
                h(
                  'li',
                  null,
                  h('span', null, `${cafeName(k.cafe)} · ${k.number}`),
                  h('span', null, t(`c_${k.status}`)),
                ),
              ),
            ),
          ]
        : []),
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--danger',
          onclick: (/** @type {Event} */ e) => {
            deleteBox.hidden = false;
            /** @type {HTMLElement} */ (e.currentTarget).hidden = true;
            confirm.focus();
          },
        },
        t('delete'),
      ),
      deleteBox,
    );
  }

  const form = h(
    'form',
    {
      class: 'a-card a-stack',
      onsubmit: (/** @type {Event} */ e) => {
        e.preventDefault();
        search(false);
      },
    },
    h('label', { class: 'a-label', for: 'cust-q' }, t('q')),
    q,
    h('div', { class: 'a-row' }, cafe, optin),
    h(
      'div',
      { class: 'a-row' },
      h('button', { type: 'submit', class: 'a-btn a-btn--main' }, t('search')),
      h('button', { type: 'button', class: 'a-btn', onclick: () => exportAll() }, t('exportAll')),
    ),
  );

  // What test orders left before 3 Dec (#87): Admin erases it here, after typing SUPPRIMER.
  const testBox = h('section', { class: 'a-card a-stack a-notice', hidden: true });
  const top = h('div', { class: 'a-stack' }, testBox, form);
  d.api('/customers/test-records').then((res) => {
    const c = res.status === 200 ? res.data : null;
    if (!c || c.customers + c.mixed + c.contacts === 0) return;
    const typed = h('input', {
      class: 'a-input',
      id: 'cust-test-confirm',
      autocomplete: 'off',
      maxlength: 12,
    });
    const go = /** @type {HTMLButtonElement} */ (
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--danger',
          disabled: true,
          onclick: async () => {
            go.disabled = true;
            const done = await d.api('/customers/test-records/delete', { confirm: value(typed) });
            if (done.status === 401) return d.signedOut();
            if (done.status !== 200) {
              go.disabled = false;
              return say(
                t(done.data?.error === 'confirm_mismatch' ? 'mismatch' : 'error'),
                'error',
              );
            }
            testBox.hidden = true;
            await search(false);
            say(t('testDone', { n: done.data.customers, o: done.data.ordersAnonymised }), 'ok');
          },
        },
        t('testBtn').replace('…', ''),
      )
    );
    typed.addEventListener('input', () => {
      go.disabled = value(typed).trim() !== 'SUPPRIMER';
    });
    const confirmBox = h(
      'div',
      { class: 'a-stack', hidden: true },
      h('p', { class: 'a-error' }, t('testWarn')),
      h('label', { class: 'a-label', for: 'cust-test-confirm' }, t('testConfirm'), typed),
      go,
    );
    testBox.append(
      h('h2', { class: 'a-subtitle' }, t('testTitle')),
      h('p', { class: 'a-hist' }, t('testText', { n: c.customers, m: c.mixed, o: c.contacts })),
      h(
        'button',
        {
          type: 'button',
          class: 'a-btn a-btn--danger',
          onclick: (/** @type {Event} */ e) => {
            confirmBox.hidden = false;
            /** @type {HTMLElement} */ (e.currentTarget).hidden = true;
            typed.focus();
          },
        },
        t('testBtn'),
      ),
      confirmBox,
    );
    testBox.hidden = false;
  });
  body.replaceChildren(top, message, results);
  search(false);
}
