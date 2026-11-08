'use strict';
// Verify safe imports with an in-memory SQL stub; never opens the school database.
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),Guard=require('../src/student-roster-guard.cjs');
const Admin=require('../src/admin.cjs');
const today=C.bkkNow().day;
const yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const teacher={id:5,role:'teacher'},admin={id:1,role:'admin'};
const old={id:101,classroom_id:11,roll_no:7,active:1};
function rig({opened={id:50,classroom_id:11,roll_no:7,start_date:yesterday},present=null,collision=null}={}){
 const calls=[],state={commit:0,rollback:0};
 const db={async execute(sql,args=[]){
  calls.push({sql,args});
  if(sql.includes('FROM student_enrollments WHERE student_id=? AND end_date IS NULL'))
   return [opened?[opened]:[]];
  if(sql.startsWith('SELECT id FROM daily_attendance'))
   return [present==='daily'?[{id:501}]:[]];
  if(sql.startsWith('SELECT id FROM period_attendance'))
   return [present==='period'?[{id:502}]:[]];
  if(sql.startsWith('SELECT id FROM late_records'))
   return [present==='late'?[{id:503}]:[]];
  if(sql.startsWith('SELECT id FROM students WHERE classroom_id=? AND roll_no='))
   return [collision?[{id:999}]:[]];
  if(sql.startsWith('SELECT id FROM classrooms WHERE grade=?')||
     sql.startsWith('SELECT id FROM classrooms WHERE id=?'))
   return [[{id:12}]];
  if(sql.startsWith('SELECT id,classroom_id,roll_no FROM students WHERE student_no='))
   return [[old]];
  if(sql.startsWith('SELECT * FROM students WHERE student_no='))
   return [[{...old,student_no:'00101'}]];
  if(sql.startsWith('UPDATE students SET')||
     sql.startsWith('UPDATE student_enrollments SET')||
     sql.startsWith('INSERT INTO student_enrollments')||
     sql.startsWith('INSERT INTO audit_logs'))
   return [{affectedRows:1}];
  throw Error('unexpected SQL: '+sql);
 },async beginTransaction(){calls.push('BEGIN')},
 async commit(){state.commit++;calls.push('COMMIT')},
 async rollback(){state.rollback++;calls.push('ROLLBACK')},
 release(){}};
 return {db,calls,state,pool:{getConnection:async()=>db}};
}
test('repeated identical import does not rewrite enrollment history',async()=>{
 const r=rig();
 assert.deepEqual(await Guard.preserve(r.db,old,11,7),{changed:false});
 assert.equal(r.calls.length,0);
});
test('same-room renumber after enrollment day starts a new effective-dated record',async()=>{
 const r=rig();
 const changed=await Guard.preserve(r.db,old,11,8);
 assert.equal(changed.moved,false);
 assert.equal(changed.renumbered,true);
 const close=r.calls.find(x=>x.sql?.startsWith('UPDATE student_enrollments SET end_date='));
 const next=r.calls.find(x=>x.sql?.startsWith('INSERT INTO student_enrollments'));
 assert.deepEqual(close.args,[today,50]);
 assert.deepEqual(next.args,['101','11',today,8]);
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students SET')),false);
});
test('same-day roll correction only changes current segment and does not create a zero-day interval',async()=>{
 const r=rig({opened:{id:50,classroom_id:11,roll_no:7,start_date:today}});
 await Guard.preserve(r.db,old,11,8);
 assert.equal(r.calls.filter(x=>x.sql?.startsWith('UPDATE student_enrollments SET roll_no=')).length,1);
 assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO student_enrollments')),false);
});
test('class transfer is rejected for any same-day daily, period or QR late attendance',async()=>{
 for(const present of ['daily','period','late']){
  const r=rig({present});
  await assert.rejects(()=>Guard.preserve(r.db,old,12,3),{code:'import_transfer_attendance_today'});
  assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE student_enrollments')||x.sql?.startsWith('INSERT INTO student_enrollments')),false);
 }
});
test('same-day initial enrollment cannot be moved again or create two intervals starting today',async()=>{
 const r=rig({opened:{id:50,classroom_id:11,roll_no:7,start_date:today}});
 await assert.rejects(()=>Guard.preserve(r.db,old,12,3),{code:'import_enrollment_started_today'});
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE student_enrollments')),false);
});
test('no open enrollment, more than one open enrollment and wrong source classroom all fail closed',async()=>{
 for(const opened of [null,{id:50,classroom_id:20,start_date:yesterday},[{id:1,classroom_id:11,start_date:yesterday},{id:2,classroom_id:11,start_date:yesterday}]]){
  const r=rig({opened});
  if(Array.isArray(opened)){
   const original=r.db.execute;
   r.db.execute=async(sql,args=[])=>sql.includes('FROM student_enrollments WHERE student_id=? AND end_date IS NULL')?[opened]:original(sql,args);
  }
  await assert.rejects(()=>Guard.preserve(r.db,old,12,3),{code:'import_enrollment_inconsistent'});
 }
});
test('classroom transfer rejects occupied destination roll and keeps history untouched',async()=>{
 const r=rig({collision:true});
 await assert.rejects(()=>Guard.preserve(r.db,old,12,3),{code:'import_transfer_roll_taken'});
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE student_enrollments')),false);
});
test('authorized transfer closes old interval once, opens new room and keeps all existing scores',async()=>{
 const r=rig();
 const changed=await Guard.preserve(r.db,old,12,3);
 assert.equal(changed.moved,true);
 assert.deepEqual(r.calls.filter(x=>x.sql?.startsWith('SELECT id FROM ')&&/attendance|late_records/.test(x.sql)).map(x=>x.args),Array(3).fill(['101',today]));
 assert.deepEqual(r.calls.find(x=>x.sql?.startsWith('INSERT INTO student_enrollments')).args,['101','12',today,3]);
 assert.equal(r.calls.some(x=>/DELETE FROM (daily_attendance|period_attendance|score_entries)/.test(x.sql||'')),false);
});
test('unified XLSX import transaction rolls back a room transfer with same-day attendance',async()=>{
 const r=rig({present:'daily'});
 const input={items:[{student_no:'00101',full_name:'ชื่อใหม่',grade:1,room:2,roll_no:3}],update:true};
 await assert.rejects(()=>Admin.unifiedImport(r.pool,admin,input),{code:'import_transfer_attendance_today'});
 assert.equal(r.state.commit,0);assert.equal(r.state.rollback,1);
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students SET')),false);
});
test('single-file roster batch and manual student editor share the same history guard',async()=>{
 const r=rig({present:'late'});
 const item={student_no:'00101',full_name:'ชื่อใหม่',classroom_id:12,roll_no:3};
 await assert.rejects(()=>Admin.importBatch(r.pool,admin,{type:'students',items:[item],update:true}),
  {code:'import_transfer_attendance_today'});
 await assert.rejects(()=>Admin.studentWrite(r.pool,admin,{...item,update:true}),
  {code:'import_transfer_attendance_today'});
 assert.equal(r.state.commit,0);assert.equal(r.state.rollback,2);
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students SET')),false);
 await assert.rejects(()=>Admin.unifiedImport(r.pool,teacher,{items:[item]}),{code:'forbidden'});
});
test('re-importing a guardian password revokes sessions and clears obsolete login lock',async()=>{
 const calls=[];
 const db={execute:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.startsWith('SELECT id,role FROM accounts'))return [[{id:55,role:'guardian'}]];
  return [{affectedRows:1}];
 }};
 const a=await Admin.upsertAccount(db,admin,{username:'guardian_1',role:'guardian',display_name:'ผู้ปกครอง ก',password:'UpdatedPass123!'},{update:true});
 assert.equal(a.updated,true);
 assert.ok(calls.some(x=>x.sql.startsWith('DELETE FROM sessions WHERE account_id=')));
 const unlock=calls.find(x=>x.sql.startsWith('DELETE FROM login_attempts WHERE username='));
 assert.deepEqual(unlock.args,['guardian_1']);
});
