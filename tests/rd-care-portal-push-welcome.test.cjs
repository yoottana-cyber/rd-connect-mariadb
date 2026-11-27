'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const entry=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-portal-entry.js'),'utf8');
const from=entry.indexOf('function installPortalPushWelcome(){');
const stop=entry.indexOf('installPortalPushWelcome();',from);
if(from<0||stop<0)throw Error('portal_welcome_install_missing');
const source=entry.slice(from,stop+'installPortalPushWelcome();'.length);

function run({role='student',os='Android',installed=true,subscribed=false,oldPrompt=false,direct=false,pending=false,unverified=false}={}){
 const elements=new Map(),scheduled=[],saved=new Map(),state={enableClick:0};
 const status={textContent:subscribed?'อุปกรณ์นี้เปิดรับ Push นักเรียนแล้ว':'ยังไม่ได้เปิดรับ Push'};
 const enable={disabled:false,click(){state.enableClick++}};
 const profile={dataset:{role}},controls=new Map();
 let current=null,callback=null;
 const root={querySelector(sel){
  if(sel==='.rd-portal-mobile[data-role]'||sel==='.rd-portal-mobile[data-role="'+role+'"]')return profile;
  if(sel==='#'+role+'PushStatus')return status;
  if(sel==='#'+role+'PushEnable')return enable;
  return null;
 }};
 if(direct){root.__rdCarePortalPushCall=()=>Promise.resolve({});
 root.__rdCarePortalPushEnroll=(accountRole)=>{
  assert.equal(accountRole,role);
  state.directClick=(state.directClick||0)+1;
  return pending?new Promise(()=>{}):Promise.resolve(unverified?true:{subscribed:true,delivery_ready:true});
 };}
 function button(sel){
  if(!controls.has(sel))controls.set(sel,{hidden:true,textContent:'',listeners:{},
   addEventListener(type,listener){this.listeners[type]=listener}});
  return controls.get(sel);
 }
 const document={body:{append(dialog){current=dialog;dialog.isConnected=true}},
  querySelector(sel){
   if(sel==="[data-rd-push-intro]")return oldPrompt?{dataset:{}}:current;
   if(sel==="[data-rd-push-intro]:not([data-rd-push-fallback])")
    return oldPrompt?{dataset:{}}:null;
   return null;
  },
  createElement(){
   return {dataset:{},innerHTML:'',setAttribute(){},isConnected:false,
    querySelector:button,remove(){current=null;this.isConnected=false}};
  }};
 const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
 const context={root,document,localStorage:storage,Notification:{permission:'default'},
  navigator:{userAgent:os==='iPad'?'Mozilla/5.0 (Macintosh; Intel Mac OS X)':'Android',
   platform:os==='iPad'?'MacIntel':'Linux',maxTouchPoints:os==='iPad'?5:0,
   standalone:installed},
  window:{matchMedia:()=>({matches:installed})},
  MutationObserver:class{constructor(cb){callback=cb}observe(){}},
  setTimeout(fn){scheduled.push(fn);return scheduled.length},
  clearTimeout(){},Date,console};
 vm.runInNewContext(source,context,{timeout:2000});
 return {state,controls,saved,status,enable,root,document,
  get current(){return current},
  rerender(){callback()},
  flush(){while(scheduled.length)scheduled.shift()()}};
}

