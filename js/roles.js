'use strict';
/* =========================================================
   Slotify — teacher and student screens, made for phones
   ========================================================= */
const TTABS=[['day','My day','home'],['week','My week','week'],['leave','Leave & help','inbox'],['cal','Calendar','cal'],['notices','Notices','bell']];
const OFFICE_TAB=['office','Office','key'];
const tTabs=()=>S.me&&S.me.deputy&&!S.ui.as?[...TTABS,OFFICE_TAB]:TTABS;
/* a teacher standing in for the principal gets the office tools: approvals and the cover plan */
function tOffice(){const ot=S.ui.otab||'req';return (ot==='cover'?delegCard():'')+`<div class="row" style="margin:8px 0"><button class="btn ${ot==='req'?'':'sec'} sm" data-a="otab" data-k="req">Approvals</button><button class="btn ${ot==='cover'?'':'sec'} sm" data-a="otab" data-k="cover">Cover plan</button></div>`+(ot==='cover'?aCover():aRequests())}
const STABS=[['periods','Periods','clock'],['cal','Calendar','cal'],['notices','Notices','bell']];
function phoneShell(title,sub,tabs,content){
  const tab=S.ui.tab;
  return `${S.ui.as?`<div class="preview"><span>${ic('eye','s')} Preview: what ${h(title)} sees</span><button class="btn sec sm" data-a="preview-exit">Back to admin</button></div>`:''}${offlineBar()}
  <div class="tshell"><header class="thead"><div class="row"><div class="logo">S</div><div><b>${h(S.d.schoolName||'Slotify')}</b><div class="who">${h(title)} · ${h(sub)}</div></div></div>${S.ui.as?'':`<button class="acct" data-a="account" aria-label="My account">${h((S.me.name||'?').trim().charAt(0).toUpperCase())}</button>`}</header>
  <main class="tmain" id="main">${content}</main>
  <nav class="tabs" aria-label="Main"><div class="in">${tabs.map(([k,l,i])=>`<button data-a="tab" data-k="${k}" ${tab===k?'aria-current="page"':''}>${ic(i)}<span>${l}</span></button>`).join('')}</div></nav></div>`;
}
function notPublished(){return `<div class="card"><div class="empty">${ic('clock')}<p>The school hasn't published the timetable yet. It will appear here as soon as they do.</p></div></div>`}
function dayChecks(date){const di=dayIdx(date);
  if(!P()||!S.d.meta?.version)return{stop:notPublished()};
  if(di<0)return{stop:`<div class="card"><div class="empty">No school on ${h(DAYFULL[DAYN[parseISO(date).getDay()]])}.</div></div>`};
  const cl=closedOn(date);if(cl)return{stop:`<div class="card"><div class="empty">${ic('cal')}<p><b>School closed</b> — ${h(cl.title)}</p></div></div>`};
  return{di};
}
const isNow=(date,pp)=>{if(date!==today())return false;const n=new Date();const m=n.getHours()*60+n.getMinutes();return m>=toMin(pp.start)&&m<toMin(pp.end)};
function brkLine(n,di){const b=(P().breaks||[]).find(x=>+x.after===n);return b&&n<nPeriods(di)?`<div class="brkline">${h(b.label)} · ${h(b.start)}–${h(b.end)}</div>`:''}

