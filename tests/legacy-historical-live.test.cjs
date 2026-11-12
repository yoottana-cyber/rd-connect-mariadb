'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../src/legacy-historical-live.cjs');
const C=require('../src/core.cjs'),D=require('../src/database.cjs');
const S=require('../src/service.cjs'),Notes=require('../src/period-teaching-notes.cjs');
const Server=require('../src/server.cjs');
const teacher={id:7,role:'teacher'},affairs={id:8,role:'affairs'},student={id:10,role:'student'};
const historicalDate='2026-10-30';
function mocks(handler){
 const old={rows:D.rows,one:D.one,teacherRoom:S.teacherRoom,
  students:S.students,note:Notes.read};
 const calls=[];
 D.one=async(db,sql,args=[])=>{calls.push({type:'one',sql,args});return handler('one',sql,args)};
 D.rows=async(db,sql,args=[])=>{calls.push({type:'rows',sql,args});return handler('rows',sql,args)};
 S.teacherRoom=async(db,u,id,kind)=>{
  calls.push({type:'grant',id,kind,role:u.role});
  if(u.id===7&&String(id)==='2')throw C.err(403,'not_assigned');
 };
 S.students=async(db,u,id)=>{
  calls.push({type:'current',id});return [{id:101,student_no:'S-101',full_name:'Current',roll_no:1,classroom_id:1}]
 };
 Notes.read=async()=>({teaching_note:'lesson text',teaching_note_available:true,
  teaching_note_updated_at:'2026-10-30 03:00:00'});
 return {calls,restore(){
  D.one=old.one;D.rows=old.rows;S.teacherRoom=old.teacherRoom;
  S.students=old.students;Notes.read=old.note;
 }};
}
test('historical roster comes from enrollment on exact date, not current live room or student.active',async()=>{
 const x=mocks((type,sql)=>{
  if(type==='rows'&&sql.includes('FROM student_enrollments'))
   return [{id:11,student_no:'S-11',full_name:'Past A',roll_no:1,classroom_id:1},
    {id:12,student_no:'S-12',full_name:'Past B',roll_no:2,classroom_id:1}];
  throw Error('unexpected query '+sql);
 });
 try{
  const history=await H.historicalRoster({},teacher,1,historicalDate);
  assert.deepEqual(history.items.map(s=>s.id),[11,12]);
  assert.equal(history.roster_info.source,'student_enrollments');
  const sql=x.calls.find(c=>c.sql?.includes('FROM student_enrollments'));
  assert.deepEqual(sql.args,['1',historicalDate,historicalDate,historicalDate,historicalDate]);
  assert.match(sql.sql,/e.start_date<=\?/);
  assert.match(sql.sql,/e.end_date>\?/);
  assert.equal(x.calls.filter(c=>c.type==='current').length,0);
  await assert.rejects(()=>H.historicalRoster({},teacher,2,historicalDate),{code:'not_assigned'});
  await assert.rejects(()=>H.historicalRoster({},student,1,historicalDate),{code:'forbidden'});
 }finally{x.restore()}
});
test('historical daily attendance only exposes the authorized past roster records',async()=>{
 const x=mocks((type,sql)=>{
  if(sql.includes('FROM student_enrollments'))
   return [{id:11,roll_no:1},{id:12,roll_no:2}];
  if(sql.includes('FROM daily_attendance'))
   return [{student_id:11,status:'late'},{student_id:12,status:null}];
  throw Error('unexpected query '+sql);
 });
 try{
  const r=await H.historicalDaily({},teacher,1,historicalDate);
  assert.deepEqual(r.items,[{student_id:11,status:'late'}]);
  const query=x.calls.find(c=>c.sql?.includes('FROM daily_attendance'));
  assert.deepEqual(query.args,[historicalDate,'11','12']);
  assert.match(query.sql,/student_id IN \(\?,\?\)/);
  assert.equal(x.calls.some(x=>/INSERT|UPDATE|DELETE/i.test(x.sql||'')),false);
  await assert.rejects(()=>H.historicalDaily({},teacher,1,'2099-01-01'),{code:'future_history_date'});
 }finally{x.restore()}
});
test('historical lesson read preserves daily reference and recognizes only active recorded truancy',async()=>{
 const x=mocks((type,sql)=>{
  if(type==='one'&&sql.includes('FROM timetables'))
   return {id:41,teacher_id:7,classroom_id:1};
  if(sql.includes('FROM student_enrollments'))return [{id:11},{id:12}];
  if(sql.includes('FROM period_attendance'))return [
   {student_id:11,status:'absent'},{student_id:12,status:'present'}];
  if(sql.includes('FROM daily_attendance'))return [
   {student_id:11,status:'present'},{student_id:12,status:'late'}];
  if(sql.includes('FROM behavior_incidents'))return [{student_id:11}];
  throw Error('unexpected query '+sql);
 });
 try{
  const r=await H.historicalPeriod({},teacher,41,1,historicalDate);
  assert.deepEqual(r.items,[{student_id:11,status:'truancy'},{student_id:12,status:'present'}]);
  assert.deepEqual(r.daily_items,[{student_id:11,status:'present'},{student_id:12,status:'late'}]);
  assert.equal(r.teaching_note,'lesson text');
  const incident=x.calls.find(c=>c.sql?.includes('FROM behavior_incidents'));
  assert.match(incident.sql,/is_void=0/);
  await assert.rejects(()=>H.historicalPeriod({},teacher,41,2,historicalDate),{code:'period_room_mismatch'});
  await assert.rejects(()=>H.historicalPeriod({},affairs,41,1,historicalDate),{code:'not_owner'});
  await assert.rejects(()=>H.historicalPeriod({},student,41,1,historicalDate),{code:'teacher_account_required'});
 }finally{x.restore()}
});
test('dated Dashboard counts real committed rows, not invented zeros, with 7 calendar dates',async()=>{
 const x=mocks((type,sql,args)=>{
  if(type==='rows'&&sql.includes('GROUP BY school_date,status'))
   return [
    {day:'2026-10-29',status:'present',n:'25'},
    {day:'2026-10-30',status:'present',n:'29'},
    {day:'2026-10-30',status:'absent',n:'3'},
    {day:'2026-10-30',status:'late',n:'2'}
   ];
  if(type==='rows'&&sql.includes('GROUP BY status'))return [
   {status:'present',n:'29'},{status:'absent',n:'3'},{status:'late',n:'2'}];
  if(type==='one'){
   if(sql.includes('COUNT(DISTINCT e.classroom_id)'))return {n:'12'};
   if(sql.includes('COUNT(DISTINCT e.student_id)'))return {n:'1700'};
   if(sql.includes('FROM daily_attendance'))return {n:'34'};
   if(sql.includes('FROM period_attendance p'))return {n:'4'};
   if(sql.includes('FROM period_attendance')&&sql.includes("status='absent'"))return {n:'9'};
   if(sql.includes('FROM period_attendance'))return {n:'260'};
   if(sql.includes('FROM late_records'))return {n:'2'};
  }
  throw Error('unexpected '+sql);
 });
 try{
  const r=await H.dashboard({},teacher,historicalDate);
  assert.equal(r.students,1700);assert.equal(r.rooms,12);
  assert.equal(r.daily,34);assert.equal(r.period,260);
  assert.equal(r.absent_period,9);assert.equal(r.alerts,4);assert.equal(r.late,2);
  assert.deepEqual(r.daily_statuses,{present:29,absent:3,leave:0,late:2});
  assert.equal(r.daily_trend.length,7);
  assert.equal(r.daily_trend[6].date,historicalDate);
  assert.equal(r.daily_trend[6].late,2);
  assert.equal(r.verified_source,'mariadb_committed_records');
  assert.equal(r.graph_unavailable,false);
  const pending=x.calls.find(y=>y.sql?.includes('FROM period_attendance p'));
  assert.match(pending.sql,/advisor_review_confirmed/);
  assert.match(pending.sql,/source='truancy'/);
  assert.match(pending.sql,/a.created_at>=p.updated_at/);
  assert.equal(x.calls.every(y=>!/\b(INSERT|UPDATE|DELETE)\b/i.test(y.sql||'')),true);
  assert.equal(x.calls.filter(y=>y.type==='one'&&y.sql?.includes('COUNT')).length,7);
 }finally{x.restore()}
});
test('dates reject malformed and future values; no guardian/student access to aggregate school dashboard',async()=>{
 for(const date of ['2026-02-30','2026-13-01','abc','2099-01-01'])
  assert.throws(()=>H.selectedDate(date));
 const x=mocks(()=>{throw Error('no SQL allowed')});
 try{
  for(const role of ['student','guardian'])
   await assert.rejects(()=>H.dashboard({}, {id:5,role},historicalDate),{code:'forbidden'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('historical API route is read-only and stays behind authenticated session and role checks',async()=>{
 const code=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(code,/LegacyHistorical\.historicalRoster\(db,u,room,date\)/);
 assert.match(code,/LegacyHistorical\.historicalDaily\(db,u,room,date\)/);
 assert.match(code,/LegacyHistorical\.historicalPeriod\(db,u,lesson,room,date\)/);
 assert.match(code,/LegacyHistorical\.dashboard\(db,u,date\)/);
 assert.match(code,/req.method==='GET'/);
 assert.equal(typeof Server.handle,'function');
});

test('every historical enrollment boundary excludes the day the pupil leaves the old room',()=>{
 const source=require('node:fs').readFileSync(require('node:path').resolve(__dirname,
  '../src/legacy-historical-live.cjs'),'utf8');
 assert.equal((source.match(/e\.end_date>\?/g)||[]).length,3);
 assert.equal((source.match(/e\.end_date>=\?/g)||[]).length,0);
});
