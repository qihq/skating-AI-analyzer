const shell='icebuddy-studio-offline-v2';
self.addEventListener('install',e=>e.waitUntil(caches.open(shell).then(c=>c.addAll(['/offline.html','/brand.svg']))));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  if(new URL(e.request.url).pathname.startsWith('/api/'))return;
  if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.open(shell).then(c=>c.match('/offline.html'))));
  else if(new URL(e.request.url).pathname==='/brand.svg')e.respondWith(caches.open(shell).then(c=>c.match('/brand.svg')).then(r=>r||fetch(e.request)));
});
