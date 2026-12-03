// @ts-check
/**
 * The staff app: sign-in (password stretched here, ADR-0006), the orders screen with "Reçue"
 * for WhatsApp orders (#45), the menu editor for prices and sold-out (#11), and a tab for each
 * switched-on module that has a staff panel (staff.panel, e.g. Fidélité).
 * Plain DOM, text set with textContent only.
 */
import { formatPrice } from '../../core/money.js';
import { STAFF_MODULES } from './staff-modules.js';
import { staffTexts } from './staff-api.js';
import { scanQr } from './scanner.js';
import { customersView, CUSTOMER_TEXT } from './customers.js';
import { noticeView, NOTICE_TEXT } from './notice.js';
import { teamView, accountView, TEAM_TEXT } from './team.js';
import { visitsView, VISITS_TEXT } from './visits.js';
import { salesView, SALES_TEXT } from './sales.js';
import { overviewView, OVERVIEW_TEXT } from './overview.js';
import { modulesView, noticeBar, MODULES_TEXT } from './modules.js';
import { infoView, INFO_TEXT } from './info.js';
import { menuView } from './menu.js';
import { tablesView, TABLES_TEXT } from './tables.js';
import { connectLive } from './live.js';
import { LATE_TEXT, lateOrders, due } from './late.js';
import { ratingsView, RATINGS_TEXT, starLine } from './ratings.js';
import { venuesView, VENUES_TEXT } from './venues.js';

const API = '/admin/api';
/** Without the café hub (or while it reconnects): check every 10 s. With it: every minute. */
const POLL_MS = 10_000;
const SAFETY_POLL_MS = 60_000;
/** While an order waits for someone to take it, the alert repeats this often (#16: ≤ 60 s). */
const ALERT_MS = 30_000;
/** Late orders are looked for this often (D-073); off the Orders tab without the live line,
 * the list is fetched again at most this often. */
const LATE_TICK_MS = 15_000;
const LATE_FETCH_MS = 30_000;
/** The ready times offered when accepting an order, in minutes (D-073), with the venue's own. */
const READY_CHOICES = [10, 15, 20, 30];

