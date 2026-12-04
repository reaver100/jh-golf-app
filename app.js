/* 골프 GPS — 그린까지 거리, 샷 거리, 그린 공략 노트 */
(() => {
'use strict';

const BUILD = '2026-12-04 13:30';
const $ = id => document.getElementById(id);
const LAST = 'golf.lastCourse';

/* ---------- 저장 (골프장마다 따로) ---------- */
const DEF = { cfg: { tee: 'white', unit: 'm', nineA: '', nineB: '', mates: '', pic: true, drive: 200 },
  pts: {}, notes: {}, scores: {}, rounds: [], cal: {} };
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
  def.cfg.drive = 200;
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

function courseHits(q) {
  const s = (q || '').trim().toLowerCase();
  const all = Object.values(COURSES);
  if (!s) return all;
  return all.filter(c =>
    (c.name || '').toLowerCase().includes(s) ||
    (c.where || '').toLowerCase().includes(s) ||
    (c.aliases || []).some(x => String(x).toLowerCase().includes(s)));
}

function cardHtml(c) {
  const n = Object.keys(c.nines).length * 9;
  return `<button class="ccard" data-c="${c.id}" type="button">
    <b>${esc(c.name)}</b><span>${n}홀 · ${esc(c.where)}</span></button>`;
}

function drawCourses() {
  $('courseList').innerHTML = Object.values(COURSES).map(cardHtml).join('');
  $('courseNote').textContent = `등록된 골프장 ${Object.keys(COURSES).length}곳`;
  drawAllRounds();
}

/* 입력하는 대로 후보를 보여준다 */
function drawSuggest() {
  const q = $('courseSearch').value;
  const box = $('courseSuggest');
  if (!q.trim()) { box.hidden = true; box.innerHTML = ''; return; }
  const hits = courseHits(q);
  box.hidden = false;
  box.innerHTML = hits.length
    ? hits.map(cardHtml).join('')
    : `<div class="nohit">'${esc(q)}'에 맞는 골프장이 없습니다. 말씀해 주시면 추가해 드립니다.</div>`;
}

$('courseSearch').addEventListener('input', drawSuggest);
$('courseSearch').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const hits = courseHits($('courseSearch').value);
  if (hits.length) openCourse(hits[0].id);
});
$('showAll').onclick = () => {
  const list = $('courseList');
  list.hidden = !list.hidden;
  $('showAll').textContent = list.hidden ? '등록 골프장 전체보기' : '목록 접기';
};
const pickCourse = e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  openCourse(b.dataset.c);
};
$('courseList').onclick = pickCourse;
$('courseSuggest').onclick = pickCourse;

/* 지난 라운드 한 건 지우기 */
$('allRounds').onclick = e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  const cid = b.dataset.del, date = b.dataset.d, total = +b.dataset.t, at = b.dataset.at;
  const cname = (COURSES[cid] || {}).name || '';
  if (!confirm(`${date} ${cname} ${total}타 기록을 지울까요?\n되돌릴 수 없습니다.`)) return;
  const key = 'golf.' + cid + '.v1';
  let v = null;
  try { v = JSON.parse(localStorage.getItem(key)); } catch (err) {}
  if (!v || !Array.isArray(v.rounds)) return;
  const i = v.rounds.findIndex(r => (at ? String(r.at) === at : (r.date === date && r.total === total)));
  if (i < 0) { toast('이미 지워진 기록입니다'); drawAllRounds(); return; }
  v.rounds.splice(i, 1);
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (err) { toast('지우지 못했습니다'); return; }
  if (COURSE && COURSE.id === cid) DB.rounds = v.rounds;      // 열려 있는 골프장이면 메모리도 맞춘다
  drawAllRounds(); toast('지웠습니다');
};

