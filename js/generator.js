/* Slotify yearly timetable generator — plain, deterministic search. No AI, no network.
   Same seed + same data = same answer, in the browser and in Node (the tests).

   It does NOT invent who teaches what. It keeps every class's lessons exactly as written (subject, teacher and
   number of periods per week) and only decides WHEN each lesson happens.

   HARD rules (a timetable that breaks one is never offered):
     - a teacher is in one class per period
     - every lesson is placed exactly once, one lesson per class per period
   SOFT goals (weighed): same subject not twice on a day, teachers' daily limit and runs in a row,
     no sports after lunch (if the school asked), and COVER-ABILITY: when a teacher is away, a neighbouring
     class is having a lesson that the class can join (and fits the room), or two such lessons can be joined
     to free a teacher. Cover-ability is measured, never promised: if rooms are too small it stays low,
     and the result says so. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./engine.js'));else root.Generator=factory(root.Engine)})(typeof self!=='undefined'?self:this,function(Engine){
'use strict';

const rngOf=seed=>{let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}};

/* what to schedule: every (class, subject, teacher) with its periods per week, read from a timetable */
function requirements(ctx,src){
  const lessons=[];
  const cids=Object.keys(ctx.classes);
  for(const c of cids){const m={};
    for(const k in (src[c]||{})){const x=src[c][k];if(!x||(!x.s&&!x.t))continue;const key=(x.s||'')+'|'+(x.t||'');m[key]=(m[key]||0)+1}
    for(const key of Object.keys(m).sort()){const [s,t]=key.split('|');for(let i=0;i<m[key];i++)lessons.push({c,s,t})}}
  return lessons;
}
/* subjects the school holds only at certain times (e.g. PT and Activity on Saturday, Revision in the last period):
   a lesson of such a subject may only sit where that subject already sits in the timetable it was read from */
function pinsOf(ctx,src){
  const pins={};
  for(const sid of Object.keys(ctx.mergeRules||{})){const r=ctx.mergeRules[sid];if(r&&r.classes&&r.classes.length)continue;
    const set={};for(const c in src||{})for(const k in src[c]){const x=src[c][k];if(x&&x.s===sid)set[k]=1}
    if(Object.keys(set).length)pins[sid]=Object.keys(set)}
  return pins;
}
function slotsOf(ctx){const out=[];for(let d=0;d<ctx.days.length;d++)for(let p=1;p<=ctx.nPeriods(d);p++)out.push({d,p});return out}

/* can class a sit with neighbour b in a lesson of subject s? (rule, neighbours only, room) — reuses the absence engine's own test */
function makeFit(ctx){
  const E=Engine.mk({...ctx,live:{}},'x',{});
  const cids=Object.keys(ctx.classes),fit={};
  return(s,host,guest)=>{const k=s+'|'+host+'|'+guest;if(k in fit)return fit[k];
    let ok=false;if(s&&host!==guest){const g=Engine.groupOk(E,s,[host,guest],host,0);ok=!!g.ok}
    return(fit[k]=ok)};
}

