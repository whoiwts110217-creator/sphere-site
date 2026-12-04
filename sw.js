/* SPHERE offline helper.
   After one visit, the front door and the watch open without a signal.
   Pages always come from the network first, so a connection always gets the newest version;
   the cached copy is only used when the network fails. tests/stamp.py writes VERSION and SHELL. */
const VERSION = 'c17be1ea97';
const SHELL = ["./", "site.css?v=b35cff5421", "site.js?v=174c3d6110", "spin.js?v=115da1498d", "clock.js?v=f96b3670dd", "stopwatch.js?v=d2593a9708", "cgi-sys/defaultwebpage.cgi/index.html", "404.html", "fonts/big-shoulders-display.woff2", "fonts/atkinson-hyperlegible-400.woff2", "fonts/atkinson-hyperlegible-700.woff2", "favicon.svg", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "manifest.webmanifest"];
const CACHE = `sphere-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))   // reuses what the first visit already downloaded
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sphere-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const home = new URL('./', self.location).pathname;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && url.pathname === home) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.open(CACHE).then((cache) => cache.match(url.pathname === home || url.pathname === home + 'index.html' ? './' : '404.html')))
    );
    return;
  }
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
