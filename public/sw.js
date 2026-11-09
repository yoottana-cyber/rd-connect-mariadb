'use strict';
// Only non-identifying event types leave MariaDB. Details remain behind login.
const TITLES={
 attendance_daily:'มีข้อมูลการเข้าเรียนรายวัน',
 attendance_reminder:'เตือนครูที่ปรึกษาเช็คชื่อรายวัน',
 truancy:'แจ้งเรื่องหนีเรียนรายคาบ',
 late:'แจ้งเรื่องมาสาย',
 behavior:'มีรายการพฤติกรรมใหม่',
 score:'มีรายการคะแนนใหม่',
 message:'มีข้อความใหม่จากโรงเรียน'
};
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data?.json()||{}}catch{}
 const safe=data?.kind==='school_notice'&&
  Object.prototype.hasOwnProperty.call(TITLES,data.event_key);
 const test=data?.kind==='push_test';
 const role=['student','guardian','teacher','affairs','admin'].includes(data.audience)
  ?data.audience:'';
 // Never display unrecognized sender-defined text on a locked phone.
 const title=test?'RD CONNECT • ทดสอบการแจ้งเตือน':
  safe?'RD CONNECT • '+TITLES[data.event_key]:'RD CONNECT • มีข้อมูลใหม่';
 const body=test?'นี่คือ Push ทดสอบสำหรับอุปกรณ์ของคุณ ไม่ใช่เหตุการณ์ของนักเรียน':
  'มีข้อมูลใหม่ในระบบการดูแลช่วยเหลือนักเรียน กรุณาเข้าสู่ระบบเพื่อตรวจสอบ';
 // Only an event category and account role reach this worker; never a student
 // ID. The authenticated app loads its own list before showing details.
 const staff=['admin','teacher','affairs'].includes(role);
 const tab=staff&&safe?(
  data.event_key==='late'?'lateGate':
  data.event_key==='truancy'?'advisorCenter':
  ['attendance_daily','attendance_reminder'].includes(data.event_key)?'attendance':
  'notifications'
 ):'notifications';
 const path=role==='student'?'./?login=student':role==='guardian'?'./?login=guardian':
  './?tab='+tab;
 const url=new URL(path,self.registration.scope).href;
 event.waitUntil(self.registration.showNotification(title,{
  body,icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',
  tag:'rd-connect-'+(safe?data.event_key:'notice')+'-'+Date.now(),
  data:{url}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 // Ignore all URL fields that did not come from the local worker itself.
 const home=new URL('./',self.registration.scope);
 let target=home;
 try{
  const candidate=new URL(event.notification.data?.url||'',home);
  if(candidate.origin===home.origin&&candidate.pathname===home.pathname&&
    ['','?login=student','?login=guardian','?tab=notifications',
     '?tab=lateGate','?tab=advisorCenter','?tab=attendance']
     .includes(candidate.search))target=candidate;
 }catch{}
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){
   let current;
   try{current=new URL(client.url)}catch{continue}
   if(current.origin!==home.origin||current.pathname!==home.pathname)continue;
   if(current.href===target.href){await client.focus();return}
   if(typeof client.navigate==='function'){
    try{const next=await client.navigate(target.href);
     if(next){await next.focus();return}}catch{}
   }
  }
  await self.clients.openWindow(target.href);
 })());
});
// Deliberately no offline caching of authenticated school data.

/* RD_CONNECT_WEB_RELEASE_NOTIFY_20261109_CATEGORY_ROUTE */
 // This worker does not cache the school app. Claiming the new scope only
 // triggers the existing user-facing update notice; it never reloads a form.
self.addEventListener('install',event=>{
 event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
 event.waitUntil(self.clients.claim());
});
