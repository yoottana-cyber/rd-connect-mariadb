'use strict';
// CI / local operator command: production implementation lives in src/.
const Audit=require('../src/rd-care-menu-api-live.cjs');
Audit.audit().then(result=>{
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
 if(process.argv.includes('--check')&&result.critical.some(x=>
  x.status==='UNMAPPED_501'||x.status==='NOT_FOUND'))process.exitCode=1;
}).catch(error=>{console.error(error.message);process.exitCode=1});
