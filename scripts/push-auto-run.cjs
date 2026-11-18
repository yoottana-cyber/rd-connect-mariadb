'use strict';
// Can be scheduled explicitly via DirectAdmin ONLY after isolated pilot acceptance.
// Defaults to BLOCKED without THREE independent env values + valid VAPID keys.
const Auto=require('../src/push-auto-pilot.cjs');
if(require.main===module)Auto.run().then(report=>{
 console.log('RD_PHASE2E_AUTO_PUSH='+JSON.stringify(report));
}).catch(e=>{
 const code=/^[a-z0-9_]+$/.test(e.message||'')?e.message:'push_auto_blocked';
 console.error('RD_PHASE2E_AUTO_PUSH_BLOCKED '+code);
 process.exitCode=1;
});
module.exports={run:Auto.run};
