'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/service.cjs'),P=require('../src/legacy-portal-lab.cjs');
const stu={id:5,role:'student'},guardian={id:9,role:'guardian'},teacher={id:2,role:'teacher'};
test('portal dates require valid 90-day window, no future dates',()=>{
 const now=C.bkkNow().day;
 assert.deepEqual(P.range(now,now),{start:now,end:now});
 assert.throws(()=>P.range('2025-01-01',now),{code:'invalid_portal_date_range'});
 assert.throws(()=>P.range('2026-11-04','2026-11-03'),{code:'invalid_portal_date_range'});
 assert.throws(()=>P.range('2026-11-44',now),{code:'invalid_date'});
 assert.throws(()=>P.range(now,'2099-01-01'),{code:'invalid_portal_date_range'});
});
test('student and guardian children return only existing linked students',async()=>{
 const originalRows=D.rows,originalVisible=S.visibleStudents;let sql,args;
 S.visibleStudents=async(_db,u)=>u.id===5?['17']:['17','18'];
 D.rows=async(_db,q,a)=>{sql=q;args=a;return [{id:17,student_no:'70017',full_name:'LAB Student',classroom_id:3,classroom_label:'ม.1/3'}]};
 try{
  const a=await P.children({},stu);
  assert.equal(a.items[0].id,17);
  assert.deepEqual(args,['17']);
  assert.match(sql,/WHERE s.active=1 AND s.id IN/);
  const b=await P.children({},guardian);
  assert.deepEqual(args,['17','18']);
  assert.equal(b.items.length,1);
  await assert.rejects(()=>P.children({},teacher),{code:'forbidden'});
 }finally{D.rows=originalRows;S.visibleStudents=originalVisible}
});
test('guardian must have student link before reading any student history',async()=>{
 const oldAllowed=S.studentAllowed,oldRows=D.rows;let queryCount=0,allowed=false;
 S.studentAllowed=async()=>allowed;
 D.rows=async()=>{queryCount++;return []};
 try{
  const today=C.bkkNow().day;
  await assert.rejects(()=>P.records({},guardian,17,today,today),{code:'student_link_required'});
  assert.equal(queryCount,0);
  allowed=true;
  const result=await P.records({},guardian,17,today,today);
  assert.equal(result.read_only,true);assert.equal(queryCount,8);
  assert.equal(result.behavior_remaining,0);
  assert.deepEqual(result.daily,[]);
  assert.deepEqual(result.period,[]);
 }finally{S.studentAllowed=oldAllowed;D.rows=oldRows}
});
test('record adapter separates daily, period, late, true truancy and scores without writing',async()=>{
 const oldAllowed=S.studentAllowed,oldRows=D.rows;const sqls=[];
 S.studentAllowed=async()=>true;
 D.rows=async(_db,sql,args)=>{
  sqls.push({sql,args});
  if(sql.includes('FROM daily_attendance'))return [{school_date:'2026-11-04',status:'present'}];
  if(sql.includes('FROM period_attendance'))return [{school_date:'2026-11-04',status:'absent',period:2,subject:'Science'}];
  if(sql.includes('FROM late_records'))return [];
  if(sql.includes('FROM behavior_incidents bi LEFT JOIN conduct_rules'))return [
   {id:40,school_date:'2026-11-04',source:'manual',warning_number:3,
    points_applied:10,reason:'ผิดระเบียบ',rule_name:'ความผิด',warnings_free:2},
   {id:41,school_date:'2026-11-04',source:'manual',warning_number:1,
    points_applied:0,reason:'เตือนระเบียบ',rule_name:'ความผิด',warnings_free:2}
  ];
  if(sql.includes('FROM behavior_incidents'))return [{school_date:'2026-11-04',period:2,subject:'Science'}];
  if(sql.includes('GROUP BY score_type'))return [
   {score_type:'merit',amount:20},{score_type:'conduct',amount:10},{score_type:'adjustment',amount:5}];
  if(sql.includes('FROM score_entries'))return [
   {score_type:'merit',points:20,reason:'ดี',created_at:'2026-11-04'},
   {score_type:'conduct',incident_id:40,points:10,reason:'ผิดระเบียบ',created_at:'2026-11-04'},
   {score_type:'adjustment',points:5,reason:'ปรับพฤติกรรม',created_at:'2026-11-04'}
  ];
  throw Error('unexpected query');
 };
 try{
  const d=await P.records({},stu,17,'2026-11-04','2026-11-04');
  assert.equal(d.daily[0].status,'present');
  assert.equal(d.period[0].status,'absent');
  assert.equal(d.truancy[0].status,'truancy');
  assert.equal(d.good_total,20);
  assert.equal(d.behavior_remaining,5);
  assert.deepEqual(d.all_time_scores,{behavior_deducted:10,behavior_adjusted:5,behavior_remaining:5,good_total:20});
  assert.equal(d.behavior.length,3,'charged incident, warning-only incident and adjustment');
  assert.equal(d.behavior.filter(x=>x.is_warning).length,1);
  assert.equal(d.behavior.find(x=>x.is_warning).points,0);
  assert.equal(d.behavior.filter(x=>x.score_type==='conduct'&&x.points===10).length,1,
   'linked score entry must not duplicate the incident history');
  assert.equal(d.behavior.find(x=>x.is_warning).warning_no,1);
  const [daily,period,late,truancy]=sqls.slice(0,4).map(x=>x.sql);
  for(const q of [daily,period,late,truancy]){
   assert.match(q,/JOIN student_enrollments e/);
   assert.match(q,/JOIN classrooms c ON c.id=e.classroom_id/);
   assert.match(q,/c.label AS classroom_label/);
   assert.match(q,/e.roll_no/);
   assert.doesNotMatch(q,/c.id=s.classroom_id/);
  }
  assert.match(daily,/e.start_date<=d.school_date/);
  assert.match(period,/e.classroom_id=t.classroom_id/);
  assert.match(late,/e.start_date<=l.school_date/);
  assert.match(truancy,/e.classroom_id=t.classroom_id/);
  assert.ok(sqls.every(x=>x.args[0]==='17'));
  assert.ok(sqls.every(x=>!/\b(?:INSERT|UPDATE|DELETE)\b/i.test(x.sql)));
 }finally{S.studentAllowed=oldAllowed;D.rows=oldRows}
});
test('guardian truancy feed requires a guardian account and checks guardian_student_links in SQL',async()=>{
 const orig=D.rows;let sql,args;
 D.rows=async(_db,q,a)=>{sql=q;args=a;return [{student_id:17,school_date:'2026-11-04',full_name:'LAB',classroom_label:'ม.1/1',subject:'Science',period:1}]};
 try{
  const d=await P.guardianTruancy({},guardian,'2026-11-04','2026-11-04');
  assert.equal(d.items.length,1);
  assert.match(sql,/JOIN guardian_student_links g ON g.student_id=bi.student_id AND g.guardian_id=\?/);
  assert.match(sql,/bi.is_void=0/);
  assert.match(sql,/JOIN timetables t ON t.id=bi.timetable_id/);
  assert.match(sql,/JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=t.classroom_id/);
  assert.match(sql,/e.start_date<=bi.school_date/);
  assert.match(sql,/e.end_date>bi.school_date/);
  assert.match(sql,/JOIN classrooms c ON c.id=e.classroom_id/);
  assert.doesNotMatch(sql,/JOIN classrooms c ON c.id=s.classroom_id/);
  assert.deepEqual(args,[9,'2026-11-04','2026-11-04']);
  await assert.rejects(()=>P.guardianTruancy({},stu,'2026-11-04','2026-11-04'),{code:'guardian_required'});
 }finally{D.rows=orig}
});

