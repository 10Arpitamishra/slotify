'use strict';
/* =========================================================
   Slotify — shared helpers, state and timetable logic
   ========================================================= */
const DAYN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DAYFULL={Mon:'Monday',Tue:'Tuesday',Wed:'Wednesday',Thu:'Thursday',Fri:'Friday',Sat:'Saturday',Sun:'Sunday'};
const pad=n=>String(n).padStart(2,'0');
const iso=dt=>dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate());
const today=()=>iso(new Date());
const parseISO=s=>{const a=String(s||'').slice(0,10).split('-').map(Number);return new Date(a[0]||2000,(a[1]||1)-1,a[2]||1)};
const addDays=(s,n)=>{const d=parseISO(s);d.setDate(d.getDate()+n);return iso(d)};
const niceDate=(s,o)=>parseISO(s).toLocaleDateString(undefined,o||{weekday:'short',day:'numeric',month:'short'});
const niceTime=t=>t?new Date(t).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'';
const toMin=t=>{const a=String(t||'0:0').split(':').map(Number);return (a[0]||0)*60+(a[1]||0)};
const fmtMin=m=>pad(Math.floor(m/60)%24)+':'+pad(m%60);
const slug=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const idOk=s=>/^[A-Z0-9_-]{2,40}$/.test(s);
const cleanId=s=>String(s||'').trim().toUpperCase().replace(/\s+/g,'');
const clone=o=>JSON.parse(JSON.stringify(o||{}));
const plural=(n,w,ws)=>n+' '+(n===1?w:(ws||w+'s'));
const ICON={
home:'<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
grid:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
swap:'<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
inbox:'<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-7z"/>',
bell:'<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21h4"/>',
gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
key:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3M18 5l2 2"/>',
paste:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="M20 6 9 17l-5-5"/>',x:'<path d="M18 6 6 18M6 6l12 12"/>',
alert:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
left:'<path d="m15 18-6-6 6-6"/>',right:'<path d="m9 18 6-6-6-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
note:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
history:'<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
send:'<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
week:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 13h2M12 13h2M16 13h2M8 17h2M12 17h2"/>',
trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
print:'<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
down:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
refresh:'<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.8-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>'
};
const ic=(n,c='')=>`<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]||''}</svg>`;

/* ---------- state ---------- */
const emptyData=()=>({profile:null,schoolName:'',meta:{},teachers:{},classes:{},rooms:{},subjects:{},draft:{},live:{},versions:[],calendar:{},absences:{},covers:{},requests:[],notices:[],merges:[],missed:[],notifications:[],delegations:[],swaps:[],notes:{},people:{},imports:[],mergeRules:{},audit:[]});
const S={
  token:null,me:null,stamp:0,loaded:false,offline:false,savedAt:null,lastPin:null,
  d:emptyData(),
  ui:{screen:'boot',tab:null,cls:null,date:today(),view:'class',src:'draft',freeDay:null,tch:null,as:null,tdate:today(),ptab:'teacher',sview:'day'},
};

/* ---------- data accessors ---------- */
const P=()=>S.d.profile;
const days=()=>P()?.days||[];
const periods=()=>P()?.periods||[];
function nPeriods(di){const p=P();if(!p)return 0;const n=periods().length;return (p.satPeriods&&days()[di]==='Sat')?Math.min(+p.satPeriods,n):n}
const dayIdx=date=>days().indexOf(DAYN[parseISO(date).getDay()]);
const lunchAfter=()=>+(P()?.lunchAfter||0);
const T=id=>S.d.teachers[id];
const tName=id=>id?(T(id)?.name||id):'—';
const cName=cid=>S.d.classes[cid]?.name||cid||'—';
const SUB=id=>S.d.subjects[id];
const sName=id=>SUB(id)?.name||id||'';
const sShort=id=>SUB(id)?.short||SUB(id)?.name||id||'';
const rName=id=>S.d.rooms[id]?.name||id||'';
const sortBy=(obj,f)=>Object.keys(obj).sort((a,b)=>String(f(obj[a],a)).localeCompare(String(f(obj[b],b)),undefined,{numeric:true}));
const classIds=()=>sortBy(S.d.classes,c=>c.name);
const teacherIds=()=>sortBy(S.d.teachers,t=>t.name);
const subjectIds=()=>sortBy(S.d.subjects,s=>s.name);
const roomIds=()=>sortBy(S.d.rooms,r=>r.name);
const cellsOf=(src,cid)=>(S.d[src]&&S.d[src][cid])||{};
function sortObj(o){const r={};Object.keys(o).sort().forEach(k=>{if(o[k]&&(o[k].s||o[k].t))r[k]={s:o[k].s||'',t:o[k].t||'',r:o[k].r||''}});return r}
function changedClasses(){return classIds().filter(cid=>JSON.stringify(sortObj(cellsOf('draft',cid)))!==JSON.stringify(sortObj(cellsOf('live',cid))))}
function busyMap(src){const m={};for(const cid in S.d.classes){const cells=cellsOf(src,cid);for(const k in cells){const c=cells[k];if(!c)continue;const e=m[k]||(m[k]={t:{},r:{}});if(c.t)(e.t[c.t]||(e.t[c.t]=[])).push(cid);if(c.r)(e.r[c.r]||(e.r[c.r]=[])).push(cid)}}return m}
function teacherDay(src,tid,di){const out=[];for(const cid in S.d.classes){const cells=cellsOf(src,cid);for(let p=1;p<=nPeriods(di);p++){const c=cells[di+'-'+p];if(c&&c.t===tid)out.push({p,cid,...c})}}return out.sort((a,b)=>a.p-b.p)}
function teacherWeekCount(src,tid){let n=0;for(const cid in S.d.classes){const cells=cellsOf(src,cid);for(const k in cells)if(cells[k]?.t===tid)n++}return n}
const subjColor=id=>'c'+((SUB(id)?.c??0)%10);

