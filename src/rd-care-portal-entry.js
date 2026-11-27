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


// Enrollment is owned by this portal entry, not by a separately cached
// guardian-push.js module. The authenticated portal supplies only the small
// role-scoped API bridge; no token is copied to this entry script.
const RD_PORTAL_PUSH_BUILD='20261127-12';
let activePushEnrollment=null;
function rdPortalPushEnroll(role){
 if(!['student','guardian'].includes(role))throw Error('ประเภทบัญชี Push ไม่ถูกต้อง');
 if(activePushEnrollment)return activePushEnrollment;
 const api=root?.__rdCarePortalPushCall;
 if(typeof api!=='function')
  throw Error('ไฟล์ระบบ Push ยังเป็นคนละรุ่น กรุณาให้ผู้ดูแลอัปเดต legacy-live-ui.cjs และ Restart Node.js');
 if(!window.isSecureContext||typeof Notification==='undefined'||
  !('serviceWorker' in navigator)||!('PushManager' in window))
  throw Error('อุปกรณ์นี้ยังไม่รองรับ Web Push หรือยังไม่ได้เปิดผ่าน HTTPS');
 const ios=/iPad|iPhone|iPod/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 if(ios&&!Boolean(navigator.standalone||window.matchMedia?.('(display-mode: standalone)').matches))
  throw Error('บน iPhone/iPad กรุณาเปิด RD Care จากไอคอนหน้าจอโฮม');
 // This MUST run before the first await, in the actual user's tap.
 const permission=Notification.permission==='granted'?'granted':Notification.requestPermission();
 let step='01/05 สิทธิ์แจ้งเตือน';
 const stage=value=>{
  step=value;
  root.__rdCarePortalPushStage=value;
  const info=document.querySelector('[data-rd-push-intro] [data-rd-push-error]');
  if(info){info.hidden=false;info.textContent=value}
  const accountStatus=root.querySelector('#'+(role==='student'?'studentPush':'guardianPush')+'Status');
  if(accountStatus)accountStatus.textContent=value;
 };
 const bounded=(job,ms,label)=>new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error(label+' ไม่ตอบกลับภายในเวลาที่กำหนด')),ms);
  Promise.resolve(job).then(value=>{clearTimeout(timeout);resolve(value)},
   error=>{clearTimeout(timeout);reject(error)});
 });
 const work=(async()=>{
  try{
   stage('01/05 กำลังขอสิทธิ์การแจ้งเตือนจากอุปกรณ์...');
   if(await bounded(permission,15000,'สิทธิ์แจ้งเตือน')!=='granted')
    throw Error('iPhone ไม่ได้อนุญาตการแจ้งเตือน');
   stage('02/05 กำลังตรวจการตั้งค่า Push ของโรงเรียน...');
   const config=await bounded(api(role,'config'),10000,'การตั้งค่า Push');
   if(!config?.enabled||!config?.publicKey)
    throw Error('เซิร์ฟเวอร์ยังไม่พร้อมสมัคร Push (ตรวจ VAPID)');
   stage('03/05 กำลังเตรียม Service Worker...');
   const worker=navigator.serviceWorker;
   let reg=await bounded(worker.getRegistration(),10000,'Service Worker');
   if(!reg)reg=await bounded(worker.register('./sw.js',{updateViaCache:'none'}),
    12000,'ลงทะเบียน Service Worker');
   if(!reg?.active)reg=await bounded(worker.ready,12000,'รอ Service Worker ทำงาน');
   if(!reg?.pushManager)throw Error('Service Worker ไม่มี PushManager');
   stage('04/05 กำลังสมัครอุปกรณ์กับ iPhone...');
   let sub=await bounded(reg.pushManager.getSubscription(),10000,'ตรวจอุปกรณ์ Push');
   if(!sub){
    const key=String(config.publicKey);
    const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')
     .padEnd(Math.ceil(key.length/4)*4,'=')),c=>c.charCodeAt(0));
    sub=await bounded(reg.pushManager.subscribe({
     userVisibleOnly:true,applicationServerKey:bytes
    }),20000,'สมัคร Push กับ iPhone');
   }
   if(!sub?.endpoint||typeof sub.toJSON!=='function')
    throw Error('ไม่พบข้อมูลสมัครรับ Push ของอุปกรณ์');
   stage('05/05 กำลังบันทึกและยืนยันอุปกรณ์กับบัญชี...');
   const save=()=>bounded(api(role,'subscribe',sub.toJSON()),12000,'บันทึกอุปกรณ์');
   const verify=()=>bounded(api(role,'status',{endpoint:sub.endpoint}),10000,'ตรวจสอบบัญชี');
   // When a write times out, it may already have committed. Check before
   // retrying; never create a second OS permission request.
   let saveError=null;
   try{await save()}catch(error){saveError=error}
   let owned=null;
   try{owned=await verify()}catch(error){if(!saveError)saveError=error}
   if(owned?.subscribed!==true){
    stage('05/05 กำลังยืนยันกับเซิร์ฟเวอร์อีกครั้ง...');
    try{await save()}catch(error){saveError=error}
    owned=await verify();
   }
   if(owned?.subscribed!==true)
    throw saveError||Error('เซิร์ฟเวอร์ไม่ยืนยันการผูกอุปกรณ์กับบัญชี');
   stage(config.delivery_ready===true?
    'สมัครรับ Push กับบัญชีนี้สำเร็จ (ยังต้องทดสอบการส่งจริง)':
    'สมัครรับ Push กับบัญชีนี้สำเร็จ • รอเปิดบริการส่งแจ้งเตือน');
   return {subscribed:true,delivery_ready:config.delivery_ready===true};
  }catch(error){
   stage(step+' — ไม่สำเร็จ: '+String(error?.message||error));
   throw error;
  }
 })();
 const result=work.finally(()=>{if(activePushEnrollment===result)activePushEnrollment=null});
 activePushEnrollment=result;
 return result;
}
if(root)root.__rdCarePortalPushEnroll=rdPortalPushEnroll;

