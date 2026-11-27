'use strict';
// RD CONNECT / MariaDB existing receipt contract (no schema replacement).
// Provider 2xx = request accepted; never proof of device notification display.
const C=require('./core.cjs'),D=require('./database.cjs');
const Policy=require('./legacy-notification-policy-live.cjs');
const PushDevices=require('./legacy-push-devices-live.cjs');
const CONFIRM='ENABLE_SCHOOL_REBUILD_DELIVERY';
const ALLOWED=Object.freeze(Policy.EVENTS.map(x=>x.key));
const RECIPIENT_ROLES=Object.freeze(['admin','teacher','affairs','student','guardian']);
const MAX_JOBS=5,MAX_DEVICES=10;
const PAYLOAD=JSON.stringify({kind:'school_notice',audience:'school'});
function isPriorityAdvisorTruancy(job){
 const matched=/^แจ้งหนีเรียนรวม ([1-9][0-9]{0,2}) คน$/.exec(String(job?.title||''));
 const count=matched?Number(matched[1]):0;
 return job?.event_key==='truancy'&&
  ['teacher','affairs','admin'].includes(job?.recipient_role)&&
  count>=1&&count<=120&&Number.isSafeInteger(Number(job?.id))&&Number(job.id)>0;
}
function payloadFor(job){
 // No student names, attendance detail, message bodies or PII in Push payloads.
 if(!RECIPIENT_ROLES.includes(job?.recipient_role)||!ALLOWED.includes(job?.event_key))return PAYLOAD;
 // Only an adviser-room batch created by the trusted attendance service can
 // add a non-identifying count; never include student names, IDs or class data.
 const batch=/^แจ้งหนีเรียนรวม ([1-9][0-9]{0,2}) คน$/.exec(String(job.title||''));
 const number=batch?Number(batch[1]):0;
 const advisorBatch=isPriorityAdvisorTruancy(job);
 return JSON.stringify({kind:'school_notice',audience:job.recipient_role,
  event_key:job.event_key,
  ...(advisorBatch?{batch_count:number,notice_id:Number(job.id)}:{})});
}
function cutoverUtc(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value))return null;
 const date=new Date(value);
 if(!Number.isFinite(date.getTime())||date.toISOString().replace('.000Z','Z')!==value)return null;
 // UNIX_TIMESTAMP(TIMESTAMP column) is timezone-safe across DB sessions.
 return Math.floor(date.getTime()/1000);
}
function readiness(env={}){
 const vapid=PushDevices.vapid(env);
 const dbOk=env.RD_DB_NAME==='ratsadaa_rebuild_lab';
 const flags=env.RD_PUSH_DELIVERY_ENABLED==='1'&&
  env.RD_PUSH_DISPATCH_CONFIRM===CONFIRM&&env.RD_OPERATION_MODE==='live';
 const cutover=cutoverUtc(env.RD_PUSH_CUTOVER_AFTER_UTC);
 return {ready:Boolean(dbOk&&flags&&cutover&&vapid.ready),
  code:!dbOk?'database_not_allowed':!flags?'dispatcher_not_active':
   !cutover?'cutover_required':vapid.code,vapid_ready:vapid.ready};
}
function assertReady(env){const r=readiness(env);if(!r.ready)throw C.err(403,r.code)}
// The school has the ORIGINAL receipt table, NOT the incompatible definition
// once proposed in 009. Require its columns, states and composite UNIQUE key.
async function schemaReady(db){
 const cols=await D.rows(db,[
  'SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE',
  'FROM information_schema.COLUMNS',
  "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'"
 ].join(' '));
 const names=new Map(cols.map(x=>[x.COLUMN_NAME,x]));
 const required=['id','outbox_id','subscription_id','state','attempts',
  'http_status','error_code','next_attempt_at','last_attempt_at','created_at','updated_at'];
 if(required.some(x=>!names.has(x)))return false;
 const states=String(names.get('state')?.COLUMN_TYPE||'');
 if(!['pending','retry','accepted','invalid','failed'].every(s=>states.includes("'"+s+"'")))return false;
 if(names.get('next_attempt_at').IS_NULLABLE!=='NO')return false;
 const keys=await D.rows(db,[
  'SELECT INDEX_NAME,COLUMN_NAME,NON_UNIQUE',
  'FROM information_schema.STATISTICS',
  "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'",
  'ORDER BY INDEX_NAME,SEQ_IN_INDEX'
 ].join(' '));
 const groups=new Map();
 for(const x of keys){
  const group=groups.get(x.INDEX_NAME)||[];
  group.push(x);groups.set(x.INDEX_NAME,group);
 }
 return [...groups.values()].some(group=>
  Number(group[0].NON_UNIQUE)===0&&
  group.map(x=>x.COLUMN_NAME).join(',')==='outbox_id,subscription_id');
}
async function claim(pool,cutover){
 if(!cutover)throw Error('cutover_required');
 return D.tx(pool,async db=>{
  const row=await D.one(db,[
   'SELECT o.id,o.recipient_id,o.event_key,o.title,a.role AS recipient_role FROM notification_outbox o',
   'LEFT JOIN accounts a ON a.id=o.recipient_id',
   "WHERE o.state='queued' AND UNIX_TIMESTAMP(o.created_at)>=? AND o.event_key IN ("+
    ALLOWED.map(()=>'?').join(',')+')',
   // A prior receipt, including accepted historical records, prevents a
   // second dispatcher from treating the old job as unsent.
   'AND NOT EXISTS (SELECT 1 FROM push_delivery_receipts r WHERE r.outbox_id=o.id)',
   'ORDER BY o.id LIMIT 1 FOR UPDATE'
  ].join(' '),[cutover,...ALLOWED]);
  if(!row)return null;
  const [update]=await db.execute(
   "UPDATE notification_outbox SET state='processing',attempts=attempts+1 WHERE id=? AND state='queued'",
   [row.id]);
  if(Number(update?.affectedRows)!==1)throw Error('claim_lost');
  // Keep the time of claim in the existing audit table. The outbox has no
  // processing_started_at column; never infer it from queued created_at.
  await D.log(db,null,'push_processing_claimed','notification_outbox',row.id);
  return row;
 });
}
function recordState(status){
 if(status===404||status===410)return {state:'invalid',reason:'subscription_expired'};
 if(status===401||status===403)return {state:'failed',reason:'push_auth_rejected'};
 if(status===429)return {state:'failed',reason:'provider_rate_limited'};
 if(Number.isInteger(status)&&status>=400&&status<=599)
  return {state:'failed',reason:'provider_rejected'};
 return {state:'failed',reason:'network_or_crypto_error'};
}
async function updateReceipt(db,job,device,result,{attempted=true}={}){
 // The existing schema has no recipient_id,provider_status,reason_code.
 // attempted=false retains 0 attempts for a device suppressed before send.
 const fields=[
  'UPDATE push_delivery_receipts',
  'SET state=?,http_status=?,error_code=?'+
    (attempted?',attempts=attempts+1,last_attempt_at=UTC_TIMESTAMP()':''),
  "WHERE outbox_id=? AND subscription_id=? AND state='pending'"
 ].join(' ');
 const [r]=await db.execute(fields,[result.state,result.status??null,
  result.reason??null,job.id,device.id]);
 if(Number(r?.affectedRows)!==1)throw Error('push_receipt_state_changed');
}
async function markFailed(db,job,reason){
 await db.execute(
  "UPDATE notification_outbox SET state='failed' WHERE id=? AND state='processing'",
  [job.id]);
 await D.log(db,null,reason,'notification_outbox',job.id);
}
async function processJob(pool,job,sendNotification,{beforeSend}={}){
 // Do not send a queued event after its recipient role disappears or changes.
 // A different role implies a different app landing and must not inherit an old job.
 if(!RECIPIENT_ROLES.includes(job.recipient_role)){
  await markFailed(pool,job,'push_recipient_role_unverified');
  return {accepted:0,failed:0,skipped:true,reason:'recipient_role_unverified'};
 }
 if(!ALLOWED.includes(job.event_key)||!await Policy.isEnabled(pool,job.event_key)){
  await markFailed(pool,job,'push_suppressed_by_school');
  return {accepted:0,failed:0,skipped:true,reason:'school_policy_or_event_disabled'};
 }
 const devices=await D.rows(pool,[
  'SELECT s.id,s.endpoint,s.p256dh,s.auth,s.account_id FROM push_subscriptions s',
  'JOIN accounts a ON a.id=s.account_id AND a.active=1 AND a.role=?',
  'LEFT JOIN notification_preferences n ON n.account_id=s.account_id AND n.event_key=?',
  'WHERE s.account_id=? AND s.active=1 AND COALESCE(n.enabled,1)=1',
  'ORDER BY s.id LIMIT ?'
 ].join(' '),[job.recipient_role,job.event_key,job.recipient_id,MAX_DEVICES+1]);
 if(devices.length>MAX_DEVICES){
  await markFailed(pool,job,'push_device_limit_exceeded');
  return {accepted:0,failed:0,skipped:true,reason:'too_many_devices'};
 }
 if(!devices.length){
  await markFailed(pool,job,'push_no_consenting_devices');
  return {accepted:0,failed:0,skipped:true,reason:'no_devices'};
 }
 // Do not upsert or overwrite a historical accepted/retry/invalid receipt.
 // If an existing receipt races this insert, stop, leave processing, and
 // require a human to reconcile before any replay.
 await D.tx(pool,async db=>{
  for(const device of devices){
   await db.execute([
    'INSERT INTO push_delivery_receipts',
    '(outbox_id,subscription_id,state,attempts,next_attempt_at)',
    "VALUES(?,?,'pending',0,UTC_TIMESTAMP())"
   ].join(' '),[job.id,device.id]);
  }
 });
 let accepted=0,failed=0,skipped=0;
 for(const device of devices){
  if(beforeSend)await beforeSend(device);
  // The account and notification preferences may have changed after claiming
  // the job; check consent again immediately before attempting delivery.
  const owned=await D.one(pool,[
   'SELECT s.id FROM push_subscriptions s',
   'JOIN accounts a ON a.id=s.account_id AND a.active=1 AND a.role=?',
   'LEFT JOIN notification_preferences n ON n.account_id=s.account_id AND n.event_key=?',
   'WHERE s.id=? AND s.account_id=? AND s.active=1',
   'AND COALESCE(n.enabled,1)=1 LIMIT 1'
  ].join(' '),[job.recipient_role,job.event_key,device.id,job.recipient_id]);
  if(!owned||!await Policy.isEnabled(pool,job.event_key)){
   await updateReceipt(pool,job,device,
    {state:'failed',reason:'opted_out_or_policy_off'},{attempted:false});
   skipped++;continue;
  }
  // Keep the provider call inside its own try/catch. A database failure
  // recording a 2xx must NOT be mistaken for provider rejection or retried.
  let response=null,providerError=null;
  try{
   response=await sendNotification(
    {endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth}},
    payloadFor(job),{TTL:300,timeout:10000,urgency:isPriorityAdvisorTruancy(job)?'high':'normal'});
  }catch(e){providerError=e}
  const status=providerError?
   Number(providerError.statusCode):Number(response?.statusCode);
  const validStatus=Number.isInteger(status)&&status>=100&&status<=599?status:null;
  if(!providerError&&validStatus>=200&&validStatus<300){
   await updateReceipt(pool,job,device,
    {state:'accepted',reason:null,status:validStatus});
   accepted++;continue;
  }
  const state=recordState(validStatus);
  await updateReceipt(pool,job,device,{...state,status:validStatus});
  if(state.state==='invalid')await pool.execute(
   'UPDATE push_subscriptions SET active=0 WHERE id=? AND account_id=?',
   [device.id,job.recipient_id]);
  failed++;
 }
 await pool.execute("UPDATE notification_outbox SET state=? WHERE id=? AND state='processing'",
  [accepted?'sent':'failed',job.id]);
 await D.log(pool,null,accepted?'push_provider_accepted':'push_provider_not_accepted',
  'notification_outbox',job.id);
 return {accepted,failed,skipped};
}
async function run({env=process.env,db=null,sendNotification=null,logger=console}={}){
 assertReady(env);
 let ownPool=false,pool=db;
 if(!pool){pool=D.pool(env);ownPool=true}
 try{
  if(!await schemaReady(pool))throw C.err(409,'push_receipts_schema_mismatch');
  const send=sendNotification||require('web-push').sendNotification;
  if(!sendNotification)require('web-push').setVapidDetails(
   env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
  const summary={claimed:0,providerAccepted:0,providerRejected:0,skipped:0};
  const cutover=cutoverUtc(env.RD_PUSH_CUTOVER_AFTER_UTC);
  for(let i=0;i<MAX_JOBS;i++){
   const job=await claim(pool,cutover);
   if(!job)break;
   summary.claimed++;
   try{
    const outcome=await processJob(pool,job,send);
    summary.providerAccepted+=outcome.accepted;
    summary.providerRejected+=outcome.failed;
    summary.skipped+=outcome.skipped||0;
   }catch(error){
    // A provider 2xx may already have happened before a receipt write failed.
    // Leave this claimed job in processing for manual reconciliation; do not
    // requeue or make another provider call. Other jobs may still be delivered.
    summary.jobErrors=(summary.jobErrors||0)+1;
    const code=String(error?.code||error?.message||'');
    logger.error?.('RD_CONNECT_PUSH_JOB_REVIEW_REQUIRED '+
     (/^[a-z_]{3,80}$/.test(code)?code:'delivery_recording_error'));
   }
  }
  await pool.execute([
   'INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',
   'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)'
  ].join(' '),['school_push_dispatch_last_run',new Date().toISOString()]);
  logger.log('RD_CONNECT_PUSH_DELIVERY '+JSON.stringify(summary));
  return summary;
 }finally{if(ownPool)await pool.end()}
}
module.exports={CONFIRM,PAYLOAD,payloadFor,isPriorityAdvisorTruancy,MAX_JOBS,MAX_DEVICES,ALLOWED,RECIPIENT_ROLES,cutoverUtc,readiness,
 schemaReady,claim,recordState,updateReceipt,processJob,run};
