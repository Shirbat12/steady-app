/* Steady service worker.
 * - Push: shows Coach messages (iOS requires the app to be added to the Home Screen).
 * - Offline: TODO(claude-code, phase 3) cache the app shell and queue set/meal logs in IndexedDB,
 *   then replay them when online. Each log carries a client_id so replays are idempotent.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'Coach', body: 'New message' };
  event.waitUntil(
    self.registration.showNotification(data.title || 'Coach', {
      body: data.body,
      tag: data.tag,
      data: { url: data.url || '/coach' },
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.openWindow(url));
});
