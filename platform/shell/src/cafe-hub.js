// @ts-check
/**
 * The café hub (issue #16, US-45, ADR-0007, architecture overview): one Durable Object per café
 * that keeps the staff devices connected over hibernating WebSockets and pushes them a short
 * message when something happens (a new order, a status change, a pause). Devices then fetch
 * the orders as usual. Pushes cost no request; a sleeping hub costs nothing (spike 0005: two
 * sockets kept through hibernation on the free plan).
 *
 * Since D-073 a customer's phone waiting for its order joins too, on its own line (tag
 * `o:<order id>`): it hears only its own order's status and ready time, never the staff's
 * messages, and staff never hear it. One connection per wait instead of a check every few
 * seconds keeps the live waiting screen within the free plan.
 *
 *   GET  /connect               (WebSocket)  a signed-in staff device; the Worker checked who
 *   GET  /connect?order=<id>    (WebSocket)  a customer's phone waiting for that order
 *   POST /notify      { type, ... }  sent to every staff device of the café
 *   POST /notify-order?id=<id>       sent to the phones waiting for that order
 *   GET  /presence    { devices, lastSeen }  how many staff devices are connected, and since
 *                                            when none
 *
 * Messages carry no personal data: an order's id and number, a status, a ready time, a staff
 * first name (staff only).
 * "ping" is answered "pong" without waking the hub (auto-response), so devices can keep their
 * connection alive cheaply.
 *
 * Worker side: `notifyHub` (never fails an order), `liveRoute` (signs the device in to the hub).
 */
import { json, problem } from './http.js';
import { currentAccount, roleIn } from './auth.js';
import { resolveCafe } from './cafes.js';

/**
 * @typedef {object} HubState   what the runtime gives a Durable Object (the parts used here)
 * @property {(ws: WebSocket, tags?: string[]) => void} acceptWebSocket
 * @property {(tag?: string) => WebSocket[]} getWebSockets
 * @property {(pair: unknown) => void} [setWebSocketAutoResponse]
 * @property {{ get: (k: string) => Promise<any>, put: (k: string, v: any) => Promise<void> }} storage
 */

/** The tag of staff devices' sockets; a customer's is `o:<order id>`. */
const STAFF_TAG = 'staff';

export class CafeHub {
  /** @param {HubState} ctx @param {unknown} env */
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    const Pair = /** @type {any} */ (globalThis).WebSocketRequestResponsePair;
    if (typeof Pair === 'function' && ctx.setWebSocketAutoResponse)
      ctx.setWebSocketAutoResponse(new Pair('ping', 'pong'));
  }

  /** @param {Request} request */
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/connect') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
        return new Response('expected a WebSocket', { status: 426 });
      const WSPair = /** @type {any} */ (globalThis).WebSocketPair;
      const [client, server] = Object.values(new WSPair());
      const order = url.searchParams.get('order');
      if (order) this.ctx.acceptWebSocket(server, [`o:${order}`]);
      else {
        this.ctx.acceptWebSocket(server, [STAFF_TAG]);
        await this.seen();
      }
      // `webSocket` is the Workers runtime's own Response option.
      return new Response(null, /** @type {ResponseInit} */ ({ status: 101, webSocket: client }));
    }
    if (url.pathname === '/notify' && request.method === 'POST') {
      const text = (await request.text()).slice(0, 1000);
      let sent = 0;
      for (const ws of this.ctx.getWebSockets(STAFF_TAG)) {
        try {
          ws.send(text);
          sent += 1;
        } catch {
          /* a socket closing: it reconnects and fetches */
        }
      }
      return json(200, { sent });
    }
    if (url.pathname === '/notify-order' && request.method === 'POST') {
      const text = (await request.text()).slice(0, 500);
      let sent = 0;
      // After the last news of an order (served, refused, cancelled) its line is closed.
      const last = /"status":"(served|rejected|cancelled)"/.test(text);
      for (const ws of this.ctx.getWebSockets(`o:${url.searchParams.get('id') ?? ''}`)) {
        try {
          ws.send(text);
          sent += 1;
          if (last) ws.close(1000, 'order closed');
        } catch {
          /* the phone reconnects and asks */
        }
      }
      return json(200, { sent });
    }
    if (url.pathname === '/presence') {
      const devices = this.ctx.getWebSockets(STAFF_TAG).length;
      if (devices) await this.seen();
      return json(200, { devices, lastSeen: (await this.ctx.storage.get('lastSeen')) ?? null });
    }
    return new Response('not found', { status: 404 });
  }

  /** A device was connected until now. */
  async seen() {
    await this.ctx.storage.put('lastSeen', new Date().toISOString());
  }

  /** @param {WebSocket} ws @param {string | ArrayBuffer} message */
  async webSocketMessage(ws, message) {
    if (message === 'ping') ws.send('pong');
  }

  /** @param {WebSocket} ws @param {number} code @param {string} reason */
  async webSocketClose(ws, code, reason) {
    if (this.isStaff(ws)) await this.seen();
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
  }

  /** @param {WebSocket} ws */
  async webSocketError(ws) {
    if (this.isStaff(ws)) await this.seen();
  }

  /** @param {WebSocket} ws */
  isStaff(ws) {
    const tags = /** @type {any} */ (this.ctx).getTags?.(ws);
    return !Array.isArray(tags) || tags.includes(STAFF_TAG);
  }
}

