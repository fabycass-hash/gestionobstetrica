import { readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
process.chdir("dist-mobile");
const paths = readdirSync(".", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => f.parentPath + "/" + f.name);
const hash = createHash("sha256");
for (const path of paths) hash.update(path).update(readFileSync(path));
writeFileSync(
  "sw.js",
  `
const name='ayelen-static-${hash.digest("hex")}'
const files=${JSON.stringify(paths)}.map(path=>new URL(path,self.registration.scope).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(cache=>cache.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('ayelen-static-')&&k!==name)await caches.delete(k)
 await clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const url=e.request.url===self.registration.scope?self.registration.scope+'index.html':e.request.url
 if(e.request.method==='GET'&&files.includes(url))e.respondWith(caches.open(name).then(async cache=>(await cache.match(url))||fetch(e.request)))
})
`,
);