/* ----- teacher ----- */
function tDay(tid){
  const date=S.ui.tdate;let o=notifCard()+swapInbox(tid)+dateBar('tdate',date);const ck=dayChecks(date);if(ck.stop)return `<h1>My day</h1>`+o+ck.stop;const di=ck.di;
  for(const e of eventsOn(date))if(!(e.kind==='duty'&&!(e.teachers||[]).includes(tid)))o+=`<div class="banner">${ic('cal')}<div><b>${h(KINDS[e.kind]||'')}: ${h(e.title)}</b>${(e.classes||[]).length?' — '+h(e.classes.map(cName).join(', ')):''}${e.note?`<div class="small">${h(e.note)}</div>`:''}</div></div>`;
  for(const m of (S.d.merges||[]).filter(m=>m.date===date&&m.ht===tid))o+=`<div class="banner">${ic('info')}<div><b>P${m.p} · ${h(cName(m.guest))} joins your ${h(cName(m.host))} class</b><div class="small">${h(sName(m.hs))} goes on as planned. Expect about ${h(String((S.d.classes[m.host]||{}).strength+(S.d.classes[m.guest]||{}).strength||''))} students in total.</div></div></div>`;
  const away=awayOn(date)[tid];
  if(away&&!away.pending)o+=`<div class="banner amber">${ic('info')}<div>You are marked away (${h(away.why)}, ${partLabel(away.part)}). Your classes are being covered.</div></div>`;
  const own=teacherDay('live',tid,di);const cov=coversOn(date).filter(c=>c.sub===tid);let count=0;
  periods().slice(0,nPeriods(di)).forEach((pp,ix)=>{const n=ix+1;const mine=own.find(x=>x.p===n);const cv=cov.find(c=>+c.p===n);const now=isNow(date,pp);
    const when=`<div class="when"><b>P${n}</b>${h(pp.start)}</div>`;
    if(cv){count++;o+=`<div class="pbox cover ${now?'now':''}">${when}<div><span class="badge red">Cover</span> <b>${h(cName(cv.cid))}</b> · ${h(sName(cv.subj))}<div class="muted small">For ${h(tName(cv.absent))}${cv.r?' · '+h(rName(cv.r)):''}</div></div><button class="btn ghost sm" data-a="note-open" data-c="${h(cv.cid)}" data-p="${n}" aria-label="Class note">${ic('note','s')}</button></div>`}
    else if(mine){const out=classOut(date,mine.cid);const gone=(away&&!away.pending&&awayAt(away,n))||out;if(!gone)count++;
      const note=Object.values(S.d.notes).find(z=>z.date===date&&z.cid===mine.cid&&+z.p===n);
      o+=`<div class="pbox ${now?'now':''} ${gone?'gone':''}">${when}<div><span class="badge ${subjColor(mine.s)}">${h(sShort(mine.s))}</span> <b>${h(cName(mine.cid))}</b>${mine.r?` · ${h(rName(mine.r))}`:''}${out?`<div class="small">Class out: ${h(out.title)}</div>`:''}${note?`<div class="small muted">📝 ${h(note.text)}</div>`:''}</div>${gone?'<span></span>':`<span class="row" style="gap:2px"><button class="btn ghost sm" data-a="swap-open" data-c="${h(mine.cid)}" data-p="${n}" aria-label="Ask someone to take this period">${ic('swap','s')}</button><button class="btn ghost sm" data-a="note-open" data-c="${h(mine.cid)}" data-p="${n}" aria-label="Class note for ${h(cName(mine.cid))}">${ic('note','s')}</button></span>`}</div>`}
    else o+=`<div class="pbox freep ${now?'now':''}">${when}<div class="free small">Free period</div><span></span></div>`;
    o+=brkLine(n,di);
  });
  const mine=(S.d.missed||[]).filter(x=>x.status==='open'&&x.tid===tid);
  if(mine.length)o+=`<h2>Lessons to make up</h2><div class="card"><p class="muted small" style="margin:0 0 6px">Your classes did not get these lessons taught. The office keeps track.</p>${mine.map(x=>`<div class="small">${h(niceDate(x.date))} · P${x.p} · ${h(cName(x.cid))} · ${h(x.sid?sName(x.sid):'')}</div>`).join('')}</div>`;
  return `<div class="row between"><h1>${date===today()?'Today':h(niceDate(date,{weekday:'long'}))}</h1><span class="badge">${plural(count,'class','classes')}</span></div>`+o;
}
function tWeek(tid){if(!P()||!S.d.meta?.version)return `<h1>My week</h1>`+notPublished();
  return `<h1>My week</h1><p class="muted small">${plural(teacherWeekCount('live',tid),'period')} a week. Cover duties show on My day.</p><div class="card flat scroll" style="padding:8px">${teacherGrid(tid,'live')}</div>`}
