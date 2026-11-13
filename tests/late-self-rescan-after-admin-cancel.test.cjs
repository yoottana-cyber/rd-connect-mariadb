'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),Service=require('../src/service.cjs');
const Settings=require('../src/legacy-school-settings-live.cjs');
const pupil={id:21,role:'student'};
function rig({linked=true,status=null,actor=21,lateState='cancelled',cutoff='08:00',mins=540}={}){
 const calls=[],state={lateState,daily:status?{status,recorded_by:actor}:null,
  commits:0,rollbacks:0};
 const db={
  async beginTransaction(){calls.push({kind:'begin'})},
  async commit(){calls.push({kind:'commit'});state.commits++},
  async rollback(){calls.push({kind:'rollback'});state.rollbacks++},
  release(){},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('SELECT sl.student_id FROM student_account_links sl')){
    assert.match(sql,/JOIN students s ON s.id=sl.student_id AND s.active=1/);
    assert.match(sql,/FOR UPDATE/);
    return [linked?[{student_id:99}]:[]];
   }
   if(sql.startsWith('SELECT id,state FROM late_records WHERE'))
    return [state.lateState?[{id:73,state:state.lateState}]:[]];
   if(sql.startsWith('SELECT status,recorded_by FROM daily_attendance WHERE'))
    return [state.daily?[state.daily]:[]];
   if(sql.startsWith("UPDATE late_records SET state='approved'")){
    if(state.lateState!=='cancelled')return [{affectedRows:0}];
    state.lateState='approved';
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO daily_attendance')){
    if(state.daily)throw Error('unique daily attendance violation');
    state.daily={status:'late',recorded_by:args.at(-1)};
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO late_records')){
    if(state.lateState)throw Error('must reactivate existing unique late record, not insert');
    state.lateState='approved';
    return [{affectedRows:1}];
   }
   if(sql.startsWith('SELECT sl.account_id AS id')||
      sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
    return [[]];
   if(sql.startsWith('INSERT INTO audit_logs'))return [{affectedRows:1}];
   throw Error('unexpected SQL: '+sql);
  }
 };
 const previous={now:C.bkkNow,cutoff:Settings.lateCutoff};
 C.bkkNow=()=>({day:'2026-11-09',mins});
 Settings.lateCutoff=async()=>cutoff;
 return {pool:{getConnection:async()=>db},calls,state,
  restore(){C.bkkNow=previous.now;Settings.lateCutoff=previous.cutoff}};
}
test('admin-deleted QR can be rescanned once using same unique record with refreshed arrival time',async()=>{
 const r=rig();
 try{
  const first=await Service.lateSelf(r.pool,pupil);
  assert.deepEqual(first,{ok:true,school_date:'2026-11-09',rescanned:true});
  assert.equal(r.state.commits,1);
  assert.equal(r.state.lateState,'approved');
  assert.deepEqual(r.state.daily,{status:'late',recorded_by:21});
  const updated=r.calls.filter(x=>x.sql?.startsWith("UPDATE late_records SET state='approved'"));
  assert.equal(updated.length,1);
  assert.match(updated[0].sql,/arrived_at=UTC_TIMESTAMP\(\)/);
  assert.match(updated[0].sql,/state='cancelled'/);
  assert.deepEqual(updated[0].args,['73',99,'2026-11-09']);
  const newDaily=r.calls.filter(x=>x.sql?.startsWith('INSERT INTO daily_attendance'));
  assert.equal(newDaily.length,1);
  assert.deepEqual(newDaily[0].args,[99,'2026-11-09',21]);
  assert.doesNotMatch(newDaily[0].sql,/ON DUPLICATE KEY UPDATE/);
  assert.ok(!r.calls.some(x=>x.sql?.startsWith('INSERT INTO late_records')));
  const audit=r.calls.filter(x=>x.sql?.startsWith('INSERT INTO audit_logs'));
  assert.equal(audit.length,1);
  assert.equal(audit[0].args[1],'late_self_rescan_after_cancel');
  const retry=await Service.lateSelf(r.pool,pupil);
  assert.deepEqual(retry,{ok:true,school_date:'2026-11-09',replayed:true});
  assert.equal(r.state.commits,2);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith("UPDATE late_records SET state='approved'")).length,1);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('INSERT INTO daily_attendance')).length,1);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('INSERT INTO audit_logs')).length,1);
 }finally{r.restore()}
});
test('teacher-entered attendance after cancellation cannot be overwritten by rescanning',async()=>{
 for(const status of ['present','absent','leave','late']){
  const r=rig({status,actor:7});
  try{
   await assert.rejects(Service.lateSelf(r.pool,pupil),
    {status:409,code:'late_already_recorded'});
   assert.equal(r.state.rollbacks,1);
   assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE late_records')),false);
   assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO daily_attendance')),false);
  }finally{r.restore()}
 }
});
test('cancelled QR rescanning respects active student link and school cutoff',async()=>{
 for(const opts of [{linked:false},{mins:470}]){
  const r=rig(opts);
  try{
   await assert.rejects(Service.lateSelf(r.pool,pupil),{
    code:opts.linked===false?'student_account_missing':'late_gate_not_open'
   });
   assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE late_records')),false);
   assert.equal(r.state.rollbacks,1);
  }finally{r.restore()}
 }
});

test('first QR scan cannot overwrite teacher-recorded attendance without a late record',async()=>{
 for(const status of ['present','absent','leave','late']){
  const r=rig({lateState:null,status,actor:7});
  try{
   await assert.rejects(Service.lateSelf(r.pool,pupil),
    {status:409,code:'late_already_recorded'});
   assert.equal(r.state.rollbacks,1);
   assert.deepEqual(r.state.daily,{status,recorded_by:7});
   assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO late_records')),false);
   assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO daily_attendance')),false);
  }finally{r.restore()}
 }
});
test('first QR scan with no attendance remains allowed but cannot overwrite on replay',async()=>{
 const r=rig({lateState:null});
 try{
  const first=await Service.lateSelf(r.pool,pupil);
  assert.deepEqual(first,{ok:true,school_date:'2026-11-09'});
  assert.deepEqual(r.state.daily,{status:'late',recorded_by:21});
  const inserts=r.calls.filter(x=>x.sql?.startsWith('INSERT INTO daily_attendance'));
  assert.equal(inserts.length,1);
  assert.doesNotMatch(inserts[0].sql,/ON DUPLICATE KEY UPDATE/);
  const replay=await Service.lateSelf(r.pool,pupil);
  assert.deepEqual(replay,{ok:true,school_date:'2026-11-09',replayed:true});
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('INSERT INTO late_records')).length,1);
  assert.equal(r.calls.filter(x=>x.sql?.startsWith('INSERT INTO daily_attendance')).length,1);
 }finally{r.restore()}
});
