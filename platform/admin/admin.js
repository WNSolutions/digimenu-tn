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
import { teamView, accountView, TEAM_TEXT } from './team.js';
import { visitsView, VISITS_TEXT } from './visits.js';
import { salesView, SALES_TEXT } from './sales.js';
import { overviewView, OVERVIEW_TEXT } from './overview.js';
import { modulesView, noticeBar, MODULES_TEXT } from './modules.js';
import { infoView, INFO_TEXT } from './info.js';
import { menuView } from './menu.js';
import { tablesView, TABLES_TEXT } from './tables.js';
import { connectLive } from './live.js';

const API = '/admin/api';
/** Without the café hub (or while it reconnects): check every 10 s. With it: every minute. */
const POLL_MS = 10_000;
const SAFETY_POLL_MS = 60_000;
/** While an order waits for someone to take it, the alert repeats this often (#16: ≤ 60 s). */
const ALERT_MS = 30_000;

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
    noAccess: "Ce compte n'a accès à aucun café.",
    cafe: 'Café',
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
  ar: {
    signIn: 'تسجيل الدخول',
    username: 'اسم المستخدم',
    password: 'كلمة السر',
    remember: 'تذكّر هذا الجهاز',
    signInBtn: 'دخول',
    firstTime: 'أول دخول أو رمز مُستلم',
    code: 'الرمز المُستلم',
    newPassword: 'كلمة سر جديدة (10 أحرف على الأقل)',
    confirm: 'أكّد كلمة السر',
    setBtn: 'اختر كلمة السر',
    back: 'رجوع',
    wrong: 'اسم المستخدم أو كلمة السر غير صحيحة.',
    wrongCode: 'رمز خاطئ أو منتهي. اطلب رمزًا جديدًا.',
    wait: 'محاولات كثيرة. أعد بعد بضع دقائق.',
    mismatch: 'كلمتا السر غير متطابقتين.',
    short: '10 أحرف على الأقل.',
    working: 'جارٍ التحقق…',
    orders: 'الطلبات',
    menu: 'القائمة',
    signOut: 'خروج',
    sound: 'بدء الخدمة',
    soundOn: 'الخدمة جارية',
    shiftHelp: 'اضغط «بدء الخدمة»: يُفعَّل الصوت ويرنّ تنبيه تجريبي وتبقى الشاشة مضاءة.',
    awakeTip:
      'هذا الجهاز لا يستطيع إبقاء الشاشة مضاءة وحده: اضبط إطفاء الشاشة على 30 دقيقة أو «أبدًا» (الإعدادات › العرض)، ووصّله بالشاحن.',
    waiting1: 'طلب واحد ينتظر من يأخذه.',
    waitingN: '{n} طلبات تنتظر من يأخذها.',
    by: 'بواسطة {n}',
    live: 'مباشر',
    reconnecting: 'إعادة الاتصال…',
    none: 'لا طلبات اليوم بعد.',
    table: 'الطاولة {t}',
    takeaway: 'للأخذ',
    whatsapp: 'واتساب',
    received: 'وصلت',
    notReceived: 'لم تصل',
    accept: 'قبول',
    reject: 'رفض',
    rejectWhy: 'لماذا الرفض؟',
    r_sold_out: 'صنف نفد',
    r_kitchen_closed: 'المطبخ مغلق',
    r_duplicate: 'طلب مكرّر',
    r_other: 'سبب آخر',
    cancel: 'إلغاء',
    ready: 'جاهزة',
    served: 'قُدّمت',
    st_received: 'جديدة',
    st_handoff: 'واتساب · للتأكيد',
    st_accepted: 'مقبولة',
    st_ready: 'جاهزة',
    st_served: 'قُدّمت',
    st_rejected: 'مرفوضة',
    st_unconfirmed: 'لم تصل',
    total: 'المجموع',
    save: 'حفظ',
    offline: 'انقطع الاتصال. إعادة المحاولة…',
    noAccess: 'هذا الحساب لا يصل إلى أي مقهى.',
    cafe: 'المقهى',
    error: 'حدث خطأ. أعد المحاولة.',
    scanTitle: 'مسح رمز QR',
    scanHint: 'ضع رمز QR داخل الإطار.',
    scanCancel: 'إلغاء',
    scanDenied: 'الكاميرا غير متاحة. اسمح بها في المتصفح، أو اكتب الرقم.',
    staffArea: 'فضاء الفريق',
    tabs: 'الأقسام',
    pause: 'إيقاف الطلبات مؤقتًا',
    pauseAsk: 'لن يتمكّن الحرفاء من إرسال طلب: سيعرضون قائمتهم على النادل. هل توقف الطلبات؟',
    paused: 'الطلبات متوقّفة منذ {time}. يعرض الحرفاء قائمتهم على النادل.',
    resume: 'استئناف الطلبات',
  },
};
let lang = (navigator.language || 'fr').startsWith('ar') ? 'ar' : 'fr';
try {
  const saved = localStorage.getItem('dm:admin:lang');
  if (saved === 'fr' || saved === 'ar') lang = saved;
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
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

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
      lang: lang === 'fr' ? 'ar' : 'fr',
      onclick: () => {
        try {
          localStorage.setItem('dm:admin:lang', lang === 'fr' ? 'ar' : 'fr');
        } catch {
          /* ignore */
        }
        location.reload();
      },
    },
    lang === 'fr' ? 'عربي' : 'Français',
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

