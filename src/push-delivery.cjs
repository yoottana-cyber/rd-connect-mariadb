'use strict';
// Push service receipt != device delivery. No endpoint keys or student data in API logs.
const C=require('./core.cjs'),D=require('./database.cjs');
const {one,rows,tx}=D;
const EVENTS=['attendance_daily','attendance_reminder','truancy','late','behavior','score'];
// Auto pilot has an immutable event allowlist and never includes synthetic test events.
const AUTO_EVENTS=Object.freeze([...EVENTS]);
const AUTO_MAX_AGE_MINUTES=120;
const AUTO_ROLES=Object.freeze({
 attendance_daily:['student','guardian','teacher','affairs','admin'],
 attendance_reminder:['teacher','affairs','admin'],
 truancy:['teacher','affairs','admin','student','guardian'],
 late:['teacher','affairs','admin','student','guardian'],
 behavior:['student','guardian'],
 score:['student','guardian']
});
function autoRecipientAuthorized(eventKey,role,linkActive){
 return Object.hasOwn(AUTO_ROLES,eventKey)&&AUTO_ROLES[eventKey].includes(role)&&Number(linkActive)===1;
}
const MAX_ATTEMPTS=5;
const ALLOWED_HOSTS=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
function validateEndpoint(value){
 if(typeof value!=='string'||value.length>2000)throw C.err(400,'invalid_push_endpoint');
 let url;try{url=new URL(value)}catch{throw C.err(400,'invalid_push_endpoint')}
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)throw C.err(400,'invalid_push_endpoint');
 const h=url.hostname.toLowerCase();
 if(!ALLOWED_HOSTS.includes(h)&&!h.endsWith('.push.apple.com')&&!h.endsWith('.notify.windows.com'))throw C.err(400,'unsupported_push_service');
 return value;
}
function validateKeys(keys){
 if(!keys||typeof keys!=='object')throw C.err(400,'invalid_push_keys');
 const key=keys.p256dh,auth=keys.auth;
 if(typeof key!=='string'||typeof auth!=='string'||!/^[A-Za-z0-9_-]{40,180}={0,2}$/.test(key)||!/^[A-Za-z0-9_-]{16,80}={0,2}$/.test(auth))throw C.err(400,'invalid_push_keys');
 return {key,auth};
}
async function subscribe(p,u,input){
 const endpoint=validateEndpoint(input?.endpoint),{key,auth}=validateKeys(input?.keys);
 const endpointHash=C.sha(endpoint);
 return tx(p,async db=>{
  const old=await one(db,'SELECT id,account_id,active FROM push_subscriptions WHERE endpoint_hash=? FOR UPDATE',[endpointHash]);
  if(old&&String(old.account_id)!==String(u.id)&&Number(old.active)===1)throw C.err(409,'subscription_belongs_to_another_account');
  if(old)await db.execute('UPDATE push_subscriptions SET account_id=?,endpoint=?,p256dh=?,auth=?,active=1 WHERE id=?',[u.id,endpoint,key,auth,old.id]);
  else await db.execute('INSERT INTO push_subscriptions(account_id,endpoint_hash,endpoint,p256dh,auth,active) VALUES(?,?,?,?,?,1)',[u.id,endpointHash,endpoint,key,auth]);
  return {ok:true};
 });
}
async function unsubscribe(db,u,input){
 const endpoint=validateEndpoint(input?.endpoint);
 await db.execute('UPDATE push_subscriptions SET active=0 WHERE account_id=? AND endpoint_hash=?',[u.id,C.sha(endpoint)]);
 return {ok:true};
}
async function devices(db,u){
 const list=await rows(db,'SELECT id,active FROM push_subscriptions WHERE account_id=? ORDER BY id DESC LIMIT 40',[u.id]);
 return {items:list.map(x=>({id:x.id,active:Number(x.active)===1}))};
}
async function disableDevice(db,u,id){
 const sid=C.id(id);
 const [result]=await db.execute('UPDATE push_subscriptions SET active=0 WHERE id=? AND account_id=?',[sid,u.id]);
 if(!result.affectedRows)throw C.err(404,'device_not_found');
 return {ok:true};
}
async function inbox(db,u){
 const list=await rows(db,`SELECT n.id,n.event_key,n.title,n.body,n.created_at,n.state,
 COALESCE(SUM(r.state='accepted'),0) AS accepted,
 COALESCE(SUM(r.state='retry'),0) AS retrying,
 COALESCE(SUM(r.state IN ('invalid','failed','skipped')),0) AS unsuccessful
 FROM notification_outbox n LEFT JOIN push_delivery_receipts r ON r.outbox_id=n.id
 WHERE n.recipient_id=?
 GROUP BY n.id,n.event_key,n.title,n.body,n.created_at,n.state ORDER BY n.id DESC LIMIT 50`,[u.id]);
 return {items:list.map(x=>({...x,accepted:Number(x.accepted),retrying:Number(x.retrying),unsuccessful:Number(x.unsuccessful)}))};
}
async function pushOverview(db,u){
 if(u?.role!=='admin')throw C.err(403,'admin_only');
 const counts=await rows(db,`SELECT event_key,state,COUNT(*) AS total FROM notification_outbox
 WHERE created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY)
 GROUP BY event_key,state ORDER BY event_key,state`);
 const receipts=await rows(db,`SELECT r.state,COUNT(*) AS total FROM push_delivery_receipts r
 JOIN notification_outbox n ON n.id=r.outbox_id
 WHERE n.created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY) GROUP BY r.state`);
 const device=await one(db,'SELECT COUNT(*) AS total FROM push_subscriptions WHERE active=1');
 return {window_days:7,queue:counts.map(x=>({...x,total:Number(x.total)})),receipts:receipts.map(x=>({...x,total:Number(x.total)})),active_devices:Number(device?.total||0)};
}
async function dispatchClaim(p,allowedIds,options={}){
 const auto=options.scope==='phase2e_auto_pilot';
 if(options.scope!==undefined&&!auto)throw C.err(400,'unknown_push_scope');
 if(options.eventKey!==undefined&&options.eventKey!=='test_push')throw C.err(400,'invalid_test_event_filter');
 if(auto&&options.eventKey!==undefined)throw C.err(400,'ambiguous_push_scope');
 if(!Array.isArray(allowedIds)||allowedIds.length<1||allowedIds.length>10)throw C.err(400,'test_recipient_allowlist_required');
 const ids=allowedIds.map(C.id);
 return tx(p,async db=>{
  const n=await one(db,`SELECT n.id,n.recipient_id,n.event_key,n.title,n.body,n.url,n.state
 FROM notification_outbox n WHERE n.recipient_id IN (${ids.map(()=>'?').join(',')}) AND ${options.eventKey?'n.event_key=? AND ':''}${auto?`n.event_key IN (${AUTO_EVENTS.map(()=>'?').join(',')}) AND n.created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL ${AUTO_MAX_AGE_MINUTES} MINUTE) AND `:''}(n.state='queued' OR
 (n.state='processing' AND EXISTS(SELECT 1 FROM push_delivery_receipts r
 WHERE r.outbox_id=n.id AND r.state IN ('pending','retry') AND r.next_attempt_at<=UTC_TIMESTAMP())))
 ORDER BY CASE WHEN n.state='processing' THEN 0 ELSE 1 END,n.id LIMIT 1 FOR UPDATE`,auto?[...ids,...AUTO_EVENTS]:options.eventKey?[...ids,options.eventKey]:ids);
  if(!n)return null;
  if(n.state==='queued'){
   const eligible=await rows(db,`SELECT s.id FROM push_subscriptions s JOIN accounts a ON a.id=s.account_id AND a.active=1
 LEFT JOIN notification_preferences pref ON pref.account_id=s.account_id AND pref.event_key=?
 WHERE s.account_id=? AND s.active=1 AND COALESCE(pref.enabled,1)=1`,[n.event_key,n.recipient_id]);
   if(!eligible.length){await db.execute("UPDATE notification_outbox SET state='failed',attempts=LEAST(attempts+1,255) WHERE id=?",[n.id]);return {id:n.id,skipped:true,reason:'no_eligible_device'}}
   for(const sub of eligible)await db.execute(`INSERT IGNORE INTO push_delivery_receipts(outbox_id,subscription_id,state,next_attempt_at)
 VALUES(?,?,'pending',UTC_TIMESTAMP())`,[n.id,sub.id]);
   await db.execute("UPDATE notification_outbox SET state='processing',attempts=LEAST(attempts+1,255) WHERE id=?",[n.id]);
  }
  return {id:n.id,title:n.title,body:n.body,url:n.url,event_key:n.event_key,recipient_id:n.recipient_id,skipped:false};
 });
}
async function dueReceipts(db,job){
 return rows(db,`SELECT r.id,r.subscription_id,r.attempts,s.account_id,s.active,s.endpoint,s.p256dh,s.auth,
 a.active AS recipient_active,a.role AS recipient_role,
 CASE
 WHEN a.role='student' THEN EXISTS(SELECT 1 FROM student_account_links sl JOIN students st ON st.id=sl.student_id AND st.active=1 WHERE sl.account_id=s.account_id)
 WHEN a.role='guardian' THEN EXISTS(SELECT 1 FROM guardian_student_links gl JOIN students st ON st.id=gl.student_id AND st.active=1 WHERE gl.guardian_id=s.account_id)
 WHEN a.role IN ('admin','teacher','affairs') THEN EXISTS(SELECT 1 FROM classroom_advisors ca WHERE ca.teacher_id=s.account_id)
 ELSE 0 END AS current_link_active,
 COALESCE(pref.enabled,1) AS permission
 FROM push_delivery_receipts r
 LEFT JOIN push_subscriptions s ON s.id=r.subscription_id
 LEFT JOIN accounts a ON a.id=s.account_id
 LEFT JOIN notification_preferences pref ON pref.account_id=s.account_id AND pref.event_key=?
 WHERE r.outbox_id=? AND r.state IN ('pending','retry') AND r.next_attempt_at<=UTC_TIMESTAMP()
 ORDER BY r.id LIMIT 10`,[job.event_key,job.id]);
}
function classify(error,attempts){
 const n=Number(error?.statusCode);
 if(n===404||n===410)return {state:'invalid',error:'endpoint_gone',http:n,wait:0};
 if(n===408||n===425||n===429||n>=500&&n<=599||!n){
  if(attempts<MAX_ATTEMPTS)return {state:'retry',error:n?'http_transient':'network_error',http:n||null,wait:Math.min(3600,30*Math.pow(2,attempts-1))};
  return {state:'failed',error:'retry_exhausted',http:n||null,wait:0};
 }
 return {state:'failed',error:'http_permanent',http:n||null,wait:0};
}
async function completeReceipt(db,id,state,attempts,code=null,http=null,wait=0){
 if(state==='retry')await db.execute(`UPDATE push_delivery_receipts SET state=?,attempts=?,error_code=?,http_status=?,
 last_attempt_at=UTC_TIMESTAMP(),next_attempt_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND) WHERE id=?`,[state,attempts,code,http,wait,id]);
 else await db.execute(`UPDATE push_delivery_receipts SET state=?,attempts=?,error_code=?,http_status=?,
 last_attempt_at=UTC_TIMESTAMP() WHERE id=?`,[state,attempts,code,http,id]);
}
async function dispatchOne(db,job,receipt,push,options={}){
 const attempts=Math.min(MAX_ATTEMPTS,Number(receipt.attempts)+1);
 if(!receipt.endpoint||String(receipt.account_id)!==String(job.recipient_id)||Number(receipt.active)!==1||Number(receipt.recipient_active)!==1||Number(receipt.permission)!==1||(options.strictAuto===true&&!autoRecipientAuthorized(job.event_key,receipt.recipient_role,receipt.current_link_active))){
  await completeReceipt(db,receipt.id,'skipped',Number(receipt.attempts),'no_longer_authorized');
  return 'skipped';
 }
 let response,sendError;
 try{response=await push.sendNotification({endpoint:receipt.endpoint,keys:{p256dh:receipt.p256dh,auth:receipt.auth}},
    JSON.stringify({id:job.id,title:'RD CONNECT มีการแจ้งเตือนใหม่',body:'เปิดระบบเพื่อดูรายละเอียดด้วยบัญชีของคุณ',url:'./'}),{TTL:3600,timeout:8000});}
 catch(error){sendError=error}
 if(!sendError){const status=Number(response?.statusCode||201);
  if(status>=200&&status<300){await completeReceipt(db,receipt.id,'accepted',attempts,null,status);return 'accepted'}
  sendError={statusCode:status};
 }
 const c=classify(sendError,attempts);
 await completeReceipt(db,receipt.id,c.state,attempts,c.error,c.http,c.wait);
 if(c.state==='invalid')await db.execute('UPDATE push_subscriptions SET active=0 WHERE id=? AND account_id=?',[receipt.subscription_id,job.recipient_id]);
 return c.state;
}
async function finalize(db,id){
 const counts=await one(db,`SELECT COALESCE(SUM(state IN ('pending','retry')),0) AS remaining,
 COALESCE(SUM(state='accepted'),0) AS accepted FROM push_delivery_receipts WHERE outbox_id=?`,[id]);
 const state=Number(counts?.remaining)>0?'processing':Number(counts?.accepted)>0?'sent':'failed';
 await db.execute('UPDATE notification_outbox SET state=? WHERE id=?',[state,id]);
 return state;
}
module.exports={EVENTS,AUTO_EVENTS,AUTO_MAX_AGE_MINUTES,AUTO_ROLES,autoRecipientAuthorized,MAX_ATTEMPTS,validateEndpoint,validateKeys,subscribe,unsubscribe,devices,disableDevice,inbox,pushOverview,dispatchClaim,dueReceipts,classify,dispatchOne,finalize};
