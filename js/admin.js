'use strict';
/* =========================================================
   Slotify — admin (school office) screens, made for a computer
   ========================================================= */
const ATABS=[['today','Today','home'],['timetable','Timetable','grid'],['cover','Cover plan','swap'],['calendar','Calendar','cal'],['requests','Requests','inbox'],['notices','Notices','bell'],['people','People & PINs','users'],['setup','School setup','gear']];
const reqList=()=>S.d.requests.slice().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
function dbBar(){return S.dbBehind&&S.me&&S.me.role==='admin'?`<div class="banner amber" role="alert" style="margin:8px">${ic('alert')}<div><b>The database is behind the website.</b> Some buttons (publishing, cover, swaps) may not work yet. Open Supabase → SQL Editor → New query, paste the newest <code>supabase/setup.sql</code> and press Run. It keeps all your data. Then reload this page.</div></div>`:''}
function offlineBar(){return dbBar()+(S.offline?`<div class="offline">Offline — showing what was saved ${S.savedAt?h(niceTime(S.savedAt)):'earlier'}. Changes need internet.</div>`:'')}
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
/* ----- PIN slip status for one person (from saved data, so it survives a refresh) ----- */
const needsSlip=p=>p.active&&p.role!=='admin';
function slipState(p){
  if(!p.must_change)return{k:'own',label:'Own PIN chosen',cls:'green',done:true};      // signed in and picked their own PIN: they clearly got it
  if(p.handed)return{k:'handed',label:'Handed out',cls:'green',done:true};
  if(p.printed)return{k:'printed',label:'Printed, not handed out',cls:'amber',done:false};
  return{k:'none',label:'Not printed yet',cls:'grey',done:false};
}
function slipStats(role){const list=Object.entries(S.d.people).filter(([,p])=>needsSlip(p)&&(!role||p.role===role));
  const st=list.map(([id,p])=>({id,p,s:slipState(p)}));
  return{total:st.length,own:st.filter(x=>x.s.k==='own').length,handed:st.filter(x=>x.s.k==='handed').length,printed:st.filter(x=>x.p.printed).length,
    pending:st.filter(x=>!x.s.done),done:st.filter(x=>x.s.done).length}}
/* Setup checklist. Every status is worked out from saved data, so it stays right after a refresh.
   st: todo (Not started) · doing (In progress) · attention (Needs attention) · done (Completed) */
const STL={todo:['Not started','grey'],doing:['In progress','amber'],attention:['Needs attention','red'],done:['Completed','green'],optional:['Optional','grey']};
function setupSteps(){
  const ppl=Object.values(S.d.people);const tch=ppl.filter(p=>p.role==='teacher'&&p.active),stu=ppl.filter(p=>p.role==='student'&&p.active);
  const tNoSub=tch.filter(p=>!(p.subjects||[]).length);const cls=classIds();const ready=P()&&cls.length?classReadiness('draft'):[];
  const filledCls=ready.filter(r=>r.filled>0).length;const errs=P()?issues('draft').filter(i=>i.lvl==='err').length:0;const chg=P()?changedClasses():[];const ver=S.d.meta?.version;
  const noClass=stu.filter(p=>!p.class_id||!S.d.classes[p.class_id]);const ss=slipStats();
  return[
  {t:'School details and bell times',d:'Days, periods, breaks and lunch.',why:'Slotify needs your days and periods to draw the timetable.',need:'School name, school days, number of periods, start time, breaks.',
   st:P()?'done':'todo',status:P()?`${days().length} days · ${plural(periods().length,'period')} a day`:'Not set yet',act:P()?'Edit':'Start',go:{tab:'setup'}},
  {t:'Subjects',d:'Every subject taught, e.g. Maths, Revision, PT.',why:'Each period in the timetable is a subject.',need:'Subject names (paste from Excel works).',
   st:subjectIds().length?'done':'todo',status:subjectIds().length?`${plural(subjectIds().length,'subject')}`:'No subjects yet',act:subjectIds().length?'Open':'Start',go:{tab:'setup',scroll:'sec-subjects'}},
  {t:'Classes and sections',d:'One row per section, with the number of students.',why:'Each class gets its own timetable; students are put in a class.',need:'Class names (e.g. 7-C) and number of students.',
   st:cls.length?'done':'todo',status:cls.length?`${plural(cls.length,'class','classes')}`:'No classes yet',act:cls.length?'Open':'Start',go:{tab:'setup',scroll:'sec-classes'}},
  {t:'Rooms, labs and grounds',d:'Optional — only spaces you want checked.',why:'Lets Slotify warn when a lab or ground is double-booked.',need:'Room name, type and how many it holds.',
   st:roomIds().length?'done':'optional',status:roomIds().length?`${plural(roomIds().length,'room')}`:'Optional — skip if you like',act:'Open',go:{tab:'setup',scroll:'sec-rooms'},optional:true},
  {t:'Teachers with School IDs',d:'Each teacher gets an ID like TCH-0231 and a PIN, plus the subjects they teach.',why:'Teachers sign in to see their day; their subjects let Slotify check the timetable and suggest cover.',need:'Teacher names and subjects — type, paste from Excel, or upload a photo of the staff list.',
   st:!tch.length?'todo':tNoSub.length?'doing':'done',status:!tch.length?'No teachers yet':tNoSub.length?`${plural(tNoSub.length,'teacher')} ${tNoSub.length===1?'has':'have'} no subjects listed (${tNoSub.slice(0,3).map(p=>p.name).join(', ')}${tNoSub.length>3?'…':''})`:`${plural(tch.length,'teacher')}, all with subjects`,
   act:!tch.length?'Start':tNoSub.length?'Add subjects':'Open',go:{tab:'people',ptab:'teacher'}},
  {t:'Put in the yearly timetable',d:'Type it in, or paste it from Excel.',why:'This is what teachers and students will see.',need:'For each class and period: subject and teacher.',
   st:!P()||!cls.length?'todo':!filledCls?'todo':errs?'attention':filledCls<cls.length?'doing':'done',
   status:!P()||!cls.length?'Add school details and classes first':!filledCls?'Nothing filled in yet':errs?`${plural(errs,'problem')} must be fixed (teacher or room booked twice, or no teacher)`:`${filledCls} of ${cls.length} classes filled in`,
   act:filledCls?(errs?'Fix problems':'Continue'):'Start',go:{tab:'timetable'}},
  {t:'Publish it',d:'Teachers and students see only the published version.',why:'Until you publish, nobody sees the timetable.',need:'A timetable with no “Must fix” problems.',
   st:ver&&!chg.length?'done':errs?'attention':ver||filledCls?'doing':'todo',
   status:ver&&!chg.length?`Published — version ${ver} is live`:errs?`${plural(errs,'problem')} block publishing`:ver?`${plural(chg.length,'class','classes')} changed — not published yet`:filledCls?`Not published yet — ${plural(chg.length,'class','classes')} ready to publish`:'Fill in the timetable first',
   act:ver&&!chg.length?'Open':'Check and publish',go:{tab:'timetable',pub:!(ver&&!chg.length)}},
  {t:'Students with School IDs',d:'Each student gets an ID like STU-2026-0451 and a first PIN, and is put in a class.',why:'Students sign in with their School ID to see their class timetable.',need:'Student names and classes — type, paste from Excel, or upload a photo of the class register.',
   st:!stu.length?'todo':noClass.length?'attention':'done',status:!stu.length?'No students yet':noClass.length?`${plural(noClass.length,'student')} not in a class`:`${plural(stu.length,'student')}, all with a School ID and a class`,
   act:!stu.length?'Start':noClass.length?'Fix classes':'Open',go:{tab:'people',ptab:'student'}},
  {t:'Hand out PIN slips',d:'Print each person\'s slip (School ID + first PIN), hand it over, then tick “Handed out”.',why:'Without the slip, students and teachers cannot sign in.',need:'Printed slips; tick each one as you hand it over.',
   st:!ss.total?'todo':!ss.pending.length?'done':ss.done||ss.printed?'doing':'todo',
   status:!ss.total?'Add teachers and students first':!ss.pending.length?`All ${ss.total} handed out or signed in`:`${plural(ss.pending.length,'PIN slip')} still pending (${ss.done} of ${ss.total} done)`,
   act:ss.pending.length&&(ss.done||ss.printed)?'Continue distribution':'Open PIN slips',go:{tab:'people',ptab:'slips',sf:ss.pending.length?'pending':'all'}}];
}

