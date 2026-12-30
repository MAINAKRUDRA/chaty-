// Cache only the public offline screen and its styles. Never store API responses or chats.
const CACHE='chaty-offline-v1';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(['/offline.html','/style.css']))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('chaty-offline-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
  if(event.request.method==='GET'&&event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin)
    event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')));
  else if(event.request.method==='GET'&&new URL(event.request.url).origin===self.location.origin&&new URL(event.request.url).pathname==='/style.css')
    event.respondWith(fetch(event.request).catch(()=>caches.match('/style.css')));
});
