/* Slotify absence engine — plain, deterministic rules. No AI, no network, no randomness.
   Works in the browser (window.Engine) and in Node (require) so the same code is tested and used.

   Given the live timetable, who is away and which classes may join, it works out the whole-school
   effect of an absence and offers up to 3 complete arrangements, best first. If no complete
   arrangement exists it says exactly why.

   HARD rules (never broken — a plan that breaks one is never shown):
     - a substitute must be present, and not teaching another class at that time
       (unless that lesson is released by joining its class to another, see "release")
     - one teacher, one place per period
     - a class only joins a lesson if the joining rule for that subject allows both classes
     - the joined group fits the room (room size, or the school's normal classroom size)
     - classes that are out (holiday/trip/exam) and absent teachers are never used
     - only flexible lessons (subjects open to any class: Revision, Activity, PT) are ever released
   SOFT rules (weighed, never forbidden): teacher teaches the subject, class teacher is preferred,
     spread extra work evenly, respect daily limits, disturb as few other classes as possible.

   A cover is one of:
     sub     a teacher takes the class. "teach" = teaches the subject; "supervise" = sets work and watches
             (never counted as a delivered lesson)
     merge   the class joins another class's lesson that period
   "release": nobody is free, so a teacher of a flexible lesson (e.g. PT) is freed by joining that class to
   another flexible lesson, and the freed teacher covers the class that needs it. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.Engine=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';

const W={supervise:30,release:12,displacedFlex:6,mergeSame:6,mergeOther:40,mergeCoreMissed:10,pair:8,classTeacher:-4,none:1000,
  extraRepeat:5,weekRepeat:3,overMax:40,releaseRepeat:3,continuity:-6,sameClassDay:-3,coverChain:-3};
const BEAM=40,PER_PERIOD=30,DFS_LIMIT=6000;
const byStr=(a,b)=>a<b?-1:a>b?1:0;

/* ---------- small helpers on the context ---------- */
function mk(ctx,date,away){
  const di=ctx.dayIndex(date);
  const cids=Object.keys(ctx.classes).sort((a,b)=>byStr(String(ctx.classes[a].name),String(ctx.classes[b].name))||byStr(a,b));
  const tids=Object.keys(ctx.teachers).sort((a,b)=>byStr(ctx.teachers[a].name||a,ctx.teachers[b].name||b)||byStr(a,b));
  const n=di<0?0:ctx.nPeriods(di);
  const awayAt=(t,p)=>{const a=away[t];if(!a)return false;return a==='all'||a.all===true||(Array.isArray(a.periods)?a.periods.includes(p):Array.isArray(a)?a.includes(p):false)};
  const cell=(c,p)=>((ctx.live[c]||{})[di+'-'+p])||null;
  const out=c=>!!(ctx.classOut&&ctx.classOut(date,c));
  const rule=sid=>(ctx.mergeRules||{})[sid]||null;
  const isFlex=sid=>{const r=rule(sid);return !!sid&&!!r&&!(r.classes&&r.classes.length)};
  const mayJoin=(sid,list)=>{const r=rule(sid);if(!sid||!r)return{ok:false,why:'noRule'};if(r.classes&&r.classes.length&&list.some(c=>!r.classes.includes(c)))return{ok:false,why:'rule'};return{ok:true,max:r.max||0}};
  const strength=c=>+(ctx.classes[c]&&ctx.classes[c].strength)||0;
  const teaches=(t,sid)=>!!sid&&(((ctx.teachers[t]||{}).subjects||[]).includes(sid)||!!(ctx.subjects[sid]&&ctx.subjects[sid].open));
  const dflt=+ctx.defaultRoomCapacity||30;
  /* room size for a joined group: the room written in the period; for flexible lessons (Revision, Activity, PT)
     the school's shared hall/ground if one is recorded; the class's own room; else the normal classroom size */
  const venue=()=>{const v=Object.values(ctx.rooms||{}).filter(r=>r.shared&&+r.capacity>0).map(r=>+r.capacity);return v.length?Math.max(...v):0};
  const capacity=(host,p,sid)=>{const c=cell(host,p);const r=c&&c.r&&ctx.rooms[c.r];if(r&&+r.capacity)return+r.capacity;
    const sub=c?c.s:sid;
    if(sub&&isFlex(sub)&&(!ctx.venueSubjects||ctx.venueSubjects.includes(sub))){const v=venue();if(v)return v}
    for(const id in ctx.rooms){const rm=ctx.rooms[id];if(rm.home===host&&+rm.capacity)return+rm.capacity}return dflt};
  return{ctx,date,di,cids,tids,n,awayAt,cell,out,rule,isFlex,mayJoin,strength,teaches,capacity,away};
}
const nameC=(E,c)=>(E.ctx.classes[c]||{}).name||c;
const nameT=(E,t)=>(E.ctx.teachers[t]||{}).name||t;
const nameS=(E,s)=>(E.ctx.subjects[s]||{}).name||s||'a lesson';

