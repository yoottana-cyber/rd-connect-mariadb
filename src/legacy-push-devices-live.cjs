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
// A configured dispatcher is not necessarily running. Keep this separate
// from browser Push permission and from provider acceptance for any one job.
function dispatcherState(delivery,lastRun,now=Date.now()){
 const raw=typeof lastRun==='string'&&lastRun.trim()?lastRun.trim():null;
 if(!delivery.ready)return {ready:false,code:delivery.code,lastRun:raw};
 const last=raw?Date.parse(raw):NaN;
 if(!Number.isFinite(last))return {ready:false,code:'dispatcher_no_heartbeat',lastRun:raw};
 const fresh=last<=now+60000&&now-last<900000;
 return {ready:fresh,code:fresh?'recent_dispatch_run':'dispatcher_heartbeat_stale',lastRun:raw};
}
// Report actual worker activity, not merely configured VAPID/flags. A recent
// heartbeat is shared by all account roles; no recipient metadata is exposed.
async function configLive(db,u,env){
 const result=config(u,env);
 const delivery=require('./legacy-push-delivery-live.cjs').readiness(env);
 if(!delivery.ready)return {...result,reason:delivery.code};
 const row=await D.one(db,
  "SELECT setting_value FROM app_settings WHERE setting_key='school_push_dispatch_last_run'");
 const state=dispatcherState(delivery,row?.setting_value||null);
 return {...result,delivery_ready:state.ready,dispatcher_ready:state.ready,
  delivery_configured:true,reason:state.code,dispatcher_last_run:state.lastRun};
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
async function test(db,u,b,env={},sendNotification=null){
 const uid=allowed(u),ep=bodyEndpoint(b);
 const device=await D.one(db,[
  'SELECT id,endpoint,p256dh,auth FROM push_subscriptions',
  'WHERE account_id=? AND endpoint_hash=? AND active=1 LIMIT 1'
 ].join(' '),[uid,C.sha(ep)]);
 if(!device)return {accepted:false,code:'device_not_registered',providerStatus:null};
 const delivery=require('./legacy-push-delivery-live.cjs').readiness(env);
 if(!delivery.ready)return {accepted:false,code:delivery.code,providerStatus:null};
 // One opted-in test per account per minute, no student event or outbox item.
 const recent=await D.one(db,[
  'SELECT id FROM audit_logs WHERE actor_id=? AND action=?',
  'AND created_at>DATE_SUB(NOW(),INTERVAL 60 SECOND) LIMIT 1'
 ].join(' '),[uid,'push_test_requested']);
 if(recent)return {accepted:false,code:'push_test_rate_limited',providerStatus:null};
 await D.log(db,uid,'push_test_requested','push_subscriptions',device.id);
 // Recheck ownership after the async audit step. Never test another account.
 const stillOwned=await D.one(db,[
  'SELECT s.id FROM push_subscriptions s',
  'JOIN accounts a ON a.id=s.account_id AND a.active=1',
  'WHERE s.id=? AND s.account_id=? AND s.active=1 LIMIT 1'
 ].join(' '),[device.id,uid]);
 if(!stillOwned)return {accepted:false,code:'device_not_registered',providerStatus:null};
 let send=sendNotification;
 if(!send){
  const wp=require('web-push');
  wp.setVapidDetails(env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
  send=wp.sendNotification;
 }
 let result,failed;
 try{
  result=await send({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth}},
   JSON.stringify({kind:'push_test',audience:u.role}),{TTL:60,timeout:10000});
 }catch(e){failed=e}
 const code=Number(failed?.statusCode??result?.statusCode);
 const statusCode=Number.isInteger(code)&&code>=100&&code<=599?code:null;
 if(!failed&&statusCode>=200&&statusCode<300)
  return {accepted:true,code:'provider_accepted',providerStatus:statusCode};
 if([404,410].includes(statusCode))
  await db.execute('UPDATE push_subscriptions SET active=0 WHERE id=? AND account_id=?',
   [device.id,uid]);
 return {accepted:false,code:statusCode?'provider_rejected':'network_or_crypto_error',
  providerStatus:statusCode};
}

function summarizeReceipts(rows){
 // Provider receipts are evidence of acceptance by a push service only,
 // NEVER of display/open on a handset. Do not privilege one 2xx over failures.
 const counts={pending:0,retry:0,accepted:0,invalid:0,failed:0};
 for(const row of rows||[])if(Object.hasOwn(counts,row.state))counts[row.state]++;
 const total=Object.values(counts).reduce((a,b)=>a+b,0);
 const unresolved=counts.pending+counts.retry;
 const state=!total?null:
  unresolved?'pending':
  counts.accepted===total?'accepted':
  counts.accepted>0?'partial':
  counts.invalid===total?'invalid':
  counts.failed+counts.invalid===total?'failed':'mixed';
 const single=total===1?(rows||[]).find(r=>Object.hasOwn(counts,r.state)):null;
 return {receiptState:state,receiptCounts:counts,receiptTotal:total,
  providerStatus:single?.http_status==null?null:Number(single.http_status),
  reasonCode:single?.error_code||null};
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
 const state=dispatcherState(delivery,lastRun);
 let receipts=[];
 // Show the entire latest-job receipt outcome, not the first accepted device.
 // The outbox ownership join prevents leaking another account's device state.
 if(recent?.id){
  const table=await D.one(db,
   "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'");
  if(Number(table?.n)===1){
   receipts=await D.rows(db,[
    'SELECT r.state,r.http_status,r.error_code',
    'FROM push_delivery_receipts r',
    'JOIN notification_outbox o ON o.id=r.outbox_id',
    'WHERE o.recipient_id=? AND r.outbox_id=?',
    'ORDER BY r.id DESC LIMIT 50'
   ].join(' '),[uid,recent.id]);
  }
 }
 const evidence=summarizeReceipts(receipts);
 return {vapid:v,registeredDevices:Number(count?.n||0),
  dispatcher:{ready:state.ready,configured:delivery.ready,
   code:state.code,
   lastRun:state.lastRun,scope:'explicit_rebuild_delivery'},
  delivery_ready:state.ready,
  recent:recent?{event_key:recent.event_key,state:recent.state,
   created_at:recent.created_at,...evidence}:null};
}
module.exports={vapid,config,configLive,dispatcherState,endpoint,bodyEndpoint,bodySubscription,status,subscribe,
 unsubscribe,test,summarizeReceipts,diagnostics};
