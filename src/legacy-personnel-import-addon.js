'use strict';
// Enhanced import UI mounts INSIDE the original Admin Settings personnel
// importer. It is optional, no imported Login dependency or new top-level menu.
(()=>{
 const script=document.currentScript,app=document.querySelector('#app');
 if(!script||!app||typeof MutationObserver==='undefined')return;
 const base=new URL('./',script.src),url=route=>new URL('api/'+route,base);
 const extended=['title','firstname','lastname','username2','password','role',
  'national_id','position','person_type','subject','mobile_no'];
 const legacy=['username','full_name','role','password'];
 // Exact column sequence from the school's Excel 97–2003 "teacher.xls"
 // (the final two headings contain uppercase/trailing spaces in the file).
 const school=['username','password','id_national','titlename','name',
  'surname','ตำแหน่งrole','position','person_type','subject','mobile'];
 const schoolFields=['username2','password','national_id','title','firstname',
  'lastname','role','position','person_type','subject','mobile_no'];
 let checking=false,tick=false;
 const names={title:'คำนำหน้า',firstname:'ชื่อ',lastname:'นามสกุล',
  username2:'Username',password:'รหัสผ่าน',role:'ประเภทบุคลากร',
  national_id:'เลขบัตรประชาชน',position:'ตำแหน่ง',person_type:'ประเภทบุคคล',
  subject:'กลุ่มสาระ',mobile_no:'เบอร์มือถือ'};
 const statusText={ready:'พร้อมบันทึก',update:'อัปเดตข้อมูลเดิม',
  skipped:'ข้ามคนเดิม',error:'ตรวจพบข้อผิดพลาด',
  imported:'เพิ่มเรียบร้อย',updated:'อัปเดตแล้ว'};
 const maxRows=5000;
 const elem=(tag,txt,cls)=>{
  const x=document.createElement(tag);
  if(txt!==undefined)x.textContent=String(txt);
  if(cls)x.className=cls;
  return x;
 };
 function options(select,items){
  for(const [value,label] of items){
   const o=elem('option',label);o.value=value;select.append(o);
  }
 }
 async function api(route,init={}){
  const response=await fetch(url(route),{
   ...init,credentials:'same-origin',cache:'no-store',
   headers:{'Content-Type':'application/json',...(init.headers||{})}
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok===false){
   const code=data.error_code||data.error||'HTTP '+response.status;
   const friendly={
    personnel_profile_schema_install_required:'ฐานข้อมูลยังไม่มีตารางบุคลากร กรุณาติดตั้ง db/010_personnel_profiles_live.sql',
    personnel_import_conflict:'รายการเปลี่ยนแปลงระหว่างตรวจและบันทึก กรุณาตรวจสอบใหม่',
    personnel_import_write_disabled:'ยังไม่ได้เปิดสิทธิ์ศูนย์นำเข้าบุคลากรบนเซิร์ฟเวอร์',
    admin_required:'ต้องเป็นผู้ดูแลระบบเท่านั้น'
   };
   throw Error(friendly[code]||String(code));
  }
  return data;
 }
 function readRows(raw){
  if(!Array.isArray(raw)||!raw.length)throw Error('ไม่มีแถวข้อมูลในไฟล์');
  const header=raw[0].map(x=>String(x??'').replace(/^\uFEFF/,'').trim().toLowerCase());
  const format=header.join(',')===extended.join(',')?'full':
   header.join(',')===legacy.join(',')?'legacy':
   header.join(',')===school.join(',')?'school':null;
  const fields=format==='full'?extended:format==='legacy'?legacy:
   format==='school'?schoolFields:null;
  if(!fields)throw Error('หัวตารางไม่ตรงกับรูปแบบบุคลากรของโรงเรียน '+
   '(teacher.xls: username,password,id_national,titlename,name,surname,ตำแหน่งROLE,position,person_type,SUBJECT,MOBILE)'+
   ' หรือรูปแบบศูนย์นำเข้าเดิม');
  if(raw.length<2||raw.length>maxRows+1)throw Error('ไฟล์ต้องมี 1–5,000 รายชื่อ');
  const seen=new Set(),seenNationalIds=new Set();
  return raw.slice(1).map((cells,i)=>{
   if(cells.length!==fields.length)throw Error('แถว '+(i+2)+' ต้องมี '+fields.length+' คอลัมน์');
   const item={source_row:Number(cells.source_row)||i+2};
   for(let j=0;j<fields.length;j++)item[fields[j]]=String(cells[j]??'').trim();
   const username=String(item.username||item.username2||'').toLowerCase();
   if(seen.has(username))throw Error('Username ซ้ำในไฟล์: '+username);
   seen.add(username);
   if(!username)throw Error('แถว '+(i+2)+' ยังไม่มี Username');
   const national=String(item.national_id||'').trim();
   // Do not show the actual ID in validation errors. Excel numeric cells
   // can drop leading zeros; reject instead of silently reconstructing it.
   if(national&&!/^\d{13}$/.test(national))
    throw Error('แถว '+(Number(item.source_row)||i+2)+
     ' เลขบัตรประชาชนต้องเป็นข้อความตัวเลข 13 หลัก (ตรวจเลขศูนย์นำหน้า)');
   if(national&&seenNationalIds.has(national))
    throw Error('เลขบัตรประชาชนซ้ำภายในไฟล์ที่แถว '+
     (Number(item.source_row)||i+2));
   if(national)seenNationalIds.add(national);
   return item;
  });
 }
 async function readFile(file){
  if(!file||!file.size)throw Error('กรุณาเลือกไฟล์หรือวางข้อมูล CSV');
  if(file.size>8_000_000)throw Error('ไฟล์ใหญ่เกิน 8 MB');
  if(/\.xls$/i.test(file.name)){
   const module=await import('./personnel-xls-reader.js');
   return module.readXlsRows(file);
  }
  if(/\.xlsx$/i.test(file.name)){
   const module=await import('./xlsx-reader.js');
   return module.readXlsxRows(file);
  }
  if(/\.csv$/i.test(file.name)){
   const [decode,reader]=await Promise.all([
    import('./csv-encoding.js'),import('./unified-import.js')
   ]);
   const result=await decode.readCsvFile(file,'auto');
   return reader.csvRows(result.text);
  }
  throw Error('รองรับ Excel .xls / .xlsx หรือ CSV .csv เท่านั้น');
 }
 async function pasted(text){
  if(!text.trim())throw Error('กรุณาเลือกไฟล์หรือวาง CSV');
  const reader=await import('./unified-import.js');
  return reader.csvRows(text);
 }
 function clearSensitive(items){
  for(const item of items){
   if(item){item.password='';item.national_id=''}
  }
 }
 function template(){
  const rows=[extended,
   ['นาย','ตัวอย่าง','คุณครู','teacher_sample_1','',
    '3','','3','1','2',''],
   ['นางสาว','ตัวอย่าง','ฝ่ายกิจการ','affairs_sample_1','',
    '4','','12','3','0',''],
   ['นาย','ตัวอย่าง','ผู้บริหาร','manager_sample','','5','','1','1','0',''],
   ['นาง','ตัวอย่าง','ครูเดิม','teacher_existing','','3','','3','1','1','']
  ];
  return '\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
 }
 async function mount(form){
  if(checking||form.dataset.rdPersonnelEnhanced)return;
  checking=true;
  try{
   const session=await api('auth/me');
   if(session.user?.role!=='admin')return;
   if(!form.isConnected||form.dataset.rdPersonnelEnhanced)return;
   const section=form.closest('section.card');
   if(!section)return;
   const previewText=elem('p',
    'ใช้ไฟล์บุคลากรโรงเรียน teacher.xls ได้โดยตรง • รองรับ .xls, .xlsx และ .csv • ตรวจสอบก่อนเขียน MariaDB',
    'muted');
   const heading=elem('h3','นำเข้าครูและบุคลากรจากทะเบียนโรงเรียน');
   const header=elem('div',undefined,'row');
   const sample=elem('button','ดาวน์โหลดไฟล์ CSV ตัวอย่าง (11 คอลัมน์)','button secondary');
   sample.type='button';
   const schoolTemplate=elem('button','ดาวน์โหลด CSV ตามโครงสร้าง teacher.xls','button secondary');
   schoolTemplate.type='button';
   const format=elem('p',
    'รองรับหัวตารางตามไฟล์ teacher.xls: username, password, id_national, titlename, name, surname, ตำแหน่งROLE, position, person_type, SUBJECT, MOBILE • ค่าประเภทบุคลากร 3=ครู, 4=เจ้าหน้าที่, 5=ผู้บริหาร, 0=บุคคลทั่วไป',
    'muted');
   const note=elem('p',
    'ตำแหน่ง 12=เจ้าหน้าที่กิจการนักเรียน (เปิดบัญชีฝ่ายกิจการสำหรับครู/เจ้าหน้าที่) • ตำแหน่ง 24=หัวหน้าระดับชั้น (ไม่กำหนดระดับชั้นอัตโนมัติ) • เจ้าหน้าที่ทั่วไปและผู้บริหารจะเก็บทะเบียนโดยไม่สร้างบัญชีสิทธิ์สูง',
    'muted');
   const warning=elem('p',
    'บัญชีเดิมไม่เปลี่ยนรหัสผ่านหรือบทบาท • เลขบัตรประชาชนเป็นข้อมูลอ่อนไหว ระบบเข้ารหัสก่อนเก็บและไม่แสดงในผลตรวจ • หากใช้ Excel กรุณากำหนดคอลัมน์เลขบัตรเป็นชนิดข้อความ',
    'warn');
   const reference=elem('details');
   const referenceTitle=elem('summary','ดูรหัสตำแหน่ง / ประเภทบุคคล / กลุ่มสาระ (ตามแบบฟอร์มโรงเรียน)');
   reference.append(referenceTitle);
   const dictionaries=[
    ['ตำแหน่ง/หน้าที่หลัก',[
     ['0','ลูกจ้าง'],['1','ผู้อำนวยการ'],['2','รองผู้อำนวยการ'],['3','ครู'],
     ['4','ปฏิบัติหน้าที่รองผู้อำนวยการ'],['5','ครูอัตราจ้าง'],
     ['6','เจ้าหน้าที่ธุรการ'],['7','เจ้าหน้าที่บุคคล'],['8','เจ้าหน้าที่พัสดุ'],
     ['9','เจ้าหน้าที่การเงิน'],['20','เจ้าหน้าที่สารบรรณกลุ่มงาน'],
     ['10','เจ้าหน้าที่แผนงาน'],['11','เจ้าหน้าที่ประกันคุณภาพ'],
     ['12','เจ้าหน้าที่กิจการนักเรียน'],['13','เจ้าหน้าที่วัดและประเมินผล'],
     ['14','เจ้าหน้าที่สารสนเทศ'],['15','เจ้าหน้าที่ดูแลช่วยเหลือนักเรียน'],
     ['16','เจ้าหน้าที่ดูแลสุขภาพนักเรียน'],['17','เจ้าหน้าที่เรียนรวม'],
     ['18','เจ้าหน้าที่กิจกรรมชุมนุม'],['19','เจ้าหน้าที่ห้องสมุด'],
     ['21','หัวหน้ากลุ่มงาน'],['22','เจ้าหน้าที่จัดทำเว็บไซต์'],
     ['23','เจ้าหน้าที่จัดการวิชาเพิ่มเติม'],['24','หัวหน้าระดับชั้น'],
     ['26','เจ้าหน้าที่ระบบผลการเรียนนักเรียน']]],
    ['ประเภทบุคคล',[
     ['1','ข้าราชการครู'],['2','ครูพิเศษ'],['3','เจ้าหน้าที่'],
     ['4','ลูกจ้างประจำ'],['5','ลูกจ้างชั่วคราว']]],
    ['กลุ่มสาระ',[
     ['1','ภาษาไทย'],['2','คณิตศาสตร์'],['3','วิทยาศาสตร์และเทคโนโลยี'],
     ['4','สังคมศึกษา ศาสนาและวัฒนธรรม'],['5','สุขศึกษาและพลศึกษา'],
     ['6','ศิลปะ'],['7','การงานอาชีพ'],['8','ภาษาต่างประเทศ'],
     ['9','กิจกรรมพัฒนาผู้เรียน'],['0','ฝ่ายบริหาร'],['10','อื่นๆ']]]
   ];
   for(const [name,codes] of dictionaries){
    reference.append(elem('p',name+': '+codes.map(([key,label])=>
     key+'='+label).join(' • '),'muted'));
   }
   const newForm=elem('form',undefined,'stack');newForm.id='personnelImportForm';
   newForm.dataset.rdPersonnelEnhanced='1';
   const fileLabel=elem('label','เลือกไฟล์บุคลากร Excel .xls / .xlsx หรือ CSV .csv');
   const file=elem('input');file.type='file';file.name='file';
   file.accept='.xls,.xlsx,.csv,text/csv,application/vnd.ms-excel';fileLabel.append(file);
   const pasteLabel=elem('label','หรือวาง CSV (ไม่จำเป็นต้องแนบไฟล์)');
   const paste=elem('textarea');paste.name='csv';paste.rows=5;
   paste.placeholder=extended.join(',');
   pasteLabel.append(paste);
   const modeLabel=elem('label','เมื่อ Username มีอยู่แล้ว');
   const mode=elem('select');mode.name='mode';
   options(mode,[['skip','ข้ามคนเดิม (แนะนำ)'],['update',
    'อัปเดตชื่อและข้อมูลบุคลากรเดิม (รักษารหัสผ่านและสิทธิ์)']]);
   modeLabel.append(mode);
   const previewButton=elem('button','ตรวจสอบข้อมูลทั้งหมด','button full');
   previewButton.type='submit';
   newForm.append(fileLabel,pasteLabel,modeLabel,previewButton);
   const info=elem('p','ยังไม่ได้เลือกไฟล์','muted');
   info.id='personnelImportStatus';info.setAttribute('role','status');
   const table=elem('div');table.id='personnelImportPreview';
   const commit=elem('button','ยืนยันนำเข้าบุคลากรตามรายการ','button full');
   commit.type='button';commit.id='personnelImportCommit';
   commit.hidden=true;commit.style.display='none';
   header.append(sample,schoolTemplate);
   section.replaceChildren(heading,previewText,header,format,note,warning,
    reference,newForm,info,table,commit);
   let rows=[],checks=[],busy=false,done=false,finalMessage='';
   const setBusy=value=>{
    busy=value;file.disabled=value;paste.disabled=value;mode.disabled=value;
    previewButton.disabled=value;commit.disabled=value;
   };
   const invalidate=()=>{
    if(busy)return;
    clearSensitive(rows);rows=[];checks=[];done=false;finalMessage='';
    table.replaceChildren();commit.hidden=true;commit.style.display='none';
    info.textContent='ข้อมูลเปลี่ยนแปลง กรุณาตรวจสอบใหม่';
   };
   file.addEventListener('change',invalidate);
   paste.addEventListener('input',invalidate);
   mode.addEventListener('change',invalidate);
   sample.addEventListener('click',()=>{
    const blob=new Blob([template()],{type:'text/csv;charset=utf-8'});
    const uri=URL.createObjectURL(blob),link=elem('a');
    link.href=uri;link.download='RD_CONNECT_Personnel_Full_Import.csv';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(uri),1500);
   });
   schoolTemplate.addEventListener('click',()=>{
    // No uploaded personal data, IDs or passwords are included in the blank
    // downloadable template. The original .xls can also be uploaded as is.
    const cols=['username','password','id_national','titlename','name','surname',
     'ตำแหน่งROLE','position','person_type','SUBJECT ','MOBILE'];
    const blob=new Blob(['\uFEFF'+cols.join(',')+'\r\n'],{type:'text/csv;charset=utf-8'});
    const uri=URL.createObjectURL(blob),link=elem('a');
    link.href=uri;link.download='RD_CONNECT_Teacher_Original_Columns.csv';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(uri),1500);
   });
   const chunks=(input,n)=>Array.from({length:Math.ceil(input.length/n)},
    (_,i)=>input.slice(i*n,(i+1)*n));
   function draw(){
    table.replaceChildren();
    const wrapper=elem('div',undefined,'table-wrap');
    const grid=elem('table',undefined,'table');
    const head=elem('thead'),headRow=elem('tr');
    for(const label of ['แถว','Username','ชื่อบุคลากร','บทบาทบัญชี','ผลตรวจ']){
     headRow.append(elem('th',label));
    }
    head.append(headRow);
    const body=elem('tbody');
    for(const p of checks){
     const tr=elem('tr');
     for(const label of [p.source_row,p.username,p.display_name,
      p.role==='profile_only'?'ทะเบียนบุคลากร (ไม่สร้างบัญชี)':
       p.role==='affairs'?'ฝ่ายกิจการ':p.role==='teacher'?'ครู':p.role,
      p.message||statusText[p.status]||p.status])
      tr.append(elem('td',label===undefined?'':label));
     body.append(tr);
    }
    grid.append(head,body);wrapper.append(grid);table.append(wrapper);
    const states={ready:0,update:0,skipped:0,error:0,imported:0,updated:0};
    for(const c of checks)if(Object.hasOwn(states,c.status))states[c.status]++;
    info.textContent=done&&finalMessage?finalMessage:
     'ทั้งหมด '+checks.length+' • เพิ่ม '+states.ready+
     ' • อัปเดต '+states.update+' • ข้าม '+states.skipped+
     ' • บันทึกแล้ว '+(states.imported+states.updated)+' • ผิดพลาด '+states.error;
    commit.hidden=done||states.error>0||states.ready+states.update===0;
    commit.style.display=commit.hidden?'none':'inline-block';
   }
   newForm.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy)return;
    setBusy(true);clearSensitive(rows);
    rows=[];checks=[];done=false;finalMessage='';table.replaceChildren();
    commit.hidden=true;commit.style.display='none';
    info.textContent='กำลังตรวจรูปแบบไฟล์และ Username กับ MariaDB...';
    void (async()=>{
     const raw=file.files?.length?await readFile(file.files[0]):await pasted(paste.value);
     rows=readRows(raw);
     for(const batch of chunks(rows,50)){
      const response=await api('admin/personnel-import/preview',{
       method:'POST',body:JSON.stringify({mode:mode.value,people:batch})
      });
      if(!Array.isArray(response.items)||response.items.length!==batch.length)
       throw Error('เซิร์ฟเวอร์ตรวจสอบบุคลากรไม่ครบ');
      checks.push(...response.items);
      info.textContent='ตรวจสอบแล้ว '+checks.length+' / '+rows.length;
     }
     draw();
    })().catch(error=>{
     clearSensitive(rows);rows=[];checks=[];
     info.textContent='ตรวจสอบไม่สำเร็จ: '+String(error?.message||error);
    }).finally(()=>setBusy(false));
   });
   commit.addEventListener('click',()=>{
    if(busy||done||!rows.length||checks.some(x=>x.status==='error')||
      !checks.some(x=>['ready','update'].includes(x.status)))return;
    const create=checks.filter(x=>x.status==='ready').length,
     update=checks.filter(x=>x.status==='update').length;
    if(!window.confirm('ยืนยันนำเข้าบุคลากร?\nเพิ่มใหม่ '+create+
     ' • อัปเดต '+update+'\nไม่แก้รหัสผ่านและสิทธิ์ของบัญชีเดิม'))return;
    done=true;commit.hidden=true;commit.style.display='none';
    setBusy(true);
    void (async()=>{
     let processed=0,created=0,updated=0,skipped=0;
     try{
      for(const batch of chunks(rows,5)){
       const response=await api('admin/personnel-import/commit',{
        method:'POST',body:JSON.stringify({mode:mode.value,people:batch})
       });
       if(!response.ok||!Array.isArray(response.items)||response.items.length!==batch.length)
        throw Error('เซิร์ฟเวอร์ยืนยันผลบันทึกไม่ครบ');
       for(let i=0;i<batch.length;i++)checks[processed+i]=response.items[i];
       processed+=batch.length;
       created+=Number(response.created)||0;
       updated+=Number(response.updated)||0;
       skipped+=Number(response.skipped)||0;
       info.textContent='บันทึกแล้ว '+processed+' / '+rows.length+
        ' • เพิ่ม '+created+' • อัปเดต '+updated+' • ข้าม '+skipped;
      }
      finalMessage='นำเข้าสำเร็จ • เพิ่ม '+created+' • อัปเดต '+updated+
       ' • ข้าม '+skipped+' • ข้อมูลเดิมยังคงอยู่';
     }catch(error){
      finalMessage='หยุดหลังส่ง '+processed+' / '+rows.length+
       ' รายการ • '+String(error?.message||error)+
       ' • กรุณาตรวจบัญชีจริงก่อนนำเข้าซ้ำ (บางชุดอาจบันทึกสำเร็จ)';
     }finally{
      clearSensitive(rows);rows=[];draw();commit.hidden=true;
      commit.style.display='none';setBusy(false);
     }
    })();
   });
   form.dataset.rdPersonnelEnhanced='1';
  }catch(error){
   console.warn('RD_PERSONNEL_IMPORT_ADDON_SKIPPED',
    String(error?.message||'unavailable').slice(0,90));
  }finally{checking=false}
 }

 // Upgrade the EXISTING Add Account form rather than creating a parallel menu.
 // Capture phase suppresses the obsolete 4-field submit handler only for
 // the enhanced form. The original handler remains a fallback if this optional
 // script is missing, and login remains independently served.
 async function enhanceCreateAccount(form){
  if(form.dataset.rdFullPersonnelCreate)return;
  form.dataset.rdFullPersonnelCreate='1';
  const display=form.querySelector('#staffDisplay');
  const username=form.querySelector('#staffUsername');
  const role=form.querySelector('#staffRole');
  const password=form.querySelector('#staffPassword');
  if(!display||!username||!role||!password){
   delete form.dataset.rdFullPersonnelCreate;return;
  }
  const makeField=(labelText,field,hint='')=>{
   const wrapper=elem('div',undefined,'field');
   const label=elem('label',labelText);
   if(field.id)label.htmlFor=field.id;
   wrapper.append(label,field);
   if(hint)wrapper.append(elem('small',hint));
   return wrapper;
  };
  const input=(name,max,required=false)=>{
   const field=elem('input');
   field.type='text';field.name=name;field.id='rdNewPerson'+name;
   field.maxLength=max;field.required=required;
   field.autocomplete='off';
   return field;
  };
  const selector=(name,values,required=false)=>{
   const field=elem('select');field.name=name;field.id='rdNewPerson'+name;
   field.required=required;
   options(field,values);
   return field;
  };
  const identity=elem('div',undefined,'rd-personnel-identity stack');
  const title=input('title',30,true);
  const firstname=input('firstname',100,true);
  const lastname=input('lastname',100,true);
  const national=input('national_id',13,true);
  national.inputMode='numeric';national.pattern='[0-9]{13}';
  const personRole=selector('role',[
   ['3','ครู'],['4','เจ้าหน้าที่'],['5','ผู้บริหาร (เก็บทะเบียนได้ แต่เพิ่มบัญชีจากฟอร์มนี้ไม่ได้)'],
   ['0','บุคคลทั่วไป (เก็บทะเบียนได้ แต่เพิ่มบัญชีจากฟอร์มนี้ไม่ได้)']
  ],true);
  const position=selector('position',[
   ['','ยังไม่กำหนด'],['1','ผู้อำนวยการ'],['2','รองผู้อำนวยการ'],
   ['3','ครู'],['4','ปฏิบัติหน้าที่รองผู้อำนวยการ'],['5','ครูอัตราจ้าง'],
   ['6','เจ้าหน้าที่ธุรการ'],['7','เจ้าหน้าที่บุคคล'],['8','เจ้าหน้าที่พัสดุ'],
   ['9','เจ้าหน้าที่การเงิน'],['20','เจ้าหน้าที่สารบรรณกลุ่มงาน'],
   ['10','เจ้าหน้าที่แผนงาน'],['11','เจ้าหน้าที่ประกันคุณภาพ'],
   ['12','เจ้าหน้าที่กิจการนักเรียน'],['13','เจ้าหน้าที่วัดและประเมินผล'],
   ['14','เจ้าหน้าที่สารสนเทศ'],['15','เจ้าหน้าที่ดูแลช่วยเหลือนักเรียน'],
   ['16','เจ้าหน้าที่ดูแลสุขภาพนักเรียน'],['17','เจ้าหน้าที่เรียนรวม'],
   ['18','เจ้าหน้าที่กิจกรรมชุมนุม'],['19','เจ้าหน้าที่ห้องสมุด'],
   ['21','หัวหน้ากลุ่มงาน'],['22','เจ้าหน้าที่จัดทำเว็บไซต์'],
   ['23','เจ้าหน้าที่จัดการวิชาเพิ่มเติม'],['24','หัวหน้าระดับชั้น'],
   ['26','เจ้าหน้าที่ระบบผลการเรียนนักเรียน']
  ]);
  position.value='3';
  const personType=selector('person_type',[
   ['','ยังไม่กำหนด'],['1','ข้าราชการครู'],['2','ครูพิเศษ'],
   ['3','เจ้าหน้าที่'],['4','ลูกจ้างประจำ'],['5','ลูกจ้างชั่วคราว']
  ]);
  const subject=selector('subject',[
   ['','ยังไม่กำหนด'],['1','ภาษาไทย'],['2','คณิตศาสตร์'],
   ['3','วิทยาศาสตร์และเทคโนโลยี'],['4','สังคมศึกษา ศาสนาและวัฒนธรรม'],
   ['5','สุขศึกษาและพลศึกษา'],['6','ศิลปะ'],['7','การงานอาชีพ'],
   ['8','ภาษาต่างประเทศ'],['9','กิจกรรมพัฒนาผู้เรียน'],
   ['0','ฝ่ายบริหาร'],['10','อื่นๆ']
  ]);
  const mobile=input('mobile_no',10,false);
  mobile.inputMode='tel';mobile.pattern='0[0-9]{9}';
  identity.append(
   makeField('คำนำหน้า *',title),
   makeField('ชื่อ *',firstname),
   makeField('นามสกุล *',lastname),
   makeField('ทำงานในระดับ *',personRole),
   makeField('เลขบัตรประชาชน 13 หลัก *',national,
    'ใช้เพื่อจัดทำทะเบียนบุคลากร เก็บเข้ารหัสและไม่แสดงในรายชื่อ'),
   makeField('ตำแหน่ง/หน้าที่หลัก',position),
   makeField('ประเภทบุคคล',personType),
   makeField('ครูกลุ่มสาระ',subject),
   makeField('เบอร์มือถือ',mobile)
  );
  // Keep the original username and role controls; the role field here is
  // explicit LOGIN access, never inferred from position 24, management, etc.
  const intro=elem('p','ข้อมูลครูและบุคลากรตามทะเบียนโรงเรียน','muted');
  form.prepend(intro,identity);
  display.readOnly=true;
  const displayLabel=form.querySelector('label[for="staffDisplay"]');
  if(displayLabel)displayLabel.textContent='ชื่อที่แสดงในระบบ (สร้างจากคำนำหน้าและชื่อ–สกุล)';
  const roleLabel=form.querySelector('label[for="staffRole"]');
  if(roleLabel)roleLabel.textContent='สิทธิ์ใช้งาน RD CONNECT *';
  role.querySelector('option[value="teacher"]')?.replaceChildren(
   document.createTextNode('ครูผู้สอน'));
  role.querySelector('option[value="staff"]')?.replaceChildren(
   document.createTextNode('ฝ่ายกิจการนักเรียน (ครูที่ปรึกษา/หัวหน้าระดับได้)'));
  const roleHelp=elem('small',
   'สิทธิ์ใช้งานแยกจากตำแหน่งหลักและกลุ่มสาระ • สิทธิ์ Admin ไม่ถูกสร้างจากฟอร์มนี้',
   'muted');
  role.closest('.field')?.append(roleHelp);
  const check=elem('button','ตรวจสอบ Username ใช้งานได้หรือไม่','button secondary');
  check.type='button';
  const checkResult=elem('span','ยังไม่ได้ตรวจสอบ Username','muted');
  checkResult.setAttribute('role','status');
  const checkWrapper=elem('div',undefined,'row');
  checkWrapper.append(check,checkResult);
  username.closest('.field')?.append(checkWrapper);
  const warning=elem('p',
   'บุคคลทั่วไปและผู้บริหารสามารถเก็บข้อมูลในศูนย์นำเข้าบุคลากรได้ แต่ไม่ได้รับบัญชีผู้ดูแลระบบอัตโนมัติ • ตำแหน่งหัวหน้าระดับยังต้องกำหนดระดับชั้นในเมนูฝ่ายกิจการ',
   'muted');
  form.append(warning);
  const result=elem('p','', 'muted');
  result.setAttribute('role','status');
  result.dataset.rdPersonCreateStatus='1';
  form.append(result);
  const refresh=elem('button','โหลดรายชื่อบุคลากรล่าสุด','button secondary');
  refresh.type='button';refresh.hidden=true;
  refresh.addEventListener('click',()=>window.location.reload());
  form.append(refresh);
  const syncName=()=>{
   display.value=title.value.trim()+firstname.value.trim()+
    (lastname.value.trim()?' '+lastname.value.trim():'');
  };
  for(const field of [title,firstname,lastname])field.addEventListener('input',syncName);
  const syncPassword=()=>{
   password.minLength=role.value==='staff'?12:10;
   password.maxLength=128;
   const label=form.querySelector('#staffPasswordLabel');
   if(label)label.textContent='รหัสผ่านสำหรับบัญชีใหม่ (อย่างน้อย '+
    password.minLength+' ตัวอักษร)';
  };
  role.addEventListener('change',syncPassword);
  syncPassword();
  let busy=false;
  username.addEventListener('input',()=>{checkResult.textContent='Username เปลี่ยนแล้ว ยังไม่ได้ตรวจสอบ'});
  check.addEventListener('click',()=>{
   if(busy||!username.value.trim())return;
   if(!username.checkValidity()){username.reportValidity();return}
   const value=username.value.trim().toLowerCase();
   check.disabled=true;checkResult.textContent='กำลังตรวจสอบจากบัญชีจริง...';
   void api('admin/personnel-username?username='+encodeURIComponent(value))
    .then(data=>{
     if(username.value.trim().toLowerCase()!==value)return;
     checkResult.textContent=data.available?
      'ชื่อผู้ใช้นี้ยังว่าง สามารถใช้ได้':
      'Username นี้มีอยู่ในระบบแล้ว กรุณาเลือกชื่อใหม่';
    }).catch(e=>{checkResult.textContent='ตรวจสอบไม่สำเร็จ: '+e.message})
    .finally(()=>{if(check.isConnected)check.disabled=false});
  });
  form.addEventListener('submit',event=>{
   event.preventDefault();event.stopImmediatePropagation();
   if(busy)return;
   syncName();
   if(!form.reportValidity())return;
   if(!['3','4'].includes(personRole.value)){
    result.textContent='สร้างบัญชีได้เฉพาะครูหรือเจ้าหน้าที่ ส่วนบุคคลทั่วไปและผู้บริหารให้ใช้ศูนย์นำเข้าบุคลากร';
    return;
   }
   const loginRole=role.value==='staff'?'affairs':role.value==='teacher'?'teacher':null;
   if(!loginRole){result.textContent='สิทธิ์ระบบไม่ถูกต้อง';return}
   if(password.value.length<(loginRole==='teacher'?10:12)){
    result.textContent='รหัสผ่านต้องยาวอย่างน้อย '+
     (loginRole==='teacher'?10:12)+' ตัวอักษร';
    return;
   }
   const payload={
    title:title.value.trim(),firstname:firstname.value.trim(),
    lastname:lastname.value.trim(),username2:username.value.trim(),
    password:password.value,role:personRole.value,
    national_id:national.value.trim(),position:position.value,
    person_type:personType.value,subject:subject.value,
    mobile_no:mobile.value.trim(),login_role:loginRole
   };
   busy=true;
   const submit=form.querySelector('button[type="submit"]');
   if(submit)submit.disabled=true;
   check.disabled=true;
   result.textContent='กำลังตรวจสอบและบันทึกบัญชีลง MariaDB...';
   void api('admin/personnel-create',{
    method:'POST',body:JSON.stringify(payload)
   }).then(data=>{
    result.textContent='สร้างบัญชี '+data.username+
     ' สำเร็จ พร้อมบันทึกข้อมูลทะเบียนบุคลากร • กดโหลดรายชื่อบุคลากรล่าสุดเพื่อดูบัญชี';
    refresh.hidden=false;
    form.reset();syncName();syncPassword();
    checkResult.textContent='สร้างบัญชีแล้ว';
   }).catch(e=>{
    result.textContent='สร้างบัญชีไม่สำเร็จ: '+String(e.message||e)+
     ' • ยังไม่ยืนยันว่าบันทึกข้อมูลแล้ว หากการเชื่อมต่อขาดให้ตรวจ Username ก่อนกดใหม่';
   }).finally(()=>{
    payload.password='';payload.national_id='';
    busy=false;
    if(submit?.isConnected)submit.disabled=false;
    if(check.isConnected)check.disabled=false;
   });
  },true);
 }
 function inspect(){
  const form=app.querySelector('#personnelImportForm');
  if(form&&!form.dataset.rdPersonnelEnhanced&&!checking)void mount(form);
  const create=app.querySelector('#addUser');
  if(create&&!create.dataset.rdFullPersonnelCreate)void enhanceCreateAccount(create);
 }
 const observer=new MutationObserver(()=>{
  if(tick)return;tick=true;
  setTimeout(()=>{tick=false;inspect()},100);
 });
 observer.observe(app,{childList:true,subtree:true});
 inspect();
})();
