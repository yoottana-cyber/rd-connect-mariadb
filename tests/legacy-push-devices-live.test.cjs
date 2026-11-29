'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../src/legacy-push-devices-live.cjs'),D=require('../src/database.cjs');
const staff={id:1,role:'teacher'},student={id:11,role:'student'},guardian={id:12,role:'guardian'};
const endpoint='https://fcm.googleapis.com/fcm/send/example-registration';
const pair=crypto.createECDH('prime256v1');
pair.generateKeys();
// Node ECDH.getPrivateKey() can omit a leading zero (~1/256 of generated
// keys). VAPID configuration requires exactly 32 bytes: avoid flaky CI.
while(pair.getPrivateKey().length!==32)pair.generateKeys();
const env={RD_VAPID_PUBLIC:pair.getPublicKey().toString('base64url'),
 RD_VAPID_PRIVATE:pair.getPrivateKey().toString('base64url'),
 RD_VAPID_SUBJECT:'mailto:rd-connect@school.example'};
const publicKey=crypto.createECDH('prime256v1');publicKey.generateKeys();
const subscription={endpoint,keys:{p256dh:publicKey.getPublicKey().toString('base64url'),
 auth:crypto.randomBytes(16).toString('base64url')},expirationTime:null};
function rig(opts={}){
 const saved={one:D.one,rows:D.rows,log:D.log},calls=[];
 const db={async execute(sql,args=[]){
  calls.push({kind:'execute',sql,args});return [{affectedRows:opts.affected??1,insertId:9}];
 }};
 D.one=async(_db,sql,args=[])=>{
  calls.push({kind:'one',sql,args});
  if(sql.includes('COUNT(*) AS n FROM push_subscriptions'))return {n:opts.devices??2};
  if(sql.includes('FROM push_subscriptions WHERE account_id'))return opts.owner===false?null:{id:99};
  if(sql.includes('FROM push_subscriptions WHERE endpoint_hash'))return opts.prior||null;
  if(sql.includes('FROM notification_outbox'))return opts.last||null;
  throw Error('unknown one query '+sql);
 };
 D.rows=async()=>{throw Error('unexpected rows')};
 D.log=async(_db,...args)=>{calls.push({kind:'audit',args})};
 return {db,calls,restore(){Object.assign(D,saved)}};
}
test('VAPID public/private pair and subject validated offline; no secrets returned by config',()=>{
 const v=P.vapid(env);assert.equal(v.ready,true);assert.equal(v.code,'ready');
 assert.deepEqual(P.vapid({}).missing,['RD_VAPID_PUBLIC','RD_VAPID_PRIVATE','RD_VAPID_SUBJECT']);
 assert.equal(P.vapid({...env,RD_VAPID_SUBJECT:'invalid'}).code,'invalid_subject');
 assert.equal(P.vapid({...env,RD_VAPID_PRIVATE:'oops'}).code,'invalid_keypair');
 const different=crypto.createECDH('prime256v1');different.generateKeys();
 while(different.getPrivateKey().length!==32)different.generateKeys();
 assert.equal(P.vapid({...env,RD_VAPID_PRIVATE:different.getPrivateKey().toString('base64url')}).code,
  'keypair_mismatch');
 const cfg=P.config(student,env);
 assert.equal(cfg.enabled,true);assert.equal(cfg.delivery_ready,false);
 assert.equal(cfg.dispatcher_ready,false);
 assert.equal(cfg.publicKey,env.RD_VAPID_PUBLIC);
 assert.equal(JSON.stringify(cfg).includes(env.RD_VAPID_PRIVATE),false);
 assert.equal(P.config(student,{}).enabled,false);
});
test('registration validation rejects insecure endpoints and malformed keys or body',()=>{
 assert.equal(P.bodySubscription(subscription).endpoint,endpoint);
 for(const ep of ['http://example.org/push','https://localhost/push',
  'https://127.0.0.1/push','https://user:pass@example.com/push',
  'https://10.0.0.1/push','https://example.com/push#fragment','not-a-url']){
  assert.throws(()=>P.endpoint(ep));
 }
 for(const val of [
  {...subscription,keys:{p256dh:'broken',auth:'bad'}},
  {...subscription,keys:{p256dh:'broken',auth:subscription.keys.auth}},
  {...subscription,foo:12},
  {...subscription,keys:{...subscription.keys,extra:'secret'}},
  {endpoint,keys:null}
 ])assert.throws(()=>P.bodySubscription(val));
 assert.throws(()=>P.bodyEndpoint({endpoint,extra:1}));
 assert.equal(P.bodyEndpoint({endpoint}),endpoint);
});
test('device status is limited to current login endpoint and has no cross-account lookup',async()=>{
 for(const own of [true,false]){
  const r=rig({owner:own});
  try{
   const st=await P.status(r.db,guardian,{endpoint});
   assert.equal(st.subscribed,own);
   const row=r.calls.find(x=>x.kind==='one');
   assert.deepEqual(row.args,['12',crypto.createHash('sha256').update(endpoint).digest('hex')]);
   assert.match(row.sql,/account_id=\? AND endpoint_hash=\? AND active=1/);
  }finally{r.restore()}
 }
});
test('opt-in records subscription to current session account; reports transfer but not delivery',async()=>{
 const r=rig({prior:{account_id:10}});
 try{
  const data=await P.subscribe(r.db,student,subscription,env);
  assert.equal(data.ok,true);
  assert.equal(data.subscribed,true);
  assert.equal(data.delivery_ready,false);
  assert.equal(data.moved_from_other_account,true);
  const write=r.calls.find(x=>x.kind==='execute');
  assert.match(write.sql,/INSERT INTO push_subscriptions/);
  assert.match(write.sql,/ON DUPLICATE KEY UPDATE account_id=VALUES/);
  assert.equal(write.args[0],'11');
  assert.equal(write.args[1],crypto.createHash('sha256').update(endpoint).digest('hex'));
  assert.equal(write.args[3],subscription.keys.p256dh);
  assert.ok(r.calls.filter(x=>x.kind==='audit').length===1);
  assert.equal(JSON.stringify(r.calls.filter(x=>x.kind==='audit')).includes(endpoint),false);
 }finally{r.restore()}
});
test('no usable server key prevents register even after browser consent',async()=>{
 const r=rig();
 try{
  await assert.rejects(()=>P.subscribe(r.db,student,subscription,{}),{code:'push_vapid_not_ready'});
  assert.equal(r.calls.length,0);
 }finally{r.restore()}
});
test('unsubscribe can deactivate only current account device; does not touch other subscribers',async()=>{
 const r=rig();
 try{
  const out=await P.unsubscribe(r.db,guardian,{endpoint});
  assert.equal(out.changed,true);assert.equal(out.subscribed,false);
  const write=r.calls.find(x=>x.kind==='execute');
  assert.match(write.sql,/WHERE account_id=\? AND endpoint_hash=\? AND active=1/);
  assert.equal(write.args[0],'12');
  assert.equal(r.calls.filter(x=>x.kind==='audit').length,1);
 }finally{r.restore()}
});
test('push test refuses to send when delivery is not explicitly enabled',async()=>{
 const r=rig();
 try{
  const msg=await P.test(r.db,student,{endpoint});
  assert.deepEqual(msg,{accepted:false,code:'database_not_allowed',providerStatus:null});
  assert.ok(!r.calls.some(x=>x.kind==='execute'||x.kind==='audit'));
 }finally{r.restore()}
 const notMine=rig({owner:false});
 try{
  const fail=await P.test(notMine.db,student,{endpoint});
  assert.equal(fail.code,'device_not_registered');
 }finally{notMine.restore()}
});
test('read-only diagnostics describe this staff account, not other students or credentials',async()=>{
 const r=rig({devices:3,last:{event_key:'truancy',state:'queued',created_at:'2026-11-05T08:00:00Z'}});
 try{
  const d=await P.diagnostics(r.db,staff,env);
  assert.equal(d.vapid.ready,true);
  assert.equal(d.dispatcher.ready,false);
  assert.equal(d.registeredDevices,3);
  assert.equal(d.recent.state,'queued');
  assert.equal(d.recent.providerStatus,null);
  assert.equal(JSON.stringify(d).includes(env.RD_VAPID_PRIVATE),false);
  assert.equal(r.calls.filter(x=>x.kind==='execute').length,0);
  for(const q of r.calls)assert.deepEqual(q.args,['1']);
 }finally{r.restore()}
});
test('student and guardian cannot access staff delivery diagnostics',async()=>{
 const r=rig();
 try{
  for(const u of [student,guardian])await assert.rejects(()=>P.diagnostics(r.db,u,env),
   {code:'forbidden'});
  assert.equal(r.calls.length,0);
 }finally{r.restore()}
});
test('Original PWA account-aware Push routes use HttpOnly cookie and CSRF for staff/student/guardian',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='c'.repeat(64);
 for(const [role,baseRoute,me] of [
  ['teacher','push','me'],
  ['student','portal/student-push','portal/auth/me'],
  ['guardian','portal/push','portal/auth/me']
 ]){
  const calls=[];
  const win={fetch:async(url,init={})=>{
   const route=String(url).slice((base+'api/').length);
   calls.push({route,init});
   const body=route===me?{ok:true,account:{id:9,role,username:'x'},csrf}:
    route.endsWith('/config')?{enabled:true,publicKey:'public',delivery_ready:false}:
    route.endsWith('/status')?{subscribed:true}:{ok:true};
   return new Response(JSON.stringify(body),{status:200,
    headers:{'Content-Type':'application/json'}});
  }};
  vm.runInNewContext(src,{window:win,
   document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
   location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
   URL,Headers,Response,console});
  const config=await win.fetch(base+'api/'+baseRoute+'/config');
  assert.equal((await config.json()).enabled,true);
  const status=await win.fetch(base+'api/'+baseRoute+'/status',{
   method:'POST',headers:{Authorization:'Bearer not-a-real-secret'},body:JSON.stringify({endpoint})});
  assert.equal((await status.json()).subscribed,true);
  assert.deepEqual(calls.map(x=>x.route),[
   'legacy-preview/push/config',me,'legacy-preview/push/status'
  ]);
  assert.equal(calls[2].init.credentials,'same-origin');
  assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
  assert.equal(calls[2].init.headers.has('Authorization'),false);
 }
});
test('portal cross-role Push subscription action is denied without upstream register call',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[];
 const win={fetch:async(url)=>{
  calls.push(String(url));
  return new Response(JSON.stringify({account:{id:9,role:'guardian'},csrf:'e'.repeat(64)}),{
   headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(src,{window:win,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const denied=await win.fetch(base+'api/portal/student-push/subscribe',{
  method:'POST',body:JSON.stringify(subscription)});
 assert.equal(denied.status,403);
 assert.deepEqual(calls,[base+'api/portal/auth/me']);
});
test('served original staff and portal Push menus distinguish enrolled devices from active dispatcher',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 for(const [filename,patterns] of [
  ['pwa-client.js',[/RD_PUSH_DEVICE_OWNERSHIP_V38/,/\/api\/push\/status/,/deliveryReady:remote\.delivery_ready===true/]],
  ['guardian-push.js',[/RD_PUSH_PORTAL_DISPATCH_STATUS_V38/,/รอเปิดบริการจัดส่ง/,/!config\.delivery_ready/]],
  ['notification-settings.js',[/RD_PUSH_STAFF_STATUS_V38/,/บริการจัดส่ง Push ยังไม่เปิด/,/!diagnostics\?\.dispatcher\?\.ready/]]
 ]){
  const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/'+filename),'utf8');
  const served=Live.cleanLiveUi(filename,original);
  for(const pattern of patterns)assert.match(served,pattern);
  assert.equal(Live.cleanLiveUi(filename,served),served);
  assert.doesNotThrow(()=>new Function(served.replace(/^export /gm,'')));
 }
});
test('server connects native and legacy Push routes without enabling automatic lab dispatch',()=>{
 const srv=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(srv,/legacy-preview\\\/\)\?push/);
 assert.match(srv,/PushDevices\.status\(db,u,await reqBody\(req\)\)/);
 assert.match(srv,/PushDevices\.diagnostics\(db,u,cfg\.env\)/);
 assert.match(srv,/PushDevices\.test\(db,u,await reqBody\(req\),cfg\.env\)/);
 const worker=fs.readFileSync(path.resolve(__dirname,'../scripts/push-dispatch.cjs'),'utf8');
 assert.match(worker,/RD_PUSH_DISPATCH_CONFIRM!=='ALLOW_LAB_SYNTHETIC_PUSH_ONLY'/);
});


test('enabled self-device Push test sends a real provider request once without student data',async()=>{
 const original={one:D.one,log:D.log};const calls=[];let rate=false;
 const live={...env,RD_DB_NAME:'ratsadaa_rebuild_lab',RD_OPERATION_MODE:'live',
  RD_PUSH_DELIVERY_ENABLED:'1',RD_PUSH_DISPATCH_CONFIRM:'ENABLE_SCHOOL_REBUILD_DELIVERY',
  RD_PUSH_CUTOVER_AFTER_UTC:'2026-11-06T03:24:56Z'};
 const db={async execute(sql,args){calls.push({kind:'write',sql,args});return [{affectedRows:1}]}};
 D.one=async(_db,sql,args)=>{
  calls.push({kind:'read',sql,args});
  if(sql.includes('FROM push_subscriptions WHERE account_id'))return {
   id:99,endpoint,p256dh:subscription.keys.p256dh,auth:subscription.keys.auth};
  if(sql.includes('FROM audit_logs'))return rate?{id:1}:null;
  if(sql.includes('JOIN accounts a ON a.id=s.account_id'))return {id:99};
  throw Error('unexpected query '+sql);
 };
 D.log=async()=>{calls.push({kind:'audit'});rate=true};
 try{
  let sends=0;
  const send=async(sub,payload,options)=>{
   sends++;
   assert.equal(sub.endpoint,endpoint);
   assert.deepEqual(JSON.parse(payload),{kind:'push_test',audience:'student'});
   assert.equal(options.TTL,60);
   return {statusCode:201};
  };
  const first=await P.test(db,student,{endpoint},live,send);
  assert.deepEqual(first,{accepted:true,code:'provider_accepted',providerStatus:201});
  assert.equal(sends,1);
  assert.equal(calls.filter(x=>x.kind==='audit').length,1);
  const again=await P.test(db,student,{endpoint},live,send);
  assert.deepEqual(again,{accepted:false,code:'push_test_rate_limited',providerStatus:null});
  assert.equal(sends,1);
  assert.equal(calls.some(x=>x.kind==='write'),false,'self-test must not mutate attendance or scores');
 }finally{D.one=original.one;D.log=original.log}
});
test('self-device Push test handles expired endpoints without affecting other accounts',async()=>{
 const original={one:D.one,log:D.log};
 const live={...env,RD_DB_NAME:'ratsadaa_rebuild_lab',RD_OPERATION_MODE:'live',
  RD_PUSH_DELIVERY_ENABLED:'1',RD_PUSH_DISPATCH_CONFIRM:'ENABLE_SCHOOL_REBUILD_DELIVERY',
  RD_PUSH_CUTOVER_AFTER_UTC:'2026-11-06T03:24:56Z'};
 const sqls=[];
 const db={async execute(sql,args){sqls.push({sql,args});return [{affectedRows:1}]}};
 D.one=async(_db,sql)=>{
  if(sql.includes('FROM push_subscriptions WHERE account_id'))return {id:99,endpoint,
   p256dh:subscription.keys.p256dh,auth:subscription.keys.auth};
  if(sql.includes('FROM audit_logs'))return null;
  if(sql.includes('JOIN accounts a'))return {id:99};
  throw Error('unexpected query '+sql);
 };
 D.log=async()=>{};
 try{
  const r=await P.test(db,guardian,{endpoint},live,async()=>{throw Object.assign(Error('gone'),{statusCode:410})});
  assert.equal(r.accepted,false);
  assert.equal(r.providerStatus,410);
  const revoked=sqls.find(x=>x.sql.includes('UPDATE push_subscriptions SET active=0'));
  assert.deepEqual(revoked.args,[99,'12']);
 }finally{D.one=original.one;D.log=original.log}
});


test('live portal Push enrolls a student even when no Service Worker had registered',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/guardian-push.js'),'utf8');
 const served=Live.cleanLiveUi('guardian-push.js',original);
 assert.match(served,/RD_PORTAL_PUSH_ENROLL_V48/);
 assert.equal(Live.cleanLiveUi('guardian-push.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^export /gm,'')));
 const events=[],messages=[],elements={};
 for(const key of ['Status','Enable','Disable','Test'])elements['#studentPush'+key]={
  textContent:'',disabled:false,addEventListener(type,callback){this.listener=callback}
 };
 const device={
  endpoint,keys:subscription.keys,toJSON(){return subscription}
 };
 let installedSubscription=null;
 const registration={active:{},pushManager:{
  async getSubscription(){events.push('subscription-check');return installedSubscription},
  async subscribe({userVisibleOnly,applicationServerKey}){
   events.push('browser-subscribe');
   assert.equal(userVisibleOnly,true);
   assert.equal(applicationServerKey.length,65);
   installedSubscription=device;
   return device;
  }
 }};
 let installedRegistration=null;
 const navigator={userAgent:'Android',serviceWorker:{
  async getRegistration(){events.push('get-registration');return installedRegistration},
  async register(path){events.push('register:'+path);installedRegistration=registration;return registration},
  ready:new Promise(()=>{})
 }};
 const notification={permission:'default',async requestPermission(){
  events.push('permission-request');this.permission='granted';return 'granted';
 }};
 const calls=[];
 const call=async(route,options={})=>{
  calls.push({route,options});
  if(route.endsWith('/config'))return {enabled:true,publicKey:env.RD_VAPID_PUBLIC};
  if(route.endsWith('/subscribe'))return {ok:true};
  if(route.endsWith('/status'))return {subscribed:true};
  throw Error('unexpected '+route);
 };
 const context={window:{isSecureContext:true,PushManager:{},Notification:notification},
  navigator,Notification:notification,matchMedia:()=>({matches:false}),atob:x=>Buffer.from(x,'base64').toString('binary'),
  console,setTimeout};
 vm.runInNewContext(served.replace(/^export /gm,''),context);
 const push=context.createPortalPush({call,select:id=>elements[id]||null,
  message:(m,bad)=>messages.push({m,bad}),role:'student'});
 await push.enable();
 assert.ok(events.includes('register:./sw.js'),'missing worker is registered on demand');
 assert.ok(events.indexOf('permission-request')<events.indexOf('register:./sw.js'));
 assert.equal(events.filter(x=>x==='browser-subscribe').length,1);
 assert.equal(calls.filter(x=>x.route==='/api/portal/student-push/subscribe').length,1);
 assert.equal(elements['#studentPushStatus'].textContent.includes('เปิดรับ Push'),true);
 assert.ok(messages.some(x=>x.m.includes('เปิดรับการแจ้งเตือนบนอุปกรณ์นี้เรียบร้อยแล้ว')));
});

test('live portal Push registration failure ends with visible error instead of hanging',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const source=Live.cleanLiveUi('guardian-push.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/guardian-push.js'),'utf8'));
 const status={textContent:''},events=[];
 const navigator={userAgent:'Android',serviceWorker:{
  async getRegistration(){return null},
  async register(){events.push('attempt-registration');return {active:null,pushManager:{}}},
  ready:new Promise(()=>{})
 }};
 const notification={permission:'granted',async requestPermission(){return 'granted'}};
 const context={window:{isSecureContext:true,PushManager:{},Notification:notification},
  navigator,Notification:notification,matchMedia:()=>({matches:false}),
  atob:x=>Buffer.from(x,'base64').toString('binary'),
  setTimeout(fn,ms){return setTimeout(fn,Math.min(ms,20))},clearTimeout,console};
 vm.runInNewContext(source.replace(/^export /gm,''),context);
 const push=context.createPortalPush({
  call:async route=>{events.push(route);if(route.endsWith('/config'))
   return {enabled:true,publicKey:env.RD_VAPID_PUBLIC};
   throw Error('unexpected request');},
  select:id=>id==='#guardianPushStatus'?status:null,
  message:()=>{},role:'guardian'
 });
 await assert.rejects(()=>push.enable(),/Service Worker ไม่พร้อม|Service Worker ยังไม่พร้อม/);
 assert.equal(events.filter(x=>x==='attempt-registration').length,1);
 assert.ok(!events.includes('/api/portal/push/subscribe'));
 assert.match(status.textContent,/Service Worker ยังไม่พร้อม|Service Worker ไม่พร้อม/);
});


test('student Push status does not hang forever when iPhone subscription lookup stalls',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/guardian-push.js'),'utf8');
 const served=Live.cleanLiveUi('guardian-push.js',original);
 const portal=Live.cleanLiveUi('portal-ui.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8'));
 assert.match(served,/RD_PORTAL_PUSH_STATUS_V49/);
 assert.match(portal,/guardian-push\.js\?rd_care_onetap=20261127_v4/);
 assert.doesNotThrow(()=>new Function(served.replace(/^export /gm,'')));
 let messages=[],timeoutCalls=0;
 const elements={};
 for(const key of ['Status','Enable','Disable','Test'])
  elements['#studentPush'+key]={textContent:'',disabled:false,addEventListener(_type,callback){this.click=callback}};
 const context={window:{isSecureContext:true,PushManager:{},Notification:{permission:'granted'}},
  navigator:{userAgent:'iPhone',standalone:true,serviceWorker:{
   getRegistration:async()=>new Promise(()=>{}),
   ready:new Promise(()=>{})
  }},Notification:{permission:'granted',requestPermission:async()=> 'granted'},
  matchMedia:()=>({matches:true}),atob:x=>Buffer.from(x,'base64').toString('binary'),
  setTimeout(callback){timeoutCalls++;callback();return 1},clearTimeout(){},console};
 vm.runInNewContext(served.replace(/^export /gm,''),context);
 const push=context.createPortalPush({
  call:async route=>{
   if(route.endsWith('/config'))return {enabled:true,publicKey:env.RD_VAPID_PUBLIC,delivery_ready:true};
   throw Error('unexpected route: '+route);
  },
  select:id=>elements[id]||null,
  message:(message,bad)=>messages.push({message,bad}),role:'student'
 });
 push.bind();
 assert.match(elements['#studentPushStatus'].textContent,/กำลังตรวจสอบการสมัครรับ Push/);
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(elements['#studentPushStatus'].textContent,/ตรวจสอบ Push ไม่สำเร็จ.*ใช้เวลานานเกินไป/);
 assert.equal(elements['#studentPushTest'].disabled,true);
 assert.equal(elements['#studentPushEnable'].disabled,false,'user can retry');
 assert.ok(timeoutCalls>0);
});

