'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const UI=require('../src/legacy-live-ui.cjs');
const original=name=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',name),'utf8');
function transformed(name){
 const source=UI.cleanLiveUi(name,original(name));
 assert.equal(UI.cleanLiveUi(name,source),source,'adapter idempotent: '+name);
 return source;
}
test('PWA device check does not wait forever on serviceWorker.ready when no registration exists',async()=>{
 const script=transformed('pwa-client.js');
 assert.match(script,/navigator\.serviceWorker\.getRegistration\?\.\(\)/);
 assert.doesNotMatch(script,/navigator\.serviceWorker\.ready/);
 assert.match(script,/if\(!registration\?\.pushManager\)/);
 assert.match(script,/timeoutMs:4500/);
 const pendingReady=new Promise(()=>{});
 let queries=0,readyAccess=0;
 const worker={getRegistration:async()=>{queries++;return null}};
 Object.defineProperty(worker,'ready',{get(){readyAccess++;return pendingReady}});
 const window={addEventListener(){},matchMedia:()=>({matches:false}),PushManager:function(){},
  Notification:function(){},isSecureContext:true};
 const navigator={serviceWorker:worker,standalone:false};
 const context={window,navigator,Notification:{permission:'default'},console,Uint8Array,atob};
 vm.runInNewContext(script.replace(/\bexport /g,'')+'\nthis.create=createPwaTools;',context);
 const api=async url=>{assert.equal(url,'/api/push/config');return {enabled:true,delivery_ready:false,publicKey:'abc'}};
 const pwa=context.create({api,toast(){}});
 const result=await Promise.race([
  pwa.check(),new Promise(resolve=>setTimeout(()=>resolve('timed_out'),125))
 ]);
 assert.notEqual(result,'timed_out','notification menu may not await an absent service worker');
 assert.equal(result.canPush,true);
 assert.equal(result.subscribed,false);
 assert.equal(result.enabled,true);
 assert.equal(readyAccess,0);
 assert.ok(queries>0);
 assert.equal(await pwa.disable(),false);
 assert.deepEqual(JSON.parse(JSON.stringify(await pwa.testPush())),
  {accepted:false,code:'device_not_registered'});
});
test('staff notification panel renders the existing page title immediately before async status checks',async()=>{
 const script=transformed('notification-settings.js');
 assert.match(script,/rd-notification-loading/);
 assert.match(script,/timeoutMs:4500/);
 assert.match(script,/getTab\(\)!=='notifications'/);
 const rendered=[];
 let resolveCheck;
 const pwa={check:()=>new Promise(r=>resolveCheck=r),install:async()=>{},enable:async()=>{},
  disable:async()=>{},testPush:async()=>({accepted:false})};
 const context={Intl,console,setTimeout:()=>0,document:{querySelector:()=>null}};
 vm.runInNewContext(script.replace(/\bexport /g,'')+'\nthis.create=createNotificationSettings;',context);
 let tab='notifications';
 const panel=context.create({api:async()=>({alerts:0,items:[],vapid:{ready:false,code:'missing_settings',missing:['RD_VAPID_PUBLIC']}}),
  pwaTools:pwa,mount:html=>rendered.push(html),toast(){},
  safeRun:fn=>fn(),showTab(){},getAlerts:()=>0,getTab:()=>tab});
 const promise=panel.load();
 assert.equal(rendered.length,1);
 assert.match(rendered[0],/🔔 ศูนย์แจ้งเตือน/);
 resolveCheck({installed:false,canPush:false,canInstall:false,permission:'unsupported',subscribed:false,enabled:false});
 await promise;
 assert.equal(rendered.length,2);
 assert.match(rendered[1],/id="rdPushDiagnostics"/);
 assert.match(rendered[1],/ตรวจสอบปัญหาการแจ้งเตือน/);
 assert.match(rendered[1],/เบราว์เซอร์นี้ไม่รองรับ/);
});
test('late Notification Center network replies cannot overwrite a different active menu',async()=>{
 const script=transformed('notification-settings.js');
 const context={Intl,console,setTimeout:()=>0,document:{querySelector:()=>null}};
 vm.runInNewContext(script.replace(/\bexport /g,'')+'\nthis.create=createNotificationSettings;',context);
 let resolveCheck,active='notifications',html=[];
 const panel=context.create({
  api:async()=>({alerts:0,items:[],vapid:{ready:false}}),
  pwaTools:{check:()=>new Promise(r=>resolveCheck=r)},
  mount:x=>html.push(x),safeRun:()=>{},toast(){},showTab(){},getAlerts:()=>0,
  getTab:()=>active
 });
 const promise=panel.load();
 assert.equal(html.length,1);
 active='attendance';
 resolveCheck({installed:false,canPush:false,enabled:false,permission:'unsupported'});
 await promise;
 assert.equal(html.length,1,'the pending notification load must not render over attendance');
});
test('staff app passes active tab to notification module while original RAR remains untouched',()=>{
 const originalApp=original('app.js');
 const served=transformed('app.js');
 assert.match(served,/getAlerts:\(\)=>state\.stats\?\.alerts\|\|0,getTab:\(\)=>state\.tab/);
 assert.doesNotMatch(originalApp,/getAlerts:\(\)=>state\.stats\?\.alerts\|\|0,getTab:/);
 assert.match(served,/\['notifications','ศูนย์แจ้งเตือน','🔔'\]/);
});
