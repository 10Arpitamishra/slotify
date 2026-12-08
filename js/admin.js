'use strict';
/* =========================================================
   Slotify — admin (school office) screens, made for a computer
   ========================================================= */
const ATABS=[['today','Today','home'],['timetable','Timetable','grid'],['cover','Cover plan','swap'],['calendar','Calendar','cal'],['requests','Requests','inbox'],['notices','Notices','bell'],['people','People & PINs','users'],['setup','School setup','gear']];
const reqList=()=>S.d.requests.slice().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
function offlineBar(){return S.offline?`<div class="offline">Offline — showing what was saved ${S.savedAt?h(niceTime(S.savedAt)):'earlier'}. Changes need internet.</div>`:''}
function adminShell(content){
  const nReq=S.d.requests.filter(r=>r.status==='pending').length;const cn=coverNeeds(today());const nCov=cn.need-cn.done;
  const cnt={requests:nReq,cover:nCov};
  return `${offlineBar()}<div class="shell"><nav class="side" aria-label="Main"><div class="brand"><div class="logo">S</div><span>Slotify</span></div>
  ${ATABS.map(([k,l,i])=>`<button class="nav" data-a="tab" data-k="${k}" ${S.ui.tab===k?'aria-current="page"':''}>${ic(i)}<span>${l}</span>${cnt[k]?`<span class="cnt">${cnt[k]}</span>`:''}</button>`).join('')}
  <button class="nav" data-a="account">${ic('key')}<span>My account</span></button>
  <div class="foot">${h(S.d.schoolName||'Your school')}<br>${h(S.me.name)} · ${h(S.me.id)}</div></nav>
  <main class="main" id="main">${content}</main></div>`;
}
function needSetup(msg){return `<div class="card"><div class="empty">${ic('gear')}<p>${h(msg)}</p><button class="btn" data-a="tab" data-k="setup">Go to School setup</button></div></div>`}
const people=role=>sortBy(S.d.people,p=>p.name).filter(id=>S.d.people[id].role===role);
function setupSteps(){const any=classIds().some(cid=>Object.keys(cellsOf('draft',cid)).length);const ppl=Object.values(S.d.people);return[
 {t:'School details and bell times',d:'Days, periods, breaks and lunch',done:!!P(),go:'setup'},
 {t:'Subjects',d:'Paste from Excel or add one by one',done:subjectIds().length>0,go:'setup'},
 {t:'Classes and sections',d:'With number of students',done:classIds().length>0,go:'setup'},
 {t:'Rooms, labs and grounds (optional)',d:'So Slotify can check space',done:roomIds().length>0,go:'setup'},
 {t:'Teachers with School IDs',d:'Each gets an ID like TCH-0231 and a PIN',done:ppl.some(p=>p.role==='teacher'),go:'people'},
 {t:'Put in the yearly timetable',d:'Type it in, or paste it from Excel',done:any,go:'timetable'},
 {t:'Publish it',d:'Teachers and students see only the published version',done:!!S.d.meta?.version,go:'timetable'},
 {t:'Students with School IDs',d:'Each gets an ID like STU-2026-0451 and a PIN',done:ppl.some(p=>p.role==='student'),go:'people'},
 {t:'Hand out PIN slips',d:'Print them from People & PINs',done:ppl.some(p=>p.role!=='admin'&&p.last_login),go:'people'}]}

function aToday(){
  const date=today();const steps=setupSteps();const done=steps.filter(s=>s.done).length;
  let o=`<div class="top"><div><p class="muted small">${h(niceDate(date,{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</p><h1>${h(S.d.schoolName||'Welcome to Slotify')}</h1></div></div>`;
  if(!S.me.has_recovery)o+=`<div class="banner amber">${ic('key')}<div><b>Make a backup code.</b> If you forget your School ID or PIN, it is the quick way back in. <div style="margin-top:6px"><button class="btn sm" data-a="backup-make">Make my backup code</button></div></div></div>`;
  if(done<steps.length)o+=`<section class="card col g3"><div><h2>Get your school ready</h2><p class="muted small">${done} of ${steps.length} done. Do these once at the start of the year.</p></div><div class="prog"><i style="width:${Math.round(done/steps.length*100)}%"></i></div><div class="steps">${steps.map((s,i)=>`<div class="step ${s.done?'done':''}"><span class="n">${s.done?ic('check','s'):i+1}</span><div class="grow"><b>${s.t}</b><div class="muted xs">${s.d}</div></div>${s.done?'':`<button class="btn sec sm" data-a="tab" data-k="${s.go}">Start</button>`}</div>`).join('')}</div></section>`;
  if(!P())return o;
  const di=dayIdx(date);const cn=coverNeeds(date);const reqs=S.d.requests.filter(r=>r.status==='pending');const ev=eventsOn(date);const chg=changedClasses();const m=S.d.meta||{};
  o+=`<div class="grid2"><section class="card col g3"><div class="row between"><h2>Away today</h2>${ic('swap')}</div>`;
  if(di<0)o+=`<p class="muted">No school today.</p>`;
  else if(closedOn(date))o+=`<p class="muted">School closed: ${h(closedOn(date).title)}</p>`;
  else{const ids=Object.keys(cn.away);o+=ids.length?`<div class="col">${ids.map(t=>`<div class="row between"><span><b>${h(tName(t))}</b> <span class="muted small">${h(cn.away[t].why)} · ${PARTS[cn.away[t].part]}</span></span>${cn.away[t].pending?'<span class="badge amber">Not approved</span>':''}</div>`).join('')}</div><p class="small">${cn.need?`<b>${cn.done} of ${cn.need}</b> periods covered.`:'No periods to cover.'}</p>`:`<p class="muted">Everyone is in today.</p>`;
    o+=`<div class="row wrap"><button class="btn ${cn.need>cn.done?'':'sec'}" data-a="tab" data-k="cover">Open cover plan</button><button class="btn sec" data-a="away-open">Mark someone away</button></div>`}
  o+=`</section><section class="card col g3"><div class="row between"><h2>Waiting for you</h2>${ic('inbox')}</div>${reqs.length?`<p><span class="stat">${reqs.length}</span> <span class="muted">${reqs.length===1?'request':'requests'} from teachers</span></p><div class="row"><button class="btn sec" data-a="tab" data-k="requests">See requests</button></div>`:'<p class="muted">Nothing waiting.</p>'}</section>`;
  o+=`<section class="card col g3"><div class="row between"><h2>Timetable</h2>${ic('grid')}</div>${m.version?`<p>Version ${m.version} is live — published ${h(niceTime(m.at))}${m.by?' by '+h(m.by):''}.</p>`:'<p class="muted">Not published yet. Teachers and students see nothing until you publish.</p>'}${chg.length?`<p class="small"><span class="badge amber">${plural(chg.length,'class','classes')} changed</span> — not published yet.</p>`:''}<div class="row"><button class="btn sec" data-a="tab" data-k="timetable">Open timetable</button></div></section>`;
  o+=`<section class="card col g3"><div class="row between"><h2>Today's calendar</h2>${ic('cal')}</div>${ev.length?ev.map(e=>`<div><span class="badge">${h(KINDS[e.kind]||e.kind)}</span> <b>${h(e.title)}</b>${(e.classes||[]).length?` <span class="muted small">${h(e.classes.map(cName).join(', '))}</span>`:''}</div>`).join(''):'<p class="muted">Nothing special today.</p>'}<div class="row"><button class="btn sec" data-a="tab" data-k="calendar">Open calendar</button></div></section></div>`;
  return o;
}