function tLeave(tid){const rs=reqList().filter(r=>r.tid===tid);
  return `<h1>Leave & help</h1><p class="muted small">Your request goes to the school office. You'll see the answer here.</p>
  <div class="col"><button class="btn" data-a="req-new" data-t="today">${ic('alert')}I can't come today</button><button class="btn sec" data-a="req-new" data-t="leave">${ic('cal')}Ask for leave</button><button class="btn sec" data-a="req-new" data-t="problem">${ic('info')}Report a timetable problem</button></div>
  <h2>My requests</h2>${rs.length?`<div class="col">${rs.map(r=>reqCard(r,false)).join('')}</div>`:'<p class="muted">You haven\'t sent any yet.</p>'}`}
function reqOpen(type){const td=today();
  const body=type==='problem'?`<label class="f">What's wrong?<span class="hint">e.g. "Thursday P4 I'm in 7-C and 8-A both" or "Lab 1 is under repair"</span><textarea class="prose" name="reason" maxlength="500"></textarea></label>`
   :`<div class="fgrid"><label class="f">${type==='today'?'Date':'From'}<input type="date" name="from" value="${td}" ${type==='today'?'readonly':''}></label>${type==='leave'?`<label class="f">To<input type="date" name="to" value=""></label>`:''}</div>${partPicker('full')}<label class="f">Reason (optional)<span class="hint">Only the school office sees this</span><input type="text" name="reason" maxlength="200"></label>`;
  modal(RTYPE[type],body+`<input type="hidden" name="type" value="${type}">`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="req-save">${ic('send')}Send to office</button>`)}
function noteOpen(cid,p){const date=S.ui.tdate;const ex=Object.values(S.d.notes).find(z=>z.date===date&&z.cid===cid&&+z.p===+p);
  modal(`Class note · ${cName(cid)} · P${p}`,`<label class="f">What was done / homework<span class="hint">Other teachers (e.g. a cover teacher) can read it. Leave empty to delete.</span><textarea class="prose" name="text" maxlength="400">${h(ex?ex.text:'')}</textarea></label><input type="hidden" name="cid" value="${h(cid)}"><input type="hidden" name="p" value="${h(p)}">`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="note-save">Save note</button>`)}

