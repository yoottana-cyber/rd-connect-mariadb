'use strict';
// READ ONLY Phase 2D LAB queue diagnostics. No VAPID keys or personal payloads printed.
const D=require('../src/database.cjs'),S=require('./schema.cjs');
async function run(env=process.env,deps={}){
 const cfg=D.settings(env);if(cfg.database!=='ratsadaa_rebuild_lab')throw Error('exact_lab_required');
 const p=(deps.pool||D.pool)(env);
 try{
  const schema=await S.verify(p);if(!schema.phase2d_migration)throw Error('phase2d_not_installed');
  const queue=await D.rows(p,'SELECT state,COUNT(*) AS n FROM notification_outbox GROUP BY state ORDER BY state');
  const receipts=await D.rows(p,'SELECT state,COUNT(*) AS n FROM push_delivery_receipts GROUP BY state ORDER BY state');
  const devices=await D.one(p,'SELECT COUNT(*) AS n FROM push_subscriptions WHERE active=1');
  const report={database:cfg.database,read_only:true,production:'NO_GO',tables:schema.tables,fks:schema.fks,
    active_devices:Number(devices?.n||0),outbox:queue.map(x=>({state:x.state,total:Number(x.n)})),
    receipts:receipts.map(x=>({state:x.state,total:Number(x.n)}))};
  return report;
 }finally{await p.end()}
}
if(require.main===module)run().then(r=>console.log('RD_PHASE2D_PUSH_CHECK='+JSON.stringify(r))).catch(e=>{console.error('RD_PHASE2D_PUSH_CHECK_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'database_or_schema_error'));process.exitCode=1});
module.exports={run};