/* 골프장마다 저장소가 따로라 전부 읽어서 날짜순으로 모은다 */
function drawAllRounds() {
  const out = [];
  Object.values(COURSES).forEach(c => {
    let v = null;
    try { v = JSON.parse(localStorage.getItem('golf.' + c.id + '.v1')); } catch (e) {}
    (v && v.rounds || []).forEach(r => out.push(Object.assign({ cname: c.name, cid: c.id }, r)));
  });
  out.sort((x, y) => String(y.date).localeCompare(String(x.date)));
  $('allRounds').innerHTML = out.length
    ? out.map(r => `<div class="rrow">
        <span class="rd">${esc(r.date)}</span>
        <span class="rc"><b>${esc(r.cname)}</b><i>${esc(r.courses || '')}</i></span>
        <span class="rt">${r.total}타</span>
        <button class="rx" type="button" data-del="${r.cid}" data-at="${r.at || ''}"
          data-d="${esc(r.date)}" data-t="${r.total}" aria-label="삭제">×</button>
      </div>`).join('')
    : '<div class="dim">아직 저장한 라운드가 없습니다. 라운드를 마치고 스코어카드에서 저장하면 여기에 쌓입니다.</div>';
}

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
  if (watchId !== null) return;
  /* 미리보기용: 주소에 ?sim=위도,경도 를 붙이면 그 자리에 서 있는 것으로 친다 */
  const sim = new URLSearchParams(location.search).get('sim');
  if (sim) {
    const [la, ln] = sim.split(',').map(Number);
    if (isFinite(la) && isFinite(ln)) {
      watchId = -1;
      const tick = () => {
        lastPos = { lat: la, lng: ln, acc: 5 };
        drawDist(); gpsText($('gpsState')); syncTeeBtn(); gpsText($('gpsState2'));
      };
      tick(); setInterval(tick, 1500);
      return;
    }
  }
  if (!navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(
    p => {
      lastPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 99 };
      drawDist(); gpsText($('gpsState')); syncTeeBtn(); gpsText($('gpsState2'));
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
  $('driveLen').value = DB.cfg.drive || 200;
  $('driveLen').onchange = () => {
    const v = Math.max(80, Math.min(330, +$('driveLen').value || 200));
    DB.cfg.drive = v; $('driveLen').value = v; save();
  };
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

/* 공식 야디지북의 IP 거리. 화이트 티일 때만 쓴다(그 티 기준 숫자라서). */
function ipText(h) {
  try {
    if (DB.cfg.tee !== 'white') return '';
    const v = COURSE && COURSE.ip && COURSE.ip[holeKey(h)];
    if (!v || !v.length) return '';
    const a = v[0];                       // 티샷 목표가 되는 첫 IP만 적는다
    return ` · IP ${a[0]}${uName()} (남은 ${a[1]}${uName()})`;
  } catch (e) { return ''; }
}

function drawHole() {
  const h = curHole(), info = holeInfo(h);
  const teeName = (COURSE.tees.find(t => t.id === DB.cfg.tee) || {}).name || '';
  $('holeName').textContent = `${info.nineName} ${h.no}번 (${R.i + 1}/18)`;
  $('holeSub').textContent = `파 ${info.par} · ${teeName} ${info.m}${uName()}` + ipText(h);
  shotFrom = null; TAP = null; $('shotOut').textContent = '';
  $('shotBtn').textContent = '📏 샷 거리 측정';
  const need = !pointsOf(h).gc;
  $('teeAsk').hidden = !need;
  $('teeHereBtn2').hidden = false;  // 티 버튼은 어느 홀에서나 거리 옆 한 자리에 둔다
  $('shotBtn').hidden = need;
  try { checkTee(); syncEndBtn(); } catch (e) {}
  drawDist(); gpsText($('gpsState')); syncTeeBtn();
  try { drawScore(); } catch (e) {}
  try { syncGuide(); } catch (e) {}
  try { syncSatBtn(); drawMap(); drawPoiDist(); } catch (e) { console.error('drawMap', e); }
}

function turnsOf(h) {
  const t = COURSE && COURSE.turns && COURSE.turns[holeKey(h)];
  return Array.isArray(t) ? t : [];
}

function cupOf(nine, no) {
  const c = COURSE && COURSE.cups && COURSE.cups[nine];
  return c ? c[no - 1] : null;
}

/* 등록된 화이트 티. 티 버튼을 누르면 그날 위치로 덮어쓴다. */
function teeOf(nine, no) {
  const t = COURSE && COURSE.teeW && COURSE.teeW[nine];
  return (t && t[no - 1]) || null;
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
  if (!p.tee) {
    const t = teeOf(h.nine, h.no);
    if (t) p = Object.assign({}, p, { tee: t, teeAuto: true });
  }
  if (!p.gc && p.tee && COURSE && COURSE.greenPick) {
    /* 그린 후보가 번호마다 여러 곳일 때, 티에서 공식 거리에 맞는 곳을 고른다 */
    const want = holeInfo(h).m;
    let best = null;
    COURSE.greenPick.forEach(c => {
      if (c.n !== h.no) return;
      const gap = Math.abs(distM(p.tee, c) - want);
      if (!best || gap < best.gap) best = { gap, c };
    });
    if (best && best.gap <= 45) p = Object.assign({}, p, { gc: best.c, gcAuto: true });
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
  try { syncTeeBtn(); } catch (e) {}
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
    $('distUnit').textContent = '그린 중앙까지';
  } else {
    $('distMain').textContent = Math.round(toUnit(distM(lastPos, p.gc)));
    $('distUnit').textContent = '그린 중앙까지';
  }
  show1($('distF'), p.gf); show1($('distB'), p.gb);

  if (shotFrom && lastPos) {
    const d = Math.round(toUnit(distM(shotFrom, lastPos)));
    $('shotOut').textContent = `친 지점에서 ${d}${uName()}`;
  }
  try { drawMap(); drawPoiDist(); } catch (e) { console.error('drawMap', e); }
}

$('prevHole').onclick = () => { if (R.i > 0) { R.i--; drawHole(); } };
$('nextHole').onclick = () => { if (R.i < R.holes.length - 1) { R.i++; drawHole(); } };

/* 티 근처에서만 버튼이 살아 있게 한다 — 그린까지 거리가 홀 길이와 비슷할 때 */
function syncTeeBtn() {
  const b = $('teeHereBtn2'); if (!b || !R) return;
  const p = pointsOf(curHole()), info = holeInfo(curHole());
  const d = (lastPos && p.gc) ? distM(lastPos, p.gc) : null;
  const near = d != null && info.m && Math.abs(d - info.m) <= 45;
  // 그린이 아직 없는 홀은 비교할 거리가 없으니 티에 섰다고 믿고 눌리게 둔다
  const open = near || (!p.gc && !!lastPos);
  b.classList.toggle('off', !open);
  b.textContent = near ? '📍 화이트 티' : (lastPos ? '티에서 누르기' : '위치 확인 중');
}

/* 티에 서서 누르면: 그 자리를 티로 저장하고 곧바로 그린을 찍게 해준다 */
function markTeeHere() {
  if (!lastPos) { toast('위치를 아직 못 잡았습니다'); return; }
  const info0 = holeInfo(curHole()), p0 = pointsOf(curHole());
  if (p0.gc && info0.m) {
    const d0 = Math.round(distM(lastPos, p0.gc));
    if (Math.abs(d0 - info0.m) > 45 &&
        !confirm(`여기서 그린까지 ${d0}m인데 이 홀은 ${info0.m}m입니다.\n티에서 꽤 떨어진 자리인데 여기를 티로 저장할까요?`)) return;
  }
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
  if ($('pickBtn')) $('pickBtn').hidden = !p.gc;   // 그린만 있으면 늘 보인다
  if (!p.tee || !p.gc || !info.m) { warn.hidden = true; return; }
  const d = Math.round(distM(p.tee, p.gc));
  const gap = d - info.m;
  if (Math.abs(gap) > 45) {
    warn.hidden = false;
    warn.innerHTML = `티→그린이 <b>${d}m</b>인데 스코어카드는 <b>${info.m}m</b>입니다. ` +
      `그린 위치가 다를 수 있으니 <b>그린 위치 고치기</b>로 확인해 주세요.`;
    toast('그린 위치를 확인해 주세요');
  } else {
    warn.hidden = true;
    toast(`오늘 티 저장됨 — 그린까지 ${d}m (스코어카드 ${info.m}m)`);
  }
}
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
const SAT = { cache: new Map(), fail: new Map(), timer: null, hadTile: false };
/* 위성 / 공식 홀 그림 전환. 기본은 위성. */
/* 공식 홀 그림이 기본 화면. 위성은 버튼을 누르면 나온다 */
const satOn = () => DB.cfg.pic === false;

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
  im.onload = () => { im.ready = true; SAT.fail.delete(url); satRedraw(); };
  // 한 번 실패한 타일을 영영 안 다시 받아서 그림으로 떨어지곤 했다. 몇 번은 다시 받아본다
  im.onerror = () => {
    im.ready = false;
    const n2 = (SAT.fail.get(url) || 0) + 1;
    SAT.fail.set(url, n2);
    if (n2 <= 4) setTimeout(() => { SAT.cache.delete(url); satRedraw(); }, 500 * n2);
  };
  im.src = url;
  SAT.cache.set(url, im);
  if (SAT.cache.size > 500) SAT.cache.delete(SAT.cache.keys().next().value);
  return null;
}

/* 이 타일이 받아졌는지 / 받는 중인지 / 네 번 다 실패했는지.
   다 실패했으면 한 단계 낮은 배율로 내려가야 그림으로 안 떨어진다. */
function satState(z, x, y) {
  const n = 1 << z;
  if (x < 0 || y < 0 || x >= n || y >= n) return 'dead';
  const url = 'https://api.vworld.kr/req/wmts/1.0.0/' + VWORLD_KEY + '/Satellite/' + z + '/' + y + '/' + x + '.jpeg';
  const im = SAT.cache.get(url);
  if (im && im.ready) return 'ready';
  if ((SAT.fail.get(url) || 0) > 4) return 'dead';
  return 'wait';
}

/* 캔버스의 회전·축척에 맞춰 위성 타일을 깔아준다. 그린 방향이 위로 돌아간 상태 그대로. */
function drawSat(g, W, H, base, ang, cx, cy, sc) {
  if (!satOn() || !VWORLD_KEY) return false;
  const rad = Math.PI / 180, cosL = Math.cos(base.lat * rad);
  const dpr = window.devicePixelRatio || 1;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const e = W / 2 - cx * sc, f = H / 2 + cy * sc;

  /* 타일이 64장을 넘으면 한 단계씩 넓게(축척을 낮춰) 물러선다.
     전에는 그냥 포기해서 긴 홀(밸리 7·9번 같은)이 그림으로 떨어졌다.
     타일이 전부 실패한 배율에서도 한 단계 내려간다. 흐릿한 위성이 그림보다 낫다. */
  const z0 = Math.max(12, Math.min(19, Math.round(Math.log2(sc * dpr * 156543.033928 * cosL))));
  let m0, k, t0x, t1x, t0y, t1y, drew = false, z = z0;
  for (; z >= 12; z--) {
    const resInv = (1 << z) * 256 / (2 * Math.PI * 6378137 * cosL); // 머케이터 픽셀/미터
    const world = 256 * (1 << z);
    m0 = { x: (base.lng + 180) / 360 * world,
           y: (1 - Math.asinh(Math.tan(base.lat * rad)) / Math.PI) / 2 * world };
    k = sc / resInv;
    let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
    [[0, 0], [W, 0], [0, H], [W, H]].forEach(([X, Y]) => {
      const px = X - e, py = Y - f;
      const dx = (px * cs - py * sn) / k, dy = (px * sn + py * cs) / k;
      mnx = Math.min(mnx, m0.x + dx); mxx = Math.max(mxx, m0.x + dx);
      mny = Math.min(mny, m0.y + dy); mxy = Math.max(mxy, m0.y + dy);
    });
    t0x = Math.floor(mnx / 256); t1x = Math.floor(mxx / 256);
    t0y = Math.floor(mny / 256); t1y = Math.floor(mxy / 256);
    if ((t1x - t0x + 1) * (t1y - t0y + 1) > 64) continue;        // 너무 넓다 — 한 단계 물러선다

    /* 아직 받는 중인 타일이 하나라도 있으면 기다린다(다 받으면 satRedraw가 다시 그린다).
       하나도 없고 전부 죽었으면 이 배율은 포기하고 내려간다. */
    let ready = 0, waiting = 0;
    for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
      const s = satState(z, tx, ty);
      if (s === 'ready') ready++; else if (s === 'wait') waiting++;
    }
    if (!ready && !waiting) continue;                            // 전멸 — 한 단계 낮춰 다시
    break;                      // 받아졌거나 받는 중. 받는 중이면 satRedraw가 곧 다시 그린다
  }
  if (z < 12) { SAT.hadTile = false; return false; }
  const A = k * cs, B = -k * sn, C = k * sn, D = k * cs;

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

let mapWait = 0;                 // 지도 칸이 아직 0px일 때 다시 그리기 위한 횟수
function guideFor(h) {
  if (!COURSE || !COURSE.guideUrl) return null;
  const keys = Object.keys(COURSE.nines);
  const n = keys.indexOf(h.nine) * 9 + h.no;
  return COURSE.guideUrl
    .replace('{NN}', String(n).padStart(2, '0'))
    .replace('{NINE}', h.nine);
}

/* 그 홀의 공식 코스공략 그림 주소 */
function holeImgFor(h) {
  const N = COURSE && COURSE.nines[h.nine];
  if (N && Array.isArray(N.img)) return N.img[h.no - 1] || null;
  if (COURSE && COURSE.holeImg)
    return COURSE.holeImg.replace('{N}', h.nine).replace('{HH}', String(h.no).padStart(2, '0'));
  return null;
}

function syncGuide() {
  const w = $('guideWrap'), a = $('guideLink'), im = $('guideImg'), box = $('guideBox');
  if (!w || !a || !im) return;
  const h = curHole();
  const u = guideFor(h);
  const pic = holeImgFor(h);
  const N = COURSE.nines[h.nine];
  const tipEl = $('guideTip');
  const tip = N && Array.isArray(N.tip) ? N.tip[h.no - 1] : null;
  if (tipEl) { tipEl.textContent = tip || ''; tipEl.style.display = tip ? 'block' : 'none'; }
  if (!u && !pic) { w.style.display = 'none'; return; }
  w.style.display = 'block';
  if (pic) { box.style.display = 'block'; if (im.src !== pic) { im.src = pic; box.scrollTop = 0; } }
  else box.style.display = 'none';
  a.href = u || '#';
  a.textContent = (COURSE.guideName || '공식 홈페이지') + '에서 보기';
  a.style.display = u ? 'block' : 'none';
}

/* 내가 이 홀 위에 있나 — 티~그린 선에서 150m 안이면 이 홀로 본다 */
function onThisHole(me, p) {
  if (!p || !p.gc) return false;
  if (!p.tee) return distM(me, p.gc) < 420;          // 티를 모르면 그린 기준으로 넉넉히
  const A = toXY(p.gc, p.tee), M = toXY(p.gc, me);   // 그린이 원점
  const L2 = A.x * A.x + A.y * A.y;
  const t = L2 ? Math.max(0, Math.min(1, (M.x * A.x + M.y * A.y) / L2)) : 0;
  return Math.hypot(M.x - A.x * t, M.y - A.y * t) < 150;
}

/* 그린 미등록 홀: 공략선 없이 위성 사진만. 가운데는 내 위치, 없으면 티나 골프장 한가운데 */
function drawBareSat(cv, p, hint) {
  // 가운데는 이 홀의 티. 없으면 골프장 한가운데.
  // 내 위치를 가운데로 잡으면 집에서 열었을 때 우리 동네가 나와 버린다
  const base0 = p.tee || (COURSE && COURSE.center);
  const near = lastPos && base0 && distM(lastPos, base0) < 200;
  const c = base0 || lastPos;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !H) {
    if (mapWait < 60) { mapWait++; requestAnimationFrame(() => { try { drawMap(); } catch (e) {} }); }
    return;
  }
  mapWait = 0;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  if (!c) { MAPV = null; hint.hidden = false; hint.textContent = '위치를 잡으면 위성 사진이 나옵니다'; return; }
  const sc = Math.min(W, H) / 350;                 // 짧은 쪽이 350m쯤 보이게
  const on = drawSat(g, W, H, c, 0, 0, 0, sc);     // 북쪽이 위
  MAPV = on ? { base: c, ang: 0, cx: 0, cy: 0, sc, W, H } : null;
  hint.hidden = on;
  if (!on) { hint.textContent = '위성 사진 불러오는 중…'; return; }
  const P = v => ({ x: W / 2 + v.x * sc, y: H / 2 - v.y * sc });
  if (TAP) {                                       // 눌러놓은 지점과 나까지의 거리
    const q = P(toXY(c, TAP));
    g.strokeStyle = '#c0392b'; g.lineWidth = 2; g.setLineDash([6, 5]);
    if (near) { const m = P(toXY(c, lastPos)); g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(q.x, q.y); g.stroke(); }
    g.setLineDash([]);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#c0392b'; g.lineWidth = 3;
    g.beginPath(); g.arc(q.x, q.y, 8, 0, 7); g.fill(); g.stroke();
    if (near) {
      const txt = Math.round(toUnit(distM(lastPos, TAP))) + uName();
      g.font = '800 13px system-ui'; g.textAlign = 'center';
      const w = g.measureText(txt).width + 12;
      g.fillStyle = '#ffffffe8'; g.strokeStyle = '#cfe3d4'; g.lineWidth = 1;
      g.beginPath(); g.roundRect(q.x - w / 2, q.y - 34, w, 22, 11); g.fill(); g.stroke();
      g.fillStyle = '#243b2c'; g.fillText(txt, q.x, q.y - 19);
    }
  }
  if (near) {                                      // 내 자리 (홀 근처일 때만)
    const q = P(toXY(c, lastPos));
    g.fillStyle = '#ffffff'; g.strokeStyle = '#c0392b'; g.lineWidth = 3;
    g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#c0392b'; g.beginPath(); g.arc(q.x, q.y, 4, 0, 7); g.fill();
  }
}

