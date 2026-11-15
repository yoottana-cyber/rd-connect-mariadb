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
 let role='',csrf='',seenShell=null,authPromise=null,dialog=null,busy=false;
 let candidates=[],matched=[],lastMismatch=0,seq=0,approved=new Set(),preparedTerm='',updatesReady=false;
 let pickerSeq=0,viewSeq=0;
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
 function dispose(){
  seq++;pickerSeq++;viewSeq++;candidates=[];matched=[];approved.clear();preparedTerm='';
  const old=dialog;dialog=null;old?.remove();
 }
 function close(){
  if(busy)return;
  const home=$('#rdSidebarNav [data-tab="dashboard"]')||$('[data-tab="dashboard"]');
  if(home&&dialog?.isConnected){home.click();return}
  dispose();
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
  const input=dialog?.querySelector('.rd-dmc-search');
  const target=dialog?.querySelector('.rd-dmc-results');
  const profile=dialog?.querySelector('.rd-dmc-profile');
  if(!input||!target||!profile)return;
  // A new search must never leave the previous pupil's photo or personal
  // history on screen while another student's name/results are loading.
  const requestSeq=++seq; ++viewSeq;
  target.replaceChildren();
  profile.replaceChildren();
  const q=input.value.trim();
  if(q.length<2){say('กรุณาพิมพ์อย่างน้อย 2 ตัวอักษร',true);return}
  say('กำลังค้นหานักเรียน...');
  try{
   const out=await req('search?q='+encodeURIComponent(q));
   if(requestSeq!==seq||!dialog||!target.isConnected)return;
   for(const s of out.items||[]){
    const title=s.full_name+' • '+s.classroom_label+' • '+s.student_no;
    target.append(button(title,()=>void view(s.student_no),'rd-dmc-result'));
   }
   if(!(out.items||[]).length)target.append(make('p','ไม่พบนักเรียนในทะเบียน'));
   say('พบ '+(out.items||[]).length+' รายการ');
  }catch(e){if(requestSeq===seq&&target.isConnected)say(e.message,true)}
 }
 async function view(no){
  if(!dialog)return;
  const nextView=++viewSeq;
  const target=dialog.querySelector('.rd-dmc-profile');target.replaceChildren();
  say('กำลังโหลดประวัตินักเรียน...');
  try{
   const data=await req('profile?student_no='+encodeURIComponent(no));
   if(!dialog||!target.isConnected||nextView!==viewSeq)return;
   // Reuse the cookie-authenticated shared photo viewer, including tap-to-zoom.
   // No public image URLs and no duplicate student portrait storage.
   const studentHead=make('section','','rd-dmc-student-header');
   const picture=make('span','👤','rd-photo-shared rd-photo-shared-dmc');
   picture.dataset.rdPhotoId=String(data.student.id);
   picture.dataset.photoState='';
   picture.dataset.rdPhotoName=String(data.student.full_name);
   picture.dataset.rdPhotoClassroom=String(data.student.classroom_label||'');
   picture.dataset.rdPhotoRoll=String(data.student.roll_no||'');
   picture.setAttribute('aria-label','รูปนักเรียน (ถ้ามี)');
   const identity=make('div','','rd-dmc-student-identity');
   identity.append(make('h3',data.student.full_name));
   identity.append(make('p','ชั้น '+(data.student.classroom_label||'ไม่ระบุชั้น')+
    ' · เลขที่ '+(data.student.roll_no||'ไม่ระบุ')+
    ' · เลขประจำตัว '+data.student.student_no,'rd-dmc-muted'));
   studentHead.append(picture,identity);
   target.append(studentHead);
   const careHost=make('section','','rd-dmc-care-overview');
   careHost.setAttribute('aria-label','ข้อมูลดูแลช่วยเหลือนักเรียนแบบครบวงจร');
   target.append(careHost);
   void showCareOverview(no,careHost);
   if(!data.history.length)target.append(make('p','ยังไม่มีประวัติ DMC ปัจจุบัน แต่ยังดูประวัติการเปลี่ยนแปลงได้'));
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
   await showRevisions(no,target);
   say('แสดงประวัติ '+data.history.length+' ภาคเรียน');
  }catch(e){say(e.message,true)}
 }


 // A private, read-only snapshot from RD Care's existing attendance and support
 // tables. The API enforces the SAME adviser-room scope as DMC profiles.
 async function showCareOverview(no,host){
  host.replaceChildren(make('p','กำลังดึงข้อมูลการเรียนและการช่วยเหลือจาก RD Care...','rd-dmc-muted'));
  const small=(text,cls='')=>make('p',text,cls);
  const metric=(title,value,note)=>{
   const el=make('div','','rd-dmc-care-metric');
   el.append(make('span',title),make('strong',String(value)));
   if(note)el.append(make('small',note));
   return el;
  };
  const section=(name,note)=>{
   const el=make('section','','rd-dmc-care-card');
   el.append(make('h4',name));
   if(note)el.append(small(note,'rd-dmc-muted'));
   return el;
  };
  const details=(container,title,records,draw)=>{
   const el=make('details','','rd-dmc-care-details');
   el.append(make('summary',title));
   if(!records?.length)el.append(small('ยังไม่มีรายการในช่วงวันที่ที่แสดง'));
   else{
    const list=make('ul','','rd-dmc-care-list');
    for(const row of records)list.append(make('li',draw(row)));
    el.append(list);
   }
   container.append(el);
  };
  const attLabels={present:'มาเรียน',late:'มาสาย',absent:'ขาดเรียน',leave:'ลา'};
  const scoreLabels={conduct:'คะแนนหักพฤติกรรม',adjustment:'คะแนนปรับคืน',merit:'คะแนนความดี'};
  const followStates={open:'เปิดแฟ้ม',monitoring:'กำลังติดตาม',resolved:'ช่วยเหลือเสร็จสิ้น'};
  const caseStates={active:'อยู่ระหว่างดำเนินการ',resolved:'สิ้นสุด',cancelled:'ยกเลิก'};
  try{
   const data=await req('overview?student_no='+encodeURIComponent(no));
   if(!host.isConnected)return;
   host.replaceChildren();
   const banner=make('div','','rd-dmc-care-banner');
   banner.append(make('h3','ภาพรวมการดูแลช่วยเหลือนักเรียน'));
   banner.append(small(data.period.label+' • '+data.period.from+' ถึง '+data.period.to,'rd-dmc-muted'));
   if(data.period.academic_year&&data.period.semester)
    banner.append(small('ปีการศึกษา '+data.period.academic_year+' ภาคเรียน '+data.period.semester,'rd-dmc-muted'));
   host.append(banner);
   const totals=make('div','','rd-dmc-care-metrics');
   for(const [key,title] of [
    ['present','มาเรียน'],['late','มาสาย'],['absent','ขาดเรียน'],['leave','ลา']]){
    totals.append(metric(title,Number(data.attendance?.counts?.[key]||0),'วันที่บันทึกสถานะ'));
   }
   totals.append(metric('หนีเรียน',data.truancy?.count_is_limited?'30+':Number(data.truancy?.count_recent||0),
    data.truancy?.count_is_limited?'พบอย่างน้อย 30 เหตุการณ์':'เหตุการณ์ในช่วงที่เลือก'));
   totals.append(metric('คะแนนความดี',Number(data.scores?.totals?.merit||0),'แต้มที่บันทึกในช่วงนี้'));
   totals.append(metric('คะแนนหัก',Number(data.scores?.totals?.conduct||0),'พฤติกรรมที่ถูกหัก'));
   totals.append(metric('คะแนนปรับคืน',Number(data.scores?.totals?.adjustment||0),'การปรับคะแนน'));
   host.append(totals);
   const attendance=section('ประวัติการมาเรียน','แสดงวันที่ที่มีการบันทึกในระบบเท่านั้น ไม่รวมวันที่ยังไม่ได้เช็กชื่อ');
   details(attendance,'ดูรายการมาเรียนล่าสุด',data.attendance?.records,
    row=>row.school_date+' • '+(attLabels[row.status]||row.status));
   host.append(attendance);
   const truancy=section('ประวัติการหนีเรียนรายคาบ','แสดงเฉพาะเหตุการณ์หนีเรียนที่ยังไม่ถูกยกเลิก');
   details(truancy,'ดูเหตุการณ์ล่าสุด',data.truancy?.records,
    row=>row.school_date+' • '+(row.reason||'หนีเรียนรายคาบ')+
     ' • '+(row.points_applied?'หัก '+row.points_applied+' คะแนน':'ยังไม่หักคะแนน'));
   host.append(truancy);
   const scores=section('คะแนนพฤติกรรมและคะแนนความดี',
    'ยอดรวมตามวันที่บันทึกรายการในระบบ ไม่ใช่คะแนนสุทธิสะสมทุกปี');
   details(scores,'ดูรายการคะแนนล่าสุด',data.scores?.records,
    row=>row.recorded_at+' • '+(scoreLabels[row.type]||row.type)+
     ' '+row.points+' คะแนน • '+(row.reason||'ไม่ระบุเหตุผล'));
   host.append(scores);
   const care=section('ประวัติการติดตามและช่วยเหลือ','ข้อมูลแฟ้มติดตามไม่ใช่การลงโทษ');
   if(!data.support?.late_followups?.available)
    care.append(small('ทะเบียนติดตามมาสายยังไม่พร้อม จึงยังไม่แสดงข้อมูลส่วนนี้','rd-dmc-muted'));
   else details(care,'ดูแฟ้มติดตามการมาสาย',data.support.late_followups.items,
     row=>'ภาคเรียน '+row.semester+'/'+row.academic_year+
      ' • '+(followStates[row.state]||row.state)+
      ' • นัดติดตาม '+(row.next_check_date||'ยังไม่กำหนด'));
   if(data.support?.affairs_cases?.restricted)
    care.append(small('ข้อมูลมาตรการฝ่ายกิจการจำกัดสำหรับ Admin และฝ่ายกิจการเท่านั้น','rd-dmc-muted'));
   else if(!data.support?.affairs_cases?.available)
    care.append(small('ทะเบียนมาตรการฝ่ายกิจการยังไม่พร้อม','rd-dmc-muted'));
   else details(care,'ดูประวัติมาตรการฝ่ายกิจการ',data.support.affairs_cases.items,
     row=>row.school_date+' • '+(row.measure==='probation'?'ทำทัณฑ์บน':
      row.measure==='reprimand'?'ตักเตือน':row.measure)+
      ' • '+(caseStates[row.state]||row.state));
   host.append(care);
   host.append(small('ข้อมูลส่วนนี้อ่านอย่างเดียว • การแก้ไขให้ดำเนินการผ่านเมนูเจ้าของข้อมูล • จำกัดตามสิทธิ์ผู้ใช้','rd-dmc-muted'));
  }catch(e){
   if(!host.isConnected)return;
   host.replaceChildren();
   const warning=section('ภาพรวมการดูแลช่วยเหลือยังโหลดไม่สำเร็จ');
   warning.append(small(e.message,'rd-dmc-error'));
   warning.append(button('ลองโหลดข้อมูลอีกครั้ง',()=>void showCareOverview(no,host)));
   host.append(warning);
  }
 }

 const fieldName=key=>key==='national_id'?'เลขบัตรประชาชน (ปกปิด)':({
  given_name:'ชื่อ',surname:'นามสกุล',prefix:'คำนำหน้า',
  birth_date:'วันเกิด',house_no:'บ้านเลขที่',guardian_name:'ชื่อผู้ปกครอง'
 })[key]||key;
 function clearPreview(){
  candidates=[];matched=[];approved.clear();preparedTerm='';
  const area=dialog?.querySelector('.rd-dmc-preview');area?.replaceChildren();
  const action=dialog?.querySelector('.rd-dmc-import');if(action)action.disabled=true;
 }
 async function showRuns(){
  const area=dialog?.querySelector('.rd-dmc-runs');if(!area||!updatesReady||role!=='admin')return;
  const old=area.querySelector('.rd-dmc-runlist');old?.remove();
  const host=make('div','','rd-dmc-runlist');area.append(host);
  try{
   const result=await req('runs');
   if(!(result.items||[]).length){host.append(make('p','ยังไม่มีการอัปเดต DMC'));return}
   for(const item of (result.items||[]).slice(0,25)){
    host.append(make('p','#'+item.run_id+' • '+item.semester+'/'+item.academic_year+
     ' • '+item.source_name+' • '+item.actor+
     ' • เพิ่ม '+item.inserted+' • อัปเดต '+item.updated+
     (item.completed?' • เสร็จสิ้น':' • ยังไม่จบ'),'rd-dmc-muted'));
   }
  }catch(e){host.append(make('p',e.message))}
 }
 async function showRevisions(no,host){
  if(!updatesReady)return;
  const section=block('ประวัติการอัปเดตและคืนข้อมูล DMC');host.append(section);
  try{
   const response=await req('changes?student_no='+encodeURIComponent(no));
   const latest=new Set();
   if(!(response.items||[]).length)section.append(make('p','ยังไม่มีประวัติการเปลี่ยนแปลง'));
   for(const item of response.items||[]){
    const term=item.semester+'/'+item.academic_year;
    const key=item.academic_year+'-'+item.semester,isLatest=!latest.has(key);
    latest.add(key);
    const card=make('div','','rd-dmc-change');
    card.append(make('strong',term+' • '+(item.action==='restore'?'คืนค่า':item.action==='insert'?'บันทึกใหม่':'อัปเดต')));
    card.append(make('p',item.at_time+' • '+item.actor,'rd-dmc-muted'));
    card.append(make('p','ข้อมูลที่เปลี่ยน: '+(item.changed_fields||[]).map(fieldName).join(', ')));
    if(item.reason)card.append(make('p','เหตุผล: '+item.reason));
    if(role==='admin'&&item.diff?.length){
     const detail=make('details');detail.append(make('summary','ดูค่าก่อน → หลัง (เลขบัตรไม่แสดง)'));
     for(const diff of item.diff)detail.append(make('p',fieldName(diff.field)+': '+
      (diff.before||'—')+' → '+(diff.after||'—')));
     card.append(detail);
    }
    if(role==='admin'&&isLatest){
     card.append(button('คืนค่าก่อนรายการนี้',async()=>{
      if(!window.confirm('คืนข้อมูล DMC ก่อนการเปลี่ยนแปลงล่าสุดของเลขนักเรียน '+no+' ?'))return;
      const reason=window.prompt('เหตุผลการคืนข้อมูล (10–300 ตัวอักษร)');if(reason===null)return;
      if(reason.trim().length<10){say('เหตุผลต้องมีอย่างน้อย 10 ตัวอักษร',true);return}
      try{await req('restore','POST',{revision_id:item.id,confirm:no,reason:reason.trim()});
       await view(no);say('คืนค่า DMC แล้ว และบันทึกประวัติการคืนค่า');}
      catch(e){say(e.message,true)}
     }));
    }
    section.append(card);
   }
  }catch(e){section.append(make('p',e.message,'rd-dmc-error'))}
 }
 async function prepare(){
  if(busy||role!=='admin'||!dialog)return;
  if(!updatesReady){say('กรุณาเปิดใช้ทะเบียนประวัติการอัปเดตก่อน',true);return}
  const file=dialog.querySelector('.rd-dmc-file').files?.[0];
  if(!file||!/\.xlsx$/i.test(file.name)||file.size>8000000){say('กรุณาเลือกไฟล์ DMC .xlsx ไม่เกิน 8 MB',true);return}
  const year=Number(dialog.querySelector('.rd-dmc-year').value),semester=Number(dialog.querySelector('.rd-dmc-semester').value);
  if(!Number.isInteger(year)||year<2500||year>2700||![1,2].includes(semester)){say('ปีการศึกษา/ภาคเรียนไม่ถูกต้อง',true);return}
  busy=true;clearPreview();
  try{
   say('กำลังอ่านและเปรียบเทียบ DMC (ยังไม่มีการบันทึก)...');
   const {readXlsxRows}=await import('./dmc-xlsx-reader.js?rd_dmc=20261115v2');
   const rows=await readXlsxRows(file),header=rows[0]||[];
   if(header.length<39||String(header[2]||'').trim()!=='เลขประจำตัวนักเรียน'||
     String(header[5]||'').trim()!=='เลขประจำตัวนักเรียน'||
     String(header[8]||'').trim()!=='ชื่อ'||String(header[9]||'').trim()!=='นามสกุล')
    throw Error('ไฟล์ DMC ต้องมีหัวตาราง 39 คอลัมน์ (F คือเลขประจำตัวโรงเรียน)');
   const unique=new Set();
   for(const row of rows.slice(1)){
    const no=String(row[5]??'').trim();if(!no)continue;
    const nid=String(row[2]??'').trim();
    if(!/^[0-9A-Za-z._/-]{1,32}$/.test(no)||!/^\d{13}$/.test(nid))throw Error('ข้อมูลบัตร/เลขนักเรียนไม่ถูกต้องแถว '+row.source_row);
    if(unique.has(no))throw Error('เลขนักเรียนซ้ำ: '+no);unique.add(no);
    const profile=Object.fromEntries(DMC.map(([key,index])=>[key,String(row[index]??'').trim()]));
    if(!profile.grade||!profile.given_name||!profile.surname)throw Error('ข้อมูลชื่อ/ชั้นไม่ครบแถว '+row.source_row);
    candidates.push({student_no:no,national_id:nid,profile});
   }
   if(!candidates.length||candidates.length>3500)throw Error('จำนวนรายการผิดปกติ (สูงสุด 3,500)');
   const result=[];
   for(let i=0;i<candidates.length;i+=25){
    const batch=candidates.slice(i,i+25);
    const out=await req('compare','POST',{academic_year:year,semester,rows:batch});
    result.push(...(out.items||[]));
    say('เปรียบเทียบแล้ว '+Math.min(i+25,candidates.length)+' / '+candidates.length);
   }
   const index=new Map(result.map(x=>[x.student_no,x]));
   matched=candidates.map(x=>({...x,...index.get(x.student_no)}));
   const counts=Object.fromEntries(['new','changed','review','unchanged','missing'].map(k=>[k,matched.filter(x=>x.status===k).length]));
   const flagged=matched.filter(x=>x.review_required);
   lastMismatch=matched.filter(x=>x.name_mismatch).length;
   const host=dialog.querySelector('.rd-dmc-preview');host.append(make('h3','สรุปผลเปรียบเทียบ'));
   const grid=make('div','','rd-dmc-metrics');
   for(const [key,label] of [['new','เพิ่มใหม่'],['changed','เปลี่ยนแปลง'],['review','ต้องตรวจสอบ'],
    ['unchanged','ไม่เปลี่ยน'],['missing','ไม่พบในทะเบียน']]){
    const tile=make('div','','rd-dmc-metric');tile.append(make('strong',String(counts[key])),make('span',label));grid.append(tile);
   }
   host.append(grid);
   host.append(make('p','ต้องอนุมัติข้อมูลสำคัญรายคน '+flagged.length+' • ชื่อไม่ตรงทะเบียน '+lastMismatch));
   host.append(make('p','รายการที่ไม่เปลี่ยนและไม่พบในทะเบียนจะไม่ถูกบันทึก','rd-dmc-muted'));
   for(const item of matched.filter(x=>x.review_required||x.status==='changed')){
    const card=make('div','','rd-dmc-diff');
    card.append(make('strong',item.student_no+' • '+item.profile.given_name+' '+item.profile.surname));
    card.append(make('p','สถานะ: '+(item.review_required?'ต้องตรวจสอบก่อน':'เปลี่ยนแปลง')));
    if(item.name_mismatch)card.append(make('p','ชื่อทะเบียนปัจจุบัน: '+item.registered_name,'rd-dmc-warning'));
    card.append(make('p','ช่องที่เปลี่ยน: '+(item.changed_fields||[]).map(fieldName).join(', ')));
    if(item.diff?.length){
     const details=make('details');details.append(make('summary','ดูค่าก่อน / หลัง'));
     for(const diff of item.diff)details.append(make('p',fieldName(diff.field)+': '+(diff.before||'—')+
      ' → '+(diff.after||'—')));
     card.append(details);
    }
    if(item.review_required){
     const control=make('input');control.type='checkbox';control.checked=false;
     control.addEventListener('change',()=>{if(control.checked)approved.add(item.student_no);else approved.delete(item.student_no)});
     const label=make('label','','rd-dmc-approve');
     label.append(control,make('span','ตรวจข้อมูลรายนี้แล้ว ยืนยันการอัปเดต'));card.append(label);
    }
    host.append(card);
   }
   const missing=matched.filter(x=>x.status==='missing');
   if(missing.length)host.append(make('p','เลขที่ไม่พบ (ตัวอย่าง): '+missing.slice(0,30).map(x=>x.student_no).join(', '),'rd-dmc-warning'));
   preparedTerm=year+'-'+semester;
   dialog.querySelector('.rd-dmc-import').disabled=!matched.some(x=>!['unchanged','missing'].includes(x.status));
   say('ตรวจเปรียบเทียบเสร็จแล้ว • ยังไม่ได้บันทึก กรุณาตรวจข้อมูลสำคัญ');
  }catch(e){clearPreview();say(e.message,true)}
  finally{busy=false}
 }
 async function commit(){
  if(busy||!dialog||role!=='admin'||!preparedTerm)return;
  const year=Number(dialog.querySelector('.rd-dmc-year').value),semester=Number(dialog.querySelector('.rd-dmc-semester').value);
  if(preparedTerm!==year+'-'+semester){clearPreview();say('เปลี่ยนภาคเรียนแล้ว กรุณาตรวจไฟล์ใหม่',true);return}
  const changes=matched.filter(x=>!['unchanged','missing'].includes(x.status)&&(!x.review_required||approved.has(x.student_no)));
  const pending=matched.filter(x=>x.review_required&&!approved.has(x.student_no)).length;
  if(!changes.length){say('ยังไม่มีรายการที่ยืนยันให้บันทึก',true);return}
  if(!window.confirm('ยืนยันอัปเดต DMC '+changes.length+' คน ภาคเรียน '+semester+'/'+year+
   '\nยังไม่อนุมัติ '+pending+' คน (ระบบจะข้าม)'+
   '\nระบบเก็บประวัติก่อนและหลังทุกครั้ง ไม่เปลี่ยนทะเบียนนักเรียน'))return;
  busy=true;dialog.querySelector('.rd-dmc-import').disabled=true;
  let run=0;
  try{
   const file=dialog.querySelector('.rd-dmc-file').files?.[0];
   const started=await req('begin','POST',{academic_year:year,semester,source_name:file?.name||'dmc.xlsx'});
   run=started.run_id;let added=0,changed=0,skipped=0;
   for(let i=0;i<changes.length;i+=25){
    const rows=changes.slice(i,i+25).map(x=>({student_no:x.student_no,national_id:x.national_id,
     profile:x.profile,expected:x.expected,approve_risky:approved.has(x.student_no)}));
    const output=await req('apply','POST',{run_id:run,academic_year:year,semester,rows});
    added+=(output.updated||[]).filter(x=>x.status==='inserted').length;
    changed+=(output.updated||[]).filter(x=>x.status==='updated').length;
    skipped+=(output.skipped||[]).length;
    say('บันทึก '+Math.min(i+25,changes.length)+' / '+changes.length);
   }
   await req('finish','POST',{run_id:run});
   clearPreview();
   say('สำเร็จ • เพิ่ม '+added+' • ปรับปรุง '+changed+' • ข้าม '+skipped+
    ' • ยังไม่อนุมัติ '+pending+' • เก็บประวัติการเปลี่ยนแปลงแล้ว');
   await showRuns();
  }catch(e){say('นำเข้าไม่ครบ'+(run?' (ชุด #'+run+')':'')+': '+e.message+
   ' • ตรวจเปรียบเทียบไฟล์อีกครั้งก่อนกดยืนยัน',true)}
  finally{busy=false}
 }
 async function open(){
  const host=$('#rdAddonPage[data-addon="dmc"]');
  if(!host){
   const route=$('#rdSidebarNav [data-tab="studentHistory"]')||$('[data-tab="studentHistory"]');
   if(route)route.click();
   return;
  }
  if(dialog?.isConnected)return;
  if(dialog)dispose();
  if(!role){await authorize();if(!role)return}
  const panel=make('section','','rd-dmc-panel rd-dmc-page');
  panel.setAttribute('aria-label','ประวัตินักเรียนจาก DMC');
  const head=make('header','','rd-dmc-head');
  head.append(make('h2','📚 ประวัตินักเรียน DMC'),button('← กลับหน้าหลัก',close));
  const status=make('p','กำลังตรวจสอบสิทธิ์...','rd-dmc-status');
  const find=block('ค้นหาประวัตินักเรียน');
  // Pick current grade -> classroom -> student. This uses the live RD Care
  // roster, not historic DMC grade fields, and is available to ALL teachers.
  const picker=make('div','','rd-dmc-class-picker');
  const gradePick=make('select','','rd-dmc-grade-pick');
  const roomPick=make('select','','rd-dmc-room-pick');
  const studentPick=make('select','','rd-dmc-student-pick');
  const addOption=(select,value,title)=>{
   const option=make('option',title);
   option.value=String(value);select.append(option);
  };
  const reset=(select,placeholder)=>{
   select.replaceChildren();addOption(select,'',placeholder);select.value='';
  };
  reset(gradePick,'เลือกระดับชั้น');
  reset(roomPick,'เลือกห้องเรียน');
  reset(studentPick,'เลือกนักเรียน');
  gradePick.disabled=true;roomPick.disabled=true;studentPick.disabled=true;
  picker.append(
   label('ระดับชั้น',gradePick),
   label('ห้องเรียน',roomPick),
   label('นักเรียน',studentPick)
  );
  find.append(picker,make('p','เลือกจากทะเบียนนักเรียนปัจจุบัน หรือค้นหาด้วยชื่อ/เลขประจำตัวด้านล่าง','rd-dmc-muted'));
  let availableRooms=[];
  const clearSelection=()=>{
   const results=dialog?.querySelector('.rd-dmc-results');
   const profile=dialog?.querySelector('.rd-dmc-profile');
   results?.replaceChildren();profile?.replaceChildren();
   // Cancel any pending name-search response as well as in-flight profile.
   ++seq;++viewSeq;
  };
  const chooseGrade=()=>{
   ++pickerSeq;clearSelection();
   reset(roomPick,'เลือกห้องเรียน');reset(studentPick,'เลือกนักเรียน');
   studentPick.disabled=true;roomPick.disabled=!gradePick.value;
   if(!gradePick.value)return;
   const rooms=availableRooms.filter(r=>String(r.grade)===gradePick.value);
   for(const room of rooms)addOption(roomPick,room.id,room.label);
   say('เลือกห้องเรียน เพื่อแสดงรายชื่อนักเรียน');
  };
  gradePick.addEventListener('change',chooseGrade);
  roomPick.addEventListener('change',async()=>{
   clearSelection();reset(studentPick,'เลือกนักเรียน');studentPick.disabled=true;
   const id=roomPick.value,request=++pickerSeq;
   if(!id){say('กรุณาเลือกห้องเรียน');return}
   say('กำลังโหลดรายชื่อนักเรียนในห้อง...');
   try{
    const data=await req('roster?classroom_id='+encodeURIComponent(id));
    if(!dialog||request!==pickerSeq||!roomPick.isConnected)return;
    for(const person of data.items||[]){
     addOption(studentPick,person.student_no,
      'เลขที่ '+(person.roll_no||'—')+' · '+person.full_name+' ('+person.student_no+')');
    }
    studentPick.disabled=!(data.items||[]).length;
    say((data.items||[]).length?'พบนักเรียน '+data.items.length+' คน เลือกนักเรียนเพื่อเปิดประวัติ':
     'ห้องนี้ยังไม่มีนักเรียนที่ใช้งาน');
   }catch(e){if(request===pickerSeq)say(e.message,true)}
  });
  studentPick.addEventListener('change',()=>{
   clearSelection();
   if(studentPick.value)void view(studentPick.value);
  });
  async function loadClassrooms(){
   const request=++pickerSeq;
   say('กำลังโหลดชั้นเรียนและห้องเรียน...');
   try{
    const result=await req('classrooms');
    if(!dialog||request!==pickerSeq||!gradePick.isConnected)return;
    availableRooms=result.items||[];
    const grades=new Map();
    for(const room of availableRooms){
     const label=String(room.label||'').trim();
     const display=label.includes('/')?label.slice(0,label.lastIndexOf('/')).trim():
      ('ระดับชั้น '+room.grade);
     if(!grades.has(String(room.grade)))grades.set(String(room.grade),display);
    }
    reset(gradePick,'เลือกระดับชั้น');
    for(const [id,title] of grades)addOption(gradePick,id,title);
    gradePick.disabled=grades.size===0;
    say(grades.size?'เลือกชั้นเรียนเพื่อดูห้องทั้งหมดของโรงเรียน':
     'ไม่พบชั้นเรียนที่เปิดใช้งานในทะเบียน',!grades.size);
   }catch(e){if(request===pickerSeq)say(e.message,true)}
  }
  const searchInput=make('input','','rd-dmc-search');searchInput.placeholder='เลขประจำตัวนักเรียนหรือชื่อ';
  searchInput.maxLength=60;searchInput.type='search';
  searchInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void search()}});
  find.append(label('ค้นหานักเรียน',searchInput),button('ค้นหา',()=>void search()),
   make('div','','rd-dmc-results'),make('div','','rd-dmc-profile'));
  const importer=block('ตรวจเปรียบเทียบและอัปเดตประวัตินักเรียน DMC');
  importer.classList.add('rd-dmc-admin');
  const year=make('input','','rd-dmc-year');year.type='number';year.value='2569';year.min='2500';year.max='2700';
  const term=make('select','','rd-dmc-semester');
  for(const value of ['1','2']){const option=make('option',value);option.value=value;term.append(option)}term.value='2';
  const file=make('input','','rd-dmc-file');file.type='file';file.accept='.xlsx';
  file.addEventListener('change',()=>{
   const match=/(\d{4})[-_]([12])/.exec(file.files?.[0]?.name||'');
   if(match){year.value=match[1];term.value=match[2]}
   matched=[];approved.clear();preparedTerm='';importer.querySelector('.rd-dmc-import').disabled=true;
  });
  importer.append(make('p','ใช้เลขประจำตัวนักเรียนคอลัมน์ F เชื่อมกับทะเบียน ส่วนคอลัมน์ C เก็บเลขบัตรประชาชนแบบเข้ารหัส'),
   label('ปีการศึกษา',year),label('ภาคเรียน',term),label('ไฟล์ DMC (.xlsx)',file),
   button('ตรวจสอบไฟล์ก่อนนำเข้า',()=>void prepare()),
   make('div','','rd-dmc-preview'));
  const importButton=button('ยืนยันบันทึกประวัติ',()=>void commit(),'rd-dmc-import');
  importButton.disabled=true;importer.append(importButton);
  const recent=block('ประวัติการนำเข้า DMC');recent.classList.add('rd-dmc-runs');
  panel.append(head,status,find);
  if(role==='admin')panel.append(importer,recent);
  dialog=panel;host.replaceChildren(panel);void loadClassrooms();searchInput.focus();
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
   }else{
    try{
     const st2=await req('revision-status');
     updatesReady=st2.installed===true;
     if(!updatesReady&&role==='admin'){
      const upgrade=button('เปิดใช้ประวัติการอัปเดต DMC (ครั้งเดียว)',async()=>{
       try{await req('revision-install','POST',{});updatesReady=true;upgrade.remove();
        say('เปิดใช้ประวัติการอัปเดตแล้ว');await showRuns();}
       catch(e){say(e.message,true)}
      });
      panel.insertBefore(upgrade,find);
      say('ก่อนนำเข้า DMC ฉบับใหม่ ให้สำรองฐานข้อมูลและเปิดใช้ทะเบียนประวัติการอัปเดต');
     }else{
      say('พร้อมใช้งาน • รองรับเปรียบเทียบและเก็บประวัติ');
      if(role==='admin')await showRuns();
     }
    }catch(e){say(e.message,true)}
   }
  }catch(e){say(e.message,true)}
 }
 function install(){
  const nav=$('#rdSidebarNav')||$('.rd-sidebar-nav');
  if(nav&&!nav.querySelector('.rd-dmc-nav')&&!nav.querySelector('[data-tab="studentHistory"]')){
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
  if(authPromise)return authPromise;
  authPromise=(async()=>{
   try{
    const res=await fetch(base+'api/me',{credentials:'same-origin',cache:'no-store'});
    if(!res.ok)throw Error();
    const data=await res.json();
    role=['admin','teacher','affairs'].includes(data.account?.role)?data.account.role:'';
    csrf=data.csrf||'';
    if(role)install();
   }catch{role='';csrf=''}
  })();
  try{await authPromise}finally{authPromise=null}
 }
 let queued=false;
 function scan(){
  queued=false;
  const shell=$('.rd-shell');
  if(!shell){seenShell=null;role='';csrf='';if(dialog)dispose();return}
  // Native navigation replaces the workspace. Drop stale view references.
  if(dialog&&!dialog.isConnected)dispose();
  if(seenShell!==shell){seenShell=shell;void authorize()}
  else if(role)install();
 }
 const observer=new MutationObserver(()=>{if(!queued){queued=true;queueMicrotask(scan)}});
 observer.observe($('#app')||document.body,{childList:true,subtree:true});
 scan();
 window.RDStudentDMC=Object.freeze({open,isBusy:()=>busy});
})();