'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/service.cjs'),server=require('../src/server.cjs');
const mount='/web/rd-connect-rebuild-lab',token='a'.repeat(64),csrf='c'.repeat(64);
function config(write=true,preview=true){
 return server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'a'.repeat(64),
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:mount,RD_OPERATION_MODE:'lab',RD_LEGACY_UI_PREVIEW:preview?'1':'0',
 RD_LEGACY_AUTH_PREVIEW:preview?'1':'0',RD_LEGACY_TIMETABLE_WRITE_LAB:write?'1':'0'});
}
async function request(pool,cfg,route,method='GET',payload,csrfHeader=csrf){
 const body=payload===undefined?'':JSON.stringify(payload);
 const req={url:mount+'/api/legacy-preview/'+route,method,headers:{
  cookie:'rd_session='+token,
  ...(method==='POST'?{'content-type':'application/json','content-length':String(Buffer.byteLength(body))}:{}),
  ...(csrfHeader?{'x-rd-csrf':csrfHeader}:{})
 },async *[Symbol.asyncIterator](){if(body)yield Buffer.from(body)}};
 const out={},res={writeHead(code,headers){out.status=code;out.headers=headers},
  end(bytes){out.body=bytes?JSON.parse(String(bytes)):null},setHeader(){}};
 await server.handle(req,res,{p:pool,cfg});
 return out;
}
test('teacher timetable self-management is LAB-only and requires cookie, CSRF and teacher/affairs role',async()=>{
 const saved={one:D.one,rows:D.rows,scheduleWrite:S.scheduleWrite};
 const calls=[],db={release(){}},pool={async getConnection(){return db}};
 let role='teacher';
 D.one=async(_,sql,args)=>{
  assert.match(sql,/FROM sessions/);
  assert.deepEqual(args,[C.sha(token)]);
  return {id:7,username:'lab_teacher',display_name:'LAB Teacher',role,csrf_hash:C.sha(csrf)};
 };
 D.rows=async(_db,sql,args)=>{
  calls.push({type:'catalog',sql,args});
  return [{id:1,grade:1,room:1,label:'ม.1/1'},{id:2,grade:1,room:2,label:'ม.1/2'}];
 };
 S.scheduleWrite=async(_pool,user,input,id,archive,expected)=>{
  calls.push({type:'write',role:user.role,owner:user.id,input,id,archive,expected});
  if(input.subject==='Overlap')throw C.err(409,'timetable_conflict');
  return archive?{ok:true}:{id:id||99};
 };
 const body={classroom_id:2,day_of_week:4,period_start:3,period_end:4,subject_code:'ว23181',subject:'วิทยาการคำนวณ'};
 try{
  const catalog=await request(pool,config(),'classrooms/catalog');
  assert.equal(catalog.status,200);assert.equal(catalog.body.items.length,2);
  assert.match(calls[0].sql,/WHERE active=1 ORDER BY grade,room/);
  const off=await request(pool,config(false),'my-timetable','POST',body);
  assert.equal(off.status,403);assert.equal(off.body.error,'lab_timetable_write_disabled');
  const csrfMissing=await request(pool,config(),'my-timetable','POST',body,null);
  assert.equal(csrfMissing.status,403);assert.equal(csrfMissing.body.error,'csrf_required');
  const noPreview=await request(pool,config(true,false),'my-timetable','POST',body);
  assert.equal(noPreview.status,403);
  // Schoolwide classroom choices support admin's score/behavior screens;
  // this permission must not enable timetable edits for the administrator.
  role='admin';
  const adminGet=await request(pool,config(),'classrooms/catalog');
  assert.equal(adminGet.status,200);assert.equal(adminGet.body.items.length,2);
  const adminWrite=await request(pool,config(),'my-timetable','POST',body);
  assert.equal(adminWrite.status,403);assert.equal(adminWrite.body.error,'teacher_account_required');
  role='student';
  const studentGet=await request(pool,config(),'classrooms/catalog');
  assert.equal(studentGet.status,403);assert.equal(studentGet.body.error,'forbidden');
  role='teacher';
  const forged=await request(pool,config(),'my-timetable','POST',{...body,teacher_id:1});
  assert.equal(forged.status,400);assert.equal(forged.body.error,'invalid_lab_timetable_input');
  const malformed=await request(pool,config(),'my-timetable','POST',{...body,period_end:12});
  assert.equal(malformed.status,400);assert.equal(malformed.body.error,'invalid_timetable');
  assert.equal(calls.filter(x=>x.type==='write').length,0,'no write before valid teacher request');
  const inserted=await request(pool,config(),'my-timetable','POST',body);
  assert.equal(inserted.status,200);assert.equal(inserted.body.id,99);
  assert.equal(calls.at(-1).owner,7);
  assert.equal(calls.at(-1).input.teacher_id,'7');
  const previous={classroom_id:2,day_of_week:4,period_start:3,period_end:4,
   subject_code:'ว23181',subject:'วิทยาการคำนวณ'};
  const updated=await request(pool,config(),'my-timetable/99/update','POST',
   {...body,subject:'วิทยาการคำนวณ 2',expected:previous});
  assert.equal(updated.status,200);assert.equal(calls.at(-1).id,'99');
  assert.deepEqual(calls.at(-1).expected,previous);
  const archived=await request(pool,config(),'my-timetable/99/archive','POST',
   {expected:previous});
  assert.equal(archived.status,200);assert.equal(calls.at(-1).archive,true);
  assert.equal(calls.at(-1).id,'99');
  assert.deepEqual(calls.at(-1).expected,previous);
  const badArchive=await request(pool,config(),'my-timetable/99/archive','POST',
   {unexpected_field:true});
  assert.equal(badArchive.status,400);
  assert.equal(badArchive.body.error,'invalid_lab_timetable_input');
  const overlap=await request(pool,config(),'my-timetable','POST',{...body,subject:'Overlap'});
  assert.equal(overlap.status,409);assert.equal(overlap.body.error,'timetable_conflict');
  role='affairs';
  const affairs=await request(pool,config(),'my-timetable','POST',body);
  assert.equal(affairs.status,200);assert.equal(calls.at(-1).owner,7);
 }finally{D.one=saved.one;D.rows=saved.rows;S.scheduleWrite=saved.scheduleWrite}
});
