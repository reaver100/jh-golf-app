/* 라싸 골프 GPS — 그린까지 거리, 샷 거리, 그린 공략 노트 */
(() => {
'use strict';

const BUILD = '2026-11-30 17:25';
const $ = id => document.getElementById(id);
const KEY = 'golf.lassa.v1';
const Y2M = 0.9144;

/* ---------- 저장 ---------- */
const DEF = { cfg: { tee: 'white', unit: 'm', nineA: 'mountain', nineB: 'lake', mates: '', sat: true },
  pts: {}, notes: {}, scores: {}, rounds: [] };
let DB = DEF;
try {
  const v = JSON.parse(localStorage.getItem(KEY));
  if (v && typeof v === 'object') DB = Object.assign({}, DEF, v, { cfg: Object.assign({}, DEF.cfg, v.cfg) });
} catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { toast('저장 공간이 부족합니다'); } };

/* ---------- 공통 ---------- */
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  window.scrollTo(0, 0);
}
let tT = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(tT); tT = setTimeout(() => { t.hidden = true; }, 2400);
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));

/* 두 지점 사이 거리(m) — 하버사인 */
function distM(a, b) {
  if (!a || !b) return null;
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const la1 = a.lat * rad, la2 = b.lat * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const unit = () => 'm';          // 거리는 항상 미터
const toUnit = m => unit() === 'm' ? m : m / Y2M;          // 저장은 항상 미터
const ydToUnit = yd => unit() === 'm' ? yd * Y2M : yd;
const uName = () => unit() === 'm' ? 'm' : 'yd';

/* ---------- 라운드 상태 ---------- */
let R = null;                 // { holes:[{nine,no}], i }
const holeKey = h => `${h.nine}-${h.no}`;
const nineOf = k => COURSE.nines[k];

function buildRound() {
  const a = DB.cfg.nineA, b = DB.cfg.nineB;
  const holes = [];
  for (let i = 1; i <= 9; i++) holes.push({ nine: a, no: i });
  for (let i = 1; i <= 9; i++) holes.push({ nine: b, no: i });
  R = { holes, i: 0 };
}

/* ---------- GPS ---------- */
let lastPos = null, watchId = null, shotFrom = null;

function gpsText(el) {
  if (!el) return;
  if (!lastPos) { el.textContent = '위치 확인 중… (하늘이 트인 곳에서 잘 잡힙니다)'; el.className = 'gps'; return; }
  const acc = Math.round(lastPos.acc);
  el.textContent = `GPS 오차 약 ${acc}m` + (acc > 15 ? ' — 잠시 기다렸다 보세요' : '');
  el.className = 'gps' + (acc > 15 ? ' bad' : '');
}

function startGps() {
  if (watchId !== null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(
    p => {
      lastPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 99 };
      drawDist(); gpsText($('gpsState')); gpsText($('gpsState2'));
    },
    err => {
      const m = err.code === 1 ? '위치 권한이 꺼져 있습니다. 주소창 왼쪽 자물쇠(또는 ⓘ) → 권한에서 위치를 허용해 주세요.'
              : err.code === 2 ? '위치를 찾지 못했습니다. 하늘이 트인 곳에서 다시 시도해 주세요.'
              : '위치 확인이 오래 걸립니다.';
      const el = $('gpsState'); if (el) { el.textContent = m; el.className = 'gps bad'; }
      const el2 = $('gpsState2'); if (el2) { el2.textContent = m; el2.className = 'gps bad'; }
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
  );
}
function stopGps() {
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
}

let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    if (!on && wake) { await wake.release(); wake = null; }
  } catch (e) { wake = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) keepAwake(false);
  else if (R && $('play').classList.contains('on')) keepAwake(true);
});

/* ---------- 시작 화면 ---------- */
function drawHome() {
  const opts = Object.entries(COURSE.nines)
    .map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  $('nineA').innerHTML = opts; $('nineB').innerHTML = opts;
  $('nineA').value = DB.cfg.nineA; $('nineB').value = DB.cfg.nineB;
  $('nineA').onchange = () => { DB.cfg.nineA = $('nineA').value; save(); };
  $('nineB').onchange = () => { DB.cfg.nineB = $('nineB').value; save(); };

  $('teeBtns').innerHTML = COURSE.tees
    .map(t => `<button class="tee ${DB.cfg.tee === t.id ? 'on' : ''}" data-tee="${t.id}">${t.name}</button>`).join('');
  $('mates').value = DB.cfg.mates || '';
  $('mates').onchange = () => { DB.cfg.mates = $('mates').value.trim(); save(); };
  $('ver').textContent = 'v ' + BUILD + ' · ' + COURSE.name + ' ' + COURSE.where;
}
$('teeBtns').onclick = e => {
  const b = e.target.closest('[data-tee]'); if (!b) return;
  DB.cfg.tee = b.dataset.tee; save(); drawHome();
};

