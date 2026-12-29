/* Public landing only. Do not retain old cached control document or protected portal data. */
const CACHE='sphere-galaxy-20261228-v1';
const SHELL=['/','/index.html','/galaxy.css?v=1','/galaxy.js?v=1','/wise-sky.jpg','/favicon.svg','/fonts/big-shoulders-display.woff2','/fonts/atkinson-hyperlegible-400.woff2','/fonts/atkinson-hyperlegible-700.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sphere-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;
 if(q.mode==='navigate'){if(u.pathname!=='/'&&u.pathname!=='/index.html')return;e.respondWith(fetch(q).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put('/',copy));}return r;}).catch(()=>caches.open(CACHE).then(c=>c.match('/'))));return;}
 if(SHELL.includes(u.pathname+u.search))e.respondWith(caches.open(CACHE).then(c=>c.match(q).then(hit=>hit||fetch(q))));
});
