'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const D=require('../src/database.cjs'),Policy=require('../src/legacy-notification-policy-live.cjs');
const Delivery=require('../src/legacy-push-delivery-live.cjs');
const Devices=require('../src/legacy-push-devices-live.cjs');
const Schema=require('../scripts/schema.cjs');
const ec=crypto.createECDH('prime256v1');ec.generateKeys();
const cutover='2026-11-06T09:00:00Z';
const env={RD_OPERATION_MODE:'live',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_PUSH_DELIVERY_ENABLED:'1',RD_PUSH_DISPATCH_CONFIRM:Delivery.CONFIRM,
 RD_PUSH_CUTOVER_AFTER_UTC:cutover,
 RD_VAPID_PUBLIC:ec.getPublicKey().toString('base64url'),
 RD_VAPID_PRIVATE:ec.getPrivateKey().toString('base64url'),
 RD_VAPID_SUBJECT:'mailto:rdconnect@example.org'};
const job={id:71,recipient_id:9,recipient_role:'teacher',event_key:'truancy'};
const device={id:2,account_id:9,endpoint:'https://push.example.org/v2/opaque',
 p256dh:'opaque-public-key',auth:'opaque-secret'};
const columns=['id','outbox_id','subscription_id','state','attempts',
 'http_status','error_code','next_attempt_at','last_attempt_at','created_at','updated_at'];