/* may these classes sit together for this subject, in this room? */
function gradeOf(E,c){const n=parseInt((E.ctx.classes[c]||{}).name,10);return Number.isFinite(n)?n:E.cids.indexOf(c)+1}
/* how far apart (in class number) may two classes be and still sit together for this subject? a rule can set its own; otherwise the school's (default 1 = neighbours only) */
function gapFor(E,sid){const r=sid&&(E.ctx.mergeRules||{})[sid];if(r&&r.gap!=null&&r.gap!==''&&Number.isFinite(+r.gap))return+r.gap;return E.ctx.maxGradeGap==null?1:+E.ctx.maxGradeGap}
/* a teacher who already teaches this class next door in the day (or elsewhere that day) is the natural person to cover */
function continuity(E,tid,cid,p){
  if(!tid)return 0;
  const adj=[p-1,p+1].some(q=>q>=1&&q<=E.n&&(E.cell(cid,q)||{}).t===tid);
  if(adj)return W.continuity;
  for(let q=1;q<=E.n;q++)if(q!==p&&(E.cell(cid,q)||{}).t===tid)return W.sameClassDay;
  return 0;
}
function groupOk(E,sid,classes,host,p){
  const j=E.mayJoin(sid,classes);if(!j.ok)return j;
  /* only neighbouring classes sit together: never a junior with a senior */
  const gap=gapFor(E,sid);
  if(gap<99){const g=classes.map(c=>gradeOf(E,c));if(Math.max(...g)-Math.min(...g)>gap)return{ok:false,why:'gap',gap}}
  const cap=E.capacity(host,p,sid),total=classes.reduce((a,c)=>a+E.strength(c),0);
  const lim=Math.min(cap,j.max||Infinity);
  if(total>lim)return{ok:false,why:'room',total,lim};
  return{ok:true,total,lim};
}

/* ---------- who is affected ---------- */
function impactOf(E,existing){
  const list=[];
  for(let p=1;p<=E.n;p++)for(const c of E.cids){
    if(E.out(c))continue;const k=E.cell(c,p);if(!k||!k.t||!E.awayAt(k.t,p))continue;
    const covered=existing.some(x=>x.cid===c&&+x.p===p);
    list.push({cid:c,p,tid:k.t,sid:k.s||'',flex:E.isFlex(k.s),covered});
  }
  return list;
}

