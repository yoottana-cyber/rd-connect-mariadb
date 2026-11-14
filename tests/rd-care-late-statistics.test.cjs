'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const load=file=>fs.readFileSync(path.join(root,file),'utf8');
const Report=require('../src/rd-care-late-statistics.cjs');
const Late=require('../src/legacy-late-qr-live.cjs');
const Ui=require('../src/rd-care-late-statistics-ui.cjs');

const err=(status,code)=>Object.assign(new Error(code),{status,code});
test('affairs can read whole school late report; teachers cannot',async()=>{
 const d=require('../src/database.cjs'),s=require('../src/service.cjs'),c=require('../src/core.cjs');
 const semester=require('../src/rd-care-semester-overview.cjs');
 const origRows=d.rows,origRooms=s.rooms,origBkk=c.bkkNow,origCatalog=semester.catalog;
 try{
  semester.catalog=async()=>({now:'2026-11-14',current_available:true,
   current:{academic_year:2569,semester:2,start:'2026-10-28',end:'2027-03-31'},history:[]});
  const queries=[];
  d.rows=async(_db,sql,params)=>{
   queries.push({sql,params});
   if(sql.includes('AS late_total'))return [{late_total:3,students_total:2,days_total:2}];
   if(sql.includes('AS date,COUNT(*)'))return [{date:'2026-11-14',count:2}];
   if(sql.includes('AS month,COUNT(*)'))return [{month:'2026-11',count:3}];
   if(sql.includes('GROUP BY e.classroom_id'))return [{classroom_id:1,classroom_label:'ม.1/1',count:3,students:2}];
   if(sql.includes('AS student_count'))return [{student_count:1}];
   if(sql.includes('GROUP BY s.id,s.student_no'))return [{student_id:7,student_no:'123',full_name:'นักเรียน ก.',count:2}];
   return [{daily_id:3,student_id:7,student_no:'123',full_name:'นักเรียน ก.',
     roll_no:5,classroom_label:'ม.1/1',school_date:'2026-11-14',
     auto_id:19,arrived_at:'08:35',daily_actor:77,student_account_id:77}];
  };
  s.rooms=async()=>[{id:1,label:'ม.1/1'}];
  c.bkkNow=()=>({day:'2026-11-14'});
  const report=await Report.overview(null,{role:'affairs',id:1},
   {from:'2026-11-01',to:'2026-11-14'});
  assert.equal(report.totals.late,3);
  assert.equal(report.items[0].source,'qr');
  assert.equal(report.items[0].can_manage,true);
  assert.equal(report.by_room[0].classroom_label,'ม.1/1');
  assert.equal(report.by_month[0].month,'2026-11');
  assert.equal(report.totals.frequent_students,1);
  assert.equal(report.min_late,3);
  assert.equal(queries.length,7);
  assert.match(queries[6].sql,/LIMIT \? OFFSET \?/);
  await assert.rejects(()=>Report.overview(null,{role:'teacher',id:2},
   {from:'2026-11-01',to:'2026-11-14'}),/forbidden/);
  await assert.rejects(()=>Report.overview(null,{role:'student',id:3},
   {from:'2026-11-01',to:'2026-11-14'}),/forbidden/);
 }finally{d.rows=origRows;s.rooms=origRooms;c.bkkNow=origBkk;semester.catalog=origCatalog}
});
test('report rejects a date range longer than one school year',()=>{
 assert.throws(()=>Report.range({from:'2024-01-01',to:'2026-11-14'},'2026-11-14'),/invalid_late_statistics_range/);
});
test('affairs correction is restricted to QR original daily status',()=>{
 const source=load('src/legacy-late-qr-live.cjs');
 assert.match(source,/async function changeTime\(pool,u,recordId,body\)/);
 assert.match(source,/S\.deny\(\['admin','affairs'\],u\)/);
 assert.match(source,/late_attendance_already_changed/);
 assert.match(source,/DATE_SUB\(CONCAT/);
 assert.match(source,/D\.log\(db,u.id,'late_qr_time_/);
});
test('report is mounted as affairs-only navigation on live UI',()=>{
 const app=Ui.patchApp(load('legacy-original-web/app.js'));
 const nav=Ui.patchNavigation(load('legacy-original-web/navigation-ui.js'));
 const late=Ui.patch(load('legacy-original-web/late-gate.js'));
 assert.match(app,/lateStatistics','สถิติการมาสาย/);
 assert.match(app,/return lateGate\.loadStatistics\(\)/);
 assert.match(nav,/pages:\['attendance'[^\n]*'lateStatistics'/);
 assert.match(late,/return \{load,destroy,loadStatistics\}/);
 for(const source of [app,nav,late]){
  const js=source.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+(?=(function|const|let|class|async))/gm,'');
  assert.doesNotThrow(()=>new Function(js));
 }
});