const enumType="enum('pending','retry','accepted','invalid','failed')";
function rig({devices=[device],policySequence=[true],owned=true,columnsPresent=true,
 unique=true,queued=true,breakReceipt=false}={}){
 const original={one:D.one,rows:D.rows,tx:D.tx,log:D.log},savedPolicy=Policy.isEnabled;
 const calls=[],pool={};
 const connection={async execute(sql,args=[]){
  calls.push({type:'execute',sql,args});
  if(breakReceipt&&sql.startsWith('UPDATE push_delivery_receipts'))
   throw Error('database_write_failed_after_provider_reply');
  return [{affectedRows:1}];
 }};
 pool.execute=connection.execute.bind(connection);
 let policyCalls=0;
 Policy.isEnabled=async()=>{
  const yes=policySequence[Math.min(policyCalls,policySequence.length-1)];
  policyCalls++;return yes;
 };
 D.one=async(_db,sql,args=[])=>{
  calls.push({type:'one',sql,args});
  if(sql.includes('FROM notification_outbox o'))return queued?job:null;
  if(sql.includes('FROM push_subscriptions s'))return owned?{id:device.id}:null;
  throw Error('unhandled one query '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({type:'rows',sql,args});
  if(sql.includes('information_schema.COLUMNS'))
   return (columnsPresent?columns:columns.filter(x=>x!=='next_attempt_at'))
    .map(COLUMN_NAME=>({COLUMN_NAME,
     COLUMN_TYPE:COLUMN_NAME==='state'?enumType:'bigint',
     IS_NULLABLE:COLUMN_NAME==='next_attempt_at'?'NO':'YES'}));
  if(sql.includes('information_schema.STATISTICS'))
   return unique?[
    {INDEX_NAME:'uq_push_receipt',COLUMN_NAME:'outbox_id',NON_UNIQUE:0},
    {INDEX_NAME:'uq_push_receipt',COLUMN_NAME:'subscription_id',NON_UNIQUE:0}
   ]:[{INDEX_NAME:'ix_push_receipt_due',COLUMN_NAME:'state',NON_UNIQUE:1}];
  if(sql.includes('FROM push_subscriptions s'))return devices;
  throw Error('unhandled rows query '+sql);
 };
 D.tx=async(_pool,callback)=>{
  calls.push({type:'begin'});
  const result=await callback(connection);
  calls.push({type:'commit'});
  return result;
 };
 D.log=async(_db,actor,action,type,id)=>{
  calls.push({type:'audit',actor,action,entity:type,id});
 };
 return {pool,calls,restore(){Object.assign(D,original);Policy.isEnabled=savedPolicy}};
}
test('real Push dispatcher requires exact live database, explicit enable and UTC cutover',async()=>{
 assert.equal(Delivery.readiness(env).ready,true);
 assert.equal(Delivery.cutoverUtc(cutover),Date.parse(cutover)/1000);
 assert.deepEqual(JSON.parse(Delivery.PAYLOAD),{kind:'school_notice',audience:'school'});
 for(const bad of [
  {RD_OPERATION_MODE:'lab'},{RD_DB_NAME:'ratsadaa_connect_lab'},
  {RD_DB_NAME:'ratsadaa_rebuild_lab_extra'},
  {RD_PUSH_DELIVERY_ENABLED:'0'},
  {RD_PUSH_DISPATCH_CONFIRM:undefined},
  {RD_PUSH_CUTOVER_AFTER_UTC:undefined},
  {RD_PUSH_CUTOVER_AFTER_UTC:'2026-11-06 09:00:00'},
  {RD_PUSH_CUTOVER_AFTER_UTC:'2026-15-19T09:00:00Z'},
  {RD_VAPID_PRIVATE:'invalid'}
 ]){
  const wrong={...env,...bad};
  assert.equal(Delivery.readiness(wrong).ready,false);
  await assert.rejects(()=>Delivery.run({env:wrong,db:{}}));
 }
});
test('claim marks the actual processing-start time in the existing audit table',async()=>{
 const r=rig();
 try{
  const result=await Delivery.claim(r.pool,Delivery.cutoverUtc(cutover));
  assert.equal(result.id,job.id);
  assert.ok(r.calls.some(x=>x.sql?.startsWith('UPDATE notification_outbox')&&
   x.sql.includes("state='processing'")));
  assert.ok(r.calls.some(x=>x.type==='audit'&&x.action==='push_processing_claimed'&&
   x.entity==='notification_outbox'&&x.id===job.id));
  assert.ok(r.calls.some(x=>x.type==='commit'));
 }finally{r.restore()}
});
test('schema check understands the school existing retry receipt layout and rejects incompatible 009',async()=>{
 const good=rig();
 try{assert.equal(await Delivery.schemaReady(good.pool),true)}
 finally{good.restore()}
 for(const opts of [{columnsPresent:false},{unique:false}]){
  const mock=rig(opts);
  try{assert.equal(await Delivery.schemaReady(mock.pool),false)}
  finally{mock.restore()}
 }
});
test('claim ignores historical notifications and all outbox IDs with ANY existing receipt',async()=>{
 const r=rig();
 try{
  assert.deepEqual(await Delivery.claim(r.pool,Delivery.cutoverUtc(cutover)),job);
  const select=r.calls.find(c=>c.type==='one');
  assert.match(select.sql,/o\.state='queued'/);
  assert.match(select.sql,/UNIX_TIMESTAMP\(o\.created_at\)>=\?/);
  assert.match(select.sql,/NOT EXISTS \(SELECT 1 FROM push_delivery_receipts/);
  assert.match(select.sql,/ORDER BY o\.id LIMIT 1 FOR UPDATE/);
  assert.equal(select.args[0],Date.parse(cutover)/1000);
  assert.deepEqual(select.args.slice(1),Delivery.ALLOWED);
  assert.equal(select.args.includes('attendance_reminder'),true);
  assert.equal(select.args.includes('test_push'),false);
  assert.ok(r.calls.some(c=>c.sql?.includes("state='processing',attempts=attempts+1")));
  assert.equal(r.calls.filter(c=>c.type==='begin').length,1);
  assert.equal(r.calls.filter(c=>c.type==='commit').length,1);
  await assert.rejects(()=>Delivery.claim(r.pool,null),/cutover_required/);
 }finally{r.restore()}
});
test('new pending receipt supplies next_attempt_at and never overwrites accepted history',async()=>{
 const r=rig(),provider=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async(sub,payload,options)=>{
   provider.push({sub,payload,options});return {statusCode:201};
  });
  assert.deepEqual(result,{accepted:1,failed:0,skipped:0});
  assert.equal(provider.length,1);
  assert.deepEqual(JSON.parse(provider[0].payload),{kind:'school_notice',audience:'teacher',event_key:'truancy'});
  assert.equal(provider[0].options.timeout,10000);
  const insert=r.calls.find(c=>c.sql?.includes('INSERT INTO push_delivery_receipts'));
  assert.match(insert.sql,/outbox_id,subscription_id,state,attempts,next_attempt_at/);
  assert.match(insert.sql,/VALUES\(\?,\?,'pending',0,UTC_TIMESTAMP\(\)\)/);
  assert.deepEqual(insert.args,[job.id,device.id]);
  const update=r.calls.find(c=>c.sql?.startsWith('UPDATE push_delivery_receipts'));
  assert.match(update.sql,/http_status=\?,error_code=\?/);
  assert.match(update.sql,/WHERE outbox_id=\? AND subscription_id=\? AND state='pending'/);
  assert.deepEqual(update.args,['accepted',201,null,job.id,device.id]);
  assert.deepEqual(r.calls.find(c=>c.sql?.startsWith('UPDATE notification_outbox SET state=?')).args,
   ['sent',job.id]);
  assert.equal(r.calls.find(c=>c.type==='audit').action,'push_provider_accepted');
  const recorded=JSON.stringify(r.calls);
  assert.equal(recorded.includes(device.endpoint),false);
  assert.equal(recorded.includes(device.auth),false);
 }finally{r.restore()}
});
test('school event policy and missing devices prevent network requests',async()=>{
 for(const opts of [
  {policySequence:[false]}, {devices:[]},
  {devices:Array.from({length:Delivery.MAX_DEVICES+1},(_,i)=>({...device,id:i+1}))}
 ]){
  const r=rig(opts),provider=[];
  try{
   const result=await Delivery.processJob(r.pool,job,async()=>{provider.push(1)});
   assert.equal(result.skipped,true);assert.equal(provider.length,0);
   assert.ok(r.calls.some(c=>c.sql?.includes("state='failed'")));
  }finally{r.restore()}
 }
});
test('opt-out after claim records failed receipt without fake send attempt',async()=>{
 const r=rig({policySequence:[true,false]}),provider=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async()=>provider.push(1));
  assert.deepEqual(result,{accepted:0,failed:0,skipped:1});
  assert.equal(provider.length,0);
  const record=r.calls.find(c=>c.sql?.startsWith('UPDATE push_delivery_receipts'));
  assert.deepEqual(record.args,['failed',null,'opted_out_or_policy_off',job.id,device.id]);
  assert.doesNotMatch(record.sql,/attempts=attempts\+1/);
  assert.deepEqual(r.calls.find(c=>c.sql?.startsWith('UPDATE notification_outbox SET state=?')).args,
   ['failed',job.id]);
 }finally{r.restore()}
});
test('account unsubscribing prevents even one attempt after the receipt is inserted',async()=>{
 const r=rig({owned:false}),sent=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async()=>sent.push(1));
  assert.equal(result.skipped,1);assert.equal(sent.length,0);
 }finally{r.restore()}
});
test('410/404 are invalid in existing enum and revoke only the owning device',async()=>{
 for(const http of [404,410]){
  const r=rig();
  try{
   const result=await Delivery.processJob(r.pool,job,async()=>{
    throw Object.assign(Error('gone'),{statusCode:http});
   });
   assert.deepEqual(result,{accepted:0,failed:1,skipped:0});
   const update=r.calls.find(c=>c.sql?.startsWith('UPDATE push_delivery_receipts'));
   assert.deepEqual(update.args,['invalid',http,'subscription_expired',job.id,device.id]);
   assert.deepEqual(r.calls.find(c=>c.sql?.startsWith('UPDATE push_subscriptions')).args,
    [device.id,job.recipient_id]);
  }finally{r.restore()}
 }
});
test('provider 403/429/offline errors map to existing failed enum, never invent rejected/expired',async()=>{
 for(const [code,reason] of [[403,'push_auth_rejected'],[429,'provider_rate_limited'],[null,'network_or_crypto_error']]){
  const r=rig();
  try{
   await Delivery.processJob(r.pool,job,async()=>{
    throw Object.assign(Error('offline'),code?{statusCode:code}:{});
   });
   const update=r.calls.find(c=>c.sql?.startsWith('UPDATE push_delivery_receipts'));
   assert.deepEqual(update.args.slice(0,3),['failed',code,reason]);
  }finally{r.restore()}
 }
});
test('provider reply without a confirmed 2xx is not labelled accepted',async()=>{
 const r=rig();
 try{
  const outcome=await Delivery.processJob(r.pool,job,async()=>({}));
  assert.deepEqual(outcome,{accepted:0,failed:1,skipped:0});
  const receipt=r.calls.find(x=>x.sql?.startsWith('UPDATE push_delivery_receipts'));
  assert.deepEqual(receipt.args.slice(0,3),['failed',null,'network_or_crypto_error']);
  const outbox=r.calls.find(x=>x.sql?.startsWith('UPDATE notification_outbox SET state=?'));
  assert.deepEqual(outbox.args,['failed',job.id]);
 }finally{r.restore()}
});
test('if recording a provider 2xx fails, never misreport provider failure or attempt automatic replay',async()=>{
 const r=rig({breakReceipt:true});
 let calls=0;
 try{
  await assert.rejects(()=>Delivery.processJob(r.pool,job,async()=>{
   calls++;return {statusCode:201};
  }),/database_write_failed_after_provider_reply/);
  assert.equal(calls,1);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('UPDATE push_delivery_receipts')).length,1);
  assert.ok(!r.calls.some(x=>x.sql?.startsWith('UPDATE notification_outbox SET state=?')));
 }finally{r.restore()}
});
test('incompatible or missing receipt schema stops all delivery before queue claim',async()=>{
 const r=rig({columnsPresent:false});
 try{
  await assert.rejects(()=>Delivery.run({env,db:r.pool,
   sendNotification:async()=>{throw Error('must not send')},logger:{log(){}}}),{
    code:'push_receipts_schema_mismatch'
   });
  assert.equal(r.calls.filter(x=>x.sql?.includes('UPDATE notification_outbox')).length,0);
 }finally{r.restore()}
});
test('empty eligible queue does not send and records a provider-independent heartbeat',async()=>{
 const r=rig({queued:false}),logs=[];
 try{
  const summary=await Delivery.run({env,db:r.pool,
   sendNotification:async()=>{throw Error('no work')},
   logger:{log:x=>logs.push(x)}});
  assert.deepEqual(summary,{claimed:0,providerAccepted:0,providerRejected:0,skipped:0});
  assert.ok(r.calls.some(c=>c.sql?.includes('INSERT INTO app_settings')));
  assert.match(logs[0],/RD_CONNECT_PUSH_DELIVERY/);
  assert.ok(!logs[0].includes(device.endpoint));
  assert.equal(Delivery.MAX_JOBS,5);assert.equal(Delivery.MAX_DEVICES,10);
 }finally{r.restore()}
});
test('legacy dispatcher stays LAB gated; live command stays separately gated',()=>{
 const lab=fs.readFileSync(path.resolve(__dirname,'../scripts/push-dispatch.cjs'),'utf8');
 const live=fs.readFileSync(path.resolve(__dirname,'../scripts/push-live-dispatch.cjs'),'utf8');
 const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
 assert.match(lab,/ALLOW_LAB_SYNTHETIC_PUSH_ONLY/);
 assert.match(live,/Delivery\.run\(\)/);
 assert.equal(pkg.scripts['push:dispatch:live'],'node scripts/push-live-dispatch.cjs');
});
test('009 is read-only and documents the existing table; no DDL or record changes',()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,'../db/009_push_delivery_receipts.sql'),'utf8');
 assert.match(sql,/uq_push_receipt/);
 assert.match(sql,/next_attempt_at/);
 assert.match(sql,/SHOW FULL COLUMNS FROM push_delivery_receipts/);
 const commands=sql.split('\n').filter(x=>!x.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(commands,/\b(?:CREATE|DROP|ALTER|TRUNCATE|DELETE|REPLACE|UPDATE|INSERT)\s+(?:TABLE|INTO|FROM|push_delivery_receipts)/i);
});
test('existing 009 schema verification respects two original FKs and uq_push_receipt',async()=>{
 const check=(opts={})=>{
  const records=[];
  const db={async execute(sql,args=[]){
   records.push({sql,args});
   if(sql.includes('FROM information_schema.TABLES'))
    return [[...Schema.TABLES,...(opts.missing?[]:['push_delivery_receipts'])]
     .map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('FROM information_schema.TABLE_CONSTRAINTS'))
    return [[{n:Schema.FK+(opts.missing?0:2)+(opts.extraFk?1:0)}]];
   if(sql.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
    return [[{setting_value:Schema.SHA}]];
   if(sql.includes('information_schema.KEY_COLUMN_USAGE')){
    return [[{COLUMN_NAME:'outbox_id',REFERENCED_TABLE_NAME:'notification_outbox',
      REFERENCED_COLUMN_NAME:'id'},{
      COLUMN_NAME:'subscription_id',REFERENCED_TABLE_NAME:opts.invalidFk?'accounts':'push_subscriptions',
      REFERENCED_COLUMN_NAME:'id'}]];
   }
   if(sql.includes('FROM information_schema.COLUMNS')){
    const keys=opts.missingCol?columns.slice(1):columns;
    return [keys.map(COLUMN_NAME=>({COLUMN_NAME,
     COLUMN_TYPE:COLUMN_NAME==='state'?enumType:'varchar',
     IS_NULLABLE:COLUMN_NAME==='next_attempt_at'?'NO':'YES'}))];
   }
   if(sql.includes('FROM information_schema.STATISTICS')){
    return [(opts.wrongUnique?['subscription_id','outbox_id']:['outbox_id','subscription_id'])
     .map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   throw Error('unknown schema query '+sql);
  }};
  return {db,records};
 };
 const ok=await Schema.verify(check().db);
 assert.equal(ok.push_delivery_receipts_installed,true);
 assert.equal(ok.push_receipt_layout,'existing_retry_schema');
 assert.equal(ok.tables,Schema.TABLES.length+1);
 assert.equal(ok.fks,Schema.FK+2);
 assert.equal((await Schema.verify(check({missing:true}).db)).push_delivery_receipts_installed,false);
 await assert.rejects(()=>Schema.verify(check({missingCol:true}).db),/push_receipt_schema_mismatch/);
 await assert.rejects(()=>Schema.verify(check({invalidFk:true}).db),/push_receipt_foreign_key_mismatch/);
 await assert.rejects(()=>Schema.verify(check({wrongUnique:true}).db),/push_receipt_unique_key_missing/);
 await assert.rejects(()=>Schema.verify(check({extraFk:true}).db),/schema_inventory_mismatch/);
});
test('account-scoped diagnostics join original receipts via outbox ownership, never expose other user receipts',async()=>{
 const save=D.one,saveRows=D.rows,staff={id:6,role:'teacher'};
 const seen=[];
 D.one=async(_db,sql,args=[])=>{
  seen.push({sql,args});
  if(sql.includes('COUNT(*) AS n FROM push_subscriptions'))return {n:1};
  if(sql.includes('FROM notification_outbox'))return {id:71,event_key:'truancy',state:'sent'};
  if(sql.includes('school_push_dispatch_last_run'))return {setting_value:new Date().toISOString()};
  if(sql.includes('information_schema.TABLES'))return {n:1};
  throw Error('unexpected query '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  seen.push({sql,args});
  if(sql.includes('FROM push_delivery_receipts r'))return [{
   state:'accepted',http_status:201,error_code:null}];
  throw Error('unexpected rows '+sql);
 };
 try{
  const d=await Devices.diagnostics({},staff,env);
  assert.equal(d.recent.receiptState,'accepted');
  assert.equal(d.recent.providerStatus,201);
  assert.deepEqual(d.recent.receiptCounts,{pending:0,retry:0,accepted:1,invalid:0,failed:0});
  assert.equal(d.dispatcher.configured,true);
  const q=seen.find(c=>c.sql.includes('FROM push_delivery_receipts r'));
  assert.match(q.sql,/JOIN notification_outbox o ON o\.id=r\.outbox_id/);
  assert.match(q.sql,/o\.recipient_id=\?/);
  assert.deepEqual(q.args,['6',71]);
 }finally{D.one=save;D.rows=saveRows}
});
test('live app release checks and first-use consent are independent of Push dispatcher; LAB stays prompt-free',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(source,/name==='pwa-updates\.js'&&cfg\.env\.RD_OPERATION_MODE!=='live'/);
 assert.match(source,/name==='push-intro\.js'&&cfg\.env\.RD_OPERATION_MODE!=='live'/);
 assert.doesNotMatch(source,/name==='push-intro\.js'&&\s*!\(cfg\.env\.RD_OPERATION_MODE==='live'&&cfg\.env\.RD_PUSH_DELIVERY_ENABLED==='1'\)/);
 assert.match(source,/Delivery readiness is checked separately after user consent/);
});


test('live delivery sends only event category + account role, never student details',()=>{
 const safe=JSON.parse(Delivery.payloadFor({...job,recipient_role:'guardian'}));
 assert.deepEqual(safe,{kind:'school_notice',audience:'guardian',event_key:'truancy'});
 assert.equal(Delivery.payloadFor({...job,recipient_role:'unexpected'}),Delivery.PAYLOAD);
 assert.equal(JSON.stringify(safe).includes('student_name'),false);
 const sw=fs.readFileSync(path.resolve(__dirname,'../public/sw.js'),'utf8');
 assert.match(sw,/data\.event_key/);
 assert.match(sw,/\?login=student/);
 assert.match(sw,/\?login=guardian/);
 assert.match(sw,/\?tab=notifications/);
 assert.doesNotThrow(()=>new Function('self',sw));
});
test('Push config reports active dispatcher only after a recent heartbeat',async()=>{
 const old=D.one;
 const staff={id:6,role:'teacher'};
 try{
  D.one=async()=>({setting_value:new Date().toISOString()});
  let state=await Devices.configLive({},staff,env);
  assert.equal(state.delivery_ready,true);
  assert.equal(state.dispatcher_ready,true);
  assert.equal(state.delivery_configured,true);
  assert.equal(state.publicKey,env.RD_VAPID_PUBLIC);
  assert.equal(JSON.stringify(state).includes(env.RD_VAPID_PRIVATE),false);
  D.one=async()=>null;
  state=await Devices.configLive({},staff,env);
  assert.equal(state.delivery_ready,false);
  assert.equal(state.delivery_configured,true);
  D.one=async()=>{throw Error('disabled configuration must not read heartbeat')};
  state=await Devices.configLive({},staff,{...env,RD_PUSH_DELIVERY_ENABLED:'0'});
  assert.equal(state.delivery_ready,false);
  assert.equal(state.reason,'dispatcher_not_active');
 }finally{D.one=old}
});
test('in-app live Push sender is opt-in, runs one bounded pass, and stops cleanly',async()=>{
 const T=require('../src/server.cjs');
 const envDisabled={...env,RD_PUSH_DELIVERY_ENABLED:'0'};
 assert.equal(T.startLivePushWorker({},envDisabled),null);
 let passes=0;
 const fake={
  MAX_JOBS:5,
  readiness:()=>({ready:true}),
  run:async()=>{passes++;return {claimed:0}}
 };
 const logs=[];
 const stop=T.startLivePushWorker({},env,fake,{log:x=>logs.push(x),error:x=>logs.push(x)});
 assert.equal(typeof stop,'function');
 await new Promise(resolve=>setTimeout(resolve,1100));
 assert.equal(passes,1);
 await stop();
 assert.ok(logs.includes('RD_CONNECT_PUSH_AUTO_ENABLED'));
 const old=passes;
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(passes,old);
});


test('an uncertain receipt on one job does not replay it or block the next queued recipient',async()=>{
 const r=rig(),originalOne=D.one,originalExecute=r.pool.execute;
 const pending=[{...job,id:101,recipient_role:'teacher'},
  {...job,id:102,recipient_role:'guardian'}],sendIds=[],errors=[],logs=[];
 D.one=async(db,sql,args)=>{
  if(sql.includes('FROM notification_outbox o'))return pending.shift()||null;
  return originalOne(db,sql,args);
 };
 r.pool.execute=async(sql,args)=>{
  if(sql.startsWith('UPDATE push_delivery_receipts')&&Number(args[3])===101){
   // A provider 201 was already returned. The receipt could not be recorded;
   // the worker must not pretend failure or send to this device twice.
   throw Object.assign(Error('unsafe backend details'),{code:'MYSQL_WRITE_FAILED'});
  }
  return originalExecute(sql,args);
 };
 try{
  const result=await Delivery.run({env,db:r.pool,
   sendNotification:async(_sub,payload)=>{
    sendIds.push(JSON.parse(payload).audience);
    return {statusCode:201};
   },
   logger:{log:line=>logs.push(line),error:line=>errors.push(line)}});
  assert.equal(result.claimed,2);
  assert.equal(result.providerAccepted,1);
  assert.equal(result.jobErrors,1);
  assert.deepEqual(sendIds,['teacher','guardian']);
  const completed=r.calls.filter(x=>x.sql?.startsWith('UPDATE notification_outbox SET state=?'));
  assert.equal(completed.length,1);
  assert.deepEqual(completed[0].args,['sent',102]);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('UPDATE push_delivery_receipts')
   &&Number(x.args[3])===101).length,0,'failed write is recorded in fake pool only');
  assert.equal(errors.length,1);
  assert.match(errors[0],/^RD_CONNECT_PUSH_JOB_REVIEW_REQUIRED delivery_recording_error$/);
  assert.equal(errors.join('').includes('unsafe backend details'),false);
  assert.equal(errors.join('').includes(device.endpoint),false);
  assert.ok(logs[0].includes('"jobErrors":1'));
  assert.ok(r.calls.some(x=>x.sql?.includes('INSERT INTO app_settings')),
   'a completed pass records a heartbeat even if one job needs reconciliation');
 }finally{D.one=originalOne;r.restore()}
});


test('recipient account role is checked when selecting devices and again immediately before Push',async()=>{
 const r=rig();
 try{
  const sent=[];
  await Delivery.processJob(r.pool,job,async(_device,payload)=>{sent.push(JSON.parse(payload));return {statusCode:201}});
  assert.equal(sent.length,1);
  const list=r.calls.find(c=>c.type==='rows'&&c.sql.includes('FROM push_subscriptions s'));
  assert.match(list.sql,/a\.active=1 AND a\.role=\?/);
  assert.deepEqual(list.args,['teacher','truancy',9,Delivery.MAX_DEVICES+1]);
  const check=r.calls.find(c=>c.type==='one'&&c.sql.includes('FROM push_subscriptions s'));
  assert.match(check.sql,/a\.active=1 AND a\.role=\?/);
  assert.deepEqual(check.args,['teacher','truancy',2,9]);
 }finally{r.restore()}
});
test('a role revoked after job claim does not receive an incorrectly routed Push',async()=>{
 const r=rig({owned:false}),sent=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async()=>{sent.push(1)});
  assert.deepEqual(result,{accepted:0,failed:0,skipped:1});
  assert.equal(sent.length,0);
  const receipt=r.calls.find(c=>c.sql?.startsWith('UPDATE push_delivery_receipts'));
  assert.deepEqual(receipt.args.slice(0,3),['failed',null,'opted_out_or_policy_off']);
 }finally{r.restore()}
});
test('missing or unrecognized recipient role is suppressed before any device lookup',async()=>{
 for(const recipient_role of [null,undefined,'administrator','']){
  const r=rig(),sent=[];
  try{
   const out=await Delivery.processJob(r.pool,{...job,recipient_role},async()=>{sent.push(1)});
   assert.equal(out.reason,'recipient_role_unverified');
   assert.equal(out.skipped,true);
   assert.equal(sent.length,0);
   assert.equal(r.calls.filter(x=>x.type==='rows'&&x.sql.includes('FROM push_subscriptions s')).length,0);
   assert.ok(r.calls.some(x=>x.type==='audit'&&x.action==='push_recipient_role_unverified'));
  }finally{r.restore()}
 }
});


