'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const entry=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-portal-entry.js'),'utf8');
const start=entry.indexOf("const RD_PORTAL_PUSH_BUILD=");
const end=entry.indexOf('// Stable, portal-only fallback',start);
if(start<0||end<0)throw Error('direct_portal_push_implementation_missing');
const section=entry.slice(start,end);

function fixture({role='student',permission='default',denied=false,standalone=true,
 failFirst=false,failAll=false,bridge=true,deliveryReady=false}={}){
 const calls=[],stages=[],counts={permission:0,subscribe:0,save:0,verify:0};
 let owned=false,browserSubscription=null;
 const subscription={endpoint:'https://push.example.invalid/device',
  toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'test',auth:'test'}}}};
 const reg={active:{},pushManager:{
  async getSubscription(){return browserSubscription},
  async subscribe(){counts.subscribe++;browserSubscription=subscription;return subscription}
 }};
 const navigator={standalone,userAgent:'iPhone',serviceWorker:{
  async getRegistration(){return reg},async register(){return reg},ready:Promise.resolve(reg)
 }};
 const Notification={permission,requestPermission(){
  counts.permission++;this.permission=denied?'denied':'granted';
  return Promise.resolve(this.permission);
 }};
 const status={textContent:''},info={hidden:true,textContent:''};
 const root={querySelector(){return status}};
 if(bridge)root.__rdCarePortalPushCall=async(accountRole,action,body)=>{
  assert.equal(accountRole,role);
  calls.push(action);
  if(action==='config')return {enabled:true,publicKey:'AQAB',delivery_ready:deliveryReady};
  if(action==='subscribe'){
   counts.save++;
   if(failAll||(failFirst&&counts.save===1))throw Error('server_save_failed');
   assert.equal(body.endpoint,subscription.endpoint);
   owned=true;return {subscribed:true};
  }
  if(action==='status'){
   counts.verify++;
   assert.equal(body.endpoint,subscription.endpoint);
   return {subscribed:owned};
  }
  throw Error('unsupported_action');
 };
 const ctx={root,navigator,Notification,window:{
  isSecureContext:true,PushManager:function(){},matchMedia:()=>({matches:standalone})
 },document:{querySelector(){return info}},
  setTimeout,clearTimeout,atob:v=>Buffer.from(v,'base64').toString('binary'),
  Uint8Array,Promise,console};
 vm.runInNewContext(section+'\nthis.__enroll=rdPortalPushEnroll;',ctx,{timeout:2000});
 return {enroll:ctx.__enroll,counts,calls,info,status,stages,Notification};
}
test('actual user tap asks iPhone immediately, enrolls once, verifies ownership and returns delivery state',async()=>{
 for(const role of ['student','guardian']){
  const f=fixture({role});
  const pending=f.enroll(role);
  assert.equal(f.counts.permission,1,'permission request must happen synchronously');
  const result=await pending;
  assert.equal(result.subscribed,true);
  assert.equal(result.delivery_ready,false,'do not claim push delivery');
  assert.equal(f.counts.subscribe,1);
  assert.equal(f.counts.save,1);
  assert.equal(f.counts.verify,1);
  assert.deepEqual(f.calls,['config','subscribe','status']);
  assert.match(f.info.textContent,/รอเปิดบริการส่งแจ้งเตือน/);
 }
});
test('a transient server failure retries without asking iOS permission again',async()=>{
 const f=fixture({failFirst:true});
 assert.equal((await f.enroll('student')).subscribed,true);
 assert.equal(f.counts.permission,1);
 assert.equal(f.counts.subscribe,1);
 assert.equal(f.counts.save,2);
 assert.equal(f.counts.verify,2);
});
test('two failed server saves never report success and leave an understandable stage',async()=>{
 const f=fixture({failAll:true});
 await assert.rejects(f.enroll('student'),/server_save_failed/);
 assert.equal(f.counts.save,2);
 assert.match(f.info.textContent,/05\/05.*ไม่สำเร็จ/);
 assert.doesNotMatch(f.info.textContent,/สมัครรับ Push กับบัญชีนี้สำเร็จ/);
});
test('no bridge or no Home Screen app cannot request permission',()=>{
 const stale=fixture({bridge:false});
 assert.throws(()=>stale.enroll('student'),/คนละรุ่น/);
 assert.equal(stale.counts.permission,0);
 const web=fixture({standalone:false});
 assert.throws(()=>web.enroll('student'),/หน้าจอโฮม/);
 assert.equal(web.counts.permission,0);
});
test('iPhone refusal never registers subscription or reports success',async()=>{
 const f=fixture({denied:true});
 await assert.rejects(f.enroll('guardian'),/ไม่ได้อนุญาต/);
 assert.equal(f.counts.permission,1);
 assert.equal(f.counts.subscribe,0);
 assert.equal(f.counts.save,0);
 assert.match(f.info.textContent,/01\/05.*ไม่สำเร็จ/);
});
test('LIVE portal connects only authenticated roles to the entry-owned API bridge',()=>{
 const live=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(live,/__rdCarePortalPushCall=/);
 assert.match(live,/state\.account\.role!==role/);
 assert.match(live,/\['config','subscribe','status'\]/);
 assert.match(live,/enable:\(\)=>root\.__rdCarePortalPushEnroll\(role\)/);
 assert.match(entry,/rd_portal_direct','20261127_push_login_v12'/);
 assert.match(entry,/ระบบแจ้งเตือนรุ่น 20261127-12/);
 assert.doesNotMatch(section,/localStorage|sessionStorage|document\.cookie/);
});
