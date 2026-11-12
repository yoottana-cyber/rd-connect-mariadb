'use strict';
// Admin-only post-deploy inspection; does not mutate files, SQL or sessions.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Release=require('./rd-release-management.cjs');
const WebRelease=require('./web-release.cjs');
async function scan(db,u,{root}={}){
 S.admin(u);
 const release=Release.diagnose(root,WebRelease.version);
 let db_readonly='FAIL';
 try{
  const check=await D.one(db,'SELECT 1 AS ok');
  if(Number(check?.ok)===1)db_readonly='PASS';
 }catch{}
 const ready=release.status==='VERIFIED'&&db_readonly==='PASS';
 return {read_only:true,release,db_readonly,
  status:ready?'READY':release.status==='UNVERIFIED'?'NOT_VERIFIED':'REQUIRES_ATTENTION',
  notes:[
   'GitHub Actions passing does not prove this server deployed.',
   'Use the deployed build manifest and file digest to verify, then inspect live workflows separately.',
   'No database writes, push sends, or login tests were performed.'
  ]};
}
module.exports={scan};
