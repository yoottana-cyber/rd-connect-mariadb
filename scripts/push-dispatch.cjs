'use strict';
// Phase2D: explicit LAB-only, synthetic recipients only. No automatic dispatch on app startup.
const D=require('../src/database.cjs'),S=require('./schema.cjs'),P=require('../src/push-delivery.cjs');
const CONFIRM='ALLOW_RATSADAA_REBUILD_LAB_PUSH_PHASE2D_ONLY';
const LOCK_NAME='rd_rebuild_push_dispatch_phase2d';
function guard(env=process.env){
 D.settings(env);
 if(env.RD_DB_NAME!=='ratsadaa_rebuild_lab')throw Error('push_target_not_exact_lab');
 if(env.RD_PUSH_DISPATCH_CONFIRM!==CONFIRM)throw Error('push_explicit_confirmation_required');
 const raw=String(env.RD_PUSH_TEST_ACCOUNT_IDS||'');
 if(!/^\d+(,\d+){0,9}$/.test(raw))throw Error('synthetic_recipient_allowlist_required');
 const accounts=[...new Set(raw.split(','))];
 if(accounts.length>10)throw Error('too_many_push_test_accounts');
 for(const k of ['RD_VAPID_PUBLIC','RD_VAPID_PRIVATE','RD_VAPID_SUBJECT'])if(!env[k])throw Error('push_vapid_missing');
 if(!/^mailto:[^\s@]+@[^\s@]+$/.test(env.RD_VAPID_SUBJECT)&&!/^https:\/\//.test(env.RD_VAPID_SUBJECT))throw Error('vapid_subject_invalid');
 return accounts;
}
async function run(env=process.env,deps={}){
 const allowed=guard(env);
 const webpush=deps.webpush||require('web-push');
 webpush.setVapidDetails(env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
 const pool=(deps.pool||D.pool)(env);
 let conn,locked=false;
 const report={mode:'EXPLICIT_SYNTHETIC_LAB_DELIVERY',jobs:0,service_accepted:0,retry:0,invalid:0,failed:0,skipped:0,production:'NO_GO'};
 try{
  const schema=await S.verify(pool);
  if(!schema.phase2d_migration)throw Error('push_receipt_migration_required');
  conn=await pool.getConnection();
  const lock=await D.one(conn,'SELECT GET_LOCK(?,0) AS acquired',[LOCK_NAME]);
  if(Number(lock?.acquired)!==1)return {...report,status:'BUSY_ANOTHER_DISPATCHER'};
  locked=true;
  for(let i=0;i<8;i++){
   const job=await P.dispatchClaim(pool,allowed,deps.eventKey?{eventKey:deps.eventKey}:{});
   if(!job)break;
   report.jobs++;
   if(job.skipped){report.skipped++;continue}
   const due=await P.dueReceipts(pool,job);
   for(const receipt of due){
    const state=await P.dispatchOne(pool,job,receipt,webpush);
    if(state==='accepted')report.service_accepted++;
    else if(state==='retry')report.retry++;
    else if(state==='invalid')report.invalid++;
    else if(state==='failed')report.failed++;
    else report.skipped++;
   }
   await P.finalize(pool,job.id);
  }
  return {...report,status:'DONE'};
 }finally{
  if(locked)try{await conn.execute('SELECT RELEASE_LOCK(?)',[LOCK_NAME])}catch{}
  if(conn)conn.release();
  await pool.end();
 }
}
if(require.main===module)run().then(report=>console.log('RD_PHASE2D_PUSH_REPORT='+JSON.stringify(report))).catch(e=>{
 console.error('RD_PHASE2D_PUSH_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'push_or_database_error'));process.exitCode=1;
});
module.exports={CONFIRM,LOCK_NAME,guard,run};
