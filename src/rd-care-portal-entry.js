'use strict';
// Direct, isolated portal boot for student/guardian routes.
// Avoids evaluating staff/admin app.js and its unrelated import graph.
const root=document.getElementById('app');
const params=new URLSearchParams(location.search);
const role=params.get('login')==='guardian'?'guardian':'student';
let ready=false;
function recovery(message){
 if(ready||!root)return;
 const panel=document.createElement('section');
 panel.className='login-wrap portal-wrap';
 const card=document.createElement('div');
 card.className='card login-card stack';
 const title=document.createElement('h2');
 title.textContent='เปิดหน้า RD Care ไม่สำเร็จ';
 const info=document.createElement('p');
 info.textContent=message||'ส่วนการทำงานของหน้าล็อกอินยังโหลดไม่ครบ';
 const retry=document.createElement('a');
 retry.className='button full';
 retry.textContent='ลองเปิดหน้าเข้าสู่ระบบใหม่';
 const href=new URL(location.href);
 href.searchParams.set('rd_portal_retry',String(Date.now()));
 retry.href=href.href;
 const safe=document.createElement('p');
 safe.textContent='หากยังไม่สำเร็จ กรุณาแจ้งผู้ดูแลระบบ โดยไม่ต้องส่งรหัสผ่าน';
 card.append(title,info,retry,safe);
 panel.append(card);
 root.replaceChildren(panel);
}
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();deferredInstall=event;
});
function installApp(){
 const prompt=deferredInstall;
 if(prompt){
  deferredInstall=null;
  void prompt.prompt().catch(()=>{});
  return;
 }
 const appleTouch=/iPad|iPhone|iPod/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const note=appleTouch?
  'บน iPad/iPhone เปิด Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิด RD Care จากไอคอน':
  'เปิดเมนูเบราว์เซอร์ แล้วเลือก ติดตั้งแอป หรือ เพิ่มไปยังหน้าจอหลัก';
 const feedback=root.querySelector('#portalMessage');
 if(feedback)feedback.textContent=note;
 else window.alert(note);
}
// Preserve the original late-report-with-teacher-code entry without requiring
// the full staff bundle. The backend continues to validate student/code/date.
function showLegacyLateForm(portal){
 const wrap=document.createElement('div');
 wrap.className='login-wrap portal-wrap';
 wrap.innerHTML=`<section class="card login-card stack">
  <h2>แจ้งมาสายด้วยตนเอง</h2>
  <p>ใช้รหัสยืนยันที่ครูเวรออกให้สำหรับนักเรียนแต่ละคน</p>
  <form id="rdDirectLateForm" class="stack">
   <div class="field"><label for="rdDirectStudentNo">เลขประจำตัวนักเรียน</label>
   <input id="rdDirectStudentNo" name="student_no" maxlength="40" autocomplete="off" required></div>
   <div class="field"><label for="rdDirectLateCode">รหัสยืนยันจากครูเวร</label>
   <input id="rdDirectLateCode" name="code" maxlength="24" pattern="[a-fA-F0-9]{24}" required></div>
   <div class="field"><label for="rdDirectLateReason">สาเหตุ (ไม่บังคับ)</label>
   <textarea id="rdDirectLateReason" name="reason" maxlength="300"></textarea></div>
   <button type="submit" class="button full">ส่งคำขอให้ครูเวรตรวจสอบ</button>
  </form>
  <p id="rdDirectLateResult" role="status" aria-live="polite"></p>
  <button type="button" class="button secondary full" id="rdDirectLateBack">กลับหน้าเข้าสู่ระบบนักเรียน</button>
  </section>`;
 root.replaceChildren(wrap);
 wrap.querySelector('#rdDirectLateBack').addEventListener('click',()=>portal.showLogin('student'));
 const form=wrap.querySelector('#rdDirectLateForm');
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=form.querySelector('button[type="submit"]');
  if(button.disabled)return;
  button.disabled=true;
  const message=wrap.querySelector('#rdDirectLateResult');
  message.textContent='กำลังส่งข้อมูล…';
  try{
   const response=await fetch(new URL('api/student/late/report',document.baseURI),{
    method:'POST',credentials:'same-origin',
    headers:{'content-type':'application/json'},
    body:JSON.stringify(Object.fromEntries(new FormData(form)))
   });
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(result.error||'ไม่สามารถส่งคำขอได้');
   form.hidden=true;
   message.textContent=result.message||'ส่งคำขอแล้ว กรุณารอครูเวรตรวจสอบ';
  }catch(error){
   message.textContent='ส่งคำขอไม่สำเร็จ: '+String(error?.message||'กรุณาลองใหม่');
  }finally{button.disabled=false}
 });
}
const bootGuard=setTimeout(()=>{
 if(!ready)recovery('โหลดหน้าเข้าสู่ระบบนานเกินไป หรือไฟล์ JavaScript โหลดไม่ครบ');
},10000);
try{
 // Import only portal modules. A rejected import becomes an accessible error,
 // instead of leaving the original app-shell splash indefinitely.
 const moduleUrl=new URL('./portal-ui.js',import.meta.url);
 moduleUrl.searchParams.set('rd_portal_direct','20261127_push_login_v5');
 moduleUrl.searchParams.set('rd_build',new URL(import.meta.url).searchParams.get('rd_build')||'v1');
 const {createPortalUi}=await import(moduleUrl.href);
 try{
  const pwa=await import(new URL('./pwa-role.js',import.meta.url).href);
  pwa.configureRolePwa?.(location.search);
 }catch(error){console.warn('RD_PORTAL_PWA_METADATA_UNAVAILABLE',error)}
 let portal;
 portal=createPortalUi({
  root,
  onStaffLogin:()=>location.assign('./?login=staff'),
  onLegacyLateReport:()=>showLegacyLateForm(portal),
  onInstallApp:installApp,
  isInstalledPwa:()=>Boolean(window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true)
 });
 // Show a usable login immediately even if an old remembered session hangs
 // while contacting the server. Never erase sessions or credentials.
 portal.showLogin(role);
 ready=true;
 clearTimeout(bootGuard);
 if(portal.hasSession()){
  let pending=true;
  const resumeGuard=setTimeout(()=>{
   if(pending){
    portal.showLogin(role);
    const message=document.getElementById('portalMessage');
    if(message)message.textContent='การเชื่อมต่อบัญชีที่จดจำไว้ใช้เวลานาน กรุณาเข้าสู่ระบบอีกครั้ง';
   }
  },12000);
  try{await portal.resume(role)}catch(error){console.error('RD_PORTAL_RESUME_FAILED',error)}
  finally{pending=false;clearTimeout(resumeGuard)}
 }
}catch(error){
 console.error('RD_PORTAL_DIRECT_BOOT_FAILED',error);
 clearTimeout(bootGuard);
 recovery('ไม่สามารถโหลดโมดูลเข้าสู่ระบบได้ กรุณาลองใหม่หรือแจ้งผู้ดูแลระบบ');
}