/* ---------- checks ----------
   Three levels:
     err  = Must fix. Blocks publishing (the server checks the same clash rules).
     warn = Please check. Unusual but may be right; never blocks publishing.
     info = For your information. Nothing to do unless you want to.
   Every issue says what is wrong (msg), why it matters (why), what to check, and how to fix it. */
const LVL={err:{name:'Must fix',tag:'Blocks publishing',sym:'!'},warn:{name:'Please check',tag:'Does not block publishing',sym:'?'},info:{name:'For your information',tag:'Nothing to fix',sym:'i'}};
const isOpenSubj=sid=>!!SUB(sid)?.open;
const teaches=(tid,sid)=>!!sid&&((T(tid)?.subjects||[]).includes(sid)||isOpenSubj(sid));
function issues(src){
  const out=[];const p=P();if(!p)return out;
  const add=(lvl,code,cid,k,o)=>{const c=cellsOf(src,cid)[k]||{};out.push({lvl,code,cid,k,s:c.s||'',t:c.t||'',...o})};
  const inRange=k=>{const di=+k.split('-')[0],pp=+k.split('-')[1];return di<days().length&&pp>=1&&pp<=nPeriods(di)};
  const bm=busyMap(src);
  for(const k in bm){if(!inRange(k))continue;const e=bm[k];
    for(const t in e.t)if(e.t[t].length>1)e.t[t].forEach(cid=>add('err','teacher_clash',cid,k,{others:e.t[t].filter(c=>c!==cid),
      msg:`${tName(t)} is booked in ${e.t[t].map(cName).join(' and ')} at the same time`,why:'A teacher cannot be in two classes at once. Students would be left without a teacher.',
      check:`Which class should ${tName(t)} really be in at this time?`,fix:`Pick a free teacher for one of the classes, or move one period.`}));
    for(const r in e.r){const cls=e.r[r],room=S.d.rooms[r];if(!room)continue;const str=cls.reduce((a,c)=>a+(+S.d.classes[c]?.strength||0),0);
      if(cls.length>1&&!room.shared)cls.forEach(cid=>add('err','room_clash',cid,k,{others:cls.filter(c=>c!==cid),msg:`${room.name} is booked by ${cls.map(cName).join(' and ')} at the same time`,
        why:'Two classes cannot use the same room at once.',check:`Does one of these classes use a different room?`,fix:'Choose another room for one class, or tick "Several classes can use it at once" for this room in School setup.'}));
      else if(+room.capacity&&str>+room.capacity)cls.forEach(cid=>add('err','room_small',cid,k,{msg:`${room.name} holds ${room.capacity}, but ${cls.length>1?'these classes have':cName(cid)+' has'} ${str} students`,
        why:'The room is too small for the students in it.',check:'Are the room size and class size in School setup right?',fix:'Choose a bigger room, or correct the numbers in School setup.'}));}
  }
  const elig={};
  for(const cid of classIds()){const cells=cellsOf(src,cid);
    for(const k in cells){const c=cells[k];if(!c||!inRange(k))continue;const pp=+k.split('-')[1];
      const s=SUB(c.s);
      if(c.s&&!c.t)add('err','no_teacher',cid,k,{msg:`${sName(c.s)} has no teacher yet`,why:'Students would see this period without a teacher.',check:`Who teaches ${sName(c.s)} to ${cName(cid)}?`,fix:'Pick a teacher for this period, or clear the period.'});
      if(c.t&&!T(c.t))add('err','unknown_teacher',cid,k,{msg:`Teacher ${c.t} is not an active teacher`,why:'This teacher was deleted or switched off, so nobody would come to this period.',check:'Has this teacher left the school?',fix:'Pick another teacher for this period.'});
      if(c.t&&!c.s)add('warn','no_subject',cid,k,{msg:`${tName(c.t)} is in this period, but no subject is set`,why:'Students and the teacher will see "—" instead of a subject.',check:`What does ${tName(c.t)} teach ${cName(cid)} in this period?`,fix:'Choose the subject for this period.'});
      if(s&&s.kind==='lab'&&c.r&&S.d.rooms[c.r]?.type!=='lab')add('warn','lab',cid,k,{msg:`${s.name} usually needs a lab; ${rName(c.r)} is not a lab`,why:'Practical subjects normally need lab equipment.',check:'Is a lab needed for this period?',fix:'Choose a lab as the room, or leave it if this is a theory period.'});
      if(s&&s.kind==='sports'&&p.noSportsAfterLunch&&lunchAfter()&&pp>lunchAfter())add('warn','sports_after_lunch',cid,k,{msg:`${s.name} is after lunch — your rule says no sports after lunch`,why:'Your school rule (School setup) avoids sports after lunch.',check:'Can this period move before lunch?',fix:'Swap it with a period before lunch, or turn the rule off in School setup.'});
      if(c.t&&T(c.t)&&c.s&&!teaches(c.t,c.s)){const list=T(c.t).subjects||[];const g=c.t+'|'+c.s;(elig[g]||(elig[g]=[])).push({cid,k});
        if(list.length)add('warn','not_eligible',cid,k,{group:g,msg:`${tName(c.t)} doesn't usually teach ${sName(c.s)}`,why:`${sName(c.s)} is not in ${tName(c.t)}'s list of subjects (People & PINs → Edit), so Slotify can't tell if this is right.`,
          check:`Is ${tName(c.t)} allowed to take ${sName(c.s)}?`,fix:`If yes, press "Yes, ${tName(c.t)} can teach ${sName(c.s)}". If any teacher may take ${sName(c.s)}, mark it "Any teacher". If not, pick another teacher.`});
        else add('info','teacher_no_subjects',cid,k,{group:g,msg:`${tName(c.t)} has no subjects listed yet`,why:'Without a subject list, Slotify cannot check this teacher or suggest them for cover.',check:`Which subjects does ${tName(c.t)} teach?`,fix:`Press "Yes, ${tName(c.t)} can teach ${sName(c.s)}", or add their subjects under People & PINs.`});}
    }
    for(let di=0;di<days().length;di++){const empty=[];for(let pp=1;pp<=nPeriods(di);pp++){const c=cells[di+'-'+pp];if(!c||(!c.s&&!c.t))empty.push(pp)}
      if(empty.length&&empty.length<nPeriods(di))add('info','empty',cid,di+'-'+empty[0],{msg:`${plural(empty.length,'empty period')} on ${DAYFULL[days()[di]]} (${empty.map(x=>'P'+x).join(', ')})`,why:'Students will see these as free periods.',check:'Are these meant to be free periods?',fix:'Tap the period to add a subject and teacher, or leave it free.'})}
  }
  for(const tid of teacherIds())for(let di=0;di<days().length;di++){const list=teacherDay(src,tid,di);if(!list.length)continue;
    const maxDay=+T(tid).maxPerDay||+p.maxPerDay||0;
    if(maxDay&&list.length>maxDay)add('warn','max_day',list[0].cid,di+'-'+list[0].p,{msg:`${tName(tid)} has ${list.length} periods on ${DAYFULL[days()[di]]} (limit ${maxDay})`,why:'More periods than your daily limit can tire the teacher.',check:`Can another teacher take one of ${tName(tid)}'s periods that day?`,fix:'Give one period to another teacher, or change the limit in School setup.'});
  }
  for(const i of out)if(i.group)i.groupSize=elig[i.group].length;
  return out;
}
/* group repeated "doesn't usually teach" warnings: UMA · Revision → 5 periods */
function issueGroups(list){const g={},rest=[];for(const i of list){if(i.group&&i.groupSize>1){(g[i.group]||(g[i.group]=[])).push(i)}else rest.push(i)}return{groups:Object.values(g),rest}}
const issueWhere=i=>`${cName(i.cid)} · ${days()[+i.k.split('-')[0]]||''} · P${i.k.split('-')[1]}`;
function classReadiness(src){const iss=issues(src);return classIds().map(cid=>{let total=0,filled=0;const cells=cellsOf(src,cid);
  for(let di=0;di<days().length;di++)for(let pp=1;pp<=nPeriods(di);pp++){total++;const c=cells[di+'-'+pp];if(c&&(c.s||c.t))filled++}
  const mine=iss.filter(i=>i.cid===cid);return{cid,total,filled,errs:mine.filter(i=>i.lvl==='err').length,warns:mine.filter(i=>i.lvl==='warn').length}})}
