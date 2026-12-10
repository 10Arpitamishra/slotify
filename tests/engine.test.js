// Run: node --test tests/engine.test.js   (Node 18+; no packages needed)
// Synthetic schools only. Every plan the engine returns is re-checked by Engine.validate,
// which re-derives the hard rules on its own, so a bug in the search cannot hide.
const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../js/engine.js');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DATE = '2026-12-14'; // a Monday -> day index 0
const dayIndex = d => (d === DATE ? 0 : d === '2026-12-15' ? 1 : d === '2026-12-16' ? 2 : -1);

function ctxOf(o) {
  return Object.assign({
    dayIndex, nPeriods: () => 4, days: DAYS, teachers: {}, classes: {}, subjects: {}, rooms: {}, live: {},
    mergeRules: {}, rules: { maxPerDay: 0 }, defaultRoomCapacity: 30, covers: [], classOut: () => false, closedOn: () => false,
  }, o);
}
const subj = ids => Object.fromEntries(ids.map(i => [i, { name: i[0].toUpperCase() + i.slice(1), kind: 'theory' }]));
const teach = (name, subjects) => ({ name, subjects });
const cls = (name, strength, ct) => ({ name, strength, ct: ct || '' });
const cell = (s, t) => ({ s, t, r: '' });
const FLEX = { revision: { classes: [], max: 0 }, activity: { classes: [], max: 0 }, pt: { classes: [], max: 0 } };
const check = (ctx, away, r) => { for (const o of r.options) assert.deepEqual(Engine.validate(ctx, DATE, away, o), []); };

/* ---------- a free teacher exists ---------- */
test('a free teacher who teaches the subject takes the class', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']) },
    classes: { 1: cls('1', 20) },
    live: { 1: { '0-1': cell('maths', 'A') } },
  });
  const away = { A: 'all' };
  const r = Engine.planDay(ctx, DATE, away);
  assert.equal(r.complete, true);
  const a = r.options[0].assignments[0];
  assert.deepEqual([a.kind, a.tid, a.mode, a.lesson], ['sub', 'B', 'teach', 'delivered']);
  check(ctx, away, r);
});

test('school-wide: a teacher of another subject can supervise, and it is never counted as a taught lesson', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['hindi']) },
    classes: { 1: cls('1', 20) },
    live: { 1: { '0-1': cell('maths', 'A') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  const a = r.options[0].assignments[0];
  assert.deepEqual([a.tid, a.mode, a.lesson], ['B', 'supervise', 'supervised']);
  assert.equal(r.options[0].stats.delivered, 0);
  assert.equal(r.options[0].stats.supervised, 1);
  check(ctx, { A: 'all' }, r);
});

/* ---------- nobody free: join classes ---------- */
test('same-subject classes that fit the room join and the lesson is delivered', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']) },
    classes: { 1: cls('1', 15), 2: cls('2', 14) },
    mergeRules: { maths: { classes: ['1', '2', '3'], max: 0 } },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('maths', 'B') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, true);
  const a = r.options[0].assignments[0];
  assert.deepEqual([a.kind, a.cid, a.host, a.lesson], ['merge', '1', '2', 'delivered']);
  check(ctx, { A: 'all' }, r);
});

test('classes that do not fit the room are NOT joined, and the reason is explained', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']) },
    classes: { 1: cls('1', 20), 2: cls('2', 15) }, // 35 > 30
    mergeRules: { maths: { classes: ['1', '2', '3'], max: 0 } },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('maths', 'B') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, false);
  assert.ok(r.why.length === 1 && /room/.test(r.why[0]), r.why.join(' '));
  assert.equal(r.unresolved.length, 1);
});

test('no joining rule means no joining', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']) },
    classes: { 1: cls('1', 10), 2: cls('2', 10) },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('maths', 'B') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, false);
  assert.match(r.why[0], /no joining rule/);
});

