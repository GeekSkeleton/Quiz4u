// Quiz4U service worker: makes the app installable and opens offline to the last version.
// Never caches /api/ (AI, images) or other sites (Firebase, Wikimedia), so live features are untouched.
const V='quiz4u-v3',CORE=['/','/wiki-images.js','/manifest.json','/icon-192.png','/icon-512.png','/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!='GET'||u.origin!=location.origin||u.pathname.startsWith('/api/'))return;
  // pages: always try the network first so updates show immediately; fall back to the saved copy offline
  if(r.mode=='navigate'){e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put('/',c));return res}).catch(()=>caches.match('/')));return}
  // other own files (script, icons): network first, saved copy if offline
  e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res}).catch(()=>caches.match(r)));
});