/* how a class's draft differs from what is live */
function classDiff(cid){const a=sortObj(cellsOf('draft',cid)),b=sortObj(cellsOf('live',cid));let added=0,changed=0,removed=0;
  for(const k in a){if(!b[k])added++;else if(JSON.stringify(a[k])!==JSON.stringify(b[k]))changed++}for(const k in b)if(!a[k])removed++;return{added,changed,removed}}

/* ---------- calendar, absence and cover logic ---------- */
const KINDS={holiday:'Holiday',exam:'Exam',event:'Event / trip',ptm:'Parent meeting',duty:'Outside duty',other:'Other'};
const PARTS={full:'Full day',first:'First half',second:'Second half'};
const inRange=(date,ev)=>date>=ev.from&&date<=(ev.to||ev.from);
function eventsOn(date){return Object.entries(S.d.calendar).filter(([,e])=>inRange(date,e)).map(([id,e])=>({id,...e}))}
function closedOn(date){return eventsOn(date).find(e=>e.kind==='holiday'&&!(e.classes||[]).length)}
function classOut(date,cid){return eventsOn(date).find(e=>['holiday','event','exam'].includes(e.kind)&&(e.classes||[]).includes(cid))}
const partList=part=>/^p:/.test(part||'')?part.slice(2).split(',').map(Number).filter(Boolean):null;
const partLabel=part=>{const l=partList(part);return l?'Periods '+l.join(', '):(PARTS[part||'full']||'Full day')};
/* the "part of day" picker: whole day, halves, or chosen periods */
function partPicker(cur){const n=Math.max(...days().map((_,i)=>nPeriods(i)),1);const sel=partList(cur)?'periods':(cur||'full');
  return `<label class="f">Part of day<select name="part" data-ch="partsel">${Object.entries(PARTS).map(([k,l])=>opt(k,l,k===sel)).join('')}${opt('periods','Selected periods',sel==='periods')}</select></label>
  <div class="f" id="pp-box" ${sel==='periods'?'':'hidden'}><span>Which periods?</span><div class="row wrap">${Array.from({length:n},(_,i)=>`<label class="check"><input type="checkbox" name="pp" value="${i+1}" ${(partList(cur)||[]).includes(i+1)?'checked':''}>P${i+1}</label>`).join('')}</div></div>`}
