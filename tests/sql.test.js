// Run: node --test tests/*.test.js
// Supabase's API runs with pg-safeupdate: a DELETE or UPDATE without a WHERE clause is refused
// ("DELETE requires a WHERE clause"), even inside a function. It only fails when the function runs,
// never when setup.sql is installed, which is why "Publish" broke without any warning.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function unsafeStatements(sql) {
  const clean = sql.replace(/--[^\n]*/g, ' ').replace(/\$\$/g, ';');
  return clean.split(';').map(s => s.replace(/\s+/g, ' ').trim())
    .map(s => { const m = s.match(/\b(delete\s+from\s+[\w."]+|update\s+(?!set\b)[\w."]+\s+set)\b/i); return m ? s.slice(m.index) : null; })
    .filter(s => s && !/\bwhere\b/i.test(s));
}

test('every DELETE and UPDATE in setup.sql has a WHERE clause', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'setup.sql'), 'utf8');
  assert.deepEqual(unsafeStatements(sql), []);
});

test('the check catches the statement that broke publishing', () => {
  assert.deepEqual(unsafeStatements('begin\n  delete from app.slots_live;\n  update app.x set a = 1 where id = 2;\nend'), ['delete from app.slots_live']);
});
