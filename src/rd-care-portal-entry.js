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
 const key=role=>'rd-care-portal-push-welcome-v4:'+role+':'+(installed()?'app':'web');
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
 const legacyWait=(role,dialog,accept,help)=>{
  let done=false;
  let timer=null;
  let watcher=null;
  const finish=(ok,reason)=>{
   if(done)return;
   done=true;
   if(timer!==null)clearTimeout(timer);
   watcher?.disconnect?.();
   if(!dialog.isConnected)return;
   if(ok){close();return}
   help.hidden=false;
   help.textContent=reason;
   accept.disabled=false;
  };
  const inspectResult=()=>{
   if(!dialog.isConnected){finish(false,'');return}
   const status=root.querySelector('#'+ref(role)+'Status');
   // Only the real account refresh checks server ownership. A click or
   // browser-level permission is never sufficient to claim success.
   if(owned(status)){finish(true);return}
   const notice=root.querySelector('#portalMessage');
   const message=String(notice?.textContent||'');
   if(notice?.classList?.contains('warn')&&
    /Push|แจ้งเตือน|Service Worker|VAPID|อุปกรณ์/i.test(message)){
    finish(false,'สมัครรับการแจ้งเตือนไม่สำเร็จ: '+message);return;
   }
   const detail=String(status?.textContent||'');
   if(/(?:Push|แจ้งเตือน|อุปกรณ์).*?(?:ไม่สำเร็จ|หมดเวลา)/.test(detail))
    finish(false,detail);
  };
  watcher=new MutationObserver(inspectResult);
  watcher.observe(root,{childList:true,subtree:true,characterData:true});
  timer=setTimeout(()=>finish(false,
   'ยังไม่ได้รับการยืนยันการสมัคร Push จากบัญชีนี้ กรุณาปิดและเปิด RD Care จากไอคอนหน้าจอโฮม แล้วกดใหม่อีกครั้ง'),45000);
  inspectResult();
  return finish;
 };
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
   '<p data-rd-push-error role="status" aria-live="polite" hidden></p></div>'+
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
   const direct=root.__rdCarePortalEnablePush;
   if(typeof direct!=='function'&&!button){
    help.textContent='ไม่พบปุ่มสมัครรับ Push กรุณาเปิดแอปใหม่อีกครั้ง';
    return;
   }
   const accept=dialog.querySelector('[data-rd-push-accept]');
   accept.disabled=true;
   help.textContent='กำลังเปิดรับการแจ้งเตือนและสมัครอุปกรณ์อัตโนมัติ...';
   if(typeof direct==='function'){
    // A real trusted tap must start permission; no async read is allowed
    // before calling the underlying OS permission API.
    let operation;
    try{operation=direct(role)}catch(error){operation=Promise.reject(error)}
    let settled=false;
    const timer=setTimeout(()=>{
     if(settled||!dialog.isConnected)return;
     help.hidden=false;
     help.textContent='ระบบยังไม่ยืนยันการสมัคร Push กรุณาลองอีกครั้ง หากยังไม่สำเร็จให้ปิดและเปิด RD Care ใหม่จากหน้าจอโฮม';
     accept.disabled=false;
    },45000);
    Promise.resolve(operation).then(result=>{
     settled=true;clearTimeout(timer);
     if(!dialog.isConnected)return;
     if(result?.subscribed!==true)
      throw Error('เซิร์ฟเวอร์ยังไม่ยืนยันการสมัคร Push กับบัญชีนี้');
     close();
    }).catch(error=>{
     settled=true;clearTimeout(timer);
     if(!dialog.isConnected)return;
     help.hidden=false;
     help.textContent='สมัครรับการแจ้งเตือนไม่สำเร็จ: '+
      String(error?.message||'กรุณาลองอีกครั้ง');
     accept.disabled=false;
    });
   }else{
    // A cached portal module may have no direct enable() API. A synthetic
    // button click has no completion promise: observe its verified account
    // status instead. Never leave the consent sheet spinning indefinitely.
    if(button.disabled){
     help.textContent='ระบบ Push ยังไม่พร้อม กรุณาปิดและเปิดแอปใหม่';
     accept.disabled=false;return;
    }
    const finish=legacyWait(role,dialog,accept,help);
    try{button.click()}
    catch(error){finish(false,'สมัครรับ Push ไม่สำเร็จ: '+String(error?.message||error))}
   }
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
 moduleUrl.searchParams.set('rd_portal_direct','20261127_push_login_v10');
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
