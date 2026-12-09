'use strict';
/* =========================================================
   Slotify — "Upload photo or document": read names from photos,
   scans, screenshots and PDFs, let the office check them, then
   import them with new School IDs.

   Privacy: photos and PDFs are read INSIDE THE BROWSER (Tesseract.js
   and pdf.js). They are never uploaded or stored anywhere. Only the
   names the office confirms are saved, plus file names and a
   fingerprint (SHA-256) for the import history.
   ========================================================= */
const LIBS=Object.assign({
  tesseract:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  tessWorker:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  tessCore:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
  tessLang:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
  pdf:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  pdfWorker:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  jspdf:'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
  sri:true},(typeof window!=='undefined'&&window.SLOTIFY_LIBS)||{});
const SRI={tesseract:'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F',
  pdf:'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
  jspdf:'sha384-en/ztfPSRkGfME4KIm05joYXynqzUgbsG5nMrj/xEFAHXkeZfO3yMK8QQ+mP7p1/'};
const libLoads={};
function loadLib(name){
  if(libLoads[name])return libLoads[name];
  return libLoads[name]=new Promise((ok,bad)=>{const s=document.createElement('script');s.src=LIBS[name];s.async=true;
    if(LIBS.sri&&SRI[name]){s.integrity=SRI[name];s.crossOrigin='anonymous'}
    s.onload=()=>ok();s.onerror=()=>{delete libLoads[name];bad(new Error('lib:'+name))};document.head.appendChild(s)});
}