/* ================= 공식 홀 그림 위에 내 위치 =================
   그림에는 좌표가 없다. 홀마다 티와 그린을 그림 위에서 한 번씩 찍어주면,
   그 두 점과 실제 티·그린 좌표로 축척·회전·이동이 정해진다.
   그 뒤로는 어떤 좌표든 그림 위 어디인지 계산된다. */
const PICC = new Map();          // url -> Image
let PICV = null;                 // 지금 그린 그림의 위치/크기와 좌표 변환

function picImg(url) {
  let im = PICC.get(url);
  if (im) return im.ready ? im : null;
  im = new Image();
  im.onload = () => { im.ready = true; try { drawMap(); } catch (e) {} };
  im.onerror = () => { im.bad = true; try { drawMap(); } catch (e) {} };
  im.src = url; PICC.set(url, im);
  return null;
}

/* 등록된 보정값: 앱에서 찍은 것이 먼저, 없으면 course.js 에 넣어둔 값 */
function calOf(h) {
  const k = holeKey(h), mine = (DB.cal || {})[k];
  if (mine) return mine;                            // 직접 찍은 것이 항상 먼저다
  const v = COURSE && COURSE.cal && COURSE.cal[k];
  if (v && v.length === 4) return { tx: v[0], ty: v[1], gx: v[2], gy: v[3] };
  return null;
}