function partValue(){const v=fv('part')||'full';if(v!=='periods')return v;const l=fvAll('pp');return l.length?'p:'+l.join(','):''}
function partCovers(part,p){if(!part||part==='full')return true;const pl=partList(part);if(pl)return pl.includes(p);const la=lunchAfter()||Math.ceil(periods().length/2);return part==='first'?p<=la:p>la}
function awayOn(date){
  const m={};
  for(const [id,a] of Object.entries(S.d.absences))if(a.date===date)m[a.tid]={part:a.part||'full',why:a.why||'Away',pending:false,id};
  for(const e of eventsOn(date))if(e.kind==='duty')for(const t of e.teachers||[])if(!m[t])m[t]={part:'full',why:e.title||'Duty',pending:false,duty:true};
  for(const r of S.d.requests){if(r.status!=='pending'||!['leave','today'].includes(r.type))continue;
    if(date>=r.from&&date<=(r.to||r.from)&&!m[r.tid])m[r.tid]={part:r.part||'full',why:r.type==='today'?'Says not coming':'Asked for leave',pending:true,rid:r.id}}
  return m;
}
const awayAt=(info,p)=>info&&partCovers(info.part,p);
function coversOn(date){return Object.entries(S.d.covers).filter(([,c])=>c.date===date).map(([id,c])=>({id,...c}))}
function weekStart(date){const d=parseISO(date);const wd=(d.getDay()+6)%7;d.setDate(d.getDate()-wd);return iso(d)}
function coversThisWeek(tid,date){const ws=weekStart(date),we=addDays(ws,6);return Object.values(S.d.covers).filter(c=>c.sub===tid&&c.date>=ws&&c.date<=we).length}
function candidates(date,cid,p,subj){
  const di=dayIdx(date);if(di<0)return[];
  const bm=busyMap('live')[di+'-'+p]||{t:{}};const away=awayOn(date);const cov=coversOn(date);
  const res=[];
  for(const tid of teacherIds()){
    if(awayAt(away[tid],p))continue;
    if((bm.t[tid]||[]).some(c=>!classOut(date,c)))continue;
    if(cov.some(c=>c.sub===tid&&+c.p===+p))continue;
    const own=teacherDay('live',tid,di).filter(x=>!classOut(date,x.cid)).length;
    const load=own+cov.filter(c=>c.sub===tid).length;
    const wk=coversThisWeek(tid,date);
    const teaches=subj&&(T(tid).subjects||[]).includes(subj);
    const ct=S.d.classes[cid]?.ct===tid;
    const maxDay=+T(tid).maxPerDay||+P()?.maxPerDay||99;
    let score=100-load*8-wk*5+(teaches?12:0)+(ct?6:0);if(load>=maxDay)score-=40;
    const why=[`${plural(load,'period')} that day`,`${plural(wk,'cover')} this week`];
    if(teaches)why.unshift('teaches '+sShort(subj));if(ct)why.unshift('class teacher');
    res.push({tid,score,why,load});
  }
  return res.sort((a,b)=>b.score-a.score);
}
function schoolDaysBetween(from,to){const out=[];let d=from;const end=to&&to>=from?to:from;let guard=0;while(d<=end&&guard++<120){if(dayIdx(d)>=0&&!closedOn(d))out.push(d);d=addDays(d,1)}return out}
function coverNeeds(date){const di=dayIdx(date);const res={list:[],need:0,done:0,away:{}};if(di<0||closedOn(date))return res;
  const away=awayOn(date);res.away=away;
  for(const tid in away){const info=away[tid];for(const x of teacherDay('live',tid,di)){if(!awayAt(info,x.p))continue;const id=`${date}_${x.cid}_${x.p}`;res.list.push({tid,info,...x,out:classOut(date,x.cid),id,cover:S.d.covers[id]})}}
  const need=res.list.filter(x=>!x.out);res.need=need.length;res.done=need.filter(x=>x.cover).length;return res}

