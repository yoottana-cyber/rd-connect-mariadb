'use strict';
// Existing RD CONNECT Push device settings. These endpoints never dispatch Push.
// Registering a browser is distinct from confirmation that a dispatcher ran.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const ROLES=new Set(['admin','teacher','affairs','student','guardian']);
const KEY=/^[A-Za-z0-9_-]+$/;
function allowed(u){if(!ROLES.has(u?.role))throw C.err(403,'push_account_required');return C.id(u.id)}
function base64url(value){
 if(typeof value!=='string'||!KEY.test(value))return null;
 try{
  const bytes=Buffer.from(value,'base64url');
  if(bytes.toString('base64url')!==value)return null;
  return bytes;
 }catch{return null}
}
function vapid(env={}){
 const names=['RD_VAPID_PUBLIC','RD_VAPID_PRIVATE','RD_VAPID_SUBJECT'];
 const missing=names.filter(x=>typeof env[x]!=='string'||!env[x].trim());
 if(missing.length)return {ready:false,code:'missing_settings',missing};
 const subject=env.RD_VAPID_SUBJECT.trim();
 if(!(/^mailto:[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(subject)||
    /^https:\/\/[a-z0-9.-]+(?:\/[^\s]*)?$/i.test(subject)))
  return {ready:false,code:'invalid_subject',missing:[]};
 const pub=base64url(env.RD_VAPID_PUBLIC),priv=base64url(env.RD_VAPID_PRIVATE);
 if(!pub||pub.length!==65||pub[0]!==4||!priv||priv.length!==32)
  return {ready:false,code:'invalid_keypair',missing:[]};
 try{
  const ecdh=crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(priv);
  if(!crypto.timingSafeEqual(ecdh.getPublicKey(null,'uncompressed'),pub))
   return {ready:false,code:'keypair_mismatch',missing:[]};
 }catch{return {ready:false,code:'invalid_keypair',missing:[]}}
 return {ready:true,code:'ready',missing:[]};
}
function config(u,env){
 allowed(u);
 const v=vapid(env);
 return {enabled:v.ready,publicKey:v.ready?env.RD_VAPID_PUBLIC:null,
  // Registration readiness must never be confused with dispatch readiness.
  delivery_ready:false,dispatcher_ready:false,
  delivery_configured:require('./legacy-push-delivery-live.cjs').readiness(env).ready,
  reason:v.ready?'dispatcher_not_active':v.code};
}
// Report actual worker activity, not merely configured VAPID/flags. A recent
// heartbeat is shared by all account roles; no recipient metadata is exposed.
async function configLive(db,u,env){
 const result=config(u,env);
 const delivery=require('./legacy-push-delivery-live.cjs').readiness(env);
 if(!delivery.ready)return {...result,reason:delivery.code};
 const row=await D.one(db,
  "SELECT setting_value FROM app_settings WHERE setting_key='school_push_dispatch_last_run'");
 const last=Date.parse(String(row?.setting_value||''));
 const running=Number.isFinite(last)&&last<=Date.now()+60000&&
  Date.now()-last<900000;
 return {...result,delivery_ready:running,dispatcher_ready:running,
  delivery_configured:true,reason:running?'recent_dispatch_run':'dispatcher_not_active'};
}
function endpoint(value){
 if(typeof value!=='string'||value.length>2000||value.length<18)
  throw C.err(400,'invalid_push_endpoint');
 let url;
 try{url=new URL(value)}catch{throw C.err(400,'invalid_push_endpoint')}
 if(url.protocol!=='https:'||url.username||url.password||url.hash||
    url.port||url.hostname==='localhost'||url.hostname.endsWith('.local'))
  throw C.err(400,'invalid_push_endpoint');
 if(/^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(url.hostname)||
    url.hostname==='[::1]'||url.hostname==='[::]')
  throw C.err(400,'invalid_push_endpoint');
 return value;
}
function bodyEndpoint(b){
 if(!b||Array.isArray(b)||typeof b!=='object'||
    Object.keys(b).length!==1||!Object.hasOwn(b,'endpoint'))
  throw C.err(400,'invalid_subscription');
 return endpoint(b.endpoint);
}
function bodySubscription(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||
    Object.keys(b).some(x=>!['endpoint','keys','expirationTime'].includes(x))||
    !b.keys||typeof b.keys!=='object'||Array.isArray(b.keys)||
    Object.keys(b.keys).length!==2||
    Object.keys(b.keys).some(x=>!['p256dh','auth'].includes(x)))
  throw C.err(400,'invalid_subscription');
 const ep=endpoint(b.endpoint),p=base64url(b.keys.p256dh),a=base64url(b.keys.auth);
 if(!p||p.length!==65||p[0]!==4||!a||a.length!==16)
  throw C.err(400,'invalid_subscription_keys');
 return {endpoint:ep,p256dh:b.keys.p256dh,auth:b.keys.auth};
}
async function status(db,u,b){
 const uid=allowed(u),ep=bodyEndpoint(b);
 const row=await D.one(db,
  'SELECT id FROM push_subscriptions WHERE account_id=? AND endpoint_hash=? AND active=1',
  [uid,C.sha(ep)]);
 return {subscribed:!!row};
}
async function subscribe(db,u,body,env){
 const uid=allowed(u),sub=bodySubscription(body);
 const v=vapid(env);
 if(!v.ready)throw C.err(409,'push_vapid_not_ready');
 // The browser must opt in first; this server never prompts for permission.
 // Explicit subscribe transfers an existing shared-origin endpoint to the
 // signed-in account. Passive status checks never transfer ownership.
 const owner=await D.one(db,
  'SELECT account_id FROM push_subscriptions WHERE endpoint_hash=?',
  [C.sha(sub.endpoint)]);
 await db.execute([
  'INSERT INTO push_subscriptions(account_id,endpoint_hash,endpoint,p256dh,auth,active)',
  'VALUES(?,?,?,?,?,1)',
  'ON DUPLICATE KEY UPDATE account_id=VALUES(account_id),',
  'endpoint=VALUES(endpoint),p256dh=VALUES(p256dh),auth=VALUES(auth),active=1'
 ].join(' '),[uid,C.sha(sub.endpoint),sub.endpoint,sub.p256dh,sub.auth]);
 // Audit without exposing the Push endpoint, auth secret or p256dh key.
 await D.log(db,uid,'push_device_subscribed','push_subscriptions',C.sha(sub.endpoint).slice(0,24));
 return {ok:true,subscribed:true,delivery_ready:false,
  moved_from_other_account:!!owner&&String(owner.account_id)!==uid};
}
async function unsubscribe(db,u,b){
 const uid=allowed(u),ep=bodyEndpoint(b);
 const [result]=await db.execute(
  'UPDATE push_subscriptions SET active=0 WHERE account_id=? AND endpoint_hash=? AND active=1',
  [uid,C.sha(ep)]);
 if(Number(result?.affectedRows)>0)
  await D.log(db,uid,'push_device_unsubscribed','push_subscriptions',C.sha(ep).slice(0,24));
 return {ok:true,subscribed:false,changed:Number(result?.affectedRows||0)>0};
}
async function test(db,u,b){
 const mine=await status(db,u,b);
 return mine.subscribed?
  {accepted:false,code:'dispatcher_not_active',providerStatus:null}:
  {accepted:false,code:'device_not_registered',providerStatus:null};
}
async function diagnostics(db,u,env){
 S.staff(u);
 const v=vapid(env),uid=allowed(u);
 const [count,recent]=await Promise.all([
  D.one(db,'SELECT COUNT(*) AS n FROM push_subscriptions WHERE account_id=? AND active=1',[uid]),
  D.one(db,'SELECT id,event_key,state,created_at FROM notification_outbox WHERE recipient_id=? ORDER BY id DESC LIMIT 1',[uid])
 ]);
 const delivery=require('./legacy-push-delivery-live.cjs').readiness(env);
 let lastRun=null;
 if(delivery.ready){
  const heartbeat=await D.one(db,
   "SELECT setting_value FROM app_settings WHERE setting_key='school_push_dispatch_last_run'");
  lastRun=heartbeat?.setting_value||null;
 }
 const recentAt=lastRun?Date.parse(String(lastRun)):NaN;
 const runningRecently=delivery.ready&&Number.isFinite(recentAt)&&
  recentAt<=Date.now()+60000&&Date.now()-recentAt<900000;
 let receipt=null;
 // Only look up a receipt belonging to the current user and current outbox.
 if(recent?.id){
  const table=await D.one(db,
   "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'");
  if(Number(table?.n)===1){
   receipt=await D.one(db,[
    'SELECT r.state,r.http_status,r.error_code,r.updated_at',
    'FROM push_delivery_receipts r',
    'JOIN notification_outbox o ON o.id=r.outbox_id',
    'WHERE o.recipient_id=? AND r.outbox_id=?',
    "ORDER BY (r.state='accepted') DESC,r.id DESC LIMIT 1"
   ].join(' '),[uid,recent.id]);
  }
 }
 return {vapid:v,registeredDevices:Number(count?.n||0),
  dispatcher:{ready:runningRecently,configured:delivery.ready,
   code:runningRecently?'recent_dispatch_run':delivery.code,
   lastRun:lastRun||null,scope:'explicit_rebuild_delivery'},
  delivery_ready:runningRecently,
  recent:recent?{event_key:recent.event_key,state:recent.state,
   created_at:recent.created_at,
   receiptState:receipt?.state||null,
   reasonCode:receipt?.error_code||null,
   providerStatus:receipt?.http_status==null?null:Number(receipt.http_status)}:null};
}
module.exports={vapid,config,configLive,endpoint,bodyEndpoint,bodySubscription,status,subscribe,
 unsubscribe,test,diagnostics};