/** @type {Record<string, Record<string, string>>} */
const TEXT = {
  fr: {
    signIn: 'Connexion',
    username: "Nom d'utilisateur",
    password: 'Mot de passe',
    remember: 'Se souvenir de cet appareil',
    signInBtn: 'Se connecter',
    firstTime: 'Première connexion ou code reçu',
    code: 'Code reçu',
    newPassword: 'Nouveau mot de passe (10 caractères au moins)',
    confirm: 'Confirmer le mot de passe',
    setBtn: 'Choisir mon mot de passe',
    back: 'Retour',
    wrong: "Nom d'utilisateur ou mot de passe incorrect.",
    wrongCode: 'Code incorrect ou expiré. Demandez un nouveau code.',
    wait: 'Trop d’essais. Réessayez dans quelques minutes.',
    mismatch: 'Les deux mots de passe ne sont pas identiques.',
    short: '10 caractères au moins.',
    working: 'Vérification…',
    orders: 'Commandes',
    menu: 'Carte',
    signOut: 'Se déconnecter',
    sound: 'Commencer le service',
    soundOn: 'Service en cours',
    shiftHelp:
      'Touchez « Commencer le service » : le son est activé, un essai sonne et l’écran reste allumé.',
    awakeTip:
      'Cet appareil ne peut pas rester allumé tout seul : réglez la mise en veille de l’écran sur 30 minutes ou « Jamais » (Réglages › Affichage), et branchez-le.',
    waiting1: '1 commande attend quelqu’un.',
    waitingN: '{n} commandes attendent quelqu’un.',
    by: 'par {n}',
    live: 'En direct',
    reconnecting: 'Reconnexion…',
    none: "Pas encore de commande aujourd'hui.",
    table: 'Table {t}',
    takeaway: 'À emporter',
    whatsapp: 'WhatsApp',
    received: 'Reçue',
    notReceived: 'Pas reçue',
    accept: 'Accepter',
    reject: 'Refuser',
    rejectWhy: 'Pourquoi refuser ?',
    r_sold_out: 'Article épuisé',
    r_kitchen_closed: 'Cuisine fermée',
    r_duplicate: 'Commande en double',
    r_other: 'Autre raison',
    cancel: 'Annuler',
    ready: 'Prête',
    served: 'Servie',
    st_received: 'Nouvelle',
    st_handoff: 'WhatsApp · à confirmer',
    st_accepted: 'Acceptée',
    st_ready: 'Prête',
    st_served: 'Servie',
    st_rejected: 'Refusée',
    st_unconfirmed: 'Pas reçue',
    total: 'Total',
    save: 'Enregistrer',
    offline: 'Connexion perdue. Nouvel essai…',
    noAccess: "Ce compte n'a accès à aucun établissement.",
    cafe: 'Établissement',
    error: 'Une erreur est survenue. Réessayez.',
    scanTitle: 'Scanner un QR code',
    scanHint: 'Placez le QR code dans le cadre.',
    scanCancel: 'Annuler',
    scanDenied:
      "La caméra n'est pas disponible. Autorisez-la dans le navigateur, ou tapez le numéro.",
    staffArea: 'Espace équipe',
    tabs: 'Sections',
    pause: 'Mettre les commandes en pause',
    pauseAsk:
      'Les clients ne pourront plus envoyer de commande : ils montreront leur liste au serveur. Mettre en pause ?',
    paused: 'Commandes en pause depuis {time}. Les clients montrent leur liste au serveur.',
    resume: 'Reprendre les commandes',
  },
  en: {
    signIn: 'Sign in',
    username: 'Username',
    password: 'Password',
    remember: 'Remember this device',
    signInBtn: 'Sign in',
    firstTime: 'First sign-in or code received',
    code: 'Code received',
    newPassword: 'New password (at least 10 characters)',
    confirm: 'Confirm the password',
    setBtn: 'Set my password',
    back: 'Back',
    wrong: 'Wrong username or password.',
    wrongCode: 'Wrong or expired code. Ask for a new one.',
    wait: 'Too many tries. Try again in a few minutes.',
    mismatch: 'The two passwords are not the same.',
    short: 'At least 10 characters.',
    working: 'Checking…',
    orders: 'Orders',
    menu: 'Menu',
    signOut: 'Sign out',
    sound: 'Start the shift',
    soundOn: 'Shift running',
    shiftHelp: 'Tap “Start the shift”: the sound turns on, a test rings and the screen stays on.',
    awakeTip:
      'This device cannot stay on by itself: set the screen timeout to 30 minutes or “Never” (Settings › Display), and plug it in.',
    waiting1: '1 order is waiting for someone.',
    waitingN: '{n} orders are waiting for someone.',
    by: 'by {n}',
    live: 'Live',
    reconnecting: 'Reconnecting…',
    none: 'No orders yet today.',
    table: 'Table {t}',
    takeaway: 'Takeaway',
    whatsapp: 'WhatsApp',
    received: 'Received',
    notReceived: 'Not received',
    accept: 'Accept',
    reject: 'Refuse',
    rejectWhy: 'Why refuse?',
    r_sold_out: 'Item sold out',
    r_kitchen_closed: 'Kitchen closed',
    r_duplicate: 'Duplicate order',
    r_other: 'Other reason',
    cancel: 'Cancel',
    ready: 'Ready',
    served: 'Served',
    st_received: 'New',
    st_handoff: 'WhatsApp · to confirm',
    st_accepted: 'Accepted',
    st_ready: 'Ready',
    st_served: 'Served',
    st_rejected: 'Refused',
    st_unconfirmed: 'Not received',
    total: 'Total',
    save: 'Save',
    offline: 'Connection lost. Trying again…',
    noAccess: 'This account has access to no venue.',
    cafe: 'Venue',
    error: 'Something went wrong. Try again.',
    scanTitle: 'Scan a QR code',
    scanHint: 'Hold the QR code inside the frame.',
    scanCancel: 'Cancel',
    scanDenied: 'The camera is not available. Allow it in the browser, or type the number.',
    staffArea: 'Staff area',
    tabs: 'Sections',
    pause: 'Pause orders',
    pauseAsk:
      'Customers will no longer be able to send orders: they will show their list to the waiter. Pause?',
    paused: 'Orders paused since {time}. Customers show their list to the waiter.',
    resume: 'Resume orders',
  },
};
let lang = (navigator.language || 'fr').startsWith('en') ? 'en' : 'fr';
try {
  const saved = localStorage.getItem('dm:admin:lang');
  if (saved === 'fr' || saved === 'en') lang = saved;
} catch {
  /* private mode */
}
/** @param {string} key @param {Record<string, string | number>} [vars] */
const t = (key, vars = {}) =>
  (TEXT[lang][key] ?? TEXT.fr[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/**
 * @param {string} tag
 * @param {Record<string, any> | null} [attrs]
 * @param {...(Node | string | null | undefined | false)} children
 */
function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

const app = /** @type {HTMLElement} */ (document.getElementById('app'));
document.documentElement.lang = lang;

/**
 * @param {string} path
 * @param {any} [body]
 */
async function api(path, body) {
  const response = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    credentials: 'same-origin',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

const b64 = (/** @type {Uint8Array} */ b) => btoa(String.fromCharCode(...b));
const unb64 = (/** @type {string} */ s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The slow part of the password check, on this device (ADR-0006). */
async function stretch(
  /** @type {string} */ password,
  /** @type {string} */ salt,
  /** @type {number} */ iterations,
) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations },
    key,
    256,
  );
  return b64(new Uint8Array(bits));
}

/** @param {string} [className] */
function langSwitch(className = 'a-btn a-btn--link') {
  return h(
    'button',
    {
      type: 'button',
      class: className,
      lang: lang === 'fr' ? 'en' : 'fr',
      onclick: () => {
        try {
          localStorage.setItem('dm:admin:lang', lang === 'fr' ? 'en' : 'fr');
        } catch {
          /* ignore */
        }
        location.reload();
      },
    },
    lang === 'fr' ? 'English' : 'Français',
  );
}

/**
 * Sign-in and first-time screens wear the DigiMenu brand (D-068): emerald with the champagne
 * frame, the logo, and the form on an ivory card (platform/brand/brand.css).
 * @param {HTMLElement} card
 */
function brandScreen(card) {
  const heading = h('div', { class: 'b-heading' });
  heading.append(
    h('img', {
      class: 'b-logo b-logo--small',
      src: '/brand/digimenu-logo-reversed.svg',
      alt: 'DigiMenu by Why Not Solutions',
      width: 150,
      height: 111,
      // A build without the brand files shows the name in plain text.
      onerror: () => heading.replaceChildren(h('span', { class: 'b-wordmark' }, 'DigiMenu')),
    }),
  );
  return h(
    'main',
    { class: 'b-screen' },
    h(
      'div',
      { class: 'b-stage' },
      heading,
      h('p', { class: 'b-caps' }, t('staffArea')),
      card,
      langSwitch('b-lang'),
    ),
  );
}

/** The `--dm-cafe-*` tokens set for the café on screen, to clear them on a change. */
const lookProps = new Set();

/**
 * The staff app wears the look of the café on screen, like its menu (D-072): its colours, its
 * theme (page, cards, text, display font) and its logo. Signed out: the DigiMenu brand.
 * @param {{ look?: { accent?: Record<string, string>, theme?: { dark?: boolean, font?: string } } } | undefined} cafe
 */
function applyLook(cafe) {
  const root = document.documentElement;
  for (const prop of lookProps) root.style.removeProperty(prop);
  lookProps.clear();
  root.removeAttribute('data-a-cafe');
  root.removeAttribute('data-dm-theme');
  const accent = cafe?.look?.accent ?? {};
  for (const [prop, value] of Object.entries(accent)) {
    if (/^--dm-cafe-[a-z0-9-]+$/.test(prop) && /^#[0-9a-f]{6}$/i.test(String(value))) {
      root.style.setProperty(prop, value);
      lookProps.add(prop);
    }
  }
  if (!lookProps.has('--dm-cafe-accent')) return;
  root.setAttribute('data-a-cafe', '');
  const theme = cafe?.look?.theme;
  if (theme && lookProps.has('--dm-cafe-bg')) {
    root.setAttribute('data-dm-theme', theme.dark ? 'dark' : 'light');
    if (theme.font === 'mohave') {
      root.style.setProperty('--dm-cafe-font', '"DM Mohave", var(--dm-font)');
      lookProps.add('--dm-cafe-font');
    }
  }
}

function signInView() {
  applyLook(undefined);
  // Signed out: no live line, no alert, no late-order reminder.
  state.live?.close();
  state.live = null;
  state.liveCafe = '';
  setWaiting(0);
  clearInterval(state.ticker);
  state.ticker = 0;
  state.orders = [];
  state.late = [];
  state.rung.clear();
  const username = h('input', {
    class: 'a-input',
    id: 'u',
    autocomplete: 'username',
    autocapitalize: 'none',
    required: true,
  });
  const password = h('input', {
    class: 'a-input',
    id: 'p',
    type: 'password',
    autocomplete: 'current-password',
    required: true,
  });
  const remember = h('input', { type: 'checkbox', id: 'r' });
  const msg = h('p', { class: 'a-error', role: 'alert', hidden: true });
  const button = /** @type {HTMLButtonElement} */ (
    h('button', { type: 'submit', class: 'a-btn a-btn--main' }, t('signInBtn'))
  );
  const form = h(
    'form',
    { class: 'b-card a-stack' },
    h('h1', { class: 'b-card-title' }, t('signIn')),
    h('label', { class: 'a-label', for: 'u' }, t('username'), username),
    h('label', { class: 'a-label', for: 'p' }, t('password'), password),
    h('label', { class: 'a-check', for: 'r' }, remember, t('remember')),
    msg,
    button,
    h('button', { type: 'button', class: 'a-btn a-btn--link', onclick: setupView }, t('firstTime')),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.hidden = true;
    button.disabled = true;
    button.textContent = t('working');
    try {
      const user = /** @type {HTMLInputElement} */ (username).value.trim().toLowerCase();
      const salt = await api('/auth/salt', { username: user });
      if (salt.status !== 200) throw new Error(salt.data.error);
      const key = await stretch(
        /** @type {HTMLInputElement} */ (password).value,
        salt.data.salt,
        salt.data.iterations,
      );
      const res = await api('/auth/sign-in', {
        username: user,
        key,
        remember: /** @type {HTMLInputElement} */ (remember).checked,
      });
      if (res.status === 200) return start();
      msg.textContent = t(res.data.error === 'wait' ? 'wait' : 'wrong');
    } catch {
      msg.textContent = t('error');
    }
    msg.hidden = false;
    button.disabled = false;
    button.textContent = t('signInBtn');
  });
  app.replaceChildren(brandScreen(form));
}

