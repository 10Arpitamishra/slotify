'use strict';
/* =========================================================
   Slotify — talking to Supabase (only the slotify_* functions)
   ========================================================= */
const CFG=window.SLOTIFY_CONFIG||{};
const ERR={
  bad_login:"That School ID or PIN isn't right.",
  locked:'Too many wrong tries. Wait 15 minutes, or ask the school office for a new PIN.',
  signed_out:'Please sign in again.',
  not_allowed:"You don't have permission to do that.",
  bad_old_pin:"Your current PIN isn't right.",
  short_pin:'The new PIN is too short.',
  bad_code:"That setup code isn't right. Copy it again from the result of the Supabase SQL script.",
  admin_exists:'This school already has an admin. Sign in instead.',
  bad_id:'School IDs can only use letters, numbers and - (like TCH-0231).',
  bad_name:'Please add a name.',
  cant_demote_self:"You can't remove your own admin role.",
  cant_delete_self:"You can't delete your own account.",
  too_many_rows:'Too many rows at once.',
  no_class:'That class no longer exists.',
  not_found:"That item couldn't be found.",
  too_many:"You've sent too many requests today.",
  bad_event:'Add a name and a start date.',
  bad_notice:'Add a title.',
  clashes:'The timetable still has problems that must be fixed first (a teacher or room booked twice, or a period without a teacher). Nothing was published, and the live timetable has not changed. Open "Check before publishing" to fix them.',
};
/* Errors that mean the database is older than the website (setup.sql was not re-run after an update) */
const NEEDS_DB_UPDATE="Your database needs the latest Slotify update. Ask whoever runs your Supabase project to open SQL Editor, paste the newest supabase/setup.sql and press Run (it keeps all your data). Nothing was changed.";
/* The database version this website needs. Must equal app.schema_version() in supabase/setup.sql. */
const NEED_SCHEMA=7;
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}};
const lsSet=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}};

async function rpc(fn,args){
  if(!CFG.url||!CFG.key||/YOUR-/.test(CFG.url+CFG.key))throw{code:'no_config'};
  let r;
  try{r=await fetch(CFG.url.replace(/\/+$/,'')+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:CFG.key,'Content-Type':'application/json'},body:JSON.stringify(args||{})})}
  catch(e){throw{code:'network'}}
  const txt=await r.text();let j=null;try{j=txt?JSON.parse(txt):null}catch{j=null}
  if(!r.ok){const e={code:(j&&j.message)||('http_'+r.status),status:r.status,pg:j&&j.code,detail:j&&j.details,hint:j&&j.hint,fn};console.warn('Slotify:',fn,r.status,j);throw e}
  return j;
}
/* short technical tail, so a screenshot of the error tells us exactly what failed */
const errTail=e=>` (${e?.fn||'?'}: ${e?.pg||e?.status||'?'})`;
function errMsg(e){
  if(e?.code==='network')return "Can't reach the internet. Check your connection and try again. Nothing was changed.";
  if(e?.code==='no_config')return 'This copy of Slotify is not connected to a database yet. Fill in config.js (see README).';
  if(e?.status===404||e?.pg==='PGRST202')return S.token?NEEDS_DB_UPDATE+errTail(e):"The database isn't set up yet. Run supabase/setup.sql in Supabase (see README).";
  if(ERR[e?.code])return ERR[e.code];
  if(/requires a WHERE clause/i.test(e?.code||''))return NEEDS_DB_UPDATE+errTail(e);
  if(e?.pg==='57014')return 'The database took too long to answer. Please try again with fewer rows at a time. Nothing was changed.';
  if(e?.status>=500||e?.status===0)return 'The database is not answering right now (it may be waking up after a holiday pause). Wait a minute and try again. Nothing was changed.';
  return `Slotify couldn't finish this. The database said: “${String(e?.code||'unknown error').slice(0,160)}”. Nothing was changed. Try again; if it keeps happening, re-run supabase/setup.sql in Supabase.`;
}

/* write through a checked function, then reload */
async function call(fn,args,{quiet}={}){
  try{const r=await rpc(fn,{p_token:S.token,...(args||{})});await refreshFresh();return{ok:true,data:r}}
  catch(e){if(e.code==='signed_out'){signOut(true);return{ok:false,e}}if(!quiet)toast(errMsg(e),'err');return{ok:false,e}}
}

function ingest(j){
  const s=j.settings||{};const d=emptyData();
  d.schoolName=s.school_name||'';
  d.profile=(s.periods||[]).length?{name:s.school_name||'',days:s.days||[],periods:s.periods,breaks:s.breaks||[],lunchAfter:+s.lunch_after||0,satPeriods:+s.sat_periods||0,
    noSportsAfterLunch:s.rules?.noSportsAfterLunch!==false,maxPerDay:+(s.rules?.maxPerDay||0),maxInRow:+(s.rules?.maxInRow||0),params:s.params||{}}:null;
  if(!d.profile&&s.params&&s.params.n)d.params=s.params;
  for(const k of ['meta','teachers','classes','rooms','subjects','draft','live','calendar','absences','covers','notes','people','mergeRules','merges','missed','notifications','delegations','swaps'])if(j[k])d[k]=j[k];
  for(const k of ['versions','requests','notices','imports','audit'])if(Array.isArray(j[k]))d[k]=j[k];
  d.rawSettings=s;
  S.d=d;S.me=j.me;S.stamp=j.stamp||0;
  S.dbBehind=(+(j.meta&&j.meta.schema)||0)<NEED_SCHEMA;
}
let rP=null;
function refresh(){
  if(rP)return rP;
  rP=(async()=>{
    try{
      const j=await rpc('slotify_data',{p_token:S.token});
      ingest(j);S.offline=false;S.savedAt=Date.now();
      lsSet('slotify:cache:'+S.me.id,{j,at:S.savedAt});
      const ses=lsGet('slotify:session');if(ses&&ses.name!==S.me.name)lsSet('slotify:session',{...ses,name:S.me.name,role:S.me.role});
    }catch(e){
      if(e.code==='signed_out'){signOut(true);return}
      S.offline=true;
    }finally{rP=null;S.loaded=true;render()}
  })();
  return rP;
}
async function refreshFresh(){while(rP){try{await rP}catch{}}return refresh()}
async function checkStamp(){
  if(!S.token||rP)return;
  try{const st=await rpc('slotify_stamp',{p_token:S.token});if(+st!==+S.stamp)refresh();else if(S.offline){S.offline=false;render()}}
  catch(e){if(e.code==='signed_out')signOut(true);else if(!S.offline){S.offline=true;render()}}
}
setInterval(()=>{if(document.visibilityState==='visible')checkStamp()},45000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkStamp()});
window.addEventListener('online',()=>checkStamp());

function startSession(r,pin){
  S.token=r.token;S.me={id:r.id,role:r.role,name:r.name,must_change:r.must_change};S.lastPin=pin||null;
  lsSet('slotify:session',{token:r.token,id:r.id,role:r.role,name:r.name});
  S.ui.tab=null;S.ui.as=null;S.loaded=false;S.d=emptyData();
  S.ui.screen=r.must_change?'newpin':'app';
  render();refresh();
}
async function signOut(expired){
  const tok=S.token;
  if(tok&&!expired)rpc('slotify_logout',{p_token:tok}).catch(()=>{});
  if(S.me)lsSet('slotify:cache:'+S.me.id,null);
  lsSet('slotify:session',null);
  S.token=null;S.me=null;S.d=emptyData();S.loaded=false;S.ui.screen='login';S.ui.as=null;
  closeModal();render();
  if(expired)toast('Please sign in again.');
}