test('all-time scores use a separate, authorized, unbounded aggregate and never become period totals',async()=>{
 const oldAllowed=S.studentAllowed,oldRows=D.rows;const queries=[];
 S.studentAllowed=async(_db,u,id)=>u.role==='guardian'&&id==='17';
 D.rows=async(_db,sql,args)=>{
  queries.push({sql,args});
  if(sql.includes('FROM score_entries')&&sql.includes('GROUP BY score_type')){
   return sql.includes('DATE(created_at)')?[{score_type:'merit',amount:3},{score_type:'conduct',amount:2}]:
    [{score_type:'merit',amount:100},{score_type:'conduct',amount:90},{score_type:'adjustment',amount:20}];
  }
  return [];
 };
 try{
  const r=await P.records({},guardian,17,'2026-11-04','2026-11-04');
  assert.equal(r.good_total,3);
  assert.equal(r.behavior_remaining,2);
  assert.deepEqual(r.all_time_scores,{behavior_deducted:90,behavior_adjusted:20,
   behavior_remaining:70,good_total:100});
  const all=queries.find(q=>q.sql.includes('GROUP BY score_type')&&!q.sql.includes('DATE(created_at)'));
  assert.ok(all);
  assert.deepEqual(all.args,['17']);
  assert.match(all.sql,/is_void=0/);
  assert.doesNotMatch(all.sql,/LIMIT|BETWEEN/);
  const count=queries.length;
  await assert.rejects(()=>P.records({},stu,17,'2026-11-04','2026-11-04'),{code:'student_link_required'});
  assert.equal(queries.length,count);
 }finally{S.studentAllowed=oldAllowed;D.rows=oldRows}
});