$('startBtn').onclick = () => {
  const hasOld = Object.keys(DB.scores || {}).length > 0;
  if (hasOld && confirm('지난 스코어가 남아 있습니다. 새 라운드로 지울까요?\n(취소하면 이어서 기록합니다)')) {
    DB.scores = {}; save();
  }
  buildRound();
  startGps(); keepAwake(true);
  drawHole(); show('play');
};
$('endBtn').onclick = () => { keepAwake(false); stopGps(); R = null; show('home'); };
$('helpBtn').onclick = () => show('help');
$('helpBack').onclick = () => show('home');

/* ---------- 홀 화면 ---------- */
function curHole() { return R.holes[R.i]; }
function holeInfo(h) {
  const n = nineOf(h.nine);
  const yd = n[DB.cfg.tee] ? n[DB.cfg.tee][h.no - 1] : null;
  return { nineName: n.name, par: n.par[h.no - 1], yd };
}

function drawHole() {
  const h = curHole(), info = holeInfo(h);
  const teeName = (COURSE.tees.find(t => t.id === DB.cfg.tee) || {}).name || '';
  $('holeName').textContent = `${info.nineName} ${h.no}번 (${R.i + 1}/18)`;
  $('holeSub').textContent = `파 ${info.par} · ${teeName} ${Math.round(ydToUnit(info.yd))}${uName()}`;
  shotFrom = null; $('shotOut').textContent = '';
  $('shotBtn').textContent = '샷 위치 기록';
  drawDist(); gpsText($('gpsState'));
  try { syncSatBtn(); drawMap(); drawPoiDist(); drawScore(); } catch (e) {}
}

function pointsOf(h) { return DB.pts[holeKey(h)] || {}; }

function drawDist() {
  if (!R || !$('play').classList.contains('on')) return;
  const p = pointsOf(curHole());
  const show1 = (el, pt) => {
    const d = (lastPos && pt) ? distM(lastPos, pt) : null;
    el.textContent = d == null ? '-' : Math.round(toUnit(d));
  };
  if (!p.gc) {
    $('distMain').textContent = '--';
    $('distUnit').textContent = '그린 중앙 위치가 아직 없습니다';
  } else if (!lastPos) {
    $('distMain').textContent = '--';
    $('distUnit').textContent = uName();
  } else {
    $('distMain').textContent = Math.round(toUnit(distM(lastPos, p.gc)));
    $('distUnit').textContent = uName();
  }
  show1($('distF'), p.gf); show1($('distB'), p.gb);

  if (shotFrom && lastPos) {
    const d = Math.round(toUnit(distM(shotFrom, lastPos)));
    $('shotOut').textContent = `친 지점에서 ${d}${uName()}`;
  }
  try { drawMap(); drawPoiDist(); } catch (e) {}
}

$('prevHole').onclick = () => { if (R.i > 0) { R.i--; drawHole(); } };
$('nextHole').onclick = () => { if (R.i < R.holes.length - 1) { R.i++; drawHole(); } };

$('shotBtn').onclick = () => {
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  if (!shotFrom) {
    shotFrom = { lat: lastPos.lat, lng: lastPos.lng };
    $('shotBtn').textContent = '샷 위치 다시 기록';
    $('shotOut').textContent = '친 지점 기록됨 — 공 있는 곳으로 가면 거리가 나옵니다';
  } else {
    shotFrom = { lat: lastPos.lat, lng: lastPos.lng };
    $('shotOut').textContent = '친 지점 다시 기록됨';
  }
};


/* ---------- 홀 그림 (위에서 내려다본 모식도) ---------- */
const POI_KINDS = [
  { t: 'bunker',  n: '벙커',   c: '#e2c879', s: '#b79a45' },
  { t: 'hazard',  n: '해저드', c: '#5aa9e6', s: '#2f7bb5' },
  { t: 'dogleg',  n: '꺾이는 곳', c: '#b98cf0', s: '#7f5bbd' },
  { t: 'ob',      n: 'OB·위험', c: '#f08c8c', s: '#c05454' }
];

/* 위도/경도를 미터 좌표로 (기준점 중심) */
function toXY(c, p) {
  const rad = Math.PI / 180;
  return {
    x: (p.lng - c.lng) * 111320 * Math.cos(c.lat * rad),
    y: (p.lat - c.lat) * 111320
  };
}

/* ---------- 위성 지도 (브이월드 / 국토교통부) ---------- */
const VWORLD_KEY = 'D46B136E-92F7-4752-BB06-0692A1C86BC1';
const SAT = { cache: new Map(), timer: null, hadTile: false };
const satOn = () => DB.cfg.sat !== false;

function satRedraw() {
  clearTimeout(SAT.timer);
  SAT.timer = setTimeout(() => {
    const pl = document.getElementById('play');
    if (pl && pl.classList.contains('on')) drawMap();
  }, 80);
}

