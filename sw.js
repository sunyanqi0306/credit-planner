// 有網路時拿最新版，沒網路或太慢時用存下來的
const C = 'credit-planner-v3', O = 'credit-planner-ocr-1', FILES = ['./', 'style.css', 'pwa.css', 'app.js', 'engine.js', 'data.js', 'scan.js', 'fold.js', 'pwa.js', 'cloud.js', 'fb.js', 'firebase-config.js', 'fb/firebase-app.js', 'fb/firebase-auth.js', 'fb/firebase-firestore.js', 'manifest.webmanifest', 'courses-1151.json', 'courses-1152.json', 'icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('credit-planner-') && k !== C && k !== O).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  const font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname); if (u.origin !== location.origin && !font) return;
  // 辨識工具很大又不常變，下載過就直接用
  if (u.origin === location.origin && u.pathname.includes('/ocr/')) return e.respondWith((async () => { const c = await caches.open(O), hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) e.waitUntil(c.put(e.request, r.clone())); return r; })());
  e.respondWith((async () => {
    const c = await caches.open(C), hit = await c.match(e.request, { ignoreSearch: !font });
    if (font && hit) return hit;
    const net = fetch(e.request).then(r => { if (r.ok) e.waitUntil(c.put(font ? e.request : u.origin + u.pathname, r.clone())); return r; });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(() => r(hit), 4000))]);
  })());
});