/* ----- timetable ----- */
function aTimetable(){
  if(!P())return needSetup('First add your school details and bell times, so Slotify knows your days and periods.');
  if(!classIds().length)return needSetup('Add your classes first, then come back to put in the timetable.');
  if(!S.ui.cls||!S.d.classes[S.ui.cls])S.ui.cls=classIds()[0];
  if(!S.ui.tch||!T(S.ui.tch))S.ui.tch=teacherIds()[0]||null;
  if(S.ui.freeDay==null||S.ui.freeDay>=days().length)S.ui.freeDay=Math.max(0,dayIdx(today()));
  const chg=changedClasses();const iss=issues('draft');const errs=iss.filter(i=>i.lvl==='err'),warns=iss.filter(i=>i.lvl==='warn');const m=S.d.meta||{};
  let o=`<div class="top"><div><h1>Timetable</h1><p class="muted small">${m.version?`Live: version ${m.version}, published ${h(niceTime(m.at))}${m.by?' by '+h(m.by):''}.`:'Nothing published yet.'} ${chg.length?`<b>${plural(chg.length,'class','classes')}</b> changed in the draft.`:''}</p></div>
  <div class="row wrap"><button class="btn sec" data-a="imp-open">${ic('paste')}Paste from Excel</button><button class="btn sec" data-a="ver-open">${ic('history')}Versions</button><button class="btn" data-a="pub-open">${ic('send')}Publish${chg.length?` (${chg.length})`:''}</button></div></div>`;
  o+=`<div class="row wrap between">${seg('view',[['class','By class'],['teacher','By teacher'],['free',"Who's free"]],S.ui.view)}${seg('src',[['draft','Draft (you edit)'],['live','Live (everyone sees)']],S.ui.src)}</div>`;
  let body='';
  if(S.ui.view==='class'){
    body=`<div class="row wrap between"><label class="row small b">Class <select data-ch="cls" style="width:auto">${classIds().map(c=>opt(c,cName(c),c===S.ui.cls)).join('')}</select></label><span class="muted small">${S.ui.src==='draft'?'Tap a box to change it. Changes stay in the draft until you publish.':'This is what teachers and students see now. Switch to Draft to edit.'}</span></div>`;
    body+=`<div class="card flat scroll" style="padding:10px">${classGrid(S.ui.cls,S.ui.src,iss)}</div>`;
  }else if(S.ui.view==='teacher'){
    body=teacherIds().length?`<label class="row small b">Teacher <select data-ch="tch" style="width:auto">${teacherIds().map(t=>opt(t,tName(t)+' ('+t+')',t===S.ui.tch)).join('')}</select></label><div class="card flat scroll" style="padding:10px">${teacherGrid(S.ui.tch,S.ui.src)}</div><p class="muted small">${h(tName(S.ui.tch))} has ${plural(teacherWeekCount(S.ui.src,S.ui.tch),'period')} a week here.</p>`:`<div class="card"><div class="empty">Add teachers under People & PINs first.</div></div>`;
  }else{
    body=`<label class="row small b">Day <select data-ch="freeday" style="width:auto">${days().map((d,i)=>opt(i,DAYFULL[d],i===S.ui.freeDay)).join('')}</select></label><div class="card flat scroll" style="padding:10px">${freeGrid(S.ui.freeDay,S.ui.src)}</div>`;
  }
  const panel=S.ui.src==='draft'?`<aside class="card col g3"><div class="row between"><h2>Checks</h2>${errs.length?`<span class="badge red">${errs.length} to fix</span>`:'<span class="badge green">No clashes</span>'}</div><p class="muted xs">Slotify checks teacher double-booking, room and lab space, sports after lunch, daily limits and periods in a row.</p>${iss.length?`<div class="col">${[...errs,...warns].slice(0,60).map(i=>`<button class="issue" data-a="goissue" data-c="${h(i.cid)}" data-k="${h(i.k)}"><span class="dot ${i.lvl}" style="width:10px;height:10px;border-radius:50%;flex:none;margin-top:5px;display:inline-block"></span><span><b>${h(cName(i.cid))} · ${h(days()[+i.k.split('-')[0]]||'')} P${h(i.k.split('-')[1])}</b><br>${h(i.msg)}</span></button>`).join('')}${iss.length>60?`<p class="muted xs">…and ${iss.length-60} more.</p>`:''}</div>`:'<p class="muted small">Nothing to fix.</p>'}</aside>`:'';
  return o+(panel?`<div class="split"><div class="col g3">${body}</div>${panel}</div>`:body);
}
function gridHead(){return `<thead><tr><th class="pt">Period</th>${days().map(d=>`<th>${h(d)}</th>`).join('')}</tr></thead>`}
function brkRow(n){const b=(P().breaks||[]).find(x=>+x.after===n);return b?`<tr class="brk"><td></td><td colspan="${days().length}">${h(b.label)} · ${h(b.start)}–${h(b.end)}</td></tr>`:''}
function classGrid(cid,src,iss){
  const cells=cellsOf(src,cid);const ed=src==='draft'&&S.me.role==='admin'&&!S.ui.as;const byK={};
  for(const i of iss||[])if(i.cid===cid){if(!byK[i.k]||i.lvl==='err')byK[i.k]=i.lvl}
  let o=`<table class="tt">${gridHead()}<tbody>`;
  periods().forEach((pp,ix)=>{const n=ix+1;o+=`<tr><th class="pt"><b>P${n}</b>${h(pp.start)}</th>`;
    for(let di=0;di<days().length;di++){const k=di+'-'+n;
      if(n>nPeriods(di)){o+=`<td><div class="cell off" aria-label="No period"></div></td>`;continue}
      const c=cells[k];const full=c&&(c.s||c.t);const lbl=full?`${days()[di]} period ${n}: ${sName(c.s)}, ${tName(c.t)}`:`${days()[di]} period ${n}: empty`;
      o+=`<td><button class="cell ${full?'full '+subjColor(c.s):''} ${ed?'':'ro'}" ${ed?`data-a="cell" data-k="${k}"`:'tabindex="-1"'} aria-label="${h(lbl)}">${byK[k]&&ed?`<span class="dot ${byK[k]}"></span>`:''}${full?`<span class="s">${h(sShort(c.s)||'—')}</span><span class="t">${h(c.t?tName(c.t):'No teacher')}</span>${c.r?`<span class="r">${h(rName(c.r))}</span>`:''}`:`<span class="muted xs">${ed?'+ Add':''}</span>`}</button></td>`}
    o+=`</tr>`+brkRow(n)});
  return o+`</tbody></table>`;
}
function teacherGrid(tid,src){
  let o=`<table class="tt">${gridHead()}<tbody>`;
  periods().forEach((pp,ix)=>{const n=ix+1;o+=`<tr><th class="pt"><b>P${n}</b>${h(pp.start)}</th>`;
    for(let di=0;di<days().length;di++){if(n>nPeriods(di)){o+=`<td><div class="cell off"></div></td>`;continue}
      const x=teacherDay(src,tid,di).filter(y=>y.p===n);
      o+=`<td><div class="cell ro ${x.length?'full '+subjColor(x[0].s):''}">${x.length?`<span class="s">${h(x.map(y=>cName(y.cid)).join(' + '))}</span><span class="t">${h(sShort(x[0].s))}</span>${x[0].r?`<span class="r">${h(rName(x[0].r))}</span>`:''}${x.length>1?'<span class="r b" style="color:var(--red)">Clash!</span>':''}`:'<span class="free xs">Free</span>'}</div></td>`}
    o+=`</tr>`+brkRow(n)});
  return o+`</tbody></table>`;
}
function freeGrid(di,src){const n=nPeriods(di);if(!teacherIds().length)return '<p class="muted">Add teachers first.</p>';
  let o=`<table class="tbl"><thead><tr><th>Teacher</th>${Array.from({length:n},(_,i)=>`<th>P${i+1}</th>`).join('')}<th>Total</th></tr></thead><tbody>`;
  for(const tid of teacherIds()){const list=teacherDay(src,tid,di);o+=`<tr><td><b>${h(tName(tid))}</b></td>${Array.from({length:n},(_,i)=>{const x=list.filter(y=>y.p===i+1);return `<td>${x.length?h(x.map(y=>cName(y.cid)).join('+')):'<span class="free">Free</span>'}</td>`}).join('')}<td>${list.length}</td></tr>`}
  return o+`</tbody></table>`}
