'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/service.cjs');
const teacher={id:7,role:'teacher'},admin={id:1,role:'admin'},
 affairs={id:3,role:'affairs'},student={id:9,role:'student'};
function fixture(){
 const calls=[];
 const db={async execute(sql,args=[]){
  calls.push({sql,args});
  if(sql.includes('FROM classroom_advisors WHERE')){
   return [String(args[0])==='10'?[{ok:1}]:[]];
  }
  if(sql.includes('FROM timetables WHERE')){
   return [String(args[0])==='20'?[{ok:1}]:[]];
  }
  if(sql.includes('FROM students WHERE classroom_id=?')){
   return [[{id:110,student_no:'00110',full_name:'Test Student',
    roll_no:1,classroom_id:Number(args[0])}]];
  }
  if(sql.includes('SELECT id FROM students WHERE id=? AND active=1')){
   return [[{id:Number(args[0])}]];
  }
  if(sql.includes('FROM classrooms'))return [[]];
  throw Error('unexpected_sql: '+sql);
 }};
 return {db,calls};
}
test('teacher classroom list includes only adviser or active timetable assignments',async()=>{
 const {db,calls}=fixture();
 await S.rooms(db,teacher);
 assert.equal(calls.length,1);
 assert.match(calls[0].sql,/LEFT JOIN classroom_advisors a/);
 assert.match(calls[0].sql,/LEFT JOIN timetables t/);
 assert.match(calls[0].sql,/t\.active=1/);
 assert.match(calls[0].sql,/a\.teacher_id IS NOT NULL OR t\.id IS NOT NULL/);
 assert.deepEqual(calls[0].args,[7,7]);
});
test('admin and Student Affairs retain schoolwide classroom catalog',async()=>{
 const {db,calls}=fixture();
 await S.rooms(db,admin);await S.rooms(db,affairs);
 assert.equal(calls.length,2);
 for(const call of calls){
  assert.match(call.sql,/FROM classrooms WHERE active=1/);
  assert.deepEqual(call.args,[]);
 }
});
test('teacher roster rejects an unrelated classroom before querying students',async()=>{
 const {db,calls}=fixture();
 await assert.rejects(()=>S.students(db,teacher,30),{status:403,code:'not_assigned'});
 assert.equal(calls.filter(c=>c.sql.includes('FROM students WHERE classroom_id=?')).length,0);
 assert.equal(calls.filter(c=>c.sql.includes('FROM classroom_advisors WHERE')).length,1);
 assert.equal(calls.filter(c=>c.sql.includes('FROM timetables WHERE')).length,1);
});
test('teacher roster allows advisory or taught rooms, including timetable-only grants',async()=>{
 const {db,calls}=fixture();
 const advised=await S.students(db,teacher,10);
 const taught=await S.students(db,teacher,20);
 assert.equal(advised[0].classroom_id,10);
 assert.equal(taught[0].classroom_id,20);
 assert.deepEqual(calls.filter(c=>c.sql.includes('FROM students WHERE classroom_id=?')).map(c=>c.args),[['10'],['20']]);
});
test('schoolwide roster stays available to admin and affairs; portal roles cannot read it',async()=>{
 const {db,calls}=fixture();
 const a=await S.students(db,admin,30),f=await S.students(db,affairs,30);
 assert.equal(a.length,1);assert.equal(f.length,1);
 assert.equal(calls.filter(c=>c.sql.includes('FROM classroom_advisors WHERE')).length,0);
 await assert.rejects(()=>S.students(db,student,30),{status:403,code:'forbidden'});
 assert.equal(calls.filter(c=>c.sql.includes('FROM students WHERE classroom_id=?')).length,2);
});
test('score eligibility remains independent of attendance-room assignments',async()=>{
 const {db,calls}=fixture();
 assert.equal(await S.scoreStudentAllowed(db,teacher,110),true);
 assert.deepEqual(calls[0].args,['110']);
 assert.match(calls[0].sql,/FROM students WHERE id=\? AND active=1/);
});

test('schoolwide score roster is separate from teacher attendance access',async()=>{
 const {db,calls}=fixture();
 const selected=await S.scoreRoster(db,teacher,30);
 assert.equal(selected.length,1);
 assert.equal(selected[0].classroom_id,30);
 assert.deepEqual(calls.map(c=>c.args),[['30']]);
 assert.equal(calls.some(c=>c.sql.includes('FROM classroom_advisors WHERE')),false);
 await assert.rejects(()=>S.scoreRoster(db,student,30),{status:403,code:'forbidden'});
 assert.equal(calls.length,1);
});
