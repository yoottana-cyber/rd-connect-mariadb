'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Audit=require('../src/rd-care-menu-api-live.cjs');
const Server=require('../src/server.cjs');
const D=require('../src/database.cjs');
const ENV={
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_APP_SECRET:'a'.repeat(64),
 RD_OPERATION_MODE:'live',RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
};
test('every mock-observed protected write target rejects missing CSRF before any SQL mutation',async()=>{
 const report=await Audit.audit();
 const paths=[...new Set(report.routes.flatMap(x=>x.write_contract?.targets||[]))]
  .filter(x=>x.startsWith('api/')&&
   !['api/auth/login','api/portal/auth/login'].includes(x));
 assert.ok(paths.length>=20,'must cover server-side school write families');
 let mutations=0,authenticated=0;
 const original=D.one;
 D.one=async(_db,sql)=>{
  if(!sql.includes('FROM sessions'))throw Error('unexpected_data_query');
  authenticated++;
  return {id:1,username:'MOCK_ADMIN',display_name:'MOCK_ADMIN',
   role:'admin',csrf_hash:'b'.repeat(64)};
 };
 const connection={
  release(){},
  execute(){mutations++;throw Error('NO_SQL_MUTATIONS_ALLOWED')},
  query(){mutations++;throw Error('NO_SQL_MUTATIONS_ALLOWED')}
 };
 try{
  const config=Server.config(ENV);
  for(const path of paths){
   const result={};
   const req={
    method:'POST',url:ENV.RD_APP_MOUNT+'/'+path,
    headers:{cookie:'rd_session='+'f'.repeat(64)}
   };
   const res={
    writeHead(status,headers){result.status=status;result.headers=headers},
    end(body){result.body=JSON.parse(String(body||'{}'))}
   };
   await Server.handle(req,res,{cfg:config,p:{getConnection:async()=>connection}});
   assert.equal(result.status,403,'missing CSRF must block '+path);
   assert.equal(result.body.ok,false,path);
  }
  assert.equal(mutations,0,'CSRF gate must run before any actual write SQL');
  assert.equal(authenticated,paths.length);
 }finally{D.one=original}
});