function openCell(cid,k,vals){
  const base=cellsOf('draft',cid)[k]||{};const v=vals||{s:base.s||'',t:base.t||'',r:base.r||''};S.cellEdit={cid,k,...v};
  const di=+k.split('-')[0],p=+k.split('-')[1];const bm=busyMap('draft')[k]||{t:{},r:{}};
  const busyT=t=>(bm.t[t]||[]).filter(c=>c!==cid),busyR=r=>(bm.r[r]||[]).filter(c=>c!==cid);
  const teach=teacherIds().filter(t=>v.s&&(T(t).subjects||[]).includes(v.s)),others=teacherIds().filter(t=>!teach.includes(t));
  const tOpt=t=>{const b=busyT(t);const n=teacherDay('draft',t,di).filter(x=>x.cid!==cid||x.p!==p).length;return opt(t,`${tName(t)} (${t}) — ${b.length?'busy in '+b.map(cName).join(', '):'free'} · ${n} that day`,v.t===t)};
  const str=+S.d.classes[cid]?.strength||0;const next=p+1<=nPeriods(di);
  modal(`${cName(cid)} · ${DAYFULL[days()[di]]} · Period ${p}`,`
   <label class="f">Subject<select name="s" data-ch="cell-re">${opt('','— Empty —',!v.s)}${subjectIds().map(s=>opt(s,sName(s),v.s===s)).join('')}</select></label>
   <label class="f">Teacher<span class="hint">Busy teachers are marked. Picking one shows as a clash.</span><select name="t" data-ch="cell-re">${opt('','— No teacher —',!v.t)}${teach.length?`<optgroup label="Teaches ${h(sName(v.s))}">${teach.map(tOpt).join('')}</optgroup><optgroup label="Other teachers">${others.map(tOpt).join('')}</optgroup>`:others.map(tOpt).join('')}</select></label>
   <label class="f">Room<span class="hint">${str?`${h(cName(cid))} has ${str} students.`:'Add the number of students to the class to check space.'}</span><select name="r">${opt('','— Usual classroom —',!v.r)}${roomIds().map(r=>{const R=S.d.rooms[r];const b=busyR(r);return opt(r,`${R.name}${R.capacity?' · holds '+R.capacity:''}${b.length?' — booked by '+b.map(cName).join(', '):''}`,v.r===r)}).join('')}</select></label>
   ${next?`<label class="check"><input type="checkbox" name="dbl"> Also put this in period ${p+1} (double period, e.g. lab)</label>`:''}`,
   `${base.s||base.t?'<button class="btn danger sec" data-a="cell-clear">Clear</button>':''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="cell-save">Save to draft</button>`);
}
async function saveCells(cid,patch){
  const cells=clone(cellsOf('draft',cid));for(const k in patch){if(patch[k])cells[k]=patch[k];else delete cells[k]}
  S.d.draft[cid]=cells;render();
  return (await call('slotify_save_cells',{p_class:cid,p_cells:patch})).ok;
}
function pubOpen(){
  const chg=changedClasses();const iss=issues('draft');const e=iss.filter(i=>i.lvl==='err').length,w=iss.length-e;
  modal('Publish the timetable',`<p>${chg.length?`<b>${plural(chg.length,'class','classes')}</b> changed: ${h(chg.map(cName).join(', '))}.`:'No changes since the last version. You can still publish again.'}</p>
  ${e?`<div class="banner red">${ic('alert')}<div><b>${plural(e,'clash','clashes')} still in the draft.</b> Someone would be in two places at once.</div></div>`:`<div class="banner green">${ic('check')}<div>No clashes.</div></div>`}
  ${w?`<p class="muted small">${plural(w,'warning')} (not blocking).</p>`:''}
  <label class="f">Note for staff (optional)<input type="text" name="note" maxlength="140" placeholder="e.g. New timetable from Monday"></label>
  ${e?'<label class="check"><input type="checkbox" name="force"> Publish anyway — I will fix the clashes later</label>':''}
  <p class="muted xs">Publishing replaces what every teacher and student sees. The old version is kept under Versions.</p>`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="pub-go">${ic('send')}Publish now</button>`);
}
async function pubGo(btn){
  if(issues('draft').some(i=>i.lvl==='err')&&!fv('force')){toast('Fix the clashes, or tick "Publish anyway".','err');return}
  btn.disabled=true;btn.textContent='Publishing…';
  const r=await call('slotify_publish',{p_note:fv('note')});closeModal();
  if(r.ok)toast(`Version ${r.data} is live for everyone.`);
}
function verOpen(){
  const vs=S.d.versions;
  modal('Versions',vs.length?`<p class="muted small">Every publish is kept. Copy an old version into the draft to look at it or bring it back; then publish again.</p><div class="col">${vs.map(v=>`<div class="item"><div class="grow"><b>Version ${v.version}</b>${v.version===S.d.meta?.version?' <span class="badge green">Live</span>':''}<div class="muted small">${h(niceTime(v.at))} · ${h(v.by||'')}${v.note?' · '+h(v.note):''}</div></div>${v.saved?`<button class="btn sec sm" data-a="ver-restore" data-v="${v.version}">Copy into draft</button>`:'<span class="muted xs">Too old to restore</span>'}</div>`).join('')}</div>`:'<p class="muted">Nothing published yet.</p>','<button class="btn sec" data-a="close">Close</button>');
}
function impOpen(res){
  modal('Paste the timetable from Excel',`<p class="small">Copy rows from Excel or Google Sheets and paste below. One row per period, in this order:</p>
  <p class="small b">Class · Day · Period · Subject · Teacher ID or name · Room (optional)</p>
  <p class="muted xs">Example: <code>7-C, Mon, 1, Maths, TCH-0231, Room 12</code>. Rows go into the draft only; nothing changes for others until you publish.</p>
  <textarea name="txt" placeholder="7-C	Mon	1	Maths	TCH-0231">${h(res?.txt||'')}</textarea>
  ${res?`<div class="banner ${res.bad.length?'amber':'green'}">${ic(res.bad.length?'alert':'check')}<div><b>${plural(res.okRows,'row')} ready</b> for ${plural(Object.keys(res.cells).length,'class','classes')}.${res.bad.length?` ${plural(res.bad.length,'problem')}:<ul class="small" style="margin:4px 0 0;padding-left:18px">${res.bad.slice(0,12).map(b=>`<li>${h(b)}</li>`).join('')}</ul>`:''}</div></div>`:''}`,
  `<button class="btn sec" data-a="close">Cancel</button><button class="btn sec" data-a="imp-check">Check rows</button>${res&&res.okRows?`<button class="btn" data-a="imp-apply">Put ${plural(res.okRows,'row')} into draft</button>`:''}`,{wide:true});
}
function impParse(txt){const res={txt,cells:{},bad:[],okRows:0};
  splitRows(txt).forEach((r,i)=>{if(i===0&&/class/i.test(r[0]))return;const [c,d,p,s,t,rm]=r;const ln=`Row ${i+1}`;
    const cid=findClass(c),di=findDay(d),pp=parseInt(p,10);
    if(!cid){res.bad.push(`${ln}: class "${c||''}" is not in your class list`);return}
    if(di<0){res.bad.push(`${ln}: day "${d||''}" is not a school day`);return}
    if(!(pp>=1&&pp<=nPeriods(di))){res.bad.push(`${ln}: period "${p||''}" doesn't exist on ${days()[di]}`);return}
    const sid=findSubj(s),tid=findTeacher(t),rid=findRoom(rm);
    if(s&&!sid)res.bad.push(`${ln}: subject "${s}" not found — add it under School setup`);
    if(t&&!tid)res.bad.push(`${ln}: teacher "${t}" not found`);
    if(rm&&!rid)res.bad.push(`${ln}: room "${rm}" not found`);
    if(!sid&&!tid)return;
    (res.cells[cid]||(res.cells[cid]={}))[di+'-'+pp]={s:sid||'',t:tid||'',r:rid||''};res.okRows++});
  return res}

