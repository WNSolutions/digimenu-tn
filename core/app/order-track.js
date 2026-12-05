// @ts-check
/**
 * "Ma commande": the phone follows its last order (issue #26, US-44) on a live waiting screen
 * (D-073). A chip under the venue's header shows the order's number and status, with a small
 * pulse while it moves; tapping it opens the waiting screen: an animation for where the order
 * is (sent, being prepared, ready, served), the four steps, the time staff said it would be
 * ready, and the modules' blocks for it (`orderStatus.block`, e.g. the Google review
 * invitation once served, the same for every customer). Right after a send from the menu, the
 * waiting screen opens by itself, with the modules' blocks for the order just sent.
 *
 * Live: the phone opens one connection through the café hub (`/api/orders/live`) and hears each
 * change as staff make it; it closes once the order is served, refused or cancelled. When the
 * page comes back into view it asks once and reconnects. Where there is no live line (the local
 * server, or a network that refuses it), it checks every 30 seconds while the page is seen, for
 * the first hour (order-store.js); after that "Actualiser". Status also comes from
 * `GET /api/orders/status` (no cookie).
 *
 * Loaded only when the phone has an order to follow, as its own file (the core stays within
 * its 20 KB budget). It imports nothing from the core: the page hands it the core's own
 * functions (`kit`), so the release build never splits shared code into an extra file.
 */
import fr from '../i18n/order/fr.json' with { type: 'json' };
import en from '../i18n/order/en.json' with { type: 'json' };

/** @typedef {import('./context.js').Ctx} Ctx */
/** @typedef {import('./order-store.js').Tracked} Tracked */

/** The texts of "Ma commande", per language (same keys in each, French fallback). */
export const ORDER_TEXT = /** @type {Record<string, Record<string, string>>} */ ({ fr, en });

/**
 * What the page hands over: the core's own functions, so nothing is loaded twice.
 * @typedef {object} OrderKit
 * @property {typeof import('./dom.js').h} h
 * @property {typeof import('./dom.js').bdi} bdi
 * @property {typeof import('./sheet.js').openSheet} openSheet
 * @property {typeof import('./blocks.js').renderBlocks} renderBlocks
 * @property {typeof import('../hours.js').formatClock} formatClock
 * @property {typeof import('../i18n.js').translator} translator
 * @property {Pick<typeof import('./order-store.js'), 'saveTracked' | 'nextCheck' | 'FINAL' | 'KNOWN' | 'KEEP_MS'>} store
 */

/** A check asked by a tap right after another one waits this long. */
const TAP_GAP_MS = 5_000;
/** The live line is kept open with a ping this often (the hub answers without waking up). */
const PING_MS = 45_000;
/** The four steps of an order, and where each status stands among them. */
export const STEPS = ['sent', 'accepted', 'ready', 'served'];
/** @type {Record<string, number>} */
const STEP_OF = { received: 0, handoff: 0, unconfirmed: 0, accepted: 1, ready: 2, served: 3 };

/**
 * Where an order stands among the four steps, or -1 when it stopped (refused, cancelled).
 * @param {string} status
 */
export function stepOf(status) {
  return STEP_OF[status] ?? -1;
}

/**
 * What to say about the ready time: "ready around 13:45, in about 12 min", or "almost ready"
 * once the time has passed (never a reproach), or nothing.
 * @param {Tracked} t
 * @param {number} now
 * @returns {{ kind: 'at', at: number, minutes: number } | { kind: 'soon' } | null}
 */
export function readyNews(t, now) {
  if (t.status !== 'accepted' || !t.readyBy) return null;
  const at = Date.parse(t.readyBy);
  if (Number.isNaN(at)) return null;
  if (at <= now) return { kind: 'soon' };
  return { kind: 'at', at, minutes: Math.max(1, Math.round((at - now) / 60_000)) };
}

const NS = 'http://www.w3.org/2000/svg';

/**
 * The animation for where the order is: dots that wait, steam over a dish, a bell, a tick.
 * Drawn in the venue's colour; still for people who ask for less motion (menu.css).
 * @param {number} step
 */