function generate(ctx,lessons,opt){
  opt=opt||{};const rnd=rngOf(opt.seed||1);
  const W=Object.assign({clash:1000,dup:6,dup3:25,maxDay:15,run:1.5,sports:20,cover:3,late:0},opt.weights||{});
  const slots=slotsOf(ctx),S=slots.length,dayOf=slots.map(x=>x.d),perOf=slots.map(x=>x.p);
  const cids=Object.keys(ctx.classes).sort(),tids=Object.keys(ctx.teachers);
  const ci={},ti={};cids.forEach((c,i)=>ci[c]=i);tids.forEach((t,i)=>ti[t]=i);
  const N=lessons.length;
  const grade=cids.map(c=>Engine.gradeOf(Engine.mk({...ctx,live:{}},'x',{}),c));
  const fit=makeFit(ctx);
  const subjFlex=s=>{const r=(ctx.mergeRules||{})[s];return !!s&&!!r&&!(r.classes&&r.classes.length)};
  const flex=lessons.map(l=>subjFlex(l.s));
  const sports=lessons.map(l=>(ctx.subjects[l.s]||{}).kind==='sports');
  const lunch=+ctx.lunchAfter||0,noSports=!!(ctx.rules&&ctx.rules.noSportsAfterLunch);
  const maxRow=+(ctx.rules&&ctx.rules.maxInRow)||0,rowPen=maxRow>0;
  const maxDayOf=tids.map(t=>+((ctx.teachers[t]||{}).maxPerDay)||+((ctx.rules||{}).maxPerDay)||0);
  // slot of each lesson; at[c][slot] = lesson index or -1
  const slotOf=new Array(N).fill(-1);const at=cids.map(()=>new Array(S).fill(-1));
  const byClass=cids.map(()=>[]);lessons.forEach((l,i)=>byClass[ci[l.c]].push(i));
  const pins=opt.pins||{};
  const allowed=lessons.map(l=>{const k=pins[l.s];if(!k)return null;const set=new Set();slots.forEach((x,i)=>{if(k.includes(x.d+'-'+x.p))set.add(i)});return set});
  const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  for(const c of cids){const ls=byClass[ci[c]];if(ls.length>S)throw new Error('class '+c+' has more lessons than periods');
    const free=new Set([...Array(S).keys()]);
    for(const li of ls.filter(i=>allowed[i])){const opts=shuffle([...allowed[li]].filter(x=>free.has(x)));
      if(!opts.length)throw new Error('class '+c+' has more '+lessons[li].s+' lessons than the periods it is held in');
      slotOf[li]=opts[0];at[ci[c]][opts[0]]=li;free.delete(opts[0])}
    const order=shuffle([...free]);
    ls.filter(i=>!allowed[i]).forEach((li,k)=>{slotOf[li]=order[k];at[ci[c]][order[k]]=li})}
  const canMove=(c,a,b)=>{const la=at[c][a],lb=at[c][b];return(la<0||!allowed[la]||allowed[la].has(b))&&(lb<0||!allowed[lb]||allowed[lb].has(a))};
  const occ=tids.map(()=>new Array(S).fill(0));
  const tOf=lessons.map(l=>l.t?ti[l.t]:-1);
  for(let i=0;i<N;i++)if(tOf[i]>=0)occ[tOf[i]][slotOf[i]]++;
  const clashes=()=>{let n=0;for(let t=0;t<tids.length;t++)for(let s=0;s<S;s++)if(occ[t][s]>1)n+=occ[t][s]-1;return n};

  const move=(c,a,b)=>{ // swap what class c does in slots a and b
    const la=at[c][a],lb=at[c][b];
    if(la>=0&&tOf[la]>=0)occ[tOf[la]][a]--;if(lb>=0&&tOf[lb]>=0)occ[tOf[lb]][b]--;
    at[c][a]=lb;at[c][b]=la;if(lb>=0){slotOf[lb]=a;if(tOf[lb]>=0)occ[tOf[lb]][a]++}if(la>=0){slotOf[la]=b;if(tOf[la]>=0)occ[tOf[la]][b]++}
  };
  const softCost=()=>{
    let cost=0;
    // same subject twice (or more) on one day, per class
    for(let c=0;c<cids.length;c++){const cnt={};for(let s=0;s<S;s++){const li=at[c][s];if(li<0)continue;const k=dayOf[s]+'|'+lessons[li].s;if(!lessons[li].s)continue;cnt[k]=(cnt[k]||0)+1}
      for(const k in cnt){if(cnt[k]>1)cost+=W.dup*(cnt[k]-1);if(cnt[k]>2)cost+=W.dup3}}
    // teachers: periods per day, runs in a row
    for(let t=0;t<tids.length;t++){let s=0;for(let d=0;d<ctx.days.length;d++){const n=ctx.nPeriods(d);let tot=0,run=0;
      for(let p=0;p<n;p++,s++){if(occ[t][s]>0){tot++;run++;if(rowPen&&run>maxRow)cost+=W.run}else run=0}
      if(maxDayOf[t]&&tot>maxDayOf[t])cost+=W.maxDay*(tot-maxDayOf[t])}}
    if(noSports&&lunch)for(let i=0;i<N;i++)if(sports[i]&&perOf[slotOf[i]]>lunch)cost+=W.sports;
    return cost;
  };
  /* cover-ability: for every class period, is there a way to cover it by joining? (fast stand-in for the real engine) */
  const coverable=()=>{
    let n=0;
    for(let s=0;s<S;s++){
      // pairs of neighbouring classes both in a flexible lesson that fit together -> a teacher can be freed for anyone
      let freed=false;
      const hostOf=[];for(let c=0;c<cids.length;c++){const li=at[c][s];hostOf.push(li>=0&&flex[li]?li:-1)}
      for(let x=0;x<cids.length&&!freed;x++){if(hostOf[x]<0)continue;for(let y=0;y<cids.length;y++){if(x===y||hostOf[y]<0||Math.abs(grade[x]-grade[y])>1)continue;
          if(lessons[hostOf[x]].t&&lessons[hostOf[x]].t===lessons[hostOf[y]].t)continue;
          if(fit(lessons[hostOf[y]].s,cids[y],cids[x])){freed=true;break}}}
      for(let c=0;c<cids.length;c++){const li=at[c][s];if(li<0)continue;
        if(freed&&!(hostOf[c]>=0)){n++;continue}
        for(let y=0;y<cids.length;y++){if(y===c||Math.abs(grade[c]-grade[y])>1)continue;const h=hostOf[y];if(h<0)continue;
          if(lessons[h].t===lessons[li].t)continue;if(fit(lessons[h].s,cids[y],cids[c])){n++;break}}}
    }
    return n;
  };
  const total=()=>W.clash*clashes()+softCost()-W.cover*coverable();

  /* 1) remove clashes (min-conflicts), 2) improve the soft goals without ever creating a clash */
  let guard=0;const maxFix=200000;
  while(clashes()>0&&guard++<maxFix){
    let bad=[];for(let t=0;t<tids.length;t++)for(let s=0;s<S;s++)if(occ[t][s]>1)bad.push([t,s]);
    const [t,s]=bad[Math.floor(rnd()*bad.length)];
    const cand=[];for(let i=0;i<N;i++)if(tOf[i]===t&&slotOf[i]===s)cand.push(i);
    const li=cand[Math.floor(rnd()*cand.length)];const c=ci[lessons[li].c];
    let best=-1,bestD=1e9;
    for(let tries=0;tries<12;tries++){const b=Math.floor(rnd()*S);if(b===s||!canMove(c,s,b))continue;const before=clashes();move(c,s,b);const d=clashes()-before;move(c,s,b);
      const score=d+rnd()*0.5;if(score<bestD){bestD=score;best=b}}
    if(best>=0){const before=clashes();move(c,s,best);if(clashes()>before&&rnd()>0.1)move(c,s,best)}
  }
  if(clashes()>0)return null;
  let cur=total();const iters=opt.iterations||30000;let T=opt.temp==null?3:opt.temp;
  for(let it=0;it<iters;it++){
    const c=Math.floor(rnd()*cids.length),a=Math.floor(rnd()*S),b=Math.floor(rnd()*S);if(a===b||(at[c][a]<0&&at[c][b]<0)||!canMove(c,a,b))continue;
    move(c,a,b);
    if(clashes()>0){move(c,a,b);continue}
    const nx=total(),dlt=nx-cur;
    if(dlt<=0||rnd()<Math.exp(-dlt/Math.max(T,.01)))cur=nx;else move(c,a,b);
    T*=0.9998;
  }
  const cells={};for(const c of cids)cells[c]={};
  for(let i=0;i<N;i++){const sl=slots[slotOf[i]];cells[lessons[i].c][sl.d+'-'+sl.p]={s:lessons[i].s,t:lessons[i].t,r:''}}
  return{cells,cost:cur,soft:softCost(),coverableProxy:coverable(),slotsTotal:lessons.length};
}

