const CACHE='monastery-editor-mobile-print-0.1.30-v1';
const ASSETS=['./','./index.html','./manifest-0130.webmanifest','./pwa-0130.js','./icon-192-0130.png','./icon-512-0130.png','./manifest.webmanifest','./pwa.js','./icon-192.png','./icon-512.png'];
const scope=self.registration.scope;
const urls=new Set(ASSETS.map(path=>new URL(path,scope).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(ASSETS.map(path=>new Request(new URL(path,scope),{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>key.startsWith('monastery-editor-mobile-print-')&&key!==CACHE).map(key=>caches.delete(key)));await self.clients.claim();})()));
self.addEventListener('fetch',event=>{const req=event.request;if(req.method!=='GET'||!req.url.startsWith(scope))return;if(req.mode==='navigate'||urls.has(req.url)){event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const res=await fetch(req,{cache:'no-cache'});if(res.ok&&urls.has(req.url))await cache.put(req,res.clone());return res;}catch(_){return (await cache.match(req))||(req.mode==='navigate'&&await cache.match(new URL('index.html',scope).href))||Response.error();}})());}});
