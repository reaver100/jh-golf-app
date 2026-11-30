/* 라싸 골프 GPS - 서비스 워커 (오프라인에서도 동작) */
const SHELL = 'golf-shell-v3';
const FILES = ['./', './index.html', './style.css?v=3', './app.js?v=3', './course.js?v=3',
  './manifest.webmanifest?v=3', './icon-192.png', './icon-512.png', './icon-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.indexOf('golf-') === 0 && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;   // 공개 지도 조회는 그대로 통과
  e.respondWith(
    fetch(new Request(req.url, { cache: 'no-store' }))
      .then(res => { if (res && res.ok) caches.open(SHELL).then(c => c.put(req, res.clone())); return res; })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