/* ---------- school data check: is the school's own setup complete and consistent? ---------- */
/* Returns [{lvl,title,msg,why,fix,go}] — go is the id of the Setup card to open. Pure reading, nothing is changed. */
function dataChecks(){
  const out=[];const add=(lvl,title,msg,why,fix,go)=>out.push({lvl,title,msg,why,fix,go});
  const cls=classIds(),ts=teacherIds(),subs=subjectIds(),rooms=roomIds();
  if(!P())return[{lvl:'err',title:'School times',msg:'The school days and periods are not set yet.',why:'Slotify needs them for every other check.',fix:'Press "Set up" under School and bell times.',go:'top'}];
  if(!cls.length)add('err','Classes','There are no classes yet.','Every timetable is made per class.','Add your classes.','sec-classes');
  if(!ts.length)add('err','Teachers','There are no teachers yet.','A timetable needs teachers.','Add teachers under People & PINs.','people');
  const noStu=cls.filter(c=>!(+S.d.classes[c].strength)),diff=cls.filter(c=>{const x=S.d.classes[c];return +x.strength&&+x.listed&&+x.listed!==+x.strength}),noCt=cls.filter(c=>!S.d.classes[c].ct);
  if(noStu.length)add('warn',plural(noStu.length,'class','classes')+' with no students',noStu.map(cName).map(n=>'Class '+n).join(', ')+' ha'+(noStu.length===1?'s':'ve')+' no students yet.','Slotify cannot check room sizes or joined classes without a student count.','Add the students under People & PINs.','people');
  if(diff.length)add('info','Typed class sizes differ from the student list',diff.map(c=>`Class ${cName(c)}: typed ${S.d.classes[c].listed}, list ${S.d.classes[c].strength}`).join(' · ')+'. Slotify uses the student list.','The student list is the most up to date.','Nothing to do. You can also correct the typed numbers.','sec-classes');
  if(noCt.length)add('info','No class teacher chosen',noCt.map(c=>'Class '+cName(c)).join(', ')+'.','Class teachers are used first when someone is needed for a class.','Choose one for each class under Classes.','sec-classes');
  for(const t of ts)if(!(T(t).subjects||[]).length)add('warn',tName(t),'No subjects listed for this teacher.','Without subjects Slotify cannot check this teacher or suggest cover.','Tick their subjects under People & PINs.','people');
  const used={};for(const src of['live','draft'])for(const cid of classIds()){const cells=cellsOf(src,cid);for(const k in cells){const c=cells[k];if(c.s)used[c.s]=(used[c.s]||0)+1}}
  for(const sid of subs){const x=SUB(sid);if(x.open)continue;
    const who=ts.filter(t=>(T(t).subjects||[]).includes(sid));
    if(!who.length&&used[sid])add('warn',x.name,`Used in ${plural(used[sid],'period')}, but no teacher has it in their list.`,'Slotify cannot check or cover it.','Tick it for the right teacher, or mark it "Any teacher".','sec-subjects');
    else if(who.length===1&&used[sid])add('info',x.name,`Only ${tName(who[0])} teaches ${x.name} (${plural(used[sid],'period')} a week).`,`If ${tName(who[0])} is away, no one else is listed to teach it. Cover can only be supervised work.`,'Nothing to fix. Add a second teacher to the subject if one can teach it.','sec-subjects');}
  const blank=[];for(const cid of classIds()){const cells=cellsOf('draft',cid);for(const k in cells){const c=cells[k];if(c.t&&!c.s)blank.push({cid,k,t:c.t})}}
  if(blank.length){const by={};blank.forEach(b=>by[b.t]=(by[b.t]||0)+1);
    add('warn','Periods with no subject',`${plural(blank.length,'period')} in the draft ${blank.length===1?'has':'have'} a teacher but no subject (${Object.entries(by).map(([t,n])=>tName(t)+' '+n).join(', ')}).`,'Without a subject Slotify cannot tell what the period is, or whether the teacher can be replaced.','Open the Timetable and choose the subject for each of these periods.','timetable')}
  // can anyone ever be free?
  if(P()&&S.d.meta?.version&&ts.length){const bm=busyMap('live');let slots=0,full=0;
    for(let di=0;di<days().length;di++)for(let p=1;p<=nPeriods(di);p++){slots++;const e=bm[di+'-'+p];const busy=e?Object.keys(e.t).filter(t=>T(t)).length:0;if(busy>=ts.length)full++}
    if(slots&&full===slots)add('info','Nobody is ever free',`All ${ts.length} teachers are teaching in every one of the ${slots} periods of the week.`,'When a teacher is away there is no free teacher to take the class. Cover has to be done by joining classes or by using Revision, Activity or PT periods.','Set when classes may join (below). Revision, Activity and PT can be joined to free a teacher.','sec-merge');
    else if(full)add('info','Few free teachers',`In ${full} of ${slots} periods every teacher is already teaching.`,'No teacher can cover in those periods.','Nothing to fix.','sec-merge')}
  if(!rooms.some(r=>S.d.rooms[r].type==='class'))add('warn','Classrooms','No classrooms are recorded.','Slotify cannot check whether joined classes fit in a room.','Add a classroom and how many students it holds, under Rooms.','sec-rooms');
  for(const r of rooms){const x=S.d.rooms[r];if(x.type==='class'&&!(+x.capacity))add('warn',x.name,'This classroom has no size.','Slotify cannot check if students fit.','Enter how many students it holds.','sec-rooms');
    if(x.home&&S.d.classes[x.home]&&+x.capacity&&+S.d.classes[x.home].strength>+x.capacity)add('warn',x.name,`${S.d.classes[x.home].name} has ${S.d.classes[x.home].strength} students but the room holds ${x.capacity}.`,'The class does not fit in its own room.','Correct the room size or the class.','sec-rooms')}
  const rules=S.d.mergeRules||{};
  if(!Object.keys(rules).length)add('info','Joining classes','No rules yet about which classes may join.','Until you say so, Slotify will not suggest joining classes.','Add a rule per subject under "When classes may join".','sec-merge');
  for(const sid in rules){if(!SUB(sid))continue;const bad=(rules[sid].classes||[]).filter(c=>!S.d.classes[c]);if(bad.length)add('warn',sName(sid),'A joining rule names a class that no longer exists.','The rule cannot be used for that class.','Edit the rule.','sec-merge')}
  const order={err:0,warn:1,info:2};return out.sort((a,b)=>order[a.lvl]-order[b.lvl]);
}
const mergeRuleOf=sid=>(S.d.mergeRules||{})[sid]||null;
/* may these classes join for this subject? {ok, why} — used by the absence engine in a later phase */
function mayJoin(sid,cids){const r=mergeRuleOf(sid);if(!r)return{ok:false,why:`No rule lets classes join for ${sName(sid)}.`};
  if((r.classes||[]).length){const bad=cids.filter(c=>!r.classes.includes(c));if(bad.length)return{ok:false,why:`${sName(sid)} may only be joined for ${r.classes.map(cName).join(', ')}.`}}
  return{ok:true,why:''}}


