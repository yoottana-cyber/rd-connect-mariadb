'use strict';
/* Startup recovery for portal/PWA navigation: a broken module import or old
   service-worker shell must not leave the initial "กำลังเตรียม" forever.
   No credentials, student data or API writes are read or changed. */
(()=>{
 if(typeof document==='undefined'||typeof window==='undefined')return;
 const check=()=>{
  window.setTimeout(()=>{
   const root=document.getElementById('app');
   // Never replace a functioning login, authenticated portal, or dashboard.
   if(!root||root.querySelector('.rd-portal-mobile,.login-wrap,.rd-shell'))return;
   const splash=root.querySelector('.loading');
   if(!splash)return;
   const pane=document.createElement('section');
   pane.className='rd-portal-recovery';
   pane.setAttribute('role','alert');
   pane.id='rdPortalRecovery';
   const title=document.createElement('h2');
   title.textContent='ยังไม่สามารถเปิดหน้า RD Care ได้';
   const note=document.createElement('p');
   note.textContent='หน้าเว็บโหลดส่วนการทำงานไม่ครบ อาจเกิดจากไฟล์เวอร์ชันเดิมค้างในอุปกรณ์หรือการเชื่อมต่อ กรุณาลองโหลดหน้าใหม่';
   const button=document.createElement('button');
   button.type='button';
   button.className='button';
   button.textContent='โหลดหน้าใหม่';
   button.addEventListener('click',async()=>{
    button.disabled=true;button.textContent='กำลังโหลดหน้าใหม่…';
    // A hung SW update must not freeze the repair action.
    try{
     void navigator.serviceWorker?.getRegistration?.()
      .then(reg=>reg?.update?.()).catch(()=>{});
    }catch{}
    const url=new URL(location.href);
    url.searchParams.set('rd_portal_retry',String(Date.now()));
    location.replace(url.href);
   });
   const help=document.createElement('p');
   help.textContent='หากยังไม่สำเร็จ ให้แจ้งผู้ดูแลระบบว่าแอปค้างที่หน้ากำลังเตรียม โดยไม่ต้องส่งรหัสผ่าน';
   pane.append(title,note,button,help);
   root.replaceChildren(pane);
  },18000);
 };
 if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',check,{once:true});
 else check();
})();
