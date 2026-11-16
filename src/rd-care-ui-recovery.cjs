'use strict';
// Public PWA recovery screen intentionally lives below /api/ so even the
// archived Service Worker (which excludes /api/) cannot serve a stale shell.
// It neither reads nor changes school data, cookies, credentials or Push.
const html=String.raw`<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>กู้คืน RD Care — โรงเรียนรัษฎา</title>
<link rel="stylesheet" href="./ui-recovery.css"><script defer src="./ui-recovery.js"></script></head>
<body><main class="wrap">
<header><span class="pill">RD Care · โรงเรียนรัษฎา</span><h1>ซ่อมแซมการโหลดหน้าเว็บ</h1>
<p>ใช้หน้านี้เมื่อแอปนักเรียนหรือผู้ปกครองค้าง หรือกดอัปเดตไม่ได้</p></header>
<section><h2>1. ตรวจเวอร์ชันที่เซิร์ฟเวอร์</h2><p id="rdRecoveryStatus" role="status">กำลังตรวจสอบ…</p>
<p class="hint">หน้านี้โหลดผ่านเส้นทางที่ Service Worker รุ่นเดิมไม่ดักจับ</p></section>
<section><h2>2. ล้างเฉพาะแคชหน้าเว็บ RD Care</h2>
<p>ไม่ลบข้อมูลบัญชีหรือรหัสผ่าน ไม่ลบประวัตินักเรียน และไม่ยกเลิกการลงทะเบียนรับการแจ้งเตือน Push</p>
<div class="actions"><button id="rdRepairStudent" type="button" data-role="student">ซ่อมและเปิดหน้านักเรียน</button>
<button id="rdRepairGuardian" type="button" data-role="guardian">ซ่อมและเปิดหน้าผู้ปกครอง</button></div>
<p id="rdRepairResult" role="status" aria-live="polite"></p></section>
<section><h2>3. เปิดหน้าเข้าสู่ระบบโดยตรง</h2>
<nav><a href="../?login=student">เข้าสู่ระบบนักเรียน</a><a href="../?login=guardian">เข้าสู่ระบบผู้ปกครอง</a></nav>
<p class="hint">หากเซิร์ฟเวอร์ยังใช้โค้ดเก่า ต้องอัปโหลดไฟล์ใหม่และรีสตาร์ต Node.js ก่อน การล้างแคชอย่างเดียวไม่สามารถแก้โค้ดบนเซิร์ฟเวอร์ได้</p>
</section></main></body></html>`;
const js=String.raw`'use strict';
(()=>{
 const base=new URL('../',document.currentScript.src);
 const status=document.getElementById('rdRecoveryStatus');
 const result=document.getElementById('rdRepairResult');
 const roleButtons=Array.from(document.querySelectorAll('[data-role]'));
 const timeout=(ms)=>new Promise((_,reject)=>setTimeout(()=>reject(Error('browser_timeout')),ms));
 const bounded=(promise,ms=6500)=>Promise.race([promise,timeout(ms)]);
 async function check(){
  try{
   const response=await bounded(fetch(new URL('api/ui-build',base),{
    cache:'no-store',credentials:'same-origin'}));
   if(!response.ok)throw Error('status_'+response.status);
   const info=await response.json();
   status.textContent='เซิร์ฟเวอร์ RD Care: '+String(info.version||'ไม่ระบุ')+
    ' · นักเรียน: '+String(info.student_dashboard||'ไม่ระบุ')+
    ' · ผู้ปกครอง: '+String(info.guardian_dashboard||'ไม่ระบุ');
  }catch{
   status.textContent='ตรวจสอบเวอร์ชันไม่ได้ — กรุณาตรวจการเชื่อมต่อหรือบริการ Node.js';
  }
 }
 async function cleanAppShell(){
  if(!('caches' in window))return 0;
  let removed=0;
  const names=await bounded(caches.keys());
  for(const name of names){
   if(!name.startsWith('rd-care-shell-'))continue;
   const cache=await bounded(caches.open(name));
   const requests=await bounded(cache.keys());
   for(const request of requests){
    // Cache Storage is origin-wide: preserve every other app on this domain.
    if(!request.url.startsWith(base.href))continue;
    if(await bounded(cache.delete(request)))removed++;
   }
  }
  return removed;
 }
 async function updateWorker(){
  if(!navigator.serviceWorker)return;
  try{
   const registration=await bounded(navigator.serviceWorker.getRegistration(base.href),4500);
   if(registration&&registration.scope===base.href)
    void registration.update().catch(()=>{});
  }catch{}
 }
 async function repair(role){
  roleButtons.forEach(button=>button.disabled=true);
  result.textContent='กำลังตรวจและล้างไฟล์หน้าเว็บเก่าของ RD Care…';
  try{
   const count=await cleanAppShell();
   result.textContent='ล้างไฟล์ที่ค้าง '+count+' รายการ กำลังเปิดหน้าเข้าสู่ระบบใหม่…';
   await updateWorker();
  }catch(error){
   result.textContent='ไม่สามารถล้างแคชทั้งหมดได้ ('+
    String(error?.message||'unknown')+
    ') จะลองเปิดหน้าใหม่ผ่านเซิร์ฟเวอร์';
  }
  const destination=new URL(base.href);
  destination.searchParams.set('login',role);
  destination.searchParams.set('rd_repair',String(Date.now()));
  location.replace(destination.href);
 }
 for(const button of roleButtons)
  button.addEventListener('click',()=>void repair(button.dataset.role));
 void check();
})();`;
const css=String.raw`*{box-sizing:border-box}body{margin:0;background:#f2f8f5;color:#153f32;font:17px/1.65 Sarabun,"TH Sarabun New",Tahoma,sans-serif}
.wrap{max-width:760px;margin:32px auto;padding:0 18px 40px}header{background:linear-gradient(130deg,#08583f,#0c8961);border-radius:20px;color:#fff;padding:26px 28px}
.pill{display:inline-block;padding:2px 12px;border:1px solid #a7e6cf;border-radius:50px;font-size:15px}h1{font-size:30px;margin:8px 0}h2{font-size:22px;margin:0 0 6px}p{margin:6px 0 12px}
section{background:#fff;border:1px solid #cce6d9;border-radius:16px;padding:22px;margin-top:18px;box-shadow:0 7px 24px #1346310a}
.actions,nav{display:flex;flex-wrap:wrap;gap:12px}button,a{font:inherit;font-weight:700;border-radius:11px;min-height:48px;padding:10px 17px;cursor:pointer}
button{border:0;background:#087f5b;color:white}button:disabled{opacity:.65;cursor:wait}a{display:inline-flex;align-items:center;text-decoration:none;color:#065a41;border:1px solid #baded0;background:#eefaf4}
button:focus-visible,a:focus-visible{outline:3px solid #1b7d68;outline-offset:3px}.hint{color:#476b5d;font-size:15px}#rdRecoveryStatus,#rdRepairResult{overflow-wrap:anywhere;font-weight:600}
@media(max-width:490px){header{padding:22px}h1{font-size:26px}section{padding:17px}.actions button,nav a{width:100%;justify-content:center}}`;
const assets={
 '/api/ui-recovery':['text/html; charset=utf-8',html],
 '/api/ui-recovery.js':['application/javascript; charset=utf-8',js],
 '/api/ui-recovery.css':['text/css; charset=utf-8',css]
};
function respond(req,res,pathname,baseHeaders){
 const asset=assets[pathname];
 if(!asset)return false;
 if(!['GET','HEAD'].includes(req.method)){
  res.writeHead(405,{...baseHeaders(),'Allow':'GET, HEAD'});
  res.end();return true;
 }
 const bytes=Buffer.from(asset[1],'utf8');
 res.writeHead(200,{...baseHeaders(),'Content-Type':asset[0],
  'Cache-Control':'no-store, max-age=0','Content-Length':bytes.length});
 res.end(req.method==='HEAD'?undefined:bytes);
 return true;
}
module.exports={respond,assets};
