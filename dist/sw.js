const CACHE='wilderness-467f9a58e18d';
const FILES=["./","./app/main.js","./core/rng.js","./icon.svg","./index.html","./manifest.webmanifest","./presentation/render.js","./simulation/simulation.js","./storage/indexedDb.js","./storage/saveQueue.js","./storage/schema.js","./style.css","./world/world.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('wilderness-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(e.request);if(hit)return hit;try{return await fetch(e.request)}catch(err){if(e.request.mode==='navigate')return (await c.match('./index.html'))||Response.error();return Response.error()}}))});
