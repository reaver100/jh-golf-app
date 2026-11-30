/* 골프 GPS — 그린까지 거리, 샷 거리, 그린 공략 노트 */
(() => {
'use strict';

const BUILD = '2026-11-30 23:40';
const $ = id => document.getElementById(id);
const LAST = 'golf.lastCourse';

/* ---------- 저장 (골프장마다 따로) ---------- */
const DEF = { cfg: { tee: 'white', unit: 'm', nineA: '', nineB: '', mates: '', sat: true },
  pts: {}, notes: {}, scores: {}, rounds: [] };
let COURSE = null, KEY = '', DB = JSON.parse(JSON.stringify(DEF));
const save = () => {
  if (!KEY) return;
  try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { toast('저장 공간이 부족합니다'); }
};

/* 골프장을 열면 그 골프장 저장소를 읽어 들인다 */
function openCourse(id) {
  COURSE = COURSES[id]; if (!COURSE) return;
  KEY = 'golf.' + id + '.v1';
  const nines = Object.keys(COURSE.nines);
  const def = JSON.parse(JSON.stringify(DEF));
  def.cfg.nineA = nines[0]; def.cfg.nineB = nines[1] || nines[0];
  def.cfg.tee = (COURSE.tees[0] || {}).id || 'white';
  DB = def;
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && typeof v === 'object') DB = Object.assign({}, def, v, { cfg: Object.assign({}, def.cfg, v.cfg) });
  } catch (e) {}
  if (!COURSE.nines[DB.cfg.nineA]) DB.cfg.nineA = nines[0];
  if (!COURSE.nines[DB.cfg.nineB]) DB.cfg.nineB = nines[1] || nines[0];
  try { localStorage.setItem(LAST, id); } catch (e) {}
  R = null;
  PK.nine = DB.cfg.nineA; PK.no = 1; PK.zf = 16.2; PK.last = null; PK.opened = false;
  if (COURSE.center) { PK.lat = COURSE.center.lat; PK.lng = COURSE.center.lng; }
  pkCourse();
  drawHome(); show('home');
}

function drawCourses() {
  $('courseList').innerHTML = Object.values(COURSES).map(c => {
    const n = Object.keys(c.nines).length * 9;
    return `<button class="ccard" data-c="${c.id}" type="button">
      <b>${esc(c.name)}</b><span>${n}홀 · ${esc(c.where)}</span></button>`;
  }).join('');
}
$('courseList').onclick = e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  openCourse(b.dataset.c);
};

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
const toUnit = m => m;                                      // 거리는 언제나 미터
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
  $('homeCourse').textContent = COURSE.name;
  $('homeWhere').textContent = COURSE.where;
  $('ver').textContent = 'v ' + BUILD + ' · ' + COURSE.name;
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
/* 내 스코어가 다 들어가야 라운드 끝내기가 열린다 */
function roundLeft() {
  if (!R) return { done: 0, all: 0 };
  const me = players()[0];
  const done = R.holes.filter(h => (scoreOf(me, holeKey(h)).s || 0) > 0).length;
  return { done, all: R.holes.length };
}
function syncEndBtn() {
  const b = $('endBtn'); if (!b) return;
  const { done, all } = roundLeft();
  const ready = all > 0 && done >= all;
  b.classList.toggle('off', !ready);
  b.textContent = ready ? '라운드 끝내기' : `라운드 끝내기 (스코어 ${done}/${all})`;
}
function endRound() { keepAwake(false); stopGps(); R = null; show('home'); drawHome(); }
$('endBtn').onclick = () => {
  const { done, all } = roundLeft();
  if (done < all) {
    if (!confirm(`아직 ${all - done}개 홀 스코어가 비어 있습니다.\n그래도 라운드를 끝낼까요?`)) return;
  }
  endRound();
};
$('helpBtn').onclick = () => show('help');
$('helpBtn2').onclick = () => show('help');
$('helpBack').onclick = () => { if (COURSE) { show('home'); drawHome(); } else { show('courses'); } };
$('chgCourse').onclick = () => { R = null; stopGps(); drawCourses(); show('courses'); };

/* ---------- 홀 화면 ---------- */
function curHole() { return R.holes[R.i]; }
function holeInfo(h) {
  const n = nineOf(h.nine);
  const m = n[DB.cfg.tee] ? n[DB.cfg.tee][h.no - 1] : null;
  return { nineName: n.name, par: n.par[h.no - 1], m };
}