function setupView() {
  const username = h('input', {
    class: 'a-input',
    id: 'su',
    autocomplete: 'username',
    autocapitalize: 'none',
    required: true,
  });
  const code = h('input', {
    class: 'a-input',
    id: 'sc',
    autocomplete: 'one-time-code',
    autocapitalize: 'characters',
    required: true,
  });
  const pw = h('input', {
    class: 'a-input',
    id: 'sp',
    type: 'password',
    autocomplete: 'new-password',
    required: true,
    minlength: 10,
  });
  const pw2 = h('input', {
    class: 'a-input',
    id: 'sp2',
    type: 'password',
    autocomplete: 'new-password',
    required: true,
    minlength: 10,
  });
  const msg = h('p', { class: 'a-error', role: 'alert', hidden: true });
  const button = /** @type {HTMLButtonElement} */ (
    h('button', { type: 'submit', class: 'a-btn a-btn--main' }, t('setBtn'))
  );
  const form = h(
    'form',
    { class: 'b-card a-stack' },
    h('h1', { class: 'b-card-title' }, t('firstTime')),
    h('label', { class: 'a-label', for: 'su' }, t('username'), username),
    h('label', { class: 'a-label', for: 'sc' }, t('code'), code),
    h('label', { class: 'a-label', for: 'sp' }, t('newPassword'), pw),
    h('label', { class: 'a-label', for: 'sp2' }, t('confirm'), pw2),
    msg,
    button,
    h('button', { type: 'button', class: 'a-btn a-btn--link', onclick: signInView }, t('back')),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = /** @type {HTMLInputElement} */ (pw).value;
    if (p1.length < 10) return show('short');
    if (p1 !== /** @type {HTMLInputElement} */ (pw2).value) return show('mismatch');
    button.disabled = true;
    button.textContent = t('working');
    try {
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      const iterations = 600_000;
      const key = await stretch(p1, salt, iterations);
      const res = await api('/auth/setup', {
        username: /** @type {HTMLInputElement} */ (username).value.trim().toLowerCase(),
        code: /** @type {HTMLInputElement} */ (code).value.trim().toUpperCase(),
        salt,
        iterations,
        key,
      });
      if (res.status === 200) return start();
      show(res.data.error === 'wrong_code' ? 'wrongCode' : 'error');
    } catch {
      show('error');
    }
    button.disabled = false;
    button.textContent = t('setBtn');
  });
  /** @param {string} key */
  function show(key) {
    msg.textContent = t(key);
    msg.hidden = false;
  }
  app.replaceChildren(brandScreen(form));
}

