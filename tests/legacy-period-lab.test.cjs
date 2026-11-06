'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs'),C=require('../src/core.cjs'),P=require('../src/legacy-period-lab.cjs');
test('LAB period week status is strictly scoped to teacher and only reads records',async()=>{
 const orig=D.rows;let queries=[];
 D.rows=async(_db,sql,args)=>{queries.push({sql,args});return [
  {timetable_id:9,school_date:'2026-11-02',recorded:3,absent:1},
  {timetable_id:9,school_date:'2026-11-04',recorded:2,absent:0}
 ]};
 try{
  const r=await P.weekStatus({}, {id:7,role:'teacher'},'2026-11-02');
  assert.equal(r.items.length,2);
  assert.deepEqual(r.items[0],{timetable_id:9,school_date:'2026-11-02',recorded:3,absent:1});
  assert.match(queries[0].sql,/JOIN timetables t ON t.id=p.timetable_id AND t.active=1/);
  assert.match(queries[0].sql,/t.teacher_id=\?/);
  assert.deepEqual(queries[0].args,[7,'2026-11-02','2026-11-02']);
  const wrongDay=await assert.rejects(()=>P.weekStatus({}, {id:7,role:'teacher'},'2026-11-03'));
  assert.equal(queries.length,1);
  await assert.rejects(()=>P.weekStatus({}, {id:12,role:'guardian'},'2026-11-02'));
  assert.equal(queries.length,1);
 }finally{D.rows=orig}
});
test('LAB period clock reads school settings without writes and reports defaults',async()=>{
 const original=D.rows;let query;
 try{
  D.rows=async(_db,sql,args)=>{query={sql,args};return []};
  const a=await P.clock({},{id:7,role:'teacher'});
  assert.equal(a.first_period_start_time,'08:30');
  assert.equal(a.period_duration_minutes,50);
  assert.equal(a.lab_clock_defaults_used,true);
  assert.equal(query.args.length,5);
  assert.match(query.sql,/SELECT setting_key,setting_value FROM app_settings/);
  D.rows=async()=>[
   {setting_key:'school_first_period_start_time',setting_value:'08:00'},
   {setting_key:'school_period_duration_minutes',setting_value:'45'},
   {setting_key:'school_lunch_after_period',setting_value:'4'},
   {setting_key:'school_lunch_break_minutes',setting_value:'50'},
   {setting_key:'school_between_period_break_minutes',setting_value:'5'}
  ];
  const b=await P.clock({},{id:7,role:'teacher'});
  assert.equal(b.first_period_start_time,'08:00');
  assert.equal(b.period_duration_minutes,45);
  assert.equal(b.lunch_after_period,4);
  assert.equal(b.lunch_break_minutes,50);
  assert.equal(b.between_period_break_minutes,5);
  assert.equal(b.lab_clock_defaults_used,false);
 }finally{D.rows=original}
});
test('LAB preview period routes require opt-in flags and authenticated server handler',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const auth=server.indexOf('const u=await activeAccount(db,req)');
 for(const route of ['/api/legacy-preview/period-week-status','/api/legacy-preview/period-clock']){
  const pos=server.indexOf("uri.pathname==='"+route+"'");
  assert.ok(pos>auth);
  assert.match(server.slice(pos-150,pos),/RD_LEGACY_UI_PREVIEW|RD_LEGACY_AUTH_PREVIEW/);
 }
});
