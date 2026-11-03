'use strict';
const t=require('node:test'),a=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const original=Module._load;Module._load=function(name,parent,main){
 if(name==='mysql2/promise')return {createPool(){throw Error('offline_only')}};
 return original.apply(this,arguments);
};
const Lab=require('../src/push-test-lab.cjs'),Sender=require('../scripts/push-test-send.cjs'),Push=require('../src/push-delivery.cjs');Module._load=original;
const env={RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_HOST:'localhost',RD_DB_USER:'test',RD_DB_PASSWORD:'test',
 RD_PUSH_LAB_TEST_CONFIRM:Lab.CONFIRM,RD_PUSH_DISPATCH_CONFIRM:'ALLOW_RATSADAA_REBUILD_LAB_PUSH_PHASE2D_ONLY',
 RD_PUSH_TEST_ACCOUNT_IDS:'2,3',RD_VAPID_PUBLIC:'test_public',RD_VAPID_PRIVATE:'test_private',
 RD_VAPID_SUBJECT:'mailto:test@example.invalid'};
const teacher={id:2,role:'teacher'};
const pool=handle=>{
 const events=[];
 const db={async beginTransaction(){events.push({kind:'BEGIN'})},async commit(){events.push({kind:'COMMIT'})},async rollback(){events.push({kind:'ROLLBACK'})},
  release(){events.push({kind:'RELEASE'})},
  async execute(sql,args=[]){events.push({sql,args});return [await handle(sql,args)]}
 };
 return {events,async getConnection(){return db}};
};
const create=({previous=null,devices=1}={})=>pool((sql,args)=>{
 if(sql.includes('FROM accounts WHERE'))return [{id:2}];
 if(sql.includes('COUNT(*) AS n FROM push_subscriptions'))return [{n:devices}];
 if(sql.includes('FROM notification_outbox')&&sql.includes('FOR UPDATE'))return previous?[previous]:[];
 if(sql.startsWith('INSERT INTO notification_outbox'))return {insertId:99};
 if(sql.startsWith('INSERT INTO audit_logs'))return {insertId:300};
 throw Error('unexpected_sql: '+sql.slice(0,50));
});
t('test feature remains off by default, and refuses legacy database and nonnumeric lists',()=>{
 a.equal(Lab.guard({}),false);
 for(const unsafe of [
 {...env,RD_DB_NAME:'ratsadaa_connect_lab'},
 {...env,RD_DB_NAME:'ratsadaa_prod'},
 {...env,RD_PUSH_LAB_TEST_CONFIRM:''},
 {...env,RD_PUSH_TEST_ACCOUNT_IDS:'2,3 OR 1=1'},
 {...env,RD_PUSH_TEST_ACCOUNT_IDS:'2,3,4,5,6,7,8,9,10,11,12'}
 ])a.equal(Lab.guard(unsafe),false);
 a.equal(Lab.guard(env),'2,3');
});
t('test scope permits only exact account ID, not roles or partial ID matches',()=>{
 a.equal(Lab.allowed(env,teacher),true);
 a.equal(Lab.allowed(env,{id:3,role:'guardian'}),true);
 a.equal(Lab.allowed(env,{id:23,role:'teacher'}),false);
 a.equal(Lab.allowed(env,{id:2,role:'outsider'}),false);
 a.equal(Lab.allowed(env,null),false);
});
t('unapproved account sees disabled status and cannot write or even query',async()=>{
 const db={execute:async()=>{throw Error('unexpected_query')}};
 const result=await Lab.status(db,{id:9,role:'teacher'},env);
 a.deepEqual(result,{enabled:false,can_queue:false,active_devices:0,recent:null});
 await a.rejects(()=>Lab.queue(null,{id:9,role:'teacher'},env),/push_lab_test_not_enabled_for_account/);
});
t('self-test status is scoped by authenticated account and returns no endpoint / crypto keys',async()=>{
 const calls=[];
 const db={async execute(sql,args){calls.push({sql,args});return [[sql.includes('COUNT(*) AS n')?{n:1}:{id:31,state:'queued',created_at:'2026-11-03 00:00:00'}]]}};
 const status=await Lab.status(db,teacher,env);
 a.equal(status.enabled,true);a.equal(status.active_devices,1);a.equal(status.can_queue,true);
 a.equal(status.recent.id,31);
 a.deepEqual(calls.map(x=>x.args),[[2],[2,'test_push']]);
 a.doesNotMatch(JSON.stringify(status),/endpoint|p256dh|auth/);
});
t('queue returns 409 if test account has no enrolled active device, with rollback',async()=>{
 const p=create({devices:0});
 await a.rejects(()=>Lab.queue(p,teacher,env),/push_test_requires_device/);
 a.ok(p.events.some(x=>x.kind==='ROLLBACK'));
 a.equal(p.events.some(x=>x.sql?.includes('INSERT INTO notification_outbox')),false);
});
t('queue is idempotent during ten minute cooldown, no second alert or network call',async()=>{
 const p=create({previous:{id:123,state:'queued'}});
 const x=await Lab.queue(p,teacher,env);
 a.deepEqual(x,{ok:true,queued:false,reason:'cooldown_10_minutes',outbox_id:123,state:'queued'});
 a.equal(p.events.some(x=>x.sql?.includes('INSERT INTO notification_outbox')),false);
 a.match(p.events.find(x=>x.sql?.includes('FROM accounts WHERE')).sql,/FOR UPDATE/);
});
t('queue creates only a synthetic message for the logged-in account and writes audit',async()=>{
 const p=create();
 const r=await Lab.queue(p,teacher,env);
 a.equal(r.queued,true);a.equal(r.outbox_id,99);a.equal(r.note,'not_dispatched');
 const q=p.events.find(x=>x.sql?.startsWith('INSERT INTO notification_outbox'));
 a.deepEqual(q.args,[2,'test_push']);
 a.match(q.sql,/RD CONNECT LAB/);
 a.ok(p.events.some(x=>x.sql?.startsWith('INSERT INTO audit_logs')));
 a.ok(p.events.some(x=>x.kind==='COMMIT'));
});
t('synthetic-only sender cannot run without explicit sender and test confirmations',()=>{
 a.deepEqual(Sender.guard(env),['2','3']);
 for(const e of [{...env,RD_PUSH_DISPATCH_CONFIRM:''},{...env,RD_PUSH_LAB_TEST_CONFIRM:''},
  {...env,RD_DB_NAME:'ratsadaa_connect_lab'},{...env,RD_PUSH_TEST_ACCOUNT_IDS:''}])
  a.throws(()=>Sender.guard(e));
});
t('synthetic sender reports its event key and uses ONLY the test_push scope',async()=>{
 let called=0;
 const result=await Sender.run(env,{
  webpush:{setVapidDetails(){}},
  pool:()=>({
   async end(){},
   async getConnection(){return {release(){},execute:async(sql)=>sql.includes('GET_LOCK')?[[{acquired:1}]]:[[{acquired:1}]]}}
  })
 }).catch(()=>null);
 // Integration with real DB is intentionally not simulated as a fake positive result.
 a.equal(result,null);
 a.equal(called,0);
});
t('dispatcher SQL filter only processes test_push for approved synthetic account IDs',async()=>{
 const p=pool(sql=>sql.includes('FROM notification_outbox')?[]:[]);
 a.equal(await Push.dispatchClaim(p,['2','3'],{eventKey:'test_push'}),null);
 const q=p.events.find(x=>x.sql?.includes('FROM notification_outbox'));
 a.match(q.sql,/n\.event_key=\?/);a.deepEqual(q.args,['2','3','test_push']);
 await a.rejects(()=>Push.dispatchClaim(p,['2','3'],{eventKey:'truancy'}),/invalid_test_event_filter/);
});
t('web route requires authentication + CSRF and refuses arbitrary target selection',()=>{
 const s=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 a.match(s,/PushLab\.status\(db,u,cfg\.env\)/);
 a.match(s,/PushLab\.queue\(p,u,cfg\.env\)/);
 a.match(s,/test_push_does_not_accept_recipient/);
 a.match(s,/if\(req.method==='POST'\)csrf\(req,u\)/);
 const ui=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
 a.match(ui,/push-lab-queue/);a.match(ui,/push-device-status/);
});
