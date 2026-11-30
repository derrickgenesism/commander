/* Commander — Service Worker
   Provides offline support and push notification display.
*/
const CACHE = 'commander-v1';
const PRECACHE = [
  '/',
  '/index.html',
  '/app.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;700;800&family=DM+Sans:wght@400;500;700&display=swap',
];

// ── Install: pre-cache shell ───────────────────────────────────────────────
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE).catch(err => console.warn('[SW] Precache partial fail:', err)))
  );
});

// ── Activate: clean old caches ────────────────────────────────────────────
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: network-first for API, cache-first for assets ─────────────────
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // API calls: network only (no caching)
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(e.request).catch(() => new Response(JSON.stringify({ error: 'Offline' }), {
      headers: { 'Content-Type': 'application/json' }
    })));
    return;
  }

  // App shell: cache-first with network fallback
  e.respondWith(
    caches.match(e.request).then(cached => {
      const fetched = fetch(e.request).then(response => {
        if (response && response.status === 200 && e.request.method === 'GET') {
          const clone = response.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return response;
      }).catch(() => cached);
      return cached || fetched;
    })
  );
});

// ── Push: display the notification ────────────────────────────────────────
self.addEventListener('push', e => {
  let data = { title: 'Commander', body: 'You have a new alert.' };
  try { data = JSON.parse(e.data.text()); } catch {}

  e.waitUntil(
    self.registration.showNotification(data.title, {
      body:   data.body,
      icon:   '/icons/icon-192.png',
      badge:  '/icons/icon-96.png',
      vibrate:[200, 100, 200],
      data:   data,
      actions:[{ action: 'open', title: 'Open Commander' }],
    })
  );
});

// ── Notification click: open the app ─────────────────────────────────────
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      const existing = clients.find(c => c.url.includes(self.location.origin));
      if (existing) return existing.focus();
      return self.clients.openWindow('/');
    })
  );
});
