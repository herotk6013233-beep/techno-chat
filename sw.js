const CACHE='techno-chat-v4';
const CORE=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(CORE);await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>key.startsWith('techno-chat-')&&key!==CACHE).map(key=>caches.delete(key)));await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
  const path=new URL(request.url).pathname;
  const isAppFile=path.endsWith('/')||/\.(html|js|css|webmanifest)$/.test(path);
  if(!isAppFile)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{const fresh=await fetch(request,{cache:'no-store'});if(fresh.ok)cache.put(request,fresh.clone());return fresh;}
    catch(error){const cached=await cache.match(request);if(cached)return cached;throw error;}
  })());
});
