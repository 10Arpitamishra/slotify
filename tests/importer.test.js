// Run: node --test tests/*.test.js   (Node 18+; no packages needed)
const test = require('node:test');
const assert = require('node:assert/strict');
const { oddName, parseRoster, classKey, matchClass, nameKey, similar } = require('../js/importer.js');

const classes = ['1', '2', '3', '5', '7-C', 'LKG'].map(n => ({ id: n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: n }));
const L = text => text.split('\n').map(t => ({ text: t, conf: 95 }));
const ctx = (o = {}) => ({ role: '', cls: '', classes, ...o });

test('class headings put students in the right class (example from the brief)', () => {
  const rows = parseRoster(L(`Class 1:\n- Aarav Sharma\n- Ananya Verma\n- Rohan Gupta\n- Priya Singh\n\nClass 2:\n- Rahul Mishra\n- Sneha Patel\n- Karan Verma`), ctx());
  assert.deepEqual(rows.map(r => [r.name, r.class_id, r.role]), [
    ['Aarav Sharma', '1', 'student'], ['Ananya Verma', '1', 'student'], ['Rohan Gupta', '1', 'student'], ['Priya Singh', '1', 'student'],
    ['Rahul Mishra', '2', 'student'], ['Sneha Patel', '2', 'student'], ['Karan Verma', '2', 'student']]);
});

test('heading styles: Std., roman numerals, sections, same-line names', () => {
  const rows = parseRoster(L(`STD. V\n1. Meera Nair\nClass VII - C Students\n2) Arjun Rao\nClass 3: Isha Jain, Kabir Shah`), ctx());
  assert.deepEqual(rows.map(r => [r.name, r.class_id, r.roll]), [['Meera Nair', '5', '1'], ['Arjun Rao', '7-c', '2'], ['Isha Jain', '3', ''], ['Kabir Shah', '3', '']]);
});

test('unknown class heading is never guessed', () => {
  const rows = parseRoster(L(`Class 9\nTara Das`), ctx());
  assert.equal(rows[0].class_id, '');
  assert.equal(rows[0].classLabel, 'Class 9');
});

test('no heading: default class only when the office chose one, otherwise left empty', () => {
  assert.equal(parseRoster(L('Tara Das'), ctx({ role: 'student' }))[0].class_id, '');
  assert.equal(parseRoster(L('Tara Das'), ctx({ role: 'student', cls: '5' }))[0].class_id, '5');
});

test('teachers and students in one document are separated by their headings, never by name', () => {
  const rows = parseRoster(L(`Teaching staff\nMrs. Uma Sharma - Maths, Revision\nBhumi Patel (Computer)\nClass 2\nNeha Kulkarni`), ctx());
  assert.deepEqual(rows.map(r => [r.name, r.role, r.subjects, r.class_id]), [
    ['Mrs. Uma Sharma', 'teacher', 'Maths, Revision', ''], ['Bhumi Patel', 'teacher', 'Computer', ''], ['Neha Kulkarni', 'student', '', '2']]);
  // with no heading and "not sure", the role is left for the office to choose
  assert.equal(parseRoster(L('Neha Kulkarni'), ctx())[0].role, '');
});

test('School IDs in the document are kept and tell the role', () => {
  const rows = parseRoster(L(`STU-2026-0451 Aarav Patil\nTCH 0231 Rajni Sharma`), ctx());
  assert.deepEqual(rows.map(r => [r.id, r.name, r.role]), [['STU-2026-0451', 'Aarav Patil', 'student'], ['TCH-0231', 'Rajni Sharma', 'teacher']]);
});

test('table rows: header skipped, roll number kept, class column read, bare number is not a class', () => {
  const rows = parseRoster(L(`Roll No  Name  Class\n12 Aarav Sharma Class 5\n13 Ananya Verma 7-C\n14 Rohan Gupta 3`), ctx());
  assert.deepEqual(rows.slice(0, 2).map(r => [r.roll, r.name, r.class_id]), [['12', 'Aarav Sharma', '5'], ['13', 'Ananya Verma', '7-c']]);
  assert.equal(rows[2].class_id, '', '"Rohan Gupta 3": a bare 3 is not taken as Class 3');
  assert.ok(rows[2].conf < 70, 'and the stray number makes it a name to check');
});

test('junk lines (school name, totals, page numbers, signatures) are skipped', () => {
  const rows = parseRoster(L(`Sunrise Public School\nAttendance Register 2026\nClass 1\nAarav Sharma\nTotal: 32\nPage 2\nSignature of class teacher`), ctx());
  assert.deepEqual(rows.map(r => r.name), ['Aarav Sharma']);
});

test('unclear OCR text is flagged with low confidence instead of being trusted', () => {
  const rows = parseRoster([{ text: 'Class 1', conf: 90 }, { text: 'Ro|han Gu7ta', conf: 88 }, { text: 'Priya Singh', conf: 41 }], ctx());
  assert.ok(rows[0].conf < 70, 'noise characters lower the confidence');
  assert.equal(rows[1].conf, 41);
});

test('class names, duplicate keys and similarity', () => {
  assert.equal(classKey('Class VII - C'), '7c');
  assert.equal(classKey('7-C'), '7c');
  assert.equal(matchClass('Std 1', classes), '1');
  assert.equal(matchClass('Class 4', classes), '');
  assert.equal(nameKey('Mrs. Uma Sharma'), nameKey('UMA SHARMA'));
  assert.ok(similar('ananyaverma', 'ananyavarma') >= 0.85);
  assert.ok(similar('rohangupta', 'rahulmishra') < 0.85);
});

test('names with a stray small letter or mid-word capital are flagged for a human look', () => {
  assert.equal(oddName('Meera lyer'), true);
  assert.equal(oddName('SharMa Rao'), true);
  assert.equal(oddName('Meera Iyer'), false);
  assert.equal(oddName('Mrs. Kavita Rao'), false);
  assert.equal(oddName('Abdul bin Salim'), false);
});
