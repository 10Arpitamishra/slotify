'use strict';
/* =========================================================
   Slotify — sign-in screens, routing, actions, start-up
   ========================================================= */
let STATUS=null;
function loadingScreen(){return `<div class="center"><div class="col g3" style="align-items:center"><div class="spinner"></div><p class="muted">Loading your school…</p></div></div>`}
function loginScreen(){
  const school=STATUS?.school||'';
  return `<div class="login"><div class="card col g4"><div class="row"><div class="logo">S</div><div><h1>Slotify</h1><div class="muted small">${school?h(school):'School timetable'}</div></div></div>
  ${CFG.url&&!/YOUR-/.test(CFG.url)?'':`<div class="banner red">${ic('alert')}<div>This copy isn't connected to a database yet. Fill in <b>config.js</b> — see the README.</div></div>`}
  ${STATUS?.needs_admin?`<div class="banner amber">${ic('info')}<div><b>New school?</b> Create the first admin account with the setup code from Supabase.<div style="margin-top:6px"><button class="btn sm" data-a="go-first">Set up my school</button></div></div></div>`:''}
  <form class="col g3" id="lf" onsubmit="return false">
   <label class="f">School ID<input type="text" name="id" maxlength="40" autocomplete="username" autocapitalize="characters" placeholder="e.g. STU-2026-0451" required></label>
   <label class="f">PIN<input type="password" name="pin" maxlength="64" autocomplete="current-password" inputmode="numeric" required></label>
   <button class="btn" data-a="login" type="submit">Sign in</button>
  </form>
  <div class="idhint"><b>STU-…</b><span>Students — your periods, calendar and notices</span><b>TCH-…</b><span>Teachers — your day, cover duties and leave</span><b>ADM-…</b><span>School office — the full timetable</span></div>
  <button class="btn ghost sm" data-a="go-forgot">Forgot your School ID or PIN?</button></div></div>`;
}
function forgotScreen(){
  return `<div class="login"><div class="card col g4"><div class="row"><div class="logo">S</div><h1>Forgot your School ID or PIN?</h1></div>
  <section class="col g3"><h2>I have a backup code</h2><p class="small muted">The 16-letter code you saved from <b>My account → Backup code</b> (looks like <code>7E69-PLFD-SJMP-A64U</code>).</p>
  <form class="col g3" id="lf" onsubmit="return false">
   <label class="f">Backup code<input type="text" name="code" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
   <div class="fgrid"><label class="f">New PIN<input type="password" name="new1" autocomplete="new-password"></label><label class="f">New PIN again<input type="password" name="new2" autocomplete="new-password"></label></div>
   <button class="btn" data-a="recover" type="submit">Show my School ID and sign in</button>
  </form></section>
  <section class="col"><h2>Teachers and students</h2><p class="small">Ask the school office. They can look up your School ID and give you a new PIN slip in a minute (<b>People &amp; PINs → New PIN</b>).</p></section>
  <section class="col"><h2>School owner, last resort</h2><p class="small">If no admin can sign in, whoever runs the school's Supabase project can open <b>SQL Editor</b> and run:</p>
   <p class="small"><code>select * from app.rescue_admins();</code> — shows every admin's School ID<br><code>select app.rescue_pin('ADM-0001');</code> — gives that admin a new PIN</p></section>
  <button class="btn ghost sm" data-a="go-login">Back to sign in</button></div></div>`;
}
function backupShow(code,lead){
  const url=location.origin+location.pathname;
  document.getElementById('print').innerHTML=`<div class="slip"><div>${h(S.d.schoolName||'Slotify')} · Slotify backup code</div><b>${h(S.me.name)}</b><div>School ID: <b>${h(S.me.id)}</b></div><div>Website: ${h(url)}</div><div>Backup code: <span class="pin">${h(code)}</span></div><div style="font-size:12px">Forgot your ID or PIN? On the sign-in page press "Forgot your School ID or PIN?" and type this code. It works once.</div></div>`;
  S.backupCode=code;
  modal('Your backup code',`${lead||''}<div class="banner amber">${ic('alert')}<div><b>Write it down or print it now, and keep it somewhere safe</b> — not only on this phone. It is shown only once.</div></div>
   <p class="pinbox" style="font-size:1.5rem;text-align:center;margin:6px 0">${h(code)}</p>
   <dl class="kv"><dt>School ID</dt><dd>${h(S.me.id)}</dd><dt>Website</dt><dd>${h(url)}</dd></dl>
   <p class="small">If you ever forget your School ID or PIN: on the sign-in page press <b>Forgot your School ID or PIN?</b>, type this code and choose a new PIN. Each code works once — afterwards, make a new one here.</p>`,
   `<button class="btn sec" data-a="backup-copy">Copy</button><button class="btn sec" data-a="slips-print">${ic('print')}Print</button><button class="btn" data-a="close">I saved it</button>`,{nofocus:true});
}
async function makeBackup(lead){try{const code=await rpc('slotify_make_backup',{p_token:S.token});if(S.me)S.me.has_recovery=true;backupShow(code,lead);refreshFresh()}catch(e){toast(errMsg(e),'err')}}
function firstAdminScreen(){
  return `<div class="login"><div class="card col g4"><div class="row"><div class="logo">S</div><h1>Set up your school</h1></div>
  <p class="small">Create the first admin account. You need the <b>setup code</b> shown at the end of the Supabase SQL script.</p>
  <form class="col g3" id="lf" onsubmit="return false">
   <label class="f">Setup code<input type="text" name="code" maxlength="20" autocapitalize="characters" autocomplete="off"></label>
   <div class="fgrid"><label class="f">Your School ID<input type="text" name="id" maxlength="40" value="ADM-0001" autocapitalize="characters"></label><label class="f">Your name<input type="text" name="name" maxlength="80" autocomplete="name"></label></div>
   <div class="fgrid"><label class="f">Choose a PIN<span class="hint">At least 6 characters</span><input type="password" name="pin" autocomplete="new-password"></label><label class="f">PIN again<input type="password" name="pin2" autocomplete="new-password"></label></div>
   <button class="btn" data-a="first-admin" type="submit">Create admin and sign in</button>
  </form><button class="btn ghost sm" data-a="go-login">Back to sign in</button></div></div>`;
}
function newPinScreen(){
  const min=S.me?.role==='student'?4:6;
  return `<div class="login"><div class="card col g4"><div class="row"><div class="logo">S</div><h1>Choose your own PIN</h1></div>
  <p class="small">Welcome, <b>${h(S.me?.name||'')}</b>. Replace the PIN from your slip with one only you know.</p>
  <form class="col g3" id="lf" onsubmit="return false">
   ${S.lastPin?'':'<label class="f">PIN from your slip<input type="password" name="old" autocomplete="current-password"></label>'}
   <label class="f">New PIN<span class="hint">At least ${min} characters. Don't use your birthday.</span><input type="password" name="new1" autocomplete="new-password"></label>
   <label class="f">New PIN again<input type="password" name="new2" autocomplete="new-password"></label>
   <button class="btn" data-a="newpin" type="submit">Save and continue</button>
  </form><button class="btn ghost sm" data-a="signout">Sign out</button></div></div>`;
}
function lf(name){const f=document.getElementById('lf');return f&&f.elements[name]?String(f.elements[name].value||'').trim():''}

/* ---------- render ---------- */
let rq=false;
function render(){if(rq)return;rq=true;requestAnimationFrame(()=>{rq=false;draw()})}
function draw(){
  const app=document.getElementById('app');let html;const sc=S.ui.screen;
  if(sc==='boot')html=loadingScreen();
  else if(sc==='login')html=loginScreen();
  else if(sc==='first')html=firstAdminScreen();
  else if(sc==='forgot')html=forgotScreen();
  else if(sc==='newpin'||(S.me?.must_change&&S.loaded))html=newPinScreen();
  else if(!S.loaded)html=loadingScreen();
  else{
    const role=S.ui.as?S.d.people[S.ui.as]?.role:S.me.role;
    const id=S.ui.as||S.me.id;
    if(role==='admin'){const tab=ATABS.some(t=>t[0]===S.ui.tab)?S.ui.tab:'today';S.ui.tab=tab;
      html=adminShell({today:aToday,timetable:aTimetable,cover:aCover,calendar:aCalendar,requests:aRequests,notices:aNotices,people:aPeople,setup:aSetup}[tab]())}
    else if(role==='teacher'){const tab=tTabs().some(t=>t[0]===S.ui.tab)?S.ui.tab:'day';S.ui.tab=tab;
      html=phoneShell(tName(id),id,tTabs(),{office:()=>tOffice(),day:()=>tDay(id),week:()=>tWeek(id),leave:()=>tLeave(id),cal:()=>`<h1>Calendar</h1>${calList(false)}`,notices:()=>`<h1>Notices</h1>${noticeList(false)}`}[tab]())}
    else{const tab=STABS.some(t=>t[0]===S.ui.tab)?S.ui.tab:'periods';S.ui.tab=tab;
      const cid=S.ui.as?S.d.people[S.ui.as]?.class_id:S.me.class_id;const nm=S.ui.as?S.d.people[S.ui.as]?.name:S.me.name;
      html=phoneShell(nm||id,cid?cName(cid):id,STABS,{periods:()=>sPeriods(cid),cal:()=>`<h1>Calendar</h1>${calList(false)}`,notices:()=>`<h1>Notices</h1>${noticeList(false)}`}[tab]())}
  }
  const y=window.scrollY;const ae=document.activeElement;const fid=ae&&ae.id&&app.contains(ae)?ae.id:null;const sel=fid&&ae.selectionStart!=null?[ae.selectionStart,ae.selectionEnd]:null;
  app.innerHTML=html;if(Math.abs(window.scrollY-y)>2)window.scrollTo(0,y);
  if(fid){const el=document.getElementById(fid);if(el){el.focus();if(sel)try{el.setSelectionRange(sel[0],sel[1])}catch{}}}
  document.title=(S.d.schoolName?S.d.schoolName+' · ':'')+'Slotify';
}

/* ---------- actions ---------- */
const busyBtn=async(el,fn)=>{if(el){el.disabled=true}try{return await fn()}finally{if(el&&el.isConnected)el.disabled=false}};
const A={
  close:closeModal,scrim:closeModal,
  'confirm-ok':async()=>{const cb=modalCb;closeModal();if(cb)await cb()},
  tab:d=>{S.ui.tab=d.k;window.scrollTo(0,0);render()},
  'steps-toggle':()=>{const steps=setupSteps();const req=steps.filter(s=>!s.optional);S.ui.stepsOpen=!(S.ui.stepsOpen??(req.filter(s=>s.st==='done').length<req.length));render()},
  'step-go':d=>{const s=setupSteps()[+d.i];if(!s)return;const g=s.go;S.ui.tab=g.tab;if(g.ptab){S.ui.ptab=g.ptab;S.ui.pf='';S.ui.pq=''}if(g.sf)S.ui.sf=g.sf;
    if(g.tab==='timetable'){S.ui.view='class';S.ui.src='draft'}window.scrollTo(0,0);render();
    if(g.scroll)setTimeout(()=>document.getElementById(g.scroll)?.scrollIntoView({behavior:'smooth',block:'start'}),60);
    if(g.pub)setTimeout(pubOpen,30)},
  seg:d=>{S.ui[d.f]=d.v;render()},
  'date-step':d=>{S.ui[d.f]=addDays(S.ui[d.f],+d.v);render()},
  'date-today':d=>{S.ui[d.f]=today();render()},
  account:accountOpen,
  signout:()=>{closeModal();signOut(false)},
  install:async()=>{const e=S.installEvt;if(!e)return;S.installEvt=null;closeModal();e.prompt()},
  'go-first':()=>{S.ui.screen='first';render()},
  'go-login':()=>{S.ui.screen='login';render()},
  'go-forgot':()=>{S.ui.screen='forgot';render()},
  recover:(d,el)=>busyBtn(el,async()=>{const code=lf('code'),n1=lf('new1');if(!code){toast('Type your backup code.','err');return}if(n1!==lf('new2')){toast("The two PINs don't match.",'err');return}
    try{const r=await rpc('slotify_recover',{p_code:code,p_new_pin:n1});
      if(r.error){toast(r.error==='short_pin'?'The new PIN is too short (staff: at least 6, students: at least 4).':"That backup code isn't right, or it was already used.",'err');return}
      startSession(r,null);
      modal('Welcome back',`<p>Your School ID is</p><p class="pinbox" style="font-size:1.6rem">${h(r.id)}</p><p class="small">Your new PIN is saved. Your old backup code is now used up — make a new one and keep it safe.</p>`,`<button class="btn sec" data-a="close">Later</button><button class="btn" data-a="backup-make">Make a new backup code</button>`,{nofocus:true})}
    catch(e){toast(errMsg(e),'err')}}),
  'backup-make':()=>{closeModal();makeBackup()},
  'backup-new':()=>{closeModal();confirmBox('Make a new backup code?','Your old backup code will stop working.','Make new code',()=>makeBackup(),false)},
  'backup-copy':async()=>{try{await navigator.clipboard.writeText(`Slotify backup code for ${S.me.id}: ${S.backupCode}`);toast('Copied. Paste it somewhere safe.')}catch{toast("Couldn't copy — write it down instead.",'err')}},
  login:(d,el)=>busyBtn(el,async()=>{const id=cleanId(lf('id')),pin=lf('pin');if(!id||!pin){toast('Type your School ID and PIN.','err');return}
    try{const r=await rpc('slotify_login',{p_id:id,p_pin:pin});if(r.error){toast(ERR[r.error]||errMsg({}),'err');return}startSession(r,pin)}catch(e){toast(errMsg(e),'err')}}),
  'first-admin':(d,el)=>busyBtn(el,async()=>{const pin=lf('pin');if(pin!==lf('pin2')){toast("The two PINs don't match.",'err');return}
    try{const r=await rpc('slotify_create_first_admin',{p_code:lf('code'),p_id:cleanId(lf('id')),p_name:lf('name'),p_pin:pin});if(r?.error){toast(ERR[r.error]||errMsg({}),'err');return}startSession(r,pin);makeBackup(`<p><b>Your school is ready.</b> One last thing: this backup code gets you back in if you ever forget your School ID or PIN.</p>`)}catch(e){toast(errMsg(e),'err')}}),
  newpin:(d,el)=>busyBtn(el,async()=>{const n1=lf('new1');if(n1!==lf('new2')){toast("The two PINs don't match.",'err');return}
    if(S.lastPin&&n1===S.lastPin){toast('Choose a PIN different from the one on your slip.','err');return}
    try{await rpc('slotify_change_pin',{p_token:S.token,p_old:S.lastPin||lf('old'),p_new:n1});S.lastPin=null;S.me.must_change=false;S.ui.screen='app';toast('PIN saved. Keep it secret.');await refreshFresh();if(S.me?.role!=='student'&&!S.me?.has_recovery)makeBackup(`<p>Save this backup code. It gets you back in if you forget your School ID or PIN.</p>`)}catch(e){if(e.code==='signed_out')signOut(true);else toast(errMsg(e),'err')}}),
  'pin-change':async()=>{const n1=fv('new1');if(n1!==fv('new2')){toast("The two new PINs don't match.",'err');return}
    try{await rpc('slotify_change_pin',{p_token:S.token,p_old:fv('old'),p_new:n1});closeModal();toast('PIN changed. You stay signed in here; other devices are signed out.')}catch(e){toast(errMsg(e),'err')}},
  /* timetable */
  goissue:d=>{S.pub=null;S.ui.tab='timetable';S.ui.view='class';S.ui.src='draft';S.ui.cls=d.c;render();openCell(d.c,d.k)},
  cell:d=>openCell(S.ui.cls,d.k),
  'cell-save':async()=>{const e=S.cellEdit;const v={s:fv('s'),t:fv('t'),r:fv('r')};const dbl=fv('dbl');closeModal();
    const val=(v.s||v.t)?v:null;const patch={[e.k]:val};if(dbl){const [di,p]=e.k.split('-');patch[di+'-'+(+p+1)]=val}
    if(await saveCells(e.cid,patch))toast(afterSaveMsg(e.cid,e.k))},
  'cell-clear':async()=>{const e=S.cellEdit;closeModal();await saveCells(e.cid,{[e.k]:null})},
  'gen-open':genOpen,'gen-use':d=>confirmBox('Put this timetable in your draft?','This replaces your current draft with the suggested times. The live timetable does not change until you publish, and you can put your old draft back straight afterwards.','Replace my draft',()=>genApply(+d.k),false),'gen-undo':genUndo,
  'pub-open':pubOpen,'pub-go':()=>pubGo(),'ver-open':verOpen,
  'pub-step':d=>{if(!S.pub)return;if(S.pub.step==='confirm')S.pub.note=fv('note');S.pub.step=d.v;S.pub.err=null;pubDraw()},
  'pub-close':()=>{S.pub=null;closeModal()},
  'pub-review-warn':()=>{S.pub=null;closeModal();S.ui.tab='timetable';S.ui.view='class';S.ui.src='draft';render();toast('The amber “Please check” items are in the Checks panel. They do not block publishing.')},
  'allow-subj':async d=>{const before=issues('draft').filter(i=>i.group===d.t+'|'+d.s).length;
    const r=await call('slotify_allow_subject',{p_teacher:d.t,p_subject:d.s,p_allow:true});if(!r.ok)return;
    toast(`${tName(d.t)} can now teach ${sName(d.s)}. ${plural(before,'warning')} cleared.`);
    if(S.cellEdit&&document.querySelector('#modal [data-a="cell-save"]'))openCell(S.cellEdit.cid,S.cellEdit.k);else closeModal()},
  'open-subj':d=>{const x=SUB(d.s);if(!x)return;confirmBox(`Any teacher can take ${x.name}?`,`Slotify will stop checking who teaches ${x.name}. Use this for periods like Revision, PT, Activity or Library that any teacher may take. You can undo it in School setup → Subjects.`,`Yes, any teacher`,async()=>{
    const r=await call('slotify_save_item',{p_kind:'subjects',p_id:d.s,p:{name:x.name,short:x.short||'',kind:x.kind||'theory',c:x.c??0,open:true}});if(r.ok)toast(`${x.name}: any teacher can take it now.`)},false)},
  'elig-review':d=>eligReview(d.g),
  'elig-save':async()=>{const sels=[...document.querySelectorAll('#mf select[name^="alt"]')].filter(x=>x.value);if(!sels.length){toast('Choose another teacher for at least one period, or press “Yes, … can teach”.','err');return}
    const by={};for(const x of sels){const c=cellsOf('draft',x.dataset.c)[x.dataset.k]||{};(by[x.dataset.c]||(by[x.dataset.c]={}))[x.dataset.k]={s:c.s||'',t:x.value,r:c.r||''}}
    closeModal();let ok=true;for(const cid in by)ok=(await saveCells(cid,by[cid]))&&ok;if(ok)toast(`${plural(sels.length,'period')} changed. Checks updated.`)},
  'ver-restore':async d=>{closeModal();if((await call('slotify_restore',{p_version:+d.v})).ok)toast(`Version ${d.v} copied into the draft. Check it, then publish.`)},
  'imp-open':()=>impOpen(),
  'imp-check':()=>{S.imp=impParse(fv('txt'));impOpen(S.imp)},
  'imp-apply':async()=>{const r=S.imp;if(!r)return;closeModal();let ok=true;for(const cid in r.cells)ok=(await saveCells(cid,r.cells[cid]))&&ok;if(ok)toast(`${plural(r.okRows,'period')} put into the draft. Check, then publish.`)},
  /* cover */
  'away-open':awayOpen,
  'standby-run':()=>{S.ui.standby=true;render()},
  'whatif':d=>{S.ui.whatif=d.k;render()},
  'plan-use':async d=>{const date=d.d,i=+d.i;let r;try{r=absencePlan(date,engineAway(date))}catch(e){toast('Could not work this out again. Please try once more.','err');return}
    const o=r.options[i];if(!o||(r.checked[i]&&r.checked[i].length)){toast('This arrangement cannot be saved.','err');return}
    const {rows,merges}=planPayload(date,r,i);const nSelf=rows.filter(x=>x.self).length;
    confirmBox('Use this arrangement?',`${plural(rows.length,'period')} will be saved for ${niceDate(date)}${nSelf?` (${plural(nSelf,'period')} as self-study)`:''}${merges.length?` and ${plural(merges.length,'class','classes')} will join another class`:''}. Teachers and students will see it on their phone. You can change or cancel any of it afterwards.`,'Use it',async()=>{
      for(const x of rows)S.d.covers[`${x.date}_${x.cid}_${x.p}`]=x;render();
      if((await call('slotify_apply_plan',{p_date:date,p_covers:rows,p_merges:merges})).ok)toast(`Saved ${plural(rows.length,'period')}${merges.length?` and ${plural(merges.length,'join')}`:''}.`)},false)},
  /* approval centre: look at the whole-school effect first, then approve (and optionally arrange cover in one go) */
  'req-impact':d=>{const r=S.d.requests.find(x=>x.id===d.r);if(!r)return;S.ui.impact=S.ui.impact||{};S.ui.impact[r.id]=requestImpact(r);render()},
  'req-arrange':d=>{const r=S.d.requests.find(x=>x.id===d.r);if(!r)return;const ds=schoolDaysBetween(r.from,r.to).slice(0,7);
    if(!ds.length){toast('No school days in that range.','err');return}
    const plans=ds.map(date=>{const p=absencePlan(date,requestAway(r,date));return{date,p,pay:p.options.length&&!(p.checked[0]&&p.checked[0].length)?planPayload(date,p,0):{rows:[],merges:[]}}});
    const nRows=plans.reduce((a,x)=>a+x.pay.rows.length,0),nSelf=plans.reduce((a,x)=>a+x.pay.rows.filter(y=>y.self).length,0),nJoin=plans.reduce((a,x)=>a+x.pay.merges.length,0);
    confirmBox('Approve and arrange cover?',`${tName(r.tid)} will be marked away for ${plural(ds.length,'day')}. Slotify will save the recommended cover: ${plural(nRows,'period')}${nSelf?` (${nSelf} as self-study)`:''}${nJoin?`, ${plural(nJoin,'join')}`:''}. Teachers and students will see it. You can change any of it afterwards.`,'Approve and save',async()=>{
      if(!(await call('slotify_decide',{p_id:r.id,p_status:'approved',p_reply:'',p_dates:ds})).ok)return;
      let bad=0;for(const x of plans){if(!x.pay.rows.length&&!x.pay.merges.length)continue;if(!(await call('slotify_apply_plan',{p_date:x.date,p_covers:x.pay.rows,p_merges:x.pay.merges})).ok)bad++}
      toast(bad?`Approved, but ${plural(bad,'day')} could not be arranged. Open the cover plan.`:`Approved and cover saved for ${plural(ds.length,'day')}.`,bad?'err':undefined)},false)},
  'deleg-save':async()=>{const F=document.getElementById('dgf');const t=F.elements.dt.value,from=F.elements.df.value,to=F.elements.dto.value||from;if(!t||!from){toast('Choose a teacher and the first day.','err');return}
    if(to<from){toast('The last day cannot be before the first.','err');return}
    if((await call('slotify_set_delegate',{p_delegate:t,p_from:from,p_to:to})).ok)toast(`${tName(t)} will stand in from ${niceDate(from)} to ${niceDate(to)}.`)},
  'deleg-end':()=>confirmBox('End the stand-in?','The teacher goes back to a normal teacher account straight away.','End it',()=>call('slotify_revoke_delegate',{})),
  'notif-ack':async d=>{await call('slotify_ack',{p_id:d.id})},
  'notif-read':async()=>{await call('slotify_mark_read',{p_ids:null})},
  'swap-open':d=>{if(S.ui.as){toast('This is a preview — teachers ask from their own phone.');return}swapOpen(d.c,+d.p)},
  'swap-send':async()=>{const c=S.ui.swapCtx;const b=fv('back');const [bc,bp]=b?b.split('|'):['',''];
    const p={date:c.date,cid:c.cid,p:c.p,to:fv('to'),reason:fv('reason'),back_class:bc,back_p:bp};closeModal();
    if((await call('slotify_ask_swap',{p})).ok)toast('Sent. You will see the answer here.')},
  'swap-yes':async d=>{if((await call('slotify_answer_swap',{p_id:d.id,p_accept:true})).ok)toast('Thank you. The office will approve it.')},
  'swap-no':async d=>{await call('slotify_answer_swap',{p_id:d.id,p_accept:false})},
  'swap-cancel':d=>confirmBox('Cancel this swap?','Your colleague is told.','Cancel the swap',()=>call('slotify_cancel_swap',{p_id:d.id})),
  'swap-ok':async d=>{if((await call('slotify_decide_swap',{p_id:d.id,p_approve:true})).ok)toast('Approved. It is saved as cover.')},
  'swap-rej':async d=>{await call('slotify_decide_swap',{p_id:d.id,p_approve:false})},
  'otab':d=>{S.ui.otab=d.k;render()},
  'merge-cancel':d=>confirmBox('Cancel this join?','The class goes back to its own lesson. Any cover you saved stays as it is, so check it afterwards.','Cancel the join',()=>call('slotify_cancel_merge',{p_id:d.id})),
  'missed-set':async d=>{if((await call('slotify_set_missed',{p_id:d.id,p_status:d.st,p_note:'',p_made_up_on:d.st==='made_up'?today():null})).ok)toast(d.st==='made_up'?'Marked as made up.':'Marked as not needed.')},
  'whatif-clear':()=>{S.ui.whatif=null;render()},
  'away-save':async()=>{const tid=fv('t'),from=fv('from'),to=fv('to'),part=partValue(),why=fv('why');if(!tid||!from){toast('Pick a teacher and a date.','err');return}
    if(!part){toast('Choose at least one period.','err');return}
    const ds=schoolDaysBetween(from,to);if(!ds.length){toast('No school days in those dates.','err');return}closeModal();
    if((await call('slotify_set_absences',{p_teacher:tid,p_dates:ds,p_part:part,p_why:why})).ok)toast(`${tName(tid)} marked away for ${plural(ds.length,'day')}.`)},
  'away-del':d=>{const a=S.d.absences[d.k];if(!a)return;confirmBox('Remove this absence?',`${tName(a.tid)} will no longer be marked away on ${niceDate(a.date)}. Covers already given for them that day are removed too.`,'Remove',()=>call('slotify_delete_absence',{p_id:d.k}))},
  'cover-auto':async()=>{const date=S.ui.date;const cn=coverNeeds(date);const rows=[];
    for(const x of cn.list.sort((a,b)=>a.p-b.p)){if(x.out||x.cover||x.info.pending)continue;const c=candidates(date,x.cid,x.p,x.s)[0];
      const row={date,cid:x.cid,p:x.p,absent:x.tid,sub:c?c.tid:'',self:!c,subj:x.s||'',r:x.r||''};S.d.covers[x.id]=row;rows.push(row)}
    render();if(rows.length&&(await call('slotify_set_covers',{p_rows:rows})).ok)toast(`Filled ${plural(rows.length,'period')}. Change any you like.`)},
  /* calendar */
  'ev-edit':d=>evOpen(d.k),
  'ev-save':async()=>{const title=fv('title'),from=fv('from');let to=fv('to');if(!title||!from){toast('Add a name and a start date.','err');return}if(to&&to<from)to=from;
    const kind=fv('kind');const p={id:fv('id'),title,kind,from,to,classes:fvAll('cls'),teachers:kind==='duty'?fvAll('tch'):[],note:fv('note')};closeModal();
    if((await call('slotify_save_event',{p})).ok)toast('Calendar saved.')},
  'ev-del':()=>{const id=fv('id');confirmBox('Delete this entry?',"It will be removed from everyone's calendar.",'Delete',()=>call('slotify_delete_event',{p_id:id}))},
  /* requests */
  'req-approve':async d=>{const r=S.d.requests.find(x=>x.id===d.r);if(!r)return;const ds=schoolDaysBetween(r.from,r.to);
    if((await call('slotify_decide',{p_id:r.id,p_status:'approved',p_reply:'',p_dates:ds})).ok)toast(`Approved. ${tName(r.tid)} is marked away${ds.length?'':' (no school days in range)'} — plan cover next.`)},
  'req-decline':d=>modal('Decline request',`<label class="f">Message to the teacher (optional)<input type="text" name="reply" maxlength="200" placeholder="e.g. Unit test that day — please come"></label>`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn danger" data-a="req-decline-go" data-r="${h(d.r)}">Decline</button>`),
  'req-decline-go':async d=>{const reply=fv('reply');closeModal();await call('slotify_decide',{p_id:d.r,p_status:'declined',p_reply:reply,p_dates:[]})},
  'req-resolve':d=>call('slotify_decide',{p_id:d.r,p_status:'resolved',p_reply:'',p_dates:[]}),
  /* notices */
  'notice-new':()=>modal('New notice',`<label class="f">Title<input type="text" name="title" maxlength="80" placeholder="e.g. Staff meeting at 3:30 today"></label><label class="f">Message (optional)<textarea class="prose" name="body" maxlength="1500"></textarea></label><div class="fgrid"><label class="f">Who sees it<select name="aud">${Object.entries(AUD).map(([k,l])=>opt(k,l)).join('')}</select></label></div><label class="check"><input type="checkbox" name="pin"> Pin to the top</label>`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="notice-save">${ic('send')}Post</button>`),
  'notice-save':async()=>{const title=fv('title');if(!title){toast('Add a title.','err');return}const p={title,body:fv('body'),audience:fv('aud'),pin:!!fv('pin')};closeModal();if((await call('slotify_post_notice',{p})).ok)toast('Posted.')},
  'notice-del':d=>confirmBox('Delete this notice?','It disappears from every phone.','Delete',()=>call('slotify_delete_notice',{p_id:d.k})),
  /* people */
  ptab:d=>{S.ui.ptab=d.k;S.ui.pf='';if(d.f)S.ui.sf=d.f;if(d.k==='slips'&&!S.ui.sr)S.ui.sr='all';window.scrollTo(0,0);render()},
  pfilter:d=>{S.ui.pf=d.k||'';render()},
  sfilter:d=>{S.ui.sf=d.f;render()},
  sel:(d,el)=>{const s=S.ui.sel||(S.ui.sel=new Set());el.checked?s.add(d.k):s.delete(d.k);render()},
  'sel-all':()=>{const s=S.ui.sel||(S.ui.sel=new Set());const rows=slipRows();const all=rows.length&&rows.every(x=>s.has(x.id));rows.forEach(x=>all?s.delete(x.id):s.add(x.id));render()},
  'slips-issue':d=>issueSlipsOpen(d.k?[d.k]:[...(S.ui.sel||[])]),
  'slips-issue-go':(d,el)=>busyBtn(el,issueSlipsGo),
  'mark-handed':async d=>{const ids=d.k?[d.k]:[...(S.ui.sel||[])];if(!ids.length)return;const on=d.v==='1';
    const go=async()=>{const r=await call('slotify_mark_handed',{p_ids:ids,p_on:on});if(!r.ok)return;if(!d.k)S.ui.sel=new Set();
    const ss=slipStats();toast(on?`${plural(r.data,'slip')} marked as handed out. ${ss.pending.length?`${ss.pending.length} still pending.`:'All slips are handed out!'}`:`${plural(r.data,'slip')} set back to not handed out.`)};
    if(d.k||ids.length<2)return go();
    confirmBox(on?`Mark ${ids.length} slips as handed out?`:`Set ${ids.length} slips back to not handed out?`,on?'Only do this when the slips are really in the students\' hands. Slotify saves today\'s date and your name against each one. You can undo it.':'These slips will count as pending again.',on?'Yes, mark them':'Yes, undo',async()=>{closeModal();await go()},false)},
  'pinslips-print':()=>{const list=S.slips||[];if(!list.length)return;document.getElementById('print').innerHTML=slipHtml(list);markPrinted(list);window.print()},
  'slips-pdf':async(d,el)=>busyBtn(el,async()=>{const list=S.slips||[];if(!list.length)return;
    try{const cls=[...new Set(list.map(x=>x.class_id).filter(Boolean))];await slipsPdf(list,`slotify-pin-slips-${cls.length===1?'class-'+slug(cName(cls[0]))+'-':''}${today()}.pdf`);markPrinted(list);toast('PDF downloaded. Keep it safe — it contains PINs. Delete it after printing.')}
    catch(e){console.error(e);toast("Couldn't make the PDF (the PDF maker could not be downloaded). Use “Print slips” and choose “Save as PDF” instead.",'err')}}),
  'slips-done':()=>{closeModal()},
  /* photo / document import */
  'ocr-open':ocrOpen,
  'ocr-read':(d,el)=>busyBtn(el,ocrRead),
  'imp-remove':d=>{const r=S.imp?.rows.find(x=>x.ref===+d.i);if(r){r.removed=true;impAnalyse();impPreview()}},
  'imp-allrole':d=>{for(const r of S.imp?.rows||[])if(!r.removed&&!r.role){r.role=d.v;if(d.v==='teacher')r.class_id='';r.touched=false}impAnalyse();impPreview()},
  'imp-tickall':()=>{for(const r of S.imp?.rows||[])if(!r.removed&&r.status==='ready'){r.include=true;r.touched=true}impPreview()},
  'imp-go':(d,el)=>impGo(el),
  'imp-csv':impCsv,
  'imp-slips':()=>{const l=S.imp?.newSlips||[];if(l.length)pinSlips(l)},
  'imp-done':()=>{S.imp=null;closeModal()},
  'person-edit':d=>personOpen(d.k),
  'person-save':async()=>{const role=fv('role');const old=fv('old');const id=old||cleanId(fv('id'));const name=fv('name');
    if(!name){toast('Add a name.','err');return}
    if(!old&&!id&&role!=='admin'){                                   // no ID typed: Slotify makes the next free one
      if(role==='student'&&!fv('class_id')){toast('Choose a class for the student.','err');return}
      const row={ref:0,role,name,class_id:role==='student'?fv('class_id'):'',roll:role==='student'?fv('roll'):'',subjects:role==='teacher'?fvAll('subs'):[],allow_duplicate:false};
      closeModal();return addPerson(row)}
    if(!idOk(id)){toast(ERR.bad_id,'err');return}if(!old&&S.d.people[id]){toast('That School ID is already used.','err');return}
    const row={id,role,name,class_id:role==='student'?fv('class_id'):'',subjects:role==='teacher'?fvAll('subs'):[],maxPerDay:role==='teacher'?(+fv('max')||0):0,active:old?!!fv('active'):true,...(role==='student'?{roll:fv('roll')}:{})};
    closeModal();const r=await call('slotify_import',{p_kind:'people',p_rows:[row]});if(!r.ok)return;
    if(r.data&&r.data.length)pinSlips(r.data.map(x=>({...x,role})));else toast('Saved.')},
  'person-del':()=>{const id=fv('old');confirmBox('Delete this person?',`${S.d.people[id]?.name||id} will no longer be able to sign in, and their account is removed. To keep their history, untick "Can sign in" instead.`,'Delete',()=>call('slotify_delete_person',{p_id:id}))},
  'pin-reset':d=>{const p=S.d.people[d.k];confirmBox('Make a new PIN?',`${p?.name||d.k}'s old PIN stops working at once, and they are signed out everywhere. You'll see the new PIN to hand over.`,'Make new PIN',async()=>{
    try{const pin=await rpc('slotify_reset_pin',{p_token:S.token,p_id:d.k});await refreshFresh();pinSlips([{id:d.k,name:p?.name||'',class_id:p?.class_id||'',role:p?.role,pin}])}catch(e){toast(errMsg(e),'err')}},false)},
  'people-paste':peoplePasteOpen,
  'people-import':async()=>{const role=S.ui.ptab;const rows=splitRows(fv('txt')).filter((r,i)=>!(i===0&&/^(school ?id|id)\b/i.test(r[0])));
    const out=[],bad=[],newSubs={};let nc=Object.keys(S.d.subjects).length;
    for(const r of rows){const id=cleanId(r[0]);if(!idOk(id)||!r[1]){bad.push(r.join(', '));continue}
      const row={id,role,name:r[1],class_id:'',subjects:[],maxPerDay:0,active:true};
      if(role==='student'){row.class_id=findClass(r[2])||'';if(r[2]&&!row.class_id)bad.push(`${id}: class "${r[2]}" not found — added without a class`)}
      if(role==='teacher'){row.subjects=String(r[2]||'').split(/[;\/|]/).map(s=>s.trim()).filter(Boolean).map(nm=>{const f=findSubj(nm);if(f)return f;const sid=slug(nm);if(sid&&!newSubs[sid])newSubs[sid]={id:sid,name:nm,short:'',kind:'theory',c:nc++%10};return sid}).filter(Boolean);row.maxPerDay=+r[3]||0}
      out.push(row)}
    if(!out.length){toast('No rows could be read. Check the column order.','err');return}
    closeModal();
    if(Object.keys(newSubs).length&&!(await importChunks('subjects',Object.values(newSubs))).ok)return;
    const res=await importChunks('people',out);
    if(bad.length)toast(`${plural(bad.length,'row')} had a problem: ${bad.slice(0,2).join(' · ')}`,'err');
    if(res.out.length)pinSlips(res.out);else if(res.ok)toast(`Updated ${plural(out.length,'person','people')}.`)},
  'slips-print':()=>window.print(),
  'slips-copy':async()=>{const t='School ID\tName\tFirst PIN\n'+(S.slips||[]).map(x=>`${x.id}\t${x.name}\t${x.pin}`).join('\n');try{await navigator.clipboard.writeText(t);toast('Copied. Paste into Excel.')}catch{toast("Couldn't copy — select the table and copy it instead.",'err')}},
  'preview-as':d=>{S.ui.as=d.k;S.ui.tab=null;S.ui.tdate=today();window.scrollTo(0,0);render()},
  'preview-exit':()=>{S.ui.as=null;S.ui.tab='people';render()},
  /* setup */
  'prof-open':profOpen,
  'prof-save':async()=>{const pr={name:fv('name'),days:fvAll('days'),n:+fv('n')||8,start:fv('start')||'08:00',len:+fv('len')||40,brkAfter:+fv('brkAfter')||0,brkLen:+fv('brkLen')||0,lunchAfter:+fv('lunchAfter')||0,lunchLen:+fv('lunchLen')||0,sat:+fv('sat')||0};
    if(!pr.name||!pr.days.length){toast('Add the school name and at least one day.','err');return}
    const order=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];pr.days.sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    let t=toMin(pr.start);const ps=[],bs=[];for(let i=1;i<=pr.n;i++){ps.push({start:fmtMin(t),end:fmtMin(t+pr.len)});t+=pr.len;
      if(i===pr.brkAfter&&pr.brkLen&&i<pr.n){bs.push({after:i,label:'Short break',start:fmtMin(t),end:fmtMin(t+pr.brkLen)});t+=pr.brkLen}
      if(i===pr.lunchAfter&&pr.lunchLen&&i<pr.n){bs.push({after:i,label:'Lunch',lunch:true,start:fmtMin(t),end:fmtMin(t+pr.lunchLen)});t+=pr.lunchLen}}
    const p={name:pr.name,days:pr.days,periods:ps,breaks:bs,lunchAfter:pr.lunchLen?pr.lunchAfter:0,satPeriods:pr.sat&&pr.sat<pr.n?pr.sat:0,noSportsAfterLunch:!!fv('noSports'),maxPerDay:+fv('maxPerDay')||0,maxInRow:+fv('maxInRow')||0,params:pr};
    closeModal();if((await call('slotify_save_settings',{p})).ok)toast('School details saved.')},
  'ent-edit':d=>entOpen(d.e,d.k),
  'merge-edit':d=>mergeOpen(d.k),
  'merge-save':async()=>{const sid=fv('_sid')||fv('subj');if(!sid)return;const any=!!fv('anycls');const cls=any?[]:fvAll('cls');
    if(!any&&!cls.length){toast('Tick "Any class" or choose at least one class.','err');return}
    const max=+fv('max')||0;closeModal();if((await call('slotify_save_merge_rule',{p_subject:sid,p_classes:cls,p_max:max,p_note:fv('note'),p_gap:fv('gap')===''||fv('gap')==null?null:+fv('gap')})).ok)toast('Rule saved.')},
  'merge-del':()=>{const sid=fv('_sid');confirmBox('Remove this rule?','Slotify will stop suggesting that classes join for this subject.','Remove',()=>call('slotify_delete_merge_rule',{p_subject:sid}))},
  'dc-go':d=>{const g=d.g;if(g==='people'){S.ui.tab='people'}else if(g==='timetable'){S.ui.tab='timetable';S.ui.view='class';S.ui.src='draft'}else S.ui.tab='setup';
    window.scrollTo(0,0);render();if(g.startsWith('sec-'))setTimeout(()=>document.getElementById(g)?.scrollIntoView({behavior:'smooth',block:'start'}),60)},
  'ent-save':async()=>{const e=fv('_e');let id=fv('_id');const name=fv('name');if(!name){toast('Add a name.','err');return}
    if(!id){id=slug(name);if(!id){toast('Use letters or numbers in the name.','err');return}if(S.d[e][id]){toast('That name is already in the list.','err');return}}
    let p;if(e==='subjects')p={name,short:fv('short'),kind:fv('kind'),c:SUB(id)?.c??(Object.keys(S.d.subjects).length%10),open:!!fv('open')};
    if(e==='classes')p={name,strength:+fv('strength')||0,ct:fv('ct')};
    if(e==='rooms')p={name,type:fv('type'),capacity:+fv('capacity')||0,shared:!!fv('shared'),home:fv('home')};
    closeModal();if((await call('slotify_save_item',{p_kind:e,p_id:id,p})).ok)toast('Saved.')},
  'ent-del':()=>{const e=fv('_e'),id=fv('_id');const warn={classes:'Its draft timetable is deleted too. Everyone keeps seeing the live one until you publish again.',subjects:'Periods with this subject will show the raw name.',rooms:'Periods booked in this room keep the booking.'}[e];
    confirmBox('Delete?',warn,'Delete',()=>call('slotify_delete_item',{p_kind:e,p_id:id}))},
  'ent-paste':d=>pasteOpen(d.e),
  'paste-save':async()=>{const e=fv('_e');const rows=splitRows(fv('txt')).filter((r,i)=>!(i===0&&/^(subject|class|room)s?\b/i.test(r[0])));let nc=Object.keys(S.d.subjects).length;const out=[];
    for(const r of rows){if(!r[0])continue;
      if(e==='subjects'){const id=findSubj(r[0])||slug(r[0]);if(id)out.push({id,name:r[0],short:r[1]||'',kind:kindOf(r[2]||''),c:SUB(id)?.c??(nc++%10)})}
      if(e==='classes'){const id=findClass(r[0])||slug(r[0]);if(id)out.push({id,name:r[0],strength:+r[1]||0,ct:findTeacher(r[2])||''})}
      if(e==='rooms'){const id=findRoom(r[0])||slug(r[0]);const n=norm(r[1]);const type=n.startsWith('lab')?'lab':(n.startsWith('ground')||n.startsWith('court')||n.startsWith('field'))?'ground':n.startsWith('hall')?'hall':n.startsWith('class')?'class':'other';if(id)out.push({id,name:r[0],type,capacity:+r[2]||0,shared:type==='ground'||type==='hall'})}}
    if(!out.length){toast('No rows could be read. Check the column order.','err');return}
    closeModal();if((await importChunks(e,out)).ok)toast(`Added ${plural(out.length,'row')}.`)},
  backup:()=>{download(`slotify-backup-${today()}.json`,JSON.stringify({exported:new Date().toISOString(),school:S.d.schoolName,data:S.d},null,1),'application/json');toast('Backup downloaded.')},
  csv:()=>{const rows=[['Class','Day','Period','Start','Subject','Teacher ID','Teacher','Room']];
    for(const cid of classIds()){const cells=cellsOf('live',cid);for(let di=0;di<days().length;di++)for(let p=1;p<=nPeriods(di);p++){const c=cells[di+'-'+p];if(c&&(c.s||c.t))rows.push([cName(cid),days()[di],p,periods()[p-1]?.start||'',sName(c.s),c.t,tName(c.t),rName(c.r)])}}
    download(`slotify-timetable-${today()}.csv`,rows.map(r=>r.map(x=>`"${String(x??'').replace(/"/g,'""')}"`).join(',')).join('\n'),'text/csv')},
  /* teacher */
  'req-new':d=>{if(S.ui.as){toast('This is a preview — teachers send this from their own phone.');return}reqOpen(d.t)},
  'req-save':async()=>{const type=fv('type');const p={type,from:fv('from')||today(),to:fv('to')||'',part:partValue(),reason:fv('reason')};
    if(type!=='problem'&&!p.part){toast('Choose at least one period.','err');return}
    if(p.to&&p.to<p.from)p.to=p.from;if(type==='problem'&&!p.reason){toast('Say what the problem is.','err');return}
    closeModal();if((await call('slotify_send_request',{p})).ok)toast('Sent to the office.')},
  'note-open':d=>{if(S.ui.as){toast('This is a preview — teachers add notes from their own phone.');return}noteOpen(d.c,+d.p)},
  'note-save':async()=>{const text=fv('text'),cid=fv('cid'),p=+fv('p');closeModal();if((await call('slotify_save_note',{p_date:S.ui.tdate,p_class:cid,p_period:p,p_text:text})).ok)toast(text?'Note saved.':'Note removed.')},
};
const CH={swapto:t=>{const b=document.getElementById('swap-back');if(b)b.innerHTML=swapBackOptions(t)},partsel:v=>{const b=document.getElementById('pp-box');if(b)b.hidden=v!=='periods'},
  cls:v=>{S.ui.cls=v;render()},tch:v=>{S.ui.tch=v;render()},freeday:v=>{S.ui.freeDay=+v;render()},
  'date-pick':(v,d)=>{if(v){S.ui[d.f]=v;render()}},
  'cell-re':()=>{const e=S.cellEdit;openCell(e.cid,e.k,{s:fv('s'),t:fv('t'),r:fv('r')})},
  sclass:v=>{S.ui.sc=v;render()},sfilt:v=>{S.ui.sf=v;render()},
  'imp-f':(v,d,el)=>impField(d.i,d.f,v,el),
  'imp-allcls':v=>{if(!v)return;for(const r of S.imp?.rows||[])if(!r.removed&&r.role!=='teacher'&&!r.class_id){r.class_id=v;if(!r.role)r.role='student';r.touched=false}impAnalyse();impPreview()},
  cover:async(v,d)=>{const id=d.id;const x=coverNeeds(S.ui.date).list.find(y=>y.id===id);if(!x)return;
    const row={date:S.ui.date,cid:x.cid,p:x.p,absent:x.tid,sub:v==='self'?'':v,self:v==='self',subj:x.s||'',r:x.r||''};
    if(v)S.d.covers[id]=row;else delete S.d.covers[id];render();
    if((await call('slotify_set_covers',{p_rows:[row]})).ok&&v)toast(v==='self'?'Marked as self-study.':`${tName(v)} will see this on their phone.`)},
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el)return;const a=el.dataset.a;if(a==='scrim'&&e.target!==el)return;const fn=A[a];if(!fn)return;e.preventDefault();
  Promise.resolve(fn(el.dataset,el)).catch(err=>{console.error(err);toast(`That button hit a problem in the page (${String(err?.message||err).slice(0,80)}). Nothing was saved. Reload the page and try again.`,'err')})});
document.addEventListener('change',e=>{const el=e.target.closest('[data-ch]');if(!el)return;const fn=CH[el.dataset.ch];if(fn)Promise.resolve(fn(el.value,el.dataset,el)).catch(err=>{console.error(err);toast('That change could not be applied. Reload the page and try again.','err')})});
document.addEventListener('input',e=>{if(e.target.id==='pq'){S.ui.pq=e.target.value;render()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&isModalOpen())closeModal()});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();S.installEvt=e});
window.addEventListener('afterprint',()=>{document.getElementById('print').innerHTML=''});

/* ---------- start ---------- */
async function boot(){
  const ses=lsGet('slotify:session');
  if(ses&&ses.token){
    S.token=ses.token;S.me={id:ses.id,role:ses.role,name:ses.name};
    const c=lsGet('slotify:cache:'+ses.id);if(c&&c.j){try{ingest(c.j);S.loaded=true;S.savedAt=c.at}catch{}}
    S.ui.screen='app';render();refresh();
  }else{
    S.ui.screen='login';render();
    try{STATUS=await rpc('slotify_status',{});render()}catch(e){if(e.code!=='no_config')toast(errMsg(e),'err')}
  }
  if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
}
boot();
