'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const Delivery=require('../src/legacy-push-delivery-live.cjs');
const Devices=require('../src/legacy-push-devices-live.cjs');
const Policy=require('../src/legacy-notification-policy-live.cjs');
const D=require('../src/database.cjs');
const privateKey=crypto.createECDH('prime256v1');privateKey.generateKeys();
const baseEnv={RD_OPERATION_MODE:'live',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_PUSH_DELIVERY_ENABLED:'1',RD_PUSH_DISPATCH_CONFIRM:Delivery.CONFIRM,
 RD_VAPID_PUBLIC:privateKey.getPublicKey().toString('base64url'),
 RD_VAPID_PRIVATE:privateKey.getPrivateKey().toString('base64url'),
 RD_VAPID_SUBJECT:'mailto:rdconnect@example.org'};
const job={id:71,recipient_id:9,event_key:'truancy'};
const a={id:2,account_id:9,endpoint:'https://fcm.googleapis.com/fcm/send/opaque',
 p256dh:'opaque-p256dh',auth:'opaque-auth'};
function rig({devices=[a],policySequence=[true],owned=true,schema=true,queued=true}={}){
 const original={one:D.one,rows:D.rows,tx:D.tx,log:D.log},oldPolicy=Policy.isEnabled;
 const calls=[],pool={};
 const connection={async execute(sql,args=[]){calls.push({type:'execute',sql,args});return [{affectedRows:1}]}};
 pool.execute=connection.execute.bind(connection);
 let policyCalls=0;
 Policy.isEnabled=async()=>{
  const value=policySequence[Math.min(policyCalls,policySequence.length-1)];policyCalls++;
  return value;
 };
 D.one=async(_db,sql,args=[])=>{
  calls.push({type:'one',sql,args});
  if(sql.includes('information_schema.TABLES'))return {n:schema?1:0};
  if(sql.includes('FROM notification_outbox'))return queued?job:null;
  if(sql.includes('FROM push_subscriptions s'))return owned?{id:a.id}:null;
  throw Error('Unexpected lookup '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({type:'rows',sql,args});
  if(sql.includes('FROM push_subscriptions s'))return devices;
  throw Error('Unexpected rows '+sql);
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
 return {pool,calls,restore(){
  Object.assign(D,original);Policy.isEnabled=oldPolicy;
 }};
}
test('explicit live dispatch requires exact database, live mode, both opt-in flags and valid matching VAPID keys',async()=>{
 assert.equal(Delivery.readiness(baseEnv).ready,true);
 for(const changes of [
  {RD_OPERATION_MODE:'lab'},{RD_DB_NAME:'ratsadaa_connect_lab'},
  {RD_DB_NAME:'ratsadaa_rebuild_lab_extra'},{RD_PUSH_DISPATCH_CONFIRM:undefined},
  {RD_PUSH_DELIVERY_ENABLED:'0'},{RD_VAPID_SUBJECT:'invalid'},
  {RD_VAPID_PRIVATE:'bad-private-key'}
 ]){
  const env={...baseEnv,...changes};
  assert.equal(Delivery.readiness(env).ready,false);
  await assert.rejects(()=>Delivery.run({env,db:{}}));
 }
 assert.ok(!Delivery.PAYLOAD.includes('student_no'));
 assert.ok(!Delivery.PAYLOAD.includes('full_name'));
 assert.deepEqual(JSON.parse(Delivery.PAYLOAD),{kind:'school_notice',audience:'school'});
});
test('claim uses a database transaction and marks only one queued job as processing',async()=>{
 const r=rig();
 try{
  assert.deepEqual(await Delivery.claim(r.pool),job);
  const query=r.calls.find(x=>x.type==='one');
  assert.match(query.sql,/state='queued'.*LIMIT 1 FOR UPDATE/);
  const update=r.calls.find(x=>x.type==='execute');
  assert.match(update.sql,/state='processing',attempts=attempts\+1/);
  assert.deepEqual(update.args,[job.id]);
  assert.equal(r.calls.filter(x=>x.type==='begin').length,1);
  assert.equal(r.calls.filter(x=>x.type==='commit').length,1);
 }finally{r.restore()}
});
test('acceptance is recorded per consenting device before outbox is marked sent; no names or private content',async()=>{
 const r=rig(),providerCalls=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async(subscription,payload,options)=>{
   providerCalls.push({subscription,payload,options});return {statusCode:201};
  });
  assert.deepEqual(result,{accepted:1,failed:0,skipped:0});
  assert.equal(providerCalls.length,1);
  assert.equal(providerCalls[0].payload,Delivery.PAYLOAD);
  assert.equal(providerCalls[0].options.TTL,300);
  assert.equal(providerCalls[0].options.timeout,10000);
  const insert=r.calls.find(x=>x.sql?.includes('INSERT INTO push_delivery_receipts'));
  assert.deepEqual(insert.args,[job.id,a.id,job.recipient_id]);
  const receipt=r.calls.find(x=>x.sql?.includes('UPDATE push_delivery_receipts'));
  assert.deepEqual(receipt.args.slice(0,3),['accepted',201,'provider_accepted']);
  const finalize=r.calls.find(x=>x.sql?.includes('UPDATE notification_outbox SET state=?'));
  assert.deepEqual(finalize.args,['sent',job.id]);
  assert.equal(r.calls.find(x=>x.type==='audit').action,'push_provider_accepted');
  const all=JSON.stringify(r.calls);
  assert.equal(all.includes(a.endpoint),false,'endpoint never enters audit/receipt SQL');
  assert.equal(all.includes(a.auth),false,'auth never enters audit/receipt SQL');
 }finally{r.restore()}
});
test('opt-out after claim but before sending must skip provider and mark failed',async()=>{
 const r=rig({policySequence:[true,false]}),providerCalls=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async()=>providerCalls.push(1));
  assert.deepEqual(result,{accepted:0,failed:0,skipped:1});
  assert.equal(providerCalls.length,0);
  const update=r.calls.find(x=>x.sql?.includes('UPDATE push_delivery_receipts'));
  assert.equal(update.args[0],'skipped');
  assert.equal(r.calls.find(x=>x.sql?.includes('UPDATE notification_outbox SET state=?')).args[0],'failed');
 }finally{r.restore()}
});
test('unsubscribe after queue prevents provider attempt',async()=>{
 const r=rig({owned:false}),sent=[];
 try{
  const out=await Delivery.processJob(r.pool,job,async()=>sent.push(1));
  assert.equal(out.skipped,1);
  assert.equal(sent.length,0);
 }finally{r.restore()}
});
test('expired subscription deactivates only its owner and never reports delivery',async()=>{
 const r=rig(),sent=[];
 try{
  const result=await Delivery.processJob(r.pool,job,async()=>{
   sent.push(1);throw Object.assign(Error('expired'),{statusCode:410});
  });
  assert.deepEqual(result,{accepted:0,failed:1,skipped:0});
  const record=r.calls.find(x=>x.sql?.includes('UPDATE push_delivery_receipts'));
  assert.deepEqual(record.args.slice(0,3),['expired',410,'subscription_expired']);
  const inactive=r.calls.find(x=>x.sql?.includes('UPDATE push_subscriptions'));
  assert.deepEqual(inactive.args,[a.id,job.recipient_id]);
  const outbox=r.calls.find(x=>x.sql?.includes('UPDATE notification_outbox SET state=?'));
  assert.deepEqual(outbox.args,['failed',job.id]);
 }finally{r.restore()}
});
test('school policy off, missing device and too many devices cannot trigger outbound provider calls',async()=>{
 for(const options of [
  {policySequence:[false]},
  {devices:[]},
  {devices:Array.from({length:Delivery.MAX_DEVICES+1},(_,i)=>({...a,id:i+1}))}
 ]){
  const r=rig(options),calls=[];
  try{
   const result=await Delivery.processJob(r.pool,job,async()=>calls.push(1));
   assert.equal(calls.length,0);
   assert.equal(result.skipped,true);
   assert.ok(r.calls.some(x=>x.sql?.includes("state='failed'")));
  }finally{r.restore()}
 }
});
test('missing 009 migration blocks before claiming or sending any queue entry',async()=>{
 const r=rig({schema:false});
 try{
  await assert.rejects(()=>Delivery.run({env:baseEnv,db:r.pool,
   sendNotification:async()=>({statusCode:201}),logger:{log(){}}}),{
    code:'push_receipts_schema_not_installed'
  });
  assert.equal(r.calls.filter(x=>x.sql?.includes('UPDATE notification_outbox')).length,0);
 }finally{r.restore()}
});
test('run has a bounded batch and records heartbeat, no Push if queue empty',async()=>{
 const r=rig({queued:false}),results=[];
 try{
  const summary=await Delivery.run({env:baseEnv,db:r.pool,
   sendNotification:async()=>{throw Error('must not send')},
   logger:{log:x=>results.push(x)}});
  assert.deepEqual(summary,{claimed:0,providerAccepted:0,providerRejected:0,skipped:0});
  const heartbeat=r.calls.find(x=>x.sql?.includes('INSERT INTO app_settings'));
  assert.equal(heartbeat.args[0],'school_push_dispatch_last_run');
  assert.ok(Date.parse(heartbeat.args[1])>0);
  assert.match(results[0],/RD_CONNECT_PUSH_DELIVERY/);
  assert.ok(!results[0].includes(a.endpoint));
  assert.equal(Delivery.MAX_JOBS,5);
  assert.equal(Delivery.MAX_DEVICES,10);
 }finally{r.restore()}
});
test('scripts keep LAB dispatcher unchanged and the new script is separately gated',()=>{
 const lab=fs.readFileSync(path.resolve(__dirname,'../scripts/push-dispatch.cjs'),'utf8');
 const live=fs.readFileSync(path.resolve(__dirname,'../scripts/push-live-dispatch.cjs'),'utf8');
 const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
 assert.match(lab,/ALLOW_LAB_SYNTHETIC_PUSH_ONLY/);
 assert.match(live,/Delivery\.run\(\)/);
 assert.equal(pkg.scripts['push:dispatch:live'],'node scripts/push-live-dispatch.cjs');
});
test('009 is additive and scoped to rebuild database, with unique receipts per job/device',()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,'../db/009_push_delivery_receipts.sql'),'utf8');
 assert.match(sql,/USE ratsadaa_rebuild_lab/);
 assert.match(sql,/CREATE TABLE push_delivery_receipts/);
 assert.match(sql,/uq_push_receipt_outbox_device \(outbox_id,subscription_id\)/);
 assert.match(sql,/FOREIGN KEY \(outbox_id\)/);
 const commands=sql.split('\n').filter(x=>!x.trim().startsWith('--')).join('\n');
 assert.doesNotMatch(commands,/\b(?:DROP|TRUNCATE|ALTER TABLE|DELETE FROM|REPLACE INTO)\b/i);
});
test('PWA registration is only enabled when real live-mode Push has been explicitly opted in',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(source,/name==='pwa-updates\.js'&&\s*!\(cfg\.env\.RD_OPERATION_MODE==='live'&&cfg\.env\.RD_PUSH_DELIVERY_ENABLED==='1'\)/);
 assert.match(source,/name==='push-intro\.js'&&\s*!\(cfg\.env\.RD_OPERATION_MODE==='live'&&cfg\.env\.RD_PUSH_DELIVERY_ENABLED==='1'\)/);
});
test('diagnostics never claims provider accepted means mobile displayed it',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(source,/ยังไม่ยืนยันว่ามือถือแสดง/);
 assert.match(source,/receiptState==='accepted'/);
});

