'use strict';
// ONE personnel-import format in the existing Admin Import Center:
// original school Excel 97–2003 (.xls), Sheet1 + คำแนะนำ.
// School student/adviser importers and the separate manual Add Account form
// are intentionally not changed by this importer.
(()=>{
 const script=document.currentScript,app=document.querySelector('#app');
 if(!script||!app||typeof MutationObserver==='undefined')return;
 const base=new URL('./',script.src),url=route=>new URL('api/'+route,base);
 const HEADERS=['username','password','id_national','titlename','name',
  'surname','ตำแหน่งrole','position','person_type','subject','mobile'];
 const MAP=['username2','password','national_id','title','firstname',
  'lastname','role','position','person_type','subject','mobile_no'];
 let checking=false,tick=false;
 const elem=(tag,text,css)=>{
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=String(text);
  if(css)n.className=css;
  return n;
 };
 function options(node,pairs){
  for(const [value,label] of pairs){
   const opt=elem('option',label);opt.value=value;node.append(opt);
  }
 }
 async function api(route,options={}){
  const response=await fetch(url(route),{
   credentials:'same-origin',cache:'no-store',...options,
   headers:{'Content-Type':'application/json',...(options.headers||{})}
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok===false){
   const code=result.error_code||result.error||'HTTP '+response.status;
   const messages={
    personnel_profile_schema_install_required:'ไม่พบตารางทะเบียนบุคลากร กรุณาติดตั้ง db/010_personnel_profiles_live.sql ก่อน',
    personnel_import_conflict:'ข้อมูลบัญชีเปลี่ยนแปลง กรุณาตรวจสอบ Username อีกครั้ง',
    personnel_import_write_disabled:'เซิร์ฟเวอร์ยังไม่อนุญาตการนำเข้าบุคลากร',
    admin_required:'บัญชีนี้ไม่มีสิทธิ์นำเข้าบุคลากร'
   };
   throw Error(messages[code]||String(code));
  }
  return result;
 }
 function toRow(record,idx){
  const values=MAP.map((field,i)=>String(record[i]??'').trim());
  const source_row=Number(record.source_row)||idx+2;
  const obj={source_row};
  MAP.forEach((field,i)=>{obj[field]=values[i]});
  obj.username2=obj.username2.toLowerCase();
  return obj;
 }
 function parseRows(raw){
  if(!Array.isArray(raw)||!raw.length)throw Error('ไฟล์ไม่มีหัวตาราง');
  const header=raw[0].map(v=>String(v??'').replace(/^\uFEFF/,'').trim().toLowerCase());
  if(header.join(',')!==HEADERS.join(','))
   throw Error('ไฟล์ไม่ตรงกับแบบฟอร์ม teacher.xls ของโรงเรียน (11 คอลัมน์) กรุณาดาวน์โหลดแบบฟอร์มเดียวในหน้านี้');
  if(raw.length<2)throw Error('ไฟล์ยังไม่มีข้อมูลบุคลากรใน Sheet1');
  if(raw.length>5001)throw Error('นำเข้าได้ไม่เกิน 5,000 รายชื่อในไฟล์เดียว');
  const seenUser=new Set(),seenId=new Set(),valid=[],errors=[];
  for(let i=1;i<raw.length;i++){
   const input=raw[i],row=toRow(input,i);
   if(input.length!==11){
    errors.push({source_row:row.source_row,username:row.username2,
     status:'error',message:'คอลัมน์ข้อมูลไม่ครบ 11 ช่อง'});continue;
   }
   const national=row.national_id;
   const username=row.username2;
   let reason='';
   if(!/^[a-z0-9._-]{3,40}$/.test(username))reason='Username ต้องเป็นภาษาอังกฤษ/ตัวเลข 3–40 ตัว';
   else if(seenUser.has(username))reason='Username ซ้ำภายในไฟล์';
   else if(national&&!/^\d{13}$/.test(national))
    reason='เลขบัตรประชาชนต้องมี 13 หลัก ตั้งเซลล์เป็น Text เพื่อรักษาศูนย์นำหน้า';
   else if(national&&seenId.has(national))reason='เลขบัตรประชาชนซ้ำภายในไฟล์';
   else if(!row.title||!row.firstname||!row.lastname)reason='กรุณากรอกคำนำหน้า ชื่อ และนามสกุล';
   else if(!['0','3','4','5'].includes(row.role))
    reason='รหัส ROLE นี้ไม่ใช่บุคลากรที่นำเข้าได้ (1,2,6 ใช้ระบบอื่น)';
   else if(row.password&&/^\d{13}$/.test(row.password))
    reason='ห้ามใช้เลขบัตรประชาชนเป็นรหัสผ่าน';
   if(reason)errors.push({source_row:row.source_row,username,status:'error',message:reason});
   else valid.push(row);
   seenUser.add(username);
   if(national)seenId.add(national);
  }
  return {valid,errors};
 }
 const blocks=(rows,size)=>Array.from({length:Math.ceil(rows.length/size)},
  (_,i)=>rows.slice(i*size,(i+1)*size));
 function clearSecrets(items){
  for(const item of items){item.password='';item.national_id=''}
 }
 function renderResults(where,items){
  where.replaceChildren();
  const wrapper=elem('div',undefined,'table-wrap'),
   table=elem('table',undefined,'table'),thead=elem('thead'),
   tr=elem('tr'),tbody=elem('tbody');
  for(const title of ['แถว','Username','ชื่อบุคลากร','ประเภท','ผลตรวจ/การบันทึก'])
   tr.append(elem('th',title));
  thead.append(tr);
  for(const item of [...items].sort((x,y)=>x.source_row-y.source_row)){
   const row=elem('tr');
   const role=item.role==='teacher'?'ครู':item.role==='affairs'?'ฝ่ายกิจการ':
    item.role==='profile_only'?'ทะเบียนบุคลากร':item.role||'—';
   for(const text of [item.source_row,item.username,item.display_name||'—',
    role,item.message||item.status||'—'])
    row.append(elem('td',text));
   tbody.append(row);
  }
  table.append(thead,tbody);wrapper.append(table);where.append(wrapper);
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
   const header=elem('h3','นำเข้าบุคลากร — รูปแบบโรงเรียน (.xls)');
   const intro=elem('p','ใช้ไฟล์ Excel 97–2003 (.xls) รูปแบบเดียวกับ teacher.xls • 11 คอลัมน์ • Sheet1 เป็นรายชื่อ และชีต คำแนะนำ เป็นคู่มือ','muted');
   const button=elem('button','ดาวน์โหลดแบบฟอร์ม .xls พร้อมชีตคำแนะนำ','button secondary');
   button.type='button';
   const label=elem('label','เลือกไฟล์บุคลากร .xls');
   const input=elem('input');input.type='file';input.name='file';
   input.accept='.xls,application/vnd.ms-excel';input.required=true;
   label.append(input);
   const notice=elem('p','นำเข้าซ้ำ: ใช้ Username จับคู่ • อัปเดตข้อมูลทะเบียน/ชื่อ แต่คงรหัสผ่านและสิทธิ์ของบัญชีเดิม • รายการที่ผิดพลาดจะข้ามพร้อมแจ้งเลขแถว','muted');
   const formNew=elem('form',undefined,'stack');formNew.id='personnelImportForm';
   formNew.dataset.rdPersonnelEnhanced='1';
   const preflight=elem('button','1. ตรวจสอบรายชื่อในไฟล์','button full');
   preflight.type='submit';formNew.append(label,preflight);
   const info=elem('p','ยังไม่ได้เลือกไฟล์','muted');
   info.setAttribute('role','status');
   const output=elem('div');
   const commit=elem('button','2. ยืนยันนำเข้าเฉพาะรายการที่ผ่าน','button full');
   commit.type='button';commit.hidden=true;commit.style.display='none';
   const caution=elem('p','ข้อมูลเลขบัตรประชาชนและรหัสผ่านเป็นความลับ • ไม่ควรส่งไฟล์ให้บุคคลภายนอก • ต้องตรวจสอบก่อนกดยืนยัน','muted');
   section.replaceChildren(header,intro,button,formNew,notice,info,output,commit,caution);
   let people=[],checks=[],busy=false,done=false,errorCount=0;
   function busyState(value){
    busy=value;input.disabled=value;preflight.disabled=value;
    commit.disabled=value;button.disabled=value;
   }
   function reset(){
    clearSecrets(people);people=[];checks=[];done=false;errorCount=0;
    output.replaceChildren();commit.hidden=true;commit.style.display='none';
    if(!busy)info.textContent='เลือกไฟล์แล้ว กดตรวจสอบก่อนบันทึก';
   }
   input.addEventListener('change',reset);
   button.addEventListener('click',()=>{
    if(busy)return;
    button.disabled=true;
    void (async()=>{
     const module=await import('./personnel-template-xls.js');
     const bytes=module.createPersonnelXlsTemplate();
     const blob=new Blob([bytes],{type:'application/vnd.ms-excel'});
     const uri=URL.createObjectURL(blob),link=elem('a');
     link.href=uri;link.download='RD_CONNECT_Teacher_Import.xls';
     document.body.append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(uri),1500);
    })().catch(e=>{info.textContent='ดาวน์โหลดแบบฟอร์มไม่ได้: '+String(e.message||e)})
    .finally(()=>{if(button.isConnected)button.disabled=false});
   });
   formNew.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy||!input.files?.length)return;
    const file=input.files[0];
    reset();busyState(true);
    info.textContent='กำลังอ่าน Excel และตรวจข้อมูลกับฐานข้อมูล...';
    void (async()=>{
     if(!/\.xls$/i.test(file.name)||file.size>8_000_000)
      throw Error('กรุณาเลือกไฟล์ Excel .xls ของโรงเรียน ขนาดไม่เกิน 8 MB');
     const reader=await import('./personnel-xls-reader.js');
     const raw=await reader.readXlsRows(file);
     const parsed=parseRows(raw);
     people=parsed.valid;
     checks=parsed.errors;
     errorCount=checks.length;
     for(const batch of blocks(people,50)){
      const result=await api('admin/personnel-import/preview',{
       method:'POST',body:JSON.stringify({mode:'update',people:batch})
      });
      if(!Array.isArray(result.items)||result.items.length!==batch.length)
       throw Error('เซิร์ฟเวอร์ส่งผลตรวจไม่ครบ');
      checks.push(...result.items);
      info.textContent='ตรวจสอบแล้ว '+checks.length+' / '+(people.length+errorCount);
     }
     renderResults(output,checks);
     const ready=checks.filter(x=>['ready','update'].includes(x.status)).length,
      errors=checks.filter(x=>x.status==='error').length,
      skipped=checks.filter(x=>x.status==='skipped').length;
     info.textContent='รวม '+checks.length+' รายการ • พร้อมเพิ่ม/อัปเดต '+ready+
      ' • ข้าม '+skipped+' • พบข้อผิดพลาด '+errors;
     commit.hidden=ready===0;commit.style.display=commit.hidden?'none':'inline-block';
    })().catch(e=>{
     clearSecrets(people);people=[];checks=[];
     info.textContent='ตรวจไฟล์ไม่ได้: '+String(e.message||e);
    }).finally(()=>busyState(false));
   });
   commit.addEventListener('click',()=>{
    if(busy||done)return;
    const accepted=new Set(checks.filter(x=>['ready','update'].includes(x.status))
     .map(x=>Number(x.source_row)));
    const queued=people.filter(x=>accepted.has(Number(x.source_row)));
    if(!queued.length)return;
    if(!window.confirm('ยืนยันนำเข้า '+queued.length+
      ' คน?\nระบบจะไม่เปลี่ยนรหัสผ่านและสิทธิ์ของบัญชีเดิม'))return;
    done=true;busyState(true);commit.hidden=true;commit.style.display='none';
    void (async()=>{
     let completed=0,created=0,updated=0,skipped=0,failed=false;
     try{
      for(const batch of blocks(queued,5)){
       const result=await api('admin/personnel-import/commit',{
        method:'POST',body:JSON.stringify({mode:'update',people:batch})
       });
       if(!Array.isArray(result.items)||result.items.length!==batch.length)
        throw Error('ผลบันทึกจากเซิร์ฟเวอร์ไม่ครบ');
       completed+=batch.length;
       created+=Number(result.created)||0;
       updated+=Number(result.updated)||0;
       skipped+=Number(result.skipped)||0;
       for(const item of result.items){
        const i=checks.findIndex(x=>Number(x.source_row)===Number(item.source_row));
        if(i>=0)checks[i]=item;
       }
       info.textContent='บันทึกแล้ว '+completed+' / '+queued.length;
      }
      info.textContent='บันทึกเสร็จ • เพิ่ม '+created+
       ' • อัปเดต '+updated+' • ข้าม '+skipped+
       ' • แถวผิดพลาดข้ามตามผลตรวจ '+errorCount;
     }catch(e){
      failed=true;
      info.textContent='บันทึกแล้ว '+completed+' / '+queued.length+
       ' ก่อนหยุด: '+String(e.message||e)+
       ' • ตรวจข้อมูลจริงก่อนนำเข้าซ้ำ';
     }finally{
      clearSecrets(people);people=[];input.value='';
      renderResults(output,checks);
      commit.hidden=true;commit.style.display='none';busyState(false);
     }
    })();
   });
   form.dataset.rdPersonnelEnhanced='1';
  }catch(e){
   console.warn('RD_PERSONNEL_IMPORT_LOAD_SKIPPED',
    String(e.message||e).slice(0,70));
  }finally{checking=false}
 }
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
