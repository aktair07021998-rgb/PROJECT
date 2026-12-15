// Cache one complete release; never mix a live HTML shell with cached scripts.
const SCOPE=self.registration.scope;
const PREFIX='monastery-editor-mobile-print-'+encodeURIComponent(SCOPE)+'-';
const CACHE=PREFIX+'0.1.32-v1';
const ASSETS=['./','./index.html','./manifest-0130.webmanifest','./pwa-0130.js','./icon-192-0130.png','./icon-512-0130.png','./manifest.webmanifest','./pwa.js','./icon-192.png','./icon-512.png'];
const urls=new Set(ASSETS.map(path=>new URL(path,SCOPE).href));
const shell=new URL('index.html',SCOPE).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{await cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})));}
  catch(error){await caches.delete(CACHE);throw error;}
  // Let existing editing sessions finish before activating the next release.
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(SCOPE))return;
  const url=new URL(req.url);
  // Only serve the editor root and index; unrelated scoped URLs keep normal semantics.
  const navigation=req.mode==='navigate'&&(url.pathname===new URL(SCOPE).pathname||url.pathname===new URL(shell).pathname);
  if(!navigation&&!urls.has(req.url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const hit=await cache.match(navigation?shell:req.url);
    return hit||fetch(req);
  })());
});