function satTile(z, x, y) {
  const n = 1 << z;
  if (x < 0 || y < 0 || x >= n || y >= n) return null;
  const url = 'https://api.vworld.kr/req/wmts/1.0.0/' + VWORLD_KEY + '/Satellite/' + z + '/' + y + '/' + x + '.jpeg';
  let im = SAT.cache.get(url);
  if (im) return im.ready ? im : null;
  im = new Image();                       // crossOrigin 설정하지 않음(픽셀을 읽지 않으므로)
  im.ready = false;
  im.onload = () => { im.ready = true; satRedraw(); };
  im.onerror = () => { im.ready = false; };
  im.src = url;
  SAT.cache.set(url, im);
  if (SAT.cache.size > 500) SAT.cache.delete(SAT.cache.keys().next().value);
  return null;
}

/* 캔버스의 회전·축척에 맞춰 위성 타일을 깔아준다. 그린 방향이 위로 돌아간 상태 그대로. */
function drawSat(g, W, H, base, ang, cx, cy, sc) {
  if (!satOn() || !VWORLD_KEY) return false;
  const rad = Math.PI / 180, cosL = Math.cos(base.lat * rad);
  const dpr = window.devicePixelRatio || 1;
  let z = Math.round(Math.log2(sc * dpr * 156543.033928 * cosL));
  z = Math.max(12, Math.min(19, z));
  const resInv = (1 << z) * 256 / (2 * Math.PI * 6378137 * cosL);   // 머케이터 픽셀/미터
  const world = 256 * (1 << z);
  const m0 = {
    x: (base.lng + 180) / 360 * world,
    y: (1 - Math.asinh(Math.tan(base.lat * rad)) / Math.PI) / 2 * world
  };
  const k = sc / resInv;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const e = W / 2 - cx * sc, f = H / 2 + cy * sc;
  const A = k * cs, B = -k * sn, C = k * sn, D = k * cs;

  // 화면 네 귀퉁이를 머케이터 픽셀로 되돌려 필요한 타일 범위를 구한다
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  [[0, 0], [W, 0], [0, H], [W, H]].forEach(([X, Y]) => {
    const px = X - e, py = Y - f;
    const dx = (px * cs - py * sn) / k, dy = (px * sn + py * cs) / k;
    mnx = Math.min(mnx, m0.x + dx); mxx = Math.max(mxx, m0.x + dx);
    mny = Math.min(mny, m0.y + dy); mxy = Math.max(mxy, m0.y + dy);
  });
  const t0x = Math.floor(mnx / 256), t1x = Math.floor(mxx / 256);
  const t0y = Math.floor(mny / 256), t1y = Math.floor(mxy / 256);
  if ((t1x - t0x + 1) * (t1y - t0y + 1) > 64) return false;        // 과한 요청 방지

  let drew = false;
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.transform(A, B, C, D, e, f);
  for (let ty = t0y; ty <= t1y; ty++) {
    for (let tx = t0x; tx <= t1x; tx++) {
      const im = satTile(z, tx, ty);
      if (!im) continue;
      g.drawImage(im, tx * 256 - m0.x, ty * 256 - m0.y, 256.6, 256.6);  // 이음새 방지
      drew = true;
    }
  }
  g.restore();
  if (drew) {
    g.fillStyle = 'rgba(8,24,14,.16)';                              // 표식이 묻히지 않게 살짝 눌러줌
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.78)'; g.font = '600 9px system-ui'; g.textAlign = 'left';
    g.fillText('© 국토교통부 브이월드', 7, H - 7);
  }
  SAT.hadTile = drew;
  return drew;
}