/* ---------- one period: every complete way to cover the classes that need it ---------- */
function periodCombos(E,p,needy,usedByCover,W){
  const lessons=[];const busy=new Set();
  for(const c of E.cids){if(E.out(c))continue;const k=E.cell(c,p);if(!k||!k.t)continue;busy.add(k.t);
    if(!E.awayAt(k.t,p)&&!needy.some(x=>x.cid===c))lessons.push({cid:c,t:k.t,s:k.s||''})}
  const free=E.tids.filter(t=>!E.awayAt(t,p)&&!busy.has(t)&&!usedByCover.has(t));
  const needSet=new Set(needy.map(x=>x.cid));
  const combos=[];let steps=0;
  const sig=a=>a.map(x=>x.kind+':'+x.cid+(x.host?'>'+x.host:'')+(x.tid?'@'+x.tid:'')+(x.mode||'')+(x.pair?'+'+x.pair:'')).join('|');

  function providers(st){
    const res=[];
    for(const f of free)if(!st.used.has(f))res.push({tid:f,cost:0,rel:null});
    for(const L of lessons){ // release the teacher of a flexible lesson by joining that class to another flexible lesson
      if(!E.isFlex(L.s)||st.used.has(L.t)||st.locked.has(L.t)||st.guest.has(L.cid)||needSet.has(L.cid))continue;
      for(const H of lessons){
        if(H.cid===L.cid||H.t===L.t||!E.isFlex(H.s)||st.used.has(H.t)||st.guest.has(H.cid))continue;
        const guests=(st.hostG[H.cid]||[]).concat(L.cid);
        const g=groupOk(E,H.s,[H.cid].concat(guests),H.cid,p);if(!g.ok)continue;
        res.push({tid:L.t,cost:W.release+(L.s===H.s?0:W.displacedFlex),rel:{cid:L.cid,host:H.cid,hs:H.s,ls:L.s,ht:H.t}});
      }
    }
    return res;
  }
  function apply(st,acts,add){const n={used:new Set(st.used),locked:new Set(st.locked),guest:new Set(st.guest),hostG:{...st.hostG}};add(n);return n}

  function dfs(i,st,acts,cost){
    if(steps++>DFS_LIMIT)return;
    if(i>=needy.length){combos.push({cost,acts,sig:sig(acts)});return}
    const nd=needy[i];
    if(st.done.has(nd.cid)){dfs(i+1,st,acts,cost);return}
    const sid=nd.sid;const opts=[];
    // 1) a teacher takes the class (free, or released by joining a flexible class to another)
    for(const pr of providers(st)){
      const teach=E.teaches(pr.tid,sid);const mode=teach?'teach':'supervise';
      let c=pr.cost+(teach?0:W.supervise)+(E.ctx.classes[nd.cid].ct===pr.tid?W.classTeacher:0)+continuity(E,pr.tid,nd.cid,p);
      opts.push({c,run:s0=>{const s1=apply(s0,null,n=>{n.used.add(pr.tid);n.done=new Set(s0.done).add(nd.cid);
          if(pr.rel){n.guest.add(pr.rel.cid);n.locked.add(pr.rel.ht);n.hostG[pr.rel.host]=(n.hostG[pr.rel.host]||[]).concat(pr.rel.cid)}});
        const a=[{kind:'sub',cid:nd.cid,classes:[nd.cid],p,tid:pr.tid,mode,sid,lesson:teach?'delivered':'supervised',from:nd.tid}];
        if(pr.rel)a.push({kind:'merge',cid:pr.rel.cid,host:pr.rel.host,p,hostSid:pr.rel.hs,hostTid:pr.rel.ht,lesson:pr.rel.ls===pr.rel.hs?'delivered':'replaced',released:true,freed:pr.tid});
        return{st:s1,a}}});
      // two classes that need the same subject can share one teacher
      for(let j=i+1;j<needy.length;j++){const o=needy[j];if(st.done.has(o.cid)||!sid||o.sid!==sid)continue;
        const g=groupOk(E,sid,[nd.cid,o.cid],nd.cid,p);if(!g.ok)continue;
        opts.push({c:c+W.pair,run:s0=>{const s1=apply(s0,null,n=>{n.used.add(pr.tid);n.done=new Set(s0.done).add(nd.cid).add(o.cid);
            if(pr.rel){n.guest.add(pr.rel.cid);n.locked.add(pr.rel.ht);n.hostG[pr.rel.host]=(n.hostG[pr.rel.host]||[]).concat(pr.rel.cid)}});
          const a=[{kind:'sub',cid:nd.cid,classes:[nd.cid,o.cid],p,tid:pr.tid,mode,sid,lesson:teach?'delivered':'supervised',from:nd.tid,pair:o.cid}];
          if(pr.rel)a.push({kind:'merge',cid:pr.rel.cid,host:pr.rel.host,p,hostSid:pr.rel.hs,hostTid:pr.rel.ht,lesson:pr.rel.ls===pr.rel.hs?'delivered':'replaced',released:true,freed:pr.tid});
          return{st:s1,a}}});}
    }
    // 2) the class joins another class's lesson
    for(const H of lessons){
      if(st.used.has(H.t)||st.guest.has(H.cid))continue;
      const guests=(st.hostG[H.cid]||[]).concat(nd.cid);
      const g=groupOk(E,H.s,[H.cid].concat(guests),H.cid,p);if(!g.ok)continue;
      const same=!!sid&&sid===H.s;
      opts.push({c:same?W.mergeSame:W.mergeOther+(E.isFlex(sid)?0:W.mergeCoreMissed),run:s0=>{
        const s1=apply(s0,null,n=>{n.locked.add(H.t);n.done=new Set(s0.done).add(nd.cid);n.hostG[H.cid]=guests});
        return{st:s1,a:[{kind:'merge',cid:nd.cid,host:H.cid,p,hostSid:H.s,hostTid:H.t,lesson:same?'delivered':'replaced',released:false,from:nd.tid,sid}]}}});
    }
    opts.sort((a,b)=>a.c-b.c);
    for(const o of opts.slice(0,40)){const r=o.run(st);dfs(i+1,r.st,acts.concat(r.a),cost+o.c)}
    // 3) nothing works for this class
    if(!opts.length||i>=0){const s1={...st,done:new Set(st.done).add(nd.cid)};
      if(!opts.length)dfs(i+1,s1,acts.concat([{kind:'none',cid:nd.cid,p,sid,from:nd.tid}]),cost+W.none)}
  }
  dfs(0,{used:new Set(),locked:new Set(),guest:new Set(),hostG:{},done:new Set()},[],0);
  combos.sort((a,b)=>a.cost-b.cost||byStr(a.sig,b.sig));
  const seen=new Set(),top=[];for(const c of combos){if(seen.has(c.sig))continue;seen.add(c.sig);top.push(c);if(top.length>=PER_PERIOD)break}
  return{combos:top,free,lessons};
}

