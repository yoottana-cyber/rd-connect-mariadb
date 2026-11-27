'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Patch=require('../src/rd-care-portal-push-intro-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const archived=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/push-intro.js'),'utf8');
const served=Patch.patch(archived);
function fixture({userAgent='Android',platform='',touch=0,installed=false,permission='default',mobile=true}={}){
 const bag=new Map(),controls=new Map();
 const doc={active:null,createElement(){
  const el={dataset:{},isConnected:false,innerHTML:'',setAttribute(){},
   querySelector(sel){
    if(!controls.has(sel))controls.set(sel,{hidden:true,disabled:false,textContent:'',
     handlers:{},addEventListener(type,fn){this.handlers[type]=fn}});
    return controls.get(sel);
   },
   remove(){this.isConnected=false;if(doc.active===this)doc.active=null}};
  return el;
 },querySelector(sel){return sel==='[data-rd-push-intro]'?doc.active:null}};
 doc.body={append(el){el.isConnected=true;doc.active=el}};
 const storage={getItem:key=>bag.get(key)||null,setItem:(key,value)=>bag.set(key,value)};
 const ctx={document:doc,localStorage:storage,navigator:{userAgent,platform,maxTouchPoints:touch,standalone:installed},
  Notification:{permission},matchMedia:query=>({matches:(query.includes('max-width')&&mobile)||installed}),
  Promise,setTimeout,clearTimeout,console:{warn(){},log(){}}};
 vm.runInNewContext(served.replace(/^export /gm,'')+
  '\nthis.__public={shouldOfferPushIntro,offerPushIntro}',ctx,{timeout:2000});
 return {doc,storage,controls,api:ctx.__public};
}
test('LIVE-only intro patches safely, keeps original immutable and portal import cache-busted',()=>{
 assert.match(served,/RD_CARE_PORTAL_PUSH_INTRO_V6/);
 assert.equal(Patch.patch(served),served);
 assert.doesNotMatch(archived,/RD_CARE_PORTAL_PUSH_INTRO_V6/);
 assert.equal(Live.cleanLiveUi('push-intro.js',archived),served);
 const portal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const livePortal=Live.cleanLiveUi('portal-ui.js',portal);
 assert.match(livePortal,/push-intro\.js\?rd_care_intro=20261127_v6/);
 assert.match(livePortal,/document\.querySelector\('\[data-rd-push-intro\]'\)\?\.remove\(\)/);
 assert.doesNotMatch(portal,/rd_care_intro=20261127_v6/);
});
test('student and guardian first login show consent CTA even if status request never finishes',async()=>{
 for(const role of ['student','guardian']){
  const f=fixture();let enabled=0,checked=0;
  const result=await f.api.offerPushIntro({role,id:17,
   check:()=>{checked++;return new Promise(()=>{})},
   enable:()=>{enabled++;return Promise.resolve({subscribed:true,delivery_ready:true})}});
  assert.equal(result,true);
  assert.equal(f.doc.active?.dataset.rdPushIntro,role);
  assert.match(f.doc.active.innerHTML,/เปิดรับแจ้งเตือน RD Care/);
  assert.equal(enabled,0,'no OS permission request before click');
  assert.ok(checked<=1);
  f.controls.get('[data-rd-push-accept]').handlers.click();
  assert.equal(enabled,1,'user gesture immediately invokes permission/enrollment');
  await Promise.resolve();await Promise.resolve();
  assert.equal(f.doc.active,null);
  assert.equal(f.api.shouldOfferPushIntro({role,id:17}),false,'do not nag after acceptance');
 }
});
test('later dismissal is account-specific; failed status check never suppresses invitation',async()=>{
 const f=fixture();
 assert.equal(await f.api.offerPushIntro({role:'student',id:12,
  check:()=>Promise.reject(Error('network offline')),enable:()=>Promise.resolve({subscribed:true,delivery_ready:true})}),true);
 assert.equal(f.doc.active?.dataset.rdPushIntro,'student');
 f.controls.get('[data-rd-push-later]').handlers.click();
 assert.equal(f.doc.active,null);
 assert.equal(f.api.shouldOfferPushIntro({role:'student',id:12}),false);
 f.storage.setItem('rd-care-push-intro-v5:student:12:web','later:'+(Date.now()-1));
 assert.equal(f.api.shouldOfferPushIntro({role:'student',id:12}),true,
  'a dismissed portal invitation must be eligible again after the 24-hour snooze');
 assert.equal(f.api.shouldOfferPushIntro({role:'student',id:13}),true);
 assert.equal(f.api.shouldOfferPushIntro({role:'guardian',id:12}),true);
});
test('iPhone Safari gives Home Screen instructions, but installed PWA click can enroll',async()=>{
 const web=fixture({userAgent:'iPhone',installed:false});
 let webEnroll=0;
 assert.equal(await web.api.offerPushIntro({role:'guardian',id:9,
  check:()=>new Promise(()=>{}),enable:()=>{webEnroll++}}),true);
 assert.match(web.doc.active.innerHTML,/วิธีติดตั้งบน iPad\/iPhone/);
 web.controls.get('[data-rd-push-accept]').handlers.click();
 assert.equal(webEnroll,0,'Safari page cannot request iPhone web Push');
 assert.match(web.controls.get('[data-rd-push-error]').textContent,/หน้าจอโฮม/);
 const installed=fixture({userAgent:'iPhone',installed:true});
 let appEnroll=0;
 assert.equal(await installed.api.offerPushIntro({role:'guardian',id:9,
  check:()=>new Promise(()=>{}),enable:()=>{appEnroll++;return Promise.resolve({subscribed:true,delivery_ready:true})}}),true);
 installed.controls.get('[data-rd-push-accept]').handlers.click();
 assert.equal(appEnroll,1);
});
test('blocked permission offers Settings help without asking OS again',async()=>{
 const f=fixture({permission:'denied'});
 let called=0;
 assert.equal(await f.api.offerPushIntro({role:'student',id:5,
  check:()=>new Promise(()=>{}),enable:()=>{called++}}),true);
 assert.match(f.doc.active.innerHTML,/วิธีเปิดสิทธิ์แจ้งเตือน/);
 f.controls.get('[data-rd-push-accept]').handlers.click();
 assert.equal(called,0);
 assert.match(f.controls.get('[data-rd-push-error]').textContent,/ตั้งค่า/);
});

