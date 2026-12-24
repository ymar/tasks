// Shows reminders and opens the task on a tap. No fetch handler on purpose: pages always come
// from the network, so Cloudflare Access keeps working as before.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const n = event.data?.json().notification ?? { title: 'Reminder' };
  event.waitUntil(
    self.registration.showNotification(n.title, { body: n.body, tag: n.tag, lang: n.lang, icon: '/icon-192.png', data: { url: n.navigate ?? '/' } }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' });
      if (open) {
        await open.focus();
        // Refused when the page isn't controlled yet; then a new window does it.
        if (await open.navigate(url).catch(() => null)) return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