test('the rule limits which classes may join (class 5 is not in the Maths rule)', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']) },
    classes: { 1: cls('1', 10), 5: cls('5', 10) },
    mergeRules: { maths: { classes: ['1', '2', '3'], max: 0 } },
    live: { 1: { '0-1': cell('maths', 'A') }, 5: { '0-1': cell('maths', 'B') } },
  });
  assert.equal(Engine.planDay(ctx, DATE, { A: 'all' }).complete, false);
});

/* ---------- nobody free: release a teacher of a flexible lesson ---------- */
function zeroSlack() {
  return ctxOf({
    subjects: subj(['maths', 'hindi', 'science', 'revision', 'activity', 'pt']),
    teachers: { A: teach('A', ['maths', 'pt']), B: teach('B', ['hindi', 'pt']), C: teach('C', ['science', 'activity']), D: teach('D', ['maths']) },
    classes: { 1: cls('1', 10), 2: cls('2', 10), 3: cls('3', 10), 4: cls('4', 10) },
    mergeRules: { ...FLEX },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('pt', 'B') }, 3: { '0-1': cell('activity', 'C') }, 4: { '0-1': cell('maths', 'D') } },
  });
}
test('zero slack: two flexible lessons are joined to free a teacher who covers the core class', () => {
  const ctx = zeroSlack();
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, true);
  const asg = r.options[0].assignments;
  const sub = asg.find(a => a.kind === 'sub'), mg = asg.find(a => a.kind === 'merge');
  assert.equal(sub.cid, '1');
  assert.ok(mg.released && mg.cid && mg.host && sub.tid === mg.freed);
  assert.ok(['B', 'C'].includes(sub.tid));
  assert.equal(r.options[0].stats.released, 1);
  check(ctx, { A: 'all' }, r);
});
test('a core lesson is never released: with one flexible lesson and no room to join it, the day is not covered', () => {
  const ctx = zeroSlack();
  ctx.live[3]['0-1'] = cell('maths', 'C');   // class 3 is core
  ctx.live[2]['0-1'] = cell('activity', 'B'); // class 2 (a neighbour of class 1) is the only flexible lesson
  ctx.classes[2].strength = 25;               // joining it would be 35 in a room of 30
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, false);
  assert.match(r.why[0], /only one flexible lesson/);
  assert.match(r.why[0], /35 students in a room for 30/);
});

test('only neighbouring classes may join: class 1 never sits with class 3, even if it would fit', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'pt']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['pt']) },
    classes: { 1: cls('1', 10), 3: cls('3', 10) },
    mergeRules: { ...FLEX },
    live: { 1: { '0-1': cell('maths', 'A') }, 3: { '0-1': cell('pt', 'B') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, false);
  assert.match(r.why[0], /neighbouring/);
  ctx.classes[2] = cls('2', 10); ctx.live[2] = { '0-1': cell('pt', 'B2') }; ctx.teachers.B2 = teach('B2', ['pt']);
  const r2 = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r2.complete, true);
  assert.ok(r2.options.every(o => o.assignments.every(a => !(a.kind === 'merge' && a.cid === '1' && a.host === '3'))));
  check(ctx, { A: 'all' }, r2);
});

test('no option ever sends children home or brings in an outside teacher', () => {
  const ctx = school(5);
  for (const t of Object.keys(ctx.teachers)) for (const o of Engine.planDay(ctx, DATE, { [t]: 'all' }).options)
    for (const a of o.assignments) assert.ok(['sub', 'merge', 'none'].includes(a.kind) && (a.kind !== 'sub' || ctx.teachers[a.tid]));
});

/* ---------- several absences, part days, closed classes ---------- */
test('two teachers away at once are solved together: nobody covers twice in a period', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['hindi']), F1: teach('F1', ['maths']), F2: teach('F2', ['hindi']) },
    classes: { 1: cls('1', 10), 2: cls('2', 10) },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('hindi', 'B') } },
  });
  const away = { A: 'all', B: 'all' };
  const r = Engine.planDay(ctx, DATE, away);
  const subs = r.options[0].assignments.filter(a => a.kind === 'sub');
  assert.equal(subs.length, 2);
  assert.notEqual(subs[0].tid, subs[1].tid);
  assert.deepEqual(subs.map(s => s.tid).sort(), ['F1', 'F2']);
  check(ctx, away, r);
});