function art(step) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', `dm-track-art dm-track-art--${STEPS[step] ?? 'stop'}`);
  svg.setAttribute('aria-hidden', 'true');
  /** @param {string} tag @param {Record<string, string>} attrs */
  const add = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  };
  add('circle', { cx: '32', cy: '32', r: '29', class: 'dm-track-ring' });
  // While staff have it: an arc that turns.
  if (step === 0 || step === 1)
    add('circle', { cx: '32', cy: '32', r: '29', class: 'dm-track-arc' });
  if (step === 0) {
    for (const [i, x] of ['20', '32', '44'].entries())
      add('circle', { cx: x, cy: '34', r: '4', class: `dm-track-dot dm-track-dot--${i}` });
  } else if (step === 1) {
    for (const [i, x] of ['24', '32', '40'].entries())
      add('path', {
        d: `M${x} 26c-3-3 3-5 0-9`,
        class: `dm-track-steam dm-track-steam--${i}`,
      });
    add('path', { d: 'M16 32h32a16 16 0 0 1-32 0z', class: 'dm-track-line' });
    add('path', { d: 'M22 50h20', class: 'dm-track-line' });
  } else if (step === 2) {
    const bell = add('g', { class: 'dm-track-bell' });
    for (const [tag, attrs] of /** @type {[string, Record<string, string>][]} */ ([
      ['path', { d: 'M20 42h24l-3-5V29a9 9 0 0 0-18 0v8z', class: 'dm-track-line' }],
      ['path', { d: 'M29 46a3 3 0 0 0 6 0', class: 'dm-track-line' }],
      ['path', { d: 'M32 17v3', class: 'dm-track-line' }],
    ])) {
      const el = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      bell.append(el);
    }
  } else if (step === 3) {
    add('path', { d: 'M21 33l8 8 14-16', class: 'dm-track-line dm-track-tick' });
  } else {
    add('path', { d: 'M24 24l16 16M40 24L24 40', class: 'dm-track-line' });
  }
  return svg;
}

/**
 * Follows an order: shows the chip in `slot`, hears its changes as above.
 * @param {Ctx} ctx
 * @param {HTMLElement} slot   where the chip goes (under the venue's header)
 * @param {Tracked} tracked
 * @param {{ open?: boolean, extra?: Node[], opened?: () => void } | undefined} opts   `open`: show the waiting screen
 *   now (just sent), with `extra` under it
 * @param {OrderKit} kit
 * @param {{ storage?: Storage | null, fetch?: typeof fetch, now?: () => number,
 *   socket?: ((url: string) => WebSocket) | null }} [io]
 */
