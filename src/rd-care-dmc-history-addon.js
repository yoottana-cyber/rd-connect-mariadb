'use strict';
// Optional RD Care DMC student history. Existing login/navigation stay unchanged.
(()=>{
 const own=document.currentScript;if(!own)return;
 const base=new URL('.',own.src).pathname.replace(/\/original-ui\/$/,'/');
 const $=s=>document.querySelector(s);
 const make=(tag,text='',className='')=>{
  const n=document.createElement(tag);if(text)n.textContent=text;
  if(className)n.className=className;return n;
 };
 const DMC=[
  ['school_code',0],['school_name',1],['grade',3],['room',4],
  ['gender',6],['prefix',7],['given_name',8],['surname',9],['birth_date',10],
  ['age',11],['weight',12],['height',13],['blood_type',14],['religion',15],
  ['ethnicity',16],['nationality',17],['house_no',18],['village',19],
  ['road',20],['subdistrict',21],['district',22],['province',23],
  ['guardian_prefix',24],['guardian_name',25],['guardian_surname',26],
  ['guardian_occupation',27],['guardian_relationship',28],
  ['father_prefix',29],['father_name',30],['father_surname',31],
  ['father_occupation',32],['mother_prefix',33],['mother_name',34],
  ['mother_surname',35],['mother_occupation',36],['disadvantage',37],
  ['cannot_discharge',38]
 ];
 const groups=[
  ['ข้อมูลนักเรียน',[['ระดับชั้น','grade'],['ห้อง','room'],['เพศ','gender'],
   ['คำนำหน้าชื่อ','prefix'],['ชื่อ','given_name'],['นามสกุล','surname'],
   ['วันเกิด','birth_date'],['อายุ','age'],['น้ำหนัก','weight'],['ส่วนสูง','height'],
   ['กลุ่มเลือด','blood_type'],['ศาสนา','religion'],['เชื้อชาติ','ethnicity'],['สัญชาติ','nationality']]],
  ['ที่อยู่',[['บ้านเลขที่','house_no'],['หมู่','village'],['ถนน/ซอย','road'],
   ['ตำบล','subdistrict'],['อำเภอ','district'],['จังหวัด','province']]],
  ['ผู้ปกครอง',[['คำนำหน้า','guardian_prefix'],['ชื่อ','guardian_name'],
   ['นามสกุล','guardian_surname'],['อาชีพ','guardian_occupation'],
   ['ความสัมพันธ์','guardian_relationship']]],
  ['บิดาและมารดา',[['ชื่อบิดา','father_name'],['นามสกุลบิดา','father_surname'],
   ['อาชีพบิดา','father_occupation'],['ชื่อมารดา','mother_name'],
   ['นามสกุลมารดา','mother_surname'],['อาชีพมารดา','mother_occupation']]],
  ['ข้อมูลการดูแล',[['ความด้อยโอกาส','disadvantage'],['สถานะไม่สามารถจำหน่ายได้','cannot_discharge']]]
 ];
 const errors={
  dmc_schema_missing:'ยังไม่ได้ติดตั้งทะเบียนประวัติ DMC',
  dmc_schema_mismatch:'ตารางประวัติ DMC ไม่ตรงกับเวอร์ชันนี้',
  dmc_install_privilege_required:'บัญชีฐานข้อมูลไม่มีสิทธิ์ติดตั้งตาราง ให้ใช้ไฟล์ SQL ที่เตรียมไว้',
  dmc_student_not_found:'ไม่พบเลขประจำตัวในทะเบียนนักเรียน',
  dmc_invalid_national_id:'เลขบัตรประชาชนไม่ครบ 13 หลัก',
  dmc_encryption_key_unavailable:'ยังไม่ได้กำหนดกุญแจเข้ารหัสของระบบ',
  dmc_decryption_failed:'ไม่สามารถถอดรหัสข้อมูลเลขบัตรประชาชน',
  forbidden:'ไม่มีสิทธิ์เข้าถึงข้อมูลนี้',csrf_required:'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'
 };
 let role='',csrf='',seenShell=null,authing=false,dialog=null,busy=false;
 let candidates=[],matched=[],lastMismatch=0,seq=0;
 const req=async (route,method='GET',body)=>{
  const config={method,credentials:'same-origin',cache:'no-store'};
  if(method==='POST'){
   config.headers={'Content-Type':'application/json','X-RD-CSRF':csrf};
   config.body=JSON.stringify(body||{});
  }
  const res=await fetch(base+'api/student-history/'+route,config);
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(errors[data.error]||data.error||'HTTP '+res.status);
  return data;
 };
 const button=(title,handler,kind='')=>{
  const item=make('button',title,'rd-dmc-button '+kind);
  item.type='button';item.addEventListener('click',handler);return item;
 };
 function say(message,isError=false){
  const node=dialog?.querySelector('.rd-dmc-status');
  if(!node)return;node.textContent=message;node.classList.toggle('rd-dmc-error',isError);
 }
 function close(){
  if(busy)return;
  seq++;candidates=[];matched=[];
  const old=dialog;dialog=null;old?.remove();
 }
 const label=(text,control)=>{
  const n=make('label',text,'rd-dmc-field');
  n.append(control);return n;
 };
 function block(title){
  const n=make('section','','rd-dmc-section');
  n.append(make('h3',title));return n;
 }
 function nameSame(profile,registered){
  const trim=s=>String(s||'').replace(/^(เด็กชาย|เด็กหญิง|นาย|นางสาว|นาง)/,'').replace(/[\s.]/g,'');
  return trim(profile.prefix+profile.given_name+profile.surname)===trim(registered);
 }
 async function search(){
  const input=dialog?.querySelector('.rd-dmc-search'),target=dialog?.querySelector('.rd-dmc-results');
  if(!input||!target)return;
  const q=input.value.trim();if(q.length<2){say('กรุณาพิมพ์อย่างน้อย 2 ตัวอักษร',true);return}
  const requestSeq=++seq;target.replaceChildren();say('กำลังค้นหานักเรียน...');
  try{
   const out=await req('search?q='+encodeURIComponent(q));
   if(requestSeq!==seq||!dialog)return;
   for(const s of out.items||[]){
    const title=s.full_name+' • '+s.classroom_label+' • '+s.student_no;
    target.append(button(title,()=>void view(s.student_no),'rd-dmc-result'));
   }
   if(!(out.items||[]).length)target.append(make('p','ไม่พบนักเรียนในทะเบียน'));
   say('พบ '+(out.items||[]).length+' รายการ');
  }catch(e){say(e.message,true)}
 }
 async function view(no){
  if(!dialog)return;
  const target=dialog.querySelector('.rd-dmc-profile');target.replaceChildren();
  say('กำลังโหลดประวัตินักเรียน...');
  try{
   const data=await req('profile?student_no='+encodeURIComponent(no));
   if(!dialog)return;
   target.append(make('h3',data.student.full_name+' • '+data.student.student_no));
   target.append(make('p','ห้องปัจจุบัน '+data.student.classroom_label));
   if(!data.history.length){target.append(make('p','ยังไม่มีประวัติ DMC'));say('ไม่มีประวัติ DMC สำหรับนักเรียนนี้');return}
   for(const history of data.history){
    const section=block('ภาคเรียน '+history.semester+'/'+history.academic_year);
    section.append(make('p','บันทึกล่าสุด '+history.updated_at,'rd-dmc-muted'));
    if(role==='admin'){
     const secure=make('div','','rd-dmc-secure');
     secure.append(make('strong','เลขบัตรประชาชน: '));
     const secret=make('span','•••••••••'+String(history.national_id||'').slice(-4));
     const reveal=button('แสดงเลขบัตร',()=>{
      const showing=reveal.textContent==='ซ่อนเลขบัตร';
      secret.textContent=showing?'•••••••••'+String(history.national_id||'').slice(-4):
       String(history.national_id||'—');
      reveal.textContent=showing?'แสดงเลขบัตร':'ซ่อนเลขบัตร';
     });
     secure.append(secret,reveal);section.append(secure);
    }
    for(const [group,fields] of groups){
     const part=make('div','','rd-dmc-part');
     part.append(make('h4',group));
     const dl=make('dl','','rd-dmc-details');
     for(const [title,key] of fields){
      dl.append(make('dt',title),make('dd',String(history.profile?.[key]||'—')));
     }
     part.append(dl);section.append(part);
    }
    target.append(section);
   }
   say('แสดงประวัติ '+data.history.length+' ภาคเรียน');
  }catch(e){say(e.message,true)}
 }
 async function prepare(){
  if(busy||!dialog||role!=='admin')return;
  const file=dialog.querySelector('.rd-dmc-file').files?.[0];
  if(!file){say('กรุณาเลือกไฟล์ DMC .xlsx',true);return}
  if(!/\.xlsx$/i.test(file.name)||file.size>8_000_000){say('รองรับ .xlsx ขนาดไม่เกิน 8 MB',true);return}
  busy=true;matched=[];candidates=[];lastMismatch=0;
  try{
   say('กำลังอ่านไฟล์ DMC โดยไม่นำข้อมูลเข้าฐานข้อมูล...');
   const module=await import('./dmc-xlsx-reader.js?rd_dmc=20261115v2');
   const rows=await module.readXlsxRows(file);
   const head=rows[0]||[];
   if(head.length<39||String(head[2]||'').trim()!=='เลขประจำตัวนักเรียน'||
     String(head[5]||'').trim()!=='เลขประจำตัวนักเรียน'||
     String(head[8]||'').trim()!=='ชื่อ'||String(head[9]||'').trim()!=='นามสกุล')
    throw Error('รูปแบบไฟล์ไม่ตรงกับ DMC ของโรงเรียน: ต้องมีหัวข้อมูล 39 คอลัมน์ และใช้คอลัมน์ F เป็นเลขประจำตัวโรงเรียน');
   const keys=new Set();
   for(const row of rows.slice(1)){
    const no=String(row[5]??'').trim();
    if(!no)continue;
    const national_id=String(row[2]??'').trim();
    if(!/^[0-9A-Za-z._/-]{1,32}$/.test(no))throw Error('รหัสนักเรียนไม่ถูกต้องที่แถว '+row.source_row);
    if(!/^\d{13}$/.test(national_id))throw Error('เลขบัตรประชาชนต้องมี 13 หลักที่แถว '+row.source_row);
    if(keys.has(no))throw Error('เลขประจำตัวนักเรียนซ้ำในไฟล์: '+no);
    keys.add(no);
    const profile=Object.fromEntries(DMC.map(([key,index])=>[key,String(row[index]??'').trim()]));
    if(!profile.given_name||!profile.surname||!profile.grade)throw Error('ข้อมูลชื่อหรือนามสกุลไม่ครบที่แถว '+row.source_row);
    candidates.push({student_no:no,national_id,profile});
   }
   if(!candidates.length)throw Error('ไม่มีนักเรียนในไฟล์');
   if(candidates.length>3500)throw Error('ไฟล์ DMC มีนักเรียนมากเกิน 3,500 คน');
   const registered=new Map();let missing=0;
   for(let i=0;i<candidates.length;i+=150){
    const batch=candidates.slice(i,i+150);
    const result=await req('preview','POST',{student_nos:batch.map(x=>x.student_no)});
    for(const no of result.matched||[])registered.set(no,String(result.names?.[no]||''));
    missing+=(result.missing||[]).length;
    say('ตรวจเลขประจำตัวกับทะเบียน '+Math.min(i+150,candidates.length)+' / '+candidates.length);
   }
   matched=candidates.filter(x=>registered.has(x.student_no));
   lastMismatch=matched.filter(x=>!nameSame(x.profile,registered.get(x.student_no))).length;
   const summary=dialog.querySelector('.rd-dmc-preview');summary.replaceChildren();
   summary.append(make('h3','ผลตรวจสอบไฟล์ก่อนบันทึก'));
   summary.append(make('p','ทั้งหมด '+candidates.length+' คน • พบเลขประจำตัวใน RD Care '+matched.length+
    ' คน • ไม่พบ '+missing+' คน • ชื่อไม่ตรง '+lastMismatch+' คน'));
   if(missing){
    const list=candidates.filter(x=>!registered.has(x.student_no));
    summary.append(make('p','เลขประจำตัวที่ไม่พบ (ตัวอย่าง): '+list.slice(0,15).map(x=>x.student_no).join(', ')));
   }
   if(lastMismatch){
    summary.append(make('p','โปรดตรวจชื่อที่ไม่ตรงก่อนยืนยัน ข้อมูลจะเชื่อมด้วยเลขประจำตัวโรงเรียนเท่านั้น'));
    const entries=matched.filter(x=>!nameSame(x.profile,registered.get(x.student_no))).slice(0,12);
    for(const x of entries)summary.append(make('p',x.student_no+' — DMC: '+
      x.profile.prefix+x.profile.given_name+' '+x.profile.surname+' / RD Care: '+registered.get(x.student_no)));
   }
   const confirm=dialog.querySelector('.rd-dmc-import');
   confirm.disabled=!matched.length;
   say('ตรวจสอบเสร็จแล้ว ยังไม่ได้บันทึกข้อมูล');
  }catch(e){candidates=[];matched=[];dialog.querySelector('.rd-dmc-import').disabled=true;say(e.message,true)}
  finally{busy=false}
 }
 async function commit(){
  if(!dialog||busy||role!=='admin'||!matched.length)return;
  const year=Number(dialog.querySelector('.rd-dmc-year').value),semester=Number(dialog.querySelector('.rd-dmc-semester').value);
  if(!Number.isInteger(year)||year<2500||year>2700||![1,2].includes(semester)){
   say('กรุณาระบุปีการศึกษาและภาคเรียนให้ถูกต้อง',true);return;
  }
  const warning='ยืนยันนำเข้าประวัติ DMC '+matched.length+' คน ในภาคเรียน '+semester+'/'+year+
   '\nจะอัปเดตประวัติเดิมในภาคเรียนเดียวกัน แต่ไม่แก้ทะเบียนนักเรียน\n'+
   (lastMismatch?'คำเตือน: มีชื่อไม่ตรง '+lastMismatch+' คน\n':'')+
   'เฉพาะ Admin ดูเลขบัตรประชาชนได้';
  if(!window.confirm(warning))return;
  busy=true;const save=dialog.querySelector('.rd-dmc-import');save.disabled=true;
  try{
   let inserted=0,updated=0,missing=0;
   for(let i=0;i<matched.length;i+=25){
    const batch=matched.slice(i,i+25);
    const result=await req('import','POST',{academic_year:year,semester,rows:batch});
    inserted+=Number(result.inserted||0);updated+=Number(result.updated||0);
    missing+=(result.missing||[]).length;
    say('บันทึกแล้ว '+Math.min(i+25,matched.length)+' / '+matched.length);
   }
   say('นำเข้าสำเร็จ: เพิ่มประวัติ '+inserted+' • อัปเดต '+updated+' • ไม่พบเลขประจำตัว '+missing);
   matched=[];candidates=[];
  }catch(e){say('การนำเข้าไม่ครบ: '+e.message+' • สามารถเลือกไฟล์เดิมและนำเข้าอีกครั้งได้โดยไม่สร้างรายการซ้ำ',true)}
  finally{busy=false}
 }
 async function open(){
  if(dialog)return;
  if(!role)return;
  const shade=make('div','','rd-dmc-overlay');
  const panel=make('section','','rd-dmc-panel');panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label','ประวัตินักเรียนจาก DMC');panel.setAttribute('aria-modal','true');
  const head=make('header','','rd-dmc-head');
  head.append(make('h2','📚 ประวัตินักเรียน DMC'),button('ปิด',close));
  const status=make('p','กำลังตรวจสอบสิทธิ์...','rd-dmc-status');
  const find=block('ค้นหาประวัตินักเรียน');
  const searchInput=make('input','','rd-dmc-search');searchInput.placeholder='เลขประจำตัวนักเรียนหรือชื่อ';
  searchInput.maxLength=60;searchInput.type='search';
  searchInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void search()}});
  find.append(label('ค้นหานักเรียน',searchInput),button('ค้นหา',()=>void search()),
   make('div','','rd-dmc-results'),make('div','','rd-dmc-profile'));
  const importer=block('นำเข้าประวัตินักเรียนจากไฟล์ DMC');
  importer.classList.add('rd-dmc-admin');
  const year=make('input','','rd-dmc-year');year.type='number';year.value='2569';year.min='2500';year.max='2700';
  const term=make('select','','rd-dmc-semester');
  for(const value of ['1','2']){const option=make('option',value);option.value=value;term.append(option)}term.value='2';
  const file=make('input','','rd-dmc-file');file.type='file';file.accept='.xlsx';
  file.addEventListener('change',()=>{
   const match=/(\d{4})[-_]([12])/.exec(file.files?.[0]?.name||'');
   if(match){year.value=match[1];term.value=match[2]}
   matched=[];importer.querySelector('.rd-dmc-import').disabled=true;
  });
  importer.append(make('p','ใช้เลขประจำตัวนักเรียนคอลัมน์ F เชื่อมกับทะเบียน ส่วนคอลัมน์ C เก็บเลขบัตรประชาชนแบบเข้ารหัส'),
   label('ปีการศึกษา',year),label('ภาคเรียน',term),label('ไฟล์ DMC (.xlsx)',file),
   button('ตรวจสอบไฟล์ก่อนนำเข้า',()=>void prepare()),
   make('div','','rd-dmc-preview'));
  const importButton=button('ยืนยันบันทึกประวัติ',()=>void commit(),'rd-dmc-import');
  importButton.disabled=true;importer.append(importButton);
  panel.append(head,status,find);
  if(role==='admin')panel.append(importer);
  shade.append(panel);shade.addEventListener('click',e=>{if(e.target===shade)close()});
  dialog=shade;document.body.append(shade);searchInput.focus();
  try{
   const st=await req('status');
   if(!dialog)return;
   if(!st.installed){
    if(role==='admin'){
     const install=button('ติดตั้งทะเบียนประวัติ DMC (ครั้งเดียว)',async()=>{
      try{await req('install','POST',{});install.remove();say('ติดตั้งทะเบียนสำเร็จ')}
      catch(e){say(e.message,true)}
     });
     panel.insertBefore(install,find);
     say('ยังไม่ติดตั้งทะเบียนประวัติ DMC: ให้สำรองฐานข้อมูลก่อนกดติดตั้ง');
    }else say('ระบบประวัติ DMC ยังไม่พร้อม ให้ผู้ดูแลระบบติดตั้งก่อน',true);
   }else say('พร้อมใช้งาน • ข้อมูลประวัติ DMC แยกจากทะเบียนปัจจุบัน');
  }catch(e){say(e.message,true)}
 }
 function install(){
  const nav=$('#rdSidebarNav')||$('.rd-sidebar-nav');
  if(nav&&!nav.querySelector('.rd-dmc-nav')){
   const group=make('section','','rd-sidebar-group rd-dmc-menu');
   const btn=make('button','','rd-sidebar-link rd-dmc-nav');
   btn.type='button';
   btn.setAttribute('aria-label','ประวัตินักเรียนจาก DMC');
   btn.append(make('span','📚','rd-sidebar-symbol'),
    make('span','ประวัตินักเรียน','rd-sidebar-label'));
   btn.addEventListener('click',()=>void open());
   group.append(btn);
   const overview=nav.querySelector('[data-nav-group="overview"]');
   if(overview)overview.insertAdjacentElement('afterend',group);else nav.prepend(group);
  }
  const area=$('.rd-global-search');
  if(area&&!area.querySelector('.rd-dmc-shortcut')){
   area.append(button('📚 ประวัตินักเรียน',()=>void open(),'rd-dmc-shortcut'));
  }
 }
 async function authorize(){
  if(authing)return;authing=true;
  try{
   const res=await fetch(base+'api/me',{credentials:'same-origin',cache:'no-store'});
   if(!res.ok)throw Error();
   const data=await res.json();
   role=['admin','teacher','affairs'].includes(data.account?.role)?data.account.role:'';
   csrf=data.csrf||'';
   if(role)install();
  }catch{role='';csrf=''}
  finally{authing=false}
 }
 let queued=false;
 function scan(){
  queued=false;
  const shell=$('.rd-shell');
  if(!shell){seenShell=null;return}
  if(seenShell!==shell){seenShell=shell;role='';csrf='';void authorize()}
  else if(role)install();
 }
 const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(scan)}});
 observer.observe($('#app')||document.body,{childList:true,subtree:true});
 scan();
 window.RDStudentDMC=Object.freeze({open});
})();