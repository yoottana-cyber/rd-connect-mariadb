'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),P=require('../src/legacy-period-attendance.cjs'),Server=require('../src/server.cjs');
const token='1'.repeat(64),csrf='2'.repeat(64),mount='/web/rd-connect-rebuild-lab';
const config=(enabled,preview=true)=>Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_SECRET:'secret'.repeat(10),RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_MOUNT:mount,RD_LEGACY_UI_PREVIEW:preview?'1':'0',RD_LEGACY_AUTH_PREVIEW:preview?'1':'0',
 RD_LEGACY_PERIOD_WRITE_LAB:enabled?'1':'0'});
async function call(pool,cfg,method,payload,withCsrf=true){
 const bytes=payload===undefined?'':JSON.stringify(payload);
 const req={url:mount+'/api/legacy-preview/attendance/period',method,headers:{
  cookie:'rd_session='+token,
  ...(bytes?{'content-type':'application/json','content-length':String(Buffer.byteLength(bytes))}:{}),
  ...(withCsrf?{'x-rd-csrf':csrf}: {})
 },async *[Symbol.asyncIterator](){if(bytes)yield Buffer.from(bytes)}};
 const out={},res={setHeader(){},writeHead(status,headers){out.status=status;out.headers=headers},
  end(body){out.json=body?JSON.parse(String(body)):null}};
 await Server.handle(req,res,{p:pool,cfg});return out;
}
test('direct LAB period write is default denied, CSRF-gated, and requires explicit flag',async()=>{
 const oldOne=D.one,oldWrite=P.write;let invoked=0,role='teacher';
 const db={release(){}},pool={async getConnection(){return db}};
 D.one=async(_db,sql,args)=>{assert.match(sql,/FROM sessions/);return {
  id:7,username:'lab-teacher',display_name:'Lab Teacher',role,
  csrf_hash:C.sha(csrf)
 }};
 P.write=async(_pool,u,b)=>{invoked++;if(!['teacher','affairs'].includes(u.role))throw C.err(403,'teacher_account_required');return {saved:b.entries.length,lab_only:true}};
 const payload={kind:'period',date:C.bkkNow().day,classroom_id:3,timetable_id:55,
  entries:[{student_id:11,status:'present'}]};
 try{
  const off=await call(pool,config(false),'POST',payload);
  assert.equal(off.status,403);assert.equal(off.json.error,'lab_period_write_disabled');
  assert.equal(invoked,0);
  const noCsrf=await call(pool,config(true),'POST',payload,false);
  assert.equal(noCsrf.status,403);assert.equal(noCsrf.json.error,'csrf_required');
  assert.equal(invoked,0);
  const disabledUi=await call(pool,config(true,false),'POST',payload);
  assert.equal(disabledUi.status,403);assert.equal(invoked,0);
  role='admin';
  const admin=await call(pool,config(true),'POST',payload);
  assert.equal(admin.status,403);assert.equal(admin.json.error,'teacher_account_required');assert.equal(invoked,1);
  role='teacher';
  const on=await call(pool,config(true),'POST',payload);
  assert.equal(on.status,200);assert.equal(on.json.saved,1);assert.equal(invoked,2);
 }finally{D.one=oldOne;P.write=oldWrite}
});