/* ---------- absence engine adapter: gives js/engine.js a plain copy of the school ---------- */
function engineCtx(){
  const d=S.d,pick=(o,f)=>Object.fromEntries(Object.entries(o||{}).map(([k,v])=>[k,f(v)]));
  return{dayIndex:dayIdx,nPeriods:nPeriods,days:days(),
    teachers:pick(d.teachers,t=>({name:t.name,subjects:t.subjects||[],maxPerDay:+t.maxPerDay||0})),
    classes:pick(d.classes,c=>({name:c.name,strength:+c.strength||0,ct:c.ct||''})),
    subjects:pick(d.subjects,s=>({name:s.name,kind:s.kind,open:!!s.open})),
    rooms:pick(d.rooms,r=>({name:r.name,type:r.type,capacity:+r.capacity||0,shared:!!r.shared,home:r.home||''})),
    live:d.live||{},mergeRules:pick(d.mergeRules,r=>({classes:r.classes||[],max:+r.max||0,gap:r.gap==null?null:+r.gap})),
    rules:{maxPerDay:+(P()&&P().maxPerDay)||0,maxInRow:0},defaultRoomCapacity:30,
    covers:Object.values(d.covers||{}).filter(c=>c.sub).map(c=>({date:c.date,cid:c.cid,p:+c.p,sub:c.sub})),
    classOut:(date,cid)=>!!classOut(date,cid),closedOn:date=>!!closedOn(date),maxGradeGap:1};
}
/* the yearly timetable generator uses the same school facts; PT and Activity are the lessons that can be joined in a shared space */
function genCtx(){const c=engineCtx();c.lunchAfter=lunchAfter();c.venueSubjects=Object.keys(S.d.subjects||{}).filter(k=>S.d.subjects[k].kind==='sports');return c}
/* who is away on a date, in the engine's form: 'all' or a list of periods */
function engineAway(date,only){
  const m={},aw=awayOn(date);
  for(const t in aw){if(only&&only!==t)continue;const i=aw[t];m[t]=i.part==='full'||!i.part?'all':{periods:Array.from({length:nPeriods(dayIdx(date))},(_,k)=>k+1).filter(p=>partCovers(i.part,p))}}
  return m;
}
function absencePlan(date,away){
  const ctx=engineCtx();const r=Engine.planDay(ctx,date,away);
  r.checked=r.options.map(o=>Engine.validate(ctx,date,away,o));
  return r;
}