test('first authenticated student/guardian dashboard gets a Push CTA without network status call',()=>{
 for(const role of ['student','guardian']){
  const device=run({role,direct:true});
  assert.equal(device.current,null);
  device.flush();
  assert.ok(device.current,'show invitation for '+role);
  assert.match(device.current.innerHTML,/อนุญาตการแจ้งเตือน/);
  assert.equal(device.state.enableClick,0,'do not ask permission without user tap');
  device.controls.get('[data-rd-push-accept]').listeners.click();
  assert.equal(device.state.directClick,1,'trusted tap calls the direct role-scoped registration');
  device.status.textContent='อุปกรณ์นี้เปิดรับ Push '+role+'แล้ว';
  device.rerender();
  assert.equal(device.current,null,'close after account-specific enrollment confirmed');
 }
});
test('never invite an already registered account or duplicate the original popup',()=>{
 const subscribed=run({subscribed:true});subscribed.flush();
 assert.equal(subscribed.current,null);
 const original=run({oldPrompt:true});original.flush();
 assert.equal(original.current,null);
});
test('snooze does not permanently opt-in and never alters staff app',()=>{
 const device=run();
 device.flush();
 device.controls.get('[data-rd-push-later]').listeners.click();
 assert.equal(device.current,null);
 device.rerender();
 device.flush();
 assert.equal(device.current,null,'snoozed for 24 hours');
 assert.equal(device.state.enableClick,0);
 assert.match(source,/rd-care-portal-push-welcome-v6/);
 assert.doesNotMatch(source,/\/api\/auth\/|\/api\/portal\/push\/subscribe/);
});
test('iPad Safari shows Home Screen guidance and never simulates notification consent',()=>{
 const ipad=run({os:'iPad',installed:false,role:'guardian'});
 ipad.flush();
 assert.match(ipad.current.innerHTML,/วิธีติดตั้งบน iPad\/iPhone/);
 ipad.controls.get('[data-rd-push-accept]').listeners.click();
 assert.equal(ipad.state.enableClick,0);
 assert.match(ipad.controls.get('[data-rd-push-error]').textContent,/Safari/);
});
test('fallback is portal-only and is versioned independently from cached portal UI',()=>{
 assert.match(entry,/installPortalPushWelcome\(\);/);
 assert.match(entry,/rd_portal_direct','20261127_push_login_v12'/);
 assert.match(source,/document\.querySelector\('\[data-rd-push-intro\]'\)/);
 assert.match(source,/MutationObserver/);
});

test('on installed iPad/Android the trusted tap invokes portal enable() directly',()=>{
 const device=run({role:'guardian',direct:true,installed:true});
 device.flush();
 assert.ok(device.current);
 device.controls.get('[data-rd-push-accept]').listeners.click();
 assert.equal(device.state.directClick,1);
 assert.equal(device.state.enableClick,0,'avoid synthetic hidden button when direct handler exists');
 assert.match(device.controls.get('[data-rd-push-error]').textContent,/01\/05 กำลังเริ่มสมัคร/);
 const live=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(live,/__rdCarePortalEnablePush/);
 assert.match(live,/state\.account\.role!==role/);
});

test('stale cached portal cannot fake iOS permission using a synthetic button click',()=>{
 const device=run({role:'guardian'});
 device.flush();
 const accept=device.controls.get('[data-rd-push-accept]');
 const help=device.controls.get('[data-rd-push-error]');
 accept.listeners.click();
 assert.equal(device.state.enableClick,0,'no synthetic button click on iOS');
 assert.match(help.textContent,/API Bridge/);
 assert.equal(accept.disabled,false,'no false loading state');
 assert.doesNotMatch(device.current.innerHTML,/ระบบแจ้งเตือนรุ่น/,'technical build label is hidden from pupils');
});
test('a direct but stalled enrollment can be retried after the deadline',()=>{
 const device=run({role:'student',direct:true,pending:true});
 device.flush();
 const accept=device.controls.get('[data-rd-push-accept]');
 accept.listeners.click();
 assert.equal(accept.disabled,true);
 device.flush();
 assert.ok(device.current);
 assert.match(device.controls.get('[data-rd-push-error]').textContent,/ยังไม่เสร็จ/);
 assert.equal(accept.disabled,false);
});
test('unverified enrollment result does not dismiss consent and unlocks retry',async()=>{
 const device=run({role:'student',direct:true,unverified:true});
 device.flush();
 const accept=device.controls.get('[data-rd-push-accept]');
 accept.listeners.click();
 for(let i=0;i<5;i++)await Promise.resolve();
 assert.ok(device.current);
 assert.equal(accept.disabled,false);
 assert.match(device.controls.get('[data-rd-push-error]').textContent,/ยังไม่ยืนยัน/);
});
