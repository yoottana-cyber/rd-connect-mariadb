'use strict';
// In-memory SQL regression: a legacy overlap in enrollment history must not
// count one pupil in two rooms or grant an old-room teacher a backdated write.
// Uses SQLite as a SQL-behavior proxy; MariaDB live acceptance remains separate.
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),S=require('../src/service.cjs'),
 O=require('../src/operations.cjs'),History=require('../src/legacy-historical-live.cjs'),
 Enrollment=require('../src/rd-care-enrollment-asof.cjs');
let DatabaseSync;try{({DatabaseSync}=require('node:sqlite'))}catch{}
const admin={id:1,role:'admin'};
function daysBefore(day,n){
 const d=new Date(day+'T00:00:00.000Z');d.setUTCDate(d.getUTCDate()-n);
 return d.toISOString().slice(0,10);
}
function fixture(){
 const day=daysBefore(C.bkkNow().day,3),sql=new DatabaseSync(':memory:');
 sql.exec(`
 CREATE TABLE classrooms(id INTEGER PRIMARY KEY,grade INTEGER,room INTEGER,label TEXT,active INTEGER);
 CREATE TABLE students(id INTEGER PRIMARY KEY,student_no TEXT,full_name TEXT,roll_no INTEGER,classroom_id INTEGER,active INTEGER);
 CREATE TABLE student_enrollments(id INTEGER PRIMARY KEY,student_id INTEGER,classroom_id INTEGER,start_date TEXT,end_date TEXT,roll_no INTEGER);
 CREATE TABLE daily_attendance(id INTEGER PRIMARY KEY,student_id INTEGER,school_date TEXT,status TEXT);
 CREATE TABLE period_attendance(id INTEGER PRIMARY KEY,student_id INTEGER,timetable_id INTEGER,school_date TEXT,status TEXT);
 CREATE TABLE behavior_incidents(id INTEGER PRIMARY KEY,student_id INTEGER,timetable_id INTEGER,school_date TEXT,source TEXT,is_void INTEGER);
 CREATE TABLE timetables(id INTEGER PRIMARY KEY,teacher_id INTEGER,classroom_id INTEGER,active INTEGER,day_of_week INTEGER);
 `);
 sql.prepare('INSERT INTO classrooms VALUES(?,?,?,?,?)').run(1,1,1,'ม.1/1',1);
 sql.prepare('INSERT INTO classrooms VALUES(?,?,?,?,?)').run(2,1,2,'ม.1/2',1);
 for(const [id,no,full,room,roll] of [
  [10,'0010','นักเรียนย้ายห้อง',2,1],[11,'0011','นักเรียนซ้ำในห้อง',1,1],
  [12,'0012','นักเรียนห้องสอง',2,2]]){
  sql.prepare('INSERT INTO students VALUES(?,?,?,?,?,?)').run(id,no,full,roll,room,1);
 }
 const insert=sql.prepare('INSERT INTO student_enrollments VALUES(?,?,?,?,?,?)');
 insert.run(1,10,1,daysBefore(day,90),null,1); // stale open-ended old room
 insert.run(2,10,2,daysBefore(day,8),null,1);  // latest effective room wins
 insert.run(3,11,1,daysBefore(day,70),null,1);
 insert.run(4,11,1,daysBefore(day,6),null,1);  // same-room duplicate
 insert.run(5,12,2,daysBefore(day,60),null,2);
 const attendance=sql.prepare('INSERT INTO daily_attendance VALUES(?,?,?,?)');
 attendance.run(1,10,day,'absent');attendance.run(2,11,day,'present');
 attendance.run(3,12,day,'late');
 sql.prepare('INSERT INTO timetables VALUES(?,?,?,?,?)').run(5,1,1,1,C.weekday(day));
 const statements=[];
 const db={
  async execute(query,args=[]){
   statements.push({query,args});
   const q=query.replace(/ FOR UPDATE\s*$/,'');
   return [sql.prepare(q).all(...args)];
  },
  async beginTransaction(){sql.exec('BEGIN')},
  async commit(){sql.exec('COMMIT')},
  async rollback(){sql.exec('ROLLBACK')},
  release(){}
 };
 return {day,db,statements,close:()=>sql.close(),pool:{async getConnection(){return db}}};
}
test('canonical enrollment SQL chooses only one effective row per pupil, with latest date and ID as tiebreaker',()=>{
 const clause=Enrollment.effectiveEnrollmentCondition('e');
 assert.match(clause,/x.student_id=e.student_id/);
 assert.match(clause,/ORDER BY x.start_date DESC,x.id DESC LIMIT 1/);
 assert.doesNotMatch(clause,/x.classroom_id=e.classroom_id/);
 assert.throws(()=>Enrollment.effectiveEnrollmentCondition('e; DROP TABLE students'),/invalid_enrollment_alias/);
});
test('historical overview, daily/period reads, and original dated roster agree on exactly one room per student', {skip:!DatabaseSync},async()=>{
 const f=fixture();
 try{
  const o=await O.attendanceOverview(f.db,admin,f.day);
  const first=o.items.find(x=>x.id===1),second=o.items.find(x=>x.id===2);
  assert.deepEqual({total:first.total,checked:first.checked,present:first.present,absent:first.absent,late:first.late},
   {total:1,checked:1,present:1,absent:0,late:0});
  assert.deepEqual({total:second.total,checked:second.checked,present:second.present,absent:second.absent,late:second.late},
   {total:2,checked:2,present:0,absent:1,late:1});
  const room1=await S.dailyRead(f.db,admin,1,f.day);
  const room2=await S.dailyRead(f.db,admin,2,f.day);
  assert.deepEqual(room1.map(x=>x.student_id),[11]);
  assert.deepEqual(room2.map(x=>x.student_id),[10,12]);
  const period=await S.periodRead(f.db,admin,5,f.day);
  assert.deepEqual(period.map(x=>x.student_id),[11]);
  assert.deepEqual(period.map(x=>Number(x.truancy_active)),[0]);
  const older=await History.historicalRoster(f.db,admin,1,f.day);
  const newer=await History.historicalRoster(f.db,admin,2,f.day);
  assert.deepEqual(older.items.map(x=>x.id),[11]);
  assert.deepEqual(newer.items.map(x=>x.id),[10,12]);
  assert.equal(first.total+second.total,3);
  assert.ok(f.statements.every(x=>/^\s*SELECT\b/i.test(x.query)));
 }finally{f.close()}
});
test('old-room backdated daily save cannot overwrite transferred pupil attendance even when overlap remains', {skip:!DatabaseSync},async()=>{
 const f=fixture();
 try{
  await assert.rejects(()=>S.dailyWrite(f.pool,admin,{
   classroom_id:1,school_date:f.day,
   entries:[{student_id:10,status:'present'}]
  }),{status:403,code:'student_not_in_room'});
  assert.equal(f.statements.some(x=>/INSERT INTO daily_attendance/.test(x.query)),false);
  const existing=f.db;
  const attendance=await existing.execute('SELECT status FROM daily_attendance WHERE student_id=?',[10]);
  assert.equal(attendance[0][0].status,'absent');
  assert.ok(f.statements.some(x=>x.query.includes('ORDER BY x.start_date DESC,x.id DESC LIMIT 1')));
 }finally{f.close()}
});
test('full period roster check uses canonical enrolled room and rejects extra pupil before any write', {skip:!DatabaseSync},async()=>{
 const f=fixture();
 try{
  await assert.rejects(()=>S.periodWrite(f.pool,admin,{
   timetable_id:5,school_date:f.day,
   entries:[{student_id:10,status:'present'},{student_id:11,status:'present'}]
  },{requireCompleteRoster:true,requiredRoomId:1}),
  {status:409,code:'stale_lab_period_roster'});
  assert.equal(f.statements.some(x=>/INSERT INTO period_attendance/.test(x.query)),false);
  assert.ok(f.statements.some(x=>/SELECT e.student_id AS id FROM student_enrollments e/.test(x.query)&&
   /ORDER BY x.start_date DESC,x.id DESC LIMIT 1/.test(x.query)));
 }finally{f.close()}
});