/* ---------- approval centre helpers ---------- */
/* what the engine needs to know about a teacher being away for one request on one date */
function requestAway(r,date){
  const a={...engineAway(date)};const di=dayIdx(date);
  a[r.tid]=!r.part||r.part==='full'?'all':{periods:Array.from({length:nPeriods(di)},(_,k)=>k+1).filter(p=>partCovers(r.part,p))};
  return a;
}
/* a short, honest summary of what approving would mean, day by day (nothing is saved) */
function requestImpact(r){
  const days=schoolDaysBetween(r.from,r.to);const out=[];
  for(const date of days.slice(0,7)){
    let p;try{p=absencePlan(date,requestAway(r,date))}catch(e){out.push({date,err:true});continue}
    const su=p.summary||{lessons:0,classes:0},best=p.options[0];
    out.push({date,lessons:su.lessons||0,classes:su.classes||0,complete:!!p.complete,self:best?best.stats.unresolved:0,supervised:best?best.stats.supervised:0,joins:best?best.stats.merges+best.stats.released:0,why:p.why.slice(0,2)});
  }
  return{days:out,more:Math.max(0,days.length-7)};
}
/* turn one option of a plan into the rows the database saves */
function planPayload(date,r,i){
  const o=r.options[i];const absent={};for(const x of r.impact)absent[x.cid+'|'+x.p]=x.tid;
  const di=dayIdx(date),rows=[],merges=[];
  for(const a of o.assignments){
    if(a.kind==='sub')for(const c of a.classes)rows.push({date,cid:c,p:a.p,absent:absent[c+'|'+a.p]||a.from||'',sub:a.tid,self:false,subj:a.sid||'',r:''});
    else if(a.kind==='none')rows.push({date,cid:a.cid,p:a.p,absent:absent[a.cid+'|'+a.p]||a.from||'',sub:'',self:true,subj:a.sid||'',r:''});
    else if(a.kind==='merge'){const own=(cellsOf('live',a.cid)[di+'-'+a.p])||{};
      merges.push({cid:a.cid,host:a.host,p:a.p,hs:a.hostSid||'',ht:a.hostTid||'',gs:a.released?(own.s||''):(a.sid||own.s||''),absent:a.released?(own.t||''):(absent[a.cid+'|'+a.p]||a.from||''),freed:a.released?(a.freed||''):'',lesson:a.lesson==='delivered'?'delivered':'replaced'})}}
  return{rows,merges};
}

/* ---------- swaps: one teacher asks another to take a period ---------- */
function freeTeachersAt(date,p,except){
  const di=dayIdx(date);if(di<0)return [];
  return teacherIds().filter(t=>t!==except&&!teacherDay('live',t,di).some(x=>x.p===p)
    &&!coversOn(date).some(c=>c.sub===t&&+c.p===p)&&!((awayOn(date)[t])&&awayAt(awayOn(date)[t],p)));
}
const SWAPST={asked:'Waiting for the colleague',accepted:'Waiting for the office',declined:'Declined',approved:'Approved',rejected:'Not approved',cancelled:'Cancelled'};
const swapLine=w=>`${niceDate(w.date)} · P${w.p} · ${cName(w.cid)}${w.bcid?` (and ${cName(w.bcid)} P${w.bp} in return)`:''}`;
function swapInbox(tid){
  const mine=(S.d.swaps||[]).filter(w=>w.to===tid&&w.status==='asked'&&w.date>=today());
  const sent=(S.d.swaps||[]).filter(w=>w.from===tid&&['asked','accepted'].includes(w.status)&&w.date>=today());
  if(!mine.length&&!sent.length)return '';
  return `<section class="card" id="swaps"><h3 style="margin:0 0 6px">Period swaps</h3><div class="col">
   ${mine.map(w=>`<div class="row between wrap" style="gap:8px"><div class="grow"><b>${h(tName(w.from))}</b> asks you to take<div class="small">${h(swapLine(w))}</div>${w.reason?`<div class="small muted">“${h(w.reason)}”</div>`:''}</div><span class="row"><button class="btn sm" data-a="swap-yes" data-id="${h(w.id)}">Yes, I can</button><button class="btn sec sm" data-a="swap-no" data-id="${h(w.id)}">No</button></span></div>`).join('')}
   ${sent.map(w=>`<div class="row between wrap" style="gap:8px"><div class="grow">You asked <b>${h(tName(w.to))}</b><div class="small">${h(swapLine(w))}</div><div class="small muted">${h(SWAPST[w.status])}</div></div><button class="btn ghost sm" data-a="swap-cancel" data-id="${h(w.id)}">Cancel</button></div>`).join('')}</div></section>`;
}
function swapOpen(cid,p){
  const date=S.ui.tdate,me=S.ui.as||S.me.id;const free=freeTeachersAt(date,p,me);
  if(!free.length){toast('Nobody is free in that period.','err');return}
  S.ui.swapCtx={date,cid,p};
  modal(`Ask someone to take P${p}`,`<p class="small">${h(cName(cid))} · ${h(niceDate(date))}. Only teachers who are free in that period are listed. Your colleague answers first, then the office approves.</p>
   <label class="f">Who<select name="to" data-ch="swapto">${free.map(t=>opt(t,tName(t))).join('')}</select></label>
   <label class="f">In return, take one of their lessons <span class="hint">(optional)</span><select name="back" id="swap-back">${swapBackOptions(free[0])}</select></label>
   <label class="f">Reason (optional)<input type="text" name="reason" maxlength="200"></label>`,
   `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="swap-send">${ic('send')}Send</button>`);
}
function swapBackOptions(t){
  const {date,p}=S.ui.swapCtx;const di=dayIdx(date),me=S.ui.as||S.me.id;
  const mineBusy=teacherDay('live',me,di).map(x=>x.p);
  const opts=teacherDay('live',t,di).filter(x=>x.p!==p&&!mineBusy.includes(x.p)).map(x=>opt(x.cid+'|'+x.p,`P${x.p} · ${cName(x.cid)} · ${sName(x.s)}`));
  return opt('','No, just this period')+opts.join('');
}

