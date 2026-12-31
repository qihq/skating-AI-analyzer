const shell='icebuddy-studio-offline-v7';
const retired=['icebuddy-shell-v1','icebuddy-studio-offline-v1','icebuddy-studio-offline-v2','icebuddy-studio-offline-v3','icebuddy-studio-offline-v4','icebuddy-studio-offline-v5','icebuddy-studio-offline-v6'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(shell);
  await cache.addAll(['/offline.html','/brand.svg'].map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  await Promise.all(retired.map(name=>caches.delete(name)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  if(new URL(e.request.url).pathname.startsWith('/api/'))return;
  if(e.request.mode==='navigate')e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>caches.open(shell).then(c=>c.match('/offline.html'))));
  else if(new URL(e.request.url).pathname==='/brand.svg')e.respondWith(caches.open(shell).then(c=>c.match('/brand.svg')).then(r=>r||fetch(e.request)));
});