function drawHole() {
  const h = curHole(), info = holeInfo(h);
  const teeName = (COURSE.tees.find(t => t.id === DB.cfg.tee) || {}).name || '';
  $('holeName').textContent = `${info.nineName} ${h.no}번 (${R.i + 1}/18)`;
  $('holeSub').textContent = `파 ${info.par} · ${teeName} ${info.m}${uName()}`;
  shotFrom = null; TAP = null; $('shotOut').textContent = '';
  $('shotBtn').textContent = '📏 샷 거리 측정';
  const need = !pointsOf(h).gc;
  $('teeAsk').hidden = !need;
  $('teeRow').hidden = need;        // 그린이 없으면 위의 안내 상자가 대신 나온다
  $('shotBtn').hidden = need;
  try { checkTee(); syncEndBtn(); } catch (e) {}
  drawDist(); gpsText($('gpsState'));
  try { drawScore(); } catch (e) {}
  try { syncSatBtn(); drawMap(); drawPoiDist(); } catch (e) {}
}

function cupOf(nine, no) {
  const c = COURSE && COURSE.cups && COURSE.cups[nine];
  return c ? c[no - 1] : null;
}
/* 직접 찍은 값이 우선, 없으면 앱에 들어 있는 홀컵 좌표 */
const GREEN_R = 12;            // 그린 앞뒤를 중앙에서 ±12m로 잡는다 (깊이 약 24m)

function pointsOf(h) {
  const p0 = DB.pts[holeKey(h)] || {};
  let p = p0;
  if (!p.gc) {
    const c = cupOf(h.nine, h.no);
    if (c) p = Object.assign({}, p0, { gc: c, gcAuto: true });
  }
  // 앞/뒤를 따로 찍지 않았으면 홀 방향으로 중앙에서 앞뒤로 벌려 잡는다
  if (p.gc && (!p.gf || !p.gb)) {
    const from = p.tee || lastPos;
    if (from) {
      const v = toXY(p.gc, from);                 // 그린 → 티(또는 나) 방향
      const L = Math.hypot(v.x, v.y);
      if (L > 30) {
        const ux = v.x / L, uy = v.y / L, rad = Math.PI / 180;
        const step = s => ({
          lat: p.gc.lat + (uy * s * GREEN_R) / 111320,
          lng: p.gc.lng + (ux * s * GREEN_R) / (111320 * Math.cos(p.gc.lat * rad))
        });
        p = Object.assign({}, p, {
          gf: p.gf || step(1),      // 앞 = 내가 있는 쪽
          gb: p.gb || step(-1),     // 뒤 = 반대쪽
          gEdgeAuto: !p0.gf || !p0.gb
        });
      }
    }
  }
  return p;
}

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

/* 티에 서서 누르면: 그 자리를 티로 저장하고 곧바로 그린을 찍게 해준다 */
function markTeeHere() {
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  const key = holeKey(curHole());
  const p = DB.pts[key] = DB.pts[key] || {};
  p.tee = { lat: +lastPos.lat.toFixed(7), lng: +lastPos.lng.toFixed(7) };
  save();
  PK.lat = lastPos.lat; PK.lng = lastPos.lng;
  PK.zf = zfForHole(holeInfo(curHole()).m);
  PK.opened = true;
  if (!pointsOf(curHole()).gc) {     // 그린을 아직 모르면 찍게 한다
    PK.needGreen = true;
    pkOpen(curHole());
    toast('티 저장됨 — 그린 한가운데를 찍어주세요');
  } else {                           // 이미 알면 바로 홀 그림만 다시 그린다
    TAP = null; drawHole();
    checkTee();
  }
}

