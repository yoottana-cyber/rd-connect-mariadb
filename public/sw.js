'use strict';
self.addEventListener('push',event=>{try{const x=event.data?.json()||{};event.waitUntil(self.registration.showNotification(String(x.title||'RD CONNECT').slice(0,140),{body:String(x.body||'มีการแจ้งเตือนใหม่').slice(0,255),icon:'./brand.png',data:{url:'./'}}))}catch{}});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.openWindow('./'))});
// Deliberately no offline caching of authenticated student/guardian records.
