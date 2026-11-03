'use strict';
// Restore the legacy RD CONNECT behavior: a successful write queues data transactionally,
// then the server attempts to deliver automatically AFTER the HTTP response.
// Failures never undo attendance or expose secrets; the MariaDB outbox remains durable.
// LAB synthetic allowlist is mandatory. Cron is NOT installed/enabled by this module.
const Auto=require('./push-auto-pilot.cjs');
const PATHS=new Set([
 '/api/attendance/daily',
 '/api/attendance/period',
 '/api/behavior/incident',
 '/api/behavior/score',
 '/api/late/self',
 '/api/affairs/attendance-remind'
]);
const MAX_BURST_ROUNDS=12;
function isMutation(method,path){return method==='POST'&&PATHS.has(path)}
function enabled(env){
 try{Auto.guard(env);return true}catch{return false}
}
function createScheduler(deps={}){
 const run=deps.run||Auto.run;
 const schedule=deps.schedule||setImmediate;
 const warn=deps.warn||((code)=>console.error('RD_PUSH_POST_COMMIT_WARNING',code));
 let running=false,queued=false,currentEnv=null;
 function trigger(path,env){
  if(!PATHS.has(path)||!enabled(env))return false;
  currentEnv=env;queued=true;
  if(running)return true;
  running=true;
  schedule(async()=>{
   try{
    for(let round=0;round<MAX_BURST_ROUNDS&&queued;round++){
     queued=false;
     const result=await run(currentEnv,{immediate:true});
     // Drain a burst of newly queued attendance in bounded batches (4 jobs each).
     // Lock contention means another legitimate dispatcher is active; stop here.
     if(result?.status==='DONE'&&result.jobs>=Auto.MAX_JOBS)queued=true;
    }
   }catch(e){
    warn(/^[a-z0-9_]+$/.test(e?.message||'')?e.message:'dispatcher_or_database_error');
   }finally{
    // A remaining burst is processed by the next successful school write or explicit
    // cron retry. No unbounded timers, no secret-filled logs and no startup send.
    running=false;
    queued=false;
   }
  });
  return true;
 }
 return {trigger,isRunning:()=>running};
}
const scheduler=createScheduler();
module.exports={PATHS,MAX_BURST_ROUNDS,isMutation,enabled,createScheduler,scheduler};
