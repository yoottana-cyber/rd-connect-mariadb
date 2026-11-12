'use strict';
// Security contract for discovered legacy mutation targets. All HTTP calls
// hit the in-memory Server.handle stub, NEVER a network or MariaDB.
const test=require('node:test'),assert=require('node:assert/strict');
const Audit=require('../src/rd-care-menu-api-live.cjs');
const Server=require('../src/server.cjs');
const D=require('../src/database.cjs');
const C=require('../src/core.cjs');
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_SECRET:'x'.repeat(64),RD_OPERATION_MODE:'live',
 RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
const TOKEN='a'.repeat(64),CSRF='c'.repeat(64);
async function probe(paths,headers,role='admin'){
 const writes=[],queryCalls=[];
 const origOne=D.one;
 D.one=async(_db,sql,args)=>{
  queryCalls.push({sql,args});
  assert.match(sql,/FROM sessions s JOIN accounts a/, 'must only read session before CSRF');
  return {id:1,username:'OFFLINE',display_name:'OFFLINE',role,
   csrf_hash:C.sha(CSRF)};
 };
 const pool={getConnection:async()=>({
  release(){},
  execute:async(sql)=>{writes.push(sql);throw Error('write attempted before authorization')},
  query:async(sql)=>{writes.push(sql);throw Error('query attempted before authorization')}
 })};
 try{
  const outputs=[];
  for(const path of paths){
   const out={};
   const req={method:'POST',url:env.RD_APP_MOUNT+'/'+path,
    headers:{...headers}};
   const res={writeHead(status){out.status=status},end(body){out.body=JSON.parse(String(body||'{}'))},
    setHeader(){}};
   await Server.handle(req,res,{cfg:Server.config(env),p:pool});
   outputs.push({path,status:out.status,error:out.body?.error});
  }
  return {outputs,writes,queries:queryCalls};
 }finally{D.one=origOne}
}
test('all discovered mutable backend targets deny missing sessions before any data access',async()=>{
 const report=await Audit.audit();
 const mutation=report.routes.filter(r=>r.status==='WRITE_NOT_EXECUTED');
 assert.ok(mutation.length>=40,'source inspection must discover school mutations');
 const targets=[...new Set(mutation.flatMap(r=>r.write_contract?.targets||[]))]
  .filter(path=>!['api/auth/login','api/portal/auth/login'].includes(path));
 assert.ok(targets.length>=15,'must inspect actual bridge target paths, not just names');
 const absent=await probe(targets,{});
 assert.ok(absent.outputs.every(x=>x.status===401),
  JSON.stringify(absent.outputs.filter(x=>x.status!==401)));
 assert.equal(absent.queries.length,0,'unauthenticated callers must not read session table');
 assert.equal(absent.writes.length,0);
 console.info('RD_WRITE_AUTH_GUARD_AUDIT='+JSON.stringify({
  discovered_source_writes:mutation.length,unique_backend_targets:targets.length,
  verified_no_session_401:absent.outputs.length,verified_no_db_writes:true}));
});
test('all discovered mutable backend targets require valid per-session CSRF before any write',async()=>{
 const report=await Audit.audit();
 const targets=[...new Set(report.routes.filter(r=>r.status==='WRITE_NOT_EXECUTED')
  .flatMap(r=>r.write_contract?.targets||[]))]
  .filter(path=>!['api/auth/login','api/portal/auth/login'].includes(path));
 for(const role of ['admin','teacher','affairs','student','guardian']){
  for(const headers of [
   {cookie:'rd_session='+TOKEN},
   {cookie:'rd_session='+TOKEN,'x-rd-csrf':'0'.repeat(64)}
  ]){
   const got=await probe(targets,headers,role);
   assert.ok(got.outputs.every(x=>x.status===403&&x.error==='csrf_required'),
    JSON.stringify(got.outputs.filter(x=>x.status!==403||x.error!=='csrf_required')));
   assert.equal(got.writes.length,0,'CSRF denial must happen before any mutation');
   assert.equal(got.queries.length,targets.length,'one session validation per POST');
  }
 }
 console.info('RD_WRITE_CSRF_GUARD_AUDIT='+JSON.stringify({
  backend_targets:targets.length,roles:5,missing_and_invalid_csrf:true,
  sample_cases:targets.length*5*2,db_writes:0}));
});