/* ---------- parsing: lines of text → people ---------- */
const ROMAN={i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10,xi:11,xii:12};
const HONOR=/^(?:mr|mrs|ms|miss|dr|smt|shri|sri|kum|kumari|sir|madam|mam)\.?\s+/i;
const nameKey=s=>String(s||'').trim().replace(HONOR,'').toLowerCase().replace(/[^a-z]/g,'');
/* "Class VII - C", "Std. 7C", "7-C", "Grade 7 Section C" → "7c" */
function classKey(s){let t=String(s||'').toLowerCase().replace(/\b(class|std|standard|grade|cls|section|sec)\b\.?/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
  return t.split(' ').map(w=>ROMAN[w]!=null?String(ROMAN[w]):w).join('')}
function matchClass(label,classes){const k=classKey(label);if(!k)return '';
  const hit=classes.find(c=>classKey(c.name)===k)||classes.find(c=>c.id===k);return hit?hit.id:''}
const RX={
  classHead:/^(?:class|std|standard|grade|cls)\b\.?\s*[:#\-–]?\s*([0-9]{1,2}|[ivx]{1,4}|lkg|ukg|nursery)\b\s*(?:[-–\/\s]*(?:section|sec)?\.?\s*([a-h])\b)?\s*(?:students?|list|names?|roll(?:\s*list)?)?\s*[:\-–]?\s*(.*)$/i,
  teacherHead:/^(?:list\s+of\s+)?(?:teachers?|teaching\s+staff|staff|faculty)(?:\s+(?:list|names?|register|details))?\s*:?\s*$/i,
  studentHead:/^(?:list\s+of\s+)?(?:students?|pupils?|admissions?)(?:\s+(?:list|names?|register|details))?\s*:?\s*$/i,
  tableHead:/^(?:s\.?\s*no\.?|sr\.?\s*no\.?|sl\.?\s*no\.?|roll\s*no\.?|no\.?|#|name|student'?s?\s+name|teacher'?s?\s+name)(?:[\s,|\t]+(?:s\.?\s*no\.?|name|class|section|roll\s*no\.?|subjects?|id|school\s*id|student'?s?\s+name|teacher'?s?\s+name))*\s*$/i,
  junk:/^(?:page\s*\d+|total\b|date\b|signature|sign\b|principal|session\b|academic\s+year|attendance|remarks?\b)|\b(?:school|register|academy|vidyalaya|admission\s+no|month\s+of)\b/i,
  id:/\b(STU|TCH|ADM)[\s-]?(\d{2,4})(?:[\s-](\d{1,5}))?\b/i,
  roll:/^\(?(\d{1,3})\s*[\.\)\]:\-]?\s+(?=\S)/,
};
/* OCR tell-tales: a word that starts in lower case ("lyer" for "Iyer") or has a capital in the middle ("SharMa") */
const PARTICLE=/^(?:bin|binti|de|di|da|van|von|al|el|ul|ud|ka|ki|ben|d'|o')$/i;
function oddName(n){return String(n||'').trim().split(/\s+/).some(w=>{const a=w.replace(/^[^A-Za-z]+/,'');
  if(!a||PARTICLE.test(a))return false;return /^[a-z]/.test(a)||/[a-z][A-Z]/.test(a)})}
function cleanName(s){return String(s||'').replace(/[^A-Za-zÀ-ɏऀ-ॿ .'\-]/g,' ').replace(/\s+/g,' ').replace(/^[\s.'\-]+|[\s'\-]+$/g,'').trim()}
/* lines: [{text, conf}]  ctx: {role:'student'|'teacher'|'', cls:'' (default class id), classes:[{id,name}], file} */
function parseRoster(lines,ctx){
  const out=[];let role=ctx.role||'',cls='',clsLabel='';
  const push=(raw,conf,extra)=>{
    let t=raw.replace(/^[\s•·●○▪■◦*>\-–—]+/,'').trim();let roll='',id='',idRole='',subj='';
    const m=t.match(RX.id);if(m){id=(m[1]+'-'+m[2]+(m[3]?'-'+m[3]:'')).toUpperCase();idRole={STU:'student',TCH:'teacher',ADM:''}[m[1].toUpperCase()];t=(t.slice(0,m.index)+' '+t.slice(m.index+m[0].length)).trim()}
    const r=t.match(RX.roll);if(r){roll=r[1];t=t.slice(r[0].length)}
    // a class at the end of a table row: "Aarav Sharma  Class 5" or "Aarav Sharma  5-A" (a bare number is a roll number, not a class)
    let rowCls=cls;const tail=t.match(/[\s,|]+(?:class\s*([0-9]{1,2}|[ivx]{1,4})(?:\s*[-\/\s]\s*([a-h]))?|([0-9]{1,2})\s*[-\/]\s*([a-h]))\s*$/i);
    if(tail&&t.slice(0,tail.index).trim().split(/\s+/).length>=2){const c=matchClass((tail[1]||tail[3])+(tail[2]||tail[4]||''),ctx.classes);if(c){rowCls=c;t=t.slice(0,tail.index)}}
    const sp=t.match(/^(.*?)(?:\s+[-–—:]\s+|\s*\(\s*)(.+?)\)?\s*$/);if(sp&&/[a-z]/i.test(sp[2])&&sp[1].trim().split(/\s+/).length<=5){t=sp[1];subj=sp[2]}
    const name=cleanName(t);const letters=(name.match(/[A-Za-zÀ-ɏऀ-ॿ]/g)||[]).length;
    if(letters<2)return;
    const words=name.split(' ');if(words.length>6)return;
    const noisy=/[|_~^{}\[\]<>@#$%=+\\\/0-9]/.test(t.replace(/^\s*\d+\s*/,''));
    let c=conf==null?100:+conf;if(noisy)c=Math.min(c,60);if(words.every(w=>w.replace(/\./g,'').length<=1))c=Math.min(c,50);
    out.push({name,roll,id,role:idRole||role,class_id:(idRole||role)==='teacher'?'':(rowCls||ctx.cls||''),classLabel:rowCls?'':clsLabel,subjects:subj,conf:Math.round(c),file:ctx.file||'',src:raw.trim(),...extra});
  };
  for(const ln of lines){const raw=String(ln.text||'').replace(/\s+/g,' ').trim();if(!raw)continue;const conf=ln.conf;
    const bare=raw.replace(/^[\s•·●○▪■◦*>#\-–—]+/,'').trim();
    let m=bare.match(RX.classHead);
    if(m){const label=(m[1]+(m[2]?'-'+m[2]:'')).toUpperCase();cls=matchClass(label,ctx.classes);clsLabel=cls?'':'Class '+label;role='student';   // a class heading means a list of students
      if(m[3]&&m[3].trim()){for(const part of m[3].split(/[,;]/))push(part,conf)}continue}
    if(RX.teacherHead.test(bare)){role='teacher';cls='';clsLabel='';continue}
    if(RX.studentHead.test(bare)){role='student';continue}
    if(RX.tableHead.test(bare)||RX.junk.test(bare))continue;
    if(role!=='teacher'&&(bare.match(/,/g)||[]).length>=2&&!RX.id.test(bare)){for(const part of bare.split(','))push(part,conf);continue}
    push(raw,conf);
  }
  return out;
}
/* similarity 0..1 (1 = same), for "similar spelling" duplicates */
function similar(a,b){if(!a||!b)return 0;if(a===b)return 1;const m=a.length,n=b.length;if(Math.abs(m-n)>3)return 0;
  let prev=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const cur=[i];for(let j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur}
  return 1-prev[n]/Math.max(m,n)}
if(typeof module!=='undefined')module.exports={oddName,parseRoster,classKey,matchClass,nameKey,similar,cleanName};   // for tests/importer.test.js

/* ---------- reading files ---------- */
async function fileHash(file){try{const b=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}catch{return ''}}
async function toCanvas(src,max=2400){const bmp=await createImageBitmap(src);const sc=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*sc);c.height=Math.round(bmp.height*sc);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close?.();return c}
let tessWorker=null;
async function ocrWorker(progress){
  if(tessWorker)return tessWorker;
  await loadLib('tesseract');
  tessWorker=await window.Tesseract.createWorker('eng',1,{workerPath:LIBS.tessWorker,corePath:LIBS.tessCore,langPath:LIBS.tessLang,gzip:true,
    logger:m=>{if(m.status==='recognizing text')progress(Math.round((m.progress||0)*100))}});
  return tessWorker;
}
async function ocrImage(img,progress){const w=await ocrWorker(progress);const {data}=await w.recognize(img);
  const lines=(data.lines||[]).map(l=>({text:l.text,conf:l.confidence}));
  return lines.length?lines:String(data.text||'').split(/\n/).map(t=>({text:t,conf:data.confidence}))}
async function readPdf(file,step){
  await loadLib('pdf');const lib=window.pdfjsLib;lib.GlobalWorkerOptions.workerSrc=LIBS.pdfWorker;
  const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;const all=[];
  for(let n=1;n<=Math.min(doc.numPages,25);n++){const page=await doc.getPage(n);const tc=await page.getTextContent();
    const items=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({s:i.str,x:i.transform[4],y:Math.round(i.transform[5])})).sort((a,b)=>b.y-a.y||a.x-b.x);
    const lines=[];for(const it of items){const last=lines[lines.length-1];if(last&&Math.abs(last.y-it.y)<=3)last.parts.push(it);else lines.push({y:it.y,parts:[it]})}
    const text=lines.map(l=>({text:l.parts.sort((a,b)=>a.x-b.x).map(p=>p.s).join(' '),conf:99}));
    if(text.map(t=>t.text).join('').replace(/[^A-Za-z]/g,'').length>=10){all.push(...text);continue}
    step(`Reading scanned page ${n} of ${doc.numPages}`);                 // no text layer: it's a scan, so read the picture
    const vp=page.getViewport({scale:2.2});const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;
    await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;all.push(...await ocrImage(c,p=>step(`Reading scanned page ${n} of ${doc.numPages} — ${p}%`)));
  }
  return all;
}

/* ---------- the import flow ---------- */
const IMP_ST={ready:['Ready','green'],low:['Check spelling','amber'],dup:['May already exist','amber'],similar:['Similar name exists','amber'],
  updup:['Repeated in this upload','grey'],exists:['Already registered','grey'],needs_class:['Choose a class','red'],needs_role:['Student or teacher?','red'],bad:['Not a name?','red']};
function ocrOpen(){
  const role='';S.imp={step:'pick',role,cls:''};   // never guessed from the open tab: headings or the admin decide
  modal('Upload photo or document',`<p class="small">Take a photo of a printed or handwritten register, or upload a screenshot, scan or PDF. Slotify reads the names, puts students in the class named in the heading (for example “Class 5”), and shows you everything before saving. <b>Nothing is saved until you press “Confirm and import”.</b></p>
   <div class="fgrid"><label class="f">These are<select name="role">${opt('student','Students',role==='student')}${opt('teacher','Teachers',role==='teacher')}${opt('','Not sure / both (Slotify looks for headings)',!role)}</select></label>
   <label class="f">If a list has no class heading, put the students in<select name="cls">${opt('','— Ask me for each —',true)}${classIds().map(c=>opt(c,'Class '+cName(c))).join('')}</select></label></div>
   <label class="f">Photos, screenshots or PDFs<span class="hint">JPG, PNG, WebP or PDF. You can choose several files. iPhone photos: share them as JPG.</span><input type="file" name="files" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" multiple></label>
   <details><summary class="small b">Or type or paste a list of names</summary><textarea name="txt" class="prose" placeholder="Class 1:&#10;Aarav Sharma&#10;Ananya Verma&#10;&#10;Class 2:&#10;Rahul Mishra"></textarea></details>
   <p class="muted xs">${ic('info','s')} Photos are read on this computer and are not uploaded or kept. The reading software downloads once from the internet (about 10 MB). Clear, flat, well-lit photos work best; handwriting is harder to read, so check those names carefully.</p>`,
   `<button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="ocr-read">Read names</button>`,{wide:true});
}
async function ocrRead(){
  const f=document.getElementById('mf');const files=[...(f?.elements.files?.files||[])];const txt=fv('txt');const role=fv('role'),cls=fv('cls');
  if(!files.length&&!txt){toast('Choose a photo or document, or type some names.','err');return}
  const bad=files.filter(x=>!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(x.type)&&!/\.(jpe?g|png|webp|pdf)$/i.test(x.name));
  if(bad.length){toast(`${bad.map(b=>b.name).join(', ')}: Slotify can read JPG, PNG, WebP and PDF files. Save the photo as JPG and try again.`,'err');return}
  if(files.some(x=>x.size>25e6)){toast('One file is bigger than 25 MB. Use a smaller photo or split the PDF.','err');return}
  S.imp={step:'reading',role,cls,files:[],rows:[],failed:[]};
  const ctx={role,cls,classes:classIds().map(id=>({id,name:cName(id)}))};
  const show=(msg)=>modal('Reading names…',`<div class="col g3" style="align-items:center;padding:20px"><div class="spinner"></div><p class="small" aria-live="polite">${h(msg)}</p><p class="muted xs">This can take up to a minute per photo.</p></div>`,'',{nofocus:true});
  try{
    for(let i=0;i<files.length;i++){const file=files[i];const tag=`${files.length>1?`File ${i+1} of ${files.length}: `:''}${file.name}`;show(tag);
      const hash=await fileHash(file);S.imp.files.push({name:file.name.slice(0,120),hash,size:file.size});
      try{const lines=/pdf$/i.test(file.type)||/\.pdf$/i.test(file.name)?await readPdf(file,m=>show(`${tag} — ${m}`)):await ocrImage(await toCanvas(file),p=>show(`${tag} — ${p}%`));
        const rows=parseRoster(lines,{...ctx,file:file.name});if(!rows.length)S.imp.failed.push({file:file.name,why:'No names could be read. Try a sharper, flatter photo, or type the names instead.'});S.imp.rows.push(...rows)}
      catch(e){console.error(e);if(String(e.message).startsWith('lib:'))throw e;
        S.imp.failed.push({file:file.name,why:'This file could not be read. If it is a photo, try saving it as JPG.'})}
    }
    if(txt)S.imp.rows.push(...parseRoster(txt.split(/\r?\n/).map(t=>({text:t,conf:100})),{...ctx,file:'Typed list'}));
  }catch(e){console.error(e);modal('Could not start the photo reader',`<div class="banner red">${ic('alert')}<div><b>The photo-reading software could not be downloaded.</b> Check the internet connection and try again. If your school network blocks cdn.jsdelivr.net, type or paste the names instead (open “Or type or paste a list of names”). Nothing was saved.</div></div>`,`<button class="btn" data-a="close">OK</button>`);return}
  finally{if(tessWorker){tessWorker.terminate().catch(()=>{});tessWorker=null}}
  S.imp.rows.forEach((r,i)=>{r.ref=i;r.include=null});S.imp.step='preview';impAnalyse();impPreview();
}
/* status of every row: duplicates, missing class/role, low confidence */
function impAnalyse(){
  const st=S.imp;const ppl=Object.entries(S.d.people).map(([id,p])=>({id,...p,key:nameKey(p.name)}));const seen={};
  for(const r of st.rows){if(r.removed)continue;r.note='';r.match=null;const key=nameKey(r.name);
    if(r.id&&S.d.people[r.id]){const p=S.d.people[r.id];r.status='exists';r.match=r.id;r.note=`${r.id} is ${p.name}${p.class_id?' in Class '+cName(p.class_id):''}. Existing records are never changed.`}
    else if(key.length<2)r.status='bad';
    else if(!r.role)r.status='needs_role';
    else{const sk=r.role+'|'+key+'|'+(r.role==='student'?r.class_id:'');
      const exact=ppl.filter(p=>p.role===r.role&&p.key===key).sort((a,b)=>(b.class_id===r.class_id)-(a.class_id===r.class_id))[0];
      const near=!exact&&ppl.filter(p=>p.role===r.role&&similar(p.key,key)>=0.85)[0];
      if(seen[sk]!=null&&seen[sk]!==r.ref){r.status='updup';r.note='Same name and class appear earlier in this upload.'}
      else if(exact){r.status='dup';r.match=exact.id;r.note=`This ${r.role} may already exist: ${exact.name} (${exact.id}${exact.class_id?', Class '+cName(exact.class_id):''}). Review before creating a new one.`}
      else if(near){r.status='similar';r.match=near.id;r.note=`Similar to ${near.name} (${near.id}${near.class_id?', Class '+cName(near.class_id):''}). Is it the same person?`}
      else if(r.role==='student'&&!r.class_id){r.status='needs_class';r.note=r.classLabel?`The heading said “${r.classLabel}”, but there is no such class in School setup.`:'No class heading was found for this name.'}
      else if(r.conf<70&&!r.edited){r.status='low';r.note=`Read with low confidence (${r.conf}%). Check the spelling against the paper.`}
      else if(!r.edited&&oddName(r.name)){r.status='low';r.note='A letter looks odd (for example a small letter where a capital belongs). Check the spelling against the paper.'}
      else r.status='ready';
      if(seen[sk]==null)seen[sk]=r.ref}
    if(r.include===null||r.include===undefined||!r.touched)r.include=r.status==='ready';
    if(['needs_class','needs_role','bad','exists','updup'].includes(r.status)&&r.include&&!r.touched)r.include=false;
  }
}
function impCounts(){const rows=S.imp.rows.filter(r=>!r.removed);const c=k=>rows.filter(r=>r.status===k).length;
  return{total:rows.length,students:rows.filter(r=>r.role==='student').length,teachers:rows.filter(r=>r.role==='teacher').length,ready:c('ready'),low:c('low'),dup:c('dup')+c('similar')+c('updup'),exists:c('exists'),attention:c('needs_class')+c('needs_role')+c('bad'),chosen:rows.filter(r=>r.include&&impOk(r)).length}}
const impOk=r=>r.role&&(r.role==='teacher'||r.class_id)&&nameKey(r.name).length>=2&&r.status!=='exists';
function impPreview(){
  const st=S.imp;const rows=st.rows.filter(r=>!r.removed);const c=impCounts();const prev=(S.d.imports||[]).filter(i=>(i.files||[]).some(f=>f.hash&&st.files.some(x=>x.hash===f.hash)));
  const body=`<div class="tiles sm">${[['Found',c.total],['Students',c.students],['Teachers',c.teachers],['Ready',c.ready],['Check spelling',c.low],['Possible duplicates',c.dup],['Already registered',c.exists],['Need a class or role',c.attention]].map(([l,n])=>`<div class="tile"><span class="stat">${n}</span><span class="small">${l}</span></div>`).join('')}</div>
   ${prev.length?`<div class="banner amber">${ic('alert')}<div><b>${h(st.files.filter(x=>prev[0].files.some(f=>f.hash&&f.hash===x.hash)).map(f=>f.name).join(', '))} ${st.files.filter(x=>prev[0].files.some(f=>f.hash&&f.hash===x.hash)).length>1?'were':'was'} already imported on ${h(niceTime(prev[0].at))}</b> (${prev[0].files.length>1?'in a batch that added '+prev[0].imported+' people':prev[0].imported+' added'}). People already in Slotify are marked below and will not be added twice.</div></div>`:''}
   ${st.failed.length?`<div class="banner red">${ic('alert')}<div>${st.failed.map(f=>`<b>${h(f.file)}:</b> ${h(f.why)}`).join('<br>')}</div></div>`:''}
   ${!rows.length?`<div class="card"><div class="empty">No names found. Try a clearer photo, or type the names.</div></div>`:`
   <p class="small">Check each name against the paper. Fix spelling by typing in the box. Only ticked rows are imported. <b>Amber</b> rows need a look; <b>red</b> rows need a class or role before they can be ticked.</p>
   <div class="row wrap small"><span class="b">For all rows without a class:</span><select data-ch="imp-allcls" style="width:auto">${opt('','Choose class…',true)}${classIds().map(x=>opt(x,'Class '+cName(x))).join('')}</select>
   ${rows.some(r=>!r.role)?`<span class="b">Rows marked “Student or teacher?”:</span><button type="button" class="btn sec sm" data-a="imp-allrole" data-v="student">They are students</button><button type="button" class="btn sec sm" data-a="imp-allrole" data-v="teacher">They are teachers</button>`:''}
   <button type="button" class="btn ghost sm" data-a="imp-tickall">Tick all ready rows</button></div>
   <div class="scroll" style="max-height:52vh"><table class="tbl imp"><thead><tr><th>Import</th><th>Name</th><th>Student / teacher</th><th>Class</th><th>Roll</th><th>School ID</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(r=>{const [lab,col]=IMP_ST[r.status]||['',''];return `<tr class="st-${col}">
    <td><input type="checkbox" data-ch="imp-f" data-i="${r.ref}" data-f="include" aria-label="Import ${h(r.name)}" ${r.include?'checked':''} ${impOk(r)?'':'disabled'}></td>
    <td><input type="text" value="${h(r.name)}" data-ch="imp-f" data-i="${r.ref}" data-f="name" aria-label="Name" style="min-width:160px">${r.src&&r.src!==r.name?`<div class="muted xs" title="What was read">Read: ${h(r.src.slice(0,60))}</div>`:''}</td>
    <td><select data-ch="imp-f" data-i="${r.ref}" data-f="role" aria-label="Student or teacher">${opt('','Choose…',!r.role)}${opt('student','Student',r.role==='student')}${opt('teacher','Teacher',r.role==='teacher')}</select></td>
    <td>${r.role==='teacher'?`<input type="text" value="${h(r.subjects)}" data-ch="imp-f" data-i="${r.ref}" data-f="subjects" placeholder="Subjects (optional)" aria-label="Subjects" style="min-width:120px">`:`<select data-ch="imp-f" data-i="${r.ref}" data-f="class_id" aria-label="Class">${opt('','Choose…',!r.class_id)}${classIds().map(x=>opt(x,cName(x),r.class_id===x)).join('')}</select>`}</td>
    <td>${r.role==='student'?`<input type="text" value="${h(r.roll)}" data-ch="imp-f" data-i="${r.ref}" data-f="roll" aria-label="Roll number" style="width:64px">`:''}</td>
    <td class="small">${r.status==='exists'||r.id?h(r.id):'<span class="muted">Made on import</span>'}</td>
    <td><span class="badge ${col}">${h(lab)}</span>${r.conf<100?`<div class="muted xs">${r.conf}% sure</div>`:''}${r.note?`<div class="xs">${h(r.note)}</div>`:''}${(r.status==='dup'||r.status==='similar')&&r.include?'<div class="xs b">Will be created as a new person.</div>':''}</td>
    <td><button type="button" class="btn ghost sm" data-a="imp-remove" data-i="${r.ref}" aria-label="Remove this row">${ic('trash','s')}</button></td></tr>`}).join('')}</tbody></table></div>`}`;
  const sb=document.querySelector('#modal .body');const y=sb?sb.scrollTop:0;const ty=document.querySelector('#modal .imp')?.parentElement?.scrollTop||0;
  modal('Check the names before importing',body,`<button class="btn sec" data-a="ocr-open">Start again</button><span class="grow"></span><button class="btn sec" data-a="close">Cancel</button><button class="btn" data-a="imp-go" ${c.chosen?'':'disabled'}>Confirm and import ${plural(c.chosen,'record')}</button>`,{wide:true,nofocus:true});
  const nb=document.querySelector('#modal .body');if(nb)nb.scrollTop=y;const nt=document.querySelector('#modal .imp')?.parentElement;if(nt)nt.scrollTop=ty;
}
function impField(i,f,v,el){const r=S.imp?.rows.find(x=>x.ref===+i);if(!r)return;
  if(f==='include'){r.include=el.checked;r.touched=true}
  else{r[f]=f==='name'?v.replace(/\s+/g,' ').trim():v;if(f==='name'){r.edited=true;r.touched=false}if(f==='role'&&v==='teacher')r.class_id='';if(f!=='roll'&&f!=='subjects')r.touched=false}
  impAnalyse();impPreview()}
async function impGo(btn){
  const st=S.imp;if(!st||st.busy)return;
  const rows=st.rows.filter(r=>!r.removed&&r.include&&impOk(r));if(!rows.length)return;
  st.busy=true;if(btn){btn.disabled=true;btn.textContent='Importing…'}
  const subjIds=s=>String(s||'').split(/[;,\/|]/).map(x=>x.trim()).filter(Boolean).map(x=>findSubj(x)).filter(Boolean);
  const payload=rows.map(r=>({ref:r.ref,role:r.role,name:r.name,class_id:r.role==='student'?r.class_id:'',roll:r.roll||'',id:r.id||'',subjects:r.role==='teacher'?subjIds(r.subjects):[],allow_duplicate:r.status==='dup'||r.status==='similar'}));
  const results=st.results||[];let importId=st.importId||null;const done=new Set(results.map(x=>x.ref));const todo=payload.filter(p=>!done.has(p.ref));
  const meta=last=>({import_id:importId||'',files:st.files.map(f=>({name:f.name,hash:f.hash})),detected:st.rows.filter(r=>!r.removed).length,final:last});
  let err=null;
  for(let i=0;i<todo.length;i+=100){const chunk=todo.slice(i,i+100);
    try{const r=await rpc('slotify_import_people',{p_token:S.token,p_rows:chunk,p_meta:meta(i+100>=todo.length)});importId=r.import_id;results.push(...r.results)}
    catch(e){if(e.code==='signed_out'){signOut(true);return}err=e;break}}
  st.results=results;st.importId=importId;st.busy=false;await refreshFresh();impResults(err);
}
function impResults(err){
  const st=S.imp;const res=st.results||[];const byRef={};for(const x of res)byRef[x.ref]=x;
  const rows=st.rows.filter(r=>!r.removed);const made=res.filter(x=>x.status==='created');
  const RS={created:['Imported','green'],exists:['Already registered — skipped','grey'],possible_duplicate:['Possible duplicate — skipped','amber'],needs_class:['Needs a class — not imported','red'],needs_role:['Needs student/teacher — not imported','red'],bad_name:['Not a valid name — not imported','red'],bad_id:['School ID not valid — not imported','red']};
  const line=r=>{const x=byRef[r.ref];if(x)return RS[x.status]||[x.status,'grey'];if(r.status==='exists')return['Already registered — skipped','grey'];if(r.status==='updup')return['Repeated in upload — skipped','grey'];return r.include?['Not sent','red']:['Not ticked — not imported','grey']};
  const c={total:rows.length,students:rows.filter(r=>r.role==='student').length,teachers:rows.filter(r=>r.role==='teacher').length,made:made.length,
    skipped:rows.filter(r=>(byRef[r.ref]&&byRef[r.ref].status==='exists')||(!byRef[r.ref]&&r.status==='exists')).length,
    dup:res.filter(x=>x.status==='possible_duplicate').length+rows.filter(r=>!byRef[r.ref]&&['dup','similar','updup'].includes(r.status)).length,
    attention:rows.filter(r=>!byRef[r.ref]&&['low','needs_class','needs_role'].includes(r.status)).length,failed:st.failed.length+res.filter(x=>/^(bad_|needs_)/.test(x.status)).length};
  st.summary=rows.map(r=>{const x=byRef[r.ref];return{name:x?.name||r.name,role:r.role,class:r.role==='student'?cName(r.class_id):'',roll:r.roll,id:x?.id||r.id||'',result:line(r)[0],file:r.file}});
  st.newSlips=made.map(x=>({id:x.id,name:x.name,role:x.role,class_id:x.class_id,pin:x.pin}));
  modal(err?'Import stopped part-way':'Import finished',`${err?`<div class="banner red" role="alert">${ic('alert')}<div><b>${plural(c.made,'record')} saved, then the import stopped.</b> ${h(errMsg(err))} Press “Retry the rest” — people already saved are recognised and not added twice.</div></div>`:`<div class="banner green" role="status">${ic('check')}<div><b>${plural(c.made,'new record')} imported</b>, each with a new School ID and first PIN.</div></div>`}
   <div class="tiles sm">${[['Records found',c.total],['Students found',c.students],['Teachers found',c.teachers],['New records imported',c.made],['Existing — skipped',c.skipped],['Possible duplicates',c.dup],['Need attention',c.attention],['Could not be processed',c.failed]].map(([l,n])=>`<div class="tile"><span class="stat">${n}</span><span class="small">${l}</span></div>`).join('')}</div>
   <div class="scroll" style="max-height:40vh"><table class="tbl"><thead><tr><th>Name</th><th>Class</th><th>School ID</th><th>Result</th></tr></thead><tbody>${rows.map(r=>{const [l,col]=line(r);const x=byRef[r.ref];return `<tr><td>${h(x?.name||r.name)}</td><td>${r.role==='teacher'?'Teacher':h(cName(r.class_id))}</td><td class="b">${h(x?.id||r.id||'')}</td><td><span class="badge ${col}">${h(l)}</span></td></tr>`}).join('')}</tbody></table></div>
   ${made.length?`<p class="small">Next: print the PIN slips for the ${plural(made.length,'new person','new people')} and hand them out. You can also do this later under People & PINs → PIN slips.</p>`:''}`,
   `<button class="btn sec" data-a="imp-csv">${ic('down')}Download summary (.csv)</button>${err?`<button class="btn" data-a="imp-go">Retry the rest</button>`:''}${made.length?`<button class="btn ${err?'sec':''}" data-a="imp-slips">${ic('print')}PIN slips for new people</button>`:''}<button class="btn sec" data-a="imp-done">Close</button>`,{wide:true,nofocus:true});
}
function impCsv(){const s=S.imp?.summary||[];const rows=[['Name','Student or teacher','Class','Roll','School ID','Result','From file'],...s.map(x=>[x.name,x.role,x.class,x.roll,x.id,x.result,x.file])];
  download(`slotify-import-${today()}.csv`,rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n'),'text/csv')}

/* ---------- PIN slips: printable page and PDF ---------- */
function slipHtml(list){const school=S.d.schoolName||'Slotify';const url=location.origin+location.pathname;
  return list.map(x=>`<div class="slip"><div class="sh">${h(school)}</div><div class="sn">${h(x.name)}</div><div>${x.role==='teacher'?'Teacher':x.class_id?'Class '+h(cName(x.class_id)):''}</div><div class="sk"><span>School ID</span><b>${h(x.id)}</b></div><div class="sk"><span>First PIN</span><b class="pin">${h(x.pin)}</b></div><ol><li>Open ${h(url)}</li><li>Type your School ID and this PIN, then press Sign in.</li><li>Choose your own PIN. Keep it secret.</li></ol></div>`).join('')}
async function slipsPdf(list,name){
  await loadLib('jspdf');const {jsPDF}=window.jspdf;const doc=new jsPDF({unit:'mm',format:'a4'});
  const school=S.d.schoolName||'Slotify';const url=location.origin+location.pathname;const W=95,H=55,mx=10,my=10;
  list.forEach((x,i)=>{const n=i%10;if(i&&!n)doc.addPage();const col=n%2,row=Math.floor(n/2);const X=mx+col*W,Y=my+row*H;
    doc.setLineDashPattern([2,1.5],0);doc.setDrawColor(140);doc.rect(X+1,Y+1,W-2,H-2);doc.setLineDashPattern([],0);
    doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.setTextColor(70);doc.text(doc.splitTextToSize(school,W-10)[0],X+5,Y+7);
    doc.setTextColor(0);doc.setFont('helvetica','bold');doc.setFontSize(12.5);doc.text(doc.splitTextToSize(x.name,W-10)[0],X+5,Y+14);
    doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.text(x.role==='teacher'?'Teacher':x.class_id?'Class '+cName(x.class_id):'',X+5,Y+19.5);
    doc.setFontSize(8.5);doc.setTextColor(70);doc.text('School ID',X+5,Y+26.5);doc.text('First PIN',X+52,Y+26.5);
    doc.setTextColor(0);doc.setFont('courier','bold');doc.setFontSize(12.5);doc.text(x.id,X+5,Y+32.5);doc.setFontSize(17);doc.text(String(x.pin).split('').join(' '),X+52,Y+33);
    doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(40);
    doc.text(doc.splitTextToSize(`1. Open ${url}`,W-10),X+5,Y+40);doc.text('2. Type your School ID and this PIN, then press Sign in.',X+5,Y+44.5);doc.text('3. Choose your own PIN. Keep it secret.',X+5,Y+48.5);doc.setTextColor(0)});
  doc.save(name||`slotify-pin-slips-${today()}.pdf`);
}
