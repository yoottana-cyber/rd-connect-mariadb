'use strict';
const t=require('node:test'),a=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const old=Module._load;
Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return old.apply(this,arguments)};
const Push=require('../src/push-delivery.cjs'),Send=require('../scripts/push-dispatch.cjs');
const Migration=require('../scripts/phase2d-migrate.cjs'),Schema=require('../scripts/schema.cjs'),Phase2=require('../scripts/phase2-migrate.cjs');
Module._load=old;
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'},guardian={id:3,role:'guardian'};
const env={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'test',RD_DB_PASSWORD:'synthetic',
 RD_PUSH_DISPATCH_CONFIRM:Send.CONFIRM,RD_PUSH_TEST_ACCOUNT_IDS:'2,3',RD_VAPID_PUBLIC:'fake_public',
 RD_VAPID_PRIVATE:'fake_private',RD_VAPID_SUBJECT:'mailto:test@example.org'};
const mockDB=(handler)=>{const logs=[];return {logs,async execute(sql,args=[]){logs.push({sql,args});return [await handler(sql,args)]}}};
const fakePool=handler=>{
 const events=[],db={
  async beginTransaction(){events.push('begin')},async commit(){events.push('commit')},async rollback(){events.push('rollback')},release(){},
  async execute(sql,args=[]){events.push({sql,args});return [await handler(sql,args)]}
 };
 return {events,async getConnection(){return db}};
};
t('phase2D guarded strictly to isolated LAB and explicit synthetic account allowlist',()=>{
 a.deepEqual(Send.guard(env),['2','3']);
 for(const e of [{...env,RD_DB_NAME:'ratsadaa_connect_lab'},{...env,RD_DB_NAME:'ratsadaa_prod'},
  {...env,RD_PUSH_DISPATCH_CONFIRM:''},{...env,RD_PUSH_TEST_ACCOUNT_IDS:''},
  {...env,RD_PUSH_TEST_ACCOUNT_IDS:'2,3;DELETE'},{...env,RD_PUSH_TEST_ACCOUNT_IDS:'1,2,3,4,5,6,7,8,9,10,11'}])
  a.throws(()=>Send.guard(e));
 a.throws(()=>Migration.guard({...env,RD_DB_NAME:'ratsadaa_prod'},'--apply'));
 a.throws(()=>Migration.guard(env,'--apply'),/explicit_phase2d_confirmation_required/);
});
t('browser push endpoints must be standard HTTPS push providers (no SSRF to arbitrary host)',()=>{
 for(const endpoint of ['http://fcm.googleapis.com/x','https://localhost/x','https://127.0.0.1/x',
  'https://example.org/push','https://fcm.googleapis.com:444/send','https://foo@fcm.googleapis.com/send'])
  a.throws(()=>Push.validateEndpoint(endpoint));
 for(const endpoint of ['https://fcm.googleapis.com/fcm/send/X','https://updates.push.services.mozilla.com/wpush/v2/X',
  'https://web.push.apple.com/Q','https://wns2-hk2p.notify.windows.com/w/?token=123'])a.equal(Push.validateEndpoint(endpoint),endpoint);
});
t('push key formats are validated',()=>{
 a.throws(()=>Push.validateKeys({p256dh:'short',auth:'bad'}));
 a.deepEqual(Push.validateKeys({p256dh:'A'.repeat(87),auth:'B'.repeat(22)}),{key:'A'.repeat(87),auth:'B'.repeat(22)});
});
t('subscription rebind from another ACTIVE account is forbidden',async()=>{
 const p=fakePool(sql=>sql.includes('FROM push_subscriptions')?[{id:9,account_id:99,active:1}]:[]);
 await a.rejects(()=>Push.subscribe(p,teacher,{endpoint:'https://fcm.googleapis.com/fcm/send/x',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}}),/subscription_belongs_to_another_account/);
 a.ok(p.events.includes('rollback'));a.equal(p.events.some(x=>x.sql?.startsWith('UPDATE push_subscriptions')),false);
});
t('one account can unregister only its own push endpoint and device ID',async()=>{
 const db=mockDB(sql=>sql.startsWith('UPDATE push_subscriptions')?{affectedRows:1}:[]);
 await Push.unsubscribe(db,teacher,{endpoint:'https://fcm.googleapis.com/fcm/send/x'});
 a.match(db.logs[0].sql,/account_id=\?/);a.equal(db.logs[0].args[0],teacher.id);
 await Push.disableDevice(db,teacher,'12');
 a.match(db.logs[1].sql,/id=\? AND account_id=\?/);
 a.deepEqual(db.logs[1].args,['12',teacher.id]);
 await a.rejects(()=>Push.disableDevice(db,teacher,'12 OR 1=1'),/invalid_id/);
});
t('admin aggregate is privileged; no endpoints or VAPID secrets returned',async()=>{
 const db=mockDB(()=>{throw Error('should_not_query')});
 await a.rejects(()=>Push.pushOverview(db,guardian),/admin_only/);
 a.equal(db.logs.length,0);
});
t('push claim requires recipient allowlist and never selects other accounts',async()=>{
 const db=fakePool(sql=>sql.includes('FROM notification_outbox')?[]:[]);
 await a.rejects(()=>Push.dispatchClaim(db,[]),/test_recipient_allowlist_required/);
 const result=await Push.dispatchClaim(db,['2','3']);
 a.equal(result,null);
 const query=db.events.find(x=>x.sql?.includes('FROM notification_outbox'));
 a.match(query.sql,/n.recipient_id IN \(\?,\?\)/);
 a.deepEqual(query.args,['2','3']);
});
t('retry policy handles transient 429/503 and permanent 404/410 without endless retries',()=>{
 a.deepEqual(Push.classify({statusCode:410},1).state,'invalid');
 a.deepEqual(Push.classify({statusCode:404},1).state,'invalid');
 a.equal(Push.classify({statusCode:429},1).state,'retry');
 a.equal(Push.classify({statusCode:503},1).wait,30);
 a.equal(Push.classify({statusCode:503},2).wait,60);
 a.equal(Push.classify({statusCode:503},5).state,'failed');
 a.equal(Push.classify({statusCode:403},1).state,'failed');
 a.equal(Push.classify({code:'ETIMEDOUT'},1).state,'retry');
});
const job={id:12,recipient_id:2,event_key:'truancy',title:'แจ้งเตือนตัวอย่าง',body:'ข้อความสมมติ'};
const receipt={id:15,subscription_id:20,account_id:2,active:1,recipient_active:1,permission:1,
 endpoint:'https://fcm.googleapis.com/fcm/send/x',p256dh:'A'.repeat(87),auth:'B'.repeat(22),attempts:0};
