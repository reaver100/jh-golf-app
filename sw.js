/* 골프 GPS - 서비스 워커 (오프라인에서도 동작) */
const SHELL = 'golf-shell-v125';
const V = '125';                 // index.html의 ?v= 와 반드시 같아야 한다
const FILES = ['./', './index.html', './style.css?v=' + V, './app.js?v=' + V,
  './course.js?v=' + V, './manifest.webmanifest?v=' + V,
  './icon-192.png', './icon-512.png', './icon-maskable.png'];
const IMG = 'golf-img';          // 코스 공략 그림 — 한 번 받으면 계속 쓴다
/* 그림을 가져오는 골프장 홈페이지들 */
const IMG_HOST = ['route52cc.com', 'www.route52cc.com',
  'monarchcc.co.kr', 'www.monarchcc.co.kr', 'coveswing.com', 'www.coveswing.com',
  'yongincc.com', 'www.yongincc.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.indexOf('golf-') === 0 && k !== SHELL && k !== IMG)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  /* 코스 공략 그림: 캐시 우선. 바뀌는 그림이 아니라서 한 번 받으면 그걸 쓴다.
     카카오 지도 타일은 캐시하지 않는다 — 지도 데이터를 저장해 두면 안 된다 */
  if (IMG_HOST.indexOf(u.hostname) >= 0) {
    e.respondWith(caches.open(IMG).then(c =>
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