/* 그림 위 좌표 변환. box는 그림이 캔버스에 그려진 자리 */
function picMap(h, box) {
  const c = calOf(h);
  const p = pointsOf(h);
  if (!c || c.tx == null || c.gx == null || !p.tee || !p.gc) return null;
  const A = box.F(c.tx, c.ty), B = box.F(c.gx, c.gy);
  const w = toXY(p.tee, p.gc);
  const wx = w.x, wy = -w.y;                       // 화면은 아래가 +y
  const vx = B.x - A.x, vy = B.y - A.y;
  const lw = Math.hypot(wx, wy), lv = Math.hypot(vx, vy);
  if (!(lw >= 1) || !(lv >= 4)) return null;          // NaN도 여기서 걸러진다
  const s = lv / lw, ph = Math.atan2(vy, vx) - Math.atan2(wy, wx);
  const cs = Math.cos(ph), sn = Math.sin(ph);
  return pt => {
    const d = toXY(p.tee, pt), x = d.x, y = -d.y;
    return { x: A.x + s * (x * cs - y * sn), y: A.y + s * (x * sn + y * cs) };
  };
}

function drawPicHole(cv, h, url) {
  const hint = $('mapHint');
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !H) { if (mapWait < 60) { mapWait++; requestAnimationFrame(() => { try { drawMap(); } catch (e) {} }); } return; }
  mapWait = 0;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const im = picImg(url);
  if (!im) {
    PICV = null; hint.hidden = false;
    hint.textContent = (PICC.get(url) || {}).bad ? '공식 그림을 불러오지 못했습니다' : '공식 그림 불러오는 중…';
    return;
  }
  hint.hidden = true;
  /* 루트52처럼 그림이 야디지북 한 페이지면 홀 평면도 부분만 잘라서 보여준다 */
  const cr = (COURSE && COURSE.imgCrop) || [0, 0, 1, 1];
  const cw = cr[2] - cr[0], ch = cr[3] - cr[1];
  const sx = cr[0] * im.width, sy = cr[1] * im.height;
  const sw = cw * im.width, sh = ch * im.height;
  const sc = Math.min(W / sw, H / sh);
  const iw = sw * sc, ih = sh * sc;
  const ox = (W - iw) / 2, oy = (H - ih) / 2;
  g.drawImage(im, sx, sy, sw, sh, ox, oy, iw, ih);
  const box = {
    ox, oy, iw, ih, W, H,
    F: (fx, fy) => ({ x: ox + (fx - cr[0]) / cw * iw, y: oy + (fy - cr[1]) / ch * ih }),
    I: (px, py) => ({ fx: cr[0] + (px - ox) / iw * cw, fy: cr[1] + (py - oy) / ih * ch })
  };
  const P = picMap(h, box);
  PICV = { box, P, key: holeKey(h) };
  const c = calOf(h);
  if (!P) {                                        // 아직 안 맞춘 홀
    g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(0, H - 54, W, 54);
    g.fillStyle = '#fff'; g.font = 'bold 15px system-ui'; g.textAlign = 'center';
    g.fillText(c && c.tx != null ? '이제 그린을 눌러주세요' : '그림에서 티를 눌러주세요', W / 2, H - 31);
    g.font = '13px system-ui'; g.fillStyle = '#cfe8d8';
    g.fillText('티 → 그린 두 곳을 찍으면 내 위치가 그림에 나옵니다', W / 2, H - 12);
    if (c && c.tx != null) dot(g, box.F(c.tx, c.ty), '#2bd', '티');
    return;
  }
  const p = pointsOf(h);
  const me = (lastPos && onThisHole(lastPos, p)) ? lastPos : null;
  /* 티를 떠났으면 공략선을 지금 서 있는 자리에서 다시 긋고, 지나온 꺾임은 뺀다 */
  const from = (me && distM(me, p.tee) > 25) ? me : null;
  const ahead = turnsOf(h).filter(t => !from || distM(t, p.gc) < distM(from, p.gc) - 15);
  const nodes = [from || p.tee].concat(ahead, [p.gc]).filter(Boolean);
  const path = nodes.map(P);
  g.strokeStyle = 'rgba(255,215,0,.95)'; g.lineWidth = 4; g.lineJoin = 'round';
  g.beginPath(); path.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke();
  dot(g, P(p.tee), '#1e90ff', '티');
  dot(g, P(p.gc), '#ff3b30', '그린');

  /* 드라이버 낙하 지점 — 아직 티에 있을 때만 */
  const drv = +DB.cfg.drive || 0, tot = pathLen(nodes);
  if (!from && drv > 20 && drv < tot - 15) {
    const q = P(ptAlong(nodes, drv));
    g.strokeStyle = '#ffd34d'; g.lineWidth = 2.5; g.setLineDash([4, 4]);
    g.beginPath(); g.arc(q.x, q.y, 13, 0, 7); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(q.x, q.y, 3.5, 0, 7); g.fill();
    const txt = `드라이버 ${drv}${uName()} · 남은 ${Math.round(toUnit(tot - drv))}${uName()}`;
    g.font = '800 11.5px system-ui'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 14;
    const bx = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, q.x));
    g.fillStyle = 'rgba(60,45,5,.85)'; g.strokeStyle = '#ffd34d'; g.lineWidth = 1.2;
    g.beginPath(); g.roundRect(bx - w / 2, q.y + 16, w, 20, 10); g.fill(); g.stroke();
    g.fillStyle = '#ffe9a3'; g.fillText(txt, bx, q.y + 30);
  }

  if (me) {
    const q = P(me);
    g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.fillStyle = 'rgba(0,200,120,.95)';
    g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
    const t = Math.round(toUnit(distM(me, p.gc))) + uName();
    g.font = 'bold 16px system-ui'; g.textAlign = 'center';
    const tw = g.measureText(t).width;
    const bx = Math.max(tw / 2 + 10, Math.min(W - tw / 2 - 10, q.x));
    g.fillStyle = 'rgba(0,0,0,.72)';
    g.beginPath(); g.roundRect(bx - tw / 2 - 8, q.y - 36, tw + 16, 24, 12); g.fill();
    g.fillStyle = '#fff'; g.fillText(t, bx, q.y - 19);
  }
}

/* 경로(위도·경도 점들)를 따라간 길이와, 출발점에서 d m 떨어진 지점 */
function pathLen(ns) {
  let s = 0;
  for (let i = 0; i + 1 < ns.length; i++) s += distM(ns[i], ns[i + 1]);
  return s;
}
function ptAlong(ns, d) {
  let r = d;
  for (let i = 0; i + 1 < ns.length; i++) {
    const L = distM(ns[i], ns[i + 1]);
    if (r <= L) {
      const t = L ? r / L : 0;
      return { lat: ns[i].lat + (ns[i + 1].lat - ns[i].lat) * t,
               lng: ns[i].lng + (ns[i + 1].lng - ns[i].lng) * t };
    }
    r -= L;
  }
  return ns[ns.length - 1];
}