function drawMap() {
  const cv = $('holeMap');
  if (!cv || !R) return;
  const p = pointsOf(curHole());
  const hint = $('mapHint');
  if (!p.gc) { hint.hidden = false; hint.textContent = '그린 위치를 등록하면 홀 그림이 나옵니다'; clearCanvas(cv); return; }
  hint.hidden = true;

  const pts = [];
  const add = (pt, kind) => { if (pt) pts.push({ pt, kind }); };
  add(p.gc, 'green'); add(p.gf, 'gf'); add(p.gb, 'gb'); add(p.tee, 'tee');
  (p.pois || []).forEach(o => add(o, o.t));
  if (lastPos) add(lastPos, 'me');

  // 기준: 그린. 위쪽이 '그린 방향'이 되도록 회전
  const base = p.gc;
  const from = lastPos || p.tee || p.gb;
  const f = toXY(base, from);
  const ang = Math.atan2(-f.x, -f.y);              // from -> green 방향을 위로
  const rot = (v) => ({
    x: v.x * Math.cos(ang) - v.y * Math.sin(ang),
    y: v.x * Math.sin(ang) + v.y * Math.cos(ang)
  });
  const list = pts.map(o => ({ ...o, v: rot(toXY(base, o.pt)) }));

  // 화면 맞추기
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const pad = 34;
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  list.forEach(o => {
    minX = Math.min(minX, o.v.x); maxX = Math.max(maxX, o.v.x);
    minY = Math.min(minY, o.v.y); maxY = Math.max(maxY, o.v.y);
  });
  const spanX = Math.max(60, maxX - minX), spanY = Math.max(60, maxY - minY);
  const sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const P = v => ({ x: W / 2 + (v.x - cx) * sc, y: H / 2 - (v.y - cy) * sc });

  const onSat = drawSat(g, W, H, base, ang, cx, cy, sc);

  // 페어웨이 선 (위성 사진에서는 실제 페어웨이가 보이므로 생략)
  const me = list.find(o => o.kind === 'me'), gr = list.find(o => o.kind === 'green');
  const tee = list.find(o => o.kind === 'tee');
  if (!onSat) {
    g.strokeStyle = '#cfe3d4'; g.lineWidth = 26; g.lineCap = 'round';
    if (tee && gr) { const a = P(tee.v), b = P(gr.v); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  }
  if (onSat) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 5; }
  if (me && gr) {
    const a = P(me.v), b = P(gr.v);
    g.strokeStyle = onSat ? '#ffffffcc' : '#8fc6a2'; g.lineWidth = 2; g.setLineDash([6, 6]);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
  }

  // 그린
  const gp = P(gr.v);
  g.fillStyle = '#2f9e5f'; g.strokeStyle = '#1d7a46'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(gp.x, gp.y, Math.max(16, 14 * sc), Math.max(12, 11 * sc), 0, 0, 7); g.fill(); g.stroke();
  // 깃대
  g.strokeStyle = '#13201a'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(gp.x, gp.y); g.lineTo(gp.x, gp.y - 18); g.stroke();
  g.fillStyle = '#e8b422';
  g.beginPath(); g.moveTo(gp.x, gp.y - 18); g.lineTo(gp.x + 13, gp.y - 13); g.lineTo(gp.x, gp.y - 8); g.fill();

  // 그린 앞/뒤
  [['gf', '앞'], ['gb', '뒤']].forEach(([k, lb]) => {
    const o = list.find(x => x.kind === k); if (!o) return;
    const q = P(o.v);
    g.fillStyle = '#ffffffcc'; g.strokeStyle = '#1d7a46';
    g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#13201a'; g.font = '700 10px system-ui'; g.textAlign = 'center';
    g.fillText(lb, q.x, q.y + 3);
  });

  // 코스 지점
  list.forEach(o => {
    const kind = POI_KINDS.find(k => k.t === o.kind); if (!kind) return;
    const q = P(o.v);
    g.fillStyle = kind.c; g.strokeStyle = kind.s; g.lineWidth = 2;
    g.beginPath(); g.arc(q.x, q.y, 11, 0, 7); g.fill(); g.stroke();
  });

  // 티
  if (tee) {
    const q = P(tee.v);
    g.fillStyle = '#4b5d52';
    g.fillRect(q.x - 9, q.y - 6, 18, 12);
    g.fillStyle = '#fff'; g.font = '700 9px system-ui'; g.textAlign = 'center';
    g.fillText('티', q.x, q.y + 3);
  }

  // 내 위치
  if (me) {
    const q = P(me.v);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#c0392b'; g.lineWidth = 3;
    g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#c0392b';
    g.beginPath(); g.arc(q.x, q.y, 4, 0, 7); g.fill();
    // 남은 거리
    const d = Math.round(toUnit(distM(lastPos, p.gc)));
    const mid = { x: (q.x + gp.x) / 2, y: (q.y + gp.y) / 2 };
    const txt = d + uName();
    g.shadowBlur = 0;
    g.font = '800 13px system-ui'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 12;
    g.fillStyle = '#ffffffe8'; g.strokeStyle = '#cfe3d4'; g.lineWidth = 1;
    g.beginPath(); g.roundRect(mid.x - w / 2, mid.y - 11, w, 22, 11); g.fill(); g.stroke();
    g.fillStyle = '#0b6b3a'; g.fillText(txt, mid.x, mid.y + 5);
  }
  g.shadowBlur = 0;
}
function syncSatBtn() {
  const b = $('satBtn'); if (!b) return;
  b.textContent = satOn() ? '☉ 위성' : '▦ 그림';
  b.classList.toggle('off', !satOn());
}

function clearCanvas(cv) {
  const g = cv.getContext('2d');
  cv.width = cv.clientWidth; cv.height = cv.clientHeight;
  g.clearRect(0, 0, cv.width, cv.height);
}