/**
 * @type {{ me: any, cafe: string, view: string, timer: number, known: Set<string>,
 *   audio: AudioContext | null, shift: boolean, awake: boolean | null, waiting: number,
 *   alert: number, live: import('./live.js').Live | null, liveCafe: string, panels: { key: string, label: string, render: (root: HTMLElement) => void }[],
 *   cards: import('./visits.js').ModuleCard[], notice: HTMLElement | null,
 *   orders: import('./late.js').StaffOrder[], ordersAt: number, prep: number,
 *   late: import('./late.js').Late[], rung: Map<string, number>, lateBar: HTMLElement | null,
 *   ticker: number,
 *   admin: boolean, cafes: { slug: string, name: any, role: string, look?: { accent?: Record<string, string>, logo?: string, theme?: { dark?: boolean, font?: string, logo?: string } } }[] }}
 *   view: 'orders', 'menu', 'team', 'overview' (Admin), 'visits', 'sales', 'modules', 'info', 'tables', 'account', 'customers', 'notice' (Admin) or 'm:<module>';
 *   cards: the switched-on modules' cards on "Visites"
 */
const state = {
  me: null,
  cafe: '',
  view: 'orders',
  timer: 0,
  known: new Set(),
  audio: null,
  shift: false,
  awake: null,
  waiting: 0,
  alert: 0,
  live: null,
  liveCafe: '',
  panels: [],
  cards: [],
  notice: null,
  admin: false,
  cafes: [],
  orders: [],
  ordersAt: 0,
  prep: 15,
  late: [],
  rung: new Map(),
  lateBar: null,
  ticker: 0,
};

/** The late-order texts in the staff app's language. */
const LT = (/** @type {string} */ key, /** @type {Record<string, string>} */ vars = {}) =>
  (LATE_TEXT[/** @type {'fr' | 'en'} */ (lang)][key] ?? LATE_TEXT.fr[key] ?? key).replace(
    /\{(\w+)\}/g,
    (_, k) => String(vars[k] ?? ''),
  );

/**
 * What a module's staff code receives for the café on screen.
 * @param {string} key
 * @param {import('./staff-api.js').StaffModule} mod
 * @param {string} role
 * @returns {import('./staff-api.js').StaffApi}
 */
function staffApi(key, mod, role) {
  return {
    key,
    lang: /** @type {'fr' | 'en'} */ (lang),
    t: staffTexts(mod.texts[/** @type {'fr' | 'en'} */ (lang)] ?? {}, mod.texts.fr),
    h,
    call: (route, body = {}) => api(`/m/${key}/${route}`, { ...body, cafe: state.cafe }),
    role,
    price: formatPrice,
    scan: () =>
      scanQr(h, {
        title: t('scanTitle'),
        hint: t('scanHint'),
        cancel: t('scanCancel'),
        denied: t('scanDenied'),
      }),
  };
}

/** The staff panels and "Visites" cards of the modules this café switched on. */
async function loadPanels() {
  state.cards = [];
  const res = await api(`/cafe?cafe=${encodeURIComponent(state.cafe)}`);
  if (res.status !== 200) return [];
  const panels = [];
  for (const key of res.data.modules ?? []) {
    const mod = Object.hasOwn(STAFF_MODULES, key) ? STAFF_MODULES[key] : null;
    if (!mod) continue;
    const modApi = staffApi(key, mod, res.data.role);
    if (mod.dashboard) {
      const dashboard = mod.dashboard;
      state.cards.push({
        key,
        card: (/** @type {Record<string, number>} */ counts) => dashboard(modApi, counts),
      });
    }
    if (!mod.panel) continue;
    try {
      const panel = mod.panel(modApi);
      if (panel) panels.push({ key, ...panel });
    } catch (err) {
      console.error(`module ${key}: staff panel failed`, err);
    }
  }
  return panels;
}

/** The venues this account works in (every venue for Admin), and whether it is Admin. */
async function reloadCafes() {
  const list = await api('/cafes');
  state.cafes = list.status === 200 ? list.data.cafes : [];
  state.admin = list.status === 200 && list.data.admin === true;
}

/**
 * An image sent as it is (the venues' logo and cover, D-073).
 * @param {string} path
 * @param {Blob} blob
 */
