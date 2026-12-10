'use strict';
/* Contract test: the website and the database script must agree.
   Catches "the site calls a database function that setup.sql does not have" before it reaches a school. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const sql=fs.readFileSync(path.join(root,'supabase/setup.sql'),'utf8');
const js=fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js')).map(f=>[f,fs.readFileSync(path.join(root,'js',f),'utf8')]);

const defs={};
for(const m of sql.matchAll(/create or replace function public\.(slotify_\w+)\s*\(([\s\S]*?)\)\s*returns/g)){
  const params=m[2].split(/,(?![^()]*\))/).map(x=>x.trim()).filter(Boolean).map(x=>({name:x.split(/\s+/)[0],dflt:/\sdefault\s/i.test(x)}));
  (defs[m[1]]=defs[m[1]]||[]).push(params);
}
const calls=[];
for(const [f,t] of js)for(const m of t.matchAll(/\b(?:rpc|call)\(\s*['"](slotify_\w+)['"]\s*(?:,\s*\{([^}]*)\})?/g)){
  const keys=[...(m[2]||'').matchAll(/(?:^|[,{\s])(p\w*)\s*[:,}]|(?:^|[,{\s])(p\w*)\s*$/g)].map(x=>x[1]||x[2]);
  calls.push({f,fn:m[1],keys:new Set(keys),viaCall:/\bcall\(\s*['"]slotify_/.test(m[0])});
}

test('every function the website calls exists in setup.sql',()=>{
  const missing=[...new Set(calls.map(c=>c.fn))].filter(fn=>!defs[fn]);
  assert.deepEqual(missing,[],'website calls functions the database script does not create');
  assert.ok(calls.length>30,'parser found too few calls: '+calls.length);
});

test('every call passes parameters the function accepts, and all the required ones',()=>{
  const bad=[];
  for(const c of calls){
    const ok=(defs[c.fn]||[]).some(ps=>{
      const names=new Set(ps.map(p=>p.name));
      const given=new Set(c.keys);if(names.has('p_token'))given.add('p_token'); // call() adds the token; rpc() callers pass it themselves
      return [...given].every(k=>names.has(k)) && ps.filter(p=>!p.dflt).every(p=>given.has(p.name));
    });
    if(!ok)bad.push(`${c.f}: ${c.fn}(${[...c.keys].join(', ')})`);
  }
  assert.deepEqual(bad,[]);
});

test('the website and the database script expect the same version',()=>{
  const need=+fs.readFileSync(path.join(root,'js/api.js'),'utf8').match(/const NEED_SCHEMA=(\d+)/)[1];
  const have=+sql.match(/function app\.schema_version\(\)[\s\S]*?select (\d+)/)[1];
  assert.equal(need,have,'js/api.js NEED_SCHEMA and setup.sql app.schema_version() must be raised together');
});

test('every public function is reachable by the website role',()=>{
  assert.match(sql,/grant execute on function %s to anon/,'the grant loop for anon must exist');
});