test('staff retains the original readiness gate and wide-screen portal users still get one invitation',async()=>{
 const mobile=fixture();
 const staff=await mobile.api.offerPushIntro({role:'staff',id:4,
  check:()=>Promise.resolve({canPush:true,enabled:false,permission:'default',subscribed:false}),
  enable:()=>{throw Error('must not register')}});
 assert.equal(staff,false,'do not change staff Push enrollment behavior');
 assert.equal(mobile.doc.active,null);
 const wide=fixture({mobile:false});
 assert.equal(wide.api.shouldOfferPushIntro({role:'student',id:4}),true);
 assert.equal(wide.api.shouldOfferPushIntro({role:'guardian',id:4}),true);
 assert.equal(wide.api.shouldOfferPushIntro({role:'staff',id:4}),false);
 assert.equal(await wide.api.offerPushIntro({role:'guardian',id:4,
  check:()=>new Promise(()=>{}),enable:()=>Promise.resolve({subscribed:true,delivery_ready:true})}),true);
 assert.equal(wide.doc.active.dataset.rdPushIntro,'guardian');
});

test('LIVE static server never disables the Push invitation when dispatcher is off',()=>{
 const router=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(router,/if\(compat&&name==='push-intro\.js'&&cfg\.env\.RD_OPERATION_MODE!=='live'\)/);
 assert.doesNotMatch(router,/name==='push-intro\.js'&&\s*!\(cfg\.env\.RD_OPERATION_MODE==='live'&&cfg\.env\.RD_PUSH_DELIVERY_ENABLED==='1'\)/);
 assert.match(router,/if\(cfg\.env\.RD_OPERATION_MODE==='live'&&path\.extname\(file\)\.toLowerCase\(\)==='\.js'\)\s*data=Buffer\.from\(LiveUI\.cleanLiveUi\(name,data\.toString\('utf8'\)\)\)/);
 assert.match(router,/No push prompts in LAB preview/);
 assert.match(served,/if\(role==='staff'\)/);
 assert.match(served,/if\(role!=='staff'\)void Promise\.resolve\(\)\.then\(\(\)=>check\(\)\)/);
});