async function upload(path, blob) {
  const response = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': blob.type || 'application/octet-stream' },
    credentials: 'same-origin',
    body: blob,
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

async function start() {
  const me = await api('/auth/me');
  if (me.status !== 200) return signInView();
  state.me = me.data;
  // The cafés this account works in; Admin sees every café and the Clients tab.
  await reloadCafes();
  const fromUrl = new URLSearchParams(location.search).get('cafe');
  state.cafe = state.cafes.some((c) => c.slug === fromUrl)
    ? /** @type {string} */ (fromUrl)
    : (state.cafes[0]?.slug ?? '');
  if (!state.cafe) {
    app.replaceChildren(
      h('main', { class: 'a-wrap' }, h('p', { class: 'a-error' }, t('noAccess'))),
    );
    return;
  }
  state.panels = await loadPanels();
  render();
  // Admin is told what others changed in the cafés' modules (MOD-16), above any screen.
  // It stays above every screen until Admin taps "Vu".
  if (state.admin) {
    state.notice = await noticeBar({
      h,
      lang: /** @type {'fr' | 'en'} */ (lang),
      api,
      open: (slug) => goCafe(slug, 'modules'),
      seen: () => (state.notice = null),
    });
    if (state.notice) render();
  }
}

/**
 * "Commencer le service" (#16): unlocks sound (browsers need a tap), plays a test sound and
 * keeps the screen awake where the browser can; elsewhere the screen says how.
 */
async function startShift() {
  state.audio = state.audio ?? new AudioContext();
  try {
    await state.audio.resume();
  } catch {
    /* sound stays off until the next tap */
  }
  beep();
  state.shift = true;
  await keepAwake();
  await allowNotifications();
  render();
}

/**
 * Late-order reminders also come as phone notifications (D-073) once the person allows them,
 * through the staff app's service worker (Android needs one; a desktop browser shows them
 * directly). Asked when the shift starts, a tap the browser requires.
 */
async function allowNotifications() {
  try {
    if ('serviceWorker' in navigator)
      await navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' });
    if ('Notification' in window && Notification.permission === 'default')
      await Notification.requestPermission();
  } catch {
    /* refused or not offered: the banner, the sound and the vibration remain */
  }
}

/**
 * A phone notification for a late order, when the person allowed them and is not looking.
 * @param {string} title
 * @param {string} body
 * @param {string} tag
 */
async function notify(title, body, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = { body, tag, renotify: true, icon: '/brand/apple-touch-icon-180.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration('/admin/');
    if (reg) return await reg.showNotification(title, options);
    new Notification(title, options);
  } catch {
    /* not shown: the banner and the sound remain */
  }
}

/** Asks the browser to keep the screen on (released when the page is hidden: asked again). */
async function keepAwake() {
  if (!state.shift) return;
  const nav = /** @type {any} */ (navigator);
  try {
    if (nav.wakeLock) {
      await nav.wakeLock.request('screen');
      state.awake = true;
      return;
    }
  } catch {
    /* refused (battery saver) */
  }
  state.awake = false;
}

/** The live line to the café on screen: opened once per café, kept while signed in. */
function ensureLive() {
  if (!state.me || !state.cafe) return;
  if (state.live && state.liveCafe === state.cafe) return;
  state.live?.close();
  state.liveCafe = state.cafe;
  state.live = connectLive(state.cafe, {
    onEvent: () => {
      // Something changed at the café: fetch now, on any screen (alerts sound everywhere).
      if (state.view === 'orders') {
        clearTimeout(state.timer);
        const body = document.querySelector('main');
        if (body) ordersView(/** @type {HTMLElement} */ (body));
      } else checkWaiting();
    },
    onState: () => {
      const dot = document.querySelector('.a-live');
      if (dot) drawLive(/** @type {HTMLElement} */ (dot));
    },
  });
}

/** @param {HTMLElement} el */
function drawLive(el) {
  const on = Boolean(state.live?.connected());
  el.textContent = on ? t('live') : t('reconnecting');
  el.classList.toggle('is-on', on);
}

/** On another screen: how many orders wait, so the alert keeps sounding. */
async function checkWaiting() {
  const res = await api(`/orders?cafe=${encodeURIComponent(state.cafe)}`);
  if (res.status !== 200) return;
  const orders = /** @type {any[]} */ (res.data.orders);
  keepOrders(orders, res.data.prepMinutes);
  const fresh = orders.some((o) => !state.known.has(o.id) && state.known.size > 0);
  for (const o of orders) state.known.add(o.id);
  setWaiting(orders.filter((o) => WAITING.includes(o.status)).length);
  if (fresh) beep();
}

const WAITING = ['received', 'handoff'];

/**
 * While an order waits for someone to take it, the alert repeats; it stops on every device
 * as soon as one person takes it (their status reaches the others through the hub).
 * @param {number} n
 */
function setWaiting(n) {
  state.waiting = n;
  if (n && !state.alert) state.alert = window.setInterval(() => beep(), ALERT_MS);
  if (!n && state.alert) {
    clearInterval(state.alert);
    state.alert = 0;
  }
}

/** @param {number} [frequency] 880 Hz for a new order; lower for a late one */
function beep(frequency = 880) {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!state.audio) return;
  const o = state.audio.createOscillator();
  const g = state.audio.createGain();
  o.frequency.value = frequency;
  g.gain.value = 0.2;
  o.connect(g).connect(state.audio.destination);
  o.start();
  o.stop(state.audio.currentTime + 0.35);
}

/**
 * The venue's orders as last fetched, for the late-order reminders (D-073).
 * @param {any[]} orders
 * @param {unknown} prep
 */
function keepOrders(orders, prep) {
  state.orders = orders;
  state.ordersAt = Date.now();
  if (Number.isInteger(prep)) state.prep = Number(prep);
  checkLate();
}

/** Every 15 s while signed in: late orders ring and show on every screen (D-073). */
function tickLate() {
  if (!state.me || !state.cafe) return;
  // Off the Orders tab and without the live line, the list is fetched again now and then.
  if (
    state.view !== 'orders' &&
    !state.live?.connected() &&
    Date.now() - state.ordersAt >= LATE_FETCH_MS
  )
    return void checkWaiting();
  checkLate();
}

/** Rings for orders newly late (and every 5 minutes after), and redraws the banner. */
function checkLate() {
  const now = Date.now();
  state.late = lateOrders(state.orders, now, state.prep);
  const ring = due(state.late, state.rung, now);
  if (ring.length) {
    beep(520);
    window.setTimeout(() => beep(520), 450);
    if (document.hidden)
      for (const l of ring) notify(LT('notifyTitle'), lateLine(l), `late-${l.order.id}`);
  }
  drawLateBar();
  // The Orders tab marks the late cards (redrawn by its own refresh); the badge text is kept.
  for (const l of state.late) {
    const badge = document.querySelector(`[data-order="${l.order.id}"] .a-badge--late`);
    if (badge) badge.textContent = `${LT('late')} · ${LT('min', { n: String(l.minutes) })}`;
  }
}

/** "Commande A12 en retard de 6 min (table 5)". @param {import('./late.js').Late} l */
function lateLine(l) {
  const k = LT(`k_${l.kind}`, { n: String(l.minutes) });
  const where = l.order.table ? ` · ${LT('tableShort', { t: l.order.table })}` : '';
  return `${LT('banner1', { o: l.order.number, k })}${where}`;
}

