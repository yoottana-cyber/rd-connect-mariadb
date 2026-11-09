'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),
 S=require('../src/service.cjs'),Period=require('../src/legacy-period-attendance.cjs'),
 History=require('../src/legacy-historical-live.cjs'),Server=require('../src/server.cjs');
const mount='/web/rd-connect-rebuild-lab',token='a'.repeat(64),csrf='b'.repeat(64);
const yesterday=new Date(Date.parse(C.bkkNow().day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const tooOld=new Date(Date.parse(C.bkkNow().day+'T00:00:00Z')-15*86400000).toISOString().slice(0,10);
function cfg(mode='live'){
 return Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:mount,RD_OPERATION_MODE:mode,
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_LEGACY_DAILY_WRITE_LAB:'1',
  RD_LEGACY_PERIOD_WRITE_LAB:'1'});
}
async function request(pool,conf,endpoint,body){
 const raw=JSON.stringify(body);
 const req={url:mount+'/api/legacy-preview/attendance/'+endpoint,method:'POST',
  headers:{cookie:'rd_session='+token,'x-rd-csrf':csrf,
   'content-type':'application/json','content-length':String(Buffer.byteLength(raw))},
  async *[Symbol.asyncIterator](){yield Buffer.from(raw)}};
 const response={status:null,body:null};
 const res={writeHead(status){response.status=status},setHeader(){},end(body){response.body=JSON.parse(String(body))}};
 await Server.handle(req,res,{p:pool,cfg:conf});
 return response;
}
test('LIVE dated daily edits verify historical room roster rather than the current student roster',async()=>{
 const original={one:D.one,teacherRoom:S.teacherRoom,students:S.students,
  dailyWrite:S.dailyWrite,historicalRoster:History.historicalRoster};
 const calls=[],pool={getConnection:async()=>({release(){}})};
 D.one=async(_db,sql)=>{if(!sql.includes('FROM sessions'))throw Error('unexpected auth sql');
  return {id:7,role:'teacher',csrf_hash:C.sha(csrf)}};
 S.teacherRoom=async(_db,_u,room,kind)=>{calls.push(['room',room,kind]);return true};
 S.students=async()=>{throw Error('must not use present-day roster for historical edit')};
 History.historicalRoster=async(_db,_u,room,date)=>{calls.push(['roster',room,date]);
  return {items:[{id:11},{id:12}],roster_info:{date,source:'student_enrollments'}}};
 S.dailyWrite=async(_pool,_u,data)=>{calls.push(['write',data.school_date]);return {count:data.entries.length}};
 try{
  const body={kind:'daily',date:yesterday,classroom_id:3,timetable_id:null,
   entries:[{student_id:11,status:'present'},{student_id:12,status:'leave'}]};
  const saved=await request(pool,cfg('live'),'daily',body);
  assert.equal(saved.status,200);
  assert.equal(saved.body.saved,2);
  assert.ok(calls.some(x=>x[0]==='roster'&&x[2]===yesterday));
  assert.ok(calls.some(x=>x[0]==='write'&&x[1]===yesterday));
  const count=calls.length;
  const invalid=await request(pool,cfg('live'),'daily',{...body,date:tooOld});
  assert.equal(invalid.status,400);
  assert.equal(calls.length,count,'no write or roster read beyond 14 days');
  const lab=await request(pool,cfg('lab'),'daily',body);
  assert.equal(lab.status,400);
  assert.equal(lab.body.error,'invalid_lab_daily_attendance');
 }finally{
  D.one=original.one;S.teacherRoom=original.teacherRoom;S.students=original.students;
  S.dailyWrite=original.dailyWrite;History.historicalRoster=original.historicalRoster;
 }
});
test('LIVE period writes explicitly enable historical correction without granting it to LAB',async()=>{
 const original={one:D.one,write:Period.write};
 const calls=[],pool={getConnection:async()=>({release(){}})};
 D.one=async(_db,sql)=>{if(!sql.includes('FROM sessions'))throw Error('unexpected auth sql');
  return {id:7,role:'teacher',csrf_hash:C.sha(csrf)}};
 Period.write=async(_pool,_u,body,opts)=>{calls.push({body,opts});
  return {ok:true,saved:body.entries.length,lab_only:!opts.allowHistorical,truancy_new:0,
   truancy_reversed:1,push:{ready:false,reason:'push_not_ready',events:0}}};
 try{
  const data={kind:'period',date:yesterday,classroom_id:3,timetable_id:55,
   entries:[{student_id:11,status:'present'}]};
  const live=await request(pool,cfg('live'),'period',data);
  assert.equal(live.status,200);
  assert.equal(calls[0].opts.allowHistorical,true);
  assert.equal(calls[0].body.date,yesterday);
  assert.equal(live.body.truancy_reversed,1);
  // LAB does not receive the historical-write privilege; the real writer
  // checks this flag in addition to the independent score/room protections.
  const lab=await request(pool,cfg('lab'),'period',data);
  assert.equal(lab.status,200);
  assert.equal(calls[1].opts.allowHistorical,false);
 }finally{D.one=original.one;Period.write=original.write}
});