function dot(g, q, col, lb) {
  g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.fillStyle = col; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
  if (lb) {
    g.font = 'bold 12px system-ui'; g.textAlign = 'left';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.75)';
    g.strokeText(lb, q.x + 10, q.y + 4); g.fillStyle = '#fff'; g.fillText(lb, q.x + 10, q.y + 4);
  }
}

/* 그림 위를 누르면 티 → 그린 순으로 기준점을 잡는다 */
function tapOnPic(ev) {
  if (!PICV || !PICV.box) return false;
  const h = curHole(), k = holeKey(h);
  const c0 = calOf(h) || {};
  if (c0.tx != null && c0.gx != null) return false;   // 이미 맞춰진 홀은 그냥 둔다
  const cv = $('holeMap'), r = cv.getBoundingClientRect();
  const { ox, oy, iw, ih } = PICV.box;
  const px = ev.clientX - r.left, py = ev.clientY - r.top;
  if (px < ox || px > ox + iw || py < oy || py > oy + ih) return true;
  const { fx, fy } = PICV.box.I(px, py);
  DB.cal = DB.cal || {};
  const c = DB.cal[k] || {};
  if (c.tx == null) { c.tx = fx; c.ty = fy; }
  else { c.gx = fx; c.gy = fy; }
  DB.cal[k] = c; save(); drawMap();
  if (c.gx != null) toast('맞췄습니다. 이제 그림에 내 위치가 나옵니다');
  return true;
}

