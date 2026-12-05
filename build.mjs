import { cpSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
cpSync('public', 'dist', { recursive: true });
// Phaser's own ESM build, resolved by the import map in index.html (no bundler). MIT: ship its license alongside.
cpSync('node_modules/phaser/dist/phaser.esm.min.js', 'dist/vendor/phaser.js');
cpSync('node_modules/phaser/LICENSE.md', 'dist/vendor/phaser.LICENSE.md');
// Recursive: compiled modules live in subfolders (app/, world/, ...). '/' separators for URLs on every OS.
const files = readdirSync('dist', { recursive: true }).map(f => String(f).split('\\').join('/'))
  .filter(f => f !== 'sw.js' && statSync('dist/' + f).isFile()).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync('dist/' + f));
// Precache with cache:'reload': GitHub Pages sends max-age=600, and the HTTP cache must not leak old files into a new version.
const worker = `self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));\nself.addEventListener('message',e=>{if(e.data==='apply')self.skipWaiting()});\nself.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('wilderness-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));\nself.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(e.request);if(hit)return hit;try{return await fetch(e.request)}catch(err){if(e.request.mode==='navigate')return (await c.match('./index.html'))||Response.error();return Response.error()}}))});\n`;
// The worker's own code is part of the version: a worker-only change must not reuse (and overwrite) the live cache.
hash.update(worker);
writeFileSync('dist/sw.js', `const CACHE='wilderness-${hash.digest('hex').slice(0, 12)}';\nconst FILES=${JSON.stringify(['./', ...files.map(f => './' + f)])};\n${worker}`);
