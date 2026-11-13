'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),S=require('../src/service.cjs');
const Summary=require('../src/rd-care-semester-overview.cjs');
const student={id:21,role:'student'};
function rig({allow=true,values=null}={}){
 const old={clock:C.bkkNow,rows:D.rows,allowed:S.studentAllowed},sql=[];
 C.bkkNow=()=>({day:'2026-11-13'});
 S.studentAllowed=async(_db,u,sid)=>allow&&u.id===21&&sid==='99';
 D.rows=async(_db,q,args)=>{
  sql.push({q,args});
  if(q.includes('FROM app_settings')){
   const opts=values||{
    school_academic_year:'2569',school_semester:'2',
    school_semester_start_date:'2026-11-01',school_semester_end_date:'2027-03-31',
    school_semester_history_json:JSON.stringify([{academic_year:2569,semester:1,start:'2026-05-01',end:'2026-09-30'}])
   };
   return Object.entries(opts).map(([setting_key,setting_value])=>({setting_key,setting_value}));
  }
  if(q.includes('FROM daily_attendance')&&q.includes('GROUP BY'))return [{status:'present',total:10},{status:'late',total:2}];
  if(q.includes('FROM daily_attendance')&&q.includes('LIMIT 5'))return [{school_date:'2026-11-13',status:'late'}];
  if(q.includes('FROM period_attendance'))return [{total:43}];
  if(q.includes('FROM behavior_incidents bi WHERE'))return [{total:4,truancy:2,warnings:1}];
  if(q.includes('FROM score_entries se'))return [{score_type:'conduct',amount:12},{score_type:'adjustment',amount:3},{score_type:'merit',amount:7}];
  throw Error('Unexpected summary SQL: '+q);
 };
 return {sql,restore(){C.bkkNow=old.clock;D.rows=old.rows;S.studentAllowed=old.allowed}};
}
test('student dashboard defaults to current semester from opening date through today',async()=>{
 const r=rig();
 try{
  const data=await Summary.summary({},student,99,'current');
  assert.equal(data.available,true);
  assert.equal(data.scope,'current');
  assert.deepEqual([data.period.start,data.period.effective_end],['2026-11-01','2026-11-13']);
  assert.equal(data.daily.total,12);
  assert.equal(data.daily.late,2);
  assert.equal(data.period_records,43);
  assert.equal(data.incidents.truancy,2);
  assert.equal(data.scores.behavior_remaining,9);
  assert.equal(data.scores.good_total,7);
  assert.deepEqual(data.options.map(x=>x.value),['current','2569-1','all']);
  for(const item of r.sql.slice(1))assert.deepEqual(item.args,[99,'2026-11-01','2026-11-13']);
  assert.ok(r.sql.every(x=>!/\b(INSERT|DELETE|UPDATE)\b/i.test(x.q)));
 }finally{r.restore()}
});
test('previous semester uses its registered exact dates and all semesters has no date truncation',async()=>{
 const r=rig();
 try{
  const previous=await Summary.summary({},student,99,'2569-1');
  assert.deepEqual([previous.period.start,previous.period.effective_end],['2026-05-01','2026-09-30']);
  assert.ok(r.sql.slice(1).every(q=>q.args[1]==='2026-05-01'&&q.args[2]==='2026-09-30'));
  r.sql.length=0;
  const all=await Summary.summary({},student,99,'all');
  assert.equal(all.available,true);
  assert.equal(all.period,null);
  assert.ok(r.sql.slice(1).every(q=>q.args.length===1));
 }finally{r.restore()}
});
test('permissions and malformed scope reject before reading any pupil data',async()=>{
 const r=rig({allow:false});
 try{
  await assert.rejects(()=>Summary.summary({},student,99,'all'),{code:'student_link_required'});
  await assert.rejects(()=>Summary.summary({},{id:9,role:'guardian'},99,'all'),{code:'forbidden'});
  assert.equal(r.sql.length,0);
 }finally{r.restore()}
});
test('missing semester dates do not silently show only today or fake zero',async()=>{
 const r=rig({values:{school_academic_year:'2569',school_semester:'2'}});
 try{
  const current=await Summary.summary({},student,99,'current');
  assert.equal(current.available,false);
  assert.equal(current.reason,'semester_dates_not_configured');
  assert.equal(r.sql.length,1);
  assert.deepEqual(current.options.map(x=>x.value),['current','all']);
 }finally{r.restore()}
});
test('registered periods forbid duplicate years, dates and overlaps',()=>{
 const a={academic_year:2569,semester:1,start:'2026-05-01',end:'2026-09-30'};
 assert.deepEqual(Summary.validateHistory([a]),[a]);
 assert.throws(()=>Summary.validateHistory([a,a]),{code:'semester_history_overlap'});
 assert.throws(()=>Summary.validateHistory([a,{academic_year:2568,semester:2,start:'2026-09-01',end:'2026-11-30'}]),{code:'semester_history_overlap'});
 assert.throws(()=>Summary.validateHistory([a],{academic_year:2569,semester:2,start:'2026-08-01',end:'2027-01-01'}),{code:'semester_history_overlap'});
});
test('historical period editor preserves current school settings and compiles',()=>{
 const original=fs.readFileSync(path.join(__dirname,'../legacy-original-web/school-settings.js'),'utf8');
 const patch=require('../src/rd-care-semester-admin-ui.cjs').patch;
 const served=patch(original);
 assert.match(served,/RD_CARE_SEMESTER_ADMIN_UI_V1/);
 assert.match(served,/rdSemesterHistoryForm/);
 assert.match(served,/api\/admin\/semester-history/);
 assert.equal(patch(served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 const server=fs.readFileSync(path.join(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/api\/portal\/semester-summary/);
 assert.match(server,/api\/legacy-preview\/admin\/semester-history/);
 const compat=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(compat,/portal\/semester-summary/);
 assert.match(compat,/admin\/semester-history/);
});
