'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const Devices=require('../src/legacy-push-devices-live.cjs');
const Ui=require('../src/rd-care-push-diagnostics-ui.cjs');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/notification-settings.js'),'utf8');
const served=Live.cleanLiveUi('notification-settings.js',original);
const clean=s=>s.replace(/^export /gm,'');

test('staff notification center serves per-device summaries without claiming handset display',()=>{
 assert.match(served,/RD_CARE_PUSH_DEVICE_RESULTS_V1/);
 assert.match(served,/receiptState==='partial'/);
 assert.match(served,/receiptState==='pending'/);
 assert.match(served,/receiptCounts/);
 assert.match(served,/ไม่ใช่หลักฐานว่าแจ้งเตือนแสดงบนมือถือ/);
 assert.equal(Live.cleanLiveUi('notification-settings.js',served),served);
 assert.equal(Ui.patch(served),served);
 assert.doesNotThrow(()=>new Function(clean(served)));
 assert.doesNotMatch(original,/RD_CARE_PUSH_DEVICE_RESULTS_V1/);
});
async function draw(receiptState,receiptCounts){
 const document={querySelector:()=>null,querySelectorAll:()=>[]};
 const factory=new Function('document',clean(served)+'\nreturn createNotificationSettings;')(document);
 let html='';
 const panel=factory({
  api:async url=>{
   if(url.startsWith('/api/dashboard'))return {alerts:1};
   if(url==='/api/truancy/advisor')return {items:[]};
   if(url==='/api/push/diagnostics')return {
    vapid:{ready:true,code:'ready'},registeredDevices:2,
    dispatcher:{ready:true,configured:true,code:'recent_dispatch_run',lastRun:new Date().toISOString()},
    recent:{event_key:'truancy',state:'sent',receiptState,receiptCounts,providerStatus:null}
   };
   throw Error('unexpected endpoint '+url);
  },
  pwaTools:{check:async()=>({canPush:true,subscribed:true,enabled:true,
   deliveryReady:true,installed:true,permission:'granted'})},
  mount:x=>{html=x},toast:()=>{},safeRun:x=>x(),
  showTab:()=>{},getAlerts:()=>0,getTab:()=> 'notifications',getRole:()=> 'teacher'
 });
 await panel.load();
 return html;
}
test('partial delivery explicitly shows accepted and rejected per-device evidence',async()=>{
 const counts={accepted:1,failed:1,invalid:0,pending:0,retry:0};
 const markup=await draw('partial',counts);
 assert.match(markup,/รับคำขอเพียงบางอุปกรณ์/);
 assert.match(markup,/รับคำขอ 1 · ไม่สำเร็จ 1/);
 assert.doesNotMatch(markup,/ผู้ให้บริการรับคำขอ Push แล้ว \(ยังไม่ยืนยันว่า/);
});
test('pending device prevents dashboard from showing all delivered',async()=>{
 const counts={accepted:1,failed:0,invalid:0,pending:1,retry:0};
 const markup=await draw('pending',counts);
 assert.match(markup,/ยังมีผลตอบรับจากผู้ให้บริการที่ไม่แน่นอน/);
 assert.match(markup,/ยังไม่แน่ชัด 1/);
 assert.doesNotMatch(markup,/รับคำขอเพียงบางอุปกรณ์/);
});
test('no receipt is not mistaken for accepted; all accepted means provider only',async()=>{
 const empty=await draw(null,{accepted:0,failed:0,invalid:0,pending:0,retry:0});
 assert.match(empty,/คิวระบุว่าส่งแล้ว แต่ยังไม่มีหลักฐานตอบรับรายอุปกรณ์/);
 const ok=await draw('accepted',{accepted:2,failed:0,invalid:0,pending:0,retry:0});
 assert.match(ok,/ผู้ให้บริการรับคำขอ Push แล้ว/);
 assert.match(ok,/ไม่ใช่หลักฐานว่าแจ้งเตือนแสดงบนมือถือ/);
});
test('receiptSummary does not expose recipient endpoint, account or subscription ID',()=>{
 const data=Devices.summarizeReceipts([
  {state:'accepted',http_status:201,account_id:13,endpoint:'https://private.example'},
  {state:'failed',http_status:429,subscription_id:32,error_code:'provider_rate_limited'}
 ]);
 assert.equal(data.receiptState,'partial');
 assert.equal(data.providerStatus,null);
 const output=JSON.stringify(data);
 for(const value of ['https://private.example','account_id','subscription_id'])
  assert.ok(!output.includes(value));
});