/* ----- cover plan ----- */
function aCover(){
  if(!P())return needSetup('Add your school details first.');
  const date=S.ui.date;const di=dayIdx(date);
  let o=`<div class="top"><div><h1>Cover plan</h1><p class="muted small">Who is away, which periods need a teacher, and who is free to take them. Teachers see cover duties on their phone; students see the substitute's name.</p></div><button class="btn" data-a="away-open">${ic('plus')}Mark someone away</button></div>`;
  o+=dateBar('date',date);
  if(!S.d.meta?.version)o+=`<div class="banner amber">${ic('alert')}<div>Cover plans use the <b>published</b> timetable. Publish it first.</div></div>`;
  if(di<0)return o+`<div class="card"><div class="empty">No school on ${h(DAYFULL[DAYN[parseISO(date).getDay()]])}.</div></div>`;
  const cl=closedOn(date);if(cl)return o+`<div class="card"><div class="empty">School closed: ${h(cl.title)}</div></div>`;
  const cn=coverNeeds(date);const ev=eventsOn(date).filter(e=>e.kind!=='duty');
  if(ev.length)o+=`<div class="banner">${ic('cal')}<div>${ev.map(e=>`<b>${h(e.title)}</b>${(e.classes||[]).length?' — '+h(e.classes.map(cName).join(', '))+' out':''}`).join('<br>')}</div></div>`;
  const ids=Object.keys(cn.away);
  if(!ids.length)return o+`<div class="card"><div class="empty">${ic('check')}<p><b>Everyone is in.</b> Nothing to cover on ${h(niceDate(date))}.</p></div></div>`;
  o+=`<div class="row wrap between"><p><b>${cn.done} of ${cn.need}</b> periods covered.</p>${cn.need>cn.done?`<button class="btn sec" data-a="cover-auto">Fill the rest with the fairest choice</button>`:''}</div>`;
  for(const tid of ids){const info=cn.away[tid];const rows=cn.list.filter(x=>x.tid===tid);
    o+=`<section class="away"><header><div><b>${h(tName(tid))}</b> <span class="muted small">${h(info.why)} · ${PARTS[info.part]}</span> ${info.pending?'<span class="badge amber">Not approved yet</span>':''}</div><div class="row">${info.pending?`<button class="btn sm" data-a="req-approve" data-r="${h(info.rid)}">Approve</button>`:''}${info.id?`<button class="btn ghost sm" data-a="away-del" data-k="${h(info.id)}">Remove</button>`:''}</div></header>`;
    if(!rows.length)o+=`<div class="prow"><span class="muted small">No periods that day.</span></div>`;
    for(const x of rows){const pp=periods()[x.p-1]||{};
      o+=`<div class="prow"><div><b>P${x.p}</b> <span class="muted small">${h(pp.start||'')}</span></div><div><b>${h(cName(x.cid))}</b> · ${h(sName(x.s))}${x.r?` · ${h(rName(x.r))}`:''}</div><div>`;
      if(x.out)o+=`<span class="badge grey">Class out: ${h(x.out.title)}</span>`;
      else if(info.pending)o+=`<span class="muted small">Approve first</span>`;
      else{const cand=candidates(date,x.cid,x.p,x.s);const cur=x.cover;
        o+=`<select data-ch="cover" data-id="${h(x.id)}" aria-label="Cover for ${h(cName(x.cid))} period ${x.p}">${opt('',cur?'— Remove cover —':'— Choose who covers —',!cur)}${opt('self','Self-study (no teacher)',cur&&cur.self)}${cur&&cur.sub&&!cand.find(c=>c.tid===cur.sub)?opt(cur.sub,tName(cur.sub),true):''}${cand.map((c,i)=>opt(c.tid,`${i<3?'★ ':''}${tName(c.tid)} — ${c.why.join(', ')}`,cur&&cur.sub===c.tid)).join('')}</select>${!cur&&!cand.length?'<div class="muted xs">Nobody is free this period.</div>':''}`}
      o+=`</div></div>`}
    o+=`</section>`}
  return o;
}
function awayOpen(){
  if(!teacherIds().length){toast('Add teachers first, under People & PINs.','err');return}
  modal('Mark someone away',`<label class="f">Teacher<select name="t">${teacherIds().map(t=>opt(t,tName(t)+' ('+t+')')).join('')}</select></label>
  <div class="fgrid"><label class="f">From<input type="date" name="from" value="${h(S.ui.tab==='cover'?S.ui.date:today())}"></label><label class="f">To<span class="hint">Leave empty for one day</span><input type="date" name="to" value=""></label></div>
  <div class="fgrid"><label class="f">Part of day<select name="part">${Object.entries(PARTS).map(([k,l])=>opt(k,l)).join('')}</select></label>
  <label class="f">Why<span class="hint">Staff see this word</span><select name="why">${['Leave','Sick','Government duty','Training','Exam duty','Personal','Other'].map(w=>opt(w,w)).join('')}</select></label></div>`,
  `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="away-save">Save</button>`);
}