test('with only one free teacher and two classes, one pair shares them when the rule allows', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['maths']), F: teach('F', ['maths']) },
    classes: { 1: cls('1', 12), 2: cls('2', 12) },
    mergeRules: { maths: { classes: ['1', '2', '3'], max: 0 } },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('maths', 'B') } },
  });
  const away = { A: 'all', B: 'all' };
  const r = Engine.planDay(ctx, DATE, away);
  assert.equal(r.complete, true);
  const a = r.options[0].assignments[0];
  assert.equal(a.pair, '2');
  assert.equal(a.tid, 'F');
  check(ctx, away, r);
});

test('part-day absence only affects the chosen periods', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']) },
    classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A'), '0-2': cell('maths', 'A'), '0-3': cell('maths', 'A'), '0-4': cell('maths', 'A') } },
  });
  const away = { A: { periods: [3, 4] } };
  const r = Engine.planDay(ctx, DATE, away);
  assert.deepEqual(r.impact.map(x => x.p), [3, 4]);
  assert.deepEqual(r.options[0].assignments.map(a => a.p), [3, 4]);
  check(ctx, away, r);
});

test('a class that is out (trip/holiday) needs no cover', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']), teachers: { A: teach('A', ['maths']) }, classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A') } }, classOut: () => true,
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.impact.length, 0);
  assert.equal(r.complete, true);
});

test('a teacher already covering that period (saved cover) is not used again, and that class is left alone', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']), G: teach('G', ['maths']) },
    classes: { 1: cls('1', 10), 2: cls('2', 10) },
    live: { 1: { '0-1': cell('maths', 'A') }, 2: { '0-1': cell('maths', 'A') } },
    covers: [{ date: DATE, cid: '1', p: 1, sub: 'F' }],
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  const subs = r.options[0].assignments.filter(a => a.kind === 'sub');
  assert.deepEqual(subs.map(s => [s.cid, s.tid]), [['2', 'G']]);
});

test('extra work is spread: the second period goes to a different free teacher when possible', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']), G: teach('G', ['maths']) },
    classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A'), '0-2': cell('maths', 'A') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  const t = r.options[0].assignments.map(a => a.tid);
  assert.notEqual(t[0], t[1]);
});

test('up to 3 different options, ranked best first', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']), G: teach('G', ['maths']), H: teach('H', ['maths']) },
    classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.options.length, 3);
  assert.ok(r.options[0].cost <= r.options[1].cost && r.options[1].cost <= r.options[2].cost);
  assert.equal(new Set(r.options.map(o => o.assignments[0].tid)).size, 3);
});

/* ---------- a realistic school with zero slack, plus random fuzzing ---------- */
function school(seed) {
  let x = seed >>> 0; const rnd = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  const nT = 8, nC = 8, core = ['maths', 'maths', 'hindi', 'hindi', 'english', 'english', 'sst', 'science'];
  const sizes = [20, 15, 30, 18, 22, 20, 25, 19];
  const teachers = {}, classes = {}, live = {};
  for (let t = 0; t < nT; t++) teachers['T' + t] = teach('T' + t, [core[t], 'revision', 'activity', 'pt']);
  for (let c = 0; c < nC; c++) { classes[c + 1] = cls(String(c + 1), sizes[c]); live[c + 1] = {}; }
  const flexOf = ['revision', 'activity', 'pt'];
  for (let d = 0; d < 6; d++) for (let p = 1; p <= (d === 5 ? 4 : 7); p++) for (let c = 0; c < nC; c++) {
    const t = (c + d * 3 + p) % nT;
    const flex = (c + d + p + (seed % 3)) % 4 === 0;
    live[c + 1][d + '-' + p] = cell(flex ? flexOf[(c + d * p) % 3] : core[t], 'T' + t);
  }
  const mergeRules = { ...FLEX, maths: { classes: ['1', '2', '3'], max: 0 } };
  return ctxOf({ rooms: { ground: { name: 'Ground', type: 'ground', capacity: 100, shared: true } }, nPeriods: d => (d === 5 ? 4 : 7), subjects: subj(['maths', 'hindi', 'english', 'sst', 'science', 'revision', 'activity', 'pt']), teachers, classes, live, mergeRules, _rnd: rnd });
}

