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
const bootGuard=setTimeout(()=>{
 if(!ready)recovery('โหลดหน้าเข้าสู่ระบบนานเกินไป หรือไฟล์ JavaScript โหลดไม่ครบ');
},10000);
try{
 // Import only portal modules. A rejected import becomes an accessible error,
 // instead of leaving the original app-shell splash indefinitely.
 const moduleUrl=new URL('./portal-ui.js',import.meta.url);
 moduleUrl.searchParams.set('rd_portal_direct','20261116_v1');
 moduleUrl.searchParams.set('rd_build',new URL(import.meta.url).searchParams.get('rd_build')||'v1');
 const {createPortalUi}=await import(moduleUrl.href);
 const portal=createPortalUi({
  root,
  onStaffLogin:()=>location.assign('./?login=staff'),
  onLegacyLateReport:()=>location.assign('./?login=student&tab=late'),
  onInstallApp:()=>{},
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
