// Run: node --test tests/generator.test.js   (Node 18+; no packages needed)
const test = require('node:test');
const assert = require('node:assert/strict');
const Gen = require('../js/generator.js');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FLEX = { revision: { classes: [], max: 0 }, activity: { classes: [], max: 0 }, pt: { classes: [], max: 0 } };
// a full-load school: every teacher teaches in every period (zero slack), like the real one
function school(over) {
  const nC = 6, sizes = [12, 13, 14, 12, 13, 14], core = ['maths', 'hindi', 'english', 'sst', 'maths', 'english'];
  const teachers = {}, classes = {}, live = {};
  for (let t = 0; t < nC; t++) teachers['T' + t] = { name: 'T' + t, subjects: [core[t], 'revision', 'activity', 'pt'], maxPerDay: 0 };
  for (let c = 0; c < nC; c++) { classes[c + 1] = { name: String(c + 1), strength: sizes[c], ct: '' }; live[c + 1] = {}; }
  const flexOf = ['revision', 'activity', 'pt'];
  for (let d = 0; d < 6; d++) for (let p = 1; p <= (d === 5 ? 4 : 6); p++) for (let c = 0; c < nC; c++) {
    const t = (c + d * 2 + p) % nC, f = (c + d + p) % 4 === 0;
    live[c + 1][d + '-' + p] = { s: f ? flexOf[(c + d) % 3] : core[t], t: 'T' + t, r: '' };
  }
  const subjects = Object.fromEntries(['maths', 'hindi', 'english', 'sst', 'revision', 'activity', 'pt'].map(i => [i, { name: i, kind: i === 'pt' ? 'sports' : i === 'activity' ? 'activity' : 'theory' }]));
  const ctx = Object.assign({ days: DAYS, nPeriods: d => (d === 5 ? 4 : 6), lunchAfter: 2, teachers, classes, subjects,
    rooms: { ground: { name: 'Ground', capacity: 40, shared: true } }, rules: { maxPerDay: 0, maxInRow: 0 }, mergeRules: FLEX,
    defaultRoomCapacity: 30, maxGradeGap: 1, venueSubjects: ['pt', 'activity'], dayIndex: () => 0 }, over || {});
  return { ctx, live };
}

test('every timetable offered keeps all lessons, and no teacher is ever in two places', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live);
  assert.equal(L.length, 6 * 34);
  const alts = Gen.alternatives(ctx, L, { iterations: 4000, seed: 5 });
  assert.equal(alts.length, 3);
  for (const a of alts) assert.deepEqual(Gen.validate(ctx, L, a.cells), []);
});

test('the checker catches a teacher in two places, a missing lesson and a lesson in a period that does not exist', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live);
  const bad = JSON.parse(JSON.stringify(live));
  bad[1]['0-1'] = { ...bad[2]['0-1'] };                      // class 1 now has class 2's teacher at the same time
  assert.ok(Gen.validate(ctx, L, bad).some(e => /two classes|lesson count/.test(e)));
  const bad2 = JSON.parse(JSON.stringify(live)); delete bad2[3]['1-2'];
  assert.ok(Gen.validate(ctx, L, bad2).some(e => /lesson count/.test(e)));
  const bad3 = JSON.parse(JSON.stringify(live)); bad3[1]['0-9'] = { s: 'maths', t: 'T0', r: '' };
  assert.ok(Gen.validate(ctx, L, bad3).some(e => /no such period/.test(e)));
});

test('deterministic: same data and seed always give the same timetable', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live);
  const a = JSON.stringify(Gen.generate(ctx, L, { seed: 3, iterations: 2000 }).cells);
  const b = JSON.stringify(Gen.generate(ctx, L, { seed: 3, iterations: 2000 }).cells);
  assert.equal(a, b);
  assert.notEqual(a, JSON.stringify(Gen.generate(ctx, L, { seed: 4, iterations: 2000 }).cells));
});

test('it never invents who teaches what: each class keeps the same subject, teacher and number of periods', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live);
  const g = Gen.generate(ctx, L, { seed: 9, iterations: 2000 });
  const count = cells => { const m = {}; for (const c in cells) for (const k in cells[c]) { const x = cells[c][k]; const key = c + '|' + x.s + '|' + x.t; m[key] = (m[key] || 0) + 1 } return m };
  assert.deepEqual(count(g.cells), count(live));
});

