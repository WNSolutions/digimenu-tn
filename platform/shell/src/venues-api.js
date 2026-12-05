// @ts-check
/**
 * The Admin's businesses area (D-073): venues set up from the staff app, with their look.
 *
 *   GET  /admin/api/venues                        every venue: name, type, status, private or
 *                                                 public, look, logo, tables and items
 *   POST /admin/api/venues                        a new venue { slug, names, type, languages,
 *                                                 primaryColor, buttonColor?, theme?, phone?,
 *                                                 address? }: private, with the template's
 *                                                 settings (hours 08:00–23:00, orders to the staff
 *                                                 screen at the table) and an empty menu
 *   POST /admin/api/venues/look                   { cafe, primaryColor, buttonColor?, theme }
 *                                                 colours, page, display font, how the logo is
 *                                                 drawn; refused when unreadable (ADR-0012/0014)
 *   POST /admin/api/venues/media?cafe=&kind=      the logo or the cover photo, the image itself
 *                                                 (PNG, WebP or JPEG; logo ≤ 30 KB, cover
 *                                                 ≤ 120 KB, as for the deploy repository)
 *   POST /admin/api/venues/media/remove           { cafe, kind }
 *   POST /admin/api/venues/visibility             { cafe, private, writtenOk? } public only with
 *                                                 the venue's written OK recorded (D-069)
 *   GET  /api/media/<slug>/<file>                 an uploaded image, for everyone (long cache)
 *
 * Who: Admin only. Every change is a configuration version (who, when, what) and an audit line.
 * The venue's details, hours, menu, tables, team and modules are set in their own tabs.
 */
import { json, problem } from './http.js';
import { currentAccount, sameOrigin } from './auth.js';
import { SLUG, forgetCafe, resolveCafe } from './cafes.js';
import { activeVersion, writeVersion } from './config-versions.js';
import { accentTokens, themeTokens, THEME_FONTS } from '../../../core/ui/accent.js';
import { buildSnapshot, SNAPSHOT_SCHEMA } from '../../../core/menu/snapshot.js';
import { cafeLook } from './boot-body.js';
import { BUSINESS_TYPES, normalisePhone } from './info-api.js';
import { isoNow } from './clock.js';
import { ulid } from './ids.js';