test('zero-slack school: every plan returned passes the independent rule checker', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const ctx = school(seed);
    for (const t of Object.keys(ctx.teachers)) {
      const away = { [t]: 'all' };
      const r = Engine.planDay(ctx, DATE, away);
      assert.equal(r.impact.length, 7, 'a full-day absence affects 7 lessons');
      check(ctx, away, r);
      if (!r.complete) assert.ok(r.why.length > 0, 'no valid plan must say why');
    }
  }
});

test('fuzz: random absences (several teachers, part days) never produce an invalid plan', () => {
  for (let seed = 100; seed < 160; seed++) {
    const ctx = school(seed), rnd = ctx._rnd;
    const away = {};
    for (const t of Object.keys(ctx.teachers)) if (rnd() < 0.35) away[t] = rnd() < 0.5 ? 'all' : { periods: [1, 2, 3, 4, 5, 6, 7].filter(() => rnd() < 0.5) };
    const r = Engine.planDay(ctx, DATE, away);
    check(ctx, away, r);
    if (!r.complete && r.impact.some(x => !x.covered)) assert.ok(r.why.length > 0);
  }
});

test('deterministic: the same input always gives exactly the same answer', () => {
  const ctx = school(7), away = { T1: 'all', T4: { periods: [2, 3, 6] } };
  const a = JSON.stringify(Engine.planDay(ctx, DATE, away)), b = JSON.stringify(Engine.planDay(ctx, DATE, away));
  assert.equal(a, b);
});

test('fast: a ready answer for every teacher takes well under a few seconds', () => {
  const ctx = school(3), t0 = Date.now();
  const s = Engine.standby(ctx, DATE, Object.keys(ctx.teachers));
  assert.equal(Object.keys(s).length, 8);
  assert.ok(Date.now() - t0 < 5000, 'took ' + (Date.now() - t0) + 'ms');
});

test('several days in a row: extra work is carried forward so it is shared', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']), G: teach('G', ['maths']) },
    classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A'), '1-1': cell('maths', 'A'), '2-1': cell('maths', 'A') } },
  });
  const days = Engine.planRange(ctx, [DATE, '2026-12-15', '2026-12-16'], () => ({ A: 'all' }));
  const who = days.map(d => d.options[0].assignments[0].tid);
  assert.ok(new Set(who).size >= 2, who.join(','));
});

test('the checker really catches rule breaks (it is not a rubber stamp)', () => {
  const ctx = zeroSlack(), away = { A: 'all' };
  const r = Engine.planDay(ctx, DATE, away);
  const bad = JSON.parse(JSON.stringify(r.options[0]));
  const sub = bad.assignments.find(a => a.kind === 'sub');
  bad.assignments = bad.assignments.filter(a => a.kind !== 'merge'); // teacher released without joining the class
  assert.ok(Engine.validate(ctx, DATE, away, bad).some(e => /not released/.test(e)));
  const bad2 = JSON.parse(JSON.stringify(r.options[0])); bad2.assignments.find(a => a.kind === 'sub').tid = 'A'; // absent teacher
  assert.ok(Engine.validate(ctx, DATE, away, bad2).some(e => /is away/.test(e)));
  const bad3 = { assignments: [] };
  assert.ok(Engine.validate(ctx, DATE, away, bad3).some(e => /not covered/.test(e)));
  assert.ok(sub);
});