test('a subject is not put twice on one day more often than in the starting timetable', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live);
  const doubles = cells => { let n = 0; for (const c in cells) { const m = {}; for (const k in cells[c]) { const key = k.split('-')[0] + cells[c][k].s; m[key] = (m[key] || 0) + 1 } n += Object.values(m).filter(v => v > 1).length } return n };
  const g = Gen.generate(ctx, L, { seed: 2, iterations: 8000, weights: { dup: 30 } });
  assert.ok(doubles(g.cells) <= doubles(live), `${doubles(g.cells)} vs ${doubles(live)}`);
});

test('cover-ability is measured with the real absence engine and is zero when rooms are too small', () => {
  const small = school({ rooms: {} });
  for (const c in small.ctx.classes) small.ctx.classes[c].strength = 20; // two neighbours = 40 > a classroom of 30
  const L = Gen.requirements(small.ctx, small.live);
  const g = Gen.generate(small.ctx, L, { seed: 1, iterations: 2000 });
  assert.equal(Gen.coverage(small.ctx, g.cells).coverable, 0);
  const big = school(); for (const c in big.ctx.classes) big.ctx.classes[c].strength = 20; // 40 fits the ground (40)
  const Lb = Gen.requirements(big.ctx, big.live);
  const alts = Gen.alternatives(big.ctx, Lb, { iterations: 6000, seed: 7 });
  assert.ok(alts.some(a => a.coverage.pct > Gen.coverage(big.ctx, big.live).pct), 'a suggested timetable should be easier to cover than the starting one');
});

test('a class with more lessons than periods is refused, not silently cut', () => {
  const { ctx, live } = school();
  const L = Gen.requirements(ctx, live); L.push({ c: '1', s: 'maths', t: 'T0' }); L.push({ c: '1', s: 'maths', t: 'T0' });
  assert.throws(() => Gen.generate(ctx, L, { seed: 1, iterations: 10 }), /more lessons than periods/);
});

test('PT and Activity stay on Saturday and Revision stays in the last weekday period', () => {
  const { ctx, live } = school();
  const core = ['maths', 'hindi', 'english', 'sst', 'maths', 'english'];
  const nC = 6, s = {};
  for (let c = 0; c < nC; c++) s[c + 1] = {};
  for (let d = 0; d < 6; d++) for (let p = 1; p <= (d === 5 ? 4 : 6); p++) for (let c = 0; c < nC; c++) {
    const t = (c + d * 2 + p) % nC;
    let cell = { s: core[t], t: 'T' + t, r: '' };
    if (d === 5 && p === 2) cell = { s: 'pt', t: 'T' + t, r: '' };
    if (d === 5 && p === 3) cell = { s: 'activity', t: 'T' + t, r: '' };
    if (d < 5 && p === 6) cell = { s: 'revision', t: 'T' + t, r: '' };
    s[c + 1][d + '-' + p] = cell;
  }
  const pins = Gen.pinsOf(ctx, s);
  assert.deepEqual(pins.pt, ['5-2']);
  assert.deepEqual(pins.activity, ['5-3']);
  assert.equal(pins.revision.length, 5);
  const L = Gen.requirements(ctx, s);
  const alts = Gen.alternatives(ctx, L, { iterations: 4000, seed: 3, pins, measure: false });
  assert.equal(alts.length, 3);
  for (const a of alts) {
    assert.deepEqual(Gen.validate(ctx, L, a.cells, pins), []);
    for (const c in a.cells) for (const k in a.cells[c]) {
      const x = a.cells[c][k];
      if (x.s === 'pt') assert.equal(k, '5-2');
      if (x.s === 'activity') assert.equal(k, '5-3');
      if (x.s === 'revision') assert.match(k, /^[0-4]-6$/);
    }
  }
  // the checker refuses a PT lesson moved to a weekday
  const bad = JSON.parse(JSON.stringify(alts[0].cells)); const a = bad[1]['5-2']; bad[1]['5-2'] = bad[1]['0-1']; bad[1]['0-1'] = a;
  assert.ok(Gen.validate(ctx, L, bad, pins).some(e => /usual times/.test(e)));
});