t('accepted means only push-gateway acceptance and has receipt status; never claims device delivered',async()=>{
 const db=mockDB(()=>({affectedRows:1}));
 const push={async sendNotification(s,payload,opts){const x=JSON.parse(payload);a.equal(x.id,12);a.equal(x.url,'./');a.equal(opts.TTL,3600);return {statusCode:201}}};
 const status=await Push.dispatchOne(db,job,receipt,push);
 a.equal(status,'accepted');
 a.match(db.logs[0].sql,/UPDATE push_delivery_receipts/);
 a.deepEqual(db.logs[0].args.slice(0,5),['accepted',1,null,201,15]);
});
t('temporary errors create delayed retries while expired subscriptions are deactivated',async()=>{
 const error={statusCode:503};const db=mockDB(()=>({affectedRows:1}));
 const state=await Push.dispatchOne(db,job,receipt,{sendNotification:async()=>{throw error}});
 a.equal(state,'retry');a.deepEqual(db.logs[0].args.slice(0,6),['retry',1,'http_transient',503,30,15]);
 const db2=mockDB(()=>({affectedRows:1}));
 a.equal(await Push.dispatchOne(db2,job,receipt,{sendNotification:async()=>{throw {statusCode:410}}}),'invalid');
 a.match(db2.logs[1].sql,/UPDATE push_subscriptions SET active=0/);
});
t('revoked recipient / disabled preference is skipped without network sending',async()=>{
 const db=mockDB(()=>({affectedRows:1}));let sent=false;
 const x=await Push.dispatchOne(db,job,{...receipt,permission:0},{sendNotification:async()=>{sent=true}});
 a.equal(x,'skipped');a.equal(sent,false);a.equal(db.logs[0].args[0],'skipped');
});
t('database receipt failure must surface instead of being mistaken for a transient push failure',async()=>{
 const db=mockDB(()=>{throw Error('database_down')});
 await a.rejects(()=>Push.dispatchOne(db,job,receipt,{sendNotification:async()=>({statusCode:201})}),/database_down/);
 a.equal(db.logs.length,1);
});
function migrationMock(failDDL=false){
 const state={names:[...Schema.TABLES,...Phase2.TABLES],fks:36,marker:null,ddl:0,closed:false};
 const conn={
  async execute(sql,args=[]){
   if(sql.includes('GET_LOCK('))return [[{acquired:1}]];
   if(sql.includes('TABLE_NAME FROM information_schema.TABLES'))return [state.names.map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('CONSTRAINT_TYPE=\'FOREIGN KEY\''))return [[{n:state.fks}]];
   if(sql.includes("setting_key='schema_sha256'"))return [[{setting_value:Schema.SHA}]];
   if(sql.includes("setting_key='phase2_staff_monitor_v1'"))return [[{setting_value:'complete'}]];
   if(sql.includes("setting_key='phase2d_push_receipts_v1'"))return [state.marker?[{setting_value:state.marker}]:[]];
   if(sql.startsWith('INSERT INTO app_settings(')){state.marker=args[1];return [{affectedRows:1}]}
   throw Error('unknown_sql '+sql.slice(0,90));
  },
  async query(sql){
   if(sql.includes('RELEASE_LOCK('))return [[]];
   if(!sql.includes('CREATE TABLE push_delivery_receipts'))throw Error('unexpected_ddl');
   if(failDDL)throw Error('injected_phase2d_failure');
   state.names.push('push_delivery_receipts');state.fks+=2;state.ddl++;return [{}];
  },release(){}
 };
 return {state,pool:{getConnection:async()=>conn,end:async()=>{state.closed=true}}};
}
t('phase2D preflight is read-only; apply adds one table + two FKs and verifies marker',async()=>{
 const m=migrationMock(),log=console.log;console.log=()=>{};
 try{
  await Migration.run('--preflight',env,{pool:()=>m.pool});
  a.equal(m.state.ddl,0);
  await Migration.run('--apply',{...env,RD_PHASE2D_CONFIRM:Migration.CONFIRM},{pool:()=>m.pool});
  await Migration.run('--verify',env,{pool:()=>m.pool});
 }finally{console.log=log}
 a.equal(m.state.names.length,26);a.equal(m.state.fks,38);a.equal(m.state.marker,'complete');a.equal(m.state.ddl,1);
});
t('phase2D migration refuses partial DDL and cannot be replayed blindly',async()=>{
 const m=migrationMock(true);
 await a.rejects(()=>Migration.run('--apply',{...env,RD_PHASE2D_CONFIRM:Migration.CONFIRM},{pool:()=>m.pool}),/injected_phase2d_failure/);
 a.equal(m.state.ddl,0);
 const partial=migrationMock();partial.state.names.push('push_delivery_receipts');partial.state.fks+=2;
 await a.rejects(()=>Migration.run('--apply',{...env,RD_PHASE2D_CONFIRM:Migration.CONFIRM},{pool:()=>partial.pool}),/baseline_required_or_partial_schema/);
});
t('PWA and server enforce no cross-origin notification clicks and new push API requires auth+CSRF',()=>{
 const sw=fs.readFileSync(require.resolve('../public/sw.js'),'utf8');
 const server=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 a.match(sw,/candidate.origin===self.location.origin/);
 a.match(sw,/showNotification/);
 a.match(server,/Push.subscribe\(p,u,await reqBody\(req\)\)/);
 a.match(server,/if\(req.method==='POST'\)csrf\(req,u\)/);
 a.match(server,/phase2d_push_receipts_required/);
});
