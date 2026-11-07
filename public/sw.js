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
 const title=test?'RD CONNECT • ทดสอบการแจ้งเตือน':
  safe?'RD CONNECT • '+TITLES[data.event_key]:
  String(data.title||'RD CONNECT').slice(0,100);
 const body=test?'นี่คือ Push ทดสอบสำหรับอุปกรณ์ของคุณ ไม่ใช่เหตุการณ์ของนักเรียน':
  safe?'มีข้อมูลใหม่ในระบบการดูแลช่วยเหลือนักเรียน กรุณาเข้าสู่ระบบเพื่อตรวจสอบ':
  String(data.body||'มีการแจ้งเตือนใหม่').slice(0,180);
 const path=role==='student'?'./?login=student':role==='guardian'?'./?login=guardian':
  './?tab=notifications';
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
    ['','?login=student','?login=guardian','?tab=notifications']
     .includes(candidate.search))target=candidate;
 }catch{}
 event.waitUntil(self.clients.openWindow(target.href));
});
// Deliberately no offline caching of authenticated school data.

/* RD_CONNECT_WEB_RELEASE_NOTIFY_20261106 */
 // This worker does not cache the school app. Claiming the new scope only
 // triggers the existing user-facing update notice; it never reloads a form.
self.addEventListener('install',event=>{
 event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
 event.waitUntil(self.clients.claim());
});