/**
 * @typedef {{ CAFE_HUB?: { idFromName: (n: string) => unknown,
 *   get: (id: unknown) => { fetch: (input: string | Request, init?: RequestInit) => Promise<Response> } } }} HubEnv
 */

/**
 * The hub of a café, or null where there is none (local dev server, tests).
 * @param {object} env   the Worker's env, with or without CAFE_HUB
 * @param {string} cafeId
 */
export function hubOf(env, cafeId) {
  const ns = /** @type {HubEnv} */ (env).CAFE_HUB;
  return ns ? ns.get(ns.idFromName(cafeId)) : null;
}

/**
 * Tells the café's staff devices that something changed. Never throws: an order is stored
 * whether or not a device hears about it (devices also check every minute).
 * @param {object} env
 * @param {string} cafeId
 * @param {{ type: 'order' | 'status' | 'pause', [k: string]: unknown }} event
 */
export async function notifyHub(env, cafeId, event) {
  const hub = hubOf(env, cafeId);
  if (!hub) return;
  try {
    await hub.fetch('https://hub/notify', { method: 'POST', body: JSON.stringify(event) });
  } catch (err) {
    console.error('café hub not reached', err);
  }
}

/**
 * Tells the phones waiting for an order its new status and ready time (D-073). Never throws.
 * @param {object} env
 * @param {string} cafeId
 * @param {string} orderId
 * @param {{ status: string, readyBy?: string | null, reason?: string }} message
 */
export async function notifyOrder(env, cafeId, orderId, message) {
  const hub = hubOf(env, cafeId);
  if (!hub) return;
  try {
    await hub.fetch(`https://hub/notify-order?id=${encodeURIComponent(orderId)}`, {
      method: 'POST',
      body: JSON.stringify(message),
    });
  } catch (err) {
    console.error('café hub not reached', err);
  }
}

const LIVE = ['staff', 'manager', 'admin', 'maintainer'];

/**
 *   GET /admin/api/live?cafe=<slug>            (WebSocket) a staff device joins its café's hub
 *   GET /admin/api/live/presence?cafe=<slug>   Manager, Admin: devices connected now, last seen
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {string} route
 * @param {Date} [now]
 */
export async function liveRoute(request, env, route, now = new Date()) {
  if (request.method !== 'GET') return problem(405, 'method_not_allowed');
  const url = new URL(request.url);
  // A WebSocket from another site must not ride on a staff cookie.
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return problem(403, 'forbidden');
  const account = await currentAccount(request, env, now);
  if (!account) return problem(401, 'signed_out');
  const cafe = await resolveCafe(env.DB, url.searchParams.get('cafe') ?? '', now.getTime());
  if (!cafe) return problem(404, 'unknown_cafe');
  const role = roleIn(account, cafe.id);
  if (!role || !LIVE.includes(role)) return problem(403, 'forbidden');
  const hub = hubOf(env, cafe.id);
  if (!hub) return problem(501, 'no_hub');
  if (route === 'live/presence') {
    if (!['manager', 'admin'].includes(role)) return problem(403, 'forbidden');
    return hub.fetch('https://hub/presence');
  }
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
    return problem(426, 'websocket_expected');
  return hub.fetch(new Request('https://hub/connect', request));
}
