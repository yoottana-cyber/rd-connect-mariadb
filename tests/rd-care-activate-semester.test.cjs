'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

function harness(){
 const data=new Map([
  ['school_academic_year','2569'],['school_semester','2'],
  ['school_semester_start_date','2026-10-28'],['school_semester_end_date','2027-03-31'],
  ['school_semester_history_2568_1','2025-05-15|2025-09-30'],
  ['school_semester_history_2568_2','2025-10-28|2026-03-31']
 ]);
 const writes=[],logs=[];
 const error=(status,code)=>Object.assign(new Error(code),{status,code});
 const C={err:error,bkkNow:()=>({day:'2026-11-14'})};
 const S={admin:u=>{if(u?.role!=='admin')throw error(403,'forbidden')}};
 const D={
  rows:async(_db,sql,args)=>{
   if(!sql.includes('app_settings'))throw Error('unexpected read');
   return [...data].filter(([k])=>k.startsWith('school_semester_history_')||
     ['school_academic_year','school_semester','school_semester_start_date','school_semester_end_date'].includes(k))
    .map(([setting_key,setting_value])=>({setting_key,setting_value}));
  },
  tx:async(_pool,callback)=>callback(db),
  log:async(_db,...values)=>{logs.push(values)}
 };
 const T={
  validDate:s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
   !Number.isNaN(Date.parse(s+'T00:00:00Z')),
  daysBetween:(a,b)=>(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000,
  configured:rows=>{
   const v=Object.fromEntries(rows.map(r=>[r.setting_key,r.setting_value]));
   return {academic_year:Number(v.school_academic_year),semester:Number(v.school_semester),
    reason:null};
  }
 };
 const db={execute:async(sql,args)=>{
  if(!/^(DELETE|INSERT) FROM app_settings|^INSERT INTO app_settings/.test(sql))
   throw Error('writes limited to app_settings');
  writes.push(sql.split(' ')[0]);
  if(sql.startsWith('DELETE'))data.delete(args[0]);
  else data.set(args[0],String(args[1]));
  return [{affectedRows:1}];
 }};
 const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-semester-overview.cjs'),'utf8');
 const mod={exports:{}};
 new Function('require','module','exports',source)(name=>{
  if(name==='./core.cjs')return C;
  if(name==='./database.cjs')return D;
  if(name==='./service.cjs')return S;
  if(name==='./rd-care-portal-term-scores.cjs')return T;
  throw Error('unexpected dependency '+name);
 },mod,mod.exports);
 return {api:mod.exports,data,writes,logs};
}

test('admin activating a saved semester archives the previous semester atomically',async()=>{
 const t=harness();
 const result=await t.api.adminActivate(null,{role:'admin',id:1},
  {academic_year:2568,semester:1});
 assert.equal(result.ok,true);
 assert.equal(t.data.get('school_academic_year'),'2568');
 assert.equal(t.data.get('school_semester'),'1');
 assert.equal(t.data.get('school_semester_start_date'),'2025-05-15');
 assert.equal(t.data.get('school_semester_end_date'),'2025-09-30');
 assert.equal(t.data.has('school_semester_history_2568_1'),false);
 assert.equal(t.data.get('school_semester_history_2569_2'),'2026-10-28|2027-03-31');
 assert.deepEqual(t.logs[0].slice(1,4),['semester_activated','app_settings','2568-1']);
 assert.ok(t.writes.length>=6);
});
test('semester activation is admin-only and cannot select a non-existent term',async()=>{
 const t=harness();
 await assert.rejects(()=>t.api.adminActivate(null,{role:'guardian',id:2},
  {academic_year:2568,semester:1}),/forbidden/);
 await assert.rejects(()=>t.api.adminActivate(null,{role:'admin',id:1},
  {academic_year:2555,semester:1}),/semester_not_registered/);
 assert.equal(t.writes.length,0);
});