test('schema verification accepts optional 009 receipts and validates its FK, columns and unique key',async()=>{
 const Schema=require('../scripts/schema.cjs');
 function mock({missing=false,badColumn=false,badIndex=false,wrongFk=false}={}){
  return {async execute(sql,args=[]){
   if(sql.includes('FROM information_schema.TABLES'))
    return [[...Schema.TABLES,...(missing?[]:['push_delivery_receipts'])].map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('FROM information_schema.TABLE_CONSTRAINTS'))
    return [[{n:Schema.FK+(missing?0:1)+(wrongFk?1:0)}]];
   if(sql.includes("FROM app_settings WHERE setting_key='schema_sha256'"))
    return [[{setting_value:Schema.SHA}]];
   if(sql.includes('FROM information_schema.COLUMNS')){
    assert.deepEqual(args,['push_delivery_receipts']);
    const keys=['id','outbox_id','subscription_id','recipient_id','state',
     'provider_status','reason_code','created_at','updated_at'];
    return [(badColumn?keys.slice(0,-1):keys).map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   if(sql.includes('FROM information_schema.STATISTICS')){
    assert.deepEqual(args,['push_delivery_receipts']);
    return [(badIndex?['subscription_id','outbox_id']:['outbox_id','subscription_id'])
     .map(COLUMN_NAME=>({COLUMN_NAME}))];
   }
   throw Error('Unexpected schema SQL '+sql);
  }};
 }
 const installed=await Schema.verify(mock());
 assert.equal(installed.push_delivery_receipts_installed,true);
 assert.equal(installed.tables,Schema.TABLES.length+1);
 assert.equal(installed.fks,Schema.FK+1);
 assert.equal(installed.checksum_valid,true);
 assert.equal((await Schema.verify(mock({missing:true}))).push_delivery_receipts_installed,false);
 await assert.rejects(()=>Schema.verify(mock({badColumn:true})),/push_receipt_schema_mismatch/);
 await assert.rejects(()=>Schema.verify(mock({badIndex:true})),/push_receipt_unique_key_missing/);
 await assert.rejects(()=>Schema.verify(mock({wrongFk:true})),/schema_inventory_mismatch/);
});
