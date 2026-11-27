'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto');
const Preview=require('../src/legacy-preview.cjs');
const addonPath=path.resolve(__dirname,'../src/legacy-account-push-recovery.js');
const portalPath=path.resolve(__dirname,'../legacy-original-web/portal-ui.js');
function served(name,mode='live'){
 const observed={status:0,headers:{},body:''};
 const success=Preview.preview({method:'GET'},{
  writeHead(code,headers){observed.status=code;observed.headers=headers},
  end(data){observed.body=String(data||'')}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
   RD_OPERATION_MODE:mode}
 },()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data:"}),
 (res,status,body)=>{observed.status=status;observed.body=JSON.stringify(body);return true});
 assert.equal(success,true);
 return observed;
}
test('isolated mobile Push recovery is an optional LIVE-only script, never a portal login import',()=>{
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/script type="module" src="\.\/app\.js(?:\?[^"]*)?"/);
 assert.match(html.body,/account-password-addon\.js\?rd_pwd=20261106_iso1/);
 assert.match(html.body,/<script defer src="\.\/account-push-recovery\.js\?rd_push=20261127_compact_v1"><\/script>/);
 const page=served('portal-ui.js');
 assert.equal(page.status,200);
 assert.doesNotMatch(page.body,/account-push-recovery/);
 assert.doesNotMatch(fs.readFileSync(portalPath,'utf8'),/account-push-recovery/,
  'original school RAR assets must remain unchanged');
 const script=served('account-push-recovery.js');
 assert.equal(script.status,200);
 assert.equal(script.headers['Content-Type'],'application/javascript; charset=utf-8');
 assert.equal(script.headers['Cache-Control'],'no-store');
 assert.doesNotThrow(()=>new Function(script.body));
 const lab=served('index.html','lab'),labScript=served('account-push-recovery.js','lab');
 assert.doesNotMatch(lab.body,/account-push-recovery/);
 assert.equal(labScript.status,404);
});
function node(tag){
 return {tag,children:[],dataset:{},style:{},hidden:false,disabled:false,
  textContent:'',events:{},isConnected:true,
  append(...children){this.children.push(...children)},
  prepend(el){this.children.unshift(el)},
  setAttribute(k,v){this[k]=v},
  addEventListener(k,fn){this.events[k]=fn},
  insertAdjacentElement(where,el){this.inserted=el;this.insertPosition=where}
 };
}
function harness(accountRole='student',sessionRole=accountRole){
 const s=fs.readFileSync(addonPath,'utf8');
 const called=[],created=[];
 const panel=node('section'),oldPush=node('section');
 const account=node('section');
 account.closest=()=>({dataset:{role:accountRole}});
 account.querySelector=key=>{
  if(key==='[data-rd-push-recovery]')return oldPush.inserted||null;
  if(key==='.rd-portal-push-settings')return oldPush;
  return null;
 };
 const root={querySelector:key=>key==='[data-portal-panel="account"]'?account:null};
 const doc={
  currentScript:{src:'https://ratsada.ac.th/web/rd-connect-rebuild-lab/account-push-recovery.js'},
  createElement(tag){const x=node(tag);created.push(x);return x},
  querySelector:key=>key==='#app'?root:null
 };
 account.ownerDocument=doc;
 const subData={endpoint:'https://push.example.test/fcm/foo',
  keys:{p256dh:'abcd',auth:'abcd'},expirationTime:null};
 let registered=null,subscriber=null,permissionCount=0,subscribed=false;
 const key=crypto.createECDH('prime256v1');
 key.generateKeys();
 const pub=key.getPublicKey().toString('base64url');
 const registration={
  active:{},pushManager:{
   async getSubscription(){called.push('getSubscription');return subscriber},
   async subscribe(opts){
    called.push('subscribeBrowser');
    assert.equal(opts.userVisibleOnly,true);
    assert.equal(opts.applicationServerKey.length,65);
    subscriber={endpoint:subData.endpoint,toJSON(){return subData}};
    return subscriber;
   }
  }
 };
 const navigator={
  userAgent:'iPhone',
  standalone:true,
  serviceWorker:{
   async getRegistration(){called.push('getRegistration');return registered},
   async register(filepath,opts){
    called.push('registerSW');
    assert.equal(filepath,'./sw.js');assert.equal(opts.updateViaCache,'none');
    registered=registration;
    return registered;
   },
   ready:Promise.resolve(registration)
  }
 };
 const notification={permission:'default',requestPermission(){
  permissionCount++;called.push('requestPermission');
  this.permission='granted';return Promise.resolve('granted');
 }};
 const window={Notification:notification,PushManager:function(){},
  isSecureContext:true,matchMedia:()=>({matches:true})};
 const fetch=async (url,init={})=>{
  const route=new URL(url).pathname;
  called.push(route);
  let response;
  if(route.endsWith('/portal/auth/me'))
   response={account:{id:17,role:sessionRole}};
  else if(route.endsWith('/config'))
   response={enabled:true,delivery_ready:true,publicKey:pub};
  else if(route.endsWith('/subscribe')){
   subscribed=true;response={ok:true,subscribed:true};
  }
  else if(route.endsWith('/status'))
   response={subscribed};
  else if(route.endsWith('/test'))
   response={accepted:true,code:'provider_accepted',providerStatus:201};
  else throw Error('Unexpected fetch '+route);
  return new Response(JSON.stringify(response),{
   status:200,headers:{'Content-Type':'application/json'}
  });
 };
 vm.runInNewContext(s,{
  document:doc,navigator,Notification:notification,window,fetch,
  URL,Uint8Array,atob:x=>Buffer.from(x,'base64').toString('binary'),
  setTimeout,clearTimeout,Response,MutationObserver:class{observe(){}},
  console,Set
 });
 return {
  called,oldPush,panel,created,notification,
  get permissionCount(){return permissionCount},
  get subscribed(){return subscribed},
  async flush(){await new Promise(resolve=>setTimeout(resolve,20))}
 };
}
test('iPhone student recovery explicitly enrolls account-owned device and tests provider acceptance',async()=>{
 const x=harness('student');
 await x.flush();
 const section=x.oldPush.inserted;
 assert.ok(section,'the authenticated student account receives the optional panel');
 const [heading,description,open,details]=section.children;
 assert.equal(heading.textContent,'การตรวจสอบเพิ่มเติม');
 assert.equal(heading.hidden,true);
 assert.equal(open.textContent,'มีปัญหาการแจ้งเตือน? ตรวจสอบเพิ่มเติม');
 assert.equal(details.hidden,true);
 assert.equal(x.permissionCount,0,'opening the portal never requests push permission');
 open.events.click();
 await x.flush();
 const [status,actions]=details.children;
 assert.match(status.textContent,/ยังไม่ได้อนุญาต/);
 const [verify,enable,testButton]=actions.children;
 assert.equal(enable.disabled,false);
 assert.equal(testButton.disabled,true);
 enable.events.click();
 await x.flush();
 assert.equal(x.permissionCount,1,'permission is asked once after explicit click');
 assert.equal(x.subscribed,true);
 assert.ok(x.called.includes('registerSW'));
 assert.ok(x.called.includes('subscribeBrowser'));
 assert.ok(x.called.some(c=>c.endsWith('/portal/student-push/subscribe')));
 assert.ok(x.called.some(c=>c.endsWith('/portal/student-push/status')));
 assert.match(status.textContent,/สมัครรับ Push กับบัญชีนี้สำเร็จ/);
 assert.equal(testButton.disabled,false);
 testButton.events.click();
 await x.flush();
 assert.ok(x.called.some(c=>c.endsWith('/portal/student-push/test')));
 assert.match(status.textContent,/ผู้ให้บริการรับคำขอแล้ว กรุณาดูข้อความแจ้งเตือนบนอุปกรณ์นี้/);
 assert.equal(verify.disabled,false);
});
test('guardian portal uses guardian routes and remains hidden on mismatched or staff sessions',async()=>{
 const g=harness('guardian');
 await g.flush();
 assert.ok(g.oldPush.inserted);
 const [,,open,details]=g.oldPush.inserted.children;
 open.events.click();await g.flush();
 const [status,controls]=details.children;
 controls.children[1].events.click();await g.flush();
 assert.match(status.textContent,/สมัครรับ Push กับบัญชีนี้สำเร็จ/);
 assert.ok(g.called.some(q=>q.endsWith('/portal/push/subscribe')));
 assert.ok(!g.called.some(q=>q.endsWith('/portal/student-push/subscribe')));
 const mismatch=harness('student','guardian');
 await mismatch.flush();
 assert.equal(mismatch.oldPush.inserted,undefined);
 const staff=harness('staff','staff');
 await staff.flush();
 assert.equal(staff.oldPush.inserted,undefined);
});
test('the standalone recovery cannot record an endpoint or send without a user action',async()=>{
 const x=harness('student');await x.flush();
 assert.equal(x.permissionCount,0);
 assert.equal(x.called.some(q=>q.endsWith('/subscribe')),false);
 assert.equal(x.called.some(q=>q.endsWith('/test')),false);
 const source=fs.readFileSync(addonPath,'utf8');
 assert.doesNotMatch(source,/localStorage|sessionStorage|console\.log\(.*endpoint/);
 assert.match(source,/providerStatus/);
 assert.match(source,/credentials:'same-origin'/);
});
