'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Live=require('../src/legacy-live-ui.cjs');
const adapter=require('../src/rd-care-portal-one-tap-push-live.cjs');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/guardian-push.js'),'utf8');
const served=Live.cleanLiveUi('guardian-push.js',original);

function scenario({role='student',permission='default',failFirst=false,failAll=false,deliveryReady=true}={}){
 const updates=[],messages=[],elements=new Map();
 let prompts=0,subscriptions=0,writes=0,owned=false;
 const sub={endpoint:'https://push.example.invalid/device',toJSON:()=>({
  endpoint:'https://push.example.invalid/device',keys:{p256dh:'test',auth:'test'}})};
 let browserSub=null;
 const registration={active:{},pushManager:{
  async getSubscription(){return browserSub},
  async subscribe(){subscriptions++;browserSub=sub;return sub}
 }};
 const n={userAgent:'iPhone',standalone:true,
  serviceWorker:{async getRegistration(){return registration},ready:Promise.resolve(registration)}};
 const notification={permission,requestPermission(){
  prompts++;this.permission='granted';return Promise.resolve('granted');
 }};
 const ctx={navigator:n,window:{isSecureContext:true,PushManager:function(){},Notification:notification},
  Notification:notification,matchMedia:()=>({matches:true}),
  document:{querySelector(){return null}},
  atob:x=>Buffer.from(x,'base64').toString('binary'),Uint8Array,
  setTimeout,clearTimeout,Promise,console};
 vm.runInNewContext(served.replace(/^export /gm,'')+
  '\nthis.__createPortalPush=createPortalPush;',ctx,{timeout:2000});
 const select=sel=>{
  if(!elements.has(sel))elements.set(sel,{disabled:false,textContent:'',addEventListener(){}});
  return elements.get(sel);
 };
 const call=async (url)=>{
  if(url.endsWith('/config'))return {enabled:true,publicKey:'AQAB',delivery_ready:deliveryReady};
  if(url.endsWith('/subscribe')){
   writes++;
   if(failAll||(failFirst&&writes===1))throw Error('transient first write');
   owned=true;return {ok:true,subscribed:true};
  }
  if(url.endsWith('/status'))return {subscribed:owned};
  throw Error('Unexpected URL: '+url);
 };
 const portal=ctx.__createPortalPush({call,select,message:m=>messages.push(m),role});
 const getters={prompts:()=>prompts,subscriptions:()=>subscriptions,writes:()=>writes,owned:()=>owned};
 return {portal,notification,elements,messages,updates,getters};
}
test('student and guardian: one trusted tap asks OS permission, subscribes and verifies ownership',async()=>{
 assert.match(served,/RD_CARE_PORTAL_ONE_TAP_PUSH_V2/);
 assert.equal(adapter.patch(served),served,'served adapter must be idempotent');
 assert.doesNotMatch(original,/RD_CARE_PORTAL_ONE_TAP_PUSH_V2/);
 for(const role of ['student','guardian']){
  const f=scenario({role});
  const job=f.portal.enable();
  assert.equal(f.getters.prompts(),1,'must request permission before first await');
  const result=await job;
  assert.equal(result.subscribed,true);
  assert.equal(f.getters.subscriptions(),1);
  assert.equal(f.getters.writes(),1);
  assert.equal(f.getters.owned(),true);
  assert.match(f.elements.get('#'+role+'PushStatus').textContent,/เปิดรับ Push/);
  assert.equal(f.elements.get('#'+role+'PushEnable').disabled,true);
 }
});
test('permission already granted: still registers without asking OS again',async()=>{
 const f=scenario({permission:'granted'});
 const result=await f.portal.enable();
 assert.equal(result.subscribed,true);
 assert.equal(f.getters.prompts(),0);
});
test('transient save error automatically retries and verifies ownership, no manual recovery click',async()=>{
 const f=scenario({failFirst:true});
 const result=await f.portal.enable();
 assert.equal(result.subscribed,true);
 assert.equal(f.getters.writes(),2);
 assert.equal(f.getters.prompts(),1,'retry must not re-request OS permission');
});
test('failed server registration never claims success and gives a retryable error',async()=>{
 const f=scenario({failAll:true});
 await assert.rejects(f.portal.enable(),/transient first write/);
 assert.equal(f.getters.writes(),2,'retry only once');
 assert.equal(f.getters.owned(),false);
 assert.match(f.elements.get('#studentPushStatus').textContent,/ไม่สำเร็จ/);
 assert.equal(f.elements.get('#studentPushEnable').disabled,false);
});
test('provider/dispatcher not ready does not falsify server enrollment',async()=>{
 const f=scenario({deliveryReady:false});
 const result=await f.portal.enable();
 assert.equal(result.subscribed,true);
 assert.equal(result.delivery_ready,false);
 assert.match(f.elements.get('#studentPushStatus').textContent,/รอเปิดบริการจัดส่ง/);
});
test('no false success when subscription cannot be confirmed',async()=>{
 const code=served;
 assert.match(code,/owned\?\.subscribed!==true/);
 assert.match(code,/throw savedError\|\|Error/);
 assert.doesNotMatch(code,/progress\('สมัครรับการแจ้งเตือนสำเร็จ'\)/);
});
test('portal used a versioned guardian module; advanced recovery remains optional',()=>{
 const live=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(live,/guardian-push\.js\?rd_care_onetap=20261127_v4/);
 assert.match(live,/rd-care-portal-one-tap-push-live\.cjs/);
 const diagnostics=fs.readFileSync(path.resolve(__dirname,'../src/legacy-account-push-recovery.js'),'utf8');
 assert.match(diagnostics,/มีปัญหาการแจ้งเตือน\? ตรวจสอบเพิ่มเติม/);
 const entry=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-portal-entry.js'),'utf8');
 assert.match(entry,/result\?\.subscribed!==true/);
 assert.match(entry,/20261127_push_login_v12/);
});