function drawMap() {
  const cv = $('holeMap');
  if (!cv || !R) return;
  if (!satOn()) {
    const u = holeImgFor(curHole());
    if (u) { MAPV = null; drawPicHole(cv, curHole(), u); syncCalBtn(); return; }
  }
  PICV = null; syncCalBtn();
  const h = curHole();
  const p = pointsOf(h);
  const hint = $('mapHint');
  // 그린이 아직 없어도 위성 사진은 띄운다 — 홀 생김새를 눈으로 보려고
  if (!p.gc) { drawBareSat(cv, p, hint); return; }
  hint.hidden = true;

  const pts = [];
  const add = (pt, kind) => { if (pt) pts.push({ pt, kind }); };
  add(p.gc, 'green'); add(p.gf, 'gf'); add(p.gb, 'gb'); add(p.tee, 'tee');
  turnsOf(h).forEach(t => add(t, 'turn'));
  (p.pois || []).forEach(o => add(o, o.t));
  // 내 위치는 이 홀 위에 있을 때만 그림에 넣는다.
  // 옆 홀이나 집에 있을 때 넣으면 그림이 거기까지 담느라 홀이 납작해진다
  if (lastPos && onThisHole(lastPos, p)) add(lastPos, 'me');

  // 기준: 그린. 위쪽이 '그린 방향'이 되도록 회전
  const base = p.gc;
  // 돌리는 기준도 내 위치가 홀 근처일 때만. 멀면 티에서 그린 보는 방향으로 세운다
  const from = pts.some(o => o.kind === 'me') ? lastPos : (p.tee || p.gb || p.gf || lastPos);
  let ang = 0;                                     // 기준이 없으면 북쪽이 위
  if (from) { const f = toXY(base, from); ang = Math.atan2(-f.x, -f.y); }
  const rot = (v) => ({
    x: v.x * Math.cos(ang) - v.y * Math.sin(ang),
    y: v.x * Math.sin(ang) + v.y * Math.cos(ang)
  });
  const list = pts.map(o => ({ ...o, v: rot(toXY(base, o.pt)) }));

  // 화면 맞추기
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !H) {                                  // 화면 전환 중이면 보일 때 다시 그린다
    if (mapWait < 60) { mapWait++; requestAnimationFrame(() => { try { drawMap(); } catch (e) {} }); }
    return;
  }
  mapWait = 0;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);

  const pad = 20;
  // 화면에 담을 범위: 그린 ~ 내 위치(없으면 티). 걸어갈수록 저절로 확대된다
  const anchor = list.find(o => o.kind === 'me') || list.find(o => o.kind === 'tee');
  const fit = list.filter(o => o.kind === 'green' || o.kind === 'gf' || o.kind === 'gb');
  if (anchor) fit.push(anchor);
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  (fit.length ? fit : list).forEach(o => {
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
  // 공략선: 그린 → 꺾이는 점 → 티. 도그렉이면 선이 페어웨이를 따라 돈다
  const turnsV = list.filter(o => o.kind === 'turn').map(o => o.v);
  const pathV = (gr && tee) ? [gr.v].concat(turnsV.slice().reverse(), [tee.v]) : null;
  const segs = []; let totPath = 0;
  if (pathV) for (let i = 0; i < pathV.length - 1; i++) {
    const dx = pathV[i + 1].x - pathV[i].x, dy = pathV[i + 1].y - pathV[i].y;
    const L = Math.hypot(dx, dy) || 1;
    segs.push({ a: pathV[i], ux: dx / L, uy: dy / L, L }); totPath += L;
  }
  const atD = d => {                                    // 그린에서 d m 떨어진 지점
    let r = Math.max(0, Math.min(totPath, d));
    for (const s of segs) {
      if (r <= s.L) return { x: s.a.x + s.ux * r, y: s.a.y + s.uy * r, ux: s.ux, uy: s.uy };
      r -= s.L;
    }
    const s = segs[segs.length - 1];
    return { x: s.a.x + s.ux * s.L, y: s.a.y + s.uy * s.L, ux: s.ux, uy: s.uy };
  };
  const nearD = v => {                                  // 그 점이 경로상 어디쯤인지(그린 기준 m)
    let best = 0, bd = Infinity, acc = 0;
    for (const s of segs) {
      const t = Math.max(0, Math.min(s.L, (v.x - s.a.x) * s.ux + (v.y - s.a.y) * s.uy));
      const px = s.a.x + s.ux * t, py = s.a.y + s.uy * t;
      const dd = Math.hypot(v.x - px, v.y - py);
      if (dd < bd) { bd = dd; best = acc + t; }
      acc += s.L;
    }
    return best;
  };

  // 50m 간격 파란 선 — 그린에서부터 공략선을 따라
  if (pathV) {
    const half = 46;                                   // 선 길이(반쪽, m)
    g.lineWidth = 2; g.font = '800 11px system-ui'; g.textAlign = 'center';
    for (let d = 50; d < totPath - 12; d += 50) {
      const q = atD(d);
      const v = { x: q.x, y: q.y }, ux = q.ux, uy = q.uy;
      const a1 = P({ x: v.x - uy * half, y: v.y + ux * half });
      const b1 = P({ x: v.x + uy * half, y: v.y - ux * half });
      g.strokeStyle = onSat ? 'rgba(90,170,255,.95)' : 'rgba(60,130,220,.75)';
      g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(b1.x, b1.y); g.stroke();
      const lb = P(v);                                  // 기준선 위의 점
      const txt = d + '';
      const w = g.measureText(txt).width + 9;
      const lx = Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, lb.x - 52));   // 화면 안에 붙여 둔다
      g.fillStyle = onSat ? 'rgba(10,30,60,.78)' : 'rgba(255,255,255,.92)';
      g.beginPath(); g.roundRect(lx - w / 2, lb.y - 9, w, 18, 8); g.fill();
      g.fillStyle = onSat ? '#bfe0ff' : '#2b6cb0';
      g.fillText(txt, lx, lb.y + 4.5);
    }
  }

  // 홀 주변만 남기고 바깥은 눌러준다 (주차장·옆 홀이 눈에 안 띄게)
  if (onSat && pathV) {
    const hw = Math.max(45, Math.min(95, totPath * 0.26));   // 코리더 반폭(m)
    const ex = 40;                                            // 그린 뒤·티 뒤 여유(m)
    const L = [], Rr = [];
    for (let d = -ex; d <= totPath + ex; d += 12) {
      const q = atD(Math.max(0, Math.min(totPath, d)));
      const e = d < 0 ? d : (d > totPath ? d - totPath : 0);  // 양 끝 연장
      const bx = q.x + q.ux * e, by = q.y + q.uy * e;
      L.push(P({ x: bx - q.uy * hw, y: by + q.ux * hw }));
      Rr.push(P({ x: bx + q.uy * hw, y: by - q.ux * hw }));
    }
    g.save();
    g.beginPath(); g.rect(0, 0, W, H);
    g.moveTo(L[0].x, L[0].y);
    L.forEach(q => g.lineTo(q.x, q.y));
    for (let i = Rr.length - 1; i >= 0; i--) g.lineTo(Rr[i].x, Rr[i].y);
    g.closePath();
    g.fillStyle = 'rgba(5,18,11,.58)';
    g.fill('evenodd');
    g.restore();
  }

  if (onSat) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 5; }
  if (pathV && (me || tee)) {
    const from = (me || tee).v;
    const d0 = nearD(from);                            // 내 위치가 경로상 어디쯤
    g.strokeStyle = onSat ? '#ffffffcc' : '#8fc6a2'; g.lineWidth = 2; g.setLineDash([6, 6]);
    g.beginPath();
    const s0 = P(from); g.moveTo(s0.x, s0.y);
    for (let d = d0; d > 0; d -= 10) { const q = P(atD(d)); g.lineTo(q.x, q.y); }
    const ge = P(gr.v); g.lineTo(ge.x, ge.y);
    g.stroke(); g.setLineDash([]);
  }

  // 홀컵 — 깃발만 (그린 모양은 위성 사진이 보여준다)
  const gp = P(gr.v);
  g.strokeStyle = '#ffffff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(gp.x, gp.y); g.lineTo(gp.x, gp.y - 26); g.stroke();
  g.strokeStyle = '#13201a'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(gp.x, gp.y); g.lineTo(gp.x, gp.y - 26); g.stroke();
  g.fillStyle = '#ff3b30'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(gp.x, gp.y - 26); g.lineTo(gp.x + 17, gp.y - 20); g.lineTo(gp.x, gp.y - 14);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#ffffff'; g.strokeStyle = '#13201a'; g.lineWidth = 1.6;   // 홀컵 자리
  g.beginPath(); g.arc(gp.x, gp.y, 4, 0, 7); g.fill(); g.stroke();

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
  // 드라이버 낙하 지점 (티에서 설정 거리만큼)
  const drv = +DB.cfg.drive || 0;
  let drvShown = false;
  if (pathV && drv > 20) {
    const tot = totPath;
    if (drv < tot - 15) {
      drvShown = true;
      const q = P(atD(tot - drv));
      g.strokeStyle = '#ffd34d'; g.lineWidth = 2.5; g.setLineDash([4, 4]);
      g.beginPath(); g.arc(q.x, q.y, 13, 0, 7); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd34d';
      g.beginPath(); g.arc(q.x, q.y, 3.5, 0, 7); g.fill();
      const txt = `드라이버 ${drv}m · 남은 ${Math.round(tot - drv)}m`;
      g.font = '800 11.5px system-ui'; g.textAlign = 'center';
      const w = g.measureText(txt).width + 14;
      const bx = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, q.x));
      g.fillStyle = 'rgba(60,45,5,.82)'; g.strokeStyle = '#ffd34d'; g.lineWidth = 1.2;
      g.beginPath(); g.roundRect(bx - w / 2, q.y + 16, w, 20, 10); g.fill(); g.stroke();
      g.fillStyle = '#ffe9a3'; g.fillText(txt, bx, q.y + 30);
    }
  }
  // 파3처럼 드라이버 표시가 없는 홀은 홀 거리를 적어 둔다
  if (pathV && !drvShown) {
    const info2 = holeInfo(h);
    const q = P(atD(totPath / 2));
    const txt = `파${info2.par} · ${info2.m}${uName()}`;
    g.font = '800 12px system-ui'; g.textAlign = 'center';
    const w = g.measureText(txt).width + 16;
    const bx = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, q.x));
    g.fillStyle = 'rgba(8,35,20,.82)'; g.strokeStyle = '#8fe0b0'; g.lineWidth = 1.2;
    g.beginPath(); g.roundRect(bx - w / 2, q.y - 11, w, 22, 11); g.fill(); g.stroke();
    g.fillStyle = '#d8f5e4'; g.fillText(txt, bx, q.y + 4);
  }

  // 손으로 누른 지점까지 직선거리 (내가 이 홀 근처에 있을 때만)
  if (TAP && lastPos && me) {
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

/* 위성 ↔ 공식 홀 그림 전환 버튼. 그 홀에 공식 그림이 있을 때만 보인다. */
function syncSatBtn() {
  const b = $('satBtn');
  if (!b) return;
  if (!COURSE || !R) { b.hidden = true; return; }   // 골프장·라운드 전엔 홀이 없다
  let url = null;
  try { url = holeImgFor(curHole()); } catch (e) { url = null; }
  b.hidden = !url;
  b.textContent = satOn() ? '🖼️ 공식 홀 그림으로 보기' : '🛰️ 위성지도로 보기';
}

/* 그림 모드에서만 보이는 '다시 맞추기' */
function syncCalBtn() {
  const b = $('calBtn');
  if (!b) return;
  b.hidden = !(PICV && PICV.P);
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
  return ['나'];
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
  DB.rounds.push({ at: Date.now(), date, courses, total, tee: DB.cfg.tee,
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

syncSatBtn();

/* ---------- 지도에서 찍기 ---------- */
const MERC = {
  px: (lat, lng, z) => { const w = 256 * (1 << z), r = Math.PI / 180;
    return { x: (lng + 180) / 360 * w, y: (1 - Math.asinh(Math.tan(lat * r)) / Math.PI) / 2 * w }; },
  ll: (x, y, z) => { const w = 256 * (1 << z);
    return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / w))) * 180 / Math.PI, lng: x / w * 360 - 180 }; }
};
const PK = { nine: '', no: 1, lat: 37.99295, lng: 127.38216, zf: 16.2, last: null, d2: 0, opened: false };
const pkZ = () => Math.max(13, Math.min(19, Math.floor(PK.zf)));
const pkS = () => Math.pow(2, PK.zf - pkZ());
const pkKey = () => PK.nine + '-' + PK.no;
const PK_SET = [
  { k: 'gc',  n: '그린 중앙' }, { k: 'gf', n: '그린 앞' }, { k: 'gb', n: '그린 뒤' }, { k: 'tee', n: '티' }
];

function pkSize() { const cv = $('pkCanvas'); return { W: cv.clientWidth, H: cv.clientHeight }; }

