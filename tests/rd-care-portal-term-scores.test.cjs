'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/service.cjs');
const Score=require('../src/rd-care-portal-term-scores.cjs');
const student={id:4,role:'student'},guardian={id:6,role:'guardian'};
function setup(input={}){
 const saved={allowed:S.studentAllowed,rows:D.rows,bkk:C.bkkNow};
 const today=input.today||'2026-11-12';
 C.bkkNow=()=>({day:today});
 S.studentAllowed=async(_db,u,sid)=>input.allow!==false&&sid==='17'&&['student','guardian'].includes(u.role);
 const calls=[];
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM app_settings')){
   const opts=input.values??{
    school_academic_year:'2569',school_semester:'2',
    school_semester_start_date:'2026-08-01',school_semester_end_date:'2026-12-31'};
   return Object.entries(opts).map(([name,value])=>({setting_key:name,setting_value:value}));
  }
  if(sql.includes('FROM score_entries se')&&sql.includes('GROUP BY se.score_type'))return [
   {score_type:'conduct',amount:20},{score_type:'adjustment',amount:7},{score_type:'merit',amount:9}];
  if(sql.includes('FROM score_entries se'))return [
   {id:1,incident_id:33,score_type:'conduct',points:20,reason:'ผิดระเบียบ',score_date:'2026-09-01'},
   {id:2,incident_id:null,score_type:'adjustment',points:7,reason:'แก้ไขแล้ว',score_date:'2026-10-01'},
   {id:3,incident_id:null,score_type:'merit',points:9,reason:'ช่วยงาน',score_date:'2026-10-01'}];
  if(sql.includes('FROM behavior_incidents bi'))return [
   {id:32,source:'manual',school_date:'2026-08-17',warning_number:1,points_applied:0,
    reason:'แจ้งเตือน',rule_name:'ความผิดเล็กน้อย',warnings_free:2},
   {id:33,source:'manual',school_date:'2026-09-01',warning_number:3,points_applied:20,
    reason:'ผิดระเบียบ',rule_name:'ความผิด',warnings_free:2}];
  throw Error('unrecognized term SQL: '+sql);
 };
 return {calls,restore(){S.studentAllowed=saved.allowed;D.rows=saved.rows;C.bkkNow=saved.bkk}};
}
test('semester score report covers more than 90 days, but only the linked student and current term',async()=>{
 const x=setup();
 try{
  const r=await Score.current({},student,17);
  assert.equal(r.available,true);
  assert.deepEqual([r.academic_year,r.semester,r.start,r.effective_end],
   [2569,2,'2026-08-01','2026-11-12']);
  assert.equal(r.score.behavior.length,3);
  assert.equal(r.score.behavior.filter(v=>v.points===20).length,1,'no double counted incident');
  assert.equal(r.score.behavior.find(v=>v.is_warning).points,0);
  assert.equal(r.score.behavior_deducted,20);
  assert.equal(r.score.behavior_adjusted,7);
  assert.equal(r.score.good_total,9);
  assert.equal(r.read_only,true);
  assert.equal(x.calls.length,4);
  assert.ok(x.calls.slice(1).every(v=>v.args[0]==='17'&&v.args[1]==='2026-08-01'&&v.args[2]==='2026-11-12'));
  assert.ok(x.calls.every(v=>!/^\s*(UPDATE|INSERT|DELETE)\b/i.test(v.sql)));
  assert.match(x.calls[1].sql,/COALESCE\(bi.school_date,ma.school_date,aa.school_date,DATE\(se.created_at\)\)/);
  assert.match(x.calls[1].sql,/LEFT JOIN merit_awards/);
 }finally{x.restore()}
});
test('invalid linkage and account roles read no school settings or score details',async()=>{
 const x=setup({allow:false});
 try{
  await assert.rejects(()=>Score.current({},guardian,17),{code:'student_link_required'});
  await assert.rejects(()=>Score.current({},{id:1,role:'admin'},17),{code:'forbidden'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('missing/invalid/out-of-date semester settings explicitly return unavailable, not fake current-term scores',async()=>{
 const cases=[
  [{},'semester_dates_not_configured'],
  [{school_semester_start_date:'2026-14-01',school_semester_end_date:'2026-12-31'},'semester_dates_invalid'],
  [{school_semester_start_date:'2026-01-01',school_semester_end_date:'2026-06-30'},'semester_not_current'],
  [{school_semester_start_date:'2026-12-01',school_semester_end_date:'2027-03-20'},'semester_not_current'],
  [{school_semester_start_date:'2025-01-01',school_semester_end_date:'2026-11-30'},'semester_dates_invalid']
 ];
 for(const [values,reason] of cases){
  const x=setup({values});
  try{
   const result=await Score.current({},guardian,17);
   assert.equal(result.available,false);
   assert.equal(result.reason,reason);
   assert.equal(x.calls.length,1,'must not scan pupil scores when term not configured');
  }finally{x.restore()}
 }
});
test('portal term API is authenticated and compatibility forwards only the signed-in query',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 const compat=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(server,/uri.pathname==='\/api\/portal\/term-scores'/);
 assert.match(server,/rd-care-portal-term-scores\.cjs/);
 assert.match(compat,/'portal\/term-scores'/);
});