/* ----- calendar ----- */
function calList(admin){
  const from=addDays(today(),-7);const evs=Object.entries(S.d.calendar).map(([id,e])=>({id,...e})).filter(e=>(e.to||e.from)>=from).sort((a,b)=>a.from.localeCompare(b.from));
  if(!evs.length)return `<div class="card"><div class="empty">${ic('cal')}<p>No holidays, exams or events yet.</p>${admin?'<button class="btn" data-a="ev-edit">Add the first one</button>':''}</div></div>`;
  let o='',mon='';
  for(const e of evs){const mo=parseISO(e.from).toLocaleDateString(undefined,{month:'long',year:'numeric'});if(mo!==mon){o+=`<h3 style="margin-top:8px">${h(mo)}</h3>`;mon=mo}
    const who=e.kind==='duty'?(e.teachers||[]).map(tName).join(', '):((e.classes||[]).length?e.classes.map(cName).join(', '):'Whole school');
    o+=`<div class="item"><div style="width:84px" class="small b">${h(niceDate(e.from,{day:'numeric',month:'short'}))}${e.to&&e.to!==e.from?`<br><span class="muted">to ${h(niceDate(e.to,{day:'numeric',month:'short'}))}</span>`:''}</div><div class="grow"><span class="badge ${e.kind==='holiday'?'red':e.kind==='exam'?'amber':''}">${h(KINDS[e.kind]||e.kind)}</span> <b>${h(e.title)}</b><div class="muted small">${h(who)}${e.note?' · '+h(e.note):''}</div></div>${admin?`<button class="btn ghost sm" data-a="ev-edit" data-k="${h(e.id)}">Edit</button>`:''}</div>`}
  return `<div class="col">${o}</div>`;
}
function aCalendar(){return `<div class="top"><div><h1>Calendar</h1><p class="muted small">Holidays, exams, trips, parent meetings and outside duties. No cover is needed when a class is out, and teachers on outside duty count as away.</p></div><button class="btn" data-a="ev-edit">${ic('plus')}Add</button></div>${calList(true)}`}
function evOpen(id){const e=id?S.d.calendar[id]:{kind:'holiday',from:today(),classes:[],teachers:[]};if(!e)return;
  modal(id?'Edit calendar entry':'Add to calendar',`<label class="f">What<input type="text" name="title" maxlength="80" value="${h(e.title||'')}" placeholder="e.g. Diwali holiday, Unit test 2, Picnic"></label>
  <div class="fgrid"><label class="f">Type<select name="kind">${Object.entries(KINDS).map(([k,l])=>opt(k,l,e.kind===k)).join('')}</select></label><label class="f">From<input type="date" name="from" value="${h(e.from||'')}"></label><label class="f">To<input type="date" name="to" value="${h(e.to||'')}"></label></div>
  <fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">Which classes? <span class="muted">(none ticked = whole school)</span></legend><div class="row wrap">${classIds().map(c=>`<label class="check"><input type="checkbox" name="cls" value="${h(c)}" ${(e.classes||[]).includes(c)?'checked':''}>${h(cName(c))}</label>`).join('')||'<span class="muted small">No classes yet</span>'}</div></fieldset>
  <fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">Teachers on duty <span class="muted">(for "Outside duty" — they count as away)</span></legend><div class="row wrap">${teacherIds().map(t=>`<label class="check"><input type="checkbox" name="tch" value="${h(t)}" ${(e.teachers||[]).includes(t)?'checked':''}>${h(tName(t))}</label>`).join('')||'<span class="muted small">No teachers yet</span>'}</div></fieldset>
  <label class="f">Note (optional)<input type="text" name="note" maxlength="140" value="${h(e.note||'')}"></label><input type="hidden" name="id" value="${h(id||'')}">`,
  `${id?'<button class="btn danger sec" data-a="ev-del">Delete</button>':''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="ev-save">Save</button>`);
}

/* ----- requests ----- */
const RTYPE={leave:'Leave',today:'Not coming today',problem:'Timetable problem'};
function reqCard(r,admin){
  const when=r.type==='problem'?'':`${h(niceDate(r.from))}${r.to&&r.to!==r.from?' – '+h(niceDate(r.to)):''} · ${PARTS[r.part||'full']}`;
  const st={pending:'<span class="badge amber">Waiting</span>',approved:'<span class="badge green">Approved</span>',declined:'<span class="badge red">Declined</span>',resolved:'<span class="badge green">Sorted</span>'}[r.status]||'';
  return `<div class="item ${r.status!=='pending'&&admin?'dim':''}"><div class="grow col" style="gap:2px"><div><b>${h(RTYPE[r.type]||r.type)}</b> ${st}</div>${admin?`<div class="small">${h(tName(r.tid))}</div>`:''}${when?`<div class="small">${when}</div>`:''}${r.reason?`<div class="small muted">“${h(r.reason)}”</div>`:''}${r.reply?`<div class="small"><b>School:</b> ${h(r.reply)}</div>`:''}<div class="muted xs">Sent ${h(niceTime(r.at))}</div></div>
  ${admin&&r.status==='pending'?`<div class="row wrap">${r.type==='problem'?`<button class="btn sm" data-a="req-resolve" data-r="${h(r.id)}">Mark sorted</button>`:`<button class="btn sm" data-a="req-approve" data-r="${h(r.id)}">Approve</button><button class="btn sec sm" data-a="req-decline" data-r="${h(r.id)}">Decline</button>`}</div>`:''}</div>`}
