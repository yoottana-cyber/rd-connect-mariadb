'use strict';
// Manually triggered only. Dispatch ONLY test_push items for approved synthetic accounts.
const Lab=require('../src/push-test-lab.cjs'),Sender=require('./push-dispatch.cjs');
function guard(env=process.env){
 if(!Lab.guard(env))throw Error('explicit_synthetic_lab_test_required');
 const ids=Sender.guard(env);
 if(!ids.every(x=>/^[1-9]\d*$/.test(x)))throw Error('invalid_lab_test_allowlist');
 return ids;
}
async function run(env=process.env,deps={}){
 const ids=guard(env);
 const result=await Sender.run(env,{...deps,eventKey:Lab.TEST_EVENT});
 return {...result,event_key:Lab.TEST_EVENT,recipient_scope:'EXPLICIT_SYNTHETIC_TEST_IDS',allowed_count:ids.length};
}
if(require.main===module)run().then(x=>{
 console.log('RD_LAB_PUSH_TEST_SEND='+JSON.stringify(x));
}).catch(e=>{
 console.error('RD_LAB_PUSH_TEST_BLOCKED '+(/^[a-z0-9_]+$/.test(e.message)?e.message:'push_service_or_database_error'));
 process.exitCode=1;
});
module.exports={guard,run};
