'use strict';
const t=require('node:test'),a=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const orig=Module._load;
Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return orig.apply(this,arguments)};
const Auto=require('../src/push-auto-pilot.cjs'),Push=require('../src/push-delivery.cjs');Module._load=orig;
const env={RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_HOST:'localhost',RD_DB_USER:'test',RD_DB_PASSWORD:'not_real',
 RD_PUSH_AUTO_PILOT_ENABLED:'1',RD_PUSH_AUTO_CONFIRM:Auto.CONFIRM,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:'2,3',
 RD_VAPID_PUBLIC:'synthetic_pub',RD_VAPID_PRIVATE:'synthetic_private',RD_VAPID_SUBJECT:'mailto:teacher@example.invalid'};
const admin={id:1,role:'admin'};
function fakeTx(query){
 const events=[];
 const db={async beginTransaction(){events.push('BEGIN')},async commit(){events.push('COMMIT')},async rollback(){events.push('ROLLBACK')},
 release(){events.push('RELEASE')},async execute(sql,args=[]){events.push({sql,args});return [await query(sql,args)]}};
 return {events,getConnection:async()=>db};
}
function fakeRunningPool(lock=1){
 const events=[],conn={async execute(sql,args=[]){events.push({sql,args});return [[{acquired:lock}]]},release(){events.push('RELEASE_CONN')}};
 return {events,async getConnection(){return conn},async end(){events.push('CLOSE_POOL')}};
}
t('auto pilot is opt-in and never targets the legacy or production database',()=>{
 a.deepEqual(Auto.guard(env),['2','3']);
 for(const invalid of [
 {...env,RD_PUSH_AUTO_PILOT_ENABLED:'0'}, {...env,RD_PUSH_AUTO_CONFIRM:''},
 {...env,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:''},{...env,RD_DB_NAME:'ratsadaa_connect_lab'},
 {...env,RD_DB_NAME:'ratsadaa_prod'},{...env,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:'2,3;DROP'},
 {...env,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:'2,2'},{...env,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:'1,2,3,4,5,6,7,8,9,10,11'},
 {...env,RD_VAPID_PRIVATE:''}
 ])a.throws(()=>Auto.guard(invalid));
});
t('automatic sending is constrained to Bangkok local daytime, not night',()=>{
 a.equal(Auto.withinHours({mins:419}),false);a.equal(Auto.withinHours({mins:420}),true);
 a.equal(Auto.withinHours({mins:1199}),true);a.equal(Auto.withinHours({mins:1200}),false);
});
t('auto event scope excludes test pushes and unknown codes',()=>{
 a.equal(Push.AUTO_EVENTS.includes('test_push'),false);
 a.deepEqual(Push.AUTO_EVENTS,['attendance_daily','attendance_reminder','truancy','late','behavior','score']);
 a.equal(Push.AUTO_MAX_AGE_MINUTES,120);
 a.equal(Push.autoRecipientAuthorized('behavior','guardian',1),true);
 a.equal(Push.autoRecipientAuthorized('behavior','teacher',1),false);
 a.equal(Push.autoRecipientAuthorized('attendance_reminder','teacher',1),true);
 a.equal(Push.autoRecipientAuthorized('attendance_reminder','student',1),false);
 a.equal(Push.autoRecipientAuthorized('truancy','teacher',0),false);
 a.equal(Push.autoRecipientAuthorized('test_push','student',1),false);
});
t('auto claim binds only approved synthetic accounts, known event types, and fresh jobs',async()=>{
 const p=fakeTx(sql=>sql.includes('FROM notification_outbox')?[]:[]);
 a.equal(await Push.dispatchClaim(p,['2','3'],{scope:'phase2e_auto_pilot'}),null);
 const query=p.events.find(x=>x.sql?.includes('FROM notification_outbox'));
 a.match(query.sql,/n\.recipient_id IN \(\?,\?\)/);
 a.match(query.sql,/n\.event_key IN \(\?,\?,\?,\?,\?,\?\)/);
 a.match(query.sql,/INTERVAL 120 MINUTE/);
 a.deepEqual(query.args,['2','3',...Push.AUTO_EVENTS]);
 a.ok(!query.args.includes('test_push'));
 await a.rejects(()=>Push.dispatchClaim(p,['2'],{scope:'phase2e_auto_pilot',eventKey:'test_push'}),/ambiguous_push_scope/);
 await a.rejects(()=>Push.dispatchClaim(p,['2'],{scope:'unknown_mode'}),/unknown_push_scope/);
});
t('a revoked guardian/student link or a changed recipient role blocks delivery at send time',async()=>{
 const logs=[],db={async execute(sql,args){logs.push({sql,args});return [{affectedRows:1}]}};
 let sent=0;const push={sendNotification:async()=>{sent++;return {statusCode:201}}};
 const job={id:91,event_key:'truancy',recipient_id:2,title:'test',body:'test'};
 const base={id:11,subscription_id:20,account_id:2,endpoint:'https://fcm.googleapis.com/fcm/send/x',
  active:1,recipient_active:1,permission:1,attempts:0,recipient_role:'guardian',current_link_active:0,
  p256dh:'A'.repeat(87),auth:'B'.repeat(22)};
 a.equal(await Push.dispatchOne(db,job,base,push,{strictAuto:true}),'skipped');
 a.equal(await Push.dispatchOne(db,{...job,event_key:'behavior'},{
  ...base,recipient_role:'teacher',current_link_active:1},push,{strictAuto:true}),'skipped');
 a.equal(sent,0);
 a.equal(logs.length,2);
 a.ok(logs.every(x=>x.sql.includes('UPDATE push_delivery_receipts')));
});
t('due device lookup rechecks account role, present links, device, event preferences',()=>{
 const s=fs.readFileSync(require.resolve('../src/push-delivery.cjs'),'utf8');
 a.match(s,/recipient_role/);a.match(s,/current_link_active/);
 a.match(s,/FROM guardian_student_links/);a.match(s,/FROM student_account_links/);
 a.match(s,/FROM classroom_advisors/);a.match(s,/COALESCE\(pref.enabled,1\)/);
 a.match(s,/s.active/);
});
t('preview is admin-only and disabled by default without querying customer records',async()=>{
 const rejectDb={execute:async()=>{throw Error('query_not_permitted')}};
 await a.rejects(()=>Auto.preview(rejectDb,{id:3,role:'guardian'},env),/admin_only/);
 const disabled=await Auto.preview(rejectDb,admin,{...env,RD_PUSH_AUTO_PILOT_ENABLED:'0'});
 a.equal(disabled.enabled,false);a.equal(disabled.production,'NO_GO');
});
t('preview limits counts to synthetic recipients, recent events, no PII and no keys',async()=>{
 let query;
 const db={async execute(sql,args){query={sql,args};return [[{event_key:'truancy',state:'queued',total:1}]]}};
 const out=await Auto.preview(db,admin,env);
 a.equal(out.enabled,true);a.equal(out.recipients_in_allowlist,2);
 a.deepEqual(out.pending,[{event_key:'truancy',state:'queued',total:1}]);
 a.match(query.sql,/recipient_id IN \(\?,\?\)/);
 a.match(query.sql,/INTERVAL 120 MINUTE/);
 a.deepEqual(query.args,['2','3',...Push.AUTO_EVENTS]);
 a.doesNotMatch(JSON.stringify(out),/synthetic_private|p256dh|auth|endpoint/);
});
t('outside allowed hours does not even open a database connection or contact push provider',async()=>{
 const result=await Auto.run(env,{now:{mins:23*60},pool:()=>{throw Error('db_called')},webpush:{setVapidDetails(){throw Error('push_called')}}});
 a.equal(result.status,'OUTSIDE_ALLOWED_BKK_HOURS');a.equal(result.jobs,0);
});
t('the runner has the SAME global lock as the manual sender to prevent double dispatch',()=>{
 const src=fs.readFileSync(require.resolve('../scripts/push-dispatch.cjs'),'utf8');
 a.ok(src.includes(Auto.LOCK_NAME));
});
t('lock contention returns BUSY without processing, and releases connections',async()=>{
 const p=fakeRunningPool(0),d={dispatchClaim:async()=>{throw Error('claim_should_not_run')}};
 const result=await Auto.run(env,{now:{mins:500},verify:async()=>({phase2d_migration:true,tables:26,fks:38}),pool:()=>p,
  webpush:{setVapidDetails(){}},dispatcher:d});
 a.equal(result.status,'BUSY_ANOTHER_DISPATCHER');
 a.ok(p.events.includes('CLOSE_POOL'));a.ok(p.events.includes('RELEASE_CONN'));
});
t('one auto cycle is bounded, uses strict role checks, and finalizes each outbox job',async()=>{
 const p=fakeRunningPool(1),jobs=[{id:9,event_key:'attendance_reminder',recipient_id:2},{id:10,event_key:'late',recipient_id:2}];
 const calls=[];
 const dispatcher={
  async dispatchClaim(_,ids,options){calls.push({kind:'claim',ids,options});return jobs.shift()||null},
  async dueReceipts(_,job){calls.push({kind:'receipts',id:job.id});return [{id:31}]},
  async dispatchOne(_,job,rec,push,opt){calls.push({kind:'send',id:job.id,opt});return 'accepted'},
  async finalize(_,id){calls.push({kind:'finalize',id});return 'sent'}
 };
 const report=await Auto.run(env,{now:{mins:450},verify:async()=>({phase2d_migration:true,tables:26,fks:38}),
  pool:()=>p,dispatcher,webpush:{setVapidDetails(){}}});
 a.equal(report.status,'DONE');a.equal(report.jobs,2);a.equal(report.service_accepted,2);
 a.ok(calls.filter(x=>x.kind==='claim').every(x=>x.options.scope==='phase2e_auto_pilot'&&x.ids.join(',')==='2,3'));
 a.ok(calls.filter(x=>x.kind==='send').every(x=>x.opt.strictAuto===true));
 a.equal(calls.filter(x=>x.kind==='finalize').length,2);
 a.ok(p.events.some(x=>x.sql?.includes('RELEASE_LOCK')));
 a.ok(p.events.includes('CLOSE_POOL'));
});
t('exceptions release named lock and connections, but do not hide failed delivery',async()=>{
 const p=fakeRunningPool(1);
 await a.rejects(()=>Auto.run(env,{now:{mins:500},verify:async()=>({phase2d_migration:true,tables:26,fks:38}),
 pool:()=>p,webpush:{setVapidDetails(){}},
 dispatcher:{dispatchClaim:async()=>{throw Error('synthetic_dispatch_failure')}}}),/synthetic_dispatch_failure/);
 a.ok(p.events.some(x=>x.sql?.includes('RELEASE_LOCK')));
 a.ok(p.events.includes('CLOSE_POOL'));
});
t('rejects incorrect schema even when the pilot is enabled',async()=>{
 const p=fakeRunningPool(1);
 await a.rejects(()=>Auto.run(env,{now:{mins:500},verify:async()=>({phase2d_migration:true,tables:25,fks:36}),
 pool:()=>p,webpush:{setVapidDetails(){}}}),/phase2e_schema_mismatch/);
 a.ok(p.events.includes('CLOSE_POOL'));
});
t('auto run is not imported by application boot or automatic cron configured in source',()=>{
 const server=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 const api=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
 a.match(server,/\/api\/admin\/push\/auto-pilot/);
 a.match(api,/Push อัตโนมัติ \(Phase 2E LAB\)/);
 a.doesNotMatch(server,/PushAuto\.run\(/);
 const script=fs.readFileSync(require.resolve('../scripts/push-auto-run.cjs'),'utf8');
 a.match(script,/if\(require\.main===module\)/);
});
