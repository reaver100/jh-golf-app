/* 라싸 골프 GPS - 서비스 워커 (오프라인에서도 동작) */
const SHELL = 'golf-shell-v106';
const FILES = ['./', './index.html', './style.css?v=78', './app.js?v=78', './course.js?v=78',
  './manifest.webmanifest?v=78', './icon-192.png', './icon-512.png', './icon-maskable.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.indexOf('golf-') === 0 && k !== SHELL && k !== 'golf-tiles').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname === 'api.vworld.kr') {                           // 위성 타일: 캐시 우선
    e.respondWith(caches.open('golf-tiles').then(c =>
      c.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
        return res;
      }).catch(() => hit))));
    return;
  }
  if (u.origin !== self.location.origin) return;                  // 그 밖의 외부 요청은 통과
  e.respondWith(
    fetch(new Request(req.url, { cache: 'no-store' }))
      .then(res => { if (res && res.ok) caches.open(SHELL).then(c => c.put(req, res.clone())); return res; })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