function signInView() {
  // Signed out: no live line, no alert.
  state.live?.close();
  state.live = null;
  state.liveCafe = '';
  setWaiting(0);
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
 *   admin: boolean, cafes: { slug: string, name: any, role: string }[] }}
 *   view: 'orders', 'menu', 'team', 'overview' (Admin), 'visits', 'sales', 'modules', 'info', 'tables', 'account', 'customers' or 'm:<module>';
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
};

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
    lang: /** @type {'fr' | 'ar'} */ (lang),
    t: staffTexts(mod.texts[/** @type {'fr' | 'ar'} */ (lang)] ?? {}, mod.texts.fr),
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

async function start() {
  const me = await api('/auth/me');
  if (me.status !== 200) return signInView();
  state.me = me.data;
  // The cafés this account works in; Admin sees every café and the Clients tab.
  const list = await api('/cafes');
  state.cafes = list.status === 200 ? list.data.cafes : [];
  state.admin = list.status === 200 && list.data.admin === true;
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
      lang: /** @type {'fr' | 'ar'} */ (lang),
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
  render();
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

function beep() {
  if (!state.audio) return;
  const o = state.audio.createOscillator();
  const g = state.audio.createGain();
  o.frequency.value = 880;
  g.gain.value = 0.2;
  o.connect(g).connect(state.audio.destination);
  o.start();
  o.stop(state.audio.currentTime + 0.35);
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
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
  const mark = h('span', { class: 'a-mark' });
  mark.append(
    h('img', {
      src: '/brand/digimenu-mark-reversed.svg',
      alt: 'DigiMenu',
      width: 32,
      height: 32,
      onerror: () => mark.remove(),
    }),
  );
  // The staff app's frame wears the DigiMenu brand (D-068); the work area below stays plain.
  return h(
    'header',
    { class: 'a-top' },
    h(
      'div',
      { class: 'a-wrap a-bar' },
      h(
        'div',
        { class: 'a-brand' },
        mark,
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
          TEAM_TEXT[/** @type {'fr' | 'ar'} */ (lang)].account,
        ),
      ),
    ),
    h(
      'nav',
      { class: 'a-wrap a-tabs', 'aria-label': t('tabs') },
      state.admin ? tab('overview', OVERVIEW_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab) : null,
      tab('orders', t('orders')),
      tab('menu', t('menu')),
      ...state.panels.map((p) => tab(`m:${p.key}`, p.label)),
      ['manager', 'admin'].includes(cafeRole())
        ? tab('sales', SALES_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('visits', VISITS_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      ['manager', 'admin'].includes(cafeRole())
        ? tab('team', TEAM_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('info', INFO_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('tables', TABLES_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      ['manager', 'maintainer', 'admin'].includes(cafeRole())
        ? tab('modules', MODULES_TEXT[/** @type {'fr' | 'ar'} */ (lang)].tab)
        : null,
      state.admin ? tab('customers', CUSTOMER_TEXT[lang].tab) : null,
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
  const body = h('main', { class: 'a-wrap a-stack' });
  app.replaceChildren(
    topBar(),
    ...(state.notice ? [h('div', { class: 'a-wrap a-noticewrap' }, state.notice)] : []),
    body,
  );
  const teamDeps = {
    h,
    lang: /** @type {'fr' | 'ar'} */ (lang),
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
      lang: /** @type {'fr' | 'ar'} */ (lang),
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
  } else if (state.view === 'customers' && state.admin) {
    customersView(body, {
      h,
      lang: /** @type {'fr' | 'ar'} */ (lang),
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
  const time = new Date(paused).toLocaleTimeString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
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
  const time = new Date(o.createdAt).toLocaleTimeString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  });
  /** @param {string} status @param {string} label @param {string} [cls] @param {string} [reason] */
  const act = (status, label, cls = 'a-btn', reason = undefined) =>
    h(
      'button',
      {
        type: 'button',
        class: cls,
        onclick: async (/** @type {Event} */ e) => {
          /** @type {HTMLButtonElement} */ (e.currentTarget).disabled = true;
          await api('/orders/status', { cafe: state.cafe, id: o.id, status, reason });
          render();
        },
      },
      label,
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
      act('accepted', t('received'), 'a-btn a-btn--main'),
      act('unconfirmed', t('notReceived')),
    ],
    received: [
      act('accepted', t('accept'), 'a-btn a-btn--main'),
      h(
        'button',
        { type: 'button', class: 'a-btn a-btn--danger', onclick: () => (why.hidden = false) },
        t('reject'),
      ),
    ],
    accepted: [act('ready', t('ready')), act('served', t('served'), 'a-btn a-btn--main')],
    ready: [act('served', t('served'), 'a-btn a-btn--main')],
    unconfirmed: [act('accepted', t('received'))],
  };
  return h(
    'article',
    { class: `a-card a-order${isNew ? ' is-new' : ''}` },
    h(
      'div',
      { class: 'a-row a-spread' },
      h('span', { class: 'a-number' }, o.number),
      h(
        'span',
        { class: 'a-row' },
        o.channel === 'whatsapp_handoff'
          ? h('span', { class: 'a-badge a-badge--wa' }, t('whatsapp'))
          : null,
        h('span', { class: 'a-badge' }, t(`st_${o.status}`)),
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