function aToday(){
  const date=today();const steps=setupSteps();const req=steps.filter(s=>!s.optional);const done=req.filter(s=>s.st==='done').length;
  let o=`<div class="top"><div><p class="muted small">${h(niceDate(date,{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</p><h1>${h(S.d.schoolName||'Welcome to Slotify')}</h1></div></div>`;
  o+=notifCard();
  if(!S.me.has_recovery)o+=`<div class="banner amber">${ic('key')}<div><b>Make a backup code.</b> If you forget your School ID or PIN, it is the quick way back in. <div style="margin-top:6px"><button class="btn sm" data-a="backup-make">Make my backup code</button></div></div></div>`;
  const open=S.ui.stepsOpen??(done<req.length);
  o+=`<section class="card col g3"><div class="row between wrap"><div><h2>${done<req.length?'Get your school ready':'Your school is set up'}</h2><p class="muted small">${done} of ${req.length} done. Each step is checked against what is saved, so it is always up to date.</p></div><button class="btn ghost sm" data-a="steps-toggle">${open?'Hide steps':'Show steps'}</button></div><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${req.length}" aria-valuenow="${done}"><i style="width:${Math.round(done/req.length*100)}%"></i></div>
  ${open?`<div class="steps">${steps.map((s,i)=>{const [lab,c]=STL[s.st];return `<div class="step st-${s.st}"><span class="n">${s.st==='done'?ic('check','s'):i+1}</span><div class="grow col" style="gap:2px"><div class="row wrap"><b>${h(s.t)}</b><span class="badge ${c}">${lab}</span></div><div class="small">${h(s.status)}</div><details class="xs muted"><summary>What is this?</summary><p>${h(s.d)} <b>Why:</b> ${h(s.why)} <b>You need:</b> ${h(s.need)}</p></details></div><button class="btn ${s.st==='attention'||(s.st!=='done'&&s.st!=='optional'&&i===steps.findIndex(x=>x.st!=='done'&&!x.optional))?'':'sec'} sm" data-a="step-go" data-i="${i}">${h(s.act)}</button></div>`}).join('')}</div>`:''}</section>`;
  if(!P())return o;
  const di=dayIdx(date);const cn=coverNeeds(date);const reqs=S.d.requests.filter(r=>r.status==='pending');const ev=eventsOn(date);const chg=changedClasses();const m=S.d.meta||{};
  o+=`<div class="grid2"><section class="card col g3"><div class="row between"><h2>Away today</h2>${ic('swap')}</div>`;
  if(di<0)o+=`<p class="muted">No school today.</p>`;
  else if(closedOn(date))o+=`<p class="muted">School closed: ${h(closedOn(date).title)}</p>`;
  else{const ids=Object.keys(cn.away);o+=ids.length?`<div class="col">${ids.map(t=>`<div class="row between"><span><b>${h(tName(t))}</b> <span class="muted small">${h(cn.away[t].why)} · ${partLabel(cn.away[t].part)}</span></span>${cn.away[t].pending?'<span class="badge amber">Not approved</span>':''}</div>`).join('')}</div><p class="small">${cn.need?`<b>${cn.done} of ${cn.need}</b> periods covered.`:'No periods to cover.'}</p>`:`<p class="muted">Everyone is in today.</p>`;
    o+=`<div class="row wrap"><button class="btn ${cn.need>cn.done?'':'sec'}" data-a="tab" data-k="cover">Open cover plan</button><button class="btn sec" data-a="away-open">Mark someone away</button></div>`}
  o+=`</section><section class="card col g3"><div class="row between"><h2>Waiting for you</h2>${ic('inbox')}</div>${reqs.length?`<p><span class="stat">${reqs.length}</span> <span class="muted">${reqs.length===1?'request':'requests'} from teachers</span></p><div class="row"><button class="btn sec" data-a="tab" data-k="requests">See requests</button></div>`:'<p class="muted">Nothing waiting.</p>'}</section>`;
  o+=`<section class="card col g3"><div class="row between"><h2>Timetable</h2>${ic('grid')}</div>${m.version?`<p><span class="badge green">Published</span> Version ${m.version} is live — published ${h(niceTime(m.at))}${m.by?' by '+h(m.by):''}.</p>`:'<p class="muted"><span class="badge grey">Not published yet</span> Teachers and students see nothing until you publish.</p>'}${chg.length?`<p class="small"><span class="badge amber">${plural(chg.length,'class','classes')} changed</span> — not published yet.</p>`:m.version?'<p class="small muted">Everyone sees the latest version.</p>':''}<div class="row wrap"><button class="btn sec" data-a="tab" data-k="timetable">Open timetable</button>${chg.length?`<button class="btn" data-a="step-go" data-i="6">Check and publish</button>`:''}</div></section>`;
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
  <div class="row wrap"><button class="btn sec" data-a="gen-open">${ic('swap')}Suggest a timetable</button><button class="btn sec" data-a="imp-open">${ic('paste')}Paste from Excel</button><button class="btn sec" data-a="ver-open">${ic('history')}Versions</button><button class="btn" data-a="pub-open">${ic('send')}Check and publish${chg.length?` (${chg.length})`:''}</button></div></div>`;
  if(S.ui.draftUndo)o+=`<div class="banner amber">${ic('info')}<div><b>Your draft was replaced by a suggested timetable.</b> The live timetable has not changed. <button class="btn sec sm" data-a="gen-undo">Put my old draft back</button></div></div>`;
  if(m.version&&!chg.length)o+=`<div class="banner green">${ic('check')}<div><b>Published.</b> What teachers and students see matches your draft.</div></div>`;
  else if(chg.length)o+=`<div class="banner amber">${ic('info')}<div><b>${plural(chg.length,'class','classes')} changed — not published yet.</b> Teachers and students ${m.version?'still see the old version':'see nothing'} until you publish. ${errs.length?`Fix ${plural(errs.length,'problem')} marked “Must fix” first.`:''}</div></div>`;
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
  const panel=S.ui.src==='draft'?checksPanel(iss):'';
  return o+(panel?`<div class="split"><div class="col g3">${body}</div>${panel}</div>`:body);
}
/* small coloured marker; the symbol makes it readable without colour too */
const dotH=(lvl,extra='')=>`<span class="dot ${lvl} ${extra}" aria-hidden="true">${LVL[lvl].sym}</span>`;

/* ----- yearly timetable suggestions: three checked alternatives; nothing changes until you choose one ----- */
function genSource(){const has=src=>Object.values(S.d[src]||{}).some(c=>Object.values(c||{}).some(x=>x&&(x.s||x.t)));return has('draft')?'draft':has('live')?'live':null}
function genOpen(){
  const src=genSource();
  if(!src){modal('Suggest a yearly timetable',`<p>Put at least one timetable in first (type it in, or paste it from Excel). Slotify keeps who teaches what and only decides <b>when</b>.</p>`,`<button class="btn" data-a="close">OK</button>`);return}
  modal('Suggest a yearly timetable',`<p>Working it out from your ${src==='draft'?'draft':'live timetable'}… this takes a few seconds.</p>`,'',{nofocus:true});
  setTimeout(()=>{try{
    const ctx=genCtx(),cells=S.d[src],L=Generator.requirements(ctx,cells);
    const alts=Generator.alternatives(ctx,L,{iterations:30000,seed:11,pins:Generator.pinsOf(ctx,cells)});
    S.gen={src,alts,now:Generator.coverage(ctx,cells),lessons:L.length,ctx};genDraw()}catch(e){console.error(e);modal('Suggest a yearly timetable','<p>Could not work out a timetable. Please tell the Slotify helper.</p>','<button class="btn" data-a="close">OK</button>')}},60);
}
function genDraw(){
  const g=S.gen;if(!g)return;const ids=classIds();
  const sums=ids.slice(1).map((c,i)=>(+S.d.classes[c].strength||0)+(+S.d.classes[ids[i]].strength||0)).filter(Boolean);const minPair=sums.length?Math.min(...sums):0;
  const shared=Object.values(S.d.rooms||{}).filter(r=>r.shared&&+r.capacity>0).map(r=>+r.capacity);const big=shared.length?Math.max(...shared):30;
  let o=`<p>Same lessons, same teachers, same number of periods — only the <b>times</b> are suggested. Every timetable below was checked: no teacher in two places, every lesson placed once.</p>
  <div class="banner">${ic('info')}<div><b>Today's timetable:</b> if a teacher is away, <b>${g.now.pct}%</b> of single periods could be covered by joining classes.${g.alts.every(a=>a.coverage.pct===0)?` <b>No timetable can change this yet</b>: the two neighbouring classes with the fewest students together have ${minPair}, and the largest space for PT and Activity holds ${big}. Check the room sizes under School setup.`:''}</div></div>`;
  o+=g.alts.map((a,i)=>`<div class="plan-opt${i===0?' best':''}"><div class="row wrap between"><b>${h(a.name)}</b><span class="badge green">${ic('check')}Checked</span></div>
    <div class="chips" style="margin-top:6px"><span class="badge">${plural(g.lessons,'lesson')} placed</span><span class="badge ${a.coverage.pct>g.now.pct?'green':'amber'}">${a.coverage.pct}% could be covered if a teacher is away</span></div>
    <div class="row" style="margin-top:10px"><button class="btn sm" data-a="gen-use" data-k="${i}">Use this one</button></div></div>`).join('');
  modal('Suggest a yearly timetable',o,`<button class="btn sec" data-a="close">Close</button>`,{wide:true,nofocus:true});
}
async function genApply(i){
  const g=S.gen,a=g&&g.alts[i];if(!a)return;closeModal();
  S.ui.draftUndo=clone(S.d.draft||{});let ok=true;
  for(const cid of classIds()){const patch={};const old=cellsOf('draft',cid),nw=a.cells[cid]||{};
    for(const k in old)if(!nw[k])patch[k]=null;for(const k in nw)patch[k]=nw[k];
    if(Object.keys(patch).length)ok=(await saveCells(cid,patch))&&ok}
  toast(ok?'Suggested timetable is in your draft. Look it over, then publish.':'Some classes could not be saved. Your old draft can be put back.',ok?undefined:'err');render();
}
async function genUndo(){const old=S.ui.draftUndo;if(!old)return;S.ui.draftUndo=null;let ok=true;
  for(const cid of classIds()){const patch={};const cur=cellsOf('draft',cid),was=old[cid]||{};for(const k in cur)if(!was[k])patch[k]=null;for(const k in was)patch[k]=was[k];
    if(Object.keys(patch).length)ok=(await saveCells(cid,patch))&&ok}
  toast(ok?'Your old draft is back.':'Could not put everything back.',ok?undefined:'err');render()}