/* ----- student ----- */
function sPeriods(cid){
  const date=S.ui.tdate;
  let o=`<div class="row between wrap"><h1>${S.ui.sview==='week'?'My week':date===today()?'Today':h(niceDate(date,{weekday:'long'}))}</h1>${seg('sview',[['day','Day'],['week','Week']],S.ui.sview)}</div>`;
  if(!cid)return o+`<div class="card"><div class="empty">You aren't in a class yet. Ask the school office.</div></div>`;
  if(S.ui.sview==='week'){if(!P()||!S.d.meta?.version)return o+notPublished();return o+`<p class="muted small">Class ${h(cName(cid))}</p><div class="card flat scroll" style="padding:8px">${classGrid(cid,'live',[])}</div>`}
  o+=dateBar('tdate',date);const ck=dayChecks(date);if(ck.stop)return o+ck.stop;const di=ck.di;
  const out=classOut(date,cid);
  for(const e of eventsOn(date))o+=`<div class="banner ${e===out?'amber':''}">${ic('cal')}<div><b>${h(KINDS[e.kind]||'')}: ${h(e.title)}</b>${e.note?`<div class="small">${h(e.note)}</div>`:''}</div></div>`;
  if(out)return o+`<div class="card"><div class="empty">No regular classes for ${h(cName(cid))} — ${h(out.title)}.</div></div>`;
  for(const m of (S.d.merges||[]).filter(m=>m.date===date)){
    if(m.guest===cid)o+=`<div class="banner amber">${ic('info')}<div><b>P${m.p}: your class joins ${h(cName(m.host))}</b><div class="small">Go to ${h(cName(m.host))} for ${h(sName(m.hs))} with ${h(tName(m.ht))}.</div></div></div>`;
    else if(m.host===cid)o+=`<div class="banner">${ic('info')}<div><b>P${m.p}: ${h(cName(m.guest))} joins your class</b></div></div>`}
  const cells=cellsOf('live',cid);
  periods().slice(0,nPeriods(di)).forEach((pp,ix)=>{const n=ix+1;const c=cells[di+'-'+n];const cv=S.d.covers[`${date}_${cid}_${n}`];const now=isNow(date,pp);
    const when=`<div class="when"><b>P${n}</b>${h(pp.start)}</div>`;
    if(c&&(c.s||c.t)){
      const who=cv?(cv.self?'<span class="badge amber">Self-study</span>':`<span class="badge red">Substitute</span> ${h(tName(cv.sub))}`):h(tName(c.t));
      o+=`<div class="pbox ${now?'now':''} ${cv?'cover':''}">${when}<div><span class="badge ${subjColor(c.s)}">${h(sShort(c.s))}</span> <b>${h(sName(c.s))}</b><div class="small">${who}${c.r?' · '+h(rName(c.r)):''}</div></div><span></span></div>`}
    else o+=`<div class="pbox freep ${now?'now':''}">${when}<div class="muted small">Free period</div><span></span></div>`;
    o+=brkLine(n,di);
  });
  return o;
}

/* ----- shared: account ----- */
function accountOpen(){
  const me=S.me;const roleL={admin:'Admin',teacher:'Teacher',student:'Student'}[me.role];
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  modal('My account',`<dl class="kv"><dt>Name</dt><dd>${h(me.name)}</dd><dt>School ID</dt><dd>${h(me.id)}</dd><dt>Role</dt><dd>${h(roleL)}</dd>${me.role==='student'&&me.class_id?`<dt>Class</dt><dd>${h(cName(me.class_id))}</dd>`:''}<dt>School</dt><dd>${h(S.d.schoolName||'')}</dd></dl>
  <h3>Change my PIN</h3><div class="fgrid"><label class="f">Current PIN<input type="password" name="old" inputmode="numeric" autocomplete="current-password"></label><label class="f">New PIN<span class="hint">${me.role==='student'?'At least 4':'At least 6'} characters</span><input type="password" name="new1" autocomplete="new-password"></label><label class="f">New PIN again<input type="password" name="new2" autocomplete="new-password"></label></div><div><button class="btn sec sm" data-a="pin-change">Change PIN</button></div>
  <h3>Backup code</h3><p class="small">${me.has_recovery?'<span class="badge green">Saved</span> You have a backup code. If you lost it, make a new one — the old one stops working.':'<span class="badge amber">Not made yet</span> Make one now. It gets you back in if you forget your School ID or PIN.'}</p><div><button class="btn ${me.has_recovery?'sec':''} sm" data-a="${me.has_recovery?'backup-new':'backup-make'}">${me.has_recovery?'Make a new backup code':'Make my backup code'}</button></div>
  <h3>Put Slotify on your home screen</h3><p class="small muted">${ios?'In Safari, tap the Share button, then <b>Add to Home Screen</b>.':'In Chrome, open the ⋮ menu and tap <b>Add to Home screen</b> or <b>Install app</b>.'} It then opens like an app and keeps the last timetable for when you're offline.</p>
  ${S.installEvt?'<div><button class="btn sec sm" data-a="install">Install app</button></div>':''}`,
  `<button class="btn danger sec" data-a="signout">${ic('out')}Sign out</button><span class="grow"></span><button class="btn" data-a="close">Close</button>`,{nofocus:true});
}