/* ---------- 지점별 거리 ---------- */
function drawPoiDist() {
  const box = $('poiDist'); if (!box || !R) return;
  const p = pointsOf(curHole());
  if (!lastPos) { box.innerHTML = ''; return; }
  const items = [];
  (p.pois || []).forEach(o => {
    const k = POI_KINDS.find(x => x.t === o.t) || { n: o.t, c: '#999' };
    items.push({ n: k.n, c: k.c, d: distM(lastPos, o) });
  });
  if (p.gf) items.push({ n: '그린 앞', c: '#2f9e5f', d: distM(lastPos, p.gf) });
  if (p.gb) items.push({ n: '그린 뒤', c: '#1d7a46', d: distM(lastPos, p.gb) });
  items.sort((x, y) => x.d - y.d);
  box.innerHTML = items.map(x =>
    `<span class="pd"><i style="background:${x.c}"></i>${x.n}<b>${Math.round(toUnit(x.d))}${uName()}</b></span>`).join('');
}

/* ---------- 스코어 ---------- */
function players() {
  const mates = (DB.cfg.mates || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3);
  return ['나', ...mates];
}
function scoreOf(who, key) { return (DB.scores[key] || {})[who] || { s: 0, p: 0 }; }
function setScore(who, key, v) {
  DB.scores[key] = DB.scores[key] || {};
  DB.scores[key][who] = v;
  save();
}

function drawScore() {
  if (!R) return;
  const key = holeKey(curHole()), par = holeInfo(curHole()).par;
  $('scoreRows').innerHTML = players().map(w => {
    const v = scoreOf(w, key);
    const diff = v.s ? v.s - par : 0;
    const dtxt = !v.s ? '' : diff === 0 ? ' 파' : diff > 0 ? ` +${diff}` : ` ${diff}`;
    return `<div class="sc-row">
      <span class="who">${esc(w)}${dtxt}</span>
      <span class="st">타수</span>
      <button class="stp" data-w="${esc(w)}" data-f="s" data-d="-1">−</button>
      <span class="val">${v.s || '-'}</span>
      <button class="stp" data-w="${esc(w)}" data-f="s" data-d="1">+</button>
      <span class="st">퍼트</span>
      <button class="stp" data-w="${esc(w)}" data-f="p" data-d="-1">−</button>
      <span class="val">${v.p || '-'}</span>
      <button class="stp" data-w="${esc(w)}" data-f="p" data-d="1">+</button>
    </div>`;
  }).join('');
}
$('scoreRows').onclick = e => {
  const b = e.target.closest('[data-w]'); if (!b) return;
  const key = holeKey(curHole()), who = b.dataset.w, f = b.dataset.f, d = +b.dataset.d;
  const v = Object.assign({ s: 0, p: 0 }, scoreOf(who, key));
  if (f === 's' && !v.s && d > 0) v.s = holeInfo(curHole()).par;    // 처음 누르면 파부터
  else v[f] = Math.max(0, Math.min(20, (v[f] || 0) + d));
  setScore(who, key, v);
  drawScore();
};

/* 스코어카드 */
function drawCard() {
  const ps = players();
  const half = (title, from, to) => {
    const hs = R.holes.slice(from, to);
    const head = `<tr><th>홀</th>${hs.map((h, i) => `<th>${from + i + 1}</th>`).join('')}<th>계</th></tr>`;
    const parRow = `<tr><td class="nm">파</td>${hs.map(h => `<td>${holeInfo(h).par}</td>`).join('')}` +
      `<td class="sum">${hs.reduce((s, h) => s + holeInfo(h).par, 0)}</td></tr>`;
    const rows = ps.map(w => {
      const cells = hs.map(h => {
        const v = scoreOf(w, holeKey(h)), par = holeInfo(h).par;
        if (!v.s) return '<td>-</td>';
        const cl = v.s < par ? 'u' : v.s > par ? 'o' : '';
        return `<td class="${cl}">${v.s}</td>`;
      }).join('');
      const sum = hs.reduce((s, h) => s + (scoreOf(w, holeKey(h)).s || 0), 0);
      return `<tr><td class="nm">${esc(w)}</td>${cells}<td class="sum">${sum || '-'}</td></tr>`;
    }).join('');
    return `<div class="ct-lb">${title}</div><table class="ctab">${head}${parRow}${rows}</table>`;
  };

  const totals = ps.map(w => {
    const played = R.holes.filter(h => scoreOf(w, holeKey(h)).s);
    const t = played.reduce((s, h) => s + scoreOf(w, holeKey(h)).s, 0);
    const parSum = played.reduce((s, h) => s + holeInfo(h).par, 0);
    const d = t - parSum;
    const dt = !t ? '' : d === 0 ? 'E' : d > 0 ? `+${d}` : `${d}`;
    const putts = R.holes.reduce((s, h) => s + (scoreOf(w, holeKey(h)).p || 0), 0);
    return `<div class="tot"><span class="tn">${esc(w)}</span>
      <span class="tv">${t || '-'}타</span>
      <span class="td ${d < 0 ? 'u' : d > 0 ? 'o' : ''}">${dt}</span>
      <span class="tp">퍼트 ${putts || '-'}</span>
      <span class="th">${played.length}홀</span></div>`;
  }).join('');

  $('cardTable').innerHTML =
    half(`전반 · ${nineOf(DB.cfg.nineA).name}`, 0, 9) +
    half(`후반 · ${nineOf(DB.cfg.nineB).name}`, 9, 18) +
    `<div class="ct-lb">합계</div><div class="tots">${totals}</div>`;
  drawPast();
}

