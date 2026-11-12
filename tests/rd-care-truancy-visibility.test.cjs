'use strict';
// Read-only consistency between stored period absence and active truancy incidents.
// Tests verify both SQL paths without writing school data or dispatching Push.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const C=require('../src/core.cjs');
const S=require('../src/service.cjs');

function fixture(){
 const calls=[];
 const db={async execute(sql,args=[]){
  calls.push({sql,args});
  if(sql.startsWith('SELECT * FROM timetables WHERE id=? AND active=1'))
   return [[{id:55,teacher_id:7,classroom_id:3,active:1}]];
  if(sql.includes('FROM student_enrollments e JOIN students s')||
     sql.includes('FROM students s LEFT JOIN period_attendance p'))
   return [[{student_id:11,full_name:'Student A',student_no:'0011',
    roll_no:1,status:'absent',daily_status:'present',truancy_active:1}]];
  if(sql.startsWith('SELECT id,student_no,full_name,classroom_id FROM students'))
   return [[{id:11,student_no:'0011',full_name:'Student A',classroom_id:3}]];
  if(sql.includes('FROM period_attendance p JOIN timetables t'))
   return [[{school_date:C.bkkNow().day,status:'truancy',subject:'Math',period_start:3}]];
  if(sql.startsWith('SELECT'))return [[]];
  throw Error('unexpected write '+sql);
 }};
 return {db,calls};
}
const policy=sql=>{
 assert.match(sql,/p\.status='absent' AND EXISTS\s*\(/);
 assert.match(sql,/b\.student_id=p\.student_id/);
 assert.match(sql,/b\.timetable_id=p\.timetable_id/);
 assert.match(sql,/b\.school_date=p\.school_date/);
 assert.match(sql,/b\.source='truancy' AND b\.is_void=0/);
};

test('today and historical period rosters identify only active linked truancy without changing stored status',async()=>{
 const r=fixture();
 const today=C.bkkNow().day;
 const yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 for(const day of [today,yesterday]){
  const items=await S.periodRead(r.db,{id:7,role:'teacher'},'55',day);
  assert.equal(items.length,1);
  assert.equal(items[0].status,'absent','write-side enum remains backward compatible');
  assert.equal(items[0].truancy_active,1);
 }
 const sql=r.calls.filter(x=>x.sql.includes('AS truancy_active'));
 assert.equal(sql.length,2);
 sql.forEach(x=>{policy(x.sql);assert.match(x.sql,/THEN 1 ELSE 0 END AS truancy_active/)});
 assert.ok(r.calls.every(x=>x.sql.startsWith('SELECT')));
});

test('student history resolves actual truancy only when active matching incident exists',async()=>{
 const r=fixture();
 const result=await S.records(r.db,{id:1,role:'admin'},'11');
 assert.equal(result.period[0].status,'truancy');
 const query=r.calls.find(x=>x.sql.includes('FROM period_attendance p JOIN timetables t'));
 assert.ok(query);
 policy(query.sql);
 assert.match(query.sql,/THEN 'truancy' ELSE p\.status END AS status/);
 assert.deepEqual(query.args,['11']);
 assert.ok(r.calls.every(x=>x.sql.startsWith('SELECT')));
});

test('native UI distinguishes plain absence from true truancy without offering a new write status',()=>{
 const text=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 assert.match(text,/absent:'ขาด',truancy:'หนีเรียน'/);
 assert.match(text,/Number\(x\.truancy_active\)===1/);
 assert.match(text,/statusSelect\(x\.student_id,x\.status,\['present','absent','leave'\]\)/);
});
