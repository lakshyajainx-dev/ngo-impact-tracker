// Lets the log form open with no signal. Only the form page and the app's own files are kept.
const FILES = ['/style.css', '/app.js', '/icon.svg', '/fonts/anek-latin-latin-wght-normal.woff2', '/fonts/anek-latin-latin-ext-wght-normal.woff2'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('files').then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), log = u.pathname === '/log';
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (!log && !FILES.includes(u.pathname) && e.request.mode !== 'navigate') return;
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r.ok && !r.redirected && (log || FILES.includes(u.pathname))) (await caches.open(log ? 'pages' : 'files')).put(u.pathname, r.clone());
      return r;
    } catch {
      const hit = await caches.match(u.pathname) ?? (e.request.mode === 'navigate' && await caches.match('/log'));
      return hit || new Response('You are offline. Open the app once with a connection, then the log form will work anywhere.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
  })());
});
