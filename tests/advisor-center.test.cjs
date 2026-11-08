'use strict';
const t=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs'),path=require('node:path');
const old=Module._load;Module._load=function(r,p,m){if(r==='mysql2/promise')return {createPool(){throw Error('offline_only')}};return old.apply(this,arguments)};
const A=require('../src/advisor-center.cjs');Module._load=old;
const teacher={id:7,role:'teacher'},affairs={id:8,role:'affairs'},admin={id:1,role:'admin'};
const sample={id:8,student_no:'SYNTH1',full_name:'คนจำลอง',subject:'คณิตศาสตร์'};
const stub=(handler)=>{const calls=[];return {calls,execute:async(sql,args)=>{calls.push({sql,args});return [await handler(sql,args)]}}};
t('student and guardian cannot open advisor work queue (even if room is supplied)',async()=>{
 const db=stub(()=>{throw Error('no database work allowed')});
 for(const role of ['student','guardian'])await assert.rejects(()=>A.periodCases(db,{id:1,role},{date:'2026-11-03',classroom_id:1}),/forbidden/);
 assert.equal(db.calls.length,0);
});
t('teacher querying unassigned room gets 403 before any student rows are read',async()=>{
 const db=stub(()=>[]);await assert.rejects(()=>A.periodCases(db,teacher,{date:'2026-11-03',classroom_id:'9'}),/advisor_room_required/);
 assert.equal(db.calls.length,1);assert.match(db.calls[0].sql,/classroom_advisors/);assert.deepEqual(db.calls[0].args,['9','7']);
});
t('teacher is restricted to advisor room on both COUNT and SELECT (even when room omitted)',async()=>{
 const db=stub((sql)=>sql.includes('COUNT(*)')?[{total:1}]:[sample]);const x=await A.periodCases(db,teacher,{date:'2026-11-03'});
 assert.equal(x.scope,'advisor_rooms');assert.equal(x.items.length,1);
 for(const entry of db.calls){assert.match(entry.sql,/EXISTS \(SELECT 1 FROM classroom_advisors ca/);assert.equal(entry.args[entry.args.length-(entry.sql.includes('LIMIT')?3:1)],'7')}
});
t('admin/affairs may read schoolwide; reports exclude known daily absences and only period absences',async()=>{
 const db=stub(sql=>sql.includes('COUNT(*)')?[{total:0}]:[]);
 for(const u of [admin,affairs]){const x=await A.periodCases(db,u,{date:'2026-11-03',classroom_id:'2'});assert.equal(x.scope,'school')}
 for(const e of db.calls){assert.match(e.sql,/p.status='absent'/);assert.match(e.sql,/d.status<>'absent'/);assert.doesNotMatch(e.sql,/classroom_advisors ca/);assert.equal(e.args[1],'2')}
});
t('invalid date and pagination are rejected before querying',async()=>{
 const db=stub(()=>{throw Error('no database work allowed')});
 await assert.rejects(()=>A.periodCases(db,teacher,{date:'2026-13-03'}),/invalid_date/);
 await assert.rejects(()=>A.periodCases(db,teacher,{date:'2026-11-03',page_size:101}),/invalid_pagination/);
 await assert.rejects(()=>A.periodCases(db,teacher,{date:'2026-11-03',classroom_id:'3;DELETE'}),/invalid_id/);
 assert.equal(db.calls.length,0);
});
t('SQL text uses placeholders and page limits, not injected room or student input',async()=>{
 const db=stub(sql=>sql.includes('COUNT(*)')?[{total:1}]:[sample]);
 const x=await A.periodCases(db,teacher,{date:'2026-11-03',classroom_id:'2',page:2,page_size:20});
 assert.equal(x.page,2);assert.equal(x.page_size,20);assert.equal(x.total,1);
 assert.equal(db.calls.length,3);assert.match(db.calls[2].sql,/LIMIT \? OFFSET \?/);assert.deepEqual(db.calls[2].args,['2026-11-03','2','7',20,20]);
});
t('period cases use classroom enrollment on attendance date rather than the current student room',async()=>{
 const db=stub(sql=>sql.includes('COUNT(*)')?[{total:1}]:[sample]);
 const out=await A.periodCases(db,admin,{date:'2026-11-03'});
 assert.equal(out.total,1);
 for(const call of db.calls){
  assert.match(call.sql,/JOIN classrooms c ON c.id=t.classroom_id/);
  assert.match(call.sql,/JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id/);
  assert.match(call.sql,/e.start_date<=p.school_date/);
  assert.match(call.sql,/e.end_date>p.school_date/);
  assert.doesNotMatch(call.sql,/JOIN classrooms c ON c.id=s.classroom_id/);
 }
});
t('feature UI is reachable through existing public path and does not perform writes',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../public/advisor-center.js'),'utf8');
 assert.match(server,/\/api\/advisor\/period-cases/);assert.match(server,/\/advisor-center\.js/);
 assert.match(html,/advisor-center\.js\?v=phase2review20261103/);
 assert.match(app,/case 'advisorReview'/);assert.match(app,/advisor:filter/);
 assert.doesNotMatch(ui,/\b(?:POST|DELETE|UPDATE|INSERT|localStorage|sessionStorage)\b/);
});
