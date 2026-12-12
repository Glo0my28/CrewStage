// CrewStage Service Worker: Offline-Modus und Push im Hintergrund.
// Liegt direkt neben der index.html im Repository.
const SHELL = 'tk-shell-v1';
const RUNTIME = 'tk-runtime-v1';
const FILES = ['./', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(FILES.map(u => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL && k !== RUNTIME) await caches.delete(k);
    await self.clients.claim();
  })());
});

const okResp = r => r && (r.ok || r.type === 'opaque');
const isLib = u =>
  (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) ||
  u.hostname === 'cdnjs.cloudflare.com' || u.hostname === 'cdn.jsdelivr.net' ||
  u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);

  if (u.origin === location.origin) {
    // Seite: erst Netz (damit Updates sofort kommen), sonst gespeicherte Kopie
    if (r.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')) {
      e.respondWith((async () => {
        try {
          const n = await fetch(r, { cache: 'no-store' });
          if (okResp(n)) { const c = await caches.open(SHELL); c.put(u.pathname.endsWith('/index.html') ? r : new Request('./index.html'), n.clone()).catch(() => {}); }
          return n;
        } catch (_) {
          return (await caches.match(r, { ignoreSearch: true })) || (await caches.match('./index.html')) || Response.error();
        }
      })());
      return;
    }
    // Übrige Dateien (Icons, Manifest): gespeicherte Kopie sofort, im Hintergrund erneuern
    e.respondWith((async () => {
      const c = await caches.open(SHELL), hit = await c.match(r);
      const net = fetch(r).then(n => { if (okResp(n)) c.put(r, n.clone()).catch(() => {}); return n; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
    return;
  }

  // Firebase-Bibliothek, PDF-Leser, QR-Code, Schriften: einmal laden, danach offline
  if (isLib(u)) {
    e.respondWith((async () => {
      const c = await caches.open(RUNTIME), hit = await c.match(r);
      if (hit) return hit;
      try { const n = await fetch(r); if (okResp(n)) c.put(r, n.clone()).catch(() => {}); return n; }
      catch (_) { return Response.error(); }
    })());
  }
});

// ---- Push im Hintergrund ----
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { try { d = { notification: { body: e.data.text() } }; } catch (__) {} }
  const n = d.notification || {}, x = d.data || {};
  const title = n.title || x.title || 'CrewStage';
  e.waitUntil(self.registration.showNotification(title, {
    body: n.body || x.body || '',
    icon: n.icon || 'icons/icon-192.png',
    badge: 'icons/favicon-32.png',
    tag: 'tk-push',
    data: { url: x.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of cs) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  })());
});
