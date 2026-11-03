'use strict';
// Phase 2E: cron-ready but DISABLED by default, synthetic allowlist only, lab only.
// Never auto-enable this module when the Node application starts.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('../scripts/schema.cjs'),P=require('./push-delivery.cjs');
const CONFIRM='ALLOW_PHASE2E_LAB_SYNTHETIC_AUTO_PUSH_ONLY';
const DB='ratsadaa_rebuild_lab';
const LOCK_NAME='rd_rebuild_push_dispatch_phase2d'; // shared with manual Phase2D dispatcher
const START_MIN=7*60,END_MIN=20*60,MAX_JOBS=4;
function parseRecipients(raw){
 if(typeof raw!=='string'||!(/^[1-9]\d*(,[1-9]\d*){0,9}$/.test(raw)))throw Error('synthetic_auto_recipient_allowlist_required');
 const ids=raw.split(',');
 if(new Set(ids).size!==ids.length)throw Error('duplicate_auto_recipient_ids');
 return ids;
}
function guard(env=process.env){
 D.settings(env);
 if(env.RD_DB_NAME!==DB)throw Error('auto_push_exact_lab_required');
 if(env.RD_PUSH_AUTO_PILOT_ENABLED!=='1')throw Error('auto_push_disabled');
 if(env.RD_PUSH_AUTO_CONFIRM!==CONFIRM)throw Error('auto_push_explicit_confirmation_required');
 const ids=parseRecipients(env.RD_PUSH_AUTO_TEST_ACCOUNT_IDS);
 for(const k of ['RD_VAPID_PUBLIC','RD_VAPID_PRIVATE','RD_VAPID_SUBJECT'])if(!env[k])throw Error('auto_push_vapid_missing');
 if(!/^mailto:[^\s@]+@[^\s@]+$/.test(env.RD_VAPID_SUBJECT)&&!/^https:\/\//.test(env.RD_VAPID_SUBJECT))throw Error('vapid_subject_invalid');
 return ids;
}
function withinHours(now=C.bkkNow()){return Number.isInteger(now.mins)&&now.mins>=START_MIN&&now.mins<END_MIN}
function emptyReport(){return {mode:'PHASE2E_SYNTHETIC_AUTO_PILOT',jobs:0,service_accepted:0,retry:0,invalid:0,failed:0,skipped:0,
 production:'NO_GO',event_scope:'APPROVED_SCHOOL_EVENTS',max_jobs:MAX_JOBS,max_age_minutes:P.AUTO_MAX_AGE_MINUTES}}
async function preview(db,u,env=process.env){
 if(u?.role!=='admin')throw C.err(403,'admin_only');
 let ids;
 try{ids=guard(env)}catch{return {enabled:false,reason:'disabled_or_unconfirmed',window_bkk:'07:00–20:00',production:'NO_GO'}}
 const placeholders=ids.map(()=>'?').join(',');
 const events=P.AUTO_EVENTS;
 const q=await D.rows(db,`SELECT event_key,state,COUNT(*) AS total FROM notification_outbox
 WHERE recipient_id IN (${placeholders}) AND event_key IN (${events.map(()=>'?').join(',')})
 AND created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL ${P.AUTO_MAX_AGE_MINUTES} MINUTE)
 AND state IN ('queued','processing')
 GROUP BY event_key,state ORDER BY event_key,state`,[...ids,...events]);
 return {enabled:true,recipients_in_allowlist:ids.length,within_hours:withinHours(),window_bkk:'07:00–20:00',
  max_age_minutes:P.AUTO_MAX_AGE_MINUTES,events:[...events],pending:q.map(x=>({event_key:x.event_key,state:x.state,total:Number(x.total)})),
  production:'NO_GO'};
}
async function run(env=process.env,deps={}){
 const ids=guard(env);
 const now=deps.now||C.bkkNow();
 const report=emptyReport();
 // User-initiated attendance/behavior saves dispatch at once, including outside the timed cron window.
 // Still restricted to exact LAB, explicit synthetic allowlist, known events and current authorization.
 if(deps.immediate===true)report.mode='PHASE2E_POST_COMMIT_IMMEDIATE_LAB';
 if(deps.immediate!==true&&!withinHours(now))return {...report,status:'OUTSIDE_ALLOWED_BKK_HOURS',recipient_count:ids.length};
 const webpush=deps.webpush||require('web-push');
 webpush.setVapidDetails(env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
 const pool=(deps.pool||D.pool)(env);
 let conn,locked=false;
 try{
  const schema=await (deps.verify||S.verify)(pool);
  if(!schema.phase2d_migration||schema.tables!==26||schema.fks!==38)throw Error('phase2e_schema_mismatch');
  conn=await pool.getConnection();
  const lock=await D.one(conn,'SELECT GET_LOCK(?,0) AS acquired',[LOCK_NAME]);
  if(Number(lock?.acquired)!==1)return {...report,status:'BUSY_ANOTHER_DISPATCHER'};
  locked=true;
  const dispatcher=deps.dispatcher||P;
  for(let index=0;index<MAX_JOBS;index++){
   const job=await dispatcher.dispatchClaim(pool,ids,{scope:'phase2e_auto_pilot'});
   if(!job)break;
   report.jobs++;
   if(job.skipped){report.skipped++;continue}
   const due=await dispatcher.dueReceipts(pool,job);
   for(const device of due){
    const status=await dispatcher.dispatchOne(pool,job,device,webpush,{strictAuto:true});
    if(status==='accepted')report.service_accepted++;
    else if(status==='retry')report.retry++;
    else if(status==='invalid')report.invalid++;
    else if(status==='failed')report.failed++;
    else report.skipped++;
   }
   await dispatcher.finalize(pool,job.id);
  }
  return {...report,status:'DONE',recipient_count:ids.length};
 }finally{
  if(locked)try{await conn.execute('SELECT RELEASE_LOCK(?)',[LOCK_NAME])}catch{}
  if(conn)conn.release();
  await pool.end();
 }
}
module.exports={CONFIRM,DB,LOCK_NAME,START_MIN,END_MIN,MAX_JOBS,parseRecipients,guard,withinHours,emptyReport,preview,run};