/* ---------- one day: combine periods with a beam search so extra work is spread fairly ---------- */
function planDay(ctx,date,away,opt){
  opt=opt||{};const E=mk(ctx,date,away);
  const res={date,di:E.di,impact:[],byPeriod:[],options:[],complete:false,unresolved:[],why:[],summary:null};
  if(E.di<0||(ctx.closedOn&&ctx.closedOn(date))){res.why.push('The school is closed on this day.');return res}
  const existing=opt.ignoreExisting?[]:(ctx.covers||[]).filter(x=>x.date===date&&x.sub);
  const imp=impactOf(E,existing);res.impact=imp;
  const need=imp.filter(x=>!x.covered);
  if(!need.length){res.complete=true;res.byPeriod=[];res.summary=summarise(E,res);return res}
  const own={};for(const t of E.tids){let k=0;for(const c of E.cids)for(let p=1;p<=E.n;p++){const l=E.cell(c,p);if(l&&l.t===t&&!E.out(c))k++}own[t]=k}
  const runBeam=w=>{
    let beam=[{cost:0,acts:[],extra:{},rel:{},sig:''}];
    for(let p=1;p<=E.n;p++){
      const nd=need.filter(x=>x.p===p);
      const usedByCover=new Set(existing.filter(x=>+x.p===p).map(x=>x.sub));
      const pc=periodCombos(E,p,nd,usedByCover,w);
      if(w===W)res.byPeriod.push({p,needing:nd.length,free:pc.free.length,releasable:pc.lessons.filter(l=>E.isFlex(l.s)).length});
      if(!nd.length)continue;
      const next=[];
      for(const b of beam)for(const c of pc.combos){
        let cost=b.cost+c.cost;const extra={...b.extra},rel={...b.rel};
        for(const a of c.acts){
          if(a.kind==='sub'){
            if(b.acts.some(x=>x.kind==='sub'&&x.tid===a.tid&&x.p===a.p-1&&x.classes.some(k=>a.classes.includes(k))))cost+=w.coverChain;
            const fromRelease=c.acts.some(x=>x.kind==='merge'&&x.released&&x.freed===a.tid);
            if(fromRelease){cost+=w.releaseRepeat*(rel[a.tid]||0);rel[a.tid]=(rel[a.tid]||0)+1}
            else{const e=extra[a.tid]||0;cost+=w.extraRepeat*e+w.weekRepeat*((opt.weekLoad||{})[a.tid]||0);
              const max=+((ctx.teachers[a.tid]||{}).maxPerDay)||+((ctx.rules||{}).maxPerDay)||0;
              if(max&&own[a.tid]+e+1>max)cost+=w.overMax;extra[a.tid]=e+1}
          }
        }
        next.push({cost,acts:b.acts.concat(c.acts),extra,rel,sig:b.acts.concat(c.acts).map(x=>x.kind+x.cid+x.p+(x.tid||x.host||'')).join('|')});
      }
      next.sort((a,b)=>a.cost-b.cost||byStr(a.sig,b.sig));beam=next.slice(0,BEAM);
      if(!beam.length)break;
    }
    const seen=new Set(),fin=[];for(const b of beam){if(seen.has(b.sig))continue;seen.add(b.sig);fin.push(b)}
    return fin;
  };
  /* the same search under four different priorities, so the 3 options really differ */
  const PROFILES=[['Recommended',W],
    ['Keeps classes in their own rooms',{...W,mergeSame:W.mergeSame+30,mergeOther:W.mergeOther+60}],
    ['Most lessons taught',{...W,supervise:W.supervise+60}],
    ['Disturbs no other class',{...W,release:1000}]];
  const runs=PROFILES.map(([name,w])=>({name,fin:runBeam(w)}));
  const isComplete=b=>!b.acts.some(a=>a.kind==='none');
  const rescore=b=>{let c=0;const ex={},rl={};for(const a of b.acts){
      if(a.kind==='sub'){c+=(a.mode==='supervise'?W.supervise:0)+((ctx.classes[a.cid]||{}).ct===a.tid?W.classTeacher:0)+(a.pair?W.pair:0)+continuity(E,a.tid,a.cid,a.p)
          +(b.acts.some(x=>x.kind==='sub'&&x.tid===a.tid&&x.p===a.p-1&&x.classes.some(k=>a.classes.includes(k)))?W.coverChain:0);
        const m=b.acts.find(x=>x.kind==='merge'&&x.released&&x.freed===a.tid&&x.p===a.p);
        if(m){c+=W.release+(m.hostSid===(E.cell(m.cid,m.p)||{}).s?0:W.displacedFlex)+W.releaseRepeat*(rl[a.tid]||0);rl[a.tid]=(rl[a.tid]||0)+1}
        else{const e=ex[a.tid]||0;c+=W.extraRepeat*e+W.weekRepeat*((opt.weekLoad||{})[a.tid]||0);
          const max=+((ctx.teachers[a.tid]||{}).maxPerDay)||+((ctx.rules||{}).maxPerDay)||0;if(max&&own[a.tid]+e+1>max)c+=W.overMax;ex[a.tid]=e+1}}
      else if(a.kind==='merge'&&!a.released)c+=a.lesson==='delivered'?W.mergeSame:W.mergeOther+(E.isFlex(a.sid)?0:W.mergeCoreMissed);
      else if(a.kind==='none')c+=W.none}return c};
  const chosen=[],seenSig=new Set();
  const take=(name,b)=>{if(!b||seenSig.has(b.sig))return false;seenSig.add(b.sig);chosen.push({name,b:{...b,cost:rescore(b)}});return true};
  const anyComplete=runs.some(r=>r.fin.some(isComplete));
  for(const r of runs){const b=r.fin.filter(x=>!anyComplete||isComplete(x))[0];take(r.name,b)}
  if(chosen.length<3)for(const b of runs[0].fin.filter(x=>!anyComplete||isComplete(x))){if(chosen.length>=3)break;take('Option',b)}
  chosen.sort((x,y)=>x.b.cost-y.b.cost||byStr(x.b.sig,y.b.sig));
  const completeOnes=chosen.filter(c=>isComplete(c.b));
  const pick=anyComplete?completeOnes:chosen.slice(0,1);
  res.complete=completeOnes.length>0||need.length===0;
  res.options=pick.slice(0,3).map((c,i)=>describe(E,c.b,i,c.name));
  if(!res.complete&&res.options[0]){res.unresolved=res.options[0].assignments.filter(a=>a.kind==='none');
    res.why=res.unresolved.map(a=>explainNone(E,a,existing)).filter(Boolean)}
  res.summary=summarise(E,res);
  return res;
}