function drawPast() {
  const list = (DB.rounds || []).slice(-10).reverse();
  $('pastList').innerHTML = list.length ? list.map(r =>
    `<div class="past"><span class="d">${r.date}</span>
     <span>${esc(r.courses)}</span><span class="r">${r.total || '-'}타</span></div>`).join('')
    : '<div class="note">아직 저장한 라운드가 없습니다</div>';
}
$('cardBtn').onclick = () => { drawCard(); show('card'); };
$('cardBack').onclick = () => { show('play'); drawHole(); };
$('saveRound').onclick = () => {
  const total = R.holes.reduce((s, h) => s + (scoreOf('나', holeKey(h)).s || 0), 0);
  const courses = `${nineOf(DB.cfg.nineA).name}·${nineOf(DB.cfg.nineB).name}`;
  const d = new Date();
  const date = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
  DB.rounds = DB.rounds || [];
  DB.rounds.push({ date, courses, total, tee: DB.cfg.tee,
    detail: R.holes.map(h => ({ k: holeKey(h), s: scoreOf('나', holeKey(h)).s || 0, p: scoreOf('나', holeKey(h)).p || 0 })) });
  save();
  $('cardNote').textContent = `${date} 라운드를 저장했습니다 (총 ${total}타).`;
  drawPast();
};

/* ---------- 위치 등록 ---------- */
const MARKS = [
  { k: 'gc', n: '그린 중앙', d: '거리 표시의 기준입니다' },
  { k: 'gf', n: '그린 앞', d: '선택' },
  { k: 'gb', n: '그린 뒤', d: '선택' },
  { k: 'tee', n: '티박스', d: '선택 — 내 티샷 거리 계산용' }
];

function drawMark() {
  const h = curHole(), info = holeInfo(h), p = pointsOf(h);
  $('markTitle').textContent = `${info.nineName} ${h.no}번 위치 등록`;
  $('markList').innerHTML = MARKS.map(m => {
    const has = !!p[m.k];
    return `<div class="mk">
      <div><div class="nm">${m.n}</div>
      <div class="st ${has ? 'ok' : ''}">${has ? '등록됨 (오차 ' + Math.round(p[m.k].acc || 0) + 'm)' : m.d}</div></div>
      <button data-mk="${m.k}" class="${has ? 'done' : ''}">${has ? '다시' : '여기'}</button>
    </div>`;
  }).join('') +
  `<div class="mk"><div><div class="nm">공개 지도에서 가져오기</div>
     <div class="st">가까운 그린을 자동으로 (OpenStreetMap)</div></div>
     <button data-mk="osm" class="done">시도</button></div>`;
  $('poiBtns').innerHTML = POI_KINDS.map(k =>
    `<button class="tee" data-poi="${k.t}" style="border-color:${k.s}">${k.n}</button>`).join('');
  const pois = (pointsOf(h).pois || []);
  $('poiList').innerHTML = pois.length
    ? pois.map((o, i) => `<span class="poi-chip">${(POI_KINDS.find(k => k.t === o.t) || {}).n || o.t}
        <b data-del="${i}" style="color:#c0392b; margin-left:4px">×</b></span>`).join('')
    : '아직 없음';
  gpsText($('gpsState2'));
}

$('poiBtns').onclick = e => {
  const b = e.target.closest('[data-poi]'); if (!b) return;
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  const key = holeKey(curHole());
  DB.pts[key] = DB.pts[key] || {};
  DB.pts[key].pois = DB.pts[key].pois || [];
  DB.pts[key].pois.push({ t: b.dataset.poi, lat: lastPos.lat, lng: lastPos.lng });
  save(); drawMark();
  toast((POI_KINDS.find(k => k.t === b.dataset.poi) || {}).n + ' 지점을 추가했습니다');
};
$('poiList').onclick = e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  const key = holeKey(curHole());
  if (DB.pts[key] && DB.pts[key].pois) { DB.pts[key].pois.splice(+b.dataset.del, 1); save(); drawMark(); }
};

$('satBtn').onclick = () => {
  DB.cfg.sat = !satOn(); save();
  syncSatBtn(); drawMap();
  toast(satOn() ? '위성 사진으로 봅니다' : '그림으로 봅니다');
};
syncSatBtn();

