'use strict';
// Offline regression of adviser-scoped attendance and student transfer history.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=require('../src/service.cjs'),C=require('../src/core.cjs');
const past=new Date(Date.parse(C.bkkNow().day+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
const teacher={id:7,role:'teacher'},affairs={id:8,role:'affairs'},admin={id:1,role:'admin'};
function rig(answer){
 const calls=[],state={begins:0,commits:0,rollbacks:0};
 const db={
  async execute(sql,args=[]){calls.push({sql,args});return [answer(sql,args)]},
  async beginTransaction(){state.begins++},
  async commit(){state.commits++},
  async rollback(){state.rollbacks++},
  release(){}
 };
 return {db,calls,state,pool:{async getConnection(){return db}}};
}
test('daily room choices include only adviser rooms for teachers and affairs',async()=>{
 const r=rig(sql=>{
  if(sql.includes('JOIN classroom_advisors a'))return [{id:2,label:'ม.1/2'}];
  if(sql.startsWith('SELECT id,grade,room,label FROM classrooms'))return [{id:2,label:'ม.1/2'},{id:3,label:'ม.1/3'}];
  throw Error('unexpected SQL '+sql);
 });
 for(const user of [teacher,affairs])assert.deepEqual((await S.dailyRooms(r.db,user)).map(v=>v.id),[2]);
 assert.deepEqual((await S.dailyRooms(r.db,admin)).map(v=>v.id),[2,3]);
 const q=r.calls.filter(c=>c.sql.includes('JOIN classroom_advisors a'));
 assert.equal(q.length,2);
 for(const c of q){assert.match(c.sql,/a.teacher_id=\?/);assert.doesNotMatch(c.sql,/JOIN timetables/)}
 assert.deepEqual(q.map(c=>c.args),[['7'],['8']]);
 const count=r.calls.length;
 await assert.rejects(()=>S.dailyRooms(r.db,{id:5,role:'guardian'}),{code:'forbidden'});
 assert.equal(r.calls.length,count);
});
test('historical daily and period reads use enrolled room and original roll number',async()=>{
 const r=rig(sql=>{
  if(sql.includes('FROM classroom_advisors WHERE'))return [{ok:1}];
  if(sql.startsWith('SELECT * FROM timetables'))return [{id:15,teacher_id:7,classroom_id:2,active:1}];
  if(sql.includes('FROM student_enrollments e'))return [{student_id:101,roll_no:4,status:'present'}];
  throw Error('unexpected SQL '+sql);
 });
 const daily=await S.dailyRead(r.db,teacher,2,past);
 const period=await S.periodRead(r.db,teacher,15,past);
 assert.equal(daily[0].roll_no,4);assert.equal(period[0].roll_no,4);
 const q=r.calls.filter(c=>c.sql.includes('FROM student_enrollments e'));
 assert.equal(q.length,2);
 assert.match(q[0].sql,/e.start_date<=\?/);
 assert.match(q[0].sql,/e.end_date>\?/);
 assert.match(q[1].sql,/e.roll_no/);
 assert.deepEqual(q[0].args,[past,'2',past,past,past,past]);
 assert.deepEqual(q[1].args,[15,past,past,2,past,past,past,past]);
});
test('backdated daily save rejects a student moved from another room and rolls back',async()=>{
 const r=rig(sql=>{
  if(sql.includes('FROM classroom_advisors WHERE'))return [{ok:1}];
  if(sql.startsWith('SELECT id FROM classrooms'))return [{id:2}];
  if(sql.startsWith('SELECT s.id FROM students s'))return [];
  throw Error('unexpected SQL '+sql);
 });
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,{classroom_id:2,school_date:past,entries:[{student_id:101,status:'present'}]}),{code:'student_not_in_room'});
 assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
 const member=r.calls.find(x=>x.sql.startsWith('SELECT s.id FROM students s'));
 assert.deepEqual(member.args,['2',past,past,past,past,'101']);
 assert.match(member.sql,/e.end_date>\?/);
 assert.equal(r.calls.some(x=>x.sql.startsWith('INSERT INTO daily_attendance')),false);
});
test('valid backdated daily write commits once and keeps enrolled room',async()=>{
 const r=rig(sql=>{
  if(sql.includes('FROM classroom_advisors WHERE'))return [{ok:1}];
  if(sql.startsWith('SELECT id FROM classrooms'))return [{id:2}];
  if(sql.startsWith('SELECT s.id FROM students s'))return [{id:101}];
  if(sql.startsWith('SELECT status FROM daily_attendance'))return [];
  if(sql.startsWith('INSERT INTO daily_attendance')||sql.startsWith('INSERT INTO audit_logs'))return {affectedRows:1};
  throw Error('unexpected SQL '+sql);
 });
 const out=await S.dailyWrite(r.pool,teacher,{classroom_id:2,school_date:past,entries:[{student_id:101,status:'present'}]});
 assert.equal(out.count,1);assert.equal(r.state.commits,1);assert.equal(r.state.rollbacks,0);
});
test('daily attendance locks the student membership during concurrent transfer',async()=>{
 const day=C.bkkNow().day;
 const r=rig(sql=>{
  if(sql.includes('FROM classroom_advisors WHERE'))return [{ok:1}];
  if(sql.startsWith('SELECT id FROM classrooms'))return [{id:2}];
  if(sql.startsWith('SELECT id FROM students WHERE id='))return [{id:101}];
  if(sql.startsWith('SELECT status FROM daily_attendance'))return [];
  if(sql.startsWith('INSERT INTO daily_attendance')||sql.startsWith('INSERT INTO audit_logs'))return {affectedRows:1};
  throw Error('unexpected SQL '+sql);
 });
 const out=await S.dailyWrite(r.pool,teacher,{classroom_id:2,school_date:day,entries:[{student_id:101,status:'present'}]});
 assert.equal(out.count,1);assert.equal(r.state.commits,1);
 const member=r.calls.find(x=>x.sql.startsWith('SELECT id FROM students WHERE id='));
 assert.match(member.sql,/FOR UPDATE/);
 assert.deepEqual(member.args,['101','2']);
});
test('backdated period write requires full dated roster before any attendance writes',async()=>{
 const r=rig(sql=>{
  if(sql.startsWith('SELECT * FROM timetables'))return [{id:15,teacher_id:7,classroom_id:2,day_of_week:C.weekday(past)}];
  if(sql.startsWith('SELECT e.student_id AS id FROM student_enrollments'))return [{id:101},{id:102}];
  throw Error('unexpected SQL '+sql);
 });
 await assert.rejects(()=>S.periodWrite(r.pool,teacher,{timetable_id:15,school_date:past,entries:[{student_id:101,status:'present'}]},{requireCompleteRoster:true,requiredRoomId:2}),{code:'stale_lab_period_roster'});
 assert.equal(r.state.rollbacks,1);
 assert.equal(r.calls.some(x=>x.sql.startsWith('INSERT INTO period_attendance')),false);
 const roster=r.calls.find(x=>x.sql.startsWith('SELECT e.student_id AS id FROM student_enrollments'));
 assert.deepEqual(roster.args,[2,past,past,past,past]);
});
test('backdated period save refuses a student who did not attend this room on the day',async()=>{
 const r=rig(sql=>{
  if(sql.startsWith('SELECT * FROM timetables'))return [{id:15,teacher_id:7,classroom_id:2,day_of_week:C.weekday(past)}];
  if(sql.startsWith('SELECT e.student_id AS id FROM student_enrollments'))return [{id:101}];
  if(sql.startsWith('SELECT s.id FROM students s'))return [];
  throw Error('unexpected SQL '+sql);
 });
 await assert.rejects(()=>S.periodWrite(r.pool,teacher,{timetable_id:15,school_date:past,entries:[{student_id:101,status:'present'}]},{requireCompleteRoster:true,requiredRoomId:2}),{code:'student_not_in_room'});
 assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
 assert.equal(r.calls.some(x=>x.sql.startsWith('INSERT INTO period_attendance')),false);
});
test('late register dates past students to previous enrolled classroom and adviser',async()=>{
 const r=rig(()=>[]);
 await S.lateQueue(r.db,teacher,past);
 const q=r.calls[0];
 assert.match(q.sql,/JOIN student_enrollments e ON e.student_id=l.student_id/);
 assert.match(q.sql,/e.start_date<=l.school_date/);
 assert.match(q.sql,/e.end_date>l.school_date/);
 assert.match(q.sql,/JOIN classroom_advisors a ON a.classroom_id=c.id AND a.teacher_id=\?/);
 assert.doesNotMatch(q.sql,/c.id=s.classroom_id/);
 assert.deepEqual(q.args,[7,past]);
 await S.lateQueue(r.db,affairs,past);
 assert.doesNotMatch(r.calls[1].sql,/JOIN classroom_advisors a/);
});
test('web daily/period/adviser pages use scoped room selection and reset stale lessons',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const app=fs.readFileSync(path.resolve(__dirname,'../public/app.js'),'utf8');
 const advisor=fs.readFileSync(path.resolve(__dirname,'../public/advisor-center.js'),'utf8');
 assert.match(server,/api\/attendance\/daily-rooms/);
 assert.match(app,/API\('\/api\/attendance\/daily-rooms'\)/);
 assert.match(app,/selection\(true,dailyRooms\)/);
 assert.match(advisor,/API\('\/api\/attendance\/daily-rooms'\)/);
 assert.match(advisor,/if\(data.room&&!rooms.some/);
 assert.match(app,/filtered.some\(x=>String\(x.id\)===String\(state.timetableId\)\)/);
});