/* ---------- notifications ---------- */
const NOTE_ICON={cover:'swap',cover_cancelled:'info',join:'info',request_new:'inbox',request_decided:'check',delegate:'key'};
function notifCard(){
  const list=(S.d.notifications||[]);const fresh=list.filter(n=>!n.read||(n.ack&&!n.acked));
  if(!fresh.length)return '';
  return `<section class="card" id="notifs"><div class="row between wrap"><h3 style="margin:0">New for you <span class="muted">(${fresh.length})</span></h3><button class="btn ghost sm" data-a="notif-read">Mark all read</button></div><div class="col" style="margin-top:6px">${fresh.slice(0,8).map(n=>`<div class="row between wrap" style="gap:8px"><div class="grow"><b>${h(n.title)}</b>${n.body?`<div class="small muted">${h(n.body)}</div>`:''}</div>${n.ack&&!n.acked?`<button class="btn sm" data-a="notif-ack" data-id="${h(n.id)}">Got it</button>`:''}</div>`).join('')}</div></section>`;
}

/* ---------- ui primitives ---------- */
function toast(msg,kind){const box=document.getElementById('toasts');const el=document.createElement('div');el.className='toast'+(kind==='err'?' err':'');el.textContent=msg;box.appendChild(el);while(box.children.length>3)box.firstChild.remove();setTimeout(()=>el.remove(),kind==='err'?6000:3500)}
let modalCb=null;
function modal(title,body,foot,opt={}){
  const m=document.getElementById('modal');
  m.innerHTML=`<div class="scrim" data-a="scrim"><div class="modal ${opt.wide?'wide':''}" role="dialog" aria-modal="true" aria-label="${h(title)}"><header><h2>${h(title)}</h2><button class="btn ghost sm" data-a="close" aria-label="Close">${ic('x')}</button></header><form class="body" id="mf" onsubmit="return false">${body}</form>${foot?`<footer>${foot}</footer>`:''}</div></div>`;
  const f=m.querySelector('input:not([type=hidden]):not([type=checkbox]):not([readonly]),select,textarea');if(f&&!opt.nofocus)setTimeout(()=>f.focus(),30);
}
function closeModal(){document.getElementById('modal').innerHTML='';modalCb=null}
const isModalOpen=()=>!!document.getElementById('modal').firstChild;
function fv(name){const f=document.getElementById('mf');if(!f)return '';const el=f.elements[name];if(!el)return '';if(el.type==='checkbox')return el.checked;return String(el.value??'').trim()}
function fvAll(name){const f=document.getElementById('mf');return f?[...f.querySelectorAll(`input[name="${name}"]:checked`)].map(i=>i.value):[]}
function confirmBox(title,text,okLabel,cb,danger=true){modal(title,`<p>${h(text)}</p>`,`<button class="btn sec" data-a="close">Cancel</button><button class="btn ${danger?'danger':''}" data-a="confirm-ok">${h(okLabel)}</button>`,{nofocus:true});modalCb=cb}
const opt=(v,label,sel)=>`<option value="${h(v)}"${sel?' selected':''}>${h(label)}</option>`;
const seg=(field,items,cur)=>`<div class="seg" role="group">${items.map(([v,l])=>`<button type="button" data-a="seg" data-f="${field}" data-v="${h(v)}" aria-pressed="${cur===v}">${h(l)}</button>`).join('')}</div>`;
function dateBar(field,date){return `<div class="datebar"><button class="btn sec sm" data-a="date-step" data-f="${field}" data-v="-1" aria-label="Previous day">${ic('left')}</button><input type="date" value="${h(date)}" data-ch="date-pick" data-f="${field}" aria-label="Date"><button class="btn sec sm" data-a="date-step" data-f="${field}" data-v="1" aria-label="Next day">${ic('right')}</button>${date!==today()?`<button class="btn ghost sm" data-a="date-today" data-f="${field}">Today</button>`:''}<b class="small">${h(niceDate(date,{weekday:'long',day:'numeric',month:'long'}))}</b></div>`}
function splitRows(txt){const lines=String(txt||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);const tab=lines.some(l=>l.includes('\t'));return lines.map(l=>(tab?l.split('\t'):l.split(',')).map(x=>x.trim().replace(/^"|"$/g,'')))}
const findClass=x=>classIds().find(c=>norm(cName(c))===norm(x)||c===slug(x));
const findDay=x=>days().findIndex(d=>norm(x).slice(0,3)===norm(d));
const findSubj=x=>x?subjectIds().find(s=>norm(sName(s))===norm(x)||(SUB(s).short&&norm(SUB(s).short)===norm(x))):undefined;
const findTeacher=x=>{if(!x)return undefined;const u=cleanId(x);if(T(u))return u;return teacherIds().find(t=>norm(tName(t))===norm(x))};
const findRoom=x=>x?roomIds().find(r=>norm(rName(r))===norm(x)):undefined;