function describe(E,b,i,name){
  const asg=b.acts.slice().sort((x,y)=>x.p-y.p||byStr(nameC(E,x.cid),nameC(E,y.cid)));
  const st={delivered:0,supervised:0,replaced:0,merges:0,released:0,unresolved:0,extraTeachers:{},otherClassesAffected:0};
  const touched=new Set();
  for(const a of asg){
    if(a.kind==='none'){st.unresolved++;continue}
    if(a.kind==='merge'&&a.released){st.released++;st.otherClassesAffected++;continue}
    const n=a.pair?2:1;
    st[a.lesson]=(st[a.lesson]||0)+n;
    if(a.kind==='merge')st.merges++;
    if(a.kind==='sub')st.extraTeachers[a.tid]=(st.extraTeachers[a.tid]||0)+1;
  }
  const lines=asg.map(a=>line(E,a));
  return{rank:i+1,cost:b.cost,assignments:asg,stats:st,lines,label:label(st,i,name),
    notes:assumptions(E,asg)};
}
function label(st,i,name){
  if(st.unresolved)return'Best arrangement — '+st.unresolved+' period'+(st.unresolved>1?'s':'')+' of self-study';
  const parts=[];
  if(!st.supervised&&!st.replaced)parts.push('every lesson taught');
  else{if(st.supervised)parts.push(st.supervised+' supervised');if(st.replaced)parts.push(st.replaced+' lesson'+(st.replaced>1?'s':'')+' to make up')}
  if(st.released)parts.push('changes '+st.released+' other class'+(st.released>1?'es':''));
  const head=i===0?'Recommended':(name&&name!=='Option'&&name!=='Recommended'?name:'Option '+(i+1));
  return head+' — '+parts.join(', ');
}
function line(E,a){
  const C=c=>'Class '+nameC(E,c),P=a.p;
  if(a.kind==='none')return`P${P} · ${C(a.cid)} — self-study, no teacher can be spared`;
  if(a.kind==='sub'){
    const who=nameT(E,a.tid),cl=a.classes.map(C).join(' + ');
    return a.mode==='teach'?`P${P} · ${cl} — ${who} teaches ${nameS(E,a.sid)}`:`P${P} · ${cl} — ${who} supervises (${nameS(E,a.sid)} work set, not a taught lesson)`;
  }
  if(a.released)return`P${P} · ${C(a.cid)} joins ${C(a.host)} for ${nameS(E,a.hostSid)} (frees ${nameT(E,a.freed)})`;
  return`P${P} · ${C(a.cid)} joins ${C(a.host)} for ${nameS(E,a.hostSid)} with ${nameT(E,a.hostTid)}`+(a.lesson==='replaced'?` — ${nameS(E,a.sid)} must be made up`:'');
}
function assumptions(E,asg){
  const notes=[];const seen=new Set();
  for(const a of asg)if(a.kind==='merge'){const k=a.host+'-'+a.p;if(seen.has(k))continue;seen.add(k);
    const c=E.cell(a.host,a.p);if(!(c&&c.r&&E.ctx.rooms[c.r]&&+E.ctx.rooms[c.r].capacity)&&!Object.values(E.ctx.rooms).some(r=>r.home===a.host&&+r.capacity))
      notes.push(`Room size for ${E.ctx.classes[a.host].name} not recorded; the normal classroom size (${+E.ctx.defaultRoomCapacity||30}) was used.`)}
  return[...new Set(notes)];
}
function explainNone(E,a,existing){
  const C=nameC(E,a.cid),why=[];
  const free=E.tids.filter(t=>!E.awayAt(t,a.p)&&!E.cids.some(c=>!E.out(c)&&(E.cell(c,a.p)||{}).t===t)&&!existing.some(x=>+x.p===a.p&&x.sub===t));
  if(!free.length)why.push('every present teacher already has a class');
  const flexN=E.cids.filter(c=>c!==a.cid&&!E.out(c)&&E.isFlex((E.cell(c,a.p)||{}).s)&&(E.cell(c,a.p)||{}).t&&!E.awayAt((E.cell(c,a.p)||{}).t,a.p)).length;
  if(flexN<2)why.push(flexN?'only one flexible lesson (Revision, Activity or PT) is running, and two are needed to free a teacher':'no flexible lesson (Revision, Activity or PT) is running at this time, so no teacher can be freed');
  const hosts=E.cids.filter(c=>c!==a.cid&&!E.out(c)&&(E.cell(c,a.p)||{}).t&&!E.awayAt((E.cell(c,a.p)||{}).t,a.p));
  let roomMsg='';let gapFail=false;const roomFail=hosts.some(h=>{const k=E.cell(h,a.p);const g=E.mayJoin(k.s,[a.cid,h]).ok&&groupOk(E,k.s,[h,a.cid],h,a.p);if(g&&!g.ok){if(g.why==='gap'){gapFail=true;return false}roomMsg=` (e.g. ${g.total} students in a room for ${g.lim})`;return true}return false});
  const ruleFail=hosts.every(h=>!E.mayJoin((E.cell(h,a.p)||{}).s,[a.cid,h]).ok);
  if(roomFail)why.push('joining a neighbouring class would not fit in the room'+roomMsg);
  const near=hosts.filter(h=>Math.abs(gradeOf(E,h)-gradeOf(E,a.cid))<=gapFor(E,(E.cell(h,a.p)||{}).s));
  if(!near.length&&hosts.length)why.push('only neighbouring classes may join, and no neighbouring class has a teacher with a lesson at this time');
  if(ruleFail)why.push('no joining rule allows '+C+' to sit with a class that has a lesson now');
  return`P${a.p} · Class ${C}: `+why.join('; ')+'.';
}
function summarise(E,res){
  const imp=res.impact;const byClass={};const byTeacher={};
  for(const x of imp){(byClass[x.cid]||(byClass[x.cid]=[])).push(x.p);byTeacher[x.tid]=(byTeacher[x.tid]||0)+1}
  return{lessons:imp.length,flexible:imp.filter(x=>x.flex).length,core:imp.filter(x=>!x.flex).length,
    classes:Object.keys(byClass).length,teachers:Object.keys(byTeacher).length,
    peakNeed:Math.max(0,...res.byPeriod.map(b=>b.needing)),
    peakFree:res.byPeriod.length?Math.min(...res.byPeriod.filter(b=>b.needing).map(b=>b.free).concat([99])):0};
}

