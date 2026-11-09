'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const P=require('../src/legacy-push-devices-live.cjs');
const D=require('../src/database.cjs');
const now=Date.parse('2026-11-07T10:00:00Z');
const configured={ready:true,code:'ready'},disabled={ready:false,code:'dispatcher_not_active'};
test('Push diagnostic reports no heartbeat instead of falsely reporting ready',()=>{
 const state=P.dispatcherState(configured,null,now);
 assert.deepEqual(state,{ready:false,code:'dispatcher_no_heartbeat',lastRun:null});
 assert.equal(P.dispatcherState(configured,'invalid',now).code,'dispatcher_no_heartbeat');
 assert.deepEqual(P.dispatcherState(disabled,null,now),
  {ready:false,code:'dispatcher_not_active',lastRun:null});
});
test('Push diagnostic distinguishes recent, stale and future-dated worker runs',()=>{
 const iso=ms=>new Date(ms).toISOString();
 assert.equal(P.dispatcherState(configured,iso(now-60000),now).code,'recent_dispatch_run');
 assert.equal(P.dispatcherState(configured,iso(now-899999),now).ready,true);
 assert.deepEqual(P.dispatcherState(configured,iso(now-900000),now),
  {ready:false,code:'dispatcher_heartbeat_stale',lastRun:iso(now-900000)});
 assert.equal(P.dispatcherState(configured,iso(now+61000),now).ready,false);
 assert.equal(P.dispatcherState(configured,iso(now+61000),now).code,'dispatcher_heartbeat_stale');
});
test('authenticated Push diagnostics use only current account and report a stale dispatcher safely',async()=>{
 const pair=crypto.createECDH('prime256v1');pair.generateKeys();
 const env={RD_DB_NAME:'ratsadaa_rebuild_lab',RD_OPERATION_MODE:'live',
  RD_PUSH_DELIVERY_ENABLED:'1',RD_PUSH_DISPATCH_CONFIRM:'ENABLE_SCHOOL_REBUILD_DELIVERY',
  RD_PUSH_CUTOVER_AFTER_UTC:'2026-11-06T00:00:00Z',
  RD_VAPID_PUBLIC:pair.getPublicKey().toString('base64url'),
  RD_VAPID_PRIVATE:pair.getPrivateKey().toString('base64url'),
  RD_VAPID_SUBJECT:'mailto:rd-connect@school.example'};
 const prior=D.one,calls=[];
 D.one=async(db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('COUNT(*) AS n FROM push_subscriptions'))return {n:2};
  if(sql.includes('FROM notification_outbox'))return null;
  if(sql.includes('school_push_dispatch_last_run'))return {setting_value:'2000-01-01T00:00:00.000Z'};
  throw Error('unexpected_query');
 };
 try{
  const data=await P.diagnostics({}, {role:'affairs',id:8},env);
  assert.equal(data.dispatcher.configured,true);
  assert.equal(data.dispatcher.ready,false);
  assert.equal(data.dispatcher.code,'dispatcher_heartbeat_stale');
  assert.equal(data.delivery_ready,false);
  assert.equal(data.registeredDevices,2);
  assert.equal(data.recent,null);
  assert.equal(calls.filter(c=>c.args.length).length,2);
  assert.ok(calls.filter(c=>c.args.length).every(c=>String(c.args[0])==='8'));
  assert.equal(JSON.stringify(data).includes(env.RD_VAPID_PRIVATE),false);
  const config=await P.configLive({}, {role:'student',id:11},env);
  assert.equal(config.delivery_configured,true);
  assert.equal(config.delivery_ready,false);
  assert.equal(config.dispatcher_ready,false);
  assert.equal(config.reason,'dispatcher_heartbeat_stale');
  assert.equal(config.dispatcher_last_run,'2000-01-01T00:00:00.000Z');
 }finally{D.one=prior}
});