test('after portal login, Push invitation starts before student or guardian dashboard fetch',()=>{
 const originalPortal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const livePortal=Live.cleanLiveUi('portal-ui.js',originalPortal);
 const first=livePortal.indexOf(' async function showDashboard(){');
 const invite=livePortal.indexOf("   void offerPushIntro({role,id,check:push.introStatus",first);
 const fetchChildren=livePortal.indexOf("call('/api/portal/children')",first);
 assert.ok(first>=0&&invite>first&&fetchChildren>invite,
  'direct consent offer must run before data fetch, like staff welcomePush');
 assert.match(livePortal,/RD_PORTAL_PUSH_INTRO_UNAVAILABLE/);
 assert.match(livePortal,/\.finally\(\(\)=>\{portalPushIntroPending=false\}\)/);
 assert.match(livePortal,/document\.querySelector\('\[data-rd-push-intro\]'\)\?\.remove\(\)/);
});
test('Macintosh user agent on an iPad is identified as iPad and guided to Home Screen',async()=>{
 const ipad=fixture({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  platform:'MacIntel',touch:5,installed:false,mobile:false});
 let tries=0;
 const visible=await ipad.api.offerPushIntro({role:'guardian',id:21,
  check:()=>new Promise(()=>{}),enable:()=>{tries++;return Promise.resolve({subscribed:true,delivery_ready:true})}});
 assert.equal(visible,true);
 assert.match(ipad.doc.active.innerHTML,/วิธีติดตั้งบน iPad\/iPhone/);
 ipad.controls.get('[data-rd-push-accept]').handlers.click();
 assert.equal(tries,0,'no permission request inside a Safari tab');
 const installed=fixture({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  platform:'MacIntel',touch:5,installed:true});
 const enabled=await installed.api.offerPushIntro({role:'student',id:22,
  check:()=>new Promise(()=>{}),enable:()=>{tries++;return Promise.resolve({subscribed:true,delivery_ready:true})}});
 assert.equal(enabled,true);
 installed.controls.get('[data-rd-push-accept]').handlers.click();
 assert.equal(tries,1,'installed iPad web app can request consent after direct click');
});
test('portal boot refreshes dynamic student/guardian import and iPad installation guidance',()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-portal-entry.js'),'utf8');
 assert.match(code,/rd_portal_direct','20261127_push_login_v11'/);
 assert.match(code,/navigator\.platform==='MacIntel'&&navigator\.maxTouchPoints>1/);
 const live=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(live,/navigator\.platform==='MacIntel'&&navigator\.maxTouchPoints>1/);
});

test('student/guardian consent never closes as successful for an unverified legacy result',async()=>{
 const f=fixture({installed:true});
 assert.equal(await f.api.offerPushIntro({role:'student',id:300,
  check:()=>Promise.resolve({subscribed:false}),enable:()=>Promise.resolve(true)}),true);
 f.controls.get('[data-rd-push-accept]').handlers.click();
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.ok(f.doc.active,'not verified, so the consent sheet remains on screen');
 assert.match(f.controls.get('[data-rd-push-error]').textContent,/ยังไม่ยืนยัน/);
 assert.equal(f.controls.get('[data-rd-push-accept]').disabled,false);
});