function ttLegend(){return `<div class="legend" aria-label="What the markers mean">${['err','warn','info'].map(l=>`<span>${dotH(l,'inline')} <b>${LVL[l].name}</b> <span class="muted">— ${LVL[l].tag.toLowerCase()}</span></span>`).join('')}<span><span class="dot ok inline" aria-hidden="true">✓</span> <b>No marker</b> <span class="muted">— nothing to check</span></span><span class="muted">Tap a period with a marker to see the problem and fix it.</span></div>`}
function issueRow(i){return `<div class="issue lvl-${i.lvl}">${dotH(i.lvl,'inline')}<div class="grow"><b>${h(issueWhere(i))}</b><div>${h(i.msg)}</div></div><button class="btn sec sm" data-a="goissue" data-c="${h(i.cid)}" data-k="${h(i.k)}">Fix this</button></div>`}
function issueGroupRow(g){const i=g[0];return `<div class="issue lvl-${i.lvl}">${dotH(i.lvl,'inline')}<div class="grow"><b>${h(tName(i.t))} · ${h(sName(i.s))} — ${plural(g.length,'period')}</b><div>${h(i.msg)}: ${h(g.slice(0,4).map(issueWhere).join('; '))}${g.length>4?'…':''}</div></div><button class="btn sec sm" data-a="elig-review" data-g="${h(i.group)}">Review all ${g.length}</button></div>`}
function checksPanel(iss){
  const by=l=>iss.filter(i=>i.lvl===l);const errs=by('err'),warns=by('warn'),infos=by('info');
  const sec=(l,list,open)=>{if(!list.length)return '';const {groups,rest}=issueGroups(list);
    const body=`<div class="col">${groups.map(issueGroupRow).join('')}${rest.slice(0,40).map(issueRow).join('')}${rest.length>40?`<p class="muted xs">…and ${rest.length-40} more.</p>`:''}</div>`;
    return `<details class="chk" ${open?'open':''}><summary>${dotH(l,'inline')} <b>${LVL[l].name} (${list.length})</b> <span class="muted xs">${LVL[l].tag}</span></summary>${body}</details>`};
  return `<aside class="card col g3" aria-label="Checks"><div class="row between"><h2>Checks</h2>${errs.length?`<span class="badge red">${errs.length} must fix</span>`:'<span class="badge green">Ready to publish</span>'}</div>
  <p class="muted xs">Slotify checks double-booked teachers and rooms, periods without a teacher, room size, who usually teaches what, sports after lunch, daily limits and periods in a row.</p>
  ${iss.length?sec('err',errs,true)+sec('warn',warns,!errs.length)+sec('info',infos,false):'<p class="muted small">Nothing to fix.</p>'}
  <button class="btn sec sm" data-a="pub-open">${ic('check','s')}Check before publishing</button></aside>`;
}
function gridHead(){return `<thead><tr><th class="pt">Period</th>${days().map(d=>`<th>${h(d)}</th>`).join('')}</tr></thead>`}
function brkRow(n){const b=(P().breaks||[]).find(x=>+x.after===n);return b?`<tr class="brk"><td></td><td colspan="${days().length}">${h(b.label)} · ${h(b.start)}–${h(b.end)}</td></tr>`:''}
function classGrid(cid,src,iss){
  const cells=cellsOf(src,cid);const ed=src==='draft'&&S.me.role==='admin'&&!S.ui.as;const byK={},msgK={};const rank={err:3,warn:2,info:1};
  for(const i of iss||[])if(i.cid===cid&&i.code!=='empty'){if(!byK[i.k]||rank[i.lvl]>rank[byK[i.k]])byK[i.k]=i.lvl;(msgK[i.k]||(msgK[i.k]=[])).push(LVL[i.lvl].name+': '+i.msg)}
  let o=`<table class="tt">${gridHead()}<tbody>`;
  periods().forEach((pp,ix)=>{const n=ix+1;o+=`<tr><th class="pt"><b>P${n}</b>${h(pp.start)}</th>`;
    for(let di=0;di<days().length;di++){const k=di+'-'+n;
      if(n>nPeriods(di)){o+=`<td><div class="cell off" aria-label="No period"></div></td>`;continue}
      const c=cells[k];const full=c&&(c.s||c.t);const lbl=(full?`${days()[di]} period ${n}: ${sName(c.s)||'no subject'}, ${tName(c.t)}`:`${days()[di]} period ${n}: empty`)+(ed&&msgK[k]?'. '+msgK[k].join('. '):'');
      o+=`<td><button class="cell ${full?'full '+subjColor(c.s):''} ${ed?'':'ro'} ${ed&&byK[k]?'has-'+byK[k]:''}" ${ed?`data-a="cell" data-k="${k}"`:'tabindex="-1"'} aria-label="${h(lbl)}" ${ed&&msgK[k]?`title="${h(msgK[k].join('\n'))}"`:''}>${byK[k]&&ed?dotH(byK[k]):''}${full?`<span class="s">${h(c.s?sShort(c.s):'No subject')}</span><span class="t">${h(c.t?tName(c.t):'No teacher')}</span>${c.r?`<span class="r">${h(rName(c.r))}</span>`:''}`:`<span class="muted xs">${ed?'+ Add':''}</span>`}</button></td>`}
    o+=`</tr>`+brkRow(n)});
  return o+`</tbody></table>`+(ed?ttLegend():'');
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
/* the problems Slotify found in one period, with the reason and one-click fixes */
function cellIssuePanel(cid,k){
  const list=issues('draft').filter(i=>i.cid===cid&&i.k===k);if(!list.length)return '';
  return `<div class="col">${list.map(i=>{let acts='';
    if(i.code==='not_eligible'||i.code==='teacher_no_subjects')acts=`<button type="button" class="btn sm" data-a="allow-subj" data-t="${h(i.t)}" data-s="${h(i.s)}">${ic('check','s')}Yes, ${h(tName(i.t))} can teach ${h(sName(i.s))}</button><button type="button" class="btn sec sm" data-a="open-subj" data-s="${h(i.s)}">Any teacher can take ${h(sName(i.s))}</button>${i.groupSize>1?`<button type="button" class="btn ghost sm" data-a="elig-review" data-g="${h(i.group)}">Review all ${i.groupSize} periods</button>`:''}`;
    if((i.code==='teacher_clash'||i.code==='room_clash')&&i.others)acts=i.others.map(o=>`<button type="button" class="btn sec sm" data-a="goissue" data-c="${h(o)}" data-k="${h(k)}">Open ${h(cName(o))} at this time</button>`).join('');
    return `<div class="fix lvl-${i.lvl}"><div class="row wrap">${dotH(i.lvl,'inline')}<b>${h(LVL[i.lvl].name)}</b><span class="muted xs">${h(LVL[i.lvl].tag)}</span></div>
    <p><b>${h(i.msg)}</b></p><dl class="kv small"><dt>Subject</dt><dd>${h(i.s?sName(i.s):'—')}</dd><dt>Teacher</dt><dd>${h(i.t?tName(i.t):'—')}</dd><dt>Why</dt><dd>${h(i.why)}</dd><dt>Check</dt><dd>${h(i.check)}</dd><dt>Suggested fix</dt><dd>${h(i.fix)}</dd></dl>${acts?`<div class="row wrap">${acts}</div>`:''}</div>`}).join('')}</div>`;
}
function openCell(cid,k,vals){
  const base=cellsOf('draft',cid)[k]||{};const v=vals||{s:base.s||'',t:base.t||'',r:base.r||''};S.cellEdit={cid,k,...v};
  const di=+k.split('-')[0],p=+k.split('-')[1];const bm=busyMap('draft')[k]||{t:{},r:{}};
  const busyT=t=>(bm.t[t]||[]).filter(c=>c!==cid),busyR=r=>(bm.r[r]||[]).filter(c=>c!==cid);
  const teach=teacherIds().filter(t=>v.s&&teaches(t,v.s)),others=teacherIds().filter(t=>!teach.includes(t));
  const tOpt=t=>{const b=busyT(t);const n=teacherDay('draft',t,di).filter(x=>x.cid!==cid||x.p!==p).length;return opt(t,`${tName(t)} (${t}) — ${b.length?'busy in '+b.map(cName).join(', '):'free'} · ${n} that day`,v.t===t)};
  const grp=(label,ids)=>ids.length?`<optgroup label="${h(label)}">${ids.map(tOpt).join('')}</optgroup>`:'';
  const free=t=>!busyT(t).length;
  const tSel=v.s&&!isOpenSubj(v.s)?grp(`Can teach ${sName(v.s)} · free now`,teach.filter(free))+grp(`Can teach ${sName(v.s)} · busy`,teach.filter(t=>!free(t)))+grp('Other teachers · free now',others.filter(free))+grp('Other teachers · busy',others.filter(t=>!free(t)))
    :grp('Free now',teacherIds().filter(free))+grp('Busy',teacherIds().filter(t=>!free(t)));
  const str=+S.d.classes[cid]?.strength||0;const next=p+1<=nPeriods(di);const panel=vals?'':cellIssuePanel(cid,k);
  modal(`${cName(cid)} · ${DAYFULL[days()[di]]} · Period ${p}`,`${panel}
   <label class="f">Subject<select name="s" data-ch="cell-re">${opt('','— Empty —',!v.s)}${subjectIds().map(s=>opt(s,sName(s),v.s===s)).join('')}</select></label>
   <label class="f">Teacher<span class="hint">${v.s&&!isOpenSubj(v.s)?`Teachers who can teach ${h(sName(v.s))} and are free are listed first. `:''}Busy teachers are marked. Picking one shows as a clash.</span><select name="t" data-ch="cell-re">${opt('','— No teacher —',!v.t)}${tSel}</select></label>
   <label class="f">Room<span class="hint">${str?`${h(cName(cid))} has ${str} students.`:'Add the number of students to the class to check space.'}</span><select name="r">${opt('','— Usual classroom —',!v.r)}${roomIds().map(r=>{const R=S.d.rooms[r];const b=busyR(r);return opt(r,`${R.name}${R.capacity?' · holds '+R.capacity:''}${b.length?' — booked by '+b.map(cName).join(', '):''}`,v.r===r)}).join('')}</select></label>
   ${next?`<label class="check"><input type="checkbox" name="dbl"> Also put this in period ${p+1} (double period, e.g. lab)</label>`:''}`,
   `${base.s||base.t?'<button class="btn danger sec" data-a="cell-clear">Clear</button>':''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="cell-save">Save to draft</button>`);
}
async function saveCells(cid,patch){
  const before=clone(cellsOf('draft',cid));const cells=clone(before);for(const k in patch){if(patch[k])cells[k]=patch[k];else delete cells[k]}
  S.d.draft[cid]=cells;render();
  const r=await call('slotify_save_cells',{p_class:cid,p_cells:patch});
  if(!r.ok){S.d.draft[cid]=before;render()}   // the draft on screen goes back to what the database really has
  return r.ok;
}
/* after a save, say what the checks now show for that period */
function afterSaveMsg(cid,k){const left=issues('draft').filter(i=>i.cid===cid&&i.k===k&&i.lvl!=='info');
  return left.length?`Saved to draft. Still ${left[0].lvl==='err'?'to fix':'to check'}: ${left[0].msg}.`:'Saved to draft. This period has no problems now.'}
/* "UMA · Revision — 5 periods": look at them together, then allow once or change each */
function eligReview(group){
  const list=issues('draft').filter(i=>i.group===group);if(!list.length){closeModal();toast('Nothing left to review here.');return}
  const {t,s}=list[0];const bm=busyMap('draft');
  const alts=i=>teacherIds().filter(x=>x!==t&&teaches(x,s)&&!((bm[i.k]?.t[x])||[]).length);
  modal(`${tName(t)} · ${sName(s)} — ${plural(list.length,'period')}`,`<p class="small">${h(tName(t))} is put in for <b>${h(sName(s))}</b> in these periods, but ${h(sName(s))} is not in ${h(tName(t))}'s list of subjects.</p>
   <div class="banner">${ic('info')}<div><b>Is ${h(tName(t))} allowed to take ${h(sName(s))}?</b> If yes, allow it once and all ${list.length} warnings go away. If only some periods are wrong, choose another teacher for those and press "Save changed periods". Nothing changes until you press a button.</div></div>
   <div class="scroll"><table class="tbl"><thead><tr><th>Class · day · period</th><th>Teacher</th></tr></thead><tbody>${list.map((i,n)=>`<tr><td class="b">${h(issueWhere(i))}</td><td><select name="alt${n}" data-c="${h(i.cid)}" data-k="${h(i.k)}">${opt('',`Keep ${tName(t)}`,true)}${alts(i).map(x=>opt(x,`${tName(x)} — teaches ${sName(s)}, free`)).join('')}</select>${alts(i).length?'':`<div class="muted xs">No other free teacher who teaches ${h(sName(s))}.</div>`}</td></tr>`).join('')}</tbody></table></div>`,
   `<button class="btn sec" data-a="close">Cancel</button><button class="btn sec" data-a="elig-save">Save changed periods</button><button class="btn" data-a="allow-subj" data-t="${h(t)}" data-s="${h(s)}">${ic('check')}Yes, ${h(tName(t))} can teach ${h(sName(s))}</button>`,{wide:true});
}
/* ----- publishing: check → review changes → confirm → publish ----- */
function pubOpen(){S.pub={step:'check',err:null,busy:false};pubDraw()}
function pubDraw(){
  const st=S.pub;if(!st)return;const iss=issues('draft');const errs=iss.filter(i=>i.lvl==='err'),warns=iss.filter(i=>i.lvl==='warn'),infos=iss.filter(i=>i.lvl==='info');
  const chg=changedClasses();const ready=classReadiness('draft');const m=S.d.meta||{};
  const steps=[['check','1. Check'],['review','2. Review changes'],['confirm','3. Publish']];
  const head=`<ol class="wiz">${steps.map(([k,l])=>`<li ${st.step===k?'aria-current="step"':''}>${l}</li>`).join('')}</ol>`;
  let body='',foot='';
  if(st.step==='check'){
    body=`<p class="small">Slotify checked all ${plural(classIds().length,'class','classes')} in your draft.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>Class</th><th>Periods filled</th><th>Must fix</th><th>To check</th><th>Status</th></tr></thead><tbody>${ready.map(r=>`<tr><td class="b">${h(cName(r.cid))}</td><td>${r.filled} of ${r.total}</td><td>${r.errs?`<span class="badge red">${r.errs}</span>`:'0'}</td><td>${r.warns?`<span class="badge amber">${r.warns}</span>`:'0'}</td><td>${r.errs?'<span class="badge red">Needs fixing</span>':!r.filled?'<span class="badge grey">Empty</span>':r.filled<r.total?'<span class="badge">Ready · some free periods</span>':'<span class="badge green">Ready</span>'}</td></tr>`).join('')}</tbody></table></div>
    ${errs.length?`<div class="banner red">${ic('alert')}<div><b>${plural(errs.length,'problem')} must be fixed before publishing.</b> Teachers and students would get a wrong timetable otherwise.</div></div><div class="col">${errs.slice(0,30).map(i=>`<div class="issue lvl-err">${dotH('err','inline')}<div class="grow"><b>${h(issueWhere(i))}</b><div>${h(i.msg)}</div><div class="muted xs">Why it matters: ${h(i.why)} What to do: ${h(i.fix)}</div></div><button class="btn sec sm" data-a="goissue" data-c="${h(i.cid)}" data-k="${h(i.k)}">Fix this</button></div>`).join('')}${errs.length>30?`<p class="muted xs">…and ${errs.length-30} more in the Checks panel.</p>`:''}</div>`
      :`<div class="banner green">${ic('check')}<div><b>Nothing blocks publishing.</b></div></div>`}
    ${warns.length?`<div class="banner amber">${ic('info')}<div><b>${plural(warns.length,'thing')} to check</b> (does not block publishing). ${h(issueGroups(warns).groups.map(g=>`${tName(g[0].t)} · ${sName(g[0].s)} (${g.length})`).slice(0,4).join(', '))}${issueGroups(warns).groups.length?'.':''} <button class="btn ghost sm" data-a="pub-review-warn">Review them first</button></div></div>`:''}
    ${infos.length?`<p class="muted xs">${plural(infos.length,'note')} for your information (for example free periods). Nothing to fix.</p>`:''}`;
    foot=`<button class="btn sec" data-a="pub-close">Close</button><button class="btn" data-a="pub-step" data-v="review" ${errs.length?'disabled':''}>Next: review changes</button>`;
  }else if(st.step==='review'){
    body=`<p class="small">${m.version?`Now live: version ${m.version}, published ${h(niceTime(m.at))}.`:'Nothing is live yet — teachers and students see an empty timetable.'}</p>
    ${chg.length?`<p><b>${plural(chg.length,'class','classes')}</b> will change for teachers and students:</p><div class="scroll"><table class="tbl"><thead><tr><th>Class</th><th>New periods</th><th>Changed</th><th>Removed</th></tr></thead><tbody>${chg.map(c=>{const d=classDiff(c);return `<tr><td class="b">${h(cName(c))}</td><td>${d.added}</td><td>${d.changed}</td><td>${d.removed}</td></tr>`}).join('')}</tbody></table></div><p class="muted xs">To look at a class, close this and pick it on the Timetable page ("Draft" shows what will be published, "Live" shows what people see now).</p>`
      :'<div class="banner">'+ic('info')+'<div>No changes since the last version. You can still publish again (for example to add a note).</div></div>'}`;
    foot=`<button class="btn sec" data-a="pub-step" data-v="check">Back</button><button class="btn" data-a="pub-step" data-v="confirm">Next: publish</button>`;
  }else if(st.step==='confirm'){
    body=`<div class="banner">${ic('send')}<div><b>Teachers and students will see this timetable on their phones as soon as you publish.</b> ${chg.length?h((chg.length===1?'Class ':'Classes ')+chg.map(cName).join(', ')):'All classes'} ${chg.length===1?'changes':'change'} for everyone.${m.version?` The current version (${m.version}) is kept under Versions, so you can bring it back.`:''}</div></div>
    ${st.err?`<div class="banner red" role="alert">${ic('alert')}<div><b>Not published.</b> ${h(st.err)}${st.detail?`<pre class="xs" style="white-space:pre-wrap;margin:6px 0 0">${h(st.detail)}</pre>`:''}<div class="small" style="margin-top:4px">Your draft is safe and the live timetable has not changed.</div></div></div>`:''}
    <label class="f">Note for staff (optional)<input type="text" name="note" maxlength="140" value="${h(st.note||'')}" placeholder="e.g. New timetable from Monday"></label>`;
    foot=`<button class="btn sec" data-a="pub-step" data-v="review" ${st.busy?'disabled':''}>Back</button><button class="btn" data-a="pub-go" ${st.busy?'disabled':''}>${ic('send')}${st.busy?'Publishing…':st.err?'Try again':'Publish now'}</button>`;
  }else if(st.step==='done'){
    body=`<div class="banner green" role="status">${ic('check')}<div><b>Timetable published successfully. Teachers and students can now view the published timetable.</b><div class="small">Version ${h(st.version)} is live${st.note?` — “${h(st.note)}”`:''}.</div></div></div>`;
    foot=`<button class="btn" data-a="pub-close">Done</button>`;
  }
  modal(st.step==='done'?'Published':'Check before publishing',head+body,foot,{wide:true,nofocus:true});
}
async function pubGo(){
  const st=S.pub;if(!st||st.busy)return;                 // a second click while publishing does nothing
  st.note=fv('note');
  if(issues('draft').some(i=>i.lvl==='err')){st.step='check';pubDraw();return}
  st.busy=true;st.err=null;st.detail=null;pubDraw();
  let r;try{r=await rpc('slotify_publish',{p_token:S.token,p_note:st.note})}
  catch(e){if(e.code==='signed_out'){S.pub=null;signOut(true);return}
    st.busy=false;st.err=errMsg(e);st.detail=e.code==='clashes'?e.detail:null;pubDraw();return}
  await refreshFresh();                                    // only now does the screen say "published": the database confirmed it
  if(!S.pub)return;
  S.pub={step:'done',version:r,note:st.note};pubDraw();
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
  if(!ids.length)return o+`<div class="card"><div class="empty">${ic('check')}<p><b>Everyone is in.</b> Nothing to cover on ${h(niceDate(date))}.</p></div></div>`+joinsCard(date)+whatIfCard(date)+missedCard();
  o+=planCard(date,engineAway(date),`Whole-school plan for ${niceDate(date)}`,true);
  o+=`<div class="row wrap between"><p><b>${cn.done} of ${cn.need}</b> periods covered.</p>${cn.need>cn.done?`<button class="btn sec" data-a="cover-auto">Fill the rest with the fairest choice</button>`:''}</div>`;
  for(const tid of ids){const info=cn.away[tid];const rows=cn.list.filter(x=>x.tid===tid);
    o+=`<section class="away"><header><div><b>${h(tName(tid))}</b> <span class="muted small">${h(info.why)} · ${partLabel(info.part)}</span> ${info.pending?'<span class="badge amber">Not approved yet</span>':''}</div><div class="row">${info.pending?`<button class="btn sm" data-a="req-approve" data-r="${h(info.rid)}">Approve</button>`:''}${info.id?`<button class="btn ghost sm" data-a="away-del" data-k="${h(info.id)}">Remove</button>`:''}</div></header>`;
    if(!rows.length)o+=`<div class="prow"><span class="muted small">No periods that day.</span></div>`;
    for(const x of rows){const pp=periods()[x.p-1]||{};
      o+=`<div class="prow"><div><b>P${x.p}</b> <span class="muted small">${h(pp.start||'')}</span></div><div><b>${h(cName(x.cid))}</b> · ${h(sName(x.s))}${x.r?` · ${h(rName(x.r))}`:''}</div><div>`;
      if(x.out)o+=`<span class="badge grey">Class out: ${h(x.out.title)}</span>`;
      else if(info.pending)o+=`<span class="muted small">Approve first</span>`;
      else{const cand=candidates(date,x.cid,x.p,x.s);const cur=x.cover;
        o+=`<select data-ch="cover" data-id="${h(x.id)}" aria-label="Cover for ${h(cName(x.cid))} period ${x.p}">${opt('',cur?'— Remove cover —':'— Choose who covers —',!cur)}${opt('self','Self-study (no teacher)',cur&&cur.self)}${cur&&cur.sub&&!cand.find(c=>c.tid===cur.sub)?opt(cur.sub,tName(cur.sub),true):''}${cand.map((c,i)=>opt(c.tid,`${i<3?'★ ':''}${tName(c.tid)} — ${c.why.join(', ')}`,cur&&cur.sub===c.tid)).join('')}</select>${!cur&&!cand.length?'<div class="muted xs">Nobody is free this period.</div>':''}`}
      o+=`</div></div>`}
    o+=`</section>`}
  return o+joinsCard(date)+whatIfCard(date)+missedCard();
}

/* ----- absence planner: whole-school effect and up to 3 ready arrangements (preview only, nothing is saved) ----- */
const planChips=st=>[st.delivered?`<span class="badge green">${plural(st.delivered,'lesson')} taught</span>`:'',
  st.supervised?`<span class="badge amber">${plural(st.supervised,'lesson')} supervised, not counted as taught</span>`:'',
  st.replaced?`<span class="badge amber">${plural(st.replaced,'lesson')} to make up</span>`:'',
  st.released?`<span class="badge">${plural(st.released,'other class','other classes')} joined to free a teacher</span>`:'',
  st.unresolved?`<span class="badge amber">${plural(st.unresolved,'period')} of self-study</span>`:''].join(' ');
function planOptions(r,use){
  if(!r.options.length)return '';
  return r.options.map((o,i)=>`<div class="plan-opt${i===0&&r.complete?' best':''}"><div class="row wrap between"><b>${h(o.label)}</b>${r.checked[i]&&r.checked[i].length?`<span class="badge red">Rule check failed</span>`:`<span class="badge green" title="An independent check re-tested this arrangement against every rule">${ic('check')}Rules checked</span>`}</div>
    <div class="chips" style="margin-top:6px">${planChips(o.stats)}</div>
    <ul>${o.lines.map(l=>`<li>${h(l)}</li>`).join('')}</ul>${use?planUse(r,o,i,use):''}${o.notes.length?`<p class="muted small" style="margin:8px 0 0">${o.notes.map(h).join('<br>')}</p>`:''}</div>`).join('');
}
/* the button that saves a chosen arrangement as real cover. Options that join classes stay preview-only until merge records exist. */
function planUse(r,o,i,use){
  if(r.checked[i]&&r.checked[i].length)return '';
  const joins=o.assignments.filter(a=>a.kind==='merge'&&!a.released).length+o.assignments.filter(a=>a.kind==='merge'&&a.released).length;
  return `<div class="row" style="margin-top:8px"><button class="btn sm" data-a="plan-use" data-d="${h(use.date)}" data-i="${i}">Use this arrangement</button><span class="muted xs">Saves who covers each period${joins?' and which classes join':''}. Teachers and students see it on their phone.</span></div>`;
}
function planCard(date,away,title,canUse){
  let r;try{r=absencePlan(date,away)}catch(e){console.error(e);return `<div class="card"><p class="muted">Could not work out an arrangement for this day. Please tell the Slotify helper.</p></div>`}
  const su=r.summary;if(!su)return '';
  if(!r.impact.length)return `<div class="card"><h3>${h(title)}</h3><p class="muted">No lessons are affected.</p></div>`;
  let o=`<section class="card plan"><h3>${h(title)}</h3>
    <p><b>${plural(su.lessons,'lesson')}</b> in ${plural(su.classes,'class','classes')} need a teacher${su.flexible?` (${su.flexible} flexible, ${su.core} core)`:''}. At the busiest period ${plural(su.peakNeed,'class','classes')} need${su.peakNeed===1?'s':''} cover and <b>${su.peakFree}</b> teacher${su.peakFree===1?' is':'s are'} free.</p>`;
  if(!Object.keys(S.d.mergeRules||{}).length)o+=`<p class="muted small">No joining rules are set yet, so no classes will be joined. Add them under School setup → When classes may join.</p>`;
  const use=canUse?{date}:null;
  if(r.complete)o+=`<p class="muted small">${canUse?'Nothing is saved until you press "Use this arrangement".':'Nothing below is saved or sent. These are ready-made choices to look at.'}</p>`+planOptions(r,use);
  else{o+=`<div class="banner amber">${ic('alert')}<div><b>Not every period can have a teacher.</b> Every rule was tried, and Slotify will not invent one. For these periods no teacher is free and no class can be joined, so the class does self-study (work set for them, not a taught lesson):<ul style="margin:6px 0 0;padding-left:18px">${r.why.map(w=>`<li>${h(w)}</li>`).join('')}</ul></div></div>
    <p class="muted small" style="margin-top:10px">The closest arrangement is below. You can save it, and those periods are recorded as self-study.</p>`+planOptions(r,use)}
  return o+`</section>`;
}
/* classes that are joined on this date, and lessons the students did not get */
function joinsCard(date){
  const ms=(S.d.merges||[]).filter(m=>m.date===date&&m.status!=='cancelled');if(!ms.length)return '';
  const byHost={};for(const m of ms)(byHost[m.host+'|'+m.p]||(byHost[m.host+'|'+m.p]=[])).push(m);
  return `<section class="card"><h3 style="margin:0 0 6px">Classes joined on ${h(niceDate(date))}</h3><div class="col">${Object.values(byHost).sort((a,b)=>a[0].p-b[0].p).map(g=>{const m0=g[0];
    return `<div class="issue"><div class="grow"><b>P${m0.p} · ${h(cName(m0.host))}</b> with ${h(tName(m0.ht))} (${h(sName(m0.hs))}) is joined by ${h(g.map(m=>cName(m.guest)).join(', '))}
      <div class="muted xs">${g.some(m=>m.lesson==='replaced')?'Some of these classes miss their own lesson (tracked below).':'Every class keeps its own subject.'}</div></div>${g.map(m=>`<button class="btn sec sm" data-a="merge-cancel" data-id="${h(m.id)}">Cancel ${h(cName(m.guest))}</button>`).join('')}</div>`}).join('')}</div></section>`;
}
const MISSR={supervised:'Only supervised',self_study:'Self-study',merged:'Joined another lesson'};
function missedCard(){
  const list=(S.d.missed||[]).filter(x=>x.status==='open');
  const done=(S.d.missed||[]).filter(x=>x.status!=='open').length;
  if(!list.length&&!done)return '';
  return `<section class="card" id="sec-missed"><h3 style="margin:0">Lessons to make up <span class="muted">(${list.length})</span></h3><p class="muted small" style="margin:2px 0 8px">Periods where the class did not get its own taught lesson. They stay here until you mark them made up or not needed.</p>
   ${list.length?`<div class="scroll"><table class="tbl"><thead><tr><th>Date</th><th>Class</th><th>Period</th><th>Subject</th><th>Teacher</th><th>What happened</th><th></th></tr></thead><tbody>${list.map(x=>`<tr><td>${h(niceDate(x.date))}</td><td>${h(cName(x.cid))}</td><td>P${x.p}</td><td>${h(x.sid?sName(x.sid):'')}</td><td>${h(x.tid?tName(x.tid):'')}</td><td>${h(MISSR[x.reason]||x.reason)}</td><td style="text-align:right;white-space:nowrap"><button class="btn sm" data-a="missed-set" data-id="${h(x.id)}" data-st="made_up">Made up</button> <button class="btn sec sm" data-a="missed-set" data-id="${h(x.id)}" data-st="waived">Not needed</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Nothing is waiting.</p>'}
   ${done?`<p class="muted xs" style="margin-top:8px">${plural(done,'earlier lesson')} already made up or marked not needed.</p>`:''}</section>`;
}
function whatIfCard(date){
  let o=`<section class="card"><div class="row wrap between"><div><h3 style="margin:0">If someone is away</h3><p class="muted small" style="margin:2px 0 0">A ready answer for each teacher, so a late message ("I can't come") already has an arrangement waiting.</p></div>${S.ui.standby?'':`<button class="btn sec sm" data-a="standby-run">Check everyone</button>`}</div>`;
  if(S.ui.standby){const ctx=engineCtx();let st;try{st=Engine.standby(ctx,date,teacherIds())}catch(e){console.error(e);st={}}
    o+=`<div class="scroll"><table class="tbl"><thead><tr><th>Teacher</th><th>Lessons that day</th><th>Ready answer</th><th></th></tr></thead><tbody>${teacherIds().map(t=>{const x=st[t];if(!x)return '';
      return `<tr><td>${h(tName(t))}</td><td>${x.lessons}</td><td>${!x.lessons?'<span class="muted">No lessons</span>':x.complete?`<span class="badge green">${ic('check')}Ready</span> <span class="muted small">${h(x.best?x.best.label:'')}</span>`:`<span class="badge red">Needs a decision</span>`}</td>
      <td>${x.lessons?`<button class="btn sec sm" data-a="whatif" data-k="${h(t)}">Show</button>`:''}</td></tr>`}).join('')}</tbody></table></div>`}
  o+=`</section>`;
  if(S.ui.whatif&&T(S.ui.whatif))o+=planCard(date,{[S.ui.whatif]:'all'},`If ${tName(S.ui.whatif)} is away all day`)+`<div class="row" style="margin:-4px 0 12px"><button class="btn sec sm" data-a="whatif-clear">Close this</button></div>`;
  return o;
}
function awayOpen(){
  if(!teacherIds().length){toast('Add teachers first, under People & PINs.','err');return}
  modal('Mark someone away',`<label class="f">Teacher<select name="t">${teacherIds().map(t=>opt(t,tName(t)+' ('+t+')')).join('')}</select></label>
  <div class="fgrid"><label class="f">From<input type="date" name="from" value="${h(S.ui.tab==='cover'?S.ui.date:today())}"></label><label class="f">To<span class="hint">Leave empty for one day</span><input type="date" name="to" value=""></label></div>
  ${partPicker('full')}<div class="fgrid">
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
  const when=r.type==='problem'?'':`${h(niceDate(r.from))}${r.to&&r.to!==r.from?' – '+h(niceDate(r.to)):''} · ${partLabel(r.part)}`;
  const st={pending:'<span class="badge amber">Waiting</span>',approved:'<span class="badge green">Approved</span>',declined:'<span class="badge red">Declined</span>',resolved:'<span class="badge green">Sorted</span>'}[r.status]||'';
  return `<div class="item ${r.status!=='pending'&&admin?'dim':''}"><div class="grow col" style="gap:2px"><div><b>${h(RTYPE[r.type]||r.type)}</b> ${st}</div>${admin?`<div class="small">${h(tName(r.tid))}</div>`:''}${when?`<div class="small">${when}</div>`:''}${r.reason?`<div class="small muted">“${h(r.reason)}”</div>`:''}${r.reply?`<div class="small"><b>School:</b> ${h(r.reply)}</div>`:''}<div class="muted xs">Sent ${h(niceTime(r.at))}</div></div>
  ${admin&&r.status==='pending'?`<div class="row wrap">${r.type==='problem'?`<button class="btn sm" data-a="req-resolve" data-r="${h(r.id)}">Mark sorted</button>`:`<button class="btn sec sm" data-a="req-impact" data-r="${h(r.id)}">Check the effect</button><button class="btn sm" data-a="req-arrange" data-r="${h(r.id)}">Approve and arrange cover</button><button class="btn sec sm" data-a="req-approve" data-r="${h(r.id)}">Approve only</button><button class="btn sec sm" data-a="req-decline" data-r="${h(r.id)}">Decline</button>`}</div>`:''}${admin&&r.status==='pending'&&S.ui.impact&&S.ui.impact[r.id]?impactBox(S.ui.impact[r.id]):''}</div>`}
function impactBox(im){
  return `<div class="plan-opt" style="flex-basis:100%;margin-top:8px"><b>If you approve</b><ul style="margin:6px 0 0">${im.days.map(x=>x.err?`<li>${h(niceDate(x.date))}: could not be worked out</li>`:!x.lessons?`<li>${h(niceDate(x.date))}: no lessons are affected</li>`:`<li>${h(niceDate(x.date))}: ${plural(x.lessons,'lesson')} in ${plural(x.classes,'class','classes')} need cover. ${x.complete?'Every period can have a teacher':`${plural(x.self,'period')} would be self-study`}${x.joins?`, ${plural(x.joins,'class','classes')} would join another`:''}.${x.complete&&x.supervised?` ${plural(x.supervised,'period')} would only be supervised.`:''}</li>`).join('')}</ul>${im.more?`<p class="muted xs" style="margin:4px 0 0">${im.more} more day${im.more>1?'s':''} not shown.</p>`:''}</div>`;
}
function swapDesk(){
  const list=(S.d.swaps||[]).filter(w=>w.status==='accepted'&&w.date>=today());if(!list.length)return '';
  return `<section class="card"><h3 style="margin:0 0 6px">Period swaps waiting for you <span class="muted">(${list.length})</span></h3><div class="col">${list.map(w=>`<div class="row between wrap" style="gap:8px"><div class="grow"><b>${h(tName(w.to))}</b> takes <b>${h(tName(w.from))}</b>'s period<div class="small">${h(swapLine(w))}</div>${w.reason?`<div class="small muted">“${h(w.reason)}”</div>`:''}</div><span class="row"><button class="btn sm" data-a="swap-ok" data-id="${h(w.id)}">Approve</button><button class="btn sec sm" data-a="swap-rej" data-id="${h(w.id)}">Not approved</button></span></div>`).join('')}</div></section>`;
}
function delegCard(){
  const dl=(S.d.delegations||[])[0];const me=S.me.role==='admin'&&!S.ui.as;
  if(!me)return dl&&S.me.deputy?`<div class="banner amber">${ic('key')}<div><b>You are standing in for the principal until ${h(niceDate(dl.to))}.</b> You can approve leave, arrange cover and post notices. Settings, people and PINs stay with the principal.</div></div>`:'';
  const ts=teacherIds();
  return `<section class="card col g3"><div><h3 style="margin:0">When the principal is away</h3><p class="muted small" style="margin:2px 0 0">Choose a teacher to take over approvals and cover while you are away. They can not change settings, people or PINs. You can end it any time.</p></div>
   ${dl?`<div class="row between wrap"><div><b>${h(tName(dl.delegate))}</b> stands in from ${h(niceDate(dl.from))} to ${h(niceDate(dl.to))}</div><button class="btn sec sm" data-a="deleg-end">End it</button></div>`:''}
   <form id="dgf" class="fgrid" onsubmit="return false"><label class="f">Teacher<select name="dt">${ts.map(t=>opt(t,tName(t))).join('')}</select></label><label class="f">First day<input type="date" name="df" value="${today()}"></label><label class="f">Last day<input type="date" name="dto" value=""></label></form>
   <div><button class="btn sm" data-a="deleg-save">${dl?'Change the stand-in':'Name a stand-in'}</button></div></section>`;
}
function aRequests(){const all=reqList();const pend=all.filter(r=>r.status==='pending'),done=all.filter(r=>r.status!=='pending').slice(0,40);
  return notifCard()+delegCard()+swapDesk()+`<div class="top"><div><h1>Approval centre</h1><p class="muted small">Leave, "not coming today" and timetable problems sent by teachers. "Check the effect" shows what approving would mean for the whole school before you decide. Nothing is saved until you press a button.</p></div></div>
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
const slipBadge=p=>{if(!needsSlip(p))return '';const s=slipState(p);return `<span class="badge ${s.cls}">${h(s.label)}</span>`};
function aPeople(){
  const role=S.ui.ptab;if(role==='slips')return aSlips();
  const q=norm(S.ui.pq||'');let ids=people(role).filter(id=>!q||norm(id).includes(q)||norm(S.d.people[id].name).includes(q));
  const noClass=role==='student'?people('student').filter(id=>S.d.people[id].active&&(!S.d.people[id].class_id||!S.d.classes[S.d.people[id].class_id])):[];
  if(role==='student'&&S.ui.pf==='noclass')ids=ids.filter(id=>noClass.includes(id));
  const loc=p=>p.locked?'<span class="badge red">Locked</span>':p.last_login?`<span class="badge green">Signed in</span>`:'<span class="badge grey">Not yet</span>';
  let rows='';
  for(const id of ids){const p=S.d.people[id];
    const info=role==='student'?(p.class_id&&S.d.classes[p.class_id]?h(cName(p.class_id)):'<span class="badge red">No class</span>'):role==='teacher'?((p.subjects||[]).length?h((p.subjects||[]).map(sShort).join(', ')):'<span class="badge amber">No subjects</span>'):'';
    rows+=`<tr${p.active?'':' style="opacity:.55"'}><td class="b">${h(id)}</td><td>${h(p.name)}</td>${role!=='admin'?`<td class="small">${info}</td>`:''}${role==='student'?`<td>${h(p.roll||'')}</td>`:''}${role==='teacher'?`<td>${teacherWeekCount('live',id)}</td>`:''}<td>${p.active?loc(p):'<span class="badge grey">Switched off</span>'}</td>${role!=='admin'?`<td>${p.active?slipBadge(p):''}</td>`:''}<td style="text-align:right;white-space:nowrap">${role!=='admin'?`<button class="btn ghost sm" data-a="preview-as" data-k="${h(id)}">${ic('eye','s')}Their view</button>`:''}<button class="btn ghost sm" data-a="pin-reset" data-k="${h(id)}">New PIN</button><button class="btn ghost sm" data-a="person-edit" data-k="${h(id)}">Edit</button></td></tr>`}
  const head=role==='student'?['School ID','Name','Class','Roll','Sign-in','PIN slip']:role==='teacher'?['School ID','Name','Subjects','Periods / week','Sign-in','PIN slip']:['School ID','Name','Sign-in'];
  const ss=slipStats();
  return `<div class="top"><div><h1>People & PINs</h1><p class="muted small">Everyone signs in with their School ID and a PIN. Slotify makes the School ID and a 6-digit first PIN for each new person. Print the PIN slips, hand them out, and tick them off. On first sign-in, each person picks their own PIN.</p></div></div>
  <div class="row wrap between"><div class="tabsline">${Object.entries(ROLEL).map(([k,l])=>`<button class="chip ${role===k?'on':''}" data-a="ptab" data-k="${k}">${l} (${people(k).length})</button>`).join('')}<button class="chip ${role==='slips'?'on':''}" data-a="ptab" data-k="slips">${ic('print','s')}PIN slips${ss.pending.length?` <span class="badge amber">${ss.pending.length} pending</span>`:''}</button></div>
  <div class="row wrap">${role!=='admin'?`<button class="btn sec" data-a="ocr-open">${ic('paste')}Upload photo or document</button>`:''}<button class="btn sec" data-a="people-paste">${ic('paste')}Paste from Excel</button><button class="btn" data-a="person-edit">${ic('plus')}Add ${role==='student'?'student':role==='teacher'?'teacher':'admin'}</button></div></div>
  <label class="row small b" style="max-width:420px">Find <input type="text" id="pq" value="${h(S.ui.pq||'')}" placeholder="Name or School ID — e.g. someone who forgot their ID" autocomplete="off"></label>
  ${role==='student'&&!classIds().length?`<div class="banner amber">${ic('alert')}<div>Add classes under School setup first, so each student can be put in a class.</div></div>`:''}
  ${role!=='admin'?peopleHealth(role,noClass):''}
  ${ids.length?`<div class="card flat scroll"><table class="tbl"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`:`<div class="card"><div class="empty">${ic('users')}<p>${q||S.ui.pf?'Nobody matches.':`No ${ROLEL[role].toLowerCase()} yet.`}</p>${!q&&!S.ui.pf&&role!=='admin'?`<button class="btn" data-a="ocr-open">Upload a photo of the ${role==='student'?'class register':'staff list'}</button>`:''}</div></div>`}
  <p class="muted xs">Forgot PIN or locked out? Press "New PIN" and give them the new slip. Their old PIN stops working at once.</p>
  ${role!=='admin'?importHistory():''}`}
/* checks on the saved records: IDs, PINs, classes, slips */
function peopleHealth(role,noClass){
  const list=people(role).map(id=>S.d.people[id]).filter(p=>p.active);if(!list.length)return '';
  const ss=slipStats(role);const odd=people(role).filter(id=>!new RegExp('^'+(role==='student'?'STU':'TCH')+'-').test(id));
  const noSub=role==='teacher'?list.filter(p=>!(p.subjects||[]).length).length:0;
  const items=[`<span><b>${list.length}</b> of ${list.length} have a School ID</span>`,`<span><b>${list.length}</b> of ${list.length} have a PIN</span>`,
    role==='student'?`<span class="${noClass.length?'warn':''}"><b>${list.length-noClass.length}</b> of ${list.length} in a class</span>`:`<span class="${noSub?'warn':''}"><b>${list.length-noSub}</b> of ${list.length} have subjects</span>`,
    `<span class="${ss.pending.length?'warn':''}"><b>${ss.done}</b> of ${ss.total} PIN slips handed out or used</span>`];
  return `<div class="health">${items.join('')}${noClass.length?`<button class="btn ${S.ui.pf==='noclass'?'':'sec'} sm" data-a="pfilter" data-k="${S.ui.pf==='noclass'?'':'noclass'}">${S.ui.pf==='noclass'?'Show everyone':`Show the ${noClass.length} without a class`}</button>`:''}${ss.pending.length?`<button class="btn sec sm" data-a="ptab" data-k="slips" data-f="pending">View pending slips</button>`:''}${odd.length?`<span class="muted xs">${plural(odd.length,'School ID')} use another style (e.g. ${h(odd[0])}). That's fine — Slotify never changes existing IDs.</span>`:''}</div>`}
function importHistory(){const list=S.d.imports||[];if(!list.length)return '';
  return `<details class="card flat"><summary class="b">Import history (${list.length})</summary><div class="scroll"><table class="tbl"><thead><tr><th>When</th><th>Files</th><th>Found</th><th>Added</th><th>Skipped</th><th>Status</th><th>By</th></tr></thead><tbody>${list.map(i=>`<tr><td>${h(niceTime(i.at))}</td><td class="small">${h((i.files||[]).map(f=>f.name).join(', ')||'Typed or pasted list')}</td><td>${i.detected}</td><td>${i.imported}</td><td>${i.skipped}</td><td><span class="badge ${i.status==='done'?'green':'amber'}">${i.status==='done'?'Done':'Not finished'}</span></td><td class="small">${h(i.by||'')}</td></tr>`).join('')}</tbody></table></div></details>`}
/* ----- PIN slips: print, hand out, tick off ----- */
function slipRows(){const f=S.ui.sf||'pending',r=S.ui.sr||'all',c=S.ui.sc||'';
  return Object.entries(S.d.people).filter(([,p])=>needsSlip(p)&&(r==='all'||p.role===r)&&(!c||p.class_id===c)).map(([id,p])=>({id,p,s:slipState(p)}))
    .filter(x=>f==='all'||(f==='pending'&&!x.s.done)||x.s.k===f)
    .sort((a,b)=>(a.p.role+cName(a.p.class_id)).localeCompare(b.p.role+cName(b.p.class_id),undefined,{numeric:true})||String(a.p.roll||'').localeCompare(String(b.p.roll||''),undefined,{numeric:true})||a.p.name.localeCompare(b.p.name))}
function aSlips(){
  const ss=slipStats(),rows=slipRows();const sel=S.ui.sel||(S.ui.sel=new Set());for(const id of [...sel])if(!S.d.people[id])sel.delete(id);
  const tile=(n,l,c)=>`<div class="tile ${c||''}"><span class="stat">${n}</span><span class="small">${l}</span></div>`;
  const allSel=rows.length&&rows.every(x=>sel.has(x.id));
  return `<div class="top"><div><h1>PIN slips</h1><p class="muted small">Each slip has the person's School ID and a first PIN. <b>1.</b> Print the slips. <b>2.</b> Hand them out. <b>3.</b> Tick “Handed out”. Printing alone does not count as handed out. People who have already signed in and chosen their own PIN don't need a slip.</p></div><button class="btn ghost sm" data-a="ptab" data-k="${S.ui.sr==='teacher'?'teacher':'student'}">${ic('left','s')}Back to people</button></div>
  <div class="tiles">${tile(ss.total,'Students and teachers')}${tile(ss.total,'Have a PIN')}${tile(ss.printed,'Slips printed')}${tile(ss.handed,'Handed out')}${tile(ss.own,'Signed in with own PIN','')}${tile(ss.pending.length,'Still pending',ss.pending.length?'warn':'ok')}</div>
  ${ss.pending.length?`<div class="banner amber">${ic('info')}<div><b>${plural(ss.pending.length,'PIN slip')} ${ss.pending.length===1?'is':'are'} still pending distribution.</b> ${ss.pending.length&&S.ui.sf!=='pending'?'<button class="btn ghost sm" data-a="sfilter" data-f="pending">View pending</button>':''}</div></div>`:ss.total?`<div class="banner green">${ic('check')}<div><b>All PIN slips are handed out.</b> This step on the Today page is complete.</div></div>`:''}
  <div class="row wrap between"><div class="row wrap">${seg('sr',[['student','Students'],['teacher','Teachers'],['all','Both']],S.ui.sr||'all')}
   <select data-ch="sclass" style="width:auto" aria-label="Class"><option value="">All classes</option>${classIds().map(c=>opt(c,'Class '+cName(c),S.ui.sc===c)).join('')}</select>
   <select data-ch="sfilt" style="width:auto" aria-label="Show">${[['pending','Pending (not handed out)'],['none','Not printed yet'],['printed','Printed, not handed out'],['handed','Handed out'],['own','Own PIN chosen'],['all','Everyone']].map(([k,l])=>opt(k,l,(S.ui.sf||'pending')===k)).join('')}</select></div>
   <span class="small muted">${plural(rows.length,'person','people')} shown</span></div>
  <div class="bulk" role="region" aria-label="Selected"><b>${sel.size} selected</b>
   <button class="btn sec sm" data-a="sel-all" ${rows.length?'':'disabled'}>${allSel?'Clear selection':'Select all shown'}</button>
   <button class="btn sm" data-a="slips-issue" ${sel.size?'':'disabled'}>${ic('print','s')}Print or download slips</button>
   <button class="btn sec sm" data-a="mark-handed" data-v="1" ${sel.size?'':'disabled'}>${ic('check','s')}Mark as handed out</button>
   <button class="btn ghost sm" data-a="mark-handed" data-v="0" ${sel.size?'':'disabled'}>Undo handed out</button></div>
  ${rows.length?`<div class="card flat scroll"><table class="tbl"><thead><tr><th><input type="checkbox" data-a="sel-all" aria-label="Select all shown" ${allSel?'checked':''}></th><th>Name</th><th>Class</th><th>School ID</th><th>PIN</th><th>Slip</th><th>Handed out</th><th></th></tr></thead><tbody>${rows.map(({id,p,s})=>`<tr><td><input type="checkbox" data-a="sel" data-k="${h(id)}" aria-label="Select ${h(p.name)}" ${sel.has(id)?'checked':''}></td><td class="b">${h(p.name)}${p.role==='teacher'?' <span class="badge grey">Teacher</span>':''}</td><td>${p.role==='student'?(p.class_id?h(cName(p.class_id)):'<span class="badge red">No class</span>'):'—'}</td><td>${h(id)}</td><td class="small">${p.must_change?'First PIN (not used yet)':'Own PIN'}${p.locked?' <span class="badge red">Locked</span>':''}</td><td><span class="badge ${s.cls}">${h(s.label)}</span>${p.printed?`<div class="muted xs">Printed ${h(niceTime(p.printed))}</div>`:''}</td><td class="small">${p.handed?`${h(niceTime(p.handed))}${p.handed_by?' · '+h(p.handed_by):''}`:'—'}</td><td style="white-space:nowrap;text-align:right">${p.must_change?`<button class="btn ghost sm" data-a="slips-issue" data-k="${h(id)}">${ic('print','s')}Slip</button>`:''}${s.k==='own'?'':p.handed?`<button class="btn ghost sm" data-a="mark-handed" data-v="0" data-k="${h(id)}">Undo</button>`:`<button class="btn sec sm" data-a="mark-handed" data-v="1" data-k="${h(id)}">Handed out</button>`}</td></tr>`).join('')}</tbody></table></div>`
   :`<div class="card"><div class="empty">${ic('check')}<p>${ss.total?'Nobody here — try "Everyone" or another class.':'Add teachers and students first.'}</p></div></div>`}
  <p class="muted xs">PINs are stored scrambled and can't be read back, so printing a slip makes a new first PIN for that person. Their old first PIN (never used) stops working. Slips marked “Handed out” are never replaced unless you say so.</p>`}
function personOpen(id){const p=id?S.d.people[id]:{role:S.ui.ptab==='slips'?'student':S.ui.ptab,subjects:[],active:true};if(id&&!p)return;const role=p.role;
  const hint={teacher:'TCH-0231',student:'STU-2026-0451',admin:'ADM-0002'}[role];
  modal(`${id?'Edit':'Add'} ${role}`,`<div class="fgrid"><label class="f">School ID<span class="hint">${id?'School IDs never change':role==='admin'?'Letters, numbers and - only':'Leave empty — Slotify makes the next free ID'}</span><input type="text" name="id" maxlength="40" value="${h(id||'')}" ${id?'readonly':''} placeholder="${role==='admin'?hint:'Made for you'}" autocapitalize="characters"></label><label class="f">Name<input type="text" name="name" maxlength="80" value="${h(p.name||'')}"></label></div>
  ${role==='student'?`<div class="fgrid"><label class="f">Class<select name="class_id">${opt('','— Choose —',!p.class_id)}${classIds().map(c=>opt(c,cName(c),p.class_id===c)).join('')}</select></label><label class="f">Roll number (optional)<input type="text" name="roll" maxlength="12" value="${h(p.roll||'')}"></label></div>`:''}
  ${role==='teacher'?`<fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">Subjects they teach</legend><div class="row wrap">${subjectIds().map(s=>`<label class="check"><input type="checkbox" name="subs" value="${h(s)}" ${(p.subjects||[]).includes(s)?'checked':''}>${h(sName(s))}</label>`).join('')||'<span class="muted small">Add subjects under School setup first</span>'}</div></fieldset><label class="f">Most periods a day (optional)<input type="number" name="max" min="0" max="14" value="${h(p.maxPerDay||'')}"></label>`:''}
  ${id?`<label class="check"><input type="checkbox" name="active" ${p.active?'checked':''}> Can sign in (untick when someone leaves the school)</label>`:'<p class="muted small">A School ID and a 6-digit first PIN are made when you save. You can print the slip straight away.</p>'}
  <input type="hidden" name="role" value="${h(role)}"><input type="hidden" name="old" value="${h(id||'')}">`,
  `${id&&id!==S.me.id?'<button class="btn danger sec" data-a="person-del">Delete</button>':''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="person-save">Save</button>`);
}
const PPASTE={teacher:{cols:'School ID · Name · Subjects (separate with ;) · Most periods a day',ex:'TCH-0231, Ms. Rajni Sharma, Maths; Science, 6'},
  student:{cols:'School ID · Name · Class',ex:'STU-2026-0451, Aarav Patil, 7-C'},admin:{cols:'School ID · Name',ex:'ADM-0002, Mr. Dinesh Bhosale'}};
function peoplePasteOpen(){const r=S.ui.ptab==='slips'?'student':S.ui.ptab;const c=PPASTE[r];
  modal(`Paste ${ROLEL[r].toLowerCase()} from Excel`,`<p class="small">Copy the rows from Excel or Google Sheets and paste them here. Columns in this order:</p><p class="small b">${c.cols}</p><p class="muted xs">Example: <code>${h(c.ex)}</code>. People already in the list are updated and keep their PIN. New people get a PIN slip.${r!=='admin'?' Only have names, no School IDs? Use <b>Upload photo or document</b> instead — you can type or paste names there and Slotify makes the IDs.':''}</p><textarea name="txt"></textarea>`,
  `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="people-import">Add these</button>`,{wide:true})}
/* slips with first PINs, ready to print or download. ids get marked "printed" when printed or downloaded */
function pinSlips(list,note){
  S.slips=list;
  modal(`PIN slips (${list.length})`,`${note||''}<div class="banner amber">${ic('alert')}<div><b>Print or download these now.</b> For safety, PINs are shown only once. Printing does not mark slips as handed out — tick “Handed out” in People & PINs → PIN slips when you give them.</div></div>
  <div class="scroll"><table class="tbl"><thead><tr><th>School ID</th><th>Name</th><th>Class</th><th>First PIN</th></tr></thead><tbody>${list.map(x=>`<tr><td class="b">${h(x.id)}</td><td>${h(x.name)}</td><td>${x.class_id?h(cName(x.class_id)):(x.role==='teacher'?'Teacher':'')}</td><td class="pinbox">${h(x.pin)}</td></tr>`).join('')}</tbody></table></div>`,
  `<button class="btn sec" data-a="slips-copy">Copy for Excel</button><button class="btn sec" data-a="slips-pdf">${ic('down')}Download PDF</button><button class="btn sec" data-a="pinslips-print">${ic('print')}Print slips</button><button class="btn" data-a="slips-done">Done</button>`,{wide:true,nofocus:true});
}

/* ----- setup ----- */
const SUBK={theory:'Classroom',lab:'Needs a lab',sports:'Sports / ground',activity:'Activity'};
const ROOMK={class:'Classroom',lab:'Lab',ground:'Ground / court',hall:'Hall',other:'Other'};
function aSetup(){const p=P();
  let o=`<div class="top"><div><h1>School setup</h1><p class="muted small">Do this once a year. Teachers and students are under People & PINs.</p></div></div>`;
  o+=`<section class="card col g3"><div class="row between wrap"><div><h2>School and bell times</h2><p class="muted small">${p?`${h(p.days.join(', '))} · ${plural(p.periods.length,'period')} from ${h(p.periods[0]?.start)} to ${h(p.periods[p.periods.length-1]?.end)}${p.satPeriods&&p.days.includes('Sat')?` · Saturday ${p.satPeriods}`:''}`:'Not set yet'}</p></div><button class="btn ${p?'sec':''}" data-a="prof-open">${p?'Edit':'Set up'}</button></div>
   ${p?`<div class="row wrap">${p.periods.map((x,i)=>`<span class="badge grey">P${i+1} ${h(x.start)}</span>${(p.breaks||[]).filter(b=>+b.after===i+1).map(b=>`<span class="badge amber">${h(b.label)} ${h(b.start)}</span>`).join('')}`).join('')}</div><p class="muted xs">Rules: ${p.noSportsAfterLunch?'no sports after lunch':'sports any time'} · max ${h(p.maxPerDay||'–')} periods a day per teacher · max ${h(p.maxInRow||'–')} in a row</p>`:''}</section>`;
  const dc=dataChecks();const dcN={err:dc.filter(x=>x.lvl==='err').length,warn:dc.filter(x=>x.lvl==='warn').length,info:dc.filter(x=>x.lvl==='info').length};
  const dcRow=x=>`<div class="issue lvl-${x.lvl}">${dotH(x.lvl,'inline')}<div class="grow"><b>${h(x.title)}</b><div>${h(x.msg)}</div><div class="muted xs">Why it matters: ${h(x.why)}</div><div class="muted xs">What to do: ${h(x.fix)}</div></div>${x.go&&x.go!=='top'?`<button class="btn sec sm" data-a="dc-go" data-g="${h(x.go)}">Open</button>`:''}</div>`;
  o+=`<section class="card col g3" id="sec-check"><div class="row between wrap"><div><h2>School data check</h2><p class="muted small">Slotify reads your setup and tells you what is missing or odd. Nothing here changes by itself.</p></div><div class="row wrap">${dcN.err?`<span class="badge red">${dcN.err} must fix</span>`:''}${dcN.warn?`<span class="badge amber">${dcN.warn} to check</span>`:''}${dcN.info?`<span class="badge">${dcN.info} for your information</span>`:''}${dc.length?'':`<span class="badge green">All good</span>`}</div></div>${dc.filter(x=>x.lvl!=='info').length?`<div class="col">${dc.filter(x=>x.lvl!=='info').map(dcRow).join('')}</div>`:''}${dcN.info?`<details class="chk"><summary><b>${plural(dcN.info,'item')} for your information</b> <span class="muted xs">Nothing to fix</span></summary><div class="col">${dc.filter(x=>x.lvl==='info').map(dcRow).join('')}</div></details>`:''}</section>`;
  const sec=(e,title,hint,head,rows,n)=>`<section class="card col g3" id="sec-${e}"><div class="row between wrap"><div><h2>${title} <span class="muted">(${n})</span></h2><p class="muted small">${hint}</p></div><div class="row wrap"><button class="btn sec sm" data-a="ent-paste" data-e="${e}">${ic('paste','s')}Paste from Excel</button><button class="btn sm" data-a="ent-edit" data-e="${e}">${ic('plus','s')}Add</button></div></div>${n?`<div class="scroll"><table class="tbl"><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`:''}</section>`;
  o+=sec('subjects','Subjects','Mark subjects that need a lab or the ground, so Slotify can check rooms and the after-lunch sports rule. Mark Revision, PT, Activity and similar as “Any teacher” if any teacher may take them.',['Subject','Short','Type','Who can teach'],subjectIds().map(s=>{const x=SUB(s);return `<tr><td><span class="badge ${subjColor(s)}">${h(x.name)}</span></td><td>${h(x.short||'')}</td><td>${h(SUBK[x.kind]||'')}</td><td class="small">${x.open?'<span class="badge">Any teacher</span>':`${teacherIds().filter(t=>(T(t).subjects||[]).includes(s)).length} listed`}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="subjects" data-k="${h(s)}">Edit</button></td></tr>`}).join(''),subjectIds().length);
  o+=sec('classes','Classes','One row per section. The number of students comes from the student list under People & PINs, so it is always up to date.',['Class','Students (from the list)','Class teacher'],classIds().map(c=>{const x=S.d.classes[c];return `<tr><td class="b">${h(x.name)}</td><td>${h(x.strength||'')}</td><td>${h(x.ct?tName(x.ct):'')}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="classes" data-k="${h(c)}">Edit</button></td></tr>`}).join(''),classIds().length);
  o+=sec('rooms','Rooms, labs and grounds','Labs, the ground, a hall, and classrooms. Add a classroom with how many students it holds, so Slotify can check that joined classes fit.',['Room','Type','Holds','Used by'],roomIds().map(r=>{const x=S.d.rooms[r];return `<tr><td class="b">${h(x.name)}</td><td>${h(ROOMK[x.type]||'')}</td><td>${h(x.capacity||'')}</td><td>${x.shared?'Several classes at once':(x.home&&S.d.classes[x.home]?'Class '+h(S.d.classes[x.home].name):'')}</td><td style="text-align:right"><button class="btn ghost sm" data-a="ent-edit" data-e="rooms" data-k="${h(r)}">Edit</button></td></tr>`}).join(''),roomIds().length);
  const mr=S.d.mergeRules||{};const mrIds=Object.keys(mr).filter(x=>SUB(x)).sort((a,b)=>sName(a).localeCompare(sName(b)));
  o+=`<section class="card col g3" id="sec-merge"><div class="row between wrap"><div><h2>When classes may join <span class="muted">(${mrIds.length})</span></h2><p class="muted small">If a teacher is away and nobody is free, Slotify can suggest joining classes for one period. Say here which subjects allow it and which classes may join. Slotify also checks that the room is big enough.</p></div><button class="btn sm" data-a="merge-edit">${ic('plus','s')}Add a rule</button></div>${mrIds.length?`<div class="scroll"><table class="tbl"><thead><tr><th>Subject</th><th>Classes that may join</th><th>Most students together</th></tr></thead><tbody>${mrIds.map(sid=>{const r=mr[sid];return `<tr><td class="b">${h(sName(sid))}</td><td>${(r.classes||[]).length?h(r.classes.map(c=>S.d.classes[c]?S.d.classes[c].name:c).join(', ')):'Any class'}${r.gap==null?'':`<div class="muted xs">${+r.gap>=99?'even senior with junior':'up to '+h(r.gap)+' classes apart'}</div>`}</td><td>${r.max?h(r.max):'The room\'s limit'}</td><td style="text-align:right"><button class="btn ghost sm" data-a="merge-edit" data-k="${h(sid)}">Edit</button></td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty small">No rules yet. Until you add one, Slotify will not suggest joining classes.</div>`}</section>`;
  const au=S.d.audit||[];const AL={publish:'Published the timetable',restore_draft:'Brought back an old version as draft',absence_set:'Marked a teacher away',absence_delete:'Removed an absence',cover_set:'Changed cover',person_delete:'Deleted a person',pin_reset:'Made a new PIN',settings_saved:'Changed school times or rules',allow_subject:'Changed who may teach a subject',merge_rule_save:'Saved a joining rule',merge_rule_delete:'Removed a joining rule'};
  const alab=a=>AL[a.action]||(a.action.startsWith('save_')?'Saved a '+({subjects:'subject',classes:'class',rooms:'room'}[a.action.slice(5)]||'item'):a.action.startsWith('delete_')?'Deleted a '+({subjects:'subject',classes:'class',rooms:'room'}[a.action.slice(7)]||'item'):a.action);
  o+=`<section class="card col g3"><div><h2>Recent changes</h2><p class="muted small">Who changed what. Slotify keeps this list so nothing happens in secret.</p></div>${au.length?`<details class="chk"><summary><b>Show the last ${au.length}</b></summary><div class="scroll"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${au.map(a=>`<tr><td class="small">${h(niceTime(a.at))}</td><td>${h(a.by)}</td><td>${h(alab(a))}${a.target?` · <span class="muted">${h(a.target)}</span>`:''}</td></tr>`).join('')}</tbody></table></div></details>`:`<div class="empty small">Nothing yet.</div>`}</section>`;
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
  if(e==='subjects')body=`<label class="f">Subject name<input type="text" name="name" maxlength="40" value="${h(x.name||'')}" placeholder="e.g. Science"></label><div class="fgrid"><label class="f">Short name<input type="text" name="short" maxlength="8" value="${h(x.short||'')}" placeholder="Sci"></label><label class="f">Type<select name="kind">${Object.entries(SUBK).map(([k,l])=>opt(k,l,(x.kind||'theory')===k)).join('')}</select></label></div>`+`<label class="check"><input type="checkbox" name="open" ${x.open?'checked':''}> Any teacher can take this (e.g. Revision, PT, Activity, Library)</label><p class="muted xs">When ticked, Slotify stops warning that a teacher “doesn't usually teach” this subject.</p>`;
  if(e==='classes')body=`<div class="fgrid"><label class="f">Class and section<input type="text" name="name" maxlength="20" value="${h(x.name||'')}" placeholder="7-C"></label><label class="f">Students<input type="number" name="strength" min="0" max="200" value="${h(x.strength||'')}"></label></div><label class="f">Class teacher<select name="ct">${opt('','—',!x.ct)}${teacherIds().map(t=>opt(t,tName(t),x.ct===t)).join('')}</select></label>`;
  if(e==='rooms')body=`<div class="fgrid"><label class="f">Name<input type="text" name="name" maxlength="40" value="${h(x.name||'')}" placeholder="Science Lab 1"></label><label class="f">Type<select name="type">${Object.entries(ROOMK).map(([k,l])=>opt(k,l,(x.type||'lab')===k)).join('')}</select></label><label class="f">Holds how many students<input type="number" name="capacity" min="0" max="2000" value="${h(x.capacity||'')}"></label></div><label class="f">Belongs to a class<span class="hint">Only for a classroom that one class uses every day. Leave empty otherwise.</span><select name="home">${opt('','—',!x.home)}${classIds().map(c=>opt(c,'Class '+cName(c),x.home===c)).join('')}</select></label><label class="check"><input type="checkbox" name="shared" ${x.shared?'checked':''}> Several classes can use it at once (ground, hall)</label>`;
  const one={subjects:'subject',classes:'class',rooms:'room'}[e];
  modal(`${id?'Edit':'Add'} ${one}`,body+`<input type="hidden" name="_e" value="${e}"><input type="hidden" name="_id" value="${h(id||'')}">`,`${id?`<button class="btn danger sec" data-a="ent-del">Delete</button>`:''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="ent-save">Save</button>`);
}
function mergeOpen(sid){const r=sid?mergeRuleOf(sid):null;const subs=subjectIds().filter(x=>!mergeRuleOf(x)||x===sid);
  if(!sid&&!subs.length){toast('Every subject already has a rule.');return}
  modal(sid?`Joining rule · ${sName(sid)}`:'Add a joining rule',`<label class="f">Subject<select name="subj" ${sid?'disabled':''}>${subs.map(x=>opt(x,sName(x),x===sid)).join('')}</select></label>
  <fieldset class="col" style="border:1px solid var(--line);border-radius:12px;padding:10px"><legend class="small b">Which classes may join</legend><label class="check"><input type="checkbox" name="anycls" ${!r||!(r.classes||[]).length?'checked':''}> Any class (tick this for subjects every class can share)</label><div class="row wrap">${classIds().map(c=>`<label class="check"><input type="checkbox" name="cls" value="${h(c)}" ${r&&(r.classes||[]).includes(c)?'checked':''}>${h(cName(c))}</label>`).join('')}</div><p class="muted xs">If "Any class" is ticked, the classes you tick below are ignored.</p></fieldset>
  <label class="f">Which classes may sit together<span class="hint">Usually only neighbouring classes (like 4 with 5). Activity can be any classes, senior and junior together.</span><select name="gap"><option value="" ${r&&r.gap!=null?'':'selected'}>Neighbouring classes only (usual)</option><option value="99" ${r&&+r.gap===99?'selected':''}>Any classes, even senior with junior</option><option value="2" ${r&&+r.gap===2?'selected':''}>Up to 2 classes apart</option></select></label>
  <label class="f">Most students together<span class="hint">Leave empty to use the size of the room.</span><input type="number" name="max" min="0" max="500" value="${h(r?.max||'')}"></label>
  <label class="f">Note (optional)<input type="text" name="note" maxlength="200" value="${h(r?.note||'')}" placeholder="e.g. Classes 1 to 3 may join for Maths"></label><input type="hidden" name="_sid" value="${h(sid||'')}">`,
  `${sid?`<button class="btn danger sec" data-a="merge-del">Remove rule</button>`:''}<span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="merge-save">Save</button>`)}
const PASTE={
  subjects:{title:'Paste subjects',cols:'Subject · Short name · Type (classroom, lab, sports, activity)',ex:'Science, Sci, lab'},
  classes:{title:'Paste classes',cols:'Class · Students · Class teacher ID',ex:'7-C, 42, TCH-0231'},
  rooms:{title:'Paste rooms',cols:'Room · Type (classroom, lab, ground, hall) · Holds',ex:'Science Lab 1, lab, 30'}};
function pasteOpen(e){const c=PASTE[e];modal(c.title,`<p class="small">Copy the rows from Excel or Google Sheets and paste them here. Columns in this order:</p><p class="small b">${c.cols}</p><p class="muted xs">Example: <code>${h(c.ex)}</code>. Rows with a name already in the list are updated.</p><textarea name="txt"></textarea><input type="hidden" name="_e" value="${e}">`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="paste-save">Add these</button>`,{wide:true})}
const kindOf=s=>{const n=norm(s);return n.startsWith('lab')?'lab':(n.startsWith('sport')||n.startsWith('pt')||n.startsWith('ground'))?'sports':n.startsWith('act')?'activity':'theory'};
async function importChunks(kind,rows){let out=[];for(let i=0;i<rows.length;i+=40){const r=await call('slotify_import',{p_kind:kind,p_rows:rows.slice(i,i+40)});if(!r.ok)return{ok:false,out};out=out.concat(r.data||[])}return{ok:true,out}}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

/* ----- adding one person without typing a School ID ----- */
async function addPerson(row){
  let r;try{r=await rpc('slotify_import_people',{p_token:S.token,p_rows:[row],p_meta:{history:'no',detected:1}})}
  catch(e){if(e.code==='signed_out'){signOut(true);return}toast(errMsg(e),'err');return}
  await refreshFresh();const x=r.results[0]||{};
  if(x.status==='created'){pinSlips([{id:x.id,name:x.name,role:x.role,class_id:x.class_id,pin:x.pin}],`<div class="banner green">${ic('check')}<div><b>${h(x.name)} added with School ID ${h(x.id)}.</b></div></div>`);return}
  if(x.status==='possible_duplicate'){confirmBox(`This ${row.role} may already exist`,`${x.name} is already registered as ${x.id}${x.class_id?' in Class '+cName(x.class_id):''}. Please review the existing record before creating a new one. Create a new, separate record anyway?`,'Create new record',()=>addPerson({...row,allow_duplicate:true}),false);return}
  toast({needs_class:'Choose a class for the student.',bad_name:'That name has no letters in it.',needs_role:'Choose student or teacher.'}[x.status]||'Not added.','err');
}
/* ----- PIN slips: make first PINs for printing ----- */
function issueSlipsOpen(ids){
  const ppl=ids.map(id=>[id,S.d.people[id]]).filter(([,p])=>p&&needsSlip(p));if(!ppl.length){toast('Select people first.','err');return}
  const own=ppl.filter(([,p])=>!p.must_change),handed=ppl.filter(([,p])=>p.must_change&&p.handed),go=ppl.filter(([,p])=>p.must_change&&!p.handed);
  S.slipReq={go:go.map(x=>x[0]),handed:handed.map(x=>x[0])};
  modal('Print PIN slips',`<p><b>${plural(go.length,'slip')}</b> will be made${go.length?` for ${h(go.slice(0,6).map(([,p])=>p.name).join(', '))}${go.length>6?'…':''}`:''}.</p>
   <div class="banner">${ic('info')}<div>PINs are stored scrambled and can't be read back, so each slip gets a <b>new first PIN</b>. The person's old first PIN — which they have not used yet — stops working. Nobody's own chosen PIN is ever changed.</div></div>
   ${own.length?`<p class="small">${plural(own.length,'person','people')} already signed in and chose their own PIN — no slip needed, skipped.</p>`:''}
   ${handed.length?`<label class="check"><input type="checkbox" name="replace"> Also make new slips for the ${plural(handed.length,'person','people')} whose slip is marked “Handed out” (${h(handed.slice(0,4).map(([,p])=>p.name).join(', '))}${handed.length>4?'…':''}). Their old slip stops working.</label>`:''}
   <p class="muted xs">Printing or downloading does not mark slips as handed out. Tick “Handed out” when you give each slip.</p>`,
   `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="slips-issue-go">${ic('print')}Make slips</button>`,{nofocus:true});
}
async function issueSlipsGo(){
  const q=S.slipReq;if(!q)return;const rep=!!fv('replace');const ids=rep?[...q.go,...q.handed]:q.go;if(!ids.length){toast('Nothing to print — tick the box to replace handed-out slips.','err');return}
  const made=[],skipped=[];
  for(let i=0;i<ids.length;i+=150){try{const r=await rpc('slotify_issue_slips',{p_token:S.token,p_ids:ids.slice(i,i+150),p_replace:rep});made.push(...r.slips);skipped.push(...r.skipped)}
    catch(e){if(e.code==='signed_out'){signOut(true);return}toast(errMsg(e),'err');break}}
  S.slipReq=null;S.ui.sel=new Set();await refreshFresh();
  if(made.length)pinSlips(made.sort((a,b)=>cName(a.class_id).localeCompare(cName(b.class_id),undefined,{numeric:true})||a.name.localeCompare(b.name)),skipped.length?`<p class="small muted">${plural(skipped.length,'person','people')} skipped (own PIN chosen or slip already handed out).</p>`:'');
  else closeModal();
}
function markPrinted(list){const ids=list.map(x=>x.id);rpc('slotify_mark_printed',{p_token:S.token,p_ids:ids}).then(()=>refreshFresh()).catch(e=>console.warn('mark printed',e))}
