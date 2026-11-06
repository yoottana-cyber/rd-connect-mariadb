'use strict';
// RD CONNECT: opt-in, bounded MariaDB Push dispatcher.
// A provider HTTP 2xx means request accepted, never proof a device displayed it.
const C=require('./core.cjs'),D=require('./database.cjs');
const Policy=require('./legacy-notification-policy-live.cjs');
const PushDevices=require('./legacy-push-devices-live.cjs');
const CONFIRM='ENABLE_SCHOOL_REBUILD_DELIVERY';
const ALLOWED=new Set(Policy.EVENTS.map(x=>x.key));
const PAYLOAD=JSON.stringify({
 // The original school's sw.js renders unknown kind as a generic notice.
 // No identifiable student data or invented test/attendance event is sent.
 kind:'school_notice',audience:'school'
});
const MAX_JOBS=5,MAX_DEVICES=10;
function readiness(env={}){
 const vapid=PushDevices.vapid(env);
 const correctDatabase=env.RD_DB_NAME==='ratsadaa_rebuild_lab';
 const enabled=env.RD_PUSH_DELIVERY_ENABLED==='1'&&
  env.RD_PUSH_DISPATCH_CONFIRM===CONFIRM&&
  env.RD_OPERATION_MODE==='live'&&correctDatabase;
 return {ready:enabled&&vapid.ready,
  code:!correctDatabase?'database_not_allowed':!enabled?'dispatcher_not_active':vapid.code,
  vapid_ready:vapid.ready};
}
function assertReady(env){
 const r=readiness(env);
 if(!r.ready)throw C.err(403,r.code);
}
async function schemaReady(db){
 const row=await D.one(db,
  "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'");
 return Number(row?.n)===1;
}
async function claim(pool){
 return D.tx(pool,async db=>{
  const row=await D.one(db,[
   'SELECT id,recipient_id,event_key FROM notification_outbox',
   "WHERE state='queued' ORDER BY id LIMIT 1 FOR UPDATE"
  ].join(' '));
  if(!row)return null;
  await db.execute(
   "UPDATE notification_outbox SET state='processing',attempts=attempts+1 WHERE id=? AND state='queued'",
   [row.id]);
  return row;
 });
}
function recordState(status){
 if(status===404||status===410)return {state:'expired',reason:'subscription_expired'};
 if(status===401||status===403)return {state:'rejected',reason:'push_authorization_rejected'};
 if(status===429)return {state:'rejected',reason:'provider_rate_limited'};
 if(status>=400&&status<=599)return {state:'rejected',reason:'provider_rejected'};
 return {state:'error',reason:'network_or_crypto_error'};
}
async function updateReceipt(db,job,device,result){
 await db.execute([
  'UPDATE push_delivery_receipts',
  'SET state=?,provider_status=?,reason_code=?',
  "WHERE outbox_id=? AND subscription_id=? AND recipient_id=? AND state='pending'"
 ].join(' '),[result.state,result.status??null,result.reason,job.id,device.id,job.recipient_id]);
}
async function markFailed(db,job,reason){
 await db.execute("UPDATE notification_outbox SET state='failed' WHERE id=? AND state='processing'",[job.id]);
 await D.log(db,null,reason,'notification_outbox',job.id);
}
async function processJob(pool,job,sendNotification,{beforeSend}={}){
 // The job was already claimed and is now an irreversible external side effect.
 if(!ALLOWED.has(job.event_key)||!await Policy.isEnabled(pool,job.event_key)){
  await markFailed(pool,job,'push_suppressed_by_school');
  return {accepted:0,failed:0,skipped:true,reason:'school_policy_or_event_disabled'};
 }
 const devices=await D.rows(pool,[
  'SELECT s.id,s.endpoint,s.p256dh,s.auth,s.account_id',
  'FROM push_subscriptions s',
  'JOIN accounts a ON a.id=s.account_id AND a.active=1',
  'LEFT JOIN notification_preferences x ON x.account_id=s.account_id AND x.event_key=?',
  'WHERE s.account_id=? AND s.active=1 AND COALESCE(x.enabled,1)=1',
  'ORDER BY s.id LIMIT ?'
 ].join(' '),[job.event_key,job.recipient_id,MAX_DEVICES+1]);
 if(devices.length>MAX_DEVICES){
  await markFailed(pool,job,'push_device_limit_exceeded');
  return {accepted:0,failed:0,skipped:true,reason:'too_many_devices'};
 }
 if(!devices.length){
  await markFailed(pool,job,'push_no_consenting_devices');
  return {accepted:0,failed:0,skipped:true,reason:'no_devices'};
 }
 // Durable pending records are created before contacting any provider.
 // Interrupted runs remain "processing"; never automatically replay them.
 await D.tx(pool,async db=>{
  for(const device of devices)await db.execute([
   'INSERT INTO push_delivery_receipts',
   '(outbox_id,subscription_id,recipient_id,state,reason_code)',
   "VALUES(?,?,?,'pending','pending')"
  ].join(' '),[job.id,device.id,job.recipient_id]);
 });
 let accepted=0,failed=0,skipped=0;
 for(const device of devices){
  if(beforeSend)await beforeSend(device);
  // Recheck student/guardian session ownership and both consent policies just
  // before each provider attempt. An unsubscribed device must not receive Push.
  const owned=await D.one(pool,[
   'SELECT s.id FROM push_subscriptions s',
   'JOIN accounts a ON a.id=s.account_id AND a.active=1',
   'LEFT JOIN notification_preferences n ON n.account_id=s.account_id AND n.event_key=?',
   'WHERE s.id=? AND s.account_id=? AND s.active=1',
   'AND COALESCE(n.enabled,1)=1 LIMIT 1'
  ].join(' '),[job.event_key,device.id,job.recipient_id]);
  const schoolEnabled=await Policy.isEnabled(pool,job.event_key);
  if(!owned||!schoolEnabled){
   await updateReceipt(pool,job,device,{state:'skipped',reason:'opt_out_or_policy_disabled'});
   skipped++;continue;
  }
  try{
   // The payload deliberately excludes student names, reasons, scores,
   // lesson details and potentially unsafe URLs from historical outbox rows.
   const response=await sendNotification({
    endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth}
   },PAYLOAD,{TTL:300,timeout:10000,urgency:'normal'});
   const status=Number(response?.statusCode||201);
   if(status<200||status>=300)throw Object.assign(Error('provider_rejected'),{statusCode:status});
   await updateReceipt(pool,job,device,{state:'accepted',reason:'provider_accepted',status});
   accepted++;
  }catch(e){
   const status=Number(e?.statusCode);
   const result=recordState(Number.isInteger(status)?status:null);
   await updateReceipt(pool,job,device,{...result,status:Number.isInteger(status)?status:null});
   if(result.state==='expired')
    await pool.execute('UPDATE push_subscriptions SET active=0 WHERE id=? AND account_id=?',[device.id,job.recipient_id]);
   failed++;
  }
 }
 await pool.execute('UPDATE notification_outbox SET state=? WHERE id=? AND state=\'processing\'',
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
  if(!await schemaReady(pool))throw C.err(409,'push_receipts_schema_not_installed');
  const send=sendNotification||require('web-push').sendNotification;
  if(!sendNotification)
   require('web-push').setVapidDetails(env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
  const summary={claimed:0,providerAccepted:0,providerRejected:0,skipped:0};
  for(let n=0;n<MAX_JOBS;n++){
   const job=await claim(pool);
   if(!job)break;
   summary.claimed++;
   const result=await processJob(pool,job,send);
   summary.providerAccepted+=result.accepted;
   summary.providerRejected+=result.failed;
   summary.skipped+=result.skipped||0;
  }
  // The dashboard reports when the job processor last completed, not proof
  // that a recipient's mobile displayed a notification.
  await pool.execute([
   'INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',
   'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)'
  ].join(' '),['school_push_dispatch_last_run',new Date().toISOString()]);
  // Never log recipient identifiers, endpoints, auth keys or message bodies.
  logger.log('RD_CONNECT_PUSH_DELIVERY '+JSON.stringify(summary));
  return summary;
 }finally{if(ownPool)await pool.end()}
}
module.exports={CONFIRM,PAYLOAD,MAX_JOBS,MAX_DEVICES,readiness,schemaReady,recordState,
 claim,processJob,run};
