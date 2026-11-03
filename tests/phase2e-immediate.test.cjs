'use strict';
const t=require('node:test'),a=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const previous=Module._load;
Module._load=function(name,parent,main){if(name==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return previous.apply(this,arguments)};
const Immediate=require('../src/push-immediate.cjs'),Auto=require('../src/push-auto-pilot.cjs');Module._load=previous;
const env={RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_HOST:'localhost',RD_DB_USER:'test',RD_DB_PASSWORD:'test',
 RD_PUSH_AUTO_PILOT_ENABLED:'1',RD_PUSH_AUTO_CONFIRM:Auto.CONFIRM,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:'2',
 RD_VAPID_PUBLIC:'synthetic',RD_VAPID_PRIVATE:'synthetic',RD_VAPID_SUBJECT:'mailto:test@example.invalid'};
const flush=async tasks=>{while(tasks.length)await tasks.shift()()};
t('post-commit trigger covers all six school write paths, never arbitrary API POSTs',()=>{
 const paths=['/api/attendance/daily','/api/attendance/period','/api/behavior/incident',
 '/api/behavior/score','/api/late/self','/api/affairs/attendance-remind'];
 for(const path of paths)a.equal(Immediate.isMutation('POST',path),true);
 for(const path of paths)a.equal(Immediate.isMutation('GET',path),false);
 for(const path of ['/api/push/subscribe','/api/auth/login','/api/admin/import','/api/push/lab-test/queue'])
  a.equal(Immediate.isMutation('POST',path),false);
});
t('disabled/production/legacy env cannot schedule a push or run a task',async()=>{
 const tasks=[],s=Immediate.createScheduler({schedule:fn=>tasks.push(fn),run:async()=>{throw Error('must_not_run')}});
 for(const changed of [{...env,RD_PUSH_AUTO_PILOT_ENABLED:'0'},{...env,RD_PUSH_AUTO_CONFIRM:''},
  {...env,RD_DB_NAME:'ratsadaa_connect_lab'},{...env,RD_DB_NAME:'ratsadaa_prod'},
  {...env,RD_PUSH_AUTO_TEST_ACCOUNT_IDS:''}])
  a.equal(s.trigger('/api/attendance/daily',changed),false);
 a.equal(s.trigger('/api/push/subscribe',env),false);
 a.equal(tasks.length,0);
});
t('a successful action queues only one scheduled async task without blocking HTTP response',async()=>{
 const tasks=[],runs=[];
 const scheduler=Immediate.createScheduler({schedule:fn=>tasks.push(fn),
 run:async(got,opts)=>{runs.push({got,opts});return {status:'DONE',jobs:1}}});
 a.equal(scheduler.trigger('/api/attendance/daily',env),true);
 a.equal(tasks.length,1);a.equal(runs.length,0);
 a.equal(scheduler.isRunning(),true);
 await flush(tasks);
 a.equal(runs.length,1);a.equal(runs[0].opts.immediate,true);a.equal(runs[0].got.RD_DB_NAME,'ratsadaa_rebuild_lab');
 a.equal(scheduler.isRunning(),false);
});
t('multiple near-simultaneous writes coalesce into one worker',async()=>{
 const tasks=[],calls=[];
 const scheduler=Immediate.createScheduler({schedule:fn=>tasks.push(fn),
 run:async()=>{calls.push(1);return {status:'DONE',jobs:1}}});
 for(let i=0;i<9;i++)a.equal(scheduler.trigger('/api/attendance/daily',env),true);
 a.equal(tasks.length,1);
 await flush(tasks);
 a.equal(calls.length,1);
});
t('a large attendance write drains up to 12 bounded 4-job batches without infinite loop',async()=>{
 const tasks=[],runs=[];
 const scheduler=Immediate.createScheduler({schedule:fn=>tasks.push(fn),
 run:async()=>{runs.push(1);return {status:'DONE',jobs:Auto.MAX_JOBS}}});
 scheduler.trigger('/api/attendance/daily',env);
 await flush(tasks);
 a.equal(runs.length,Immediate.MAX_BURST_ROUNDS);
 a.equal(scheduler.isRunning(),false);
});
t('different mutations can request another pass while worker is still draining',async()=>{
 const tasks=[],runs=[];
 let scheduler;
 scheduler=Immediate.createScheduler({schedule:fn=>tasks.push(fn),run:async()=>{
  runs.push(1);
  if(runs.length===1)scheduler.trigger('/api/behavior/score',env);
  return {status:'DONE',jobs:0};
 }});
 scheduler.trigger('/api/attendance/daily',env);
 await flush(tasks);
 a.equal(runs.length,2);
});
t('Push outage is contained after save, with a non-PII warning only',async()=>{
 const tasks=[],warnings=[];
 const scheduler=Immediate.createScheduler({schedule:fn=>tasks.push(fn),
 run:async()=>{throw Error('push_temporary_failure')},warn:code=>warnings.push(code)});
 scheduler.trigger('/api/late/self',env);
 await flush(tasks);
 a.deepEqual(warnings,['push_temporary_failure']);
 a.equal(scheduler.isRunning(),false);
});
t('out-of-hours cron stays guarded, while consented post-save immediate run is supported',()=>{
 const s=fs.readFileSync(require.resolve('../src/push-auto-pilot.cjs'),'utf8');
 a.match(s,/deps\.immediate!==true&&!withinHours\(now\)/);
 a.match(s,/if\(deps\.immediate===true\)report\.mode=/);
});
t('HTTP adapter sends response before invoking auto dispatch; only successful mutation may fire',()=>{
 const s=fs.readFileSync(require.resolve('../src/server.cjs'),'utf8');
 const handle=s.slice(s.indexOf('async function handle('),s.indexOf('async function start('));
 const p1=handle.indexOf('const result=await api(req,uri,p,res,cfg)');
 const p2=handle.indexOf('answer(res,200,result)',p1);
 const p3=handle.indexOf('if(PushImmediate.isMutation(req.method,uri.pathname))',p2);
 a.ok(p1>=0&&p2>p1&&p3>p2);
 a.match(handle,/immediate\.trigger\(uri\.pathname,cfg\.env\)/);
 a.match(handle,/catch\(e\)\{const x=D\.sqlError/);
});