/** Words a venue's address cannot be: the platform's own routes (schema) and static folders. */
export const RESERVED = [
  'admin',
  'api',
  'app',
  'assets',
  'health',
  'help',
  'hooks',
  'login',
  'r',
  'reset',
  'static',
  'status',
  't',
  'verify',
  'www',
  'brand',
  'fonts',
  'media',
];
const HEX = /^#[0-9a-fA-F]{6}$/;
const PHONE = /^\+[1-9][0-9]{6,14}$/;
/** Uploaded files: `up-<12 hex>.<ext>`, served by the Worker (boot-body.js mediaUrl). */
export const UPLOAD = /^up-[0-9a-f]{12}\.(png|webp|jpg)$/;
/** The same limits as the deploy repository's validator (tools/validate/cafe.js). */
export const MEDIA_MAX = { logo: 30 * 1024, cover: 120 * 1024 };
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** @param {Request} request @param {number} [max] */
async function readJson(request, max = 8192) {
  try {
    const text = await request.text();
    return text.length > max ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * The look a venue asks for, checked: brand colour, optional button colour, and an optional
 * page theme (background, text, line, display font, how the logo is drawn). The cover stays as
 * it is (uploaded on its own).
 * @param {any} input
 * @param {any} [current]   the venue's branding now
 * @returns {{ branding?: any, problems: { field: string, code: string, suggestion?: string }[] }}
 */
export function checkLook(input, current = {}) {
  /** @type {{ field: string, code: string, suggestion?: string }[]} */
  const problems = [];
  const branding = { ...(current ?? {}) };
  delete branding.theme;
  if (typeof input?.primaryColor !== 'string' || !HEX.test(input.primaryColor))
    problems.push({ field: 'primaryColor', code: 'bad_colour' });
  else branding.primaryColor = input.primaryColor.toUpperCase();
  if (input?.buttonColor) {
    if (typeof input.buttonColor !== 'string' || !HEX.test(input.buttonColor))
      problems.push({ field: 'buttonColor', code: 'bad_colour' });
    else branding.buttonColor = input.buttonColor.toUpperCase();
  } else delete branding.buttonColor;
  const t = input?.theme;
  if (t) {
    /** @type {Record<string, string>} */
    const theme = {};
    for (const k of ['background', 'surface', 'text', 'line']) {
      if (t[k] === undefined || t[k] === null || t[k] === '') continue;
      if (typeof t[k] !== 'string' || !HEX.test(t[k]))
        problems.push({ field: `theme.${k}`, code: 'bad_colour' });
      else theme[k] = t[k].toUpperCase();
    }
    if (!theme.background) problems.push({ field: 'theme.background', code: 'bad_colour' });
    if (t.font) {
      if (!(/** @type {readonly string[]} */ (THEME_FONTS).includes(t.font)))
        problems.push({ field: 'theme.font', code: 'bad_font' });
      else theme.font = t.font;
    }
    if (t.logo === 'bare') theme.logo = 'bare';
    // The cover photo is uploaded on its own: kept as it is.
    if (current?.theme?.cover) theme.cover = current.theme.cover;
    branding.theme = theme;
  } else if (current?.theme?.cover) {
    // A cover needs a page theme: a light page keeps it (white, like the default page).
    branding.theme = { background: '#FFFFFF', cover: current.theme.cover };
  }
  if (!problems.length) {
    // A venue with its own page is checked on that page (ADR-0014); without one, on the
    // default page (ADR-0012), with a deeper shade to use instead.
    if (branding.theme) {
      const themed = themeTokens(branding);
      if (themed.errors.length)
        problems.push({ field: 'theme.background', code: 'theme_contrast' });
    } else {
      const accent = accentTokens(branding);
      if (accent.errors.length)
        problems.push({
          field: branding.buttonColor ? 'buttonColor' : 'primaryColor',
          code: 'contrast',
          ...(accent.suggestion ? { suggestion: accent.suggestion } : {}),
        });
    }
  }
  return problems.length ? { problems } : { branding, problems };
}

/**
 * A new venue's configuration: the onboarding template's settings (cafes/_template/info.json)
 * with what Admin typed.
 * @param {{ slug: string, names: Record<string, string>, type: string, languages: string[],
 *   branding: any, phone?: string, address?: Record<string, string>, release: string }} v
 */
export function newConfig(v) {
  return {
    schemaVersion: 0,
    slug: v.slug,
    status: 'onboarding',
    type: v.type,
    names: v.names,
    languages: { enabled: v.languages, default: 'fr' },
    menu: { unavailable: 'grey' },
    ...(v.phone || v.address
      ? {
          info: {
            ...(v.address ? { address: v.address } : {}),
            ...(v.phone ? { phone: v.phone } : {}),
          },
        }
      : {}),
    hours: Object.fromEntries(DAYS.map((d) => [d, [['08:00', '23:00']]])),
    branding: v.branding,
    ordering: {
      types: { dine_in: { channel: 'send_order' } },
      dineInDetails: 'required',
      maxQtyPerLine: 20,
      maxOrderTotal: 300000,
    },
    modules: {
      languages: { enabled: true },
      order_types: { enabled: true },
      send_order: { enabled: true, settings: { ackAlertMinutes: 3 } },
    },
    release: { pinned: v.release },
  };
}

/**
 * The image's kind from its first bytes (never from a name or a header the browser sent).
 * @param {Uint8Array} b
 * @returns {'png' | 'webp' | 'jpg' | null}
 */
export function imageKind(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return 'png';
  if (
    b.length > 12 &&
    String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...b.slice(8, 12)) === 'WEBP'
  )
    return 'webp';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
}

const TYPES = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg' };

/**
 * GET /api/media/<slug>/<file>: an image uploaded in the staff app. Cached for a year: a new
 * image always gets a new name.
 * @param {import('./d1.d.js').Env} env
 * @param {string} path   "<slug>/<file>"
 */
export async function serveMedia(env, path) {
  const [slug, file] = path.split('/');
  if (!SLUG.test(slug ?? '') || !UPLOAD.test(file ?? '')) return problem(404, 'not_found');
  const row = await env.DB.prepare(
    `SELECT m.type, m.bytes FROM media m JOIN cafes c ON c.id = m.cafe_id
      WHERE c.slug = ?1 AND m.name = ?2 AND c.status != 'closed'`,
  )
    .bind(slug, file)
    .first();
  if (!row) return problem(404, 'not_found');
  const bytes = /** @type {any} */ (row.bytes);
  return new Response(bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes), {
    headers: {
      'content-type': String(row.type),
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
}

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {string} route   "venues" or "venues/<action>"
 * @param {Date} [now]
 */
export async function handleVenues(request, env, route, now = new Date()) {
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  if (!account.roles.some((r) => r.role === 'admin')) return problem(403, 'forbidden');
  const write = request.method === 'POST';
  // An image comes as itself (an image type needs the browser's own check before another site
  // could send one, like JSON does); everything else as JSON from this site.
  const image =
    route === 'venues/media' &&
    request.headers.get('origin') === new URL(request.url).origin &&
    (request.headers.get('content-type') ?? '').startsWith('image/');
  if (write && !image && !sameOrigin(request)) return problem(403, 'forbidden');
  if (!write && request.method !== 'GET') return problem(405, 'method_not_allowed');
  const url = new URL(request.url);
  const at = isoNow(now);
  /**
   * @param {string} cafeId @param {string} action @param {string} target
   */
  const audit = (cafeId, action, target) =>
    env.DB.prepare(
      `INSERT INTO audit_log (id, category, action, cafe_id, target, actor, actor_role, at)
       VALUES (?1, 'venues', ?2, ?3, ?4, ?5, 'admin', ?6)`,
    ).bind(ulid(now.getTime()), action, cafeId, target, account.id, at);

  // ---- The list ----------------------------------------------------------------------------
  if (route === 'venues' && !write) {
    const rows = (
      await env.DB.prepare(
        `SELECT c.id, c.slug, c.status, c.private, c.written_ok_at, c.pinned_release, c.created_at, v.body,
                (SELECT COUNT(*) FROM tables t WHERE t.cafe_id = c.id AND t.active = 1) AS tables,
                (SELECT COUNT(*) FROM items i WHERE i.cafe_id = c.id) AS items
           FROM cafes c
           JOIN config_versions v ON v.cafe_id = c.id AND v.version_no = c.active_config_version
          WHERE c.status != 'closed' ORDER BY c.created_at DESC, c.slug`,
      ).all()
    ).results;
    return json(200, {
      venues: rows.map((r) => {
        const config = JSON.parse(String(r.body));
        return {
          slug: String(r.slug),
          name: config.names ?? null,
          type: String(config.type ?? 'cafe'),
          status: String(r.status),
          private: Number(r.private) === 1,
          writtenOk: r.written_ok_at === null ? null : String(r.written_ok_at),
          release: String(r.pinned_release),
          createdAt: String(r.created_at),
          tables: Number(r.tables),
          items: Number(r.items),
          languages: config.languages?.enabled ?? ['fr'],
          branding: {
            primaryColor: config.branding?.primaryColor ?? null,
            buttonColor: config.branding?.buttonColor ?? null,
            theme: config.branding?.theme ?? null,
            logo: config.branding?.logo ?? null,
          },
          look: cafeLook(config),
        };
      }),
      types: BUSINESS_TYPES,
      reserved: RESERVED,
    });
  }

  // ---- A new venue ------------------------------------------------------------------------
  if (route === 'venues' && write) {
    const input = await readJson(request);
    if (!input || typeof input !== 'object') return problem(400, 'bad_request');
    /** @type {{ field: string, code: string, suggestion?: string }[]} */
    const problems = [];
    const slug = String(input.slug ?? '').trim();
    if (!SLUG.test(slug) || RESERVED.includes(slug))
      problems.push({ field: 'slug', code: 'bad_slug' });
    const languages = Array.isArray(input.languages)
      ? ['fr', 'en'].filter((l) => l === 'fr' || input.languages.includes(l))
      : ['fr', 'en'];
    /** @type {Record<string, string>} */
    const names = {};
    for (const l of languages) {
      const n = typeof input.names?.[l] === 'string' ? input.names[l].trim() : '';
      if (n) names[l] = n;
    }
    if (!names.fr || Object.values(names).some((n) => n.length > 60))
      problems.push({ field: 'names', code: 'bad_name' });
    const type = String(input.type ?? '');
    if (!BUSINESS_TYPES.includes(/** @type {any} */ (type)))
      problems.push({ field: 'type', code: 'bad_type' });
    const look = checkLook(input);
    problems.push(...look.problems);
    let phone = '';
    if (input.phone) {
      phone = normalisePhone(String(input.phone));
      if (!PHONE.test(phone)) problems.push({ field: 'phone', code: 'bad_phone' });
    }
    /** @type {Record<string, string> | undefined} */
    let address;
    if (typeof input.address === 'string' && input.address.trim()) {
      if (input.address.trim().length > 200) problems.push({ field: 'address', code: 'bad_text' });
      else address = { fr: input.address.trim() };
    }
    if (problems.length) return json(422, { error: 'invalid', problems });
    const taken = await env.DB.prepare('SELECT 1 AS k FROM cafes WHERE slug = ?1 OR id = ?2')
      .bind(slug, `cafe-${slug}`)
      .first();
    if (taken)
      return json(422, { error: 'invalid', problems: [{ field: 'slug', code: 'slug_taken' }] });
    // The release new venues start on: the stable one, else the newest still in use.
    const release = await env.DB.prepare(
      `SELECT version FROM releases WHERE status IN ('stable', 'candidate', 'previous')
        ORDER BY CASE status WHEN 'stable' THEN 0 WHEN 'candidate' THEN 1 ELSE 2 END, added_at DESC
        LIMIT 1`,
    ).first();
    if (!release) return problem(409, 'no_release');
    const id = `cafe-${slug}`;
    const config = newConfig({
      slug,
      names,
      type,
      languages,
      branding: look.branding,
      ...(phone ? { phone } : {}),
      ...(address ? { address } : {}),
      release: String(release.version),
    });
    const { snapshot } = buildSnapshot({ categories: [] }, 1);
    const body = JSON.stringify(snapshot);
    const sha = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))),
      (b) => b.toString(16).padStart(2, '0'),
    ).join('');
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO cafes (id, slug, status, pinned_release, active_config_version, menu_rev, created_at, private)
         VALUES (?1, ?2, 'onboarding', ?3, 1, 1, ?4, 1)`,
      ).bind(id, slug, String(release.version), at),
      env.DB.prepare(
        `INSERT INTO config_versions (cafe_id, version_no, schema_version, body, status, created_by, created_at, change)
         VALUES (?1, 1, 0, ?2, 'active', ?3, ?4, ?5)`,
      ).bind(id, JSON.stringify(config), account.id, at, JSON.stringify({ created: true })),
      env.DB.prepare(
        `INSERT INTO release_pins (id, cafe_id, release, previous_release, pinned_by, reason, config_version, pinned_at)
         VALUES (?1, ?2, ?3, NULL, ?4, 'created in the staff app', 1, ?5)`,
      ).bind(`pin-${slug}-1`, id, String(release.version), account.id, at),
      env.DB.prepare(
        `INSERT INTO menu_snapshots (cafe_id, rev, schema_version, built_by_release, sha256, body, created_at)
         VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6)`,
      ).bind(id, SNAPSHOT_SCHEMA, String(release.version), sha, body, at),
      audit(id, 'venue_created', slug),
    ]);
    return json(201, { slug, private: true, release: String(release.version) });
  }

  // ---- One venue ---------------------------------------------------------------------------
  const isMedia = route === 'venues/media';
  const input = isMedia ? null : await readJson(request);
  if (!isMedia && (!input || typeof input !== 'object')) return problem(400, 'bad_request');
  const slug = String(isMedia ? (url.searchParams.get('cafe') ?? '') : (input.cafe ?? ''));
  const cafe = await resolveCafe(env.DB, slug, now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const active = await activeVersion(env, cafe.id);
  const config = active.config;
  /** @param {any} next @param {Record<string, unknown>} change */
  const save = (next, change) =>
    writeVersion(env, cafe, {
      config: next,
      schemaVersion: active.schemaVersion,
      change,
      by: account.id,
      status: 'active',
      now,
    });

  if (route === 'venues/look' && write) {
    const look = checkLook(input, config.branding);
    if (look.problems.length) return json(422, { error: 'invalid', problems: look.problems });
    if (JSON.stringify(look.branding) === JSON.stringify(config.branding))
      return json(200, { unchanged: true });
    const version = await save({ ...config, branding: look.branding }, { look: ['branding'] });
    await audit(cafe.id, 'look_changed', slug).run();
    return json(200, { version, look: cafeLook({ ...config, branding: look.branding }) });
  }

  if (isMedia && write) {
    const kind = url.searchParams.get('kind');
    if (kind !== 'logo' && kind !== 'cover') return problem(400, 'bad_request');
    const max = MEDIA_MAX[kind];
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > max) return json(413, { error: 'too_big', max });
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > max) return json(413, { error: 'too_big', max });
    const ext = imageKind(bytes);
    if (!ext) return json(415, { error: 'not_an_image' });
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
      b.toString(16).padStart(2, '0'),
    )
      .join('')
      .slice(0, 12);
    const name = `up-${hash}.${ext}`;
    const branding = structuredClone(config.branding ?? {});
    if (kind === 'logo') branding.logo = name;
    else branding.theme = { ...(branding.theme ?? { background: '#FFFFFF' }), cover: name };
    await env.DB.prepare(
      `INSERT INTO media (cafe_id, name, type, bytes, size, created_by, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (cafe_id, name) DO NOTHING`,
    )
      .bind(cafe.id, name, TYPES[ext], bytes.buffer, bytes.length, account.id, at)
      .run();
    const version = await save({ ...config, branding }, { look: [kind] });
    await audit(cafe.id, `${kind}_uploaded`, name).run();
    return json(200, { version, name, look: cafeLook({ ...config, branding }) });
  }

  if (route === 'venues/media/remove' && write) {
    const kind = input.kind;
    if (kind !== 'logo' && kind !== 'cover') return problem(400, 'bad_request');
    const branding = structuredClone(config.branding ?? {});
    if (kind === 'logo') delete branding.logo;
    else if (branding.theme) {
      delete branding.theme.cover;
      // A white page that was there only for the cover goes back to the default page.
      if (
        Object.keys(branding.theme).length === 1 &&
        String(branding.theme.background).toUpperCase() === '#FFFFFF'
      )
        delete branding.theme;
    }
    if (JSON.stringify(branding) === JSON.stringify(config.branding))
      return json(200, { unchanged: true });
    const version = await save({ ...config, branding }, { look: [kind] });
    await audit(cafe.id, `${kind}_removed`, slug).run();
    return json(200, { version, look: cafeLook({ ...config, branding }) });
  }

  if (route === 'venues/visibility' && write) {
    const makePrivate = input.private === true;
    // The demo and practice venues are always open: the checks after each deploy use them.
    if (cafe.status === 'demo') return problem(409, 'demo_venue');
    // Public only with the venue's written OK recorded (D-069).
    if (!makePrivate && input.writtenOk !== true && !cafe.writtenOkAt)
      return json(422, { error: 'written_ok_needed' });
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE cafes SET private = ?1, written_ok_at = CASE WHEN ?2 THEN COALESCE(written_ok_at, ?3) ELSE written_ok_at END
          WHERE id = ?4`,
      ).bind(makePrivate ? 1 : 0, input.writtenOk === true ? 1 : 0, at, cafe.id),
      audit(cafe.id, makePrivate ? 'made_private' : 'made_public', slug),
    ]);
    forgetCafe(cafe.slug);
    return json(200, { private: makePrivate });
  }

  return problem(404, 'not_found');
}
