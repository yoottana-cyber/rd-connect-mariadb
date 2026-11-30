'use strict';
// Explicitly approved retention job, no scheduler, no automatic launch.
// Run: npm.cmd run face:recognition:prune -- --apply
const D=require('../src/database.cjs');
const R=require('../src/rd-care-face-recognition.cjs');
async function main(env=process.env,args=process.argv.slice(2)){
 if(!args.includes('--apply'))throw Error('confirmation_required: use -- --apply');
 const pool=D.pool(env),db=await pool.getConnection();
 try{
  let total=0,result;
  do{
   result=await R.pruneExpired(db,200);
   total+=result.expired;
  }while(result.expired===200&&total<10000);
  console.log('RD_FACE_RECOGNITION_EXPIRED_TEMPLATES_PURGED='+total);
  return {expired:total};
 }finally{db.release();await pool.end()}
}
if(require.main===module)main().catch(error=>{
 console.error('RD_FACE_RECOGNITION_PRUNE_FAILED '+String(error?.code||error?.message||'error').slice(0,110));
 process.exitCode=1;
});
module.exports={main};
