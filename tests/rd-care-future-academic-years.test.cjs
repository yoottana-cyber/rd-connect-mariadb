'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Manager=require('../src/rd-care-semester-admin-ui.cjs');
const Dashboard=require('../src/rd-care-student-dashboard-v3.cjs');
const semesterSource=fs.readFileSync(path.join(__dirname,'../src/rd-care-semester-overview.cjs'),'utf8');
const schoolSource=fs.readFileSync(path.join(__dirname,'../legacy-original-web/school-settings.js'),'utf8');

function sandbox(){
 const settings=new Map([
  ['school_academic_year','2569'],['school_semester','2'],
  ['school_semester_start_date','2026-10-28'],['school_semester_end_date','2027-03-31']
 ]);
 const writes=[];
 const err=(status,message)=>Object.assign(new Error(message),{status});
 const core={err,bkkNow:()=>({day:'2026-11-14'})};
 const service={admin:u=>{if(u?.role!=='admin')throw err(403,'forbidden')}};
 const scores={
  validDate:value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
    !Number.isNaN(Date.parse(value+'T00:00:00Z'))&&
    new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value,
  daysBetween:(a,b)=>(Date.parse(b)-Date.parse(a))/86400000,
  configured:rows=>{
   const values=Object.fromEntries(rows.map(r=>[r.setting_key,r.setting_value]));
   return {academic_year:Number(values.school_academic_year),semester:Number(values.school_semester),reason:null};
  }
 };
 const db={execute:async(sql,args)=>{
  if(!sql.includes('app_settings'))throw Error('Unexpected SQL write');
  writes.push(sql.split(' ')[0]);
  if(sql.startsWith('DELETE'))settings.delete(args[0]);
  else settings.set(args[0],String(args[1]));
  return [{affectedRows:1}];
 }};
 const database={
  rows:async()=>[...settings].map(([setting_key,setting_value])=>({setting_key,setting_value})),
  tx:async(_p,fn)=>fn(db),
  log:async()=>{}
 };
 const req=name=>({
  './core.cjs':core,'./database.cjs':database,'./service.cjs':service,
  './rd-care-portal-term-scores.cjs':scores
 })[name];
 const mod={exports:{}};
 new Function('require','module','exports',semesterSource)(req,mod,mod.exports);
 return {api:mod.exports,db,writes,settings};
}
const newTerms=[
 {academic_year:2570,semester:1,start:'2027-05-12',end:'2027-09-30'},
 {academic_year:2570,semester:2,start:'2027-11-01',end:'2028-03-31'}
];

test('future school year with two terms saves as plans without switching current',async()=>{
 const h=sandbox(),before=(await h.api.catalog(h.db)).current;
 const saved=await h.api.adminSave(null,{role:'admin',id:1},{history:newTerms});
 assert.equal(saved.ok,true);
 assert.equal(saved.history.length,2);
 assert.deepEqual((await h.api.catalog(h.db)).current,before);
 assert.equal(h.settings.get('school_semester_history_2570_1'),'2027-05-12|2027-09-30');
 assert.equal(h.settings.get('school_semester_history_2570_2'),'2027-11-01|2028-03-31');
 await assert.rejects(
  ()=>h.api.adminActivate(null,{role:'admin',id:1},{academic_year:2570,semester:1}),
  /semester_not_started/);
 assert.deepEqual((await h.api.catalog(h.db)).current,before);
});
test('planned school terms must not overlap other terms',async()=>{
 const h=sandbox();
 await assert.rejects(()=>h.api.adminSave(null,{role:'admin',id:1},
  {history:[{academic_year:2570,semester:1,start:'2027-03-15',end:'2027-07-01'}]}),
  /semester_history_overlap/);
 assert.equal(h.writes.length,0);
});
test('non-admin cannot create future academic year',async()=>{
 const h=sandbox();
 await assert.rejects(()=>h.api.adminSave(null,{role:'guardian',id:2},
  {history:newTerms}),/forbidden/);
 assert.equal(h.writes.length,0);
});
test('regular and fallback admin editor show planned status and block premature activation',()=>{
 const normal=Manager.patch(schoolSource);
 const variant=Manager.patch(schoolSource.replace(
  ' let current=null,history=[],busy=false;',
  ' let current=null,history=[],busy=false,newField=1;'));
 for(const output of [normal,variant]){
  assert.match(output,/วางแผนไว้/);
  assert.match(output,/disabled title=/);
  assert.match(output,/2570|start>todayTerm|r\.start>t/);
  assert.equal(Manager.patch(output),output);
  const stripped=output.replace(/^import .*?;\s*$/gm,'').replace(/^export\s+(?=(function|const|let|class|async))/gm,'');
  assert.doesNotThrow(()=>new Function(stripped));
 }
 assert.match(variant,/RD_CARE_SEMESTER_ADMIN_FALLBACK_V1/);
});

test('future plans are not shown as selectable years in student or guardian dashboard',()=>{
 const calendar={now:'2026-11-14',current_available:true,
  current:{academic_year:2569,semester:2,start:'2026-10-28',end:'2027-03-31'},
  history:newTerms};
 const options=Dashboard.scopeOptions(calendar);
 assert.deepEqual(options.academic_years,[2569]);
 assert.deepEqual(options.semesters.map(x=>[x.academic_year,x.semester]),[[2569,2]]);
 assert.equal(options.default.scope,'current');
 const future=Dashboard.queryPlan(calendar,{scope:'semester',academic_year:2570,semester:1});
 assert.equal(future.available,false);
 assert.equal(future.reason,'semester_not_started');
});
test('student and guardian role check is executable before dashboard SQL reads',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../src/rd-care-student-dashboard-v3.cjs'),'utf8');
 assert.match(src,/function assertStudent\(db,u,studentId\)\{\s*\/\/[^\n]*\n\s*S\.deny\(\['student','guardian'\],u\);/);
});
