// @ts-check
/**
 * Staff and manager API under /admin/api/ (admin host only in production).
 *
 *   GET  /admin/api/orders?cafe=<slug>[&since=<iso>]   today's orders for the staff screen
 *   POST /admin/api/orders/status                      { cafe, id, status, reason? } (reason: REJECT_REASONS)
 *   GET  /admin/api/menu?cafe=<slug>                   the menu tree for the editor
 *   POST /admin/api/menu/variant                       { cafe, id, price?, available? }
 *   POST /admin/api/menu/item                          { cafe, id, available }
 *   POST /admin/api/ordering/pause                     { cafe, paused } pause / resume new orders (#29)
 *   GET  /admin/api/cafe?cafe=<slug>                   name, role and the staff panels switched on
 *   POST /admin/api/m/<module>/<route>                 a module's staff call (module-host.js)
 *
 * Roles are checked on every call (ADR-0006): staff may change order status and sold-out;
 * prices need a manager or Admin. Every query names the café (café scope).
 */
import { cafePhotos } from './photos.js';
import { json, problem } from './http.js';
import { currentAccount, roleIn, sameOrigin } from './auth.js';
import { resolveCafe, clearCaches, forgetCafe } from './cafes.js';
import { localDayHour, isoNow } from './clock.js';
import { loadKeys, open } from './crypto.js';
import { notifyHub } from './cafe-hub.js';
import { menuSource, publishChange } from './menu-publish.js';
import { MODULE_CATALOG } from './module-catalog.js';
import { orderCards } from './module-host.js';
import { cafeLook } from './boot-body.js';
import { ulid } from './ids.js';
import { cafeLanguages } from '../../../core/i18n.js';
import { runStatusChanged, handleStaffModuleRoute, serverModules } from './module-host.js';

// Maintainers work on menus and test orders of their assigned cafés, never on real orders or
// customer details (roles table, data-model.md).
const STAFF = ['staff', 'manager', 'admin', 'maintainer'];
const PRICES = ['manager', 'admin', 'maintainer'];

/** Order status changes staff may make. */
export const TRANSITIONS = /** @type {Record<string, string[]>} */ ({
  received: ['accepted', 'rejected'],
  handoff: ['accepted', 'unconfirmed'],
  accepted: ['ready', 'served', 'rejected'],
  ready: ['served'],
  unconfirmed: ['accepted'],
});

/**
 * GET /admin/api/cafes: the cafés this account works in (every café for Admin), so the staff
 * app can offer a choice. Closed cafés are left out.
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {Date} [now]
 */
export async function handleCafeList(request, env, now = new Date()) {
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const admin = account.roles.some((r) => r.role === 'admin');
  const rows = (
    await env.DB.prepare(
      `SELECT c.id, c.slug, c.status, c.pinned_release, v.body FROM cafes c
         JOIN config_versions v ON v.cafe_id = c.id AND v.version_no = c.active_config_version
        WHERE c.status != 'closed' ORDER BY c.slug`,
    ).all()
  ).results;
  const cafes = rows
    .filter((r) => admin || account.roles.some((m) => m.cafeId === r.id))
    .map((r) => ({
      slug: String(r.slug),
      status: String(r.status),
      name: JSON.parse(String(r.body)).names ?? null,
      // The type of business (D-073); a configuration without one is a café.
      type: String(JSON.parse(String(r.body)).type ?? 'cafe'),
      role: roleIn(account, String(r.id)),
      // The release each café runs (#24): for the café picker and the admin overview (#28).
      release: String(r.pinned_release),
      // The café's look (D-072): the staff app wears it once signed in, like the menu.
      look: cafeLook(JSON.parse(String(r.body))),
    }));
  return json(200, { cafes, admin });
}