test('Push receipt summary never calls one accepted device a full multi-device success',()=>{
 const row=(state,status=null)=>({state,http_status:status,error_code:null});
 const mixed=Devices.summarizeReceipts([row('accepted',201),row('failed',403)]);
 assert.equal(mixed.receiptState,'partial');
 assert.equal(mixed.receiptCounts.accepted,1);
 assert.equal(mixed.receiptCounts.failed,1);
 assert.equal(mixed.providerStatus,null,'single-device code must not represent all devices');
 const pending=Devices.summarizeReceipts([row('accepted',201),row('pending')]);
 assert.equal(pending.receiptState,'pending');
 assert.equal(pending.receiptTotal,2);
 assert.equal(Devices.summarizeReceipts([row('accepted',201),row('accepted',202)]).receiptState,'accepted');
 assert.equal(Devices.summarizeReceipts([row('failed',429),row('invalid',410)]).receiptState,'failed');
 assert.equal(Devices.summarizeReceipts([]).receiptState,null);
});
test('diagnostics remain account-scoped and describe partial accepted and rejected receipts',async()=>{
 const staff={id:6,role:'teacher'},original={one:D.one,rows:D.rows},calls=[];
 D.one=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('COUNT(*) AS n FROM push_subscriptions'))return {n:2};
  if(sql.includes('FROM notification_outbox'))return {id:71,event_key:'truancy',state:'sent'};
  if(sql.includes('school_push_dispatch_last_run'))return {setting_value:new Date().toISOString()};
  if(sql.includes('information_schema.TABLES'))return {n:1};
  throw Error('unhandled query '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('FROM push_delivery_receipts r'))return [
   {state:'accepted',http_status:201,error_code:null},
   {state:'failed',http_status:403,error_code:'push_auth_rejected'}];
  throw Error('unexpected rows '+sql);
 };
 try{
  const v=await Devices.diagnostics({},staff,env);
  assert.equal(v.recent.receiptState,'partial');
  assert.equal(v.recent.receiptCounts.accepted,1);
  assert.equal(v.recent.receiptCounts.failed,1);
  assert.equal(v.recent.providerStatus,null);
  assert.equal(JSON.stringify(v).includes('endpoint'),false);
  const q=calls.find(c=>c.sql.includes('FROM push_delivery_receipts r'));
  assert.deepEqual(q.args,['6',71]);
 }finally{D.one=original.one;D.rows=original.rows}
});


test('adviser truancy batches use high Web Push urgency without changing student or other notices',async()=>{
 const batch={...job,title:'แจ้งหนีเรียนรวม 4 คน'};
 assert.equal(Delivery.isPriorityAdvisorTruancy(batch),true);
 assert.equal(Delivery.isPriorityAdvisorTruancy({...batch,recipient_role:'guardian'}),false);
 assert.equal(Delivery.isPriorityAdvisorTruancy({...batch,event_key:'late'}),false);
 assert.equal(Delivery.isPriorityAdvisorTruancy({...batch,title:'แก้ไขรายการหนีเรียนรวม 4 คน'}),false);
 for(const [candidate,expected] of [
  [batch,'high'],
  [{...batch,recipient_role:'guardian'},'normal'],
  [{...batch,event_key:'late'},'normal'],
  [job,'normal']
 ]){
  const r=rig(),options=[];
  try{
   const result=await Delivery.processJob(r.pool,candidate,
    async(_subscription,_payload,sendOptions)=>{
     options.push(sendOptions);return {statusCode:201};
    });
   assert.equal(result.accepted,1);
   assert.equal(options.length,1);
   assert.equal(options[0].urgency,expected);
   assert.equal(options[0].TTL,300);
  }finally{r.restore()}
 }
});
