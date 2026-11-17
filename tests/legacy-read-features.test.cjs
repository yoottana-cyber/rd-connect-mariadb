'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs'),F=require('../src/legacy-read-features.cjs');
const teacher={id:17,role:'teacher'},admin={id:1,role:'admin'},guardian={id:91,role:'guardian'};
test('schoolwide teacher score student search remains staff-only and read-only',async()=>{
 const original=D.rows;
 let sql,args,calls=0;
 D.rows=async(_db,q,a)=>{calls++;sql=q;args=a;return [{id:2,student_no:'12345',full_name:'LAB A',classroom_id:3,grade:1}]};
 try{
  const r=await F.searchStudents({},teacher,' 123 ');
  assert.equal(r.items.length,1);
  assert.doesNotMatch(sql,/classroom_advisors|timetables/);
  assert.match(sql,/LIMIT 60/);
  assert.deepEqual(args,['%123%','%123%']);
  await assert.rejects(()=>F.searchStudents({},guardian,'123'),{code:'forbidden'});
  await assert.rejects(()=>F.searchStudents({},teacher,'x'),{code:'search_requires_2_to_60_characters'});
  assert.equal(calls,1);
  const result=await F.searchStudents({},admin,'LAB');
  assert.equal(result.items.length,1);
  assert.ok(!/EXISTS \(SELECT 1 FROM classroom_advisors/.test(sql));
  assert.deepEqual(args,['%LAB%','%LAB%']);
 }finally{D.rows=original}
});
test('staff score monitoring returns real numeric sums, excludes voided entries and rejects portal users',async()=>{
 const orig=D.rows;let sql,called=0;
 D.rows=async(_db,q)=>{sql=q;called++;return [{student_id:2,student_no:'12345',
  full_name:'Test',classroom_id:3,classroom_label:'ม.1/1',grade:1,
  good_total:'20',behavior_deducted:'10',behavior_adjusted:'5',behavior_remaining:'5',events:'2'}]};
 try{
  const result=await F.monitoringSummary({},teacher);
  assert.equal(result.read_only,true);
  assert.equal(result.items[0].behavior_remaining,5);
  assert.equal(result.items[0].good_total,20);
  assert.equal(result.items[0].events,2);
  assert.match(sql,/score_entries WHERE is_void=0/);
  assert.match(sql,/behavior_incidents WHERE is_void=0/);
  assert.match(sql,/GROUP BY student_id/);
  await assert.rejects(()=>F.monitoringSummary({},guardian),{code:'forbidden'});
  assert.equal(called,1);
 }finally{D.rows=orig}
});
test('score history is paginated and read-only, includes only non-voided score entries',async()=>{
 const oldOne=D.one,oldRows=D.rows;let calls=[];
 D.one=async(_db,sql,args)=>{calls.push({sql,args});return {id:2}};
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(/GROUP BY score_type/.test(sql))return [{score_type:'merit',points:20},{score_type:'conduct',points:10}];
  return [{id:44,student_id:2,score_type:'merit',points:20,reason:'Good deed',created_at:'2026-11-04',
   warning_number:0,source:'manual',affairs_category:null,action_name:'ดี'}];
 };
 try{
  const h=await F.scoreHistory({},teacher,2,0);
  assert.equal(h.read_only,true);
  assert.equal(h.good_total,20);
  assert.equal(h.behavior_deducted,10);
  assert.equal(h.behavior_remaining,10);
  assert.equal(h.items[0].score_type,'good');
  assert.equal(h.items[0].can_delete,0);
  const history=calls.find(x=>/UNION ALL/.test(x.sql));
  assert.ok(history,'score rows and warning-only incidents share the paginated view');
  assert.match(history.sql,/x.is_void=0/);
  assert.match(history.sql,/b.points_applied=0 AND b.is_void=0/);
  assert.deepEqual(history.args,['2','2',0]);
  await assert.rejects(()=>F.scoreHistory({},guardian,2),{code:'forbidden'});
  await assert.rejects(()=>F.scoreHistory({},teacher,2,-1),{code:'invalid_offset'});
 }finally{D.one=oldOne;D.rows=oldRows}
});
test('admin student view includes suspended records and never performs mutations',async()=>{
 const original=D.rows;let sql,args;
 D.rows=async(_db,q,a)=>{sql=q;args=a;return [{id:2,student_no:'123',full_name:'LAB',classroom_id:1,roll_no:2,active:0}]};
 try{
  const r=await F.legacyAdminRoomStudents({},admin,1);
  assert.equal(r.read_only,false);
  assert.equal(r.items[0].active,0);
  assert.match(sql,/WHERE classroom_id=\?/);
  assert.doesNotMatch(sql,/AND active=1/);
  assert.deepEqual(args,['1']);
  await assert.rejects(()=>F.legacyAdminRoomStudents({},teacher,1),{code:'forbidden'});
 }finally{D.rows=original}
});
test('Admin user roster uses persisted work level for director and deputy, keeping login authorization separate',async()=>{
 const original=D.rows;let sql='';
 D.rows=async(_db,query)=>{sql=query;return [
  {id:1,role:'admin',username:'admin',display_name:'Admin',active:1,work_level:'5'},
  {id:2,role:'teacher',username:'director',display_name:'ผอ.',active:1,work_level:'5',position_code:'1'},
  {id:3,role:'teacher',username:'deputy',display_name:'รอง ผอ.',active:1,work_level:'5',position_code:'2'},
  {id:4,role:'affairs',username:'affairs',display_name:'ฝ่ายกิจการ',active:1,work_level:'4',position_code:'12'}
 ]};
 try{
  const result=await F.legacyAdminUsers({},admin);
  assert.match(sql,/LEFT JOIN personnel_profiles p ON p.account_id=a.id/);
  assert.doesNotMatch(sql,/q\.username\s*=\s*a\.username|JOIN personnel_profiles q/);
  assert.match(sql,/p\.source_role AS work_level/);
  assert.deepEqual(result.items.map(x=>x.work_level),['5','5','5','4']);
  assert.deepEqual(result.items.map(x=>x.role),['admin','teacher','teacher','staff']);
  assert.equal(result.items[1].position_code,'1');
  assert.equal(result.items[2].position_code,'2');
  assert.equal(result.items[3].student_affairs,1);
  assert.equal(JSON.stringify(result).includes('password_hash'),false);
 }finally{D.rows=original}
});
test('Admin roster still works on earlier databases without optional personnel_profiles table',async()=>{
 const original=D.rows;let calls=0;
 D.rows=async(_db,sql)=>{
  calls++;
  if(sql.includes('LEFT JOIN personnel_profiles'))throw Object.assign(Error('table absent'),{code:'ER_NO_SUCH_TABLE'});
  return [{id:3,role:'teacher',username:'teacher1',display_name:'Teacher',active:1}];
 };
 try{
  const x=await F.legacyAdminUsers({},admin);
  assert.equal(calls,2);
  assert.equal(x.items[0].work_level,null);
  assert.equal(x.items[0].role,'teacher');
 }finally{D.rows=original}
});
test('admin user account projection is non-secret, protected by admin role',async()=>{
 const original=D.rows;
 D.rows=async()=>[{id:1,role:'admin',username:'admin',display_name:'Admin',active:1},
  {id:2,role:'affairs',username:'teacher1',display_name:'Teacher',active:1}];
 try{
  const result=await F.legacyAdminUsers({},admin);
  assert.equal(result.items[1].role,'staff');
  assert.equal(result.items[1].student_affairs,1);
  assert.equal(result.items[0].password_hash,undefined);
  await assert.rejects(()=>F.legacyAdminUsers({},teacher),{code:'forbidden'});
 }finally{D.rows=original}
});

test('Admin roster stays available if an older personnel table lacks a metadata column',async()=>{
 const original=D.rows;
 let calls=0;
 D.rows=async(_db,sql)=>{
  calls++;
  if(sql.includes('LEFT JOIN personnel_profiles'))
   throw Object.assign(Error('optional column absent'),{code:'ER_BAD_FIELD_ERROR'});
  return [{id:9,role:'teacher',username:'t09',display_name:'Teacher 09',active:1}];
 };
 try{
  const out=await F.legacyAdminUsers({},admin);
  assert.equal(calls,2);
  assert.equal(out.items[0].username,'t09');
  assert.equal(out.items[0].work_level,null);
  assert.equal(out.items[0].position_code,null);
 }finally{D.rows=original}
});
