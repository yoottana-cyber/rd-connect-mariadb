'use strict';
// Enhances live-served original portal account pages without modifying RAR.
(()=>{
 const script=document.currentScript,app=document.querySelector('#app');
 if(!script||!app||typeof MutationObserver==='undefined')return;
 const base=new URL('./',script.src);
 const errors={
  portal_username_exists:'Username นี้ถูกใช้แล้ว',incorrect_password:'รหัสผ่านปัจจุบันไม่ถูกต้อง',
  invalid_portal_username:'Username ต้องมี 3–80 ตัว (ภาษาอังกฤษ ตัวเลข จุด ขีด และขีดล่าง)',
  invalid_portal_password:'รหัสผ่านใหม่อย่างน้อย 8 ตัว และห้ามใช้เลขบัตรประชาชน 13 หลัก',
  invalid_portal_profile_request:'ข้อมูลที่แก้ไขไม่ถูกต้อง',
  student_name_from_school_roster:'ชื่อนักเรียนต้องแก้ในทะเบียนนักเรียน',
  student_roster_profile_readonly:'นักเรียนแก้ข้อมูลส่วนตัวผ่านทะเบียนโรงเรียน ส่วนรหัสผ่านเปลี่ยนที่หน้าบัญชี',
  csrf_required:'กรุณาเข้าสู่ระบบใหม่',
  admin_required:'ต้องใช้บัญชีผู้ดูแลระบบ',
  login_required:'กรุณาเข้าสู่ระบบอีกครั้ง'
 };
 const el=(tag,cls)=>{const v=document.createElement(tag);if(cls)v.className=cls;return v};
 const appendText=(target,text)=>{target.textContent=String(text??'');return target};
 async function api(route,body){
  const request={credentials:'same-origin',cache:'no-store'};
  if(body!==undefined){
   request.method='POST';request.headers={'Content-Type':'application/json'};
   request.body=JSON.stringify(body);
  }
  const response=await fetch(new URL('api/'+route,base),request);
  const value=await response.json().catch(()=>({}));
  if(!response.ok){
   const code=value.error_code||value.code||value.error||'request_failed';
   throw Error(errors[code]||String(code));
  }
  return value;
 }
 function field(form,key,label,value='',opts={}){
  const box=el('div','field'),name=appendText(el('label'),label),
   input=el(opts.select?'select':'input');
  input.name=key;input.id='rdPortalEdit'+key;
  name.htmlFor=input.id;
  if(opts.select){
   for(const [code,title] of opts.select){
    const opt=appendText(el('option'),title);opt.value=code;input.append(opt);
   }
  }else{
   input.type=opts.password?'password':'text';
   input.maxLength=opts.password?128:(opts.max||180);
   input.autocomplete=opts.password?'new-password':'off';
   if(key==='username'){input.pattern='[a-z0-9._-]{3,80}';input.maxLength=80}
   if(opts.password)input.minLength=8;
  }
  input.value=String(value??'');input.required=Boolean(opts.required);
  input.readOnly=Boolean(opts.readonly);box.append(name,input);form.append(box);
  return input;
 }
 let loading=false;
 async function editor({admin=false,id=null}={}){
  if(loading||document.querySelector('[data-rd-portal-editor]'))return;
  loading=true;
  let dialog;
  try{
   const url=admin?'admin/portal/accounts/'+encodeURIComponent(id)+'/edit':
    'portal/profile/me';
   const data=await api(url);
   dialog=el('dialog','rd-portal-account-editor');
   dialog.dataset.rdPortalEditor='1';
   dialog.style.cssText='width:min(96vw,660px);max-height:90vh;overflow:auto;padding:22px;border:1px solid #cad8d1;border-radius:16px';
   const title=appendText(el('h3'),admin?'แก้ไขบัญชีนักเรียน / ผู้ปกครอง':'แก้ไขข้อมูลบัญชีส่วนตัว');
   const tip=appendText(el('p','muted'),data.role==='student'?
    'ชื่อและเลขประจำตัวนักเรียนอ้างอิงทะเบียนโรงเรียน ห้ามเปลี่ยนความสัมพันธ์จากหน้านี้':
    'แก้ไขข้อมูลบัญชีโดยไม่เปลี่ยนความสัมพันธ์นักเรียนกับผู้ปกครอง');
   const form=el('form','stack');
   const username=field(form,'username','Username',data.username,{
    readonly:!admin&&data.role==='student',required:true});
   const display=field(form,'display_name','ชื่อที่แสดง',data.role==='student'?
    data.student_full_name||data.display_name:data.display_name,{
    readonly:data.role==='student',required:true});
   if(data.role==='student')appendText(form.appendChild(el('p','muted')),
    'หากต้องการแก้ชื่อ–นามสกุลนักเรียน ให้ผู้ดูแลแก้ที่ทะเบียนนักเรียน');
   let active=null,pass=null,current=null;
   if(admin){
    active=field(form,'active','สถานะบัญชี',data.active?'1':'0',{
     select:[['1','ใช้งาน'],['0','ระงับ']]});
    pass=field(form,'password','รหัสผ่านใหม่ (เว้นว่างหากไม่เปลี่ยน)','',{password:true});
    pass.required=false;
   }else if(data.role==='guardian'){
    current=field(form,'current_password','รหัสผ่านปัจจุบัน (เมื่อเปลี่ยน Username)','',
     {password:true});
    current.required=false;
   }else appendText(form.appendChild(el('p','muted')),
    'นักเรียนเปลี่ยนรหัสผ่านได้ที่เมนูความปลอดภัยบัญชีด้านล่าง');
   const result=el('p','muted');result.setAttribute('role','status');
   const controls=el('div','row');
   const save=appendText(el('button','button'), 'บันทึก');save.type='submit';
   const cancel=appendText(el('button','button secondary'),'ปิด');cancel.type='button';
   controls.append(save,cancel);form.append(controls,result);
   dialog.append(title,tip,form);app.append(dialog);
   cancel.addEventListener('click',()=>dialog.close());
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});
   dialog.showModal();
   form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!form.reportValidity()||save.disabled)return;
    const body={};
    if(admin){
     body.username=username.value.trim().toLowerCase();
     if(data.role==='guardian')body.display_name=display.value.trim();
     body.active=active.value==='1'?1:0;
     if(pass.value)body.password=pass.value;
    }else if(data.role==='guardian'){
     body.username=username.value.trim().toLowerCase();
     body.display_name=display.value.trim();
     if(body.username!==data.username){
      if(!current.value){result.textContent='กรุณากรอกรหัสผ่านปัจจุบันก่อนเปลี่ยน Username';return}
      body.current_password=current.value;
     }
    }else{result.textContent='ข้อมูลนักเรียนต้องแก้ผ่านทะเบียนโรงเรียน';return}
    if(admin&&body.active===0&&!window.confirm('ระงับบัญชีนี้และยกเลิกการเข้าสู่ระบบทุกอุปกรณ์?'))return;
    save.disabled=true;result.textContent='กำลังบันทึกข้อมูล...';
    try{
     const response=await api(url,body);
     result.textContent='บันทึกข้อมูลสำเร็จ';
     if(response.relogin&&!admin){
      window.location.assign('./?login=guardian');
     }else window.location.reload();
    }catch(error){result.textContent='บันทึกไม่ได้: '+error.message}
    finally{if(save.isConnected)save.disabled=false}
   });
  }catch(error){
   if(dialog?.isConnected)dialog.remove();
   window.alert('เปิดฟอร์มแก้ไขบัญชีไม่ได้: '+error.message);
  }finally{loading=false}
 }
 // Existing Admin list is generated by portal-admin.js: insert one edit action
 // alongside the reset/status buttons and keep the original event listeners.
 app.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-rd-edit-portal]');
  if(button){event.preventDefault();void editor({admin:true,id:button.dataset.rdEditPortal})}
 });
 function inspect(){
  for(const reset of app.querySelectorAll('[data-reset-portal]')){
   const parent=reset.parentElement,id=reset.dataset.resetPortal;
   if(!parent||!/^\d+$/.test(id)||parent.querySelector('[data-rd-edit-portal]'))continue;
   const button=appendText(el('button','button secondary'),'แก้ไข');
   button.type='button';button.dataset.rdEditPortal=id;
   parent.insertBefore(button,reset);
  }
  const account=app.querySelector('[data-portal-panel="account"]');
  const role=account?.closest('.rd-portal-mobile')?.dataset.role;
  if(account&&['student','guardian'].includes(role)&&
     !account.querySelector('[data-rd-self-portal-profile]')){
   const panel=el('section','rd-portal-card');
   panel.dataset.rdSelfPortalProfile='1';
   panel.append(appendText(el('h2'),'ข้อมูลบัญชีส่วนตัว'));
   const desc=appendText(el('p','muted'),role==='student'?
    'บัญชีนักเรียนใช้ข้อมูลชื่อจากทะเบียนโรงเรียน':
    'ผู้ปกครองสามารถแก้ชื่อที่แสดงและ Username ของตัวเองได้');
   panel.append(desc);
   const button=appendText(el('button','rd-portal-outline'),
    role==='student'?'ดูข้อมูลบัญชี':'แก้ไขข้อมูลบัญชี');
   button.type='button';button.addEventListener('click',()=>void editor());
   panel.append(button);
   const profile=account.querySelector('.rd-portal-profile');
   if(profile)profile.insertAdjacentElement('afterend',panel);
   else account.prepend(panel);
  }
 }
 let scheduled=false;
 const observer=new MutationObserver(()=>{
  if(scheduled)return;
  scheduled=true;
  setTimeout(()=>{scheduled=false;inspect()},90);
 });
 observer.observe(app,{childList:true,subtree:true});
 inspect();
})();
