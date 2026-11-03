'use strict';
// One read-only check for LAB deployments. CI runs unit tests separately on GitHub.
// No migration, login, notification send, cron or production changes.
const Live=require('./rd-live-check.cjs');
const Push=require('./phase2d-push-check.cjs');
const TARGET_DB='ratsadaa_rebuild_lab';
const REQUIRED_TABLES=26;
const REQUIRED_FKS=38;

function summary(live,push){
 return {
  result:'PASS',
  suite:'RD_CONNECT_LAB_UPDATE_CHECK_V1',
  target:TARGET_DB,
  schema:{tables:push.tables,fks:push.fks},
  https:live.passed+'/'+(live.passed+live.failed),
  active_push_devices:push.active_devices,
  push_outbox:push.outbox,
  push_receipts:push.receipts,
  sql_writes:false,
  send_push:false,
  production:'NO_GO'
 };
}
async function run(env=process.env,deps={}){
 // Verify exact DB/host/mount before connecting or making any HTTP requests.
 Live.safety(env);
 let live;
 try{
  live=await (deps.liveRun||Live.run)(env,deps.liveDeps||{});
 }catch{
  return {suite:'RD_CONNECT_LAB_UPDATE_CHECK_V1',result:'BLOCKED',stage:'HTTPS_OR_SCHEMA',
   reason:'read_only_live_check_error',sql_writes:false,send_push:false,production:'NO_GO'};
 }
 if(live?.result!=='PASS'||live.failed!==0||!Number.isInteger(live.passed)||live.passed<11){
  return {suite:'RD_CONNECT_LAB_UPDATE_CHECK_V1',result:'BLOCKED',stage:'HTTPS_OR_SCHEMA',
   reason:'live_check_not_pass',passed:live?.passed||0,failed:live?.failed||0,
   failed_checks:Array.isArray(live?.checks)?live.checks.filter(x=>x.result!=='PASS').map(x=>x.check):[],
   sql_writes:false,send_push:false,production:'NO_GO'};
 }
 try{
  const push=await (deps.pushRun||Push.run)(env,deps.pushDeps||{});
  if(push?.database!==TARGET_DB||push.tables!==REQUIRED_TABLES||push.fks!==REQUIRED_FKS||push.read_only!==true)
   return {suite:'RD_CONNECT_LAB_UPDATE_CHECK_V1',result:'BLOCKED',stage:'PHASE2D_SCHEMA',
    reason:'expected_26_tables_38_foreign_keys',sql_writes:false,send_push:false,production:'NO_GO'};
  return summary(live,push);
 }catch{
  return {suite:'RD_CONNECT_LAB_UPDATE_CHECK_V1',result:'BLOCKED',stage:'PHASE2D_PUSH',
   reason:'read_only_push_check_error',sql_writes:false,send_push:false,production:'NO_GO'};
 }
}
if(require.main===module)run().then(r=>{
 console.log('RD_CONNECT_UPDATE_CHECK='+JSON.stringify(r));
 if(r.result!=='PASS')process.exitCode=2;
}).catch(e=>{
 // Do not print environment variables or database credentials.
 console.error('RD_CONNECT_UPDATE_CHECK_BLOCKED '+(e.message==='unexpected_lab_target'?'unexpected_lab_target':'invalid_lab_configuration'));
 process.exitCode=2;
});
module.exports={TARGET_DB,REQUIRED_TABLES,REQUIRED_FKS,summary,run};
