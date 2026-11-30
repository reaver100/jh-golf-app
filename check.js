/* 코스 데이터 검증기.  실행:  node check.js  [골프장id]
   골프장을 새로 등록하면 반드시 이걸 통과시킨 다음에 배포한다. */
const fs = require('fs');
const COURSES = new Function(fs.readFileSync(__dirname + '/course.js', 'utf8') + ';return COURSES;')();
const R = 111320, rad = Math.PI / 180;
const d = (a, b) => { const la = (a.lat + b.lat) / 2 * rad;
  return Math.hypot((b.lat - a.lat) * R, (b.lng - a.lng) * R * Math.cos(la)); };

const TOL = 15;          // 티→그린 허용 오차(m)
let bad = 0, warn = 0;

function checkCourse(C) {
  console.log('\n=== ' + C.name + ' (' + C.id + ') ===');
  const nines = Object.keys(C.nines);
  if (nines.length * 9 !== C.holes) fail('홀 수가 안 맞는다: ' + C.holes + ' vs 나인 ' + nines.length + '개');

  nines.forEach(n => {
    const N = C.nines[n], cups = (C.cups || {})[n] || [], tees = (C.teeW || {})[n] || [];
    if (N.par.length !== 9) fail(n + ': 파가 9개가 아니다');
    if (N.white.length !== 9) fail(n + ': 화이트 거리가 9개가 아니다');
    const parSum = N.par.reduce((a, b) => a + b, 0);
    if (parSum < 34 || parSum > 38) fail(n + ': 파 합계가 이상하다 (' + parSum + ')');

    for (let i = 0; i < 9; i++) {
      const no = i + 1, tag = N.name + ' ' + no + '번';
      const gc = cups[i], tee = tees[i], of = N.white[i];
      if (!gc) { fail(tag + ': 그린 좌표 없음'); continue; }
      if (!inBox(C, gc)) fail(tag + ': 그린이 코스 범위 밖이다');
      if (!tee) { skip(tag + ': 화이트 티 미등록'); continue; }
      if (!inBox(C, tee)) fail(tag + ': 티가 코스 범위 밖이다');

      const turns = (C.turns || {})[n + '-' + no] || [];
      let tot = 0, prev = tee;
      turns.forEach(t => { tot += d(prev, t); prev = t; });
      tot += d(prev, gc);
      const gap = Math.round(tot - of);
      if (Math.abs(gap) > TOL) fail(tag + ': 티→그린 ' + Math.round(tot) + 'm, 공식 ' + of + 'm (' + (gap > 0 ? '+' : '') + gap + 'm)');
      else ok(tag + '  ' + of + 'm  (' + (gap >= 0 ? '+' : '') + gap + 'm)' + (turns.length ? '  꺾임 ' + turns.length : ''));
    }
  });
}
function inBox(C, p) { return d(C.center, p) < 2500; }
function ok(s)   { console.log('  ✓ ' + s); }
function fail(s) { console.log('  ✗ ' + s); bad++; }
function skip(s) { console.log('  · ' + s); warn++; }

const only = process.argv[2];
Object.values(COURSES).filter(c => !only || c.id === only).forEach(checkCourse);
console.log('\n오류 ' + bad + '건, 미등록 ' + warn + '건');
process.exit(bad ? 1 : 0);