/* ---------- the independent checker: a timetable is only offered if this finds nothing wrong ---------- */
function validate(ctx,lessons,cells,pins){
  const errs=[];const want={},got={};
  for(const l of lessons){const k=l.c+'|'+l.s+'|'+l.t;want[k]=(want[k]||0)+1}
  const teacherAt={};
  for(const c in cells)for(const k in cells[c]){const x=cells[c][k];const [d,p]=k.split('-').map(Number);
    if(!(d>=0&&d<ctx.days.length&&p>=1&&p<=ctx.nPeriods(d)))errs.push(`${c} ${k}: no such period`);
    if(pins&&pins[x.s]&&!pins[x.s].includes(k))errs.push(`${c} ${k}: ${x.s} is only held at its usual times`);
    const key=c+'|'+x.s+'|'+x.t;got[key]=(got[key]||0)+1;
    if(x.t){const tk=x.t+'@'+k;if(teacherAt[tk])errs.push(`${x.t} is in two classes at ${k}`);teacherAt[tk]=1}}
  for(const k in want)if(got[k]!==want[k])errs.push(`lesson count differs for ${k}: wanted ${want[k]}, got ${got[k]||0}`);
  for(const k in got)if(!(k in want))errs.push(`extra lesson ${k}`);
  return errs;
}

/* ---------- measure with the real absence engine: how many single-period absences can be covered? ---------- */
function coverage(ctx,cells,opt){
  opt=opt||{};const ctx2={...ctx,live:cells,covers:[],classOut:()=>false,closedOn:()=>false};
  const days=ctx.days.map((_,i)=>'D'+i);ctx2.dayIndex=d=>days.indexOf(d);
  let tot=0,ok=0;const byPeriod={};
  for(const c in cells)for(const k in cells[c]){const x=cells[c][k];if(!x.t)continue;const [d,p]=k.split('-').map(Number);
    tot++;const r=Engine.planDay(ctx2,'D'+d,{[x.t]:{periods:[p]}});if(r.complete){ok++;byPeriod[p]=(byPeriod[p]||0)+1}}
  return{total:tot,coverable:ok,pct:tot?Math.round(1000*ok/tot)/10:0,byPeriod};
}

/* three different timetables: balanced, most cover-able, most even for teachers and classes */
function alternatives(ctx,lessons,opt){
  opt=opt||{};const base=opt.seed||11;
  const profiles=[['Balanced',{seed:base,weights:{}}],
    ['Easiest to cover when someone is away',{seed:base+1,weights:{cover:9}}],
    ['Most even days for classes and teachers',{seed:base+2,weights:{dup:12,run:3,cover:1}}]];
  const out=[];
  for(const [name,p] of profiles){const g=generate(ctx,lessons,{...p,iterations:opt.iterations,pins:opt.pins});if(!g)continue;
    const errs=validate(ctx,lessons,g.cells,opt.pins);if(errs.length)continue;
    out.push({name,cells:g.cells,soft:g.soft,coverableProxy:g.coverableProxy,errors:errs,coverage:opt.measure===false?null:coverage(ctx,g.cells)})}
  return out;
}

return{requirements,pinsOf,generate,validate,coverage,alternatives,slotsOf};
});
