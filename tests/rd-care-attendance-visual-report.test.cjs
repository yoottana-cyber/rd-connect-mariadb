'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-visual-report.cjs'),'utf8');
function fixture(){
 const queries=[];
 const C={bkkNow:()=>({day:'2026-11-15'}),
  err:(status,code)=>Object.assign(new Error(code),{status,code})};
 const D={
  one:async(db,sql,args)=>{queries.push({sql,args});
   if(sql.includes('FROM classrooms WHERE id=?'))return Number(args[0])===7?
    {id:7,grade:1,room:1,label:'ม.1/1'}:null;
   throw Error('unknown single query '+sql);
  },
  rows:async(db,sql,args)=>{queries.push({sql,args});
   if(sql.includes('FROM classrooms WHERE active=1'))return [
    {id:7,grade:1,room:1,label:'ม.1/1'},{id:8,grade:2,room:1,label:'ม.2/1'}];
   if(sql.includes('FROM student_enrollments e')&&sql.includes('d.status AS attendance_status'))
    return [{grade:1,classroom_label:'ม.1/1',student_id:1,attendance_status:'present'},
     {grade:1,classroom_label:'ม.1/1',student_id:2,attendance_status:null},
     {grade:1,classroom_label:'ม.1/1',student_id:3,attendance_status:'late'},
     {grade:2,classroom_label:'ม.2/1',student_id:4,attendance_status:'absent'},
     {grade:2,classroom_label:'ม.2/1',student_id:5,attendance_status:'leave'}];
   if(sql.includes('FROM student_enrollments e')&&sql.includes('e.start_date,e.end_date'))
    return [{student_id:1,student_no:'EX00001',full_name:'นักเรียน ก',roll_no:1,
      start_date:'2026-11-01',end_date:'2026-11-04'},
     {student_id:2,student_no:'EX00002',full_name:'นักเรียน ข',roll_no:2,
      start_date:'2026-11-01',end_date:null}];
   if(sql.includes('FROM daily_attendance WHERE school_date BETWEEN'))
    return [{student_id:1,school_date:'2026-11-02',status:'present'},
     {student_id:1,school_date:'2026-11-04',status:'absent'},
     {student_id:2,school_date:'2026-11-03',status:'late'}];
   throw Error('unknown rows query '+sql);
  }
 };
 const S={deny:(roles,u)=>{if(!roles.includes(u?.role))throw C.err(403,'forbidden')}};
 const m={exports:{}};
 new Function('require','module','exports',src)(
  name=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S})[name]||
   (()=>{throw Error('unknown import '+name)})(),m,m.exports);
 return {service:m.exports,queries,db:{}};
}
test('daily grade summary distinguishes unchecked from absence and uses date-effective enrollment',async()=>{
 const h=fixture();
 const r=await h.service.daily(h.db,{role:'teacher',id:8},'2026-11-07');
 assert.equal(r.read_only,true);
 assert.equal(r.total.enrolled,5);
 assert.equal(r.total.checked,4);
 assert.equal(r.total.unchecked,1);
 assert.equal(r.total.absent,1);
 assert.equal(r.total.present,1);
 assert.equal(r.total.present_percent,20);
 assert.equal(r.total.coverage_percent,80);
 assert.deepEqual(r.grades.map(g=>g.grade),[1,2]);
 assert.equal(r.grades[0].classroom_count,1);
 assert.equal(r.grades[0].completed_rooms,0,'unrecorded pupil means room is incomplete');
 assert.equal(r.total.classroom_count,2);
 assert.equal(r.total.completed_rooms,1);
 assert.match(h.queries.find(q=>q.sql.includes('attendance_status')).sql,/student_enrollments/);
 assert.ok(h.queries.every(q=>q.sql.startsWith('SELECT ')));
});
test('monthly table handles a student leaving the room: no attendance cells after transfer',async()=>{
 const h=fixture();
 const r=await h.service.monthly(h.db,{role:'teacher',id:8},7,2026,11);
 assert.equal(r.period.days,30);
 assert.equal(r.classroom.label,'ม.1/1');
 assert.equal(r.items.length,2);
 assert.equal(r.items[0].days[1],'present');
 assert.equal(r.items[0].days[3],'not_enrolled',
  'recorded absence after exit must NOT be falsely shown under old classroom');
 assert.equal(r.items[0].counts.absent,0);
 assert.equal(r.items[0].counts.checked,1);
 assert.equal(r.items[0].days[15],'not_enrolled');
 assert.equal(r.items[1].days[2],'late');
 assert.equal(r.items[1].days[15],'future');
 assert.equal(r.totals.present,1);
 assert.equal(r.totals.late,1);
 assert.ok(h.queries.every(q=>q.sql.startsWith('SELECT ')));
});
test('future/invalid dates and guardian access are denied before reading sensitive data',async()=>{
 const h=fixture();
 for(const value of ['2026-11-31','2026-12-01','2026-11-1','2026-99-99'])
  await assert.rejects(()=>h.service.daily(h.db,{role:'teacher'},value));
 await assert.rejects(()=>h.service.monthly(h.db,{role:'teacher'},7,2026,13),/report_invalid_month/);
 await assert.rejects(()=>h.service.monthly(h.db,{role:'student'},7,2026,11),/forbidden/);
 await assert.rejects(()=>h.service.classrooms(h.db,{role:'guardian'}),/forbidden/);
 assert.equal((await h.service.classrooms(h.db,{role:'admin'})).items.length,2);
 assert.ok(!h.queries.some(q=>/\b(UPDATE|INSERT|DELETE)\b/.test(q.sql)));
});
test('report bridge and native menu expose only GET read endpoints and styled printable report',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const shim=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const preview=fs.readFileSync(path.join(__dirname,'../src/legacy-preview.cjs'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-visual-addon.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-showcase.css'),'utf8');
 for(const route of ['classrooms','daily','monthly']){
  assert.match(server,new RegExp("attendance-report/"+route));
  assert.match(shim,new RegExp("attendance-report/"+route));
 }
 assert.match(preview,/attendance-report-addon\.js/);
 assert.match(preview,/attendance-report\.css/);
 assert.match(preview,/attendanceReports/);
 assert.match(ui,/RDAttendanceReports=Object\.freeze/);
 assert.match(ui,/ห้องบันทึกครบ/);
 assert.match(ui,/win\.print\(\)/);
 const printCss=fs.readFileSync(path.join(__dirname,'../src/rd-care-attendance-print.css'),'utf8');
 assert.match(printCss,/@page rd-monthly \{size:A3 landscape/);
 assert.match(printCss,/@page rd-daily \{size:A4 portrait/);
 assert.match(preview,/attendance-report-addon\.js\?rd_visual=20261115_print_v2/);
 assert.match(preview,/attendance-print\.css/);
 assert.match(ui,/attendance-print\.css/);
 assert.doesNotMatch(ui,/<style>|style="width:/);
 assert.match(ui,/report-signatures/);
 assert.match(ui,/print-legend/);
 assert.match(css,/rd-ar-month-table/);
 assert.match(css,/rd-ar-summary/);
 assert.doesNotMatch(src,/\b(db\.execute|D\.tx|INSERT INTO|UPDATE students|DELETE FROM)\b/);
});
