'use strict';
// Phase2D LAB push test center: users may queue ONLY their OWN synthetic alert.
// Sending remains a separate explicitly guarded DirectAdmin action.
const C=require('./core.cjs'),D=require('./database.cjs');
const {one,rows,tx}=D;
const TEST_EVENT='test_push';
const CONFIRM='ALLOW_REBUILD_LAB_SELF_PUSH_TEST_ONLY';
const LAB='ratsadaa_rebuild_lab';
function guard(env=process.env){
 if(env.RD_DB_NAME!==LAB||env.RD_PUSH_LAB_TEST_CONFIRM!==CONFIRM)return false;
 const ids=String(env.RD_PUSH_TEST_ACCOUNT_IDS||'');
 if(!/^[1-9]\d*(,[1-9]\d*){0,9}$/.test(ids))return false;
 return ids;
}
function allowed(env,u){
 if(!u?.id||!['admin','teacher','affairs','student','guardian'].includes(u.role))return false;
 const ids=guard(env);
 return !!ids&&ids.split(',').includes(String(u.id));
}
async function status(db,u,env=process.env){
 const enabled=allowed(env,u);
 if(!enabled)return {enabled:false,can_queue:false,active_devices:0,recent:null};
 const [device,recent]=await Promise.all([
  one(db,'SELECT COUNT(*) AS n FROM push_subscriptions WHERE account_id=? AND active=1',[u.id]),
  one(db,`SELECT id,state,created_at FROM notification_outbox WHERE recipient_id=? AND event_key=?
 ORDER BY id DESC LIMIT 1`,[u.id,TEST_EVENT])
 ]);
 const devices=Number(device?.n||0);
 return {enabled:true,can_queue:devices>0,active_devices:devices,
  recent:recent?{id:recent.id,state:recent.state,created_at:recent.created_at}:null};
}
async function queue(pool,u,env=process.env){
 if(!allowed(env,u))throw C.err(403,'push_lab_test_not_enabled_for_account');
 return tx(pool,async db=>{
  // Serialize repeat requests for this account; leave all other accounts untouched.
  const account=await one(db,'SELECT id FROM accounts WHERE id=? AND active=1 FOR UPDATE',[u.id]);
  if(!account)throw C.err(403,'account_inactive');
  const device=await one(db,'SELECT COUNT(*) AS n FROM push_subscriptions WHERE account_id=? AND active=1',[u.id]);
  if(!Number(device?.n))throw C.err(409,'push_test_requires_device');
  const previous=await one(db,`SELECT id,state FROM notification_outbox
 WHERE recipient_id=? AND event_key=? AND created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 10 MINUTE)
 ORDER BY id DESC LIMIT 1 FOR UPDATE`,[u.id,TEST_EVENT]);
  if(previous)return {ok:true,queued:false,reason:'cooldown_10_minutes',outbox_id:previous.id,state:previous.state};
  const [result]=await db.execute(`INSERT INTO notification_outbox(recipient_id,event_key,title,body,url)
 VALUES(?,?,'RD CONNECT LAB','ข้อความทดสอบ Push จากบัญชีของคุณ','/')`,[u.id,TEST_EVENT]);
  await D.log(db,u.id,'test_push_queued','notification_outbox',result.insertId);
  return {ok:true,queued:true,reason:'queued_only',outbox_id:result.insertId,
   note:'not_dispatched'};
 });
}
module.exports={TEST_EVENT,CONFIRM,LAB,guard,allowed,status,queue};