function aRequests(){const all=reqList();const pend=all.filter(r=>r.status==='pending'),done=all.filter(r=>r.status!=='pending').slice(0,40);
  return `<div class="top"><div><h1>Requests</h1><p class="muted small">Leave, "not coming today" and timetable problems sent by teachers from their phones. Approving leave marks them away, so they show in the cover plan.</p></div></div>
  <h2>Waiting (${pend.length})</h2>${pend.length?`<div class="col">${pend.map(r=>reqCard(r,true)).join('')}</div>`:'<p class="muted">Nothing waiting.</p>'}
  ${done.length?`<h2>Earlier</h2><div class="col">${done.map(r=>reqCard(r,true)).join('')}</div>`:''}`}

/* ----- notices ----- */
const AUD={all:'Everyone',staff:'Staff only',students:'Students only'};
function noticeList(admin){const ns=S.d.notices;
  if(!ns.length)return `<div class="card"><div class="empty">${ic('bell')}<p>No notices yet.</p></div></div>`;
  return `<div class="col">${ns.map(n=>`<article class="notice ${n.pin?'pin':''}"><div class="row between"><b>${n.pin?'📌 ':''}${h(n.title)}</b>${admin?`<span class="row"><span class="badge grey">${h(AUD[n.audience]||'')}</span><button class="btn ghost sm" data-a="notice-del" data-k="${h(n.id)}" aria-label="Delete notice">${ic('trash','s')}</button></span>`:''}</div><div class="muted xs">${h(n.by)} · ${h(niceTime(n.at))}</div>${n.body?`<div class="body small">${h(n.body)}</div>`:''}</article>`).join('')}</div>`}
function aNotices(){return `<div class="top"><div><h1>Notices</h1><p class="muted small">Short messages that show on phones. Choose who sees each one.</p></div><button class="btn" data-a="notice-new">${ic('plus')}New notice</button></div>${noticeList(true)}`}

/* ----- people & PINs ----- */
const ROLEL={teacher:'Teachers',student:'Students',admin:'Admins'};
function aPeople(){const role=S.ui.ptab;const q=norm(S.ui.pq||'');const ids=people(role).filter(id=>!q||norm(id).includes(q)||norm(S.d.people[id].name).includes(q));
  const loc=p=>p.locked?'<span class="badge red">Locked</span>':p.last_login?`<span class="badge green">Signed in</span>`:'<span class="badge grey">Not yet</span>';
  let rows='';
  for(const id of ids){const p=S.d.people[id];
    const info=role==='student'?h(cName(p.class_id)):role==='teacher'?h((p.subjects||[]).map(sShort).join(', ')):'';
    rows+=`<tr${p.active?'':' style="opacity:.55"'}><td class="b">${h(id)}</td><td>${h(p.name)}</td>${role!=='admin'?`<td class="small">${info}</td>`:''}${role==='teacher'?`<td>${teacherWeekCount('live',id)}</td>`:''}<td>${p.active?loc(p):'<span class="badge grey">Switched off</span>'}</td><td style="text-align:right;white-space:nowrap">${role!=='admin'?`<button class="btn ghost sm" data-a="preview-as" data-k="${h(id)}">${ic('eye','s')}Their view</button>`:''}<button class="btn ghost sm" data-a="pin-reset" data-k="${h(id)}">New PIN</button><button class="btn ghost sm" data-a="person-edit" data-k="${h(id)}">Edit</button></td></tr>`}
  const head=role==='student'?['School ID','Name','Class','Status']:role==='teacher'?['School ID','Name','Subjects','Periods / week','Status']:['School ID','Name','Status'];
  return `<div class="top"><div><h1>People & PINs</h1><p class="muted small">Everyone signs in with their School ID and a PIN. Slotify makes a 6-digit PIN for each new person — print the slips and hand them out. On first sign-in, each person picks their own PIN.</p></div></div>
  <div class="row wrap between"><div class="tabsline">${Object.entries(ROLEL).map(([k,l])=>`<button class="chip ${role===k?'on':''}" data-a="ptab" data-k="${k}">${l} (${people(k).length})</button>`).join('')}</div>
  <div class="row wrap"><button class="btn sec" data-a="people-paste">${ic('paste')}Paste from Excel</button><button class="btn" data-a="person-edit">${ic('plus')}Add ${role==='student'?'student':role==='teacher'?'teacher':'admin'}</button></div></div>
  <label class="row small b" style="max-width:420px">Find <input type="text" id="pq" value="${h(S.ui.pq||'')}" placeholder="Name or School ID — e.g. someone who forgot their ID" autocomplete="off"></label>
  ${role==='student'&&!classIds().length?`<div class="banner amber">${ic('alert')}<div>Add classes under School setup first, so each student can be put in a class.</div></div>`:''}
  ${ids.length?`<div class="card flat scroll"><table class="tbl"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`:`<div class="card"><div class="empty">${ic('users')}<p>${q?'Nobody matches that search.':`No ${ROLEL[role].toLowerCase()} yet.`}</p></div></div>`}
  <p class="muted xs">Forgot PIN or locked out? Press "New PIN" and give them the new slip. Their old PIN stops working at once.</p>`}
