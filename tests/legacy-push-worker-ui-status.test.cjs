'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');

const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/notification-settings.js'),'utf8');
const transformed=Live.cleanLiveUi('notification-settings.js',source);
test('Original notification module remains unchanged while served UI shows real worker state',()=>{
 assert.doesNotMatch(source,/RD_PUSH_WORKER_STATUS_V54/);
 assert.match(transformed,/RD_PUSH_WORKER_STATUS_V54/);
 assert.match(transformed,/dispatcher_no_heartbeat/);
 assert.match(transformed,/dispatcher_heartbeat_stale/);
 assert.match(transformed,/บันทึกการทำงานล่าสุด \(เวลาไทย\)/);
 assert.equal(Live.cleanLiveUi('notification-settings.js',transformed),transformed);
 assert.doesNotThrow(()=>new Function(transformed.replace(/^export /gm,'')));
});

const factory=new Function('document',transformed.replace(/^export /gm,'')+
 '\nreturn createNotificationSettings;')({querySelector:()=>null});
async function show(code,{unavailable=false,ready=code==='recent_dispatch_run'}={}){
 let markup='';
 const diag={
  vapid:{ready:true,code:'ready'},registeredDevices:2,
  dispatcher:{ready,configured:code!=='dispatcher_not_active',code,
   lastRun:'2026-11-07T15:00:00.000Z'},
  recent:{event_key:'attendance_reminder',state:'queued'}
 };
 const panel=factory({
  api:async endpoint=>{
   if(endpoint.startsWith('/api/push/diagnostics')){
    if(unavailable)throw Error('offline');
    return diag;
   }
   if(endpoint.startsWith('/api/dashboard'))return {alerts:0};
   if(endpoint.startsWith('/api/truancy/advisor'))return {items:[]};
   return {items:[]};
  },
  pwaTools:{check:async()=>({canPush:true,enabled:true,deliveryReady:ready,
   subscribed:true,permission:'granted',installed:true})},
  mount:value=>{markup=value;},toast:()=>{},safeRun:()=>{},showTab:()=>{},
  getAlerts:()=>0,getTab:()=> 'notifications'
 });
 await panel.load();
 return markup;
}
test('staff screen distinguishes worker heartbeat from VAPID registration and queued notification',async()=>{
 const recent=await show('recent_dispatch_run');
 assert.match(recent,/ตัวส่ง Push ทำงานล่าสุดแล้ว/);
 assert.match(recent,/สถานะคิวแจ้งเตือนล่าสุด: อยู่ในคิวรอส่ง/);
 assert.match(recent,/บันทึกการทำงานล่าสุด \(เวลาไทย\)/);
 assert.match(recent,/id="rdTestPush" class="button"[^>]*>🔔/);
 assert.doesNotMatch(recent,/id="rdTestPush" class="button" disabled/);
 for(const [code,message] of [
  ['dispatcher_no_heartbeat','ยังไม่พบประวัติการทำงาน'],
  ['dispatcher_heartbeat_stale','ไม่พบการทำงานล่าสุด'],
  ['dispatcher_not_active','ยังไม่ได้เปิดบริการจัดส่ง Push'],
  ['cutover_required','ยังไม่ได้กำหนดเวลาเริ่มส่ง Push']
 ]){
  const html=await show(code);
  assert.match(html,new RegExp(message));
  assert.match(html,/id="rdTestPush" class="button" disabled/);
 }
});
test('when diagnostics fail UI reports unavailable instead of falsely saying Push is ready',async()=>{
 const html=await show('recent_dispatch_run',{unavailable:true});
 assert.match(html,/ยังตรวจสอบตัวส่ง Push ไม่สำเร็จ/);
 assert.match(html,/id="rdTestPush" class="button" disabled/);
 assert.match(html,/บันทึกการทำงานล่าสุด \(เวลาไทย\): ไม่มีข้อมูล/);
});
