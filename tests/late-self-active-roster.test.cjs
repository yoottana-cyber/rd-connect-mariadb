'use strict';
// No database connection: exercising the authorized late self-registration
// transaction while school roster membership is active or suspended.
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs');
const Settings=require('../src/legacy-school-settings-live.cjs');
const Service=require('../src/service.cjs');
const student={id:21,role:'student'};
function rig({active=true,existing=false,existingApproved=false,dailyStatus='late',dailyActor=21}={}){
 const calls=[],state={commits:0,rollbacks:0};
 const db={
  async beginTransaction(){calls.push({kind:'begin'})},
  async commit(){state.commits++;calls.push({kind:'commit'})},
  async rollback(){state.rollbacks++;calls.push({kind:'rollback'})},
  release(){},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.includes('FROM student_account_links sl')&&sql.startsWith('SELECT sl.student_id')){
   assert.match(sql,/JOIN students s ON s.id=sl.student_id AND s.active=1/);
   assert.match(sql,/FOR UPDATE/);
   return [active?[{student_id:99}]:[]];
  }
  if(sql.startsWith('SELECT id,state FROM late_records WHERE'))
   return [existing||existingApproved?[{id:73,state:existingApproved?'approved':'cancelled'}]:[]];
  if(sql.startsWith('SELECT status,recorded_by FROM daily_attendance WHERE'))
   return [dailyStatus===null?[]:[{status:dailyStatus,recorded_by:dailyActor}]];
  if(sql.startsWith('SELECT sl.account_id AS id')||sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))return [[]];
  if(sql.startsWith('INSERT INTO')||sql.startsWith('UPDATE'))return [{affectedRows:1}];
  throw Error('unexpected SQL '+sql);
  }
 };
 const prev={now:C.bkkNow,cutoff:Settings.lateCutoff};
 C.bkkNow=()=>({day:'2026-11-09',mins:540});
 Settings.lateCutoff=async()=> '08:00';
 return {pool:{getConnection:async()=>db},calls,state,restore(){
  C.bkkNow=prev.now;Settings.lateCutoff=prev.cutoff;
 }};
}
test('suspended student cannot scan late QR even if an old account link exists',async()=>{
 const r=rig({active:false});
 try{
  await assert.rejects(()=>Service.lateSelf(r.pool,student),{code:'student_account_missing'});
  assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO late_records')),false);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO daily_attendance')),false);
 }finally{r.restore()}
});
test('active student QR late check locks the roster row before writing daily and late records',async()=>{
 const r=rig({dailyStatus:null});
 try{
  const data=await Service.lateSelf(r.pool,student);
  assert.equal(data.school_date,'2026-11-09');
  assert.equal(r.state.commits,1);assert.equal(r.state.rollbacks,0);
  const lock=r.calls.findIndex(x=>x.sql?.includes('FROM student_account_links sl'));
  const insert=r.calls.findIndex(x=>x.sql?.startsWith('INSERT INTO late_records'));
  assert.ok(lock>=0&&insert>lock);
  assert.deepEqual(r.calls.filter(x=>x.sql?.startsWith('INSERT INTO late_records'))[0].args,[99,'2026-11-09']);
  assert.ok(r.calls.some(x=>x.sql?.startsWith('INSERT INTO daily_attendance')));
 }finally{r.restore()}
});

test('re-scanning an already approved QR day cannot enqueue late notices twice',async()=>{
 const r=rig({active:true,existing:true});
 try{
  await assert.rejects(()=>Service.lateSelf(r.pool,student),
   {status:409,code:'late_already_recorded'});
  assert.equal(r.state.commits,0);
  assert.equal(r.state.rollbacks,1);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO late_records')),false);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO notification_outbox')),false);
 }finally{r.restore()}
});

test('repeat approved QR scan confirms existing receipt without another push or attendance write',async()=>{
 const r=rig({existingApproved:true});
 try{
  const result=await Service.lateSelf(r.pool,student);
  assert.deepEqual(result,{ok:true,school_date:'2026-11-09',replayed:true});
  assert.equal(r.state.commits,1);
  assert.equal(r.state.rollbacks,0);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO late_records')),false);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO daily_attendance')),false);
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO notification_outbox')),false);
 }finally{r.restore()}
});
test('repeat QR scan refuses stale teacher-edited daily state',async()=>{
 for(const opts of [{dailyStatus:'present'},{dailyActor:7}]){
  const r=rig({existingApproved:true,...opts});
  try{
   await assert.rejects(()=>Service.lateSelf(r.pool,student),
    {status:409,code:'late_already_recorded'});
   assert.equal(r.state.commits,0);
   assert.equal(r.state.rollbacks,1);
  }finally{r.restore()}
 }
});
