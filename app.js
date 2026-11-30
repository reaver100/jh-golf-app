/* 라싸 골프 GPS — 그린까지 거리, 샷 거리, 그린 공략 노트 */
(() => {
'use strict';

const BUILD = '2026-11-30 17:30';
const $ = id => document.getElementById(id);
const KEY = 'golf.lassa.v1';
const Y2M = 0.9144;

/* ---------- 저장 ---------- */
const DEF = { cfg: { tee: 'white', unit: 'm', nineA: 'mountain', nineB: 'lake' }, pts: {}, notes: {} };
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
const unit = () => DB.cfg.unit;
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
  $('unitBtns').innerHTML = ['m', 'yd']
    .map(u => `<button class="tee ${unit() === u ? 'on' : ''}" data-unit="${u}">${u === 'm' ? '미터' : '야드'}</button>`).join('');
  $('ver').textContent = 'v ' + BUILD + ' · ' + COURSE.name + ' ' + COURSE.where;
}
$('teeBtns').onclick = e => {
  const b = e.target.closest('[data-tee]'); if (!b) return;
  DB.cfg.tee = b.dataset.tee; save(); drawHome();
};
$('unitBtns').onclick = e => {
  const b = e.target.closest('[data-unit]'); if (!b) return;
  DB.cfg.unit = b.dataset.unit; save(); drawHome(); if (R) drawHole();
};

$('startBtn').onclick = () => {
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
  gpsText($('gpsState2'));
}

$('markBtn').onclick = () => { drawMark(); show('mark'); };
$('markBack').onclick = () => { drawHole(); show('play'); };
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
$('noteBack').onclick = () => { drawHole(); show('play'); };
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
