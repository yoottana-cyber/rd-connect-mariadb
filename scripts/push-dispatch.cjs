'use strict';
// Opt-in LAB-only cron. Do not enable with real recipients before acceptance.
const webpush=require('web-push'),C=require('../src/core.cjs'),D=require('../src/database.cjs');
async function run(env=process.env){
 if(!env.RD_DB_NAME?.endsWith('_lab')||env.RD_PUSH_DISPATCH_CONFIRM!=='ALLOW_LAB_SYNTHETIC_PUSH_ONLY')throw Error('push_lab_confirmation_required');
 for(const key of ['RD_VAPID_PUBLIC','RD_VAPID_PRIVATE','RD_VAPID_SUBJECT'])if(!env[key])throw Error('push_vapid_missing');
 webpush.setVapidDetails(env.RD_VAPID_SUBJECT,env.RD_VAPID_PUBLIC,env.RD_VAPID_PRIVATE);
 const p=D.pool(env);let worked=0;
 try{
  for(let attempt=0;attempt<30;attempt++){
   const job=await D.tx(p,async db=>{const row=await D.one(db,"SELECT id,recipient_id,event_key,title,body,url FROM notification_outbox WHERE state='queued' ORDER BY id LIMIT 1 FOR UPDATE");if(!row)return null;await db.execute("UPDATE notification_outbox SET state='processing',attempts=attempts+1 WHERE id=?",[row.id]);return row});
   if(!job)break;let delivered=0;
   const policy=await D.one(p,'SELECT setting_value FROM app_settings WHERE setting_key=?',
    ['school_push_'+job.event_key]);
   if(policy?.setting_value==='0'){
    await p.execute("UPDATE notification_outbox SET state='failed' WHERE id=?",[job.id]);
    await D.log(p,null,'push_suppressed_by_school','notification_outbox',job.id);
    worked++;continue;
   }
   const sub=await D.rows(p,`SELECT s.id,s.endpoint,s.p256dh,s.auth FROM push_subscriptions s LEFT JOIN notification_preferences x ON x.account_id=s.account_id AND x.event_key=? WHERE s.account_id=? AND s.active=1 AND COALESCE(x.enabled,1)=1`,[job.event_key,job.recipient_id]);
   for(const x of sub){try{await webpush.sendNotification({endpoint:x.endpoint,keys:{p256dh:x.p256dh,auth:x.auth}},JSON.stringify({title:job.title,body:job.body,url:job.url}),{TTL:3600});delivered++}catch(e){if([404,410].includes(e?.statusCode))await p.execute('UPDATE push_subscriptions SET active=0 WHERE id=?',[x.id])}}
   await p.execute('UPDATE notification_outbox SET state=? WHERE id=?',[delivered?'sent':'failed',job.id]);worked++;
  }
  console.log('RD_REBUILD_PUSH_LAB_DISPATCH '+JSON.stringify({processed:worked,production:'NO_GO'}));
 }finally{await p.end()}
}
if(require.main===module)run().catch(e=>{console.error('RD_REBUILD_PUSH_STOPPED '+(/^[a-z_]+$/.test(e.message)?e.message:'push_error'));process.exitCode=1});
module.exports={run};
