// @ts-check
/**
 * Checkout (overview, main flow 3): the customer's first name and phone, the short privacy
 * notice, an unticked marketing choice, then one button. The order is stored on the server
 * first; only then does the channel's next step appear (e.g. "Ouvrir WhatsApp" with the order
 * number, D-063). Nothing is sent later behind the customer's back: a failure says so and
 * offers "Montrer au serveur".
 *
 * Its own file, loaded when the customer taps the channel's button (the list sheet starts
 * loading it when it opens): outside the core's 20 KB budget (#29). It imports nothing; the
 * core passes what it needs (`kit`), so no code is shared between files.
 */

/** @typedef {import('./context.js').Ctx} Ctx */
/** @typedef {import('./extensions.js').ListAction & { key: string }} Channel */
/**
 * @typedef {object} CheckoutKit
 * @property {typeof import('./dom.js').h} h
 * @property {typeof import('./dom.js').icon} icon
 * @property {typeof import('./dom.js').bdi} bdi
 * @property {typeof import('./sheet.js').openSheet} openSheet
 * @property {(ctx: Ctx) => void} openWaiter
 * @property {typeof import('../list.js').emptyList} emptyList
 * @property {typeof import('./blocks.js').renderBlocks} renderBlocks
 * @property {typeof import('./order-store.js').saveTracked} saveTracked
 */

const DETAILS_KEY = 'dm:details';

