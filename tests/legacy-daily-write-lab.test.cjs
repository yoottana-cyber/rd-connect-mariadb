'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../src/core.cjs');
const S=require('../src/service.cjs'),D=require('../src/database.cjs'),server=require('../src/server.cjs');
const endpoint='/web/rd-connect-rebuild-lab/api/legacy-preview/attendance/daily';
const token='a'.repeat(64),csrf='c'.repeat(64);
function environment(enabled=true){
 return server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'a'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_LEGACY_DAILY_WRITE_LAB:enabled?'1':'0'});
}
async function request(pool,cfg,payload,csrfValue=csrf){
 const bytes=JSON.stringify(payload);
 const req={url:endpoint,method:'POST',headers:{cookie:'rd_session='+token,
  'content-type':'application/json','content-length':String(Buffer.byteLength(bytes)),
  ...(csrfValue?{'x-rd-csrf':csrfValue}:{})},
  async *[Symbol.asyncIterator](){yield Buffer.from(bytes)}};
 const output={status:null,headers:null,value:null},res={
  writeHead(n,h){output.status=n;output.headers=h},
  end(body){output.value=body?JSON.parse(String(body)):null},
  setHeader(){}};
 await server.handle(req,res,{p:pool,cfg});
 return output;
}
test('LAB original daily save uses existing cookie+CSRF, room grants and exact roster: default DENY',async()=>{
 const original={one:D.one,teacherRoom:S.teacherRoom,students:S.students,dailyWrite:S.dailyWrite};
 const calls=[],db={release(){}},pool={async getConnection(){return db}};
 const account={id:7,username:'t',display_name:'Teacher',role:'teacher',csrf_hash:C.sha(csrf)};
 D.one=async(db,sql,args)=>{assert.match(sql,/FROM sessions/);assert.deepEqual(args,[C.sha(token)]);return account};
 S.teacherRoom=async(db,u,id,kind)=>{calls.push('role:'+id+':'+kind);if(Number(id)!==1)throw C.err(403,'not_assigned')};
 S.students=async()=>[{id:11},{id:12}];
 S.dailyWrite=async(_pool,u,data)=>{calls.push('write');return {ok:true,count:data.entries.length,body:data}};
 try{
  const body={kind:'daily',date:C.bkkNow().day,classroom_id:1,timetable_id:null,
   entries:[{student_id:11,status:'present'},{student_id:12,status:'absent'}]};
  const off=await request(pool,environment(false),body);
  assert.equal(off.status,403);assert.equal(off.value.error,'lab_daily_write_disabled');assert.deepEqual(calls,[]);
  const noCsrf=await request(pool,environment(),body,null);
  assert.equal(noCsrf.status,403);assert.equal(noCsrf.value.error,'csrf_required');assert.deepEqual(calls,[]);
  const wrongRoom=await request(pool,environment(),{...body,classroom_id:2});
  assert.equal(wrongRoom.status,403);assert.equal(wrongRoom.value.error,'not_assigned');assert.equal(calls.includes('write'),false);
  calls.length=0;
  const stale=await request(pool,environment(),{...body,entries:[{student_id:11,status:'present'}]});
  assert.equal(stale.status,409);assert.equal(stale.value.error,'stale_lab_daily_roster');assert.equal(calls.includes('write'),false);
  calls.length=0;
  const duplicate=await request(pool,environment(),{...body,entries:[{student_id:11,status:'present'},{student_id:11,status:'late'}]});
  assert.equal(duplicate.status,409);assert.equal(duplicate.value.error,'stale_lab_daily_roster');assert.equal(calls.includes('write'),false);
  calls.length=0;
  const badDate=await request(pool,environment(),{...body,date:'2020-01-01'});
  assert.equal(badDate.status,400);assert.equal(badDate.value.error,'invalid_lab_daily_attendance');assert.deepEqual(calls,[]);
  const badStatus=await request(pool,environment(),{...body,entries:[{student_id:11,status:'present'},{student_id:12,status:'truancy'}]});
  assert.equal(badStatus.status,400);assert.equal(badStatus.value.error,'invalid_status');assert.equal(calls.includes('write'),false);
  calls.length=0;
  const good=await request(pool,environment(),body);
  assert.equal(good.status,200);assert.equal(good.value.saved,2);assert.equal(good.value.lab_only,true);
  assert.deepEqual(calls,['role:1:daily','write']);
 }finally{
  Object.assign(D,{one:original.one});
  Object.assign(S,{teacherRoom:original.teacherRoom,students:original.students,dailyWrite:original.dailyWrite});
 }
});
