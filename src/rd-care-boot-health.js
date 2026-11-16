'use strict';
// Early boot monitor: report a failed ES-module import or runtime exception
// only when the original splash remains visible. Never inspect credentials,
// student content, localStorage, cookies, API payloads or account identifiers.
(()=>{
 if(typeof window==='undefined'||typeof document==='undefined')return;
 let fault='';
 const appScope=()=>new URL('./',document.baseURI);
 function filename(url){
  try{
   const target=new URL(url,document.baseURI),scope=appScope();
   if(target.origin!==scope.origin||!target.pathname.startsWith(scope.pathname))return '';
   const name=target.pathname.slice(scope.pathname.length).split('/').pop()||'';
   return /^[a-z0-9._-]{1,80}$/i.test(name)?name:'';
  }catch{return ''}
 }
 window.addEventListener('error',event=>{
  if(fault)return;
  const target=event.target;
  const resource=target&&target!==window&&target.tagName==='SCRIPT';
  if(resource){
   const name=filename(target.src||'');
   if(name)fault='ไม่สามารถโหลดไฟล์ JavaScript: '+name;
   return;
  }
  const name=filename(event.filename||'');
  if(name)fault='JavaScript ทำงานผิดพลาดที่ไฟล์: '+name;
  else if(event.error)fault='JavaScript เริ่มทำงานไม่สำเร็จ';
 },true);
 window.addEventListener('unhandledrejection',()=>{
  if(!fault)fault='มีคำสั่ง JavaScript เริ่มทำงานไม่สำเร็จ';
 });
 const show=()=>{
  const root=document.getElementById('app');
  if(!root||!root.querySelector(':scope > .loading')||
    root.querySelector('.login-wrap,.rd-portal-mobile,.rd-shell,#rdBootFailure'))return;
  const section=document.createElement('section');
  section.id='rdBootFailure';
  section.className='rd-boot-failure';
  section.setAttribute('role','alert');
  const title=document.createElement('h2');
  title.textContent='หน้า RD Care ยังโหลดไม่สำเร็จ';
  const reason=document.createElement('p');
  reason.textContent=fault||'หน้าเว็บยังอยู่ที่ขั้นตอนเริ่มต้น กรุณาตรวจไฟล์แอปหรือการเชื่อมต่อ';
  const help=document.createElement('p');
  help.textContent='สามารถส่งเฉพาะข้อความข้อผิดพลาดนี้ให้ผู้ดูแลระบบได้ ไม่ต้องส่งรหัสผ่าน';
  const link=document.createElement('a');
  link.href=new URL('api/ui-recovery',appScope()).href;
  link.textContent='เปิดหน้าซ่อมแซม RD Care';
  section.append(title,reason,link,help);
  root.appendChild(section);
 };
 const begin=()=>{
  window.setTimeout(show,9000);
 };
 if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',begin,{once:true});
 else begin();
})();