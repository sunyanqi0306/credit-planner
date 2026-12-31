// 每個檔案用內容的指紋存放：整批新檔都下載並核對過才換版，沒變的檔案不重新下載
const FILES = {"app.js":"e09408c985fc04ce","cloud.js":"da7b960a620760f5","courses-1131.json":"d5445d287c07c82a","courses-1132.json":"0873c1752db0a71d","courses-1141.json":"62b82bdcce280d81","courses-1142.json":"e4cdc16754a2d384","courses-1151.json":"962cfcabe70aceaa","courses-1152.json":"f8daf388cbde4a8a","data.js":"ed4ecd99af6e9fac","engine.js":"648f2d2734b2a0d7","fb.js":"c462c0665af22f51","fb/firebase-app.js":"ac21ef9eabcc5bc7","fb/firebase-auth.js":"dddd14022f4329ed","fb/firebase-firestore.js":"530168bcb4067902","firebase-config.js":"3bfa9769b258784f","fold.js":"26e08fccac06438f","icon-180.png":"81584f32e9a1d586","icon-192.png":"29df4bc6e08bbf9e","icon-512.png":"625d45384fb6252a","index.html":"29dcf15887564d5c","manifest.webmanifest":"7af1e37facbdf17f","pwa.css":"3839d5a0c64c4f8b","pwa.js":"4a2f36c3ffb81d2f","scan.js":"16185428e39de254","style.css":"97b0f16ebc22d980"}; // 由 scripts/stamp-sw.mjs 填入
const C = 'credit-planner-app', O = 'credit-planner-ocr-1', F = 'credit-planner-font', url = f => new URL(`${f}?h=${FILES[f]}`, registration.scope).href;
const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
async function get(c, f) {
  const u = url(f); if (await c.match(u)) return; const r = await fetch(u, { cache: 'no-store' }), b = await r.clone().arrayBuffer();
  if (!r.ok || await sha(b) !== FILES[f]) throw Error('還沒更新好：' + f); await c.put(u, r);
}
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => Promise.all(Object.keys(FILES).map(f => get(c, f))))));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('credit-planner-') && ![C, O, F].includes(k)) await caches.delete(k);
  const c = await caches.open(C), keep = new Set(Object.keys(FILES).map(url)); for (const q of await c.keys()) if (!keep.has(q.url)) await c.delete(q);
  await clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  const once = async n => { const c = await caches.open(n), hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) e.waitUntil(c.put(e.request, r.clone())); return r; };
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(once(F));
  if (!u.href.startsWith(registration.scope)) return;
  const f = u.pathname.slice(new URL(registration.scope).pathname.length) || 'index.html';
  if (f.startsWith('ocr/')) return e.respondWith(once(O)); // 辨識工具很大又不常變，用到才下載
  if (FILES[f]) e.respondWith(caches.open(C).then(c => c.match(url(f))).then(r => r || fetch(e.request)));
});
