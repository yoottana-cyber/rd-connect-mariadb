'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../src/legacy-affairs-report-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'};
const params={from:'2026-11-01',to:'2026-11-07',grade:'3',classroom_id:'38'};
const sample=[
 {student_no:'0001461',full_name:'นักเรียน ก',roll_no:3,classroom_id:38,
  classroom_label:'ม.3/8',grade:3,room:8,attendance_status:'present'},
 {student_no:'0001462',full_name:'นักเรียน ข',roll_no:4,classroom_id:38,
  classroom_label:'ม.3/8',grade:3,room:8,attendance_status:null},
 {student_no:'0001463',full_name:'นักเรียน ค',roll_no:5,classroom_id:38,
  classroom_label:'ม.3/8',grade:3,room:8,attendance_status:'late'},
 {student_no:'0001464',full_name:'นักเรียน ง',roll_no:6,classroom_id:38,
  classroom_label:'ม.3/8',grade:3,room:8,attendance_status:'absent'},
 {student_no:'0001465',full_name:'นักเรียน จ',roll_no:7,classroom_id:38,
  classroom_label:'ม.3/8',grade:3,room:8,attendance_status:'leave'}
];
function rig(rows=sample,{room={id:38,grade:3}}={}){
 const saved={one:D.one,rows:D.rows},calls=[];
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});return room;
 };
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});return rows;
 };
 return {calls,restore(){D.one=saved.one;D.rows=saved.rows}};
}
test('daily report restores one classroom per student for historical date and keeps unchecked distinct',async()=>{
 const mock=rig();
 try{
  const result=await R.attendanceRoster({},admin,params);
  assert.equal(result.read_only,true);
  assert.equal(result.school_date,'2026-11-07');
  assert.equal(result.items.length,5);
  assert.equal(result.summary.enrolled,5);
  assert.equal(result.summary.checked,4);
  assert.equal(result.summary.unchecked,1);
  assert.equal(result.summary.present,1);
  assert.equal(result.summary.absent,1);
  assert.equal(result.summary.leave_count,1);
  assert.equal(result.summary.late,1);
  assert.equal(result.items[1].status,'unchecked');
  assert.equal(result.items[0].student_no,'0001461');
  assert.equal(result.roster_basis,'latest_student_enrollment_on_school_date');
  const sql=mock.calls[1].sql;
  assert.match(sql,/FROM student_enrollments e/);
  assert.match(sql,/JOIN students s ON s.id=e.student_id/);
  assert.match(sql,/e.id=\(\s*SELECT x.id FROM student_enrollments x/);
  assert.match(sql,/ORDER BY x.start_date DESC,x.id DESC LIMIT 1/);
  assert.match(sql,/LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=\?/);
  assert.doesNotMatch(sql,/s.active=1/,'historical report includes former students');
  assert.match(sql,/LIMIT 5001/);
  assert.deepEqual(mock.calls[1].args,[params.to,params.to,params.to,params.to,params.to,3,3,'38','38']);
  assert.ok(mock.calls.every(x=>/^\s*SELECT/.test(x.sql)));
 }finally{mock.restore()}
});
test('teacher and portal roles cannot read student-level schoolwide history',async()=>{
 const mock=rig();
 try{
  for(const role of ['teacher','student','guardian']){
   await assert.rejects(()=>R.attendanceRoster({}, {role,id:8},params),{status:403});
  }
  assert.equal(mock.calls.length,0);
 }finally{mock.restore()}
});
test('historical day filter and classroom-grade mismatch are checked before student query',async()=>{
 const mock=rig(sample,{room:{id:38,grade:4}});
 try{
  await assert.rejects(()=>R.attendanceRoster({},admin,params),{code:'report_classroom_grade_mismatch'});
  assert.equal(mock.calls.length,1);
  await assert.rejects(()=>R.attendanceRoster({},admin,{...params,to:'2028-01-01'}),{status:400});
  assert.equal(mock.calls.length,1);
 }finally{mock.restore()}
});
test('malformed statuses, roll numbers and oversized school rosters are rejected, never silently truncated',async()=>{
 for(const [rows,code] of [
  [[{...sample[0],attendance_status:'skipped'}],'invalid_daily_roster_report'],
  [[{...sample[0],roll_no:-1}],'invalid_daily_roster_report'],
  [Array(5001).fill(sample[0]),'daily_roster_report_too_large']
 ]){
  const mock=rig(rows);
  try{
   await assert.rejects(()=>R.attendanceRoster({},affairs,params),{code});
  }finally{mock.restore()}
 }
});
test('daily roster is a separate read-only route under the existing session, no extra SQL migration',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(server,/api\/legacy-preview\/affairs\/report\/attendance\/roster/);
 assert.match(server,/LegacyAffairsReport\.attendanceRoster\(db,u/);
 assert.match(bridge,/method==='GET'&&route==='affairs\/report\/attendance\/roster'/);
 assert.match(bridge,/legacy-preview\/affairs\/report\/attendance\/roster/);
 assert.doesNotMatch(server,/app\.post\('\/api\/legacy-preview\/affairs\/report\/attendance\/roster/);
});
