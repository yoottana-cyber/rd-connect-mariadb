'use strict';
// Optional adviser coverage / CSV-XLSX assignment enhancer. Never imported
// by Login. No account creation, role changes, passwords or DB credentials.
(()=>{
 const script=document.currentScript;
 const app=document.querySelector('#app');
 if(!script||!app||typeof MutationObserver==='undefined')return;
 let checking=false,scheduled=false;
 const base=new URL('./',script.src);
 const api=route=>new URL('api/'+route,base);
 const escapeCsv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 function rowsCsv(text){
  const input=String(text||'').replace(/^\uFEFF/,'');
  if(input.length>200000)throw Error('ไฟล์ใหญ่เกิน 200 KB');
  const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<input.length;i++){
   const c=input[i];
   if(c==='"'){
    if(quoted&&input[i+1]==='"'){value+='"';i++}
    else if(value===''||quoted)quoted=!quoted;
    else throw Error('รูปแบบเครื่องหมายคำพูดใน CSV ไม่ถูกต้อง');
   }else if(c===','&&!quoted){row.push(value);value=''}
   else if((c==='\n'||c==='\r')&&!quoted){
    row.push(value);if(row.some(v=>String(v).trim()))rows.push(row);
    row=[];value='';
    if(c==='\r'&&input[i+1]==='\n')i++;
   }else value+=c;
  }
  if(quoted)throw Error('มีเครื่องหมายคำพูดใน CSV ที่ยังปิดไม่ครบ');
  row.push(value);
  if(row.some(v=>String(v).trim()))rows.push(row);
  return rows;
 }
 function checkRows(raw,roster,overwrite){
  if(!Array.isArray(raw)||!raw.length)throw Error('ไม่พบข้อมูลในไฟล์');
  const header=raw[0].map(v=>String(v??'').trim().toLowerCase().replace(/^\uFEFF/,''));
  if(header.join(',')!=='classroom,teacher1_username,teacher2_username')
   throw Error('หัวตารางต้องเป็น classroom,teacher1_username,teacher2_username');
  if(raw.length<2||raw.length>201)throw Error('ใส่ข้อมูลได้ครั้งละ 1–200 ห้อง');
  const rooms=new Map((roster.rooms||[]).map(x=>[String(x.label).trim(),x]));
  const teachers=new Map((roster.teachers||[]).filter(x=>Number(x.active)===1&&
   ['teacher','affairs','staff'].includes(x.role)).map(x=>[
    String(x.username).trim().toLowerCase(),x
   ]));
  const seen=new Set();
  const preview=[];
  for(let i=1;i<raw.length;i++){
   const data=raw[i].map(v=>String(v??'').trim());
   const roomName=data[0]||'',one=(data[1]||'').toLowerCase();
   const two=(data[2]||'').toLowerCase();
   let error='';
   if(data.length!==3)error='ข้อมูลต้องมี 3 คอลัมน์';
   else if(!rooms.has(roomName))error='ไม่พบห้องเรียนในโรงเรียน';
   else if(seen.has(roomName))error='ห้องเรียนซ้ำในไฟล์';
   else if(!one)error='ต้องระบุ Username ครูที่ปรึกษาคนที่ 1';
   else if(!teachers.has(one))error='ไม่พบบัญชีครูที่ใช้งานอยู่: '+one;
   else if(two&&!teachers.has(two))error='ไม่พบบัญชีครูที่ใช้งานอยู่: '+two;
   else if(two===one)error='ครูที่ปรึกษา 2 คนต้องไม่ใช่บัญชีเดียวกัน';
   seen.add(roomName);
   const room=rooms.get(roomName)||{};
   const teacher1=teachers.get(one),teacher2=teachers.get(two);
   const old=[Number(room.advisor_user_id)||0,Number(room.advisor2_user_id)||0];
   const next=[Number(teacher1?.id)||0,Number(teacher2?.id)||0];
   const hasOld=old.some(Boolean)||Number(room.extra_advisors)>0;
   const same=old[0]===next[0]&&old[1]===next[1];
   let state=error?'error':same?'unchanged':
    Number(room.extra_advisors)>0?'error':
    hasOld&&!overwrite?'protected':'ready';
   if(!error&&Number(room.extra_advisors)>0)
    error='ห้องนี้มีครูที่ปรึกษาเกิน 2 คน กรุณาตรวจสอบด้วยตนเอง';
   preview.push({sourceRow:i+1,roomName,roomId:Number(room.id),
    teacher1:teacher1?.id||null,teacher2:teacher2?.id||null,
    teacherNames:[teacher1?.display_name,teacher2?.display_name].filter(Boolean).join(' / '),
    oldNames:[room.advisor_name,room.advisor2_name].filter(Boolean).join(' / '),
    old,next,state,error});
  }
  return preview;
 }
 function element(tag,textValue,className){
  const el=document.createElement(tag);
  if(textValue!==undefined)el.textContent=textValue;
  if(className)el.className=className;
  return el;
 }
 function renderReadiness(target,roster){
  const rooms=roster.rooms||[],total=rooms.length,
   assigned=rooms.filter(r=>r.advisor_user_id||r.advisor2_user_id).length,
   one=rooms.filter(r=>(Boolean(r.advisor_user_id)+Boolean(r.advisor2_user_id))===1).length,
   two=rooms.filter(r=>(Boolean(r.advisor_user_id)+Boolean(r.advisor2_user_id))>=2).length;
  target.textContent='ห้องเรียน '+total+' • มีครูที่ปรึกษา '+assigned+
   ' • ยังไม่กำหนด '+(total-assigned)+' • 1 คน '+one+' • 2 คน '+two;
 }
 async function loadRoster(){
  const response=await fetch(api('affairs/people'),{
   credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}
  });
  if(!response.ok)throw Error('อ่านบัญชีและรายชื่อครูที่ปรึกษาไม่ได้ (HTTP '+response.status+')');
  const data=await response.json();
  if(!Array.isArray(data.rooms)||!Array.isArray(data.teachers))
   throw Error('ข้อมูลครูที่ปรึกษาที่ได้รับไม่ครบ');
  return data;
 }
 async function parseFile(file){
  if(!file)return null;
  if(/\.xlsx$/i.test(file.name)){
   const {readXlsxRows}=await import('./xlsx-reader.js');
   return readXlsxRows(file);
  }
  if(/\.csv$/i.test(file.name)){
   const {readCsvFile}=await import('./csv-encoding.js');
   const result=await readCsvFile(file,'auto');
   return rowsCsv(result.text);
  }
  throw Error('รองรับไฟล์ .xlsx และ .csv เท่านั้น');
 }
 async function mount(manager){
  if(manager.querySelector('[data-rd-advisor-coverage]'))return;
  checking=true;
  let roster;
  try{roster=await loadRoster()}
  catch{checking=false;return} // no panel for unauthenticated users
  if(!manager.isConnected){checking=false;return}
  const section=element('section',undefined,'card stack rd-advisor-bulk-import');
  section.dataset.rdAdvisorCoverage='1';
  const heading=element('h3','ตรวจความพร้อมครูที่ปรึกษาและนำเข้าหลายห้อง');
  const info=element('p',undefined,'muted');
  const hint=element('p','จับคู่เฉพาะบัญชีครูเดิมจาก Username ไม่สร้างบัญชีหรือเปลี่ยนรหัสผ่าน • รองรับครูฝ่ายกิจการ • ตรวจสอบก่อนบันทึก','muted');
  const example=element('button','ดาวน์โหลด CSV ตัวอย่าง','button secondary');
  example.type='button';
  const fileLabel=element('label','เลือก Excel .xlsx หรือ CSV .csv');
  const file=element('input');file.type='file';file.accept='.xlsx,.csv,text/csv';
  fileLabel.append(file);
  const pasteLabel=element('label','หรือวาง CSV (ใช้หนึ่งแถวต่อห้อง)');
  const paste=element('textarea');paste.rows=5;
  paste.placeholder='classroom,teacher1_username,teacher2_username\nม.1/1,teacher001,teacher002';
  pasteLabel.append(paste);
  const overwriteLabel=element('label');
  const overwrite=element('input');overwrite.type='checkbox';
  overwriteLabel.append(overwrite,document.createTextNode(
   ' อนุญาตแทนที่ครูที่ปรึกษาเดิมของห้องที่อยู่ในไฟล์ (ไม่ลบบัญชีครู)'));
  const previewButton=element('button','ตรวจสอบรายการก่อนบันทึก','button secondary');
  previewButton.type='button';
  const summary=element('p',undefined,'muted');summary.setAttribute('role','status');
  const previewArea=element('div');previewArea.className='rd-advisor-import-preview';
  const commit=element('button','ยืนยันบันทึกการมอบหมาย','button');
  commit.type='button';commit.hidden=true;commit.style.display='none';
  section.append(heading,info,hint,example,fileLabel,pasteLabel,
   overwriteLabel,previewButton,summary,previewArea,commit);
  manager.prepend(section);
  let preview=[],busy=false;
  renderReadiness(info,roster);
  const setBusy=value=>{
   busy=value;previewButton.disabled=value;commit.disabled=value;
   file.disabled=value;paste.disabled=value;overwrite.disabled=value;
  };
  function invalidate(){
   preview=[];commit.hidden=true;commit.style.display='none';
   previewArea.textContent='';
   if(!busy)summary.textContent='เปลี่ยนข้อมูลแล้ว กรุณาตรวจสอบอีกครั้ง';
  }
  file.addEventListener('change',invalidate);
  paste.addEventListener('input',invalidate);
  overwrite.addEventListener('change',invalidate);
  example.addEventListener('click',()=>{
   const values=['classroom,teacher1_username,teacher2_username',
    ...(roster.rooms||[]).map(r=>[r.label,'',''].map(escapeCsv).join(','))];
   const blob=new Blob(['\uFEFF'+values.join('\r\n')],{
    type:'text/csv;charset=utf-8'
   });
   const link=document.createElement('a');
   const url=URL.createObjectURL(blob);
   link.href=url;link.download='rd-connect-advisor-rooms.csv';
   document.body.append(link);link.click();link.remove();
   URL.revokeObjectURL(url);
  });
  previewButton.addEventListener('click',()=>{
   if(busy)return;
   setBusy(true);commit.hidden=true;commit.style.display='none';
   void (async()=>{
    const raw=file.files?.length?await parseFile(file.files[0]):rowsCsv(paste.value);
    roster=await loadRoster(); // refresh server-side account IDs and rooms
    renderReadiness(info,roster);
    preview=checkRows(raw,roster,overwrite.checked);
    previewArea.textContent='';
    const table=element('table');table.className='table';
    const header=element('tr');
    for(const name of ['แถว','ห้อง','ครูที่ปรึกษาใหม่','ครูเดิม','ผลตรวจ']){
     header.append(element('th',name));
    }
    const thead=element('thead');thead.append(header);
    const tbody=element('tbody');
    const stateLabel={ready:'พร้อมบันทึก',unchanged:'ข้อมูลตรงกันแล้ว',
     protected:'ข้าม: ห้องนี้มีครูอยู่แล้ว',error:'ข้อผิดพลาด'};
    for(const item of preview){
     const tr=element('tr');
     for(const value of [item.sourceRow,item.roomName,
      item.teacherNames,item.oldNames,
      item.error||stateLabel[item.state]||item.state])
      tr.append(element('td',String(value||'—')));
     tbody.append(tr);
    }
    table.append(thead,tbody);previewArea.append(table);
    const errors=preview.filter(x=>x.state==='error').length;
    const ready=preview.filter(x=>x.state==='ready').length;
    const protectedCount=preview.filter(x=>x.state==='protected').length;
    summary.textContent='ทั้งหมด '+preview.length+' ห้อง • พร้อมบันทึก '+ready+
     ' • ข้ามห้องที่มีครู '+protectedCount+' • ผิดพลาด '+errors;
    commit.hidden=errors>0||ready===0;
    commit.style.display=commit.hidden?'none':'inline-block';
   })().catch(error=>{preview=[];summary.textContent='ตรวจไฟล์ไม่สำเร็จ: '+String(error.message||error)})
   .finally(()=>setBusy(false));
  });
  commit.addEventListener('click',()=>{
   if(busy||!preview.some(x=>x.state==='ready')||preview.some(x=>x.state==='error'))return;
   const jobs=preview.filter(x=>x.state==='ready');
   const replacing=jobs.filter(x=>x.old.some(Boolean)).length;
   if(!window.confirm('ยืนยันมอบหมายครูที่ปรึกษา '+jobs.length+
    ' ห้อง?\nแทนที่ครูเดิม '+replacing+' ห้อง\n'+
    'ไม่มีการสร้างบัญชี เปลี่ยนรหัสผ่าน หรือลบข้อมูลนักเรียน'))return;
   setBusy(true);commit.hidden=true;commit.style.display='none';
   void (async()=>{
    let done=0;
    try{
     for(const job of jobs){
      const response=await fetch(api('affairs/advisor'),{
       method:'POST',credentials:'same-origin',cache:'no-store',
       headers:{'Content-Type':'application/json'},
       body:JSON.stringify({classroom_id:job.roomId,
        teacher_user_id:job.teacher1,teacher2_user_id:job.teacher2,
        expected_teacher_user_id:job.old[0]||null,
        expected_teacher2_user_id:job.old[1]||null})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||result.ok!==true)
       throw Error('ห้อง '+job.roomName+': '+
        (result.error_code==='advisor_assignment_changed'||
         result.error==='advisor_assignment_changed'?
         'มีผู้อื่นเปลี่ยนครูที่ปรึกษาแล้ว กรุณาตรวจสอบไฟล์ใหม่':
         (result.error||'HTTP '+response.status)));
      done++;
      summary.textContent='บันทึกแล้ว '+done+' / '+jobs.length+' ห้อง';
     }
     roster=await loadRoster();
     renderReadiness(info,roster);
     summary.textContent='บันทึกครบ '+done+' ห้อง • ข้อมูลครูที่ปรึกษาอัปเดตแล้ว'
      +' • เปิดเมนูติดตามเช็คชื่อเพื่อดูรายชื่อครูและแจ้งเตือน';
    }catch(error){
     summary.textContent='บันทึกสำเร็จ '+done+' ห้อง แล้วหยุด: '+
      String(error.message||error)+
      ' • กรุณาตรวจสอบสถานะใหม่ก่อนนำเข้าอีกครั้ง ห้ามกดส่งไฟล์ซ้ำโดยไม่ตรวจ';
     try{roster=await loadRoster();renderReadiness(info,roster)}catch{}
    }finally{
     preview=[];commit.hidden=true;commit.style.display='none';setBusy(false);
    }
   })();
  });
  checking=false;
 }
 function inspect(){
  const manager=app.querySelector('.rd-affairs-advisor-manager');
  if(!manager||manager.querySelector('[data-rd-advisor-coverage]')||checking)return;
  void mount(manager).catch(()=>{checking=false});
 }
 const observer=new MutationObserver(()=>{
  if(scheduled)return;
  scheduled=true;
  setTimeout(()=>{scheduled=false;inspect()},100);
 });
 observer.observe(app,{childList:true,subtree:true});
 inspect();
})();
