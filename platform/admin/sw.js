// @ts-check
/**
 * The staff app's service worker (D-073): it lets the app show late-order reminders as phone
 * notifications (Android shows a page's notifications only through one). It caches nothing and
 * answers no request: the app always talks to the server. A tap on a notification brings the
 * staff app to the front, or opens it.
 */
/// <reference lib="webworker" />
const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

sw.addEventListener('install', () => {
  sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname.startsWith('/admin'));
      return open ? open.focus() : sw.clients.openWindow('/admin/');
    }),
  );
});
