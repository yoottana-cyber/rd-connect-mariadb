'use strict';
// Optional manual task. No scheduled/automatic action until school approval.
// Run from project root: npm.cmd run face:prune -- --apply
const D=require('../src/database.cjs');
const Face=require('../src/rd-care-face-enrollment.cjs');
async function main(env=process.env,args=process.argv.slice(2)){
 if(!args.includes('--apply'))throw Error('confirmation_required: use -- --apply');
 const pool=D.pool(env),db=await pool.getConnection();
 try{
  let total=0,result;
  do{
   result=await Face.pruneExpired(db,200);
   total+=result.expired;
  }while(result.expired===200&&total<10000);
  console.log('RD_FACE_ENROLLMENT_EXPIRED_SAMPLES_PURGED='+total);
  return {expired:total};
 }finally{db.release();await pool.end()}
}
if(require.main===module)main().catch(error=>{
 console.error('RD_FACE_ENROLLMENT_PRUNE_FAILED '+String(error?.code||error?.message||'error').slice(0,110));
 process.exitCode=1;
});
module.exports={main};