/** @param {number} [bytes] */
function randomKey(bytes = 18) {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** Name and phone typed before, kept only on this phone (ADR-0010: pre-fill from the browser). */
function savedDetails() {
  try {
    const raw = localStorage.getItem(DETAILS_KEY);
    const d = raw ? JSON.parse(raw) : null;
    return { firstName: String(d?.firstName ?? ''), phone: String(d?.phone ?? '') };
  } catch {
    return { firstName: '', phone: '' };
  }
}

/** @param {{ firstName: string, phone: string }} d */
function saveDetails(d) {
  try {
    localStorage.setItem(DETAILS_KEY, JSON.stringify(d));
  } catch {
    /* storage blocked: the customer types it again next time */
  }
}

/** Server error codes → text keys. */
const ERRORS = /** @type {Record<string, string>} */ ({
  unavailable: 'checkout.err.unavailable',
  table_code: 'checkout.err.table',
  closed: 'checkout.err.closed',
  paused: 'checkout.err.closed',
  customer_details: 'checkout.err.details',
  notice_changed: 'checkout.err.notice',
  too_many_orders: 'checkout.err.busy',
  too_many_codes: 'checkout.err.tries',
  ordering_off: 'checkout.err.off',
  ordering_paused: 'checkout.err.paused',
  module: 'checkout.err.module',
});

/**
 * @param {Ctx} ctx
 * @param {Channel} channel
 * @param {CheckoutKit} kit
 */
export function openCheckout(ctx, channel, kit) {
  const { h, icon, bdi, openSheet, openWaiter, emptyList, renderBlocks, saveTracked } = kit;
  const { t } = ctx;
  const boot = ctx.boot;
  const type = boot.table?.valid ? 'dine_in' : 'takeaway';
  const accepted = boot.ordering?.types?.[type]?.includes(channel.key) ?? false;
  const checked = ctx.check();
  // "none" (dine-in only): no name, no phone and no consent are asked, and none is sent.
  const noDetails = type === 'dine_in' && boot.ordering?.dineInDetails === 'none';
  const required =
    !noDetails && (type === 'takeaway' || boot.ordering?.dineInDetails !== 'optional');
  const clientKey = randomKey();
  const before = savedDetails();
  const privacy = boot.privacy;

  const content = h('div', { class: 'dm-checkout' });
  const actions = h('div', { class: 'dm-actions-stack' });
  const sheet = openSheet({
    title: t('checkout.title'),
    content,
    actions,
    size: 'large',
    closeLabel: t('sheet.close'),
    grabberLabels: [t('sheet.expand'), t('sheet.collapse')],
    lang: ctx.lang,
  });

  const where = h(
    'p',
    { class: 'dm-where' },
    type === 'dine_in' ? icon('utensils', 'dm-icon--text') : null,
    type === 'dine_in'
      ? t('checkout.where', {
          table: String(boot.table?.label ?? ''),
          total: ctx.price(checked.total),
        })
      : t('checkout.whereTakeaway', { total: ctx.price(checked.total) }),
  );
  const error = h('p', { class: 'dm-checkout-error', role: 'alert', hidden: true });

  if (!accepted || !privacy) {
    content.replaceChildren(
      where,
      h('p', { class: 'dm-checkout-error', role: 'alert' }, t('checkout.err.off')),
    );
    actions.replaceChildren(
      h(
        'button',
        { type: 'button', class: 'dm-prominent', onclick: () => openWaiter(ctx) },
        t('list.showWaiter'),
      ),
    );
    return sheet;
  }

  const optional = required ? '' : ` (${t('checkout.optional')})`;
  const firstName = h('input', {
    class: 'dm-input',
    id: 'co-first',
    name: 'given-name',
    autocomplete: 'given-name',
    maxlength: 40,
    required,
  });
  firstName.value = before.firstName;
  const phone = h('input', {
    class: 'dm-input',
    id: 'co-phone',
    name: 'tel',
    type: 'tel',
    inputmode: 'tel',
    autocomplete: 'tel',
    maxlength: 20,
    placeholder: t('checkout.phoneHint'),
    required,
  });
  phone.value = before.phone;
  const marketing = h('input', { type: 'checkbox', id: 'co-marketing' });
  // The notice's texts, in the customer's language, naming this café where they say {cafe}.
  const cafeName = ctx.pick(boot.cafe.name).text;
  const pick = (/** @type {Record<string, string> | undefined} */ text) =>
    ctx
      .pick(/** @type {import('../i18n.js').LocalizedText | undefined} */ (text))
      .text.replaceAll('{cafe}', cafeName);
  const fullNotice = h('p', { class: 'dm-notice-full', hidden: true }, pick(privacy.full));

  /** @type {Node[]} */
  const fields = noDetails
    ? [where]
    : [
        where,
        h(
          'div',
          { class: 'dm-field' },
          h(
            'label',
            { class: 'dm-field-label', for: 'co-first' },
            t('checkout.firstName') + optional,
          ),
          firstName,
        ),
        h(
          'div',
          { class: 'dm-field' },
          h('label', { class: 'dm-field-label', for: 'co-phone' }, t('checkout.phone') + optional),
          phone,
        ),
      ];
  if (privacy.optIn?.marketing && !noDetails) {
    fields.push(
      h(
        'label',
        { class: 'dm-check', for: 'co-marketing' },
        marketing,
        h('span', null, pick(privacy.optIn.marketing)),
      ),
    );
  }
  // Modules' checkout fields (checkout.fields): a consent shows the notice's own text, unticked.
  const purposes = Object.keys(privacy.optIn ?? {}).filter((p) => p !== 'marketing');
  const extra = ctx.ext.checkoutFields(
    { type, lang: ctx.lang, table: type === 'dine_in' ? (boot.table?.label ?? null) : null },
    purposes,
  );
  /** @type {Map<string, HTMLInputElement>} */
  const moduleConsents = new Map();
  /** A module's choices (#29): one answer each, sent in its input under the field's name. */
  /** @type {{ key: string, name: string, required: boolean, radios: HTMLInputElement[] }[]} */
  const choices = [];
  for (const c of extra) {
    for (const f of c.fields) {
      if (f.kind === 'info') {
        fields.push(h('p', { class: 'dm-checkout-info' }, f.text));
        continue;
      }
      if (f.kind === 'choice') {
        const group = `co-${c.key}-${f.name}`;
        const radios = f.options.map(
          (o, i) =>
            /** @type {HTMLInputElement} */ (
              h('input', { type: 'radio', name: group, id: `${group}-${i}`, value: o.value })
            ),
        );
        choices.push({ key: c.key, name: f.name, required: f.required === true, radios });
        fields.push(
          h(
            'fieldset',
            { class: 'dm-field dm-choice' },
            h(
              'legend',
              { class: 'dm-field-label' },
              f.legend + (f.required ? '' : ` (${t('checkout.optional')})`),
            ),
            ...f.options.map((o, i) =>
              h(
                'label',
                { class: 'dm-check', for: `${group}-${i}` },
                radios[i],
                h('span', null, o.label),
              ),
            ),
          ),
        );
        continue;
      }
      // A consent needs a phone number: never asked when the order carries no details.
      if (noDetails || moduleConsents.has(f.purpose)) continue;
      const id = `co-${f.purpose}`;
      const box = h('input', { type: 'checkbox', id });
      moduleConsents.set(f.purpose, box);
      fields.push(
        h(
          'label',
          { class: 'dm-check', for: id },
          box,
          h(
            'span',
            null,
            pick(privacy.optIn?.[f.purpose]),
            f.note ? h('span', { class: 'dm-check-note' }, f.note) : null,
          ),
        ),
      );
    }
  }
  const moduleInputs = Object.fromEntries(
    extra.filter((c) => c.input !== undefined).map((c) => [c.key, c.input]),
  );
  // The privacy notice explains what is kept about the customer: nothing is, with "none".
  if (noDetails) fields.push(error);
  else
    fields.push(
      h('p', { class: 'dm-notice' }, pick(privacy.short)),
      h(
        'button',
        {
          type: 'button',
          class: 'dm-plain',
          'aria-expanded': 'false',
          onclick: (/** @type {Event} */ e) => {
            fullNotice.hidden = !fullNotice.hidden;
            /** @type {HTMLElement} */ (e.currentTarget).setAttribute(
              'aria-expanded',
              String(!fullNotice.hidden),
            );
          },
        },
        t('checkout.noticeMore'),
      ),
      fullNotice,
      error,
    );
  content.replaceChildren(...fields);

  const send = h(
    'button',
    { type: 'button', class: 'dm-prominent', onclick: submit },
    t('checkout.send'),
    ' · ',
    bdi(ctx.price(checked.total)),
  );
  actions.replaceChildren(send);

  /** @param {string} key */
  function fail(key) {
    error.textContent = t(key);
    error.hidden = false;
    send.disabled = false;
    send.replaceChildren(t('checkout.send'), ' · ', bdi(ctx.price(checked.total)));
    actions.replaceChildren(
      send,
      h(
        'button',
        { type: 'button', class: 'dm-plain dm-plain--center', onclick: () => openWaiter(ctx) },
        t('list.showWaiter'),
      ),
    );
  }

  async function submit() {
    if (send.disabled) return;
    const details = noDetails
      ? { firstName: '', phone: '' }
      : { firstName: firstName.value.trim(), phone: phone.value.trim() };
    if (required && (!details.firstName || !details.phone)) return fail('checkout.err.details');
    for (const c of choices) {
      const value = c.radios.find((r) => r.checked)?.value;
      if (!value && c.required) return fail('checkout.err.choice');
      const own = /** @type {Record<string, unknown>} */ (
        moduleInputs[c.key] && typeof moduleInputs[c.key] === 'object' ? moduleInputs[c.key] : {}
      );
      moduleInputs[c.key] = { ...own, ...(value ? { [c.name]: value } : {}) };
    }
    send.disabled = true;
    send.replaceChildren(t('checkout.sending'));
    error.hidden = true;
    const lines = checked.lines
      .filter((c) => c.status === 'ok' || c.status === 'price_changed')
      .map((c) => ({
        variantId: c.line.variantId,
        qty: c.line.qty,
        ...(c.line.note ? { note: c.line.note } : {}),
      }));
    /** @type {Response} */
    let response;
    try {
      response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          cafe: boot.cafe.slug,
          clientKey,
          type,
          channel: channel.key,
          ...(type === 'dine_in' ? { table: boot.table?.label, code: boot.table?.code } : {}),
          lines,
          note: ctx.list.note,
          lang: ctx.lang,
          ...(details.firstName || details.phone ? { customer: details } : {}),
          consents: {
            orderUpdates: true,
            marketing: marketing.checked,
            ...Object.fromEntries(
              [...moduleConsents].filter(([, box]) => box.checked).map(([p]) => [p, true]),
            ),
          },
          noticeVersion: privacy?.version,
          ...(Object.keys(moduleInputs).length ? { modules: moduleInputs } : {}),
        }),
      });
    } catch {
      return fail('checkout.err.network');
    }
    /** @type {any} */
    const out = await response.json().catch(() => ({}));
    if (!response.ok) return fail(ERRORS[out?.error] ?? 'checkout.err.network');

    if (details.firstName || details.phone) saveDetails(details);
    ctx.setList(emptyList());
    const next = channel.complete?.(out);
    ctx.announce(t('checkout.saved', { number: out.number }));
    // Modules' blocks under the number (postOrder.block), from their own server answer.
    const after = ctx.ext.postOrderBlocks(out, ctx.lang).map(({ key, blocks }) => {
      const holder = h('div', { class: 'dm-postorder' });
      /** @param {import('./extensions.js').Block[]} b */
      const draw = (b) => holder.replaceChildren(...renderBlocks(ctx, b, { key, replace: draw }));
      draw(blocks);
      return holder;
    });
    // "Ma commande": follow this order's status on the menu page (order-track.js). Sent
    // straight to staff, the live waiting screen replaces this sheet as soon as it has loaded,
    // with the modules' blocks under it (D-073); until then, and with a next step to take
    // (WhatsApp), this one shows the number.
    if (typeof out.number === 'string') {
      const tracked = {
        key: clientKey,
        number: out.number,
        at: Date.now(),
        status: typeof out.status === 'string' ? out.status : 'received',
      };
      saveTracked(ctx.storage ?? null, boot.cafe.slug, tracked);
      // Once the waiting screen is up, this sheet under it is closed: one screen to leave.
      ctx.trackOrder?.(
        tracked,
        next ? {} : { open: true, extra: after, opened: () => sheet.close() },
      );
    }
    content.replaceChildren(
      h(
        'div',
        { class: 'dm-done' },
        h('p', { class: 'dm-done-title' }, t('checkout.savedTitle')),
        bdi(out.number, 'dm-ticket-number'),
        next?.note ? h('p', { class: 'dm-actions-note' }, next.note) : null,
      ),
      ...after,
    );
    actions.replaceChildren(
      next
        ? h(
            'a',
            {
              class: 'dm-prominent',
              href: next.href,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            channel.icon ? icon(channel.icon) : null,
            next.label,
          )
        : h(
            'button',
            { type: 'button', class: 'dm-prominent', onclick: () => sheet.close() },
            t('list.backToMenu'),
          ),
    );
  }

  return sheet;
}