/* 캔버스 좌표 -> 위경도 */
function pkLL(X, Y) {
  const { W, H } = pkSize(), z = pkZ(), s = pkS();
  const c = MERC.px(PK.lat, PK.lng, z);
  return MERC.ll(c.x + (X - W / 2) / s, c.y + (Y - H / 2) / s, z);
}
/* 그 위경도가 캔버스의 (X,Y)에 오도록 중심을 옮긴다 */
function pkAnchor(X, Y, ll) {
  const { W, H } = pkSize(), z = pkZ(), s = pkS();
  const p = MERC.px(ll.lat, ll.lng, z);
  const n = MERC.ll(p.x - (X - W / 2) / s, p.y - (Y - H / 2) / s, z);
  PK.lat = n.lat; PK.lng = n.lng;
}
function pkZoom(dz, X, Y) {
  const { W, H } = pkSize();
  if (X == null) { X = W / 2; Y = H / 2; }
  const keep = pkLL(X, Y);
  PK.zf = Math.max(14, Math.min(19.9, PK.zf + dz));
  pkAnchor(X, Y, keep);
  drawPick();
}

function drawPick() {
  const cv = $('pkCanvas'); if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W || !H) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1d2a1f'; g.fillRect(0, 0, W, H);

  const z = pkZ(), s = pkS(), c = MERC.px(PK.lat, PK.lng, z);
  const ox = W / 2 - c.x * s, oy = H / 2 - c.y * s;
  const t0x = Math.floor((c.x - W / 2 / s) / 256), t1x = Math.floor((c.x + W / 2 / s) / 256);
  const t0y = Math.floor((c.y - H / 2 / s) / 256), t1y = Math.floor((c.y + H / 2 / s) / 256);
  for (let ty = t0y; ty <= t1y; ty++) for (let tx = t0x; tx <= t1x; tx++) {
    const im = satTile(z, tx, ty);
    if (im) g.drawImage(im, tx * 256 * s + ox, ty * 256 * s + oy, 256 * s + 0.6, 256 * s + 0.6);
  }

  const Q = o => { const q = MERC.px(o.lat, o.lng, z); return { x: q.x * s + ox, y: q.y * s + oy }; };
  const p = pointsOf({ nine: PK.nine, no: PK.no });
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 5;

  if (p.tee && p.gc) {
    const a1 = Q(p.tee), b1 = Q(p.gc);
    g.strokeStyle = '#ffffffaa'; g.lineWidth = 2; g.setLineDash([7, 6]);
    g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(b1.x, b1.y); g.stroke(); g.setLineDash([]);
  }
  (p.pois || []).forEach(o => {
    const k = POI_KINDS.find(x => x.t === o.t) || { c: '#ccc', s: '#888', n: '?' };
    const q = Q(o);
    g.fillStyle = k.c; g.strokeStyle = k.s; g.lineWidth = 2;
    g.beginPath(); g.arc(q.x, q.y, 10, 0, 7); g.fill(); g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#13201a'; g.font = '800 10px system-ui'; g.textAlign = 'center';
    g.fillText(k.n[0], q.x, q.y + 3.5);
    g.shadowBlur = 5;
  });
  [['gf', '앞'], ['gb', '뒤']].forEach(([k, lb]) => {
    if (!p[k]) return; const q = Q(p[k]);
    g.fillStyle = '#ffffffdd'; g.strokeStyle = '#1d7a46'; g.lineWidth = 2;
    g.beginPath(); g.arc(q.x, q.y, 8, 0, 7); g.fill(); g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#13201a'; g.font = '800 10px system-ui'; g.textAlign = 'center';
    g.fillText(lb, q.x, q.y + 3.5); g.shadowBlur = 5;
  });
  if (p.gc) {
    const q = Q(p.gc);
    g.fillStyle = '#2f9e5f'; g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(q.x, q.y, 12, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x, q.y - 20); g.stroke();
    g.fillStyle = '#e8b422';
    g.beginPath(); g.moveTo(q.x, q.y - 20); g.lineTo(q.x + 13, q.y - 15); g.lineTo(q.x, q.y - 10); g.fill();
  }
  if (p.tee) {
    const q = Q(p.tee);
    g.fillStyle = '#263c30'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(q.x - 11, q.y - 8, 22, 16, 5); g.fill(); g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#fff'; g.font = '800 10px system-ui'; g.textAlign = 'center';
    g.fillText('티', q.x, q.y + 3.5); g.shadowBlur = 5;
  }
  if (lastPos) {
    const q = Q(lastPos);
    g.fillStyle = '#fff'; g.strokeStyle = '#c0392b'; g.lineWidth = 3;
    g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.fill(); g.stroke();
  }
  g.shadowBlur = 0;

  // 축척 막대
  const mpp = 156543.033928 * Math.cos(PK.lat * Math.PI / 180) / (1 << z) / s;
  let best = 50;
  [10, 20, 50, 100, 200, 500].forEach(v => { if (Math.abs(v / mpp - 80) < Math.abs(best / mpp - 80)) best = v; });
  $('pkScale').textContent = best + 'm';
  $('pkScale').style.width = Math.round(best / mpp) + 'px';
}

function pkList() {
  const p = pointsOf({ nine: PK.nine, no: PK.no });
  const nm = { gc: '그린 중앙', gf: '그린 앞', gb: '그린 뒤', tee: '티' };
  const on = Object.keys(nm).filter(k => p[k]).map(k => nm[k]);
  const np = (p.pois || []).length;
  const info = holeInfo({ nine: PK.nine, no: PK.no });
  let s = on.length || np
    ? on.join(' · ') + (np ? (on.length ? ' · ' : '') + '지점 ' + np + '개' : '')
    : '<b>이 홀은 아직 비어 있습니다.</b><br><span class="dim">먼저 <b>티</b>를 찍으세요. 그 자리를 가운데 놓고 홀 길이에 맞게 다시 잡아줍니다. 그 다음 <b>그린 중앙</b>을 찍으면 끝입니다.</span>';
  if (p.tee && p.gc) {
    const d = Math.round(distM(p.tee, p.gc));
    const card = info.m || null;
    s += `<br><b>티→그린 ${d}m</b>` + (card ? ` <span class="dim">(스코어카드 ${card}m)</span>` : '');
  }
  $('pkList').innerHTML = s;
  $('pkHole').textContent = PK.no + '번';
  $('pkState').textContent = `파 ${info.par} · ${info.m ? info.m + 'm' : ''}`;
}

function pkSave(def) {
  const key = pkKey();
  const p = DB.pts[key] = DB.pts[key] || {};
  const pt = { lat: +PK.lat.toFixed(7), lng: +PK.lng.toFixed(7) };
  if (def.k) { p[def.k] = pt; PK.last = { key, k: def.k }; }
  else { (p.pois = p.pois || []).push(Object.assign({ t: def.t }, pt)); PK.last = { key, poi: true }; }
  save();
  if (def.k === 'tee' && !p.gc) {              // 티를 찍었는데 그린이 아직이면
    PK.lat = pt.lat; PK.lng = pt.lng;
    PK.zf = zfForHole(holeInfo({ nine: PK.nine, no: PK.no }).m);
    PK.needGreen = true;
    drawPick(); pkList();
    toast('티 저장됨 — 이제 그린 한가운데를 찍으세요');
    return;
  }
  drawPick(); pkList();
  if (PK.needGreen && def.k === 'gc') {
    PK.needGreen = false;
    if (R && $('play')) { toast('그린 저장됨 — 거리 표시됩니다'); show('play'); drawHole(); }
    else toast('그린 저장됨');
    return;
  }
  toast(def.n + ' 찍었습니다');
}

/* 홀 길이에 맞는 줌 — 티에서 그린까지가 화면에 들어오게 */
function zfForHole(m) {
  const cv = $('pkCanvas');
  const H = (cv && cv.clientHeight) || 400;
  const mpp = Math.max(0.5, (1.5 * (m || 350)) / H);
  const lat = PK.lat || 37.99;
  return Math.max(14, Math.min(19.9, Math.log2(156543.033928 * Math.cos(lat * Math.PI / 180) / mpp)));
}

