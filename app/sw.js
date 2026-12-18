// Orbit Web-App: Hintergrund-Helfer – nötig für "Als App installieren" und für Benachrichtigungen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* alles normal aus dem Netz laden */ });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const conv = e.notification.data && e.notification.data.conv;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = list.find((c) => c.url.includes('/app/'));
    if (app) { await app.focus(); if (conv) app.postMessage({ conv }); return; }
    await self.clients.openWindow(conv ? `./?conv=${conv}` : './');
  })());
});