/** The late-order banner under the top bar, on every screen. */
function drawLateBar() {
  const bar = state.lateBar;
  if (!bar) return;
  if (!state.late.length) {
    bar.replaceChildren();
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const first = state.late[0];
  bar.replaceChildren(
    h(
      'div',
      { class: 'a-card a-row a-spread a-late' },
      h(
        'strong',
        null,
        state.late.length === 1 ? lateLine(first) : LT('bannerN', { n: String(state.late.length) }),
      ),
      state.view === 'orders'
        ? null
        : h(
            'button',
            {
              type: 'button',
              class: 'a-btn a-btn--main',
              onclick: () => {
                state.view = 'orders';
                render();
              },
            },
            LT('see'),
          ),
    ),
  );
}

function topBar() {
  const tab = (/** @type {string} */ v, /** @type {string} */ label) =>
    h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(state.view === v),
        onclick: () => {
          state.view = v;
          render();
        },
      },
      label,
    );
  const sound = h(
    'button',
    {
      type: 'button',
      class: 'a-topbtn',
      'aria-pressed': String(state.shift),
      onclick: () => startShift(),
    },
    state.shift ? t('soundOn') : t('sound'),
  );
  const current = state.cafes.find((c) => c.slug === state.cafe);
  // The café's logo in its top bar (D-072): on a white plate unless its theme draws it bare on
  // the page colour; no logo, no mark.
  const logo = current?.look?.logo;
  const bare = current?.look?.theme?.logo === 'bare';
  const mark = h('span', { class: `a-mark a-mark--cafe${bare ? '' : ' a-mark--plate'}` });
  if (logo)
    mark.append(
      h('img', { src: logo, alt: '', width: 40, height: 40, onerror: () => mark.remove() }),
    );
  return h(
    'header',
    { class: 'a-top' },
    h(
      'div',
      { class: 'a-wrap a-bar' },
      h(
        'div',
        { class: 'a-brand' },
        logo ? mark : null,
        state.cafes.length > 1
          ? cafeSwitch()
          : h('span', { class: 'a-cafe' }, pick(current?.name) || state.cafe),
      ),
      h(
        'div',
        { class: 'a-actions' },
        sound,
        langSwitch('a-toplink'),
        h(
          'button',
          {
            type: 'button',
            class: 'a-toplink',
            'aria-pressed': String(state.view === 'account'),
            onclick: () => {
              state.view = 'account';
              render();
            },
          },
          TEAM_TEXT[/** @type {'fr' | 'en'} */ (lang)].account,
        ),
      ),
    ),
    h(
      'nav',
      { class: 'a-wrap a-tabs', 'aria-label': t('tabs') },
      state.admin ? tab('overview', OVERVIEW_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab) : null,
      state.admin ? tab('venues', VENUES_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab) : null,
      tab('orders', t('orders')),
      tab('menu', t('menu')),
      ...state.panels.map((p) => tab(`m:${p.key}`, p.label)),
      ['manager', 'admin'].includes(cafeRole())
        ? tab('sales', SALES_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('visits', VISITS_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'admin'].includes(cafeRole())
        ? tab('ratings', RATINGS_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'admin'].includes(cafeRole())
        ? tab('team', TEAM_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('info', INFO_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('tables', TABLES_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('modules', MODULES_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab)
        : null,
      state.admin ? tab('customers', CUSTOMER_TEXT[lang].tab) : null,
      state.admin ? tab('notice', NOTICE_TEXT[/** @type {'fr' | 'en'} */ (lang)].tab) : null,
    ),
  );
}

/** For people who work in more than one café (and Admin): which café is on screen. */
function cafeSwitch() {
  const select = /** @type {HTMLSelectElement} */ (
    h(
      'select',
      {
        class: 'a-input a-input--cafe',
        'aria-label': t('cafe'),
        onchange: () => goCafe(select.value),
      },
      ...state.cafes.map((c) =>
        h('option', { value: c.slug, selected: c.slug === state.cafe }, pick(c.name) || c.slug),
      ),
    )
  );
  return select;
}

/**
 * Shows another café, keeping the view when this role may use it there.
 * @param {string} slug
 * @param {string} [view]
 */
async function goCafe(slug, view) {
  state.cafe = slug;
  state.known = new Set();
  state.panels = await loadPanels();
  if (view) state.view = view;
  const manage = ['manager', 'maintainer', 'admin'].includes(cafeRole());
  if (
    (state.view.startsWith('m:') && !state.panels.some((p) => `m:${p.key}` === state.view)) ||
    (['team', 'sales'].includes(state.view) && !['manager', 'admin'].includes(cafeRole())) ||
    (state.view === 'overview' && !state.admin) ||
    (['visits', 'modules', 'info', 'tables'].includes(state.view) && !manage)
  )
    state.view = 'orders';
  render();
}

function render() {
  clearTimeout(state.timer);
  ensureLive();
  applyLook(state.cafes.find((c) => c.slug === state.cafe));
  const body = h('main', { class: 'a-wrap a-stack' });
  state.lateBar = h('div', { class: 'a-wrap a-latewrap', 'aria-live': 'assertive', hidden: true });
  app.replaceChildren(
    topBar(),
    state.lateBar,
    ...(state.notice ? [h('div', { class: 'a-wrap a-noticewrap' }, state.notice)] : []),
    body,
  );
  drawLateBar();
  if (!state.ticker) state.ticker = window.setInterval(tickLate, LATE_TICK_MS);
  const teamDeps = {
    h,
    lang: /** @type {'fr' | 'en'} */ (lang),
    api,
    cafe: state.cafe,
    role: cafeRole(),
    me: state.me,
    stretch,
    signedOut: signInView,
  };
  if (state.view === 'orders') ordersView(body);
  else if (state.view === 'menu') menuView(body, teamDeps);
  else if (state.view === 'account') accountView(body, teamDeps);
  else if (state.view === 'visits' && ['manager', 'maintainer', 'admin'].includes(cafeRole())) {
    visitsView(body, { ...teamDeps, admin: state.admin, cards: state.cards });
  } else if (state.view === 'overview' && state.admin) {
    overviewView(body, {
      h,
      lang: /** @type {'fr' | 'en'} */ (lang),
      api,
      openCafe: (slug) => goCafe(slug, 'orders'),
      signedOut: signInView,
    });
  } else if (state.view === 'sales' && ['manager', 'admin'].includes(cafeRole())) {
    salesView(body, { ...teamDeps, admin: state.admin, price: formatPrice });
  } else if (state.view === 'team' && ['manager', 'admin'].includes(cafeRole())) {
    teamView(body, teamDeps);
  } else if (state.view === 'modules' && ['manager', 'maintainer', 'admin'].includes(cafeRole())) {
    modulesView(body, teamDeps);
  } else if (state.view === 'info' && ['manager', 'maintainer', 'admin'].includes(cafeRole())) {
    infoView(body, teamDeps);
  } else if (state.view === 'tables' && ['manager', 'maintainer', 'admin'].includes(cafeRole())) {
    tablesView(body, teamDeps);
  } else if (state.view === 'ratings' && ['manager', 'admin'].includes(cafeRole())) {
    ratingsView(body, teamDeps);
  } else if (state.view === 'venues' && state.admin) {
    venuesView(body, {
      h,
      lang: /** @type {'fr' | 'en'} */ (lang),
      api,
      upload,
      open: (slug, view) => goCafe(slug, view),
      reload: reloadCafes,
      signedOut: signInView,
    });
  } else if (state.view === 'notice' && state.admin) {
    noticeView(body, {
      h,
      lang: /** @type {'fr' | 'en'} */ (lang),
      api,
      cafeName: state.cafes.find((c) => c.slug === state.cafe)?.name ?? {},
      signedOut: signInView,
    });
  } else if (state.view === 'customers' && state.admin) {
    customersView(body, {
      h,
      lang: /** @type {'fr' | 'en'} */ (lang),
      api,
      cafes: state.cafes,
      price: formatPrice,
      signedOut: signInView,
    });
  } else {
    const panel = state.panels.find((p) => `m:${p.key}` === state.view);
    try {
      panel?.render(body);
    } catch (err) {
      console.error(`module ${panel?.key}: staff panel failed`, err);
      body.replaceChildren(h('p', { class: 'a-error' }, t('error')));
    }
  }
}

/** The signed-in role in the café shown ('admin' everywhere for Admin). */
function cafeRole() {
  return state.admin ? 'admin' : (state.cafes.find((c) => c.slug === state.cafe)?.role ?? '');
}

/** @param {any} text */
const pick = (text) => (text ? text[lang] || text.fr || '' : '');

/** @param {HTMLElement} body */
async function ordersView(body) {
  const res = await api(`/orders?cafe=${encodeURIComponent(state.cafe)}`);
  if (res.status === 401) return signInView();
  if (res.status !== 200) {
    body.replaceChildren(h('p', { class: 'a-error' }, t('offline')));
  } else {
    const orders = res.data.orders;
    keepOrders(orders, res.data.prepMinutes);
    let fresh = false;
    for (const o of orders) {
      if (!state.known.has(o.id) && state.known.size) fresh = true;
    }
    const firstLoad = state.known.size === 0;
    const bar = pauseBar(res.data.paused, res.data.role, body);
    const waiting = orders.filter((/** @type {any} */ o) => WAITING.includes(o.status)).length;
    setWaiting(waiting);
    const live = h('span', { class: 'a-live', role: 'status' });
    drawLive(live);
    body.replaceChildren(
      h(
        'div',
        { class: 'a-row a-spread' },
        state.shift ? h('span') : h('p', { class: 'a-muted' }, t('shiftHelp')),
        live,
      ),
      ...(state.shift && state.awake === false
        ? [h('p', { class: 'a-card a-paused' }, t('awakeTip'))]
        : []),
      ...(waiting
        ? [
            h(
              'p',
              { class: 'a-card a-waiting', role: 'alert' },
              waiting === 1 ? t('waiting1') : t('waitingN', { n: String(waiting) }),
            ),
          ]
        : []),
      ...(bar ? [bar] : []),
      ...(orders.length
        ? orders.map((/** @type {any} */ o) => orderCard(o, !firstLoad && !state.known.has(o.id)))
        : [h('p', { class: 'a-muted' }, t('none'))]),
    );
    for (const o of orders) state.known.add(o.id);
    if (fresh) beep();
  }
  ensureLive();
  if (state.view === 'orders' && !document.hidden)
    state.timer = window.setTimeout(
      () => ordersView(body),
      state.live?.connected() ? SAFETY_POLL_MS : POLL_MS,
    );
}

/**
 * Pause new orders in a rush, and resume (#29). Customers see "show your list to the waiter"
 * within a minute. Maintainers do not pause a café.
 * @param {string | null} paused   since when, or null
 * @param {string} role
 * @param {HTMLElement} body
 */
function pauseBar(paused, role, body) {
  if (!['staff', 'manager', 'admin'].includes(role)) return null;
  const toggle = async (/** @type {boolean} */ on) => {
    if (on && !confirm(t('pauseAsk'))) return;
    const res = await api('/ordering/pause', { cafe: state.cafe, paused: on });
    if (res.status === 401) return signInView();
    clearTimeout(state.timer);
    ordersView(body);
  };
  if (!paused) {
    return h(
      'div',
      { class: 'a-row' },
      h('button', { type: 'button', class: 'a-btn', onclick: () => toggle(true) }, t('pause')),
    );
  }
  const time = new Date(paused).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-TN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  });
  return h(
    'section',
    { class: 'a-card a-stack a-paused', role: 'status' },
    h('strong', null, t('paused', { time })),
    h(
      'button',
      { type: 'button', class: 'a-btn a-btn--main', onclick: () => toggle(false) },
      t('resume'),
    ),
  );
}

/** @param {any} o @param {boolean} isNew */
function orderCard(o, isNew) {
  const time = new Date(o.createdAt).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-TN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  });
  /**
   * @param {string} status @param {string} label @param {string} [cls] @param {string} [reason]
   * @param {number} [minutes]   when accepting: ready in that many minutes (D-073)
   */
  const act = (status, label, cls = 'a-btn', reason = undefined, minutes = undefined) =>
    h(
      'button',
      {
        type: 'button',
        class: cls,
        onclick: async (/** @type {Event} */ e) => {
          /** @type {HTMLButtonElement} */ (e.currentTarget).disabled = true;
          await api('/orders/status', { cafe: state.cafe, id: o.id, status, reason, minutes });
          render();
        },
      },
      label,
    );
  // Accepting says when it will be ready (D-073): one tap on the time; the venue's usual time
  // stands out. The customer's waiting screen shows it.
  const choices = [...new Set([...READY_CHOICES, state.prep])].sort((a, b) => a - b);
  /** @param {string} lead */
  const acceptAt = (lead) =>
    h(
      'div',
      { class: 'a-stack a-readyin' },
      h('span', { class: 'a-muted' }, lead),
      h(
        'div',
        { class: 'a-row' },
        ...choices.map((m) =>
          act(
            'accepted',
            LT('min', { n: String(m) }),
            m === state.prep ? 'a-btn a-btn--main' : 'a-btn',
            undefined,
            m,
          ),
        ),
      ),
    );
  const late = state.late.find((l) => l.order.id === o.id);
  const readyBy = o.readyBy ? Date.parse(o.readyBy) : NaN;
  /** "+5 min": the ready time moves 5 minutes later (from now, once it has passed). */
  const more = h(
    'button',
    {
      type: 'button',
      class: 'a-btn',
      onclick: async (/** @type {Event} */ e) => {
        /** @type {HTMLButtonElement} */ (e.currentTarget).disabled = true;
        const base = Math.max(Date.now(), Number.isNaN(readyBy) ? 0 : readyBy);
        const minutes = Math.max(1, Math.ceil((base + 5 * 60_000 - Date.now()) / 60_000));
        await api('/orders/time', { cafe: state.cafe, id: o.id, minutes });
        render();
      },
    },
    LT('more'),
  );
  // Refusing (#15): one tap on the reason the customer will read in their language.
  const why = h(
    'div',
    { class: 'a-stack a-reject', hidden: true },
    h('strong', null, t('rejectWhy')),
    h(
      'div',
      { class: 'a-row' },
      ...['sold_out', 'kitchen_closed', 'duplicate', 'other'].map((r) =>
        act('rejected', t(`r_${r}`), 'a-btn a-btn--danger', r),
      ),
      h(
        'button',
        { type: 'button', class: 'a-btn', onclick: () => (why.hidden = true) },
        t('cancel'),
      ),
    ),
  );
  /** @type {Record<string, Node[]>} */
  const actions = {
    handoff: [
      acceptAt(`${t('received')} · ${LT('readyIn')}`),
      act('unconfirmed', t('notReceived')),
    ],
    received: [
      acceptAt(`${t('accept')} · ${LT('readyIn')}`),
      h(
        'button',
        { type: 'button', class: 'a-btn a-btn--danger', onclick: () => (why.hidden = false) },
        t('reject'),
      ),
    ],
    accepted: [act('ready', t('ready')), act('served', t('served'), 'a-btn a-btn--main'), more],
    ready: [act('served', t('served'), 'a-btn a-btn--main')],
    unconfirmed: [act('accepted', t('received'))],
  };
  return h(
    'article',
    {
      class: `a-card a-order${isNew ? ' is-new' : ''}${late ? ' is-late' : ''}`,
      'data-order': o.id,
    },
    h(
      'div',
      { class: 'a-row a-spread' },
      h('span', { class: 'a-number' }, o.number),
      h(
        'span',
        { class: 'a-row' },
        late
          ? h(
              'span',
              { class: 'a-badge a-badge--late' },
              `${LT('late')} · ${LT('min', { n: String(late.minutes) })}`,
            )
          : null,
        o.channel === 'whatsapp_handoff'
          ? h('span', { class: 'a-badge a-badge--wa' }, t('whatsapp'))
          : null,
        h('span', { class: 'a-badge' }, t(`st_${o.status}`)),
        // The customer's rating of the service (D-073); the words are in "Avis".
        o.rating
          ? h(
              'span',
              {
                class: 'a-rate-starsline',
                'aria-label': RATINGS_TEXT[/** @type {'fr' | 'en'} */ (lang)].stars.replace(
                  '{n}',
                  String(o.rating),
                ),
              },
              starLine(o.rating),
            )
          : null,
        o.handledBy && !WAITING.includes(o.status)
          ? h('span', { class: 'a-muted' }, t('by', { n: o.handledBy }))
          : null,
      ),
    ),
    h(
      'div',
      { class: 'a-row a-spread' },
      h('strong', null, o.table ? t('table', { t: o.table }) : t('takeaway')),
      h(
        'span',
        { class: 'a-muted' },
        `${time}${o.contact?.firstName ? ' · ' + o.contact.firstName : ''}${o.contact?.phone ? ' · ' + o.contact.phone : ''}`,
      ),
    ),
    // The ready time given when it was accepted, as the customer sees it (D-073).
    o.status === 'accepted' && !Number.isNaN(readyBy)
      ? h(
          'p',
          { class: 'a-readyby' },
          LT('readyBy', {
            t: new Date(readyBy).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'fr-TN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
              numberingSystem: 'latn',
            }),
          }),
        )
      : null,
    h(
      'ul',
      { class: 'a-lines' },
      ...o.lines.map((/** @type {any} */ l) =>
        h(
          'li',
          null,
          h(
            'span',
            null,
            `${l.qty} × ${[pick(l.name), pick(l.variantName)].filter(Boolean).join(' · ')}${l.note ? ` — ${l.note}` : ''}`,
          ),
          h('bdi', null, formatPrice(l.total)),
        ),
      ),
    ),
    o.note ? h('p', { class: 'a-note' }, o.note) : null,
    // Modules' lines, e.g. "Paiement : carte" (#29).
    ...(o.cards ?? []).map((/** @type {any} */ c) =>
      h('p', { class: 'a-order-extra', 'data-module': c.key }, pick(c.text)),
    ),
    h(
      'div',
      { class: 'a-row a-spread' },
      h('strong', null, `${t('total')} ${formatPrice(o.total)}`),
      h('div', { class: 'a-row' }, ...(actions[o.status] ?? [])),
    ),
    o.status === 'received' ? why : null,
    o.status === 'rejected' && o.rejectReason && t(`r_${o.rejectReason}`) !== `r_${o.rejectReason}`
      ? h('p', { class: 'a-muted' }, t(`r_${o.rejectReason}`))
      : null,
  );
}

// Back from sleep, lock or another app: reconnect, keep the screen on, show what was missed.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !state.me) return;
  state.live?.wake();
  keepAwake();
  if (state.view === 'orders') render();
  else checkWaiting();
});

start().catch(() => signInView());