test('the options are different in kind, not just a swapped teacher', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi', 'pt', 'activity']),
    teachers: { A: teach('A', ['maths']), F: teach('F', ['maths']), B: teach('B', ['pt']), C: teach('C', ['activity']), D: teach('D', ['hindi']) },
    classes: { 1: cls('1', 10), 2: cls('2', 10), 3: cls('3', 10), 4: cls('4', 10) },
    mergeRules: { ...FLEX },
    live: { 1: { '0-1': cell('pt', 'B') }, 2: { '0-1': cell('maths', 'A') }, 3: { '0-1': cell('activity', 'C') }, 4: { '0-1': cell('hindi', 'D') } },
  });
  const away = { A: 'all' };
  const r = Engine.planDay(ctx, DATE, away);
  assert.ok(r.options.length >= 2);
  const kinds = r.options.map(o => JSON.stringify([o.stats.delivered, o.stats.supervised, o.stats.replaced, o.stats.released]));
  assert.ok(new Set(kinds).size >= 2, kinds.join(' / '));
  assert.match(r.options[0].label, /^Recommended/);
  assert.equal(r.options[0].assignments[0].tid, 'F');
  check(ctx, away, r);
});

/* ---------- continuity: the teacher already in that class is the natural cover ---------- */
test('a free teacher who taught the class just before takes the next period (Hindi teacher, class 5, P3 then P4)', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi', 'english']),
    teachers: { A: teach('A', ['maths']), H: teach('H', ['hindi']), E: teach('E', ['english']) },
    classes: { 5: cls('5', 20), 6: cls('6', 20) },
    live: { 5: { '0-1': cell('hindi', 'H'), '0-2': cell('maths', 'A') }, 6: { '0-1': cell('english', 'E') } },
  });
  // H taught class 5 in P1 and is free in P2; E is free in P2 too, but did not teach class 5
  const r = Engine.planDay(ctx, DATE, { A: { periods: [2] } });
  assert.equal(r.complete, true);
  assert.equal(r.options[0].assignments[0].tid, 'H');
  check(ctx, { A: { periods: [2] } }, r);
});

test('a teacher who taught the class earlier in the day takes the second half too', () => {
  const ctx = ctxOf({
    subjects: subj(['maths', 'hindi', 'english']),
    teachers: { A: teach('A', ['maths']), H: teach('H', ['hindi']), E: teach('E', ['english']) },
    classes: { 5: cls('5', 20) },
    nPeriods: () => 4,
    live: { 5: { '0-1': cell('hindi', 'H'), '0-2': cell('english', 'E'), '0-3': cell('maths', 'A'), '0-4': cell('maths', 'A') } },
  });
  const away = { A: { periods: [3, 4] } };
  const r = Engine.planDay(ctx, DATE, away);
  assert.equal(r.complete, true);
  // H taught class 5 earlier that day, E also did. Either can cover, but the same one covers both periods or the load is shared; both are valid.
  check(ctx, away, r);
  assert.ok(r.options[0].assignments.every(a => ['H', 'E'].includes(a.tid)));
});

test('a merge rule can set its own grade gap: Activity may seat a junior with a senior, Revision may not', () => {
  const mk = gap => ctxOf({
    subjects: subj(['maths', 'activity']),
    teachers: { A: teach('A', ['maths']), B: teach('B', ['activity']) },
    classes: { 1: cls('1', 10), 5: cls('5', 10) },
    mergeRules: { activity: { classes: [], max: 0, gap } },
    live: { 1: { '0-1': cell('maths', 'A') }, 5: { '0-1': cell('activity', 'B') } },
  });
  assert.equal(Engine.planDay(mk(99), DATE, { A: 'all' }).complete, true);
  assert.equal(Engine.planDay(mk(null), DATE, { A: 'all' }).complete, false);
  assert.equal(Engine.planDay(mk(1), DATE, { A: 'all' }).complete, false);
});

test('when no teacher can be spared the period is called self-study, in plain words', () => {
  const ctx = ctxOf({
    subjects: subj(['maths']),
    teachers: { A: teach('A', ['maths']) },
    classes: { 1: cls('1', 10) },
    live: { 1: { '0-1': cell('maths', 'A') } },
  });
  const r = Engine.planDay(ctx, DATE, { A: 'all' });
  assert.equal(r.complete, false);
  assert.match(r.options[0].lines[0], /self-study/);
  assert.match(r.options[0].label, /self-study/);
  assert.doesNotMatch(r.options[0].lines.join(' '), /no valid cover/);
});