// Stable, portal-only fallback for first-use Push onboarding. This observes
// authenticated portal DOM and reuses the ACCOUNT tab's existing, role-scoped
// button. It does not fetch private data or request OS permission on its own.
// Important: this remains useful if a cached portal-ui.js skipped offerPushIntro.
function installPortalPushWelcome(){
 if(!root||typeof MutationObserver!=='function')return;
 let pending=null,shown=null,primarySeen=false,activeRole=null;
 const apple=()=>/iPad|iPhone|iPod/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const installed=()=>{
  try{return window.matchMedia('(display-mode: standalone)').matches||
   navigator.standalone===true}catch{return navigator.standalone===true}
 };
 const key=role=>'rd-care-portal-push-welcome-v6:'+role+':'+(installed()?'app':'web');
 const snoozed=role=>{
  try{return Number(localStorage.getItem(key(role))||0)>Date.now()}catch{return false}
 };
 const delay=role=>{
  try{localStorage.setItem(key(role),String(Date.now()+24*60*60*1000))}catch{}
 };
 const ref=role=>role==='guardian'?'guardianPush':'studentPush';
 const owned=status=>/อุปกรณ์นี้เปิดรับ Push.*แล้ว/.test(status?.textContent||'');
 const close=()=>{
  if(pending!==null){clearTimeout(pending);pending=null}
  if(shown){shown.remove();shown=null}
 };
 function inspect(){
  const shell=root.querySelector('.rd-portal-mobile[data-role]');
  const role=shell?.dataset?.role;
  if(!['student','guardian'].includes(role)){
   activeRole=null;primarySeen=false;close();return;
  }
  if(activeRole!==role){activeRole=role;primarySeen=false;close()}
  const status=root.querySelector('#'+ref(role)+'Status');
  const enable=root.querySelector('#'+ref(role)+'Enable');
  if(!enable){close();return}
  if(owned(status)){close();return}
  const original=document.querySelector('[data-rd-push-intro]:not([data-rd-push-fallback])');
  if(original){primarySeen=true;close();return}
  if(primarySeen||snoozed(role)||shown||pending!==null)return;
  pending=setTimeout(()=>{pending=null;present(role)},700);
 }
 function present(role){
  const shell=root.querySelector('.rd-portal-mobile[data-role="'+role+'"]');
  const enable=root.querySelector('#'+ref(role)+'Enable');
  const status=root.querySelector('#'+ref(role)+'Status');
  if(!shell||!enable||owned(status)||primarySeen||snoozed(role)||
   document.querySelector('[data-rd-push-intro]'))return;
  const needsInstall=apple()&&!installed();
  const permission=typeof Notification==='undefined'?'unsupported':Notification.permission;
  const dialog=document.createElement('section');
  dialog.className='rd-push-intro';
  dialog.dataset.rdPushIntro=role;
  dialog.dataset.rdPushFallback='1';
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-label','เปิดการแจ้งเตือน RD Care');
  const type=role==='student'?'นักเรียน':'ผู้ปกครอง';
  dialog.innerHTML=
   '<div class="rd-push-intro-icon" aria-hidden="true">🔔</div>'+
   '<div class="rd-push-intro-body"><strong>เปิดรับแจ้งเตือน RD Care</strong>'+
   '<p>'+(needsInstall?'บน iPad/iPhone ให้เพิ่ม RD Care ลงหน้าจอโฮมผ่าน Safari แล้วเปิดแอปจากไอคอน':
    permission==='denied'?'อุปกรณ์นี้ปิดสิทธิ์แจ้งเตือนไว้ ให้เปิดจากการตั้งค่าอุปกรณ์':
    'เปิดรับการแจ้งเตือนสำหรับ'+type+' เพื่อไม่พลาดข้อมูลสำคัญจากโรงเรียน')+'</p>'+
   '<div class="rd-push-intro-actions">'+
   '<button type="button" data-rd-push-accept>'+
   (needsInstall?'วิธีติดตั้งบน iPad/iPhone':
    permission==='denied'?'วิธีเปิดสิทธิ์แจ้งเตือน':'อนุญาตการแจ้งเตือน')+
   '</button><button type="button" data-rd-push-later>ไว้ภายหลัง</button></div>'+
   '<p data-rd-push-error role="status" aria-live="polite" hidden></p>'+
   '<small class="rd-push-intro-build">ระบบแจ้งเตือนรุ่น 20261127-12</small></div>'+
   '<button type="button" class="rd-push-intro-close" data-rd-push-close aria-label="ปิด">✕</button>';
  shown=dialog;
  document.body.append(dialog);
  const help=dialog.querySelector('[data-rd-push-error]');
  const later=()=>{delay(role);close()};
  dialog.querySelector('[data-rd-push-later]').addEventListener('click',later);
  dialog.querySelector('[data-rd-push-close]').addEventListener('click',later);
  dialog.querySelector('[data-rd-push-accept]').addEventListener('click',()=>{
   help.hidden=false;
   if(needsInstall){
    help.textContent='Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิด RD Care จากไอคอน';
    return;
   }
   if(permission==='denied'){
    help.textContent='เปิดสิทธิ์การแจ้งเตือนของ RD Care ในการตั้งค่าอุปกรณ์หรือเบราว์เซอร์';
    return;
   }
   const button=root.querySelector('#'+ref(role)+'Enable');
   const direct=root.__rdCarePortalPushEnroll;
   if(typeof root.__rdCarePortalPushCall!=='function'||typeof direct!=='function'){
    // A programmatic button.click() is NOT a trusted iOS user gesture.
    // An old cached portal module must be updated, not clicked indirectly.
    help.hidden=false;
    help.textContent='ระบบ Push ใช้ไฟล์คนละรุ่น (ไม่พบ API Bridge) กรุณาอัปเดต legacy-live-ui.cjs พร้อม portal-entry.js แล้ว Restart Node.js';
    return;
   }
   const accept=dialog.querySelector('[data-rd-push-accept]');
   accept.disabled=true;
   help.textContent='01/05 กำลังเริ่มสมัครรับการแจ้งเตือน...';
   // Start enrollment in this exact trusted click. Never use a synthetic
   // click through a hidden account button on iOS.
   let operation;
   try{operation=direct(role)}catch(error){operation=Promise.reject(error)}
   let settled=false;
   const timer=setTimeout(()=>{
    if(settled||!dialog.isConnected)return;
    settled=true;
    help.hidden=false;
    help.textContent='การสมัคร Push ยังไม่เสร็จ: iPhone หรือเซิร์ฟเวอร์ไม่ตอบกลับ กรุณากดลองใหม่เมื่อพร้อม';
    accept.disabled=false;
   },95000);
   Promise.resolve(operation).then(result=>{
    if(settled||!dialog.isConnected)return;
    if(result?.subscribed!==true)
     throw Error('เซิร์ฟเวอร์ยังไม่ยืนยันการสมัคร Push กับบัญชีนี้');
    settled=true;clearTimeout(timer);
    close();
   }).catch(error=>{
    if(settled)return;
    settled=true;clearTimeout(timer);
    if(!dialog.isConnected)return;
    help.hidden=false;
    help.textContent='สมัครรับการแจ้งเตือนไม่สำเร็จ: '+
     String(error?.message||'กรุณาลองอีกครั้ง');
    accept.disabled=false;
   });
  });
 }
 const observer=new MutationObserver(inspect);
 observer.observe(root,{childList:true,subtree:true,characterData:true});
 inspect();
}
installPortalPushWelcome();

const bootGuard=setTimeout(()=>{
 if(!ready)recovery('โหลดหน้าเข้าสู่ระบบนานเกินไป หรือไฟล์ JavaScript โหลดไม่ครบ');
},10000);
try{
 // Import only portal modules. A rejected import becomes an accessible error,
 // instead of leaving the original app-shell splash indefinitely.
 const moduleUrl=new URL('./portal-ui.js',import.meta.url);
 moduleUrl.searchParams.set('rd_portal_direct','20261127_push_login_v12');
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