$('markBtn').onclick = () => { drawMark(); show('mark'); };
$('markBack').onclick = () => { show('play'); drawHole(); };
$('markList').onclick = async e => {
  const b = e.target.closest('[data-mk]'); if (!b) return;
  const k = b.dataset.mk;
  if (k === 'osm') { await osmNearest(); return; }
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  if (lastPos.acc > 25 && !confirm(`GPS 오차가 ${Math.round(lastPos.acc)}m입니다. 그래도 저장할까요?`)) return;
  const key = holeKey(curHole());
  DB.pts[key] = DB.pts[key] || {};
  DB.pts[key][k] = { lat: lastPos.lat, lng: lastPos.lng, acc: lastPos.acc, at: Date.now() };
  save(); drawMark(); drawDist();
  toast((MARKS.find(m => m.k === k) || {}).n + ' 저장했습니다');
};
$('markClear').onclick = () => {
  if (!confirm('이 홀의 등록 위치를 모두 지울까요?')) return;
  delete DB.pts[holeKey(curHole())];
  save(); drawMark(); drawDist();
};

/* 공개 지도(OSM)에서 가까운 그린 가져오기 — 폰에서 직접 조회한다 */
async function osmNearest(fromHome) {
  const note = fromHome ? $('osmNote') : null;
  const say = m => { if (note) note.textContent = m; else toast(m); };
  if (!lastPos) { say('현재 위치를 먼저 잡아야 합니다. 라운드를 시작해 GPS를 켜 주세요.'); return; }
  say('공개 지도에서 찾는 중…');
  const q = `[out:json][timeout:25];(` +
    `node(around:1500,${lastPos.lat},${lastPos.lng})["golf"="pin"];` +
    `way(around:1500,${lastPos.lat},${lastPos.lng})["golf"="green"];` +
    `);out center tags;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', body: 'data=' + encodeURIComponent(q),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    const j = await res.json();
    const pts = (j.elements || []).map(el => ({
      lat: el.lat != null ? el.lat : (el.center || {}).lat,
      lng: el.lon != null ? el.lon : (el.center || {}).lon,
      ref: (el.tags || {}).ref || ''
    })).filter(p => p.lat != null);
    if (!pts.length) { say('이 근처에는 공개 지도에 그린 정보가 없습니다. 현장 등록을 써 주세요.'); return; }
    pts.sort((a, b) => distM(lastPos, a) - distM(lastPos, b));
    const best = pts[0], d = Math.round(distM(lastPos, best));
    if (fromHome) { say(`근처에서 그린 ${pts.length}곳을 찾았습니다. 홀 화면 → 위치 등록에서 홀마다 가져올 수 있습니다.`); return; }
    if (!confirm(`가장 가까운 그린이 ${d}m 거리에 있습니다${best.ref ? ' (지도상 ' + best.ref + '번 홀)' : ''}.\n이 홀의 그린 중앙으로 등록할까요?`)) return;
    const key = holeKey(curHole());
    DB.pts[key] = DB.pts[key] || {};
    DB.pts[key].gc = { lat: best.lat, lng: best.lng, acc: 10, at: Date.now(), src: 'osm' };
    save(); drawMark(); drawDist();
    toast('공개 지도에서 그린 중앙을 가져왔습니다');
  } catch (err) {
    say('공개 지도 조회에 실패했습니다 (인터넷 또는 서버 문제). 현장 등록을 써 주세요.');
  }
}
$('osmBtn').onclick = () => osmNearest(true);

/* ---------- 그린 공략 노트 ---------- */
const ROWS = [['b', '뒤'], ['m', '중간'], ['f', '앞']];
const COLS = [['l', '왼쪽'], ['c', '가운데'], ['r', '오른쪽']];
const SLOPE = [['up', '오르막'], ['flat', '평지'], ['down', '내리막']];
const BREAK = [['l2r', '왼→오'], ['straight', '직선'], ['r2l', '오→왼']];
const SPEED = [['fast', '빠름'], ['norm', '보통'], ['slow', '느림']];
let selCell = null;

function notesOf(h) { return DB.notes[holeKey(h)] || { cells: {}, memo: '' }; }

function drawNote() {
  const h = curHole(), info = holeInfo(h), nt = notesOf(h);
  $('noteTitle').textContent = `${info.nineName} ${h.no}번 그린`;
  $('greenGrid').innerHTML = ROWS.map(r => COLS.map(c => {
    const k = r[0] + '-' + c[0], v = nt.cells[k];
    const tag = v ? [(SLOPE.find(s => s[0] === v.slope) || [])[1], (BREAK.find(s => s[0] === v.brk) || [])[1]].filter(Boolean).join('<br>') : '';
    return `<button class="gc ${v ? 'has' : ''} ${selCell === k ? 'sel' : ''}" data-c="${k}">${tag || (r[1] + '·' + c[1])}</button>`;
  }).join('')).join('');
  $('holeMemo').value = nt.memo || '';
  drawCellEdit();
}

function drawCellEdit() {
  if (!selCell) { $('cellEdit').hidden = true; return; }
  const nt = notesOf(curHole()), v = nt.cells[selCell] || {};
  const r = ROWS.find(x => x[0] === selCell.split('-')[0])[1];
  const c = COLS.find(x => x[0] === selCell.split('-')[1])[1];
  $('cellName').textContent = `${r} · ${c}`;
  const pick = (el, list, cur) => el.innerHTML = list
    .map(x => `<button class="pk ${cur === x[0] ? 'on' : ''}" data-v="${x[0]}">${x[1]}</button>`).join('');
  pick($('pickSlope'), SLOPE, v.slope);
  pick($('pickBreak'), BREAK, v.brk);
  pick($('pickSpeed'), SPEED, v.speed);
  $('cellMemo').value = v.memo || '';
  $('cellEdit').hidden = false;
}

$('noteBtn').onclick = () => { selCell = null; drawNote(); show('note'); };
$('noteBack').onclick = () => { show('play'); drawHole(); };
$('greenGrid').onclick = e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  selCell = b.dataset.c; drawNote();
};
const tmp = {};
['pickSlope', 'pickBreak', 'pickSpeed'].forEach((id, i) => {
  $(id).onclick = e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    tmp[['slope', 'brk', 'speed'][i]] = b.dataset.v;
    [...$(id).children].forEach(c => c.classList.toggle('on', c === b));
  };
});
$('cellSave').onclick = () => {
  if (!selCell) return;
  const key = holeKey(curHole());
  DB.notes[key] = DB.notes[key] || { cells: {}, memo: '' };
  const prev = DB.notes[key].cells[selCell] || {};
  DB.notes[key].cells[selCell] = {
    slope: tmp.slope || prev.slope || '',
    brk: tmp.brk || prev.brk || '',
    speed: tmp.speed || prev.speed || '',
    memo: $('cellMemo').value.trim()
  };
  save(); tmp.slope = tmp.brk = tmp.speed = undefined;
  toast('저장했습니다'); drawNote();
};
$('cellDel').onclick = () => {
  if (!selCell) return;
  const key = holeKey(curHole());
  if (DB.notes[key]) { delete DB.notes[key].cells[selCell]; save(); }
  selCell = null; drawNote();
};
$('holeMemoSave').onclick = () => {
  const key = holeKey(curHole());
  DB.notes[key] = DB.notes[key] || { cells: {}, memo: '' };
  DB.notes[key].memo = $('holeMemo').value.trim();
  save(); toast('홀 메모를 저장했습니다');
};

/* ---------- 등록 현황 ---------- */
$('regBtn').onclick = () => {
  const rows = [];
  for (const [k, n] of Object.entries(COURSE.nines)) {
    for (let i = 1; i <= 9; i++) {
      const p = DB.pts[`${k}-${i}`] || {}, nt = DB.notes[`${k}-${i}`] || { cells: {} };
      const cells = Object.keys(nt.cells || {}).length;
      rows.push(`<div class="rg">
        <span class="n">${n.name} ${i}번</span>
        <span class="b ${p.gc ? 'ok' : ''}">${p.gc ? '그린 ✓' : '그린 —'}</span>
        <span class="b">${p.tee ? '티 ✓' : '티 —'}</span>
        <span class="b">${cells ? '공략 ' + cells + '칸' : ''}</span>
      </div>`);
    }
  }
  $('regList').innerHTML = rows.join('');
  show('reg');
};
$('regBack').onclick = () => show('home');

/* ---------- 백업 ---------- */
$('expBtn').onclick = async () => {
  const txt = JSON.stringify(DB);
  $('ioBox').hidden = false; $('ioBox').value = txt;
  try { await navigator.clipboard.writeText(txt); $('ioNote').textContent = '복사했습니다. 메모장이나 카톡에 붙여넣어 보관하세요.'; }
  catch (e) { $('ioNote').textContent = '아래 글상자를 길게 눌러 복사하세요.'; }
};
$('impBtn').onclick = () => {
  const box = $('ioBox');
  if (box.hidden) { box.hidden = false; box.value = ''; $('ioNote').textContent = '백업한 내용을 붙여넣고 가져오기를 다시 누르세요.'; return; }
  try {
    const v = JSON.parse(box.value);
    if (!v || typeof v !== 'object') throw 0;
    DB = Object.assign({}, DEF, v, { cfg: Object.assign({}, DEF.cfg, v.cfg) });
    save(); drawHome();
    $('ioNote').textContent = '가져왔습니다.';
  } catch (e) { $('ioNote').textContent = '내용을 읽지 못했습니다. 백업 글자를 그대로 붙여넣었는지 확인해 주세요.'; }
};

/* ---------- 시작 ---------- */
drawHome();

if ('serviceWorker' in navigator) {
  let reloaded = false;
  const wasControlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!wasControlled || reloaded || R) return;      // 라운드 중에는 새로고침하지 않는다
    reloaded = true; location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(reg => reg.update().catch(() => {})).catch(() => {});
  });
}
})();