function personOpen(id){const p=id?S.d.people[id]:{role:S.ui.ptab,subjects:[],active:true};if(id&&!p)return;const role=p.role;
  const hint={teacher:'TCH-0231',student:'STU-2026-0451',admin:'ADM-0002'}[role];
  modal(`${id?'Edit':'Add'} ${role}`,`<div class="fgrid"><label class="f">School ID<span class="hint">Letters, numbers and - only</span><input type="text" name="id" maxlength="40" value="${h(id||'')}" ${id?'readonly':''} placeholder="${hint}" autocapitalize="characters"></label><label class="f">Name<input type="text" name="name" maxlength="80" value="${h(p.name||'')}"></label></div>
  ${role==='student'?`<label class="f">Class<select name="class_id">${opt('','—',!p.class_id)}${classIds().map(c=>opt(c,cName(c),p.class_id===c)).join('')}</select></label>`:''}
  ${role==='teacher'?`<fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">Subjects they teach</legend><div class="row wrap">${subjectIds().map(s=>`<label class="check"><input type="checkbox" name="subs" value="${h(s)}" ${(p.subjects||[]).includes(s)?'checked':''}>${h(sName(s))}</label>`).join('')||'<span class="muted small">Add subjects under School setup first</span>'}</div></fieldset><label class="f">Most periods a day (optional)<input type="number" name="max" min="0" max="14" value="${h(p.maxPerDay||'')}"></label>`:''}
  ${id?`<label class="check"><input type="checkbox" name="active" ${p.active?'checked':''}> Can sign in (untick when someone leaves the school)</label>`:'<p class="muted small">A 6-digit PIN is made when you save. You can print it as a slip.</p>'}
  <input type="hidden" name="role" value="${h(role)}"><input type="hidden" name="old" value="${h(id||'')}">`,
  `${id&&id!==S.me.id?'<button class="btn danger sec" data-a="person-del">Delete</button>':''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="person-save">Save</button>`);
}
const PPASTE={teacher:{cols:'School ID · Name · Subjects (separate with ;) · Most periods a day',ex:'TCH-0231, Ms. Rajni Sharma, Maths; Science, 6'},
  student:{cols:'School ID · Name · Class',ex:'STU-2026-0451, Aarav Patil, 7-C'},admin:{cols:'School ID · Name',ex:'ADM-0002, Mr. Dinesh Bhosale'}};
function peoplePasteOpen(){const r=S.ui.ptab;const c=PPASTE[r];
  modal(`Paste ${ROLEL[r].toLowerCase()} from Excel`,`<p class="small">Copy the rows from Excel or Google Sheets and paste them here. Columns in this order:</p><p class="small b">${c.cols}</p><p class="muted xs">Example: <code>${h(c.ex)}</code>. People already in the list are updated and keep their PIN. New people get a PIN slip.</p><textarea name="txt"></textarea>`,
  `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="people-import">Add these</button>`,{wide:true})}
function pinSlips(list){
  S.slips=list;
  const school=S.d.schoolName||'Slotify';const url=location.origin+location.pathname;
  document.getElementById('print').innerHTML=list.map(x=>`<div class="slip"><div>${h(school)} · Slotify</div><b>${h(x.name)}</b>${x.class_id?` · ${h(cName(x.class_id))}`:''}<div>Website: ${h(url)}</div><div>School ID: <b>${h(x.id)}</b></div><div>First PIN: <span class="pin">${h(x.pin)}</span></div><div style="font-size:12px">Sign in, then choose your own PIN. Keep it secret.</div></div>`).join('');
  modal(`PIN slips (${list.length})`,`<div class="banner amber">${ic('alert')}<div><b>Write these down or print them now.</b> For safety, PINs are shown only once. If one is lost, press "New PIN".</div></div>
  <div class="scroll"><table class="tbl"><thead><tr><th>School ID</th><th>Name</th><th>First PIN</th></tr></thead><tbody>${list.map(x=>`<tr><td class="b">${h(x.id)}</td><td>${h(x.name)}</td><td class="pinbox">${h(x.pin)}</td></tr>`).join('')}</tbody></table></div>`,
  `<button class="btn sec" data-a="slips-copy">Copy for Excel</button><button class="btn sec" data-a="slips-print">${ic('print')}Print slips</button><button class="btn" data-a="close">Done</button>`,{wide:true,nofocus:true});
}

/* ----- setup ----- */
const SUBK={theory:'Classroom',lab:'Needs a lab',sports:'Sports / ground',activity:'Activity'};
const ROOMK={class:'Classroom',lab:'Lab',ground:'Ground / court',hall:'Hall',other:'Other'};
function aSetup(){const p=P();
  let o=`<div class="top"><div><h1>School setup</h1><p class="muted small">Do this once a year. Teachers and students are under People & PINs.</p></div></div>`;
  o+=`<section class="card col g3"><div class="row between wrap"><div><h2>School and bell times</h2><p class="muted small">${p?`${h(p.days.join(', '))} · ${plural(p.periods.length,'period')} from ${h(p.periods[0]?.start)} to ${h(p.periods[p.periods.length-1]?.end)}${p.satPeriods&&p.days.includes('Sat')?` · Saturday ${p.satPeriods}`:''}`:'Not set yet'}</p></div><button class="btn ${p?'sec':''}" data-a="prof-open">${p?'Edit':'Set up'}</button></div>
   ${p?`<div class="row wrap">${p.periods.map((x,i)=>`<span class="badge grey">P${i+1} ${h(x.start)}</span>${(p.breaks||[]).filter(b=>+b.after===i+1).map(b=>`<span class="badge amber">${h(b.label)} ${h(b.start)}</span>`).join('')}`).join('')}</div><p class="muted xs">Rules: ${p.noSportsAfterLunch?'no sports after lunch':'sports any time'} · max ${h(p.maxPerDay||'–')} periods a day per teacher · max ${h(p.maxInRow||'–')} in a row</p>`:''}</section>`;
  const sec=(e,title,hint,head,rows,n)=>`<section class="card col g3"><div class="row between wrap"><div><h2>${title} <span class="muted">(${n})</span></h2><p class="muted small">${hint}</p></div><div class="row wrap"><button class="btn sec sm" data-a="ent-paste" data-e="${e}">${ic('paste','s')}Paste from Excel</button><button class="btn sm" data-a="ent-edit" data-e="${e}">${ic('plus','s')}Add</button></div></div>${n?`<div class="scroll"><table class="tbl"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`:''}</section>`;
  o+=sec('subjects','Subjects','Mark subjects that need a lab or the ground, so Slotify can check rooms and the after-lunch sports rule.',['Subject','Short','Type'],subjectIds().map(s=>{const x=SUB(s);return `<tr><td><span class="badge ${subjColor(s)}">${h(x.name)}</span></td><td>${h(x.short||'')}</td><td>${h(SUBK[x.kind]||'')}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="subjects" data-k="${h(s)}">Edit</button></td></tr>`}).join(''),subjectIds().length);
  o+=sec('classes','Classes','One row per section, with the number of students, so Slotify can check if a room or lab is big enough.',['Class','Students','Class teacher'],classIds().map(c=>{const x=S.d.classes[c];return `<tr><td class="b">${h(x.name)}</td><td>${h(x.strength||'')}</td><td>${h(x.ct?tName(x.ct):'')}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="classes" data-k="${h(c)}">Edit</button></td></tr>`}).join(''),classIds().length);
  o+=sec('rooms','Rooms, labs and grounds','Only add shared spaces you want checked — labs, computer room, ground, hall.',['Room','Type','Holds','Shared'],roomIds().map(r=>{const x=S.d.rooms[r];return `<tr><td class="b">${h(x.name)}</td><td>${h(ROOMK[x.type]||'')}</td><td>${h(x.capacity||'')}</td><td>${x.shared?'Several classes at once':''}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="rooms" data-k="${h(r)}">Edit</button></td></tr>`}).join(''),roomIds().length);
  o+=`<section class="card col g3"><h2>Backup</h2><p class="muted small">The free database plan has no automatic backups. Download a copy once a week and keep it safe. It contains names, so treat it like a school register.</p><div class="row wrap"><button class="btn sec" data-a="backup">${ic('down')}Download backup (.json)</button><button class="btn sec" data-a="csv">${ic('down')}Download live timetable (.csv)</button></div></section>`;
  return o;
}
function profOpen(){const p=P();const pr=(p&&p.params&&p.params.n)?p.params:{name:S.d.schoolName,days:['Mon','Tue','Wed','Thu','Fri','Sat'],n:8,start:'08:00',len:40,brkAfter:2,brkLen:15,lunchAfter:5,lunchLen:30,sat:4};
  modal('School and bell times',`<label class="f">School name<input type="text" name="name" maxlength="80" value="${h(p?.name||S.d.schoolName||'')}" placeholder="e.g. Sunrise Public School, Pune"></label>
  <fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">School days</legend><div class="row wrap">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<label class="check"><input type="checkbox" name="days" value="${d}" ${(p?.days||pr.days||[]).includes(d)?'checked':''}>${d}</label>`).join('')}</div></fieldset>
  <div class="fgrid"><label class="f">Periods a day<input type="number" name="n" min="1" max="14" value="${h(pr.n)}"></label><label class="f">First period starts<input type="time" name="start" value="${h(pr.start)}"></label><label class="f">Period length (min)<input type="number" name="len" min="10" max="120" value="${h(pr.len)}"></label><label class="f">Saturday periods<span class="hint">0 = same as other days</span><input type="number" name="sat" min="0" max="14" value="${h(pr.sat??0)}"></label></div>
  <div class="fgrid"><label class="f">Short break after period<span class="hint">0 = none</span><input type="number" name="brkAfter" min="0" max="14" value="${h(pr.brkAfter)}"></label><label class="f">Short break (min)<input type="number" name="brkLen" min="0" max="60" value="${h(pr.brkLen)}"></label><label class="f">Lunch after period<span class="hint">0 = none</span><input type="number" name="lunchAfter" min="0" max="14" value="${h(pr.lunchAfter)}"></label><label class="f">Lunch (min)<input type="number" name="lunchLen" min="0" max="90" value="${h(pr.lunchLen)}"></label></div>
  <h3>Rules Slotify checks</h3>
  <label class="check"><input type="checkbox" name="noSports" ${p?.noSportsAfterLunch!==false?'checked':''}> No sports or PT after lunch (heat / rain)</label>
  <div class="fgrid"><label class="f">Most periods a teacher can take in a day<input type="number" name="maxPerDay" min="0" max="14" value="${h(p?.maxPerDay??6)}"></label><label class="f">Most periods in a row without a gap<input type="number" name="maxInRow" min="0" max="14" value="${h(p?.maxInRow??3)}"></label></div>`,
  `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="prof-save">Save</button>`);
}
function entOpen(e,id){
  let x=id?S.d[e][id]:null;if(id&&!x)return;x=x||{};let body='';
  if(e==='subjects')body=`<label class="f">Subject name<input type="text" name="name" maxlength="40" value="${h(x.name||'')}" placeholder="e.g. Science"></label><div class="fgrid"><label class="f">Short name<input type="text" name="short" maxlength="8" value="${h(x.short||'')}" placeholder="Sci"></label><label class="f">Type<select name="kind">${Object.entries(SUBK).map(([k,l])=>opt(k,l,(x.kind||'theory')===k)).join('')}</select></label></div>`;
  if(e==='classes')body=`<div class="fgrid"><label class="f">Class and section<input type="text" name="name" maxlength="20" value="${h(x.name||'')}" placeholder="7-C"></label><label class="f">Students<input type="number" name="strength" min="0" max="200" value="${h(x.strength||'')}"></label></div><label class="f">Class teacher<select name="ct">${opt('','—',!x.ct)}${teacherIds().map(t=>opt(t,tName(t),x.ct===t)).join('')}</select></label>`;
  if(e==='rooms')body=`<div class="fgrid"><label class="f">Name<input type="text" name="name" maxlength="40" value="${h(x.name||'')}" placeholder="Science Lab 1"></label><label class="f">Type<select name="type">${Object.entries(ROOMK).map(([k,l])=>opt(k,l,(x.type||'lab')===k)).join('')}</select></label><label class="f">Holds how many students<input type="number" name="capacity" min="0" max="2000" value="${h(x.capacity||'')}"></label></div><label class="check"><input type="checkbox" name="shared" ${x.shared?'checked':''}> Several classes can use it at once (ground, hall)</label>`;
  const one={subjects:'subject',classes:'class',rooms:'room'}[e];
  modal(`${id?'Edit':'Add'} ${one}`,body+`<input type="hidden" name="_e" value="${e}"><input type="hidden" name="_id" value="${h(id||'')}">`,`${id?`<button class="btn danger sec" data-a="ent-del">Delete</button>`:''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="ent-save">Save</button>`);
}
const PASTE={
  subjects:{title:'Paste subjects',cols:'Subject · Short name · Type (classroom, lab, sports, activity)',ex:'Science, Sci, lab'},
  classes:{title:'Paste classes',cols:'Class · Students · Class teacher ID',ex:'7-C, 42, TCH-0231'},
  rooms:{title:'Paste rooms',cols:'Room · Type (classroom, lab, ground, hall) · Holds',ex:'Science Lab 1, lab, 30'}};
function pasteOpen(e){const c=PASTE[e];modal(c.title,`<p class="small">Copy the rows from Excel or Google Sheets and paste them here. Columns in this order:</p><p class="small b">${c.cols}</p><p class="muted xs">Example: <code>${h(c.ex)}</code>. Rows with a name already in the list are updated.</p><textarea name="txt"></textarea><input type="hidden" name="_e" value="${e}">`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="paste-save">Add these</button>`,{wide:true})}
const kindOf=s=>{const n=norm(s);return n.startsWith('lab')?'lab':(n.startsWith('sport')||n.startsWith('pt')||n.startsWith('ground'))?'sports':n.startsWith('act')?'activity':'theory'};
async function importChunks(kind,rows){let out=[];for(let i=0;i<rows.length;i+=40){const r=await call('slotify_import',{p_kind:kind,p_rows:rows.slice(i,i+40)});if(!r.ok)return{ok:false,out};out=out.concat(r.data||[])}return{ok:true,out}}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
