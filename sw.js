// 只快取 App 外殼與 Leaflet；TDX API 與地圖圖磚一律走網路（即時資料不可用舊的）
const CACHE = 'kbus-shell-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const CDN = ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL).catch(() => {});
    await Promise.all(CDN.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isShell = url.origin === location.origin;
  const isCdn = CDN.includes(req.url) || url.hostname === 'unpkg.com';
  if (!isShell && !isCdn) return;            // TDX / OSM 等直接走網路
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (isShell) {                              // App 外殼：網路優先，離線才用快取（更新會立刻生效）
      try {
        const r = await fetch(req);
        if (r && r.ok) c.put(req, r.clone());
        return r;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true })) || new Response('離線中，且尚無快取', { status: 503 });
      }
    }
    const hit = await c.match(req);             // Leaflet：快取優先
    if (hit) return hit;
    try { const r = await fetch(req); if (r && r.ok) c.put(req, r.clone()); return r; }
    catch (err) { return new Response('離線中，且尚無快取', { status: 503 }); }
  })());
});
