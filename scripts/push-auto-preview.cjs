'use strict';
// LAB-only, read-only preview. No outgoing network push and no queue mutation.
const D=require('../src/database.cjs'),S=require('./schema.cjs'),Auto=require('../src/push-auto-pilot.cjs');
async function run(env=process.env,deps={}){
 const cfg=D.settings(env);if(cfg.database!==Auto.DB)throw Error('auto_push_exact_lab_required');
 const p=(deps.pool||D.pool)(env);
 try{
  const schema=await S.verify(p);
  if(!schema.phase2d_migration||schema.tables!==26||schema.fks!==38)throw Error('phase2e_schema_mismatch');
  const summary=await Auto.preview(p,{role:'admin'},env);
  return {report:'PHASE2E_AUTO_PUSH_PREVIEW',read_only:true,send_push:false,...summary};
 }finally{await p.end()}
}
if(require.main===module)run().then(report=>{
 console.log('RD_PHASE2E_AUTO_PREVIEW='+JSON.stringify(report));
}).catch(e=>{
 console.error('RD_PHASE2E_AUTO_PREVIEW_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message||'')?e.message:'database_or_schema_error'));
 process.exitCode=1;
});
module.exports={run};
