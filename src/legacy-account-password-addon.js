'use strict';
// Optional standalone client add-on. NEVER imported by the login module.
// The school app and all original RAR assets must keep working if this fails.
(()=>{
 const script=document.currentScript;
 if(!script||typeof MutationObserver==='undefined')return;
 const app=document.querySelector('#app');
 if(!app)return;
 const api=new URL('./api/portal/auth/',script.src);
 let scheduled=false,checking=false;
 const roles=new Set(['guardian','student']);
 const errorLabel={
  incorrect_password:'รหัสผ่านปัจจุบันไม่ถูกต้อง',
  password_minimum_8:'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร',
  csrf_required:'สิทธิ์เข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่',
  invalid_credentials:'ข้อมูลเข้าสู่ระบบไม่ถูกต้อง',
  unauthorized:'กรุณาเข้าสู่ระบบอีกครั้ง'
 };
 function field(form,id,label,type,autocomplete){
  const wrap=document.createElement('div');
  wrap.className='field';
  const description=document.createElement('label');
  description.htmlFor=id;
  description.textContent=label;
  const input=document.createElement('input');
  input.id=id;
  input.type=type;
  input.name=id;
  input.required=true;
  input.autocomplete=autocomplete;
  input.maxLength=128;
  if(id!=='rdCurrentPassword')input.minLength=8;
  wrap.append(description,input);
  form.append(wrap);
  return input;
 }
 function mount(account,role){
  if(account.querySelector('#portalChangePasswordOpen')||
     account.querySelector('[data-rd-self-password]'))return;
  const panel=document.createElement('section');
  panel.className='rd-portal-card rd-portal-password-settings';
  panel.dataset.rdSelfPassword='1';
  const heading=document.createElement('h2');
  heading.textContent='ความปลอดภัยบัญชี';
  const tip=document.createElement('p');
  tip.textContent='เปลี่ยนรหัสผ่านของคุณได้ด้วยตนเอง';
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.id='rdStandalonePasswordOpen';
  toggle.className='rd-portal-outline';
  toggle.textContent='เปลี่ยนรหัสผ่าน';
  const form=document.createElement('form');
  form.id='rdStandalonePasswordForm';
  form.className='stack';
  form.hidden=true;
  form.style.display='none';
  const current=field(form,'rdCurrentPassword','รหัสผ่านปัจจุบันหรือรหัสชั่วคราว','password','current-password');
  const next=field(form,'rdNewPassword','รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)','password','new-password');
  const confirm=field(form,'rdConfirmPassword','ยืนยันรหัสผ่านใหม่','password','new-password');
  const submit=document.createElement('button');
  submit.type='submit';
  submit.className='rd-portal-primary';
  submit.textContent='บันทึกรหัสผ่านใหม่';
  const cancel=document.createElement('button');
  cancel.type='button';
  cancel.className='rd-portal-outline';
  cancel.textContent='ยกเลิก';
  const feedback=document.createElement('p');
  feedback.setAttribute('role','status');
  feedback.setAttribute('aria-live','polite');
  form.append(submit,cancel,feedback);
  panel.append(heading,tip,toggle,form);
  const profile=account.querySelector('.rd-portal-profile');
  if(profile&&typeof profile.insertAdjacentElement==='function')
   profile.insertAdjacentElement('afterend',panel);
  else account.prepend(panel);
  toggle.addEventListener('click',()=>{
   form.hidden=!form.hidden;
   form.style.display=form.hidden?'none':'grid';
   if(!form.hidden)current.focus();
  });
  cancel.addEventListener('click',()=>{
   form.reset();form.hidden=true;form.style.display='none';feedback.textContent='';
  });
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(next.value!==confirm.value){
    feedback.textContent='รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน';return;
   }
   if(next.value.length<8||next.value.length>128){
    feedback.textContent='รหัสผ่านใหม่ต้องมี 8–128 ตัวอักษร';return;
   }
   submit.disabled=true;
   feedback.textContent='กำลังบันทึกรหัสผ่านใหม่...';
   try{
    // The original compatibility bridge acquires CSRF from this call and
    // sends the subsequent write using the existing HttpOnly school session.
    const me=await fetch(new URL('me',api),{credentials:'same-origin',cache:'no-store'});
    const who=me.ok?await me.json():null;
    if(!who||who.account?.role!==role)throw Error('unauthorized');
    const reply=await fetch(new URL('change-password',api),{
     method:'POST',credentials:'same-origin',cache:'no-store',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({current_password:current.value,new_password:next.value})
    });
    const data=await reply.json().catch(()=>({}));
    if(!reply.ok)throw Error(data.error||data.error_code||'ไม่สามารถเปลี่ยนรหัสผ่านได้');
    form.reset();
    form.hidden=true;
    form.style.display='none';
    toggle.hidden=true;
    const success=document.createElement('p');
    success.setAttribute('role','status');
    success.textContent='เปลี่ยนรหัสผ่านสำเร็จ ระบบยกเลิกการเข้าสู่ระบบเดิมแล้ว';
    const login=document.createElement('a');
    login.className='rd-portal-outline';
    login.href='./?login='+encodeURIComponent(role);
    login.textContent='เข้าสู่ระบบด้วยรหัสผ่านใหม่';
    panel.append(success,login);
   }catch(error){
    feedback.textContent=errorLabel[error?.message]||
     'เปลี่ยนรหัสผ่านไม่สำเร็จ: '+String(error?.message||'กรุณาลองอีกครั้ง');
   }finally{submit.disabled=false}
  });
 }
 async function check(){
  const account=app.querySelector('[data-portal-panel="account"]');
  if(!account||account.querySelector('#portalChangePasswordOpen')||
     account.querySelector('[data-rd-self-password]')||checking)return;
  const role=account.closest('.rd-portal-mobile')?.dataset.role;
  if(!roles.has(role))return;
  checking=true;
  try{
   const response=await fetch(new URL('me',api),{credentials:'same-origin',cache:'no-store'});
   const data=response.ok?await response.json():null;
   if(data?.account?.role!==role||!account.isConnected)return;
   if(account.querySelector('#portalChangePasswordOpen')||
      account.querySelector('[data-rd-self-password]'))return;
   mount(account,role);
  }catch{/* Optional add-on must never break the login/attendance UI. */}
  finally{checking=false}
 }
 const observer=new MutationObserver(()=>{
  if(scheduled)return;
  scheduled=true;
  setTimeout(()=>{scheduled=false;void check()},80);
 });
 observer.observe(app,{childList:true,subtree:true});
 void check();
})();