/* 이 홀에 찍힌 지점들이 화면에 꽉 차도록 맞춘다 */
function pkFit() {
  const p = pointsOf({ nine: PK.nine, no: PK.no });
  const list = [p.gc, p.gf, p.gb, p.tee].filter(Boolean).concat(p.pois || []);
  if (!list.length) return false;
  const { W, H } = pkSize();
  if (list.length === 1) {
    PK.lat = list[0].lat; PK.lng = list[0].lng;
    PK.zf = (p.gc || p.gf || p.gb) ? 18.4
          : zfForHole(holeInfo({ nine: PK.nine, no: PK.no }).m);   // 그린이 아직이면 홀 전체가
    return true;
  }
  const lats = list.map(o => o.lat), lngs = list.map(o => o.lng);
  const c = { lat: (Math.min(...lats) + Math.max(...lats)) / 2,
              lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
  let ex = 8, ny = 8;
  list.forEach(o => { const v = toXY(c, o); ex = Math.max(ex, Math.abs(v.x)); ny = Math.max(ny, Math.abs(v.y)); });
  const pad = 54;
  const sc = Math.min((W - pad * 2) / (ex * 2), (H - pad * 2) / (ny * 2));
  PK.lat = c.lat; PK.lng = c.lng;
  PK.zf = Math.max(14, Math.min(19.9, Math.log2(156543.033928 * Math.cos(c.lat * Math.PI / 180) * sc)));
  return true;
}

function pkOpen(h) {
  if (h) { PK.nine = h.nine; PK.no = h.no; }
  show('pick');
  requestAnimationFrame(() => {
    if (!pkFit() && !PK.opened) {              // 처음 열 때만 코스 전체, 그 뒤엔 보던 자리 유지
      if (COURSE.center) { PK.lat = COURSE.center.lat; PK.lng = COURSE.center.lng; PK.zf = 16.2; }
    }
    PK.opened = true;
    drawPick(); pkList();
  });
}

function pkCourse() {
  const sel = $('pkNine'); if (!sel || !COURSE) return;
  sel.innerHTML = Object.keys(COURSE.nines).map(k => `<option value="${k}">${COURSE.nines[k].name}</option>`).join('');
  sel.value = PK.nine;
}

function pkInit() {
  const sel = $('pkNine');
  sel.onchange = () => { PK.nine = sel.value; pkOpen({ nine: PK.nine, no: PK.no }); };

  $('pkBtns').innerHTML = PK_SET.map((d, i) =>
    `<button class="tee ${d.k ? 'key' : ''}" data-i="${i}" type="button">${d.n}</button>`).join('');
  $('pkBtns').onclick = e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    pkSave(PK_SET[+b.dataset.i]);
  };

  const hop = d => { PK.no = Math.max(1, Math.min(9, PK.no + d)); sel.value = PK.nine; pkOpen({ nine: PK.nine, no: PK.no }); };
  $('pkPrev').onclick = () => hop(-1);
  $('pkNext').onclick = () => hop(1);
  $('pkIn').onclick = () => pkZoom(0.6);
  $('pkOut').onclick = () => pkZoom(-0.6);
  $('pkFit').onclick = () => {
    if (pkFit()) { drawPick(); toast('이 홀에 맞췄습니다'); }
    else toast('이 홀은 아직 찍은 것이 없습니다');
  };
  $('pkMe').onclick = () => {
    if (!lastPos) { toast('아직 GPS 위치가 없습니다'); return; }
    PK.lat = lastPos.lat; PK.lng = lastPos.lng; PK.zf = Math.max(PK.zf, 18); drawPick();
  };
  $('pkUndo').onclick = () => {
    const L = PK.last; if (!L) { toast('취소할 것이 없습니다'); return; }
    const p = DB.pts[L.key]; if (!p) return;
    if (L.k) delete p[L.k]; else if (p.pois) p.pois.pop();
    PK.last = null; save(); drawPick(); pkList(); toast('취소했습니다');
  };
  $('pkClear').onclick = () => {
    if (!confirm(`${COURSE.nines[PK.nine].name} ${PK.no}번에 찍은 것을 전부 지울까요?`)) return;
    delete DB.pts[pkKey()]; PK.last = null; save(); drawPick(); pkList(); toast('지웠습니다');
  };
  const cv0 = $('holeMap');
  if (cv0) cv0.addEventListener('click', ev => { if (!tapOnPic(ev)) tapOnMap(ev); });
  $('pickBack').onclick = () => {
    if (R) { show('play'); drawHole(); } else { show('home'); drawHome(); }
  };
    $('pickBtn').onclick = () => pkOpen(curHole());
    if ($('satBtn')) $('satBtn').onclick = () => {
      DB.cfg.pic = (DB.cfg.pic === false); save();
      syncSatBtn(); drawMap();
    };
    if ($('calBtn')) $('calBtn').onclick = () => {
      const k = holeKey(curHole());
      DB.cal = DB.cal || {}; DB.cal[k] = {};          // 비워두면 등록된 값 대신 다시 찍는다
      save(); drawMap(); toast('티부터 다시 찍어주세요');
    };

  // 끌기 / 두 손가락 확대
  const cv = $('pkCanvas');
  const P = new Map();
  const mid = () => { const v = [...P.values()]; return { x: (v[0].x + v[1].x) / 2, y: (v[0].y + v[1].y) / 2 }; };
  const gap = () => { const v = [...P.values()]; return Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y); };
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (P.size === 2) PK.d2 = gap();
  });
  cv.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId)) return;
    const r = cv.getBoundingClientRect();
    const prev = P.get(e.pointerId);
    if (P.size === 1) {
      const z = pkZ(), s = pkS(), c = MERC.px(PK.lat, PK.lng, z);
      const n = MERC.ll(c.x - (e.clientX - prev.x) / s, c.y - (e.clientY - prev.y) / s, z);
      PK.lat = n.lat; PK.lng = n.lng;
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      drawPick();
    } else if (P.size === 2) {
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g2 = gap(); if (!PK.d2 || !g2) { PK.d2 = g2; return; }
      const m = mid();
      pkZoom(Math.log2(g2 / PK.d2), m.x - r.left, m.y - r.top);
      PK.d2 = g2;
    }
  });
  const up = e => { P.delete(e.pointerId); if (P.size < 2) PK.d2 = 0; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    pkZoom(e.deltaY > 0 ? -0.35 : 0.35, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
}
try { pkInit(); } catch (e) {}

// '이 홀 위치 등록'은 없앴다 — 티는 버튼으로, 그린은 앱에 내장
$('markBack').onclick = () => { show('play'); drawHole(); };
$('markList').onclick = async e => {
  const b = e.target.closest('[data-mk]'); if (!b) return;
  const k = b.dataset.mk;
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

/* 라운드에서 티 버튼으로 잡은 위치를 글로 뽑는다 — 보내주면 앱에 영구 등록한다 */
$('expBtn').onclick = () => {
  const out = [];
  for (const [k, n] of Object.entries(COURSE.nines)) {
    for (let i = 1; i <= 9; i++) {
      const t = (DB.pts[k + '-' + i] || {}).tee;
      if (t) out.push(n.name + ' ' + i + '번  ' + t.lat.toFixed(5) + ', ' + t.lng.toFixed(5));
    }
  }
  const box = $('expOut');
  box.value = out.length
    ? COURSE.name + ' — 라운드에서 잡은 티 ' + out.length + '곳\n' + out.join('\n')
    : '아직 티에서 버튼을 누른 홀이 없습니다.';
  box.style.display = 'block';
  box.focus(); box.select();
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