/* 티→그린이 공식 거리와 크게 다르면 그린 좌표가 의심스럽다 */
function checkTee() {
  const h = curHole(), p = pointsOf(h), info = holeInfo(h);
  const warn = $('teeWarn');
  if (!p.tee || !p.gc || !info.m) { warn.hidden = true; $('pickBtn').hidden = true; return; }
  const d = Math.round(distM(p.tee, p.gc));
  const gap = d - info.m;
  const fix = $('pickBtn');
  if (Math.abs(gap) > 45) {
    warn.hidden = false; if (fix) fix.hidden = false;
    warn.innerHTML = `티→그린이 <b>${d}m</b>인데 스코어카드는 <b>${info.m}m</b>입니다. ` +
      `그린 위치가 다를 수 있으니 <b>그린 위치 고치기</b>로 확인해 주세요.`;
    toast('그린 위치를 확인해 주세요');
  } else {
    warn.hidden = true; if (fix) fix.hidden = true;
    toast(`오늘 티 저장됨 — 그린까지 ${d}m (스코어카드 ${info.m}m)`);
  }
}
$('teeHereBtn').onclick = markTeeHere;
$('teeHereBtn2').onclick = markTeeHere;

$('shotBtn').onclick = () => {
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  if (!shotFrom) {
    shotFrom = { lat: lastPos.lat, lng: lastPos.lng };
    $('shotBtn').textContent = '📏 여기서 다시 측정';
    $('shotOut').textContent = '친 자리를 찍었습니다 — 공 있는 곳으로 가면 몇 m 쳤는지 나옵니다';
  } else {
    shotFrom = { lat: lastPos.lat, lng: lastPos.lng };
    $('shotOut').textContent = '이 자리에서 다시 측정합니다';
  }
};