/* ---------- the independent checker: re-verifies a plan from the rules alone ---------- */
function validate(ctx,date,away,plan){
  const E=mk(ctx,date,away);const errs=[];
  const byP={};for(const a of plan.assignments)(byP[a.p]||(byP[a.p]=[])).push(a);
  const need=impactOf(E,[]).filter(x=>!x.covered);
  for(const x of need){
    const cov=(byP[x.p]||[]).filter(a=>a.kind!=='none'&&!(a.kind==='merge'&&a.released)&&(a.classes?a.classes.includes(x.cid):a.cid===x.cid));
    if(cov.length!==1&&!(byP[x.p]||[]).some(a=>a.kind==='none'&&a.cid===x.cid))errs.push(`P${x.p} ${x.cid}: not covered exactly once (${cov.length})`);
  }
  for(const p in byP){
    const list=byP[p];const P=+p;const usedT={};const hostG={};const guests=new Set();
    for(const a of list){
      if(a.kind==='merge'){guests.add(a.cid);(hostG[a.host]||(hostG[a.host]=[])).push(a.cid)}
    }
    for(const a of list){
      if(a.kind==='sub'){
        if(E.awayAt(a.tid,P))errs.push(`P${P}: ${a.tid} is away but covers`);
        if(usedT[a.tid])errs.push(`P${P}: ${a.tid} covers twice`);usedT[a.tid]=1;
        const own=E.cids.find(c=>!E.out(c)&&(E.cell(c,P)||{}).t===a.tid);
        if(own){const rel=list.find(m=>m.kind==='merge'&&m.released&&m.cid===own&&m.freed===a.tid);
          if(!rel)errs.push(`P${P}: ${a.tid} is teaching ${own} and was not released`);
          else if(!E.isFlex((E.cell(own,P)||{}).s))errs.push(`P${P}: released lesson of ${own} is not flexible`)}
        if(a.mode==='teach'&&!E.teaches(a.tid,a.sid))errs.push(`P${P}: ${a.tid} marked teach but does not teach ${a.sid}`);
        if(a.mode==='supervise'&&a.lesson==='delivered')errs.push(`P${P}: supervised lesson counted as delivered`);
        if(a.classes.some(c=>E.out(c)))errs.push(`P${P}: class out`);
        if(a.pair){const g=groupOk(E,a.sid,a.classes,a.classes[0],P);if(!g.ok)errs.push(`P${P}: pair not allowed (${g.why})`)}
      }
      if(a.kind==='merge'){
        const ht=(E.cell(a.host,P)||{}).t;
        if(!ht||E.awayAt(ht,P))errs.push(`P${P}: host ${a.host} has no present teacher`);
        if(guests.has(a.host))errs.push(`P${P}: host ${a.host} is itself a guest`);
        if(list.some(s=>s.kind==='sub'&&s.tid===ht))errs.push(`P${P}: host teacher ${ht} also used as substitute`);
        const hs=(E.cell(a.host,P)||{}).s;const g=groupOk(E,hs,[a.host].concat(hostG[a.host]),a.host,P);
        if(!g.ok)errs.push(`P${P}: ${a.host} group not allowed (${g.why})`);
        if(a.released&&!E.isFlex(hs))errs.push(`P${P}: release host lesson not flexible`);
        if(E.out(a.cid)||E.out(a.host))errs.push(`P${P}: class out`);
      }
    }
  }
  return errs;
}

/* ---------- ready-made answers: what if this teacher is away? ---------- */
function standby(ctx,date,tids,opt){
  const out={};for(const t of tids){const r=planDay(ctx,date,{[t]:'all'},opt);
    out[t]={complete:r.complete,lessons:r.impact.length,best:r.options[0]?{label:r.options[0].label,stats:r.options[0].stats}:null,why:r.why}}
  return out;
}
/* several days (or several absent teachers) — plan each day, carry the extra work forward */
function planRange(ctx,dates,awayFor,opt){
  const week={};const days=[];
  for(const d of dates){const r=planDay(ctx,d,awayFor(d),{...opt,weekLoad:week});days.push(r);
    const best=r.options[0];if(best)for(const a of best.assignments)if(a.kind==='sub')week[a.tid]=(week[a.tid]||0)+1}
  return days;
}

return{planDay,planRange,standby,validate,impactOf,mk,groupOk,gradeOf,W};
});