test('iPhone Push enrollment reports an actionable status when VAPID configuration never replies',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const served=Live.cleanLiveUi('guardian-push.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/guardian-push.js'),'utf8'));
 const element={textContent:''},errors=[];
 const notif={permission:'granted',requestPermission:async()=> 'granted'};
 const context={window:{isSecureContext:true,PushManager:{},Notification:notif},
  navigator:{userAgent:'iPhone',standalone:true,serviceWorker:{
   getRegistration:async()=>({active:{},pushManager:{getSubscription:async()=>null}})
  }},Notification:notif,matchMedia:()=>({matches:true}),
  atob:x=>Buffer.from(x,'base64').toString('binary'),
  setTimeout(callback){callback();return 1},clearTimeout(){},console};
 vm.runInNewContext(served.replace(/^export /gm,''),context);
 const push=context.createPortalPush({role:'student',
  call:async()=>new Promise(()=>{}),select:id=>id==='#studentPushStatus'?element:null,
  message:(m,bad)=>errors.push([m,bad])});
 await assert.rejects(()=>push.enable(),/ตรวจสอบการตั้งค่า Push ไม่สำเร็จ/);
 assert.match(element.textContent,/สมัครรับการแจ้งเตือนไม่สำเร็จ: ตรวจสอบการตั้งค่า Push ไม่สำเร็จ/);
});