/* ---------- 홀 그림 (위에서 내려다본 모식도) ---------- */
let MAPV = null, TAP = null;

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
    const on = id => { const s = document.getElementById(id); return s && s.classList.contains('on'); };
    if (on('pick')) { try { drawPick(); } catch (e) {} }
    else if (on('play')) drawMap();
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
  const from = lastPos || p.tee || p.gb || p.gf;   // 셋 다 없을 수 있다(위치 잡기 전)
  let ang = 0;                                     // 기준이 없으면 북쪽이 위
  if (from) { const f = toXY(base, from); ang = Math.atan2(-f.x, -f.y); }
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
  MAPV = { base, ang, cx, cy, sc, W, H };

  const onSat = drawSat(g, W, H, base, ang, cx, cy, sc);

  // 페어웨이 선 (위성 사진에서는 실제 페어웨이가 보이므로 생략)
  const me = list.find(o => o.kind === 'me'), gr = list.find(o => o.kind === 'green');
  const tee = list.find(o => o.kind === 'tee');
  if (!onSat) {
    g.strokeStyle = '#cfe3d4'; g.lineWidth = 26; g.lineCap = 'round';
    if (tee && gr) { const a = P(tee.v), b = P(gr.v); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  }
  // 50m 간격 파란 선 — 그린에서부터 뒤로
  if (gr && tee) {
    const total = distM(p.gc, p.tee);
    const half = 46;                                   // 선 길이(반쪽, m)
    g.lineWidth = 2; g.font = '800 11px system-ui'; g.textAlign = 'center';
    for (let d = 50; d < total - 12; d += 50) {
      const t = d / total;                             // 그린 기준 d m 뒤
      const v = { x: gr.v.x + (tee.v.x - gr.v.x) * t, y: gr.v.y + (tee.v.y - gr.v.y) * t };
      const ux = (tee.v.x - gr.v.x) / total, uy = (tee.v.y - gr.v.y) / total;   // 단위벡터
      const a1 = P({ x: v.x - uy * half, y: v.y + ux * half });
      const b1 = P({ x: v.x + uy * half, y: v.y - ux * half });
      g.strokeStyle = onSat ? 'rgba(90,170,255,.95)' : 'rgba(60,130,220,.75)';
      g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(b1.x, b1.y); g.stroke();
      const lb = P(v);
      const txt = d + '';
      const w = g.measureText(txt).width + 9;
      g.fillStyle = onSat ? 'rgba(10,30,60,.72)' : 'rgba(255,255,255,.9)';
      g.beginPath(); g.roundRect(b1.x - w / 2 + 2, b1.y - 9, w, 17, 8); g.fill();
      g.fillStyle = onSat ? '#bfe0ff' : '#2b6cb0';
      g.fillText(txt, b1.x + 2, b1.y + 4);
    }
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

  // 그린 앞/뒤 (직접 찍은 것만 — 자동 계산분은 그린 원과 겹쳐 지저분하다)
  [['gf', '앞'], ['gb', '뒤']].forEach(([k, lb]) => {
    if (p.gEdgeAuto) return;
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
  // 손으로 누른 지점까지 직선거리
  if (TAP && lastPos) {
    const q = P(rot(toXY(base, TAP)));
    const me2 = P(rot(toXY(base, lastPos)));
    g.strokeStyle = '#ffb000'; g.lineWidth = 2.5; g.setLineDash([5, 5]);
    g.beginPath(); g.moveTo(me2.x, me2.y); g.lineTo(q.x, q.y); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffb000'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(q.x, q.y, 8, 0, 7); g.fill(); g.stroke();
    const d = Math.round(distM(lastPos, TAP));
    const mid = { x: (me2.x + q.x) / 2, y: (me2.y + q.y) / 2 };
    const txt = d + 'm';
    g.font = '800 13px system-ui'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 14;
    g.fillStyle = '#1b1407'; g.strokeStyle = '#ffb000'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(mid.x - w / 2, mid.y - 11, w, 22, 11); g.fill(); g.stroke();
    g.fillStyle = '#ffd98a'; g.fillText(txt, mid.x, mid.y + 5);
  }
  g.shadowBlur = 0;
}

/* 홀 그림을 손으로 누르면 그 지점까지 직선거리 */
function tapOnMap(ev) {
  if (!MAPV || !R) return;
  const cv = $('holeMap'), r = cv.getBoundingClientRect();
  const X = ev.clientX - r.left, Y = ev.clientY - r.top;
  const { base, ang, cx, cy, sc, W, H } = MAPV;
  const rx = cx + (X - W / 2) / sc, ry = cy - (Y - H / 2) / sc;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const east = rx * cs + ry * sn, north = -rx * sn + ry * cs;
  const lat = base.lat + north / 111320;
  const lng = base.lng + east / (111320 * Math.cos(base.lat * Math.PI / 180));
  if (TAP && distM(TAP, { lat, lng }) < 12 / Math.max(sc, .2)) { TAP = null; }  // 같은 곳 다시 누르면 해제
  else TAP = { lat, lng };
  drawMap();
  if (TAP && !lastPos) toast('내 위치를 아직 못 잡아 거리를 낼 수 없습니다');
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
  if (!p.gEdgeAuto) {                       // 직접 찍은 앞/뒤만 칩으로 보여준다
    if (p.gf) items.push({ n: '그린 앞', c: '#2f9e5f', d: distM(lastPos, p.gf) });
    if (p.gb) items.push({ n: '그린 뒤', c: '#1d7a46', d: distM(lastPos, p.gb) });
  }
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
  drawScore(); syncEndBtn();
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
  syncSaveBtn();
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
function syncSaveBtn() {
  const b = $('saveRound'); if (!b) return;
  const { done, all } = roundLeft();
  const ready = all > 0 && done >= all;
  b.classList.toggle('off', !ready);
  b.textContent = ready ? '이 라운드 저장' : `이 라운드 저장 (스코어 ${done}/${all})`;
}

$('saveRound').onclick = () => {
  const me = players()[0];
  const { done, all } = roundLeft();
  if (done < all) {
    if (!confirm(`아직 ${all - done}개 홀 스코어가 비어 있습니다.\n그래도 저장할까요?`)) return;
  }
  const total = R.holes.reduce((s, h) => s + (scoreOf(me, holeKey(h)).s || 0), 0);
  const courses = `${nineOf(DB.cfg.nineA).name}·${nineOf(DB.cfg.nineB).name}`;
  const d = new Date();
  const date = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
  DB.rounds = DB.rounds || [];
  DB.rounds.push({ date, courses, total, tee: DB.cfg.tee,
    detail: R.holes.map(h => ({ k: holeKey(h), s: scoreOf(me, holeKey(h)).s || 0, p: scoreOf(me, holeKey(h)).p || 0 })) });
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



/* ---------- 등록 현황 ---------- */
$('regBtn').onclick = () => {
  const rows = [];
  for (const [k, n] of Object.entries(COURSE.nines)) {
    for (let i = 1; i <= 9; i++) {
      const p = pointsOf({ nine: k, no: i });
      rows.push(`<div class="rg">
        <span class="n">${n.name} ${i}번</span>
        <span class="b ${p.gc ? 'ok' : ''}">${p.gc ? (p.gcAuto ? '그린 (내장)' : '그린 ✓') : '그린 —'}</span>
        <span class="b">${p.tee ? '티 ✓' : '티 —'}</span>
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
drawCourses();
show('courses');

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