/** @param {Request} request */
async function readBody(request) {
  try {
    const text = await request.text();
    return text.length > 4096 ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/** Why staff refuse an order (#15), shown to the customer in Ma commande. */
export const REJECT_REASONS = ['sold_out', 'kitchen_closed', 'duplicate', 'other'];

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv & { FIELD_KEY?: string, LOOKUP_KEY?: string, PUBLIC_ORIGIN?: string }} env
 * @param {string} route
 * @param {Date} [now]
 */
export async function handleAdmin(request, env, route, now = new Date()) {
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const url = new URL(request.url);
  const write = request.method === 'POST';
  if (write && !sameOrigin(request)) return problem(403, 'forbidden');
  const input = write ? await readBody(request) : null;
  const slug = String(write ? (input?.cafe ?? '') : (url.searchParams.get('cafe') ?? ''));
  const cafe = await resolveCafe(env.DB, slug, now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const role = roleIn(account, cafe.id);
  if (!role || !STAFF.includes(role)) return problem(403, 'forbidden');

  if (route === 'orders' && !write) {
    const { day } = localDayHour(now, cafe.config.timeZone);
    const since = url.searchParams.get('since');
    const rows = (
      await env.DB.prepare(
        `SELECT o.id, o.number, o.type, o.channel, o.status, o.table_label, o.lines, o.note, o.total, o.contact_ct, o.lang, o.created_at, o.accepted_at, o.closed_at, o.reject_reason, o.ext, u.display_name AS handled_by
           FROM orders o LEFT JOIN users u ON u.id = o.handled_by
          WHERE o.cafe_id = ?1 AND o.day = ?2 ${role === 'maintainer' ? 'AND o.is_test = 1' : ''} ${since ? 'AND (o.created_at > ?3 OR o.accepted_at > ?3 OR o.closed_at > ?3)' : ''}
          ORDER BY o.created_at DESC LIMIT 200`,
      )
        .bind(...(since ? [cafe.id, day, since] : [cafe.id, day]))
        .all()
    ).results;
    const keys = await loadKeys(env);
    const orders = [];
    for (const r of rows) {
      /** @type {{ firstName?: string, phone?: string } | null} */
      let contact = null;
      if (r.contact_ct && keys && role !== 'maintainer') {
        const c = await open(keys, String(r.contact_ct));
        // Staff see the first name; the phone only on open takeaway orders (ADR-0010).
        const open_ = !['served', 'rejected', 'unconfirmed', 'cancelled'].includes(
          String(r.status),
        );
        contact = {
          firstName: c.firstName,
          ...(r.type === 'takeaway' && open_ ? { phone: c.phone } : {}),
        };
      }
      orders.push({
        id: r.id,
        number: r.number,
        type: r.type,
        channel: r.channel,
        status: r.status,
        table: r.table_label,
        lines: JSON.parse(String(r.lines)),
        note: r.note,
        total: r.total,
        lang: r.lang,
        contact,
        createdAt: r.created_at,
        rejectReason: r.reject_reason,
        // Staff first names only ("Acceptée par Sami"), on every device (#16).
        handledBy: r.handled_by === null ? null : String(r.handled_by),
        // Modules' lines for the card, e.g. "Paiement : carte" (#29).
        cards: orderCards(cafe.config, JSON.parse(String(r.ext ?? '{}'))),
      });
    }
    const pause = await env.DB.prepare('SELECT ordering_paused_at FROM cafes WHERE id = ?1')
      .bind(cafe.id)
      .first();
    return json(200, {
      orders,
      serverTime: isoNow(now),
      role,
      paused: pause?.ordering_paused_at ? String(pause.ordering_paused_at) : null,
    });
  }

  if (route === 'orders/status' && write) {
    const id = String(input?.id ?? '');
    const next = String(input?.status ?? '');
    const row = await env.DB.prepare(
      'SELECT status, total, customer_id, is_test FROM orders WHERE id = ?1 AND cafe_id = ?2',
    )
      .bind(id, cafe.id)
      .first();
    if (!row) return problem(404, 'unknown_order');
    // A Maintainer handles test orders only, never a real customer's order (roles table).
    if (role === 'maintainer' && !row.is_test) return problem(403, 'forbidden');
    if (!(TRANSITIONS[String(row.status)] ?? []).includes(next))
      return problem(409, 'bad_transition');
    const at = isoNow(now);
    // A reason from the fixed list (#15): the customer reads it in their language.
    const reason =
      next === 'rejected' && REJECT_REASONS.includes(String(input?.reason))
        ? String(input.reason)
        : null;
    const done = await env.DB.prepare(
      `UPDATE orders SET status = ?1,
              accepted_at = CASE WHEN ?1 = 'accepted' THEN ?2 ELSE accepted_at END,
              closed_at = CASE WHEN ?1 IN ('served', 'rejected', 'unconfirmed') THEN ?2 ELSE closed_at END,
              reject_reason = COALESCE(?3, reject_reason),
              handled_by = ?7
        WHERE id = ?4 AND cafe_id = ?5 AND status = ?6`,
    )
      .bind(next, at, reason, id, cafe.id, String(row.status), account.id)
      .run();
    // Only the tap that changed the status runs the modules' hooks (a double tap adds nothing).
    if (Number(done?.meta?.changes ?? 1) === 1) {
      await runStatusChanged(
        env,
        cafe,
        {
          order: {
            id,
            total: Number(row.total),
            customerId: row.customer_id === null ? null : String(row.customer_id),
          },
          from: String(row.status),
          to: next,
          actor: { userId: account.id, role },
        },
        now,
      );
    }
    // The other devices stop alerting and show who took it (#16).
    await notifyHub(env, cafe.id, { type: 'status', id, status: next, by: account.displayName });
    return json(200, { id, status: next });
  }

  // Pause new orders in a rush, and resume (#29, US-17). Customers see "show your list to the
  // waiter" within a minute (cafés are cached 30 s per Worker). Not for Maintainers.
  if (route === 'ordering/pause' && write) {
    if (!['staff', 'manager', 'admin'].includes(role)) return problem(403, 'forbidden');
    const paused = input?.paused === true;
    await env.DB.batch([
      env.DB.prepare('UPDATE cafes SET ordering_paused_at = ?1 WHERE id = ?2').bind(
        paused ? isoNow(now) : null,
        cafe.id,
      ),
      env.DB.prepare(
        `INSERT INTO audit_log (id, category, action, cafe_id, target, actor, actor_role, at)
         VALUES (?1, 'ordering', ?2, ?3, ?3, ?4, ?5, ?6)`,
      ).bind(
        ulid(now.getTime()),
        paused ? 'pause' : 'resume',
        cafe.id,
        account.id,
        role,
        isoNow(now),
      ),
    ]);
    forgetCafe(cafe.slug);
    await notifyHub(env, cafe.id, { type: 'pause', paused });
    return json(200, { paused: paused ? isoNow(now) : null });
  }

  if (route === 'cafe' && !write) {
    return json(200, {
      slug: cafe.slug,
      name: cafe.config.names ?? null,
      role,
      // Only the modules whose staff panel this role may use (a Maintainer never sees loyalty
      // cards: they hold customers' phone numbers).
      modules: serverModules(cafe.config)
        .filter(
          ([, mod]) =>
            !mod.staff || Object.values(mod.staff.roles).some((roles) => roles.includes(role)),
        )
        .map(([key]) => key),
    });
  }

  // The café's tables and their permanent links (#30, ADR-0004), for the Tables tab: a Manager,
  // Maintainer or Admin checks a link or a card on screen. The link's host comes from the
  // deployment (PUBLIC_ORIGIN), never from code; on the single preview host it is this one.
  if (route === 'tables' && !write) {
    if (!['manager', 'maintainer', 'admin'].includes(role)) return problem(403, 'forbidden');
    const rows = (
      await env.DB.prepare(
        'SELECT label, check_code, active FROM tables WHERE cafe_id = ?1 ORDER BY label',
      )
        .bind(cafe.id)
        .all()
    ).results;
    const base = String(env.PUBLIC_ORIGIN || new URL(request.url).origin).replace(/\/+$/, '');
    const tables = rows
      .map((r) => ({
        label: String(r.label),
        active: Number(r.active) === 1,
        link: `${base}/${cafe.slug}/t/${encodeURIComponent(String(r.label))}?k=${encodeURIComponent(String(r.check_code))}`,
      }))
      // 1, 2, … 10, then T1, T2: numbers in order, then the rest.
      .sort((a, b) => a.label.localeCompare(b.label, 'fr', { numeric: true }));
    return json(200, { cafe: cafe.slug, name: cafe.config.names ?? null, tables });
  }

  if (route.startsWith('m/') && write) {
    return handleStaffModuleRoute(
      env,
      cafe,
      route.slice(2),
      input,
      { userId: account.id, role },
      now,
    );
  }

  if (route === 'menu' && !write) {
    return json(200, {
      menu: await menuSource(env.DB, cafe.id),
      rev: cafe.menuRev,
      role,
      languages: cafeLanguages(cafe.config.languages).enabled,
      // What the café's switched-on modules store per item, for the item's fields (#29).
      itemFields: Object.fromEntries(
        Object.entries(MODULE_CATALOG)
          .filter(
            ([key, m]) =>
              Object.keys(m.itemFields ?? {}).length &&
              cafe.config.modules?.[key]?.enabled === true,
          )
          .map(([key, m]) => [key, { title: m.title, fields: m.itemFields }]),
      ),
      // The café's published photos, when the photos module is on (#29, M-08).
      ...(cafe.config.modules?.photos?.enabled === true
        ? { photos: await cafePhotos(env.ASSETS, cafe.slug, new URL(request.url).origin) }
        : {}),
    });
  }

  if ((route === 'menu/variant' || route === 'menu/item') && write) {
    const id = String(input?.id ?? '');
    const table = route === 'menu/variant' ? 'variants' : 'items';
    const columns = table === 'variants' ? 'price, available' : 'available';
    const current = await env.DB.prepare(
      `SELECT ${columns} FROM ${table} WHERE id = ?1 AND cafe_id = ?2`,
    )
      .bind(id, cafe.id)
      .first();
    if (!current) return problem(404, 'unknown_item');
    /** @type {import('./d1.d.js').D1PreparedStatement[]} */
    const writes = [];
    const changes = [];
    if (input && 'price' in input) {
      if (route !== 'menu/variant') return problem(400, 'bad_request');
      if (!PRICES.includes(role)) return problem(403, 'forbidden');
      const price = input.price;
      if (!Number.isSafeInteger(price) || price < 0 || price > 9_999_999)
        return problem(422, 'bad_price');
      writes.push(
        env.DB.prepare('UPDATE variants SET price = ?1 WHERE id = ?2 AND cafe_id = ?3').bind(
          price,
          id,
          cafe.id,
        ),
      );
      changes.push({ entity: 'variant', id, field: 'price', before: current.price, after: price });
    }
    if (input && 'available' in input) {
      const available = Boolean(input.available);
      writes.push(
        env.DB.prepare(`UPDATE ${table} SET available = ?1 WHERE id = ?2 AND cafe_id = ?3`).bind(
          available ? 1 : 0,
          id,
          cafe.id,
        ),
      );
      changes.push({
        entity: table === 'variants' ? 'variant' : 'item',
        id,
        field: 'available',
        before: Boolean(current.available),
        after: available,
      });
    }
    if (!writes.length) return problem(400, 'bad_request');
    const rev = await publishChange(env.DB, {
      cafeId: cafe.id,
      release: cafe.pinnedRelease,
      writes,
      changes,
      actorRole: role,
      actor: account.id,
      now,
    });
    await env.DB.prepare(
      `INSERT INTO audit_log (id, category, action, cafe_id, target, actor, actor_role, at) VALUES (?1, 'menu', ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
      .bind(
        ulid(now.getTime()),
        changes.map((c) => c.field).join(','),
        cafe.id,
        id,
        account.id,
        role,
        isoNow(now),
      )
      .run();
    clearCaches();
    return json(200, { rev });
  }
  return problem(404, 'not_found');
}