export function followOrder(ctx, slot, tracked, opts, kit, io = {}) {
  const { h, bdi, openSheet, renderBlocks, formatClock } = kit;
  const { saveTracked, nextCheck, FINAL, KNOWN, KEEP_MS } = kit.store;
  /** Why staff may refuse an order (#15); the server sends one of these or nothing. */
  const REASONS = ['sold_out', 'kitchen_closed', 'duplicate', 'other'];
  /** The order texts in the page's language; the core's own for the sheet's buttons. */
  const t = kit.translator(ORDER_TEXT[ctx.lang] ?? fr, fr);
  const storage = io.storage === undefined ? (ctx.storage ?? null) : io.storage;
  const doFetch = io.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const clock = io.now ?? (() => Date.now());
  const makeSocket =
    io.socket === undefined
      ? typeof WebSocket === 'function'
        ? (/** @type {string} */ url) => new WebSocket(url)
        : null
      : io.socket;
  const cafe = ctx.boot.cafe.slug;
  const zone = ctx.boot.cafe.timeZone;
  let current = tracked;
  /** @type {(() => void)[]} */
  const listeners = [];
  let timer = 0;
  let expiry = 0;
  let stopped = false;
  let asking = false;
  let lastTap = 0;

  // ---- The live line (D-073) -------------------------------------------------------------------
  /** @type {WebSocket | null} */
  let socket = null;
  let live = false;
  /** Whether the line ever opened here: if never, after two tries, this place has none. */
  let everLive = false;
  let failures = 0;
  let retry = 0;
  let ping = 0;

  function connect() {
    clearTimeout(retry);
    if (stopped || socket || !makeSocket || document.hidden) return;
    if (!everLive && failures >= 2) return;
    const url = new URL(
      `/api/orders/live?cafe=${encodeURIComponent(cafe)}&key=${encodeURIComponent(current.key)}`,
      location.href,
    );
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    let opened = false;
    try {
      socket = makeSocket(url.href);
    } catch {
      socket = null;
      failures += 1;
      return;
    }
    const line = socket;
    line.onopen = () => {
      opened = true;
      everLive = true;
      live = true;
      failures = 0;
      clearTimeout(timer);
      ping = window.setInterval(() => {
        try {
          line.send('ping');
        } catch {
          /* closing: it reconnects */
        }
      }, PING_MS);
      changed();
      ask(); // anything missed while connecting
    };
    line.onmessage = (e) => {
      if (e.data === 'pong') return;
      try {
        apply(JSON.parse(String(e.data)));
      } catch {
        /* not ours */
      }
    };
    line.onclose = () => {
      clearInterval(ping);
      if (socket === line) socket = null;
      live = false;
      if (!opened) failures += 1;
      if (stopped) return;
      changed();
      plan(); // checks now and then until the line is back
      if (!document.hidden && (everLive || failures < 2))
        retry = window.setTimeout(connect, Math.min(30_000, 2_000 * 2 ** Math.min(failures, 4)));
    };
  }

  function hangUp() {
    clearTimeout(retry);
    clearInterval(ping);
    const line = socket;
    socket = null;
    live = false;
    try {
      line?.close();
    } catch {
      /* already closed */
    }
  }

  // ---- The chip under the header ---------------------------------------------------------------
  const chip = () =>
    h(
      'button',
      {
        type: 'button',
        class: `dm-orderchip dm-orderchip--${current.status}`,
        'aria-haspopup': 'dialog',
        onclick: () => {
          open();
          if (!FINAL.includes(current.status)) ask(true);
        },
      },
      FINAL.includes(current.status) ? null : h('span', { class: 'dm-orderchip-pulse' }),
      h('span', null, t('order.chip', { number: current.number })),
      h('span', { 'aria-hidden': 'true' }, '·'),
      h('strong', null, t(`order.s.${current.status}`)),
    );
  const draw = () => slot.replaceChildren(chip());
  function changed() {
    for (const fn of [...listeners]) fn();
  }

  function forget() {
    stop();
    clearTimeout(expiry);
    saveTracked(storage, cafe, null);
    slot.replaceChildren();
  }

  /**
   * What the server says about the order (an answer or a live message).
   * @param {any} data
   */
  function apply(data) {
    if (!data || stopped) return;
    const before = current.status;
    // The ready time is what the server says now: none once ready, served or refused.
    const rest = { ...current };
    delete rest.readyBy;
    current = {
      ...rest,
      checked: clock(),
      ...(typeof data.status === 'string' && KNOWN.includes(data.status)
        ? { status: data.status }
        : {}),
      ...(typeof data.reason === 'string' && REASONS.includes(data.reason)
        ? { reason: data.reason }
        : {}),
      ...(typeof data.readyBy === 'string' && !Number.isNaN(Date.parse(data.readyBy))
        ? { readyBy: data.readyBy }
        : {}),
      ...(Number.isInteger(data.rated) && data.rated >= 1 && data.rated <= 5
        ? { rated: data.rated }
        : {}),
    };
    saveTracked(storage, cafe, current);
    if (current.status !== before) {
      draw();
      ctx.announce(
        t('order.now', {
          number: current.number,
          status: t(`order.s.${current.status}`),
        }),
      );
      if (navigator.vibrate && ['ready', 'rejected'].includes(current.status))
        navigator.vibrate([120, 60, 120]);
      // Served: "Ma commande" opens once by itself to ask for a rating of the service (D-073),
      // or when a module has something to say then (e.g. the Google review invitation), unless
      // another sheet is open.
      if (
        current.status === 'served' &&
        (!current.rated || ctx.ext.hasOrderStatusBlocks()) &&
        !listeners.length &&
        !document.hidden &&
        !document.querySelector('dialog[open]')
      )
        open();
    }
    if (FINAL.includes(current.status)) stop();
    changed();
  }

  /**
   * Asks the server once.
   * @param {boolean} [tapped]  the customer asked ("Ma commande", "Actualiser")
   */
  async function ask(tapped = false) {
    if (stopped || asking) return;
    const now = clock();
    if (now - current.at > KEEP_MS) return forget();
    if (tapped) {
      if (now - lastTap < TAP_GAP_MS) return;
      lastTap = now;
    }
    asking = true;
    try {
      const res = await doFetch(
        `/api/orders/status?cafe=${encodeURIComponent(cafe)}&key=${encodeURIComponent(current.key)}`,
        { credentials: 'omit' },
      );
      if (res.status === 404) return forget();
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data) apply(data);
    } catch {
      /* offline: the customer can tap "Actualiser" */
    } finally {
      asking = false;
    }
  }

  /** Without the live line: the next check, if one is left (order-store.js). */
  function plan() {
    clearTimeout(timer);
    if (stopped || live) return;
    const wait = nextCheck(current, clock());
    if (wait === null) return;
    timer = window.setTimeout(async () => {
      if (document.hidden || live) return; // asked again when the page is seen
      await ask();
      plan();
    }, wait);
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    hangUp();
    document.removeEventListener('visibilitychange', onVisible);
  }
  async function onVisible() {
    if (document.hidden || stopped) return;
    await ask();
    connect();
    plan();
  }

  // ---- Rating the service (D-073) ---------------------------------------------------------------
  /**
   * Once served: 1 to 5 stars and an optional word for the team, sent once. Never tied to the
   * Google review invitation, which stays the same for everyone.
   */
  function rateBlock() {
    const box = h('section', { class: 'dm-rate', 'aria-labelledby': `dm-rate-${current.key}` });
    const thanks = () =>
      box.replaceChildren(
        h('p', { class: 'dm-rate-title', id: `dm-rate-${current.key}` }, t('rate.thanks')),
        h(
          'p',
          {
            class: 'dm-rate-stars',
            role: 'img',
            'aria-label': t('rate.stars', { n: String(current.rated) }),
          },
          '★'.repeat(current.rated ?? 0) + '☆'.repeat(5 - (current.rated ?? 0)),
        ),
      );
    if (current.rated) {
      thanks();
      return box;
    }
    let stars = 0;
    /** @type {HTMLInputElement[]} */
    const radios = [];
    const scale = h('div', { class: 'dm-rate-scale' });
    for (let n = 1; n <= 5; n++) {
      const radio = /** @type {HTMLInputElement} */ (
        h('input', {
          type: 'radio',
          name: `dm-rate-${current.key}`,
          value: String(n),
          class: 'dm-sr',
          onchange: () => {
            stars = n;
            for (const [i, r] of radios.entries())
              r.parentElement?.classList.toggle('is-on', i < n);
            note.hidden = true;
          },
        })
      );
      radios.push(radio);
      scale.append(
        h(
          'label',
          { class: 'dm-rate-star' },
          radio,
          h('span', { 'aria-hidden': 'true' }, '★'),
          h('span', { class: 'dm-sr' }, t('rate.stars', { n: String(n) })),
        ),
      );
    }
    const comment = /** @type {HTMLTextAreaElement} */ (
      h('textarea', {
        class: 'dm-textarea dm-rate-comment',
        maxlength: 500,
        rows: 2,
        'aria-label': t('rate.comment'),
        placeholder: t('rate.comment'),
      })
    );
    const note = h('p', { class: 'dm-rate-note', role: 'alert', hidden: true });
    const send = /** @type {HTMLButtonElement} */ (
      h(
        'button',
        {
          type: 'button',
          class: 'dm-prominent',
          onclick: async () => {
            if (!stars) {
              note.textContent = t('rate.pick');
              note.hidden = false;
              return;
            }
            send.disabled = true;
            try {
              const res = await doFetch('/api/orders/rating', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'omit',
                body: JSON.stringify({ cafe, key: current.key, stars, comment: comment.value }),
              });
              if (res.ok || res.status === 409) {
                const data = res.ok ? await res.json().catch(() => null) : null;
                current = { ...current, rated: Number(data?.rated) || stars };
                saveTracked(storage, cafe, current);
                ctx.announce(t('rate.thanks'));
                return thanks();
              }
              throw new Error(String(res.status));
            } catch {
              note.textContent = t('rate.error');
              note.hidden = false;
              send.disabled = false;
            }
          },
        },
        t('rate.send'),
      )
    );
    // A word for the team is asked only where a privacy notice is published (the server keeps
    // none otherwise): before that, the stars alone.
    comment.hidden = !ctx.boot.privacy;
    box.replaceChildren(
      h(
        'fieldset',
        { class: 'dm-rate-set' },
        h('legend', { class: 'dm-rate-title', id: `dm-rate-${current.key}` }, t('rate.title')),
        scale,
      ),
      comment,
      note,
      send,
    );
    return box;
  }

  // ---- The waiting screen ----------------------------------------------------------------------
  /**
   * The order's sheet: the animation and the steps, the ready time, "Actualiser" when not live,
   * and the modules' blocks for that status.
   * @param {{ extra?: Node[] }} [o]
   */
  function open(o = {}) {
    const body = h('div', { class: 'dm-order' });
    // Kept across redraws, so a rating being written is never wiped.
    const rating = rateBlock();
    let tick = 0;
    const fill = () => {
      const step = stepOf(current.status);
      const blocks = ctx.ext
        .orderStatusBlocks({
          status: current.status,
          number: current.number,
          orderKey: current.key,
          cafe: ctx.boot.cafe.name,
          lang: ctx.lang,
        })
        .map(({ key, blocks }) => {
          const holder = h('div', { class: 'dm-postorder' });
          /** @param {import('./extensions.js').Block[]} b */
          const paint = (b) =>
            holder.replaceChildren(...renderBlocks(ctx, b, { key, replace: paint }));
          paint(blocks);
          return holder;
        });
      const news = readyNews(current, clock());
      const steps =
        step < 0
          ? null
          : h(
              'ol',
              { class: 'dm-steps', 'aria-label': t('order.steps') },
              ...STEPS.map((s, i) =>
                h(
                  'li',
                  {
                    class: `dm-step${i < step ? ' is-done' : ''}${i === step ? ' is-now' : ''}`,
                    ...(i === step ? { 'aria-current': 'step' } : {}),
                  },
                  h('span', { class: 'dm-step-dot', 'aria-hidden': 'true' }),
                  h('span', { class: 'dm-step-label' }, t(`order.step.${s}`)),
                ),
              ),
            );
      // While staff can still change it: live, or "Actualiser" and when it was last checked.
      const refresh = FINAL.includes(current.status)
        ? []
        : live
          ? [
              h(
                'p',
                { class: 'dm-order-live' },
                h('span', { class: 'dm-orderchip-pulse' }),
                t('order.live'),
              ),
            ]
          : [
              h(
                'div',
                { class: 'dm-order-refresh' },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'dm-plain dm-plain--center',
                    onclick: (/** @type {Event} */ e) => {
                      const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
                      b.disabled = true;
                      ask(true).finally(() => (b.disabled = false));
                    },
                  },
                  t('order.refresh'),
                ),
                current.checked
                  ? h(
                      'p',
                      { class: 'dm-order-checked' },
                      t('order.checked', { time: formatClock(current.checked, zone) }),
                    )
                  : null,
              ),
            ];
      body.replaceChildren(
        h(
          'div',
          { class: `dm-done dm-track dm-track--${STEPS[step] ?? 'stop'}` },
          art(step),
          bdi(current.number, 'dm-ticket-number'),
          h('p', { class: 'dm-done-title' }, t(`order.s.${current.status}`)),
          news
            ? h(
                'p',
                { class: 'dm-track-time' },
                news.kind === 'at'
                  ? t('order.readyAt', {
                      time: formatClock(news.at, zone),
                      n: String(news.minutes),
                    })
                  : t('order.soon'),
              )
            : null,
          h('p', { class: 'dm-actions-note' }, t(`order.help.${current.status}`)),
          // Why staff refused it, when they said (#15); "other" adds nothing.
          current.status === 'rejected' && current.reason && current.reason !== 'other'
            ? h('p', { class: 'dm-actions-note' }, t(`order.reason.${current.reason}`))
            : null,
        ),
        ...(steps ? [steps] : []),
        ...refresh,
        ...(current.status === 'served' ? [rating] : []),
        ...blocks,
        ...(o.extra ?? []),
      );
    };
    fill();
    listeners.push(fill);
    // The ready time counts down while the sheet is open.
    tick = window.setInterval(fill, 30_000);
    openSheet({
      title: t('order.title'),
      content: body,
      closeLabel: ctx.t('sheet.close'),
      grabberLabels: [ctx.t('sheet.expand'), ctx.t('sheet.collapse')],
      lang: ctx.lang,
      onClose: () => {
        clearInterval(tick);
        const i = listeners.indexOf(fill);
        if (i >= 0) listeners.splice(i, 1);
      },
    });
  }

  draw();
  // Forgotten 3 hours after it was sent, even on a page left open.
  expiry = window.setTimeout(forget, Math.max(0, current.at + KEEP_MS - clock()));
  if (FINAL.includes(current.status)) stopped = true;
  else {
    document.addEventListener('visibilitychange', onVisible);
    connect();
    plan();
  }
  if (opts?.open) {
    open({ extra: opts.extra });
    opts.opened?.();
  }
  return {
    open,
    /** Stops following (the page redraws, or another order replaces this one). */
    stop: () => {
      stop();
      clearTimeout(expiry);
    },
    /** For tests and the page: what is followed now, and whether the live line is open. */
    current: () => current,
    live: () => live,
  };
}
