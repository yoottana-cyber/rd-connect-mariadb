'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Dashboard=require('../src/rd-care-student-dashboard-v3.cjs');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/service.cjs');
const current={academic_year:2569,semester:2,start:'2026-11-01',end:'2027-03-31'};
const history=[{academic_year:2569,semester:1,start:'2026-05-01',end:'2026-09-30'},
 {academic_year:2568,semester:2,start:'2025-11-01',end:'2026-03-31'},
 {academic_year:2568,semester:1,start:'2025-05-01',end:'2025-09-30'}];
const catalog={current,history,now:'2026-11-13'};
test('current term is default from school opening date to today',()=>{
 const p=Dashboard.queryPlan(catalog,{});
 assert.equal(p.scope,'current');
 assert.deepEqual(p.intervals,[{start:'2026-11-01',end:'2026-11-13'}]);
});
test('chosen term and academic year use only configured term intervals',()=>{
 const a=Dashboard.queryPlan(catalog,{scope:'semester',academic_year:2568,semester:1});
 assert.deepEqual(a.intervals,[{start:'2025-05-01',end:'2025-09-30'}]);
 const y=Dashboard.queryPlan(catalog,{scope:'academic_year',academic_year:2569});
 assert.deepEqual(y.intervals,[{start:'2026-05-01',end:'2026-09-30'},{start:'2026-11-01',end:'2026-11-13'}]);
 assert.equal(y.partial,false);
 const sql=Dashboard.sqlRange('d.school_date',y);
 assert.deepEqual(sql.args,['2026-05-01','2026-09-30','2026-11-01','2026-11-13']);
 assert.ok(sql.sql.includes(' OR '));
});
test('all years and custom range work without a 90-day total cap',()=>{
 const all=Dashboard.queryPlan(catalog,{scope:'all'});
 assert.equal(all.available,true);assert.equal(all.from,null);
 assert.equal(all.to,'2026-11-13');
 const custom=Dashboard.queryPlan(catalog,{scope:'academic_year',academic_year:2569,
  range_mode:'custom',from:'2026-08-15',to:'2026-11-03'});
 assert.deepEqual(custom.intervals,[{start:'2026-08-15',end:'2026-09-30'},{start:'2026-11-01',end:'2026-11-03'}]);
 assert.throws(()=>Dashboard.queryPlan(catalog,{scope:'all',range_mode:'custom',
  from:'2026-11-01',to:'2027-01-01'}),{code:'invalid_dashboard_date_range'});
 const gap=Dashboard.queryPlan(catalog,{scope:'academic_year',academic_year:2569,
  range_mode:'custom',from:'2026-10-01',to:'2026-10-31'});
 assert.equal(gap.available,false);
});
test('missing historical terms are never silently guessed',()=>{
 const c={current,history:[history[2]],now:'2026-11-13'};
 const p=Dashboard.queryPlan(c,{scope:'academic_year',academic_year:2569});
 assert.equal(p.partial,true);assert.equal(p.intervals.length,1);
 const missing=Dashboard.queryPlan(c,{scope:'semester',academic_year:2569,semester:1});
 assert.equal(missing.available,false);assert.equal(missing.reason,'semester_not_registered');
});
test('summary SQL is authorized, scoped and correctly aggregated',async()=>{
 const oldNow=C.bkkNow,oldRows=D.rows,oldAllowed=S.studentAllowed,queries=[];
 C.bkkNow=()=>({day:'2026-11-13'});
 S.studentAllowed=async(_db,u,sid)=>u.id===21&&sid==='99';
 D.rows=async(_db,q,args=[])=>{
  queries.push({q,args});
  if(q.includes('FROM app_settings'))return Object.entries({
   school_academic_year:'2569',school_semester:'2',
   school_semester_start_date:'2026-11-01',school_semester_end_date:'2027-03-31',
   school_semester_history_2569_1:'2026-05-01|2026-09-30'
  }).map(([setting_key,setting_value])=>({setting_key,setting_value}));
  if(q.includes('FROM daily_attendance')&&q.includes('GROUP BY'))return [{status:'present',total:7},{status:'late',total:2}];
  if(q.includes('FROM daily_attendance')&&q.includes('LIMIT 5'))return [{school_date:'2026-11-13',status:'late'}];
  if(q.includes('FROM period_attendance'))return [{total:60}];
  if(q.includes('FROM behavior_incidents bi WHERE'))return [{total:4,truancy:1,warnings:3}];
  if(q.includes('FROM score_entries se'))return [{score_type:'conduct',amount:10},{score_type:'adjustment',amount:4},{score_type:'merit',amount:6}];
  throw Error('unexpected SQL '+q);
 };
 try{
  const result=await Dashboard.summary({}, {id:21,role:'student'},99,{scope:'academic_year',academic_year:2569});
  assert.equal(result.daily.total,9);assert.equal(result.daily.late,2);
  assert.equal(result.period_records,60);assert.equal(result.incidents.truancy,1);
  assert.equal(result.scores.behavior_remaining,6);assert.equal(result.scores.good_total,6);
  assert.deepEqual(result.options.academic_years,[2569]);
  assert.equal(queries.length,6);
  assert.ok(queries.slice(1).every(x=>x.args.length===5&&x.args[0]==='99'));
  assert.ok(queries.every(x=>!/INSERT|DELETE|UPDATE/.test(x.q)));
  queries.length=0;
  await assert.rejects(()=>Dashboard.summary({}, {id:21,role:'student'},100,{scope:'all'}),{code:'student_link_required'});
  await assert.rejects(()=>Dashboard.scopes({}, {id:2,role:'teacher'},99),{code:'forbidden'});
  assert.equal(queries.length,0);
 }finally{C.bkkNow=oldNow;D.rows=oldRows;S.studentAllowed=oldAllowed}
});
test('new V3 server and bridge routes are present and CSS is role-scoped',()=>{
 const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
 assert.ok(read('src/server.cjs').includes('/api/portal/student-dashboard/summary'));
 assert.ok(read('src/server.cjs').includes('/api/portal/student-dashboard/scopes'));
 assert.ok(read('src/legacy-compat-preview.js').includes('portal/student-dashboard/summary'));
 const ui=require('../src/rd-care-student-dashboard-v3-ui.cjs');
 const styled=ui.patchCss(read('legacy-original-web/portal-mobile.css'));
 assert.ok(styled.includes('RD_CARE_STUDENT_DASHBOARD_V3_CSS'));
 assert.ok(styled.includes('[data-role="student"]'));
 assert.equal(ui.patchCss(styled),styled);
});
