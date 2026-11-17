'use strict';
// Enhances existing RD CONNECT pages; never replaces the original login, tab
// system, account-creation form or personnel import format.
(()=>{
 const script=document.currentScript,app=document.querySelector('#app');
 if(!script||!app||typeof MutationObserver==='undefined')return;
 const base=new URL('./',script.src);
 const endpoints={me:'personnel/profile/me',
  admin:id=>'admin/personnel-profile/'+encodeURIComponent(id)};
 const choices={
  role:[['3','ครู'],['4','เจ้าหน้าที่'],['5','ผู้บริหาร'],['0','บุคคลทั่วไป']],
  position:[['','ยังไม่กำหนด'],['1','ผู้อำนวยการ'],['2','รองผู้อำนวยการ'],
   ['3','ครู'],['4','ปฏิบัติหน้าที่รองผู้อำนวยการ'],['5','ครูอัตราจ้าง'],
   ['6','เจ้าหน้าที่ธุรการ'],['7','เจ้าหน้าที่บุคคล'],['8','เจ้าหน้าที่พัสดุ'],
   ['9','เจ้าหน้าที่การเงิน'],['10','เจ้าหน้าที่แผนงาน'],
   ['11','เจ้าหน้าที่ประกันคุณภาพ'],['12','เจ้าหน้าที่กิจการนักเรียน'],
   ['13','เจ้าหน้าที่วัดและประเมินผล'],['14','เจ้าหน้าที่สารสนเทศ'],
   ['15','เจ้าหน้าที่ดูแลช่วยเหลือนักเรียน'],['16','เจ้าหน้าที่ดูแลสุขภาพนักเรียน'],
   ['17','เจ้าหน้าที่เรียนรวม'],['18','เจ้าหน้าที่กิจกรรมชุมนุม'],
   ['19','เจ้าหน้าที่ห้องสมุด'],['20','เจ้าหน้าที่สารบรรณกลุ่มงาน'],
   ['21','หัวหน้ากลุ่มงาน'],['22','เจ้าหน้าที่จัดทำเว็บไซต์'],
   ['23','เจ้าหน้าที่จัดการวิชาเพิ่มเติม'],['24','หัวหน้าระดับชั้น'],
   ['26','เจ้าหน้าที่ระบบผลการเรียนนักเรียน']],
  person_type:[['','ยังไม่กำหนด'],['1','ข้าราชการครู'],['2','ครูพิเศษ'],
   ['3','เจ้าหน้าที่'],['4','ลูกจ้างประจำ'],['5','ลูกจ้างชั่วคราว']],
  subject:[['','ยังไม่กำหนด'],['1','ภาษาไทย'],['2','คณิตศาสตร์'],
   ['3','วิทยาศาสตร์และเทคโนโลยี'],['4','สังคมศึกษา ศาสนาและวัฒนธรรม'],
   ['5','สุขศึกษาและพลศึกษา'],['6','ศิลปะ'],['7','การงานอาชีพ'],
   ['8','ภาษาต่างประเทศ'],['9','กิจกรรมพัฒนาผู้เรียน'],
   ['0','ฝ่ายบริหาร'],['10','อื่นๆ']],
 };
 const describe={
  incorrect_password:'รหัสผ่านปัจจุบันไม่ถูกต้อง',
  personnel_name_required:'กรุณาระบุคำนำหน้า ชื่อ และนามสกุล',
  personnel_username_exists:'Username นี้มีอยู่แล้ว กรุณาเลือกชื่ออื่น',
  personnel_profile_conflict:'ข้อมูลทะเบียนบุคลากรไม่สอดคล้อง กรุณาติดต่อผู้ดูแลระบบ',
  personnel_profile_changed_reload:'ข้อมูลบุคลากรถูกแก้ไขจากอีกหน้าจอแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึกอีกครั้ง',
  personnel_revision_required:'เวอร์ชันข้อมูลหมดอายุ กรุณาโหลดหน้าแก้ไขใหม่ก่อนบันทึก',
  personnel_password_minimum:'รหัสผ่านใหม่สั้นเกินไป (ครูอย่างน้อย 10 ตัว ฝ่ายกิจการอย่างน้อย 12 ตัว)',
  invalid_personnel_mobile:'เบอร์มือถือไม่ถูกต้อง (ต้องเป็นเลขไทยมือถือ 10 หลักขึ้นต้น 0)',
  invalid_personnel_national_id:'เลขบัตรประชาชนต้องมี 13 หลัก',
  personnel_profile_schema_install_required:'ยังไม่ได้ติดตั้งตาราง personnel_profiles',
  personnel_self_permission_denied:'ไม่สามารถแก้ไขสิทธิ์หรือสถานะบัญชีของตัวเองได้',
  personnel_position_admin_required:'ตำแหน่งเจ้าหน้าที่กิจการนักเรียนต้องเปลี่ยนโดยผู้ดูแลระบบ',
  personnel_source_role_admin_required:'การเปลี่ยนระดับงานเป็นผู้บริหารหรือบุคคลทั่วไปต้องทำโดยผู้ดูแลระบบ',
  csrf_required:'หมดเวลาการยืนยันตัวตน กรุณาเข้าสู่ระบบใหม่',
  login_required:'กรุณาเข้าสู่ระบบใหม่'
 };
 function node(tag,label,cls){
  const el=document.createElement(tag);
  if(label!==undefined&&label!==null)el.textContent=label;
  if(cls)el.className=cls;
  return el;
 }
 async function api(route,body){
  const url=new URL('api/'+route,base),opts={credentials:'same-origin',cache:'no-store'};
  if(body!==undefined){
   // The authenticated legacy bridge obtains CSRF from MariaDB's /api/me.
   // It intentionally strips caller-supplied CSRF before forwarding.
   opts.method='POST';
   opts.headers={'Content-Type':'application/json'};
   opts.body=JSON.stringify(body);
  }
  const reply=await fetch(url,opts),data=await reply.json().catch(()=>({}));
  if(!reply.ok||data.ok===false){
   const code=data.error_code||data.error||data.code||'request_failed';
   throw Error(describe[code]||String(code));
  }
  return data;
 }
 const fields=[
  ['title','คำนำหน้า',30,true],['firstname','ชื่อ',100,true],
  ['lastname','นามสกุล',100,true],['username2','Username',40,true],
  ['role','ทำงานในระดับ',null,true],
  ['national_id','เลขบัตรประชาชน (ปล่อยว่างหากไม่เปลี่ยน)',13,false],
  ['position','ตำแหน่ง/หน้าที่หลัก',null,false],
  ['person_type','ประเภทบุคคล',null,false],
  ['subject','ครูกลุ่มสาระ',null,false],['mobile_no','เบอร์มือถือ',10,false]
 ];
 function build(form,data,{admin=false}={}){
  // Every browser edit must carry the original backend revision, including
  // self-service forms. Never silently submit an unversioned old form.
  if(typeof data.revision!=='string'||!/^[a-f0-9]{64}$/.test(data.revision))
   throw Error('ไม่พบเวอร์ชันข้อมูล กรุณาโหลดหน้าแก้ไขใหม่');
  form.dataset.rdPersonnelRevision=data.revision;
  const grid=node('div',null,'rd-personnel-profile-grid');
  grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px';
  for(const [key,label,max,required] of fields){
   const wrapper=node('div',null,'field'),lab=node('label',label),
    el=choices[key]?node('select'):node('input');
   el.name=key;el.id='rdEditPerson'+key;lab.htmlFor=el.id;
   if(!choices[key]){
    el.type='text';el.maxLength=max;el.autocomplete='off';
    if(key==='username2')el.pattern='[a-z0-9._-]{3,40}';
    if(key==='national_id'){el.pattern='[0-9]{13}';el.inputMode='numeric';
     el.placeholder=data.national_id_last4?'บันทึกไว้แล้ว ••••'+data.national_id_last4:'กรอก 13 หลักหากต้องการเพิ่ม';}
    if(key==='mobile_no'){el.pattern='0[0-9]{9}';el.inputMode='tel';}
   }else for(const [value,label] of choices[key]){
    const opt=node('option',label);opt.value=value;el.append(opt);
   }
   el.required=required;el.value=String(data[key]||'');
   wrapper.append(lab,el);grid.append(wrapper);
  }
  // Work level is personnel metadata, not the account login role.
  // The Admin can set all four levels; self-service cannot claim/drop
  // executive or general classification, nor the affairs position 12.
  const canSetDuties=admin||data.login_role==='admin';
  const levelSelect=grid.querySelector('[name="role"]');
  if(levelSelect&&!canSetDuties){
   if(['0','5'].includes(String(data.role||''))){
    levelSelect.disabled=true;
    const current=node('input');current.type='hidden';current.name='role';
    current.value=String(data.role);grid.append(current);
   }else for(const code of ['0','5'])
    levelSelect.querySelector('option[value="'+code+'"]')?.setAttribute('disabled','');
   levelSelect.closest('.field')?.append(node('small',
    'เฉพาะผู้ดูแลระบบที่เปลี่ยนระดับงานเป็นผู้บริหารหรือบุคคลทั่วไปได้','muted'));
  }
  const positionSelect=grid.querySelector('[name="position"]');
  if(positionSelect){
   const detail=admin?
    'เลือกเจ้าหน้าที่กิจการนักเรียนเพื่อกำหนดสิทธิ์ฝ่ายกิจการ • หากเปลี่ยนจากตำแหน่งนี้ ระบบจะคืนสิทธิ์ครู':
    'ตำแหน่งเจ้าหน้าที่กิจการนักเรียนต้องให้ผู้ดูแลระบบเป็นผู้เปลี่ยน';
   positionSelect.closest('.field')?.append(node('small',detail,'muted'));
   if(!canSetDuties){
    if(String(data.position||'')==='12'){
     positionSelect.disabled=true;
     const hidden=node('input');hidden.type='hidden';hidden.name='position';
     hidden.value='12';grid.append(hidden);
    }else positionSelect.querySelector('option[value="12"]')?.setAttribute('disabled','');
   }
  }
  const pwdWrap=node('div',null,'field'),pwdLabel=node('label','รหัสผ่านใหม่ (ไม่แก้ไขให้เว้นว่าง)'),
   pwd=node('input');pwd.type='password';pwd.name='password';pwd.maxLength=128;
  pwd.autocomplete='new-password';pwd.id='rdEditPersonpassword';
  const defaultPosition=String(data.position||'');
  const syncPassword=()=>{
   pwd.minLength=positionSelect?.value==='12'||
    (data.login_role==='affairs'&&defaultPosition!=='12')?12:10;
  };
  syncPassword();
  pwdLabel.htmlFor=pwd.id;pwdWrap.append(pwdLabel,pwd);grid.append(pwdWrap);
  if(admin)positionSelect?.addEventListener('change',syncPassword);
  if(!admin){
   const w=node('div',null,'field'),lab=node('label','รหัสผ่านปัจจุบัน (เมื่อเปลี่ยน Username / เลขบัตร / รหัสผ่าน)'),
    pwd=node('input');pwd.type='password';pwd.name='current_password';
   pwd.autocomplete='current-password';pwd.id='rdEditPersoncurrent_password';
   lab.htmlFor=pwd.id;w.append(lab,pwd);grid.append(w);
  }
  form.append(grid);
  const hint=node('p','เว้นช่องเลขบัตรหรือรหัสผ่านให้ว่างเพื่อเก็บค่าเดิม • เลขบัตรไม่แสดงเต็มหลังบันทึก • เปลี่ยนรหัสผ่าน/สิทธิ์ต้องเข้าสู่ระบบใหม่','muted');
  form.append(hint);
  return grid;
 }
 function payload(form,{admin=false}={}){
  const data=Object.fromEntries(new FormData(form));
  for(const [key] of fields)if(!Object.hasOwn(data,key))data[key]='';
  data.password=String(data.password||'');
  data.national_id=String(data.national_id||'').trim();
  data.username2=String(data.username2||'').trim().toLowerCase();
  data.revision=String(form.dataset.rdPersonnelRevision||'');
  // Existing legacy Admin form has a computed display_name; the new API
  // derives it from the three name fields and does not accept duplicates.
  delete data.display_name;delete data.student_affairs;delete data.login_role;
  if(!admin){delete data.login_role;delete data.active;}
  else data.active=String(data.active??'1');
  if(!data.current_password)delete data.current_password;
  return data;
 }
 let editingId=null,working=false,adminLoading=false;
 // Capture the user ID before the original Admin settings page rerenders.
 app.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-edit-user]');
  if(target)editingId=target.dataset.editUser;
 },true);
 async function enhanceAdmin(form){
  if(!editingId||form.dataset.rdProfileEdit)return;
  form.dataset.rdProfileEdit='loading';
  const submit=form.querySelector('button[type="submit"]');
  if(submit)submit.disabled=true;
  form.addEventListener('submit',event=>{
   event.preventDefault();event.stopImmediatePropagation();
   if(form.dataset.rdProfileEdit!=='ready'||working||!form.reportValidity())return;
   const body=payload(form,{admin:true});
   if(body.active==='0'&&!window.confirm('ยืนยันระงับบัญชีและยกเลิก Session ทุกอุปกรณ์?'))return;
   working=true;if(submit)submit.disabled=true;
   const feedback=form.querySelector('[data-rd-profile-feedback]');
   if(feedback)feedback.textContent='กำลังบันทึกการเปลี่ยนแปลง...';
   void api(endpoints.admin(editingId),body).then(async x=>{
    if(feedback)feedback.textContent='บันทึกสำเร็จ • กำลังปรับปรุงรายชื่อบนหน้านี้...';
    if(x.relogin)window.alert('บันทึกสำเร็จ • สิทธิ์/รหัสผ่าน/สถานะเปลี่ยนแล้ว ผู้ใช้นี้ต้องเข้าสู่ระบบใหม่');
    // The Admin People module owns its current subtab/editor. Ask it to
    // refetch accounts without refreshing the whole web app.
    const event=new CustomEvent('rd:personnel-profile-saved',{
     cancelable:true,detail:{accountId:editingId}
    });
    const handled=!document.dispatchEvent(event);
    if(!handled){
     // Compatible with a server that has not installed the view adapter yet:
     // keep this form open and refresh its optimistic revision in place.
     try{
      const current=await api(endpoints.admin(editingId));
      if(form.isConnected)form.dataset.rdPersonnelRevision=current.revision;
     }catch{}
     if(feedback)feedback.textContent='บันทึกสำเร็จ • เปิดหน้าเดิมไว้แล้ว กรุณากดเปิดรายชื่อใหม่เพื่อดูสิทธิ์ล่าสุด';
    }
   }).catch(e=>{if(feedback)feedback.textContent='บันทึกไม่ได้: '+e.message})
    .finally(()=>{working=false;if(submit?.isConnected)submit.disabled=false});
  },true);
  try{
   const data=await api(endpoints.admin(editingId));
   if(!form.isConnected)return;
   const name=form.querySelector('[name="display_name"]');
   if(name){name.value=data.display_name;name.readOnly=true;
    name.closest('.field')?.append(node('small','ชื่อที่แสดงจะสร้างจากคำนำหน้า ชื่อ และนามสกุล'));}
   const active=form.querySelector('[name="active"]');
   if(active)active.value=data.active?'1':'0';
   // Existing checkbox is superseded by the explicit role selector.
   form.querySelector('.rd-affairs-permission')?.remove();
   const grid=build(form,data,{admin:true});
   form.insertBefore(grid,form.querySelector('.rd-settings-actions'));
   const updateName=()=>{
    const value=String(grid.querySelector('[name="title"]')?.value||'').trim()+
     String(grid.querySelector('[name="firstname"]')?.value||'').trim()+
     ' '+String(grid.querySelector('[name="lastname"]')?.value||'').trim();
    if(name)name.value=value.trim();
   };
   for(const key of ['title','firstname','lastname'])
    grid.querySelector('[name="'+key+'"]')?.addEventListener('input',updateName);
   const status=node('p','แก้ไขข้อมูลได้ครบเหมือนหน้าเพิ่มบัญชีใหม่','muted');
   status.dataset.rdProfileFeedback='1';form.append(status);
   form.dataset.rdProfileEdit='ready';
  }catch(error){
   if(!form.isConnected)return;
   form.dataset.rdProfileEdit='failed';
   const status=node('p','โหลดทะเบียนบุคลากรไม่ได้: '+error.message,'warn');
   form.append(status);
  }finally{if(submit?.isConnected)submit.disabled=form.dataset.rdProfileEdit!=='ready';}
 }
 function selfModal(){
  const dialog=node('dialog',null,'rd-personnel-self-dialog');
  dialog.style.cssText='width:min(94vw,760px);max-height:90vh;overflow:auto;padding:22px;border:1px solid #b8cfc3;border-radius:16px;box-shadow:0 12px 60px #0004';
  const title=node('h3','แก้ไขข้อมูลส่วนตัวครูและบุคลากร');
  const subtitle=node('p','ข้อมูลที่แก้ไขจะบันทึกลงทะเบียนบุคลากรของคุณโดยตรง','muted');
  const form=node('form');form.className='stack';
  const feedback=node('p','กำลังโหลดข้อมูล...','muted');feedback.setAttribute('role','status');
  const buttons=node('div',null,'row');
  const save=node('button','บันทึกข้อมูล','button');save.type='submit';
  const close=node('button','ยกเลิก','button secondary');close.type='button';
  close.addEventListener('click',()=>dialog.close());
  buttons.append(save,close);
  form.append(buttons,feedback);dialog.append(title,subtitle,form);
  return {dialog,form,feedback,save,buttons};
 }
 async function openSelf(){
  if(document.querySelector('.rd-personnel-self-dialog'))return;
  const {dialog,form,feedback,save,buttons}=selfModal();
  app.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();save.disabled=true;
  try{
   const data=await api(endpoints.me);
   if(!dialog.isConnected)return;
   build(form,data);
   // Put the action buttons after the fields.
   form.append(buttons,feedback);
   feedback.textContent='รหัสผ่านเดิมจำเป็นเฉพาะเมื่อเปลี่ยน Username เลขบัตร หรือรหัสผ่าน';
   save.disabled=false;
   form.addEventListener('submit',event=>{
    event.preventDefault();
    if(working||!form.reportValidity())return;
    const body=payload(form);
    working=true;save.disabled=true;feedback.textContent='กำลังบันทึกข้อมูลส่วนตัว...';
    void api(endpoints.me,body).then(async reply=>{
     if(reply.relogin){
      feedback.textContent='บันทึกสำเร็จ กรุณาเข้าสู่ระบบใหม่';
      window.location.assign('./?login=staff');
     }else{
      feedback.textContent='บันทึกข้อมูลส่วนตัวสำเร็จ • คุณยังอยู่หน้าเดิม';
      try{
       const current=await api(endpoints.me);
       if(form.isConnected)form.dataset.rdPersonnelRevision=current.revision;
      }catch{
       feedback.textContent='บันทึกสำเร็จ แต่ยังโหลดข้อมูลล่าสุดไม่ได้ • ปิดและเปิดหน้าข้อมูลส่วนตัวใหม่ก่อนบันทึกอีกครั้ง';
       form.dataset.rdPersonnelRevision='';
      }
     }
    }).catch(error=>{feedback.textContent='บันทึกไม่ได้: '+error.message})
     .finally(()=>{working=false;if(save.isConnected)save.disabled=!form.dataset.rdPersonnelRevision});
   });
  }catch(error){feedback.textContent='โหลดข้อมูลส่วนตัวไม่ได้: '+error.message;}
 }
 function inspect(){
  const header=app.querySelector('.top .user');
  if(header&&!header.querySelector('[data-rd-personnel-self]')){
   const button=node('button','✎ ข้อมูลส่วนตัว','button ghost');
   button.type='button';button.dataset.rdPersonnelSelf='1';
   button.addEventListener('click',()=>void openSelf());
   header.insertBefore(button,header.querySelector('#logout'));
  }
  const mobile=app.querySelector('.rd-mobile-header-actions');
  if(mobile&&!mobile.querySelector('[data-rd-personnel-mobile]')){
   const button=node('button','✎',null);
   button.type='button';button.dataset.rdPersonnelMobile='1';
   button.setAttribute('aria-label','แก้ไขข้อมูลส่วนตัว');
   button.title='แก้ไขข้อมูลส่วนตัว';
   button.addEventListener('click',()=>void openSelf());
   mobile.insertBefore(button,mobile.querySelector('#rdHeaderMenu'));
  }
  const edit=app.querySelector('#adminPersonnelEdit');
  if(edit&&!edit.dataset.rdProfileEdit&&editingId)void enhanceAdmin(edit);
 }
 let tick=false;
 const observer=new MutationObserver(()=>{
  if(tick)return;tick=true;
  setTimeout(()=>{tick=false;inspect()},80);
 });
 observer.observe(app,{childList:true,subtree:true});
 inspect();
})();
