'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../src/database.cjs'),Delivery=require('../src/legacy-push-delivery-live.cjs');
const Review=require('../src/legacy-push-review-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:7,role:'teacher'};
function harness(opts={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log,schemaReady:Delivery.schemaReady};
 const calls=[],receipts=opts.receipts??[{state:'accepted',idle_seconds:950}],
  audits=opts.audits??[{action:'push_processing_claimed',age_seconds:950}];
 const db={async execute(sql,args=[]){calls.push({sql,args});
  return [{affectedRows:opts.affectedRows??1}];
 }};
 D.tx=async(_pool,fn)=>fn(db);
 D.one=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('COUNT(*) AS n FROM notification_outbox'))return {n:1};
  if(sql.includes('FROM notification_outbox WHERE id=? FOR UPDATE'))
   return opts.state===null?null:{id:12,state:opts.state||'processing'};
  throw Error('unexpected D.one '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes("FROM notification_outbox WHERE state='processing'"))
   return [{id:12,event_key:'truancy',attempts:1,created_at:'2026-11-08T00:00:00Z',queued_seconds:1800}];
  if(sql.includes('SELECT state,COUNT(*) AS n FROM notification_outbox'))
   return opts.outboxCounts??[{state:'queued',n:3},{state:'sent',n:2},{state:'processing',n:1}];
  if(sql.includes('SELECT r.state,COUNT(*) AS n FROM push_delivery_receipts'))
   return opts.providerCounts??[{state:'accepted',n:2},{state:'failed',n:1},{state:'pending',n:1}];
  if(sql.includes('FROM push_delivery_receipts'))return receipts.map(x=>({...x,outbox_id:12}));
  if(sql.includes('FROM audit_logs'))return audits.map(x=>({...x,entity_id:'12'}));
  throw Error('unexpected D.rows '+sql);
 };
 D.log=async(_db,actor,action,entity,id)=>calls.push({audit:{actor,action,entity,id}});
 Delivery.schemaReady=async()=>opts.schemaReady!==false;
 return {calls,restore(){Object.assign(D,{one:old.one,rows:old.rows,tx:old.tx,log:old.log});Delivery.schemaReady=old.schemaReady}};
}
test('Admin overview shows receipt counts and event type without names or endpoints',async()=>{
 const h=harness({receipts:[
  {state:'accepted',idle_seconds:910},{state:'failed',idle_seconds:910},
  {state:'pending',idle_seconds:910}
 ]});
 try{
  const v=await Review.overview({},admin);
  assert.equal(v.total,1);
  assert.equal(v.items[0].can_finalize,false);
  assert.equal(v.items[0].reason,'provider_outcome_uncertain');
  assert.deepEqual(v.items[0].receipts,{accepted:1,failed:1,invalid:0,pending:1,retry:0});
  assert.equal(v.items[0].event_key,'truancy');
  assert.deepEqual(v.summary.outbox,{queued:3,processing:1,sent:2,failed:0});
  assert.deepEqual(v.summary.provider,{pending:1,retry:0,accepted:2,invalid:0,failed:1});
  assert.equal(v.summary.days,7);
  assert.equal(JSON.stringify(v).includes('recipient_id'),false);
  assert.equal(JSON.stringify(v).includes('endpoint'),false);
  assert.match(h.calls.find(x=>x.sql?.includes('FROM notification_outbox WHERE state')&&x.sql.includes('LIMIT')).sql,/LIMIT 40/);
 }finally{h.restore()}
});
test('provider summary is empty when receipt schema is missing but outbox states remain visible',async()=>{
 const h=harness({schemaReady:false});
 try{
  const data=await Review.overview({},admin);
  assert.equal(data.receipt_schema_ready,false);
  assert.equal(data.summary.outbox.queued,3);
  assert.deepEqual(data.summary.provider,{pending:0,retry:0,accepted:0,invalid:0,failed:0});
  assert.ok(!h.calls.some(x=>x.sql?.includes('SELECT r.state,COUNT(*)')));
 }finally{h.restore()}
});
test('unauthorized teacher/student cannot list, acknowledge or finalize Push jobs',async()=>{
 const h=harness();
 try{
  for(const user of [teacher,{id:8,role:'student'}]){
   await assert.rejects(()=>Review.overview({},user),{status:403,code:'forbidden'});
   await assert.rejects(()=>Review.action({},user,12,'ack',{reason:'checking_device'}),{status:403});
   await assert.rejects(()=>Review.action({},user,12,'finalize',{reason:'receipts_verified'}),{status:403});
  }
  assert.equal(h.calls.length,0);
 }finally{h.restore()}
});
test('Admin acknowledgement logs reason but leaves original processing state intact',async()=>{
 const h=harness();
 try{
  const v=await Review.action({},admin,12,'ack',{reason:'outcome_unknown'});
  assert.deepEqual(v,{ok:true,id:12,state:'processing',reviewed:true});
  assert.ok(h.calls.some(x=>x.audit?.action==='push_review_ack_outcome_unknown'&&x.audit.actor===1));
  assert.equal(h.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
  assert.equal(h.calls.some(x=>/\b(sendNotification|DELETE|INSERT INTO notification_outbox)\b/.test(x.sql||'')),false);
 }finally{h.restore()}
});
test('Admin finalizes only old verified receipts and stores an audit trail',async()=>{
 for(const [receipts,expected] of [
  [[{state:'accepted',idle_seconds:1001}], 'sent'],
  [[{state:'failed',idle_seconds:1001},{state:'invalid',idle_seconds:1001}], 'failed']]){
  const h=harness({receipts});
  try{
   const v=await Review.action({},admin,12,'finalize',{reason:'receipts_verified'});
   assert.equal(v.state,expected);
   const update=h.calls.find(x=>x.sql?.startsWith('UPDATE notification_outbox'));
   assert.deepEqual(update.args,[expected,'12']);
   assert.match(update.sql,/state='processing'/);
   assert.ok(h.calls.some(x=>x.audit?.action==='push_review_verified_'+expected));
   assert.equal(h.calls.some(x=>/DELETE FROM|sendNotification/.test(x.sql||'')),false);
  }finally{h.restore()}
 }
});
test('pending, retry, missing or newly updated receipts cannot be force-closed',async()=>{
 for(const [receipts,expected] of [
  [[{state:'pending',idle_seconds:1001}],'push_review_provider_outcome_uncertain'],
  [[{state:'retry',idle_seconds:1001}],'push_review_provider_outcome_uncertain'],

  [[{state:'accepted',idle_seconds:30}],'push_review_receipt_recently_changed']]){
  const h=harness({receipts});
  try{
   await assert.rejects(()=>Review.action({},admin,12,'finalize',{reason:'receipts_verified'}),
    {status:409,code:expected});
   assert.equal(h.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
  }finally{h.restore()}
 }
});
test('fresh claims and old jobs without claim/ack audit remain held',async()=>{
 for(const audits of [
  [{action:'push_processing_claimed',age_seconds:50}], []]){
  const h=harness({audits});
  try{
   await assert.rejects(()=>Review.action({},admin,12,'finalize',{reason:'receipts_verified'}),
    {status:409,code:'push_review_review_age_unverified'});
   assert.equal(h.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
  }finally{h.restore()}
 }
 const h=harness({audits:[{action:'push_review_ack_checking_provider',age_seconds:1000}]});
 try{assert.equal((await Review.action({},admin,12,'finalize',{reason:'receipts_verified'})).state,'sent')}
 finally{h.restore()}
});
test('invalid payloads and already-completed jobs are never modified',async()=>{
 const h=harness({state:'sent'});
 try{
  for(const b of [{reason:'unknown'},{reason:'receipts_verified',retry:true},{}])
   await assert.rejects(()=>Review.action({},admin,12,'finalize',b),{status:400});
  await assert.rejects(()=>Review.action({},admin,12,'ack',{reason:'checking_device'}),
   {status:409,code:'push_job_no_longer_processing'});
  assert.equal(h.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
 }finally{h.restore()}
});
test('stale evidence and failed CAS updates cannot bypass transaction guard',async()=>{
 const h=harness({affectedRows:0});
 try{
  await assert.rejects(()=>Review.action({},admin,12,'finalize',{reason:'receipts_verified'}),
   {status:409,code:'push_job_no_longer_processing'});
  assert.equal(h.calls.some(x=>x.audit?.action?.startsWith('push_review_verified')),false);
 }finally{h.restore()}
});
test('Admin-only original notification UI adds review panel, never a send-again action',async()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/notification-settings.js'),'utf8');
 const ui=Live.cleanLiveUi('notification-settings.js',original);
 assert.match(ui,/RD_PUSH_ADMIN_REVIEW_V1/);
 assert.match(ui,/\/api\/admin\/push\/review/);
 assert.doesNotMatch(original,/RD_PUSH_ADMIN_REVIEW_V1/);
 assert.equal(Live.cleanLiveUi('notification-settings.js',ui),ui);
 assert.doesNotThrow(()=>new Function(ui.replace(/^export /gm,'')));
 const factory=new Function('document',ui.replace(/^export /gm,'')+'\nreturn createNotificationSettings;')({
  querySelector:()=>null,querySelectorAll:()=>[]
 });
 const loads=[];
 const fake=(role)=>{
  let html='';
  const app=factory({
   api:async endpoint=>{
    loads.push(endpoint);
    if(endpoint.includes('/api/admin/push/review'))return {items:[{id:12,event_key:'late',reason:'provider_outcome_uncertain',
     receipts:{accepted:0,pending:1},can_finalize:false,has_review:false}],total:1,receipt_schema_ready:true,
     summary:{days:7,outbox:{queued:4,processing:1,sent:2,failed:3},
      provider:{accepted:2,failed:1,invalid:1,pending:1,retry:0}}};
    return endpoint.includes('/api/dashboard')?{alerts:0}:{items:[]};
   },
   pwaTools:{check:async()=>({canPush:true,enabled:true,subscribed:false,permission:'granted',installed:false})},
   mount:s=>{html=s},toast:()=>{},safeRun:()=>{},showTab:()=>{},
   getAlerts:()=>0,getTab:()=> 'notifications',getRole:()=>role
  });
  return app.load().then(()=>html);
 };
 const adminHtml=await fake('admin');
 assert.match(adminHtml,/Push ที่ต้องตรวจสอบ \(Admin\)/);
 assert.match(adminHtml,/ผลส่ง Push ช่วง 7 วันล่าสุด/);
 assert.match(adminHtml,/คิวรอส่ง 4/);
 assert.match(adminHtml,/กำลังประมวลผล 1/);
 assert.match(adminHtml,/รับคำขอ 2/);
 assert.match(adminHtml,/ผู้ให้บริการรับคำขอไม่เท่ากับยืนยันว่ามือถือแสดง/);
 assert.match(adminHtml,/data-push-review-ack="12"/);
 assert.doesNotMatch(adminHtml,/data-push-review-finalize="12"/);
 assert.doesNotMatch(adminHtml,/data-push-review-retry|data-push-review-resend|data-push-review-requeue/);
 const count=loads.filter(s=>s==='/api/admin/push/review').length;
 assert.equal(count,1);
 const teacherHtml=await fake('teacher');
 assert.doesNotMatch(teacherHtml,/Push ที่ต้องตรวจสอบ \(Admin\)/);
 assert.equal(loads.filter(s=>s==='/api/admin/push/review').length,1);
});
test('Legacy Admin review bridge checks active session, CSRF and action allowlist',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',csrf='e'.repeat(64),calls=[];
 let role='admin';
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const data=String(url).endsWith('/api/me')?{ok:true,account:{id:1,role},csrf}:{ok:true};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://school.example'+prefix+'compat-preview.js'}},
  location:{origin:'https://school.example',href:'https://school.example'+prefix},
  URL,Headers,Response,console});
 assert.equal((await window.fetch(prefix+'api/admin/push/review')).status,200);
 assert.deepEqual(calls.map(x=>x.url),[prefix+'api/me',prefix+'api/legacy-preview/admin/push/review']);
 calls.length=0;
 assert.equal((await window.fetch(prefix+'api/admin/push/review/12/ack',
  {method:'POST',body:JSON.stringify({reason:'checking_provider'}),
   headers:{Authorization:'Bearer-old'}})).status,200);
 assert.deepEqual(calls.map(x=>x.url),[prefix+'api/me',prefix+'api/legacy-preview/admin/push/review/12/ack']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 calls.length=0;role='teacher';
 assert.equal((await window.fetch(prefix+'api/admin/push/review/12/finalize',
  {method:'POST',body:JSON.stringify({reason:'receipts_verified'})})).status,403);
 assert.equal(calls.length,1);
});

test('claimed jobs with no receipt cannot have contacted the provider and may be safely closed failed',async()=>{
 const h=harness({receipts:[]});
 try{
  const list=await Review.overview({},admin);
  assert.equal(list.items[0].can_finalize,true);
  assert.equal(list.items[0].proposed_state,'failed');
  assert.equal(list.items[0].reason,'no_provider_attempt');
  const result=await Review.action({},admin,12,'finalize',{reason:'receipts_verified'});
  assert.equal(result.state,'failed');
  assert.equal(result.provider_receipts.accepted,0);
  assert.ok(h.calls.some(x=>x.audit?.action==='push_review_verified_failed'));
 }finally{h.restore()}
 const old=harness({receipts:[],audits:[{action:'push_review_ack_outcome_unknown',age_seconds:1200}]});
 try{
  await assert.rejects(()=>Review.action({},admin,12,'finalize',{reason:'receipts_verified'}),
   {status:409,code:'push_review_no_delivery_receipts'});
 }finally{old.restore()}
});
