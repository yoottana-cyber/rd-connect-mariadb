'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
const original=Module._load;
Module._load=function(req,parent,main){
 if(req==='mysql2/promise')return {createPool(){throw Error('offline_test_only')}};
 return original.apply(this,arguments);
};
let Check;try{Check=require('../scripts/rd-update-check.cjs')}finally{Module._load=original}
const env={RD_DB_HOST:'localhost',RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_USER:'fake',RD_DB_PASSWORD:'fake',
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'x'.repeat(64)};
const live={result:'PASS',passed:11,failed:0,checks:Array.from({length:11},(_,i)=>({check:'C'+i,result:'PASS'}))};
const push={database:'ratsadaa_rebuild_lab',read_only:true,tables:26,fks:38,active_devices:2,
 outbox:[{state:'queued',total:1}],receipts:[{state:'accepted',total:2}]};
const deps={liveRun:async()=>live,pushRun:async()=>push};
test('single command reports trusted read-only checks without exposing sensitive content',async()=>{
 const result=await Check.run(env,deps);
 assert.equal(result.result,'PASS');
 assert.equal(result.https,'11/11');
 assert.deepEqual(result.schema,{tables:26,fks:38});
 assert.deepEqual(result.push_receipts,[{state:'accepted',total:2}]);
 assert.equal(result.sql_writes,false);assert.equal(result.send_push,false);
 const str=JSON.stringify(result);
 assert.ok(!str.includes(env.RD_DB_PASSWORD));
 assert.ok(!str.includes(env.RD_APP_SECRET));
});
test('the command refuses legacy/live database, wrong domain and wrong mount before dependency calls',async()=>{
 let calls=0;const noop={liveRun:async()=>{calls++;return live},pushRun:async()=>{calls++;return push}};
 for(const invalid of [
  {...env,RD_DB_NAME:'ratsadaa_connect_lab'},
  {...env,RD_DB_NAME:'ratsadaa_prod'},
  {...env,RD_PUBLIC_ORIGIN:'https://elsewhere.example'},
  {...env,RD_APP_MOUNT:'/web/rd-connect'}
 ])await assert.rejects(()=>Check.run(invalid,noop),/unexpected_lab_target|legacy_or_live_database_refused|new_lab_database_required/);
 assert.equal(calls,0);
});
test('live health failure stops without querying the push queue',async()=>{
 let pushCalls=0;
 const result=await Check.run(env,{liveRun:async()=>({...live,result:'BLOCKED',passed:10,failed:1,
 checks:[...live.checks.slice(0,10),{check:'ANONYMOUS_ME_DENIED',result:'FAIL'}]}),pushRun:async()=>{pushCalls++;return push}});
 assert.equal(result.result,'BLOCKED');assert.equal(result.stage,'HTTPS_OR_SCHEMA');
 assert.deepEqual(result.failed_checks,['ANONYMOUS_ME_DENIED']);assert.equal(pushCalls,0);
});
test('phase2D migration is required, 25-table baseline cannot be considered passing',async()=>{
 const result=await Check.run(env,{...deps,pushRun:async()=>({...push,tables:25,fks:36})});
 assert.equal(result.result,'BLOCKED');assert.equal(result.stage,'PHASE2D_SCHEMA');
});
test('a push queue query failure remains BLOCKED, not falsely passing',async()=>{
 const result=await Check.run(env,{...deps,pushRun:async()=>{throw Error('simulated_db_failure')}});
 assert.equal(result.result,'BLOCKED');assert.equal(result.stage,'PHASE2D_PUSH');
});
test('a partial or inconsistent live check cannot pass even with an optimistic result field',async()=>{
 const result=await Check.run(env,{...deps,liveRun:async()=>({...live,passed:5})});
 assert.equal(result.result,'BLOCKED');
});
test('only safe read-only APIs are invoked and there is no dispatcher call',()=>{
 const s=fs.readFileSync(require.resolve('../scripts/rd-update-check.cjs'),'utf8');
 assert.match(s,/Live\.run/);assert.match(s,/Push\.run/);
 assert.doesNotMatch(s,/\.dispatchOne\s*\(|\.dispatchClaim\s*\(|\.run\s*\(.*--apply/);
});
