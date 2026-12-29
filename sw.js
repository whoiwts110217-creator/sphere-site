/* Public landing only. Private routes are never fetched or cached by this worker. */
const CACHE='sphere-galaxy-20261228-v2';
const SHELL=['/','/wise-sky.jpg','/favicon.svg','/fonts/big-shoulders-display.woff2','/fonts/atkinson-hyperlegible-400.woff2','/fonts/atkinson-hyperlegible-700.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([
 caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sphere-')&&k!==CACHE).map(k=>caches.delete(k)))),
 self.registration.navigationPreload?.enable().catch(()=>{})
]).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin)return;
 if(q.mode==='navigate'){
  if(u.pathname!=='/'&&u.pathname!=='/index.html')return;
  // Preload starts before worker startup; never leave an existing cached home behind a slow network.
  const cache=caches.open(CACHE);
  const network=(async()=>{let r;try{r=await e.preloadResponse;}catch{}if(!r)r=await fetch(q);if(r.ok){const copy=r.clone();await(await cache).put('/',copy);}return r;})();
  e.waitUntil(network.catch(()=>{}));
  e.respondWith((async()=>{const cached=await(await cache).match('/');if(!cached)return network;return Promise.race([network.catch(()=>cached),new Promise(resolve=>setTimeout(()=>resolve(cached),1800))]);})());
  return;
 }
 if(SHELL.includes(u.pathname+u.search))e.respondWith(caches.open(CACHE).then(c=>c.match(q).then(hit=>hit||fetch(q))));
});
