'use strict';
// Phase 2D: no caching of authenticated content; service receipt != device display.
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let payload={};try{payload=event.data?.json()||{}}catch{}
  const id=/^\d{1,18}$/.test(String(payload.id||''))?String(payload.id):'';
  const title=String(payload.title||'RD CONNECT').slice(0,140);
  const body=String(payload.body||'มีการแจ้งเตือนใหม่').slice(0,255);
  let url=self.registration.scope;
  try{
   const candidate=new URL(String(payload.url||'./'),self.registration.scope);
   if(candidate.origin===self.location.origin&&candidate.pathname.startsWith(new URL(self.registration.scope).pathname))url=candidate.href;
  }catch{}
  await self.registration.showNotification(title,{
   body,icon:'./brand.png',
   ...(id?{tag:'rd-connect-'+id,renotify:false}:{}),
   data:{url}
  });
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const scope=self.registration.scope;
  const target=event.notification.data?.url||scope;
  const pages=await clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=pages.find(x=>x.url.startsWith(scope));
  if(existing){await existing.focus();return}
  await clients.openWindow(target);
 })());
});
// Deliberately no offline caching of authenticated student/guardian records.
