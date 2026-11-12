'use strict';
// Offline role matrix for risky school write families. No HTTP network, and
// fake connection throws on any attempt to access student/school DB records.
const test=require('node:test'),assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const D=require('../src/database.cjs'),C=require('../src/core.cjs');
const Server=require('../src/server.cjs');
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_SECRET:'x'.repeat(64),RD_OPERATION_MODE:'live',
 RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
const token='b'.repeat(64),csrf='c'.repeat(64);
async function post(role,route,payload={}){
 const original=D.one;
 const queries=[];
 D.one=async(_db,sql)=>{
  queries.push(sql);
  if(!/FROM sessions s JOIN accounts a/.test(sql))throw Error('unauthorized_sql_read_before_role_check');
  return {id:9,role,username:'OFFLINE',display_name:'OFFLINE',csrf_hash:C.sha(csrf)};
 };
 const calls=[];
 const db={release(){},execute:async(sql)=>{calls.push(sql);throw Error('unexpected_mutation')},
  query:async(sql)=>{calls.push(sql);throw Error('unexpected_raw_query')}};
 const req=Readable.from([Buffer.from(JSON.stringify(payload))]);
 req.method='POST';req.url=env.RD_APP_MOUNT+'/api/'+route;
 req.headers={cookie:'rd_session='+token,'content-type':'application/json','x-rd-csrf':csrf};
 const result={};
 const res={writeHead(code){result.status=code},end(body){result.data=JSON.parse(String(body||'{}'))},
  setHeader(){}};
 try{
  await Server.handle(req,res,{cfg:Server.config(env),p:{getConnection:async()=>db}});
  return {result,queries,calls};
 }finally{D.one=original}
}
test('Admin-only mutation routes deny all non-admin roles with valid CSRF before school DB access',async()=>{
 const routes=[
  'legacy-preview/admin/advisors/preview',
  'legacy-preview/admin/advisors/commit',
  'legacy-import/preview',
  'legacy-import/commit',
  'legacy-preview/admin/notification-preferences/all',
  'legacy-preview/admin/school-settings'
 ];
 let checked=0;
 for(const route of routes){
  for(const role of ['teacher','affairs','student','guardian']){
   const r=await post(role,route);
   assert.equal(r.result.status,403,route+' '+role+' '+JSON.stringify(r.result));
   assert.equal(r.calls.length,0,route+' '+role);
   assert.equal(r.queries.length,1,route+' '+role);
   checked++;
  }
 }
 console.info('RD_ADMIN_WRITE_ROLE_AUDIT='+JSON.stringify({routes:routes.length,denials:checked,db_writes:0}));
});
test('student and guardian cannot write school attendance, misconduct or adjustment even with valid CSRF',async()=>{
 const routes=['legacy-preview/attendance/daily','legacy-preview/attendance/period',
  'legacy-preview/score/bulk','legacy-preview/adjust/bulk'];
 let checked=0;
 for(const route of routes){
  for(const role of ['student','guardian']){
   const r=await post(role,route,{student_ids:[1],entries:[{student_id:1,status:'present'}]});
   assert.equal(r.result.status,403,route+' '+role+' '+JSON.stringify(r.result));
   assert.equal(r.calls.length,0,route+' '+role);
   assert.equal(r.queries.length,1,route+' '+role);
   checked++;
  }
 }
 console.info('RD_STUDENT_GUARDIAN_WRITE_ROLE_AUDIT='+JSON.stringify({routes:routes.length,denials:checked,db_writes:0}));
});
