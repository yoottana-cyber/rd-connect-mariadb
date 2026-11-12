'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/service.cjs'),C=require('../src/core.cjs');
const today=C.bkkNow().day;
const earlier=new Date(Date.parse(today+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
const teacher={id:7,role:'teacher'};
function rig(options={}){
 const o={daily:'present',incidentIds:[71],conduct:25,adjustment:5,
  incidentPoints:10,period:'absent',...options};
 const state={begins:0,commits:0,rollbacks:0,writes:[],events:[],status:o.daily,incidentVoid:false};
 const db={
  async beginTransaction(){state.begins++},
  async commit(){state.commits++},
  async rollback(){state.rollbacks++},
  release(){},
  async execute(sql,args=[]){
   state.events.push({sql,args});
   const result=rows=>{
    if(!Array.isArray(rows))throw Error('fixture expected rows for '+sql);
    return [rows];
   };
   if(sql.includes('FROM classroom_advisors WHERE classroom_id='))return result([{ok:1}]);
   if(sql==='SELECT id FROM classrooms WHERE id=? FOR UPDATE')return result([{id:3}]);
   if(sql.startsWith('SELECT s.id FROM students s'))return result([{id:11}]);
   if(sql.startsWith('SELECT id FROM students WHERE id=? AND classroom_id='))return result([{id:11}]);
   if(sql==='SELECT status FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE')
    return result(o.daily==null?[]:[{status:state.status}]);
   if(sql==='SELECT status FROM daily_attendance WHERE student_id=? AND school_date=?')
    return result(o.daily==null?[]:[{status:state.status}]);
   if(sql==='SELECT status FROM period_attendance WHERE student_id=? AND timetable_id=? AND school_date=? FOR UPDATE')
    return result(o.period==null?[]:[{status:o.period}]);
   if(sql.startsWith('SELECT id FROM late_records WHERE student_id='))
    return result(o.qrApproved?[{id:91}]:[]);
   if(sql.startsWith('SELECT id FROM behavior_incidents WHERE student_id='))
    return result(state.incidentVoid?[]:o.incidentIds.map(id=>({id})));
   if(sql.startsWith('SELECT id,points_applied FROM behavior_incidents'))
    return result(o.inconsistent?[]:args.slice(1).map(id=>({
     id,points_applied:o.incidentPoints
    })));
   if(sql.startsWith('SELECT student_id,score_type,points FROM score_entries'))
    return result(o.ledger===undefined?
     [{student_id:11,score_type:'conduct',points:o.incidentPoints}]:o.ledger);
   if(sql.startsWith('SELECT score_type,points FROM score_entries'))
    return result([{score_type:'conduct',points:o.conduct},
     {score_type:'adjustment',points:o.adjustment}].filter(x=>x.points>0));
   if(sql.startsWith('SELECT score_type,COALESCE(SUM(points),0) AS points FROM score_entries'))
    return result([{score_type:'conduct',points:o.conduct},
     {score_type:'adjustment',points:o.adjustment}]);
   if(sql.startsWith('SELECT * FROM timetables WHERE id='))
    return result([{id:55,classroom_id:3,teacher_id:7,day_of_week:C.weekday(earlier),active:1}]);
   if(sql.startsWith("SELECT COUNT(*) AS n FROM behavior_incidents WHERE student_id=? AND source='truancy'"))
    return result([{n:0}]);
   if(sql.startsWith('SELECT id,is_void,points_applied,warning_number FROM behavior_incidents'))
    return result(o.incidentIds.length?[{id:71,is_void:o.restoring?1:(state.incidentVoid?1:0),points_applied:o.incidentPoints}]:[]);
   if(sql.startsWith('SELECT student_id,score_type,points,is_void FROM score_entries WHERE incident_id='))
    return result(o.restoreLedger===undefined?
      [{student_id:11,score_type:'conduct',points:o.incidentPoints,is_void:1}]:o.restoreLedger);
   if(sql.startsWith('SELECT sl.account_id AS id'))return result([{id:42},{id:43}]);
   if(sql.startsWith('SELECT DISTINCT a.teacher_id'))return result([{teacher_id:7}]);
   if(sql.startsWith('INSERT INTO ')||sql.startsWith('UPDATE ')){
    state.writes.push({sql,args});
    if(sql.startsWith('UPDATE daily_attendance'))state.status=args[2];
    if(sql.startsWith('INSERT INTO daily_attendance'))state.status=args[2];
    if(sql.startsWith('UPDATE behavior_incidents SET is_void=1'))state.incidentVoid=true;
    return [{affectedRows:1,insertId:72}];
   }
   throw Error('unexpected_sql '+sql);
  }
 };
 return {db,state,pool:{getConnection:async()=>db}};
}
function daily(status){return {classroom_id:3,school_date:earlier,
 entries:[{student_id:11,status}]}}
function period(status){return {timetable_id:55,school_date:earlier,
 entries:[{student_id:11,status}]}}
test('backdated daily absence rolls back all attendance changes if prior adjustment cannot be supported',async()=>{
 const r=rig({daily:'present',conduct:12,adjustment:8,incidentIds:[71]});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,daily('absent')),
  {code:'attendance_score_conflict',status:409});
 assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
 assert.ok(r.state.events.some(x=>x.sql.startsWith('SELECT id,points_applied FROM behavior_incidents')));
 assert.equal(r.state.writes.some(x=>x.sql.startsWith('UPDATE score_entries')),false);
 assert.equal(r.state.writes.some(x=>x.sql.startsWith('INSERT INTO notification_outbox')),false);
});
test('backdated daily absence reverses linked truancy scores and audits them once',async()=>{
 const r=rig({daily:'late',conduct:30,adjustment:5});
 const result=await S.dailyWrite(r.pool,teacher,daily('absent'));
 assert.equal(result.count,1);assert.equal(r.state.commits,1);
 assert.equal(r.state.writes.filter(x=>x.sql.startsWith('UPDATE score_entries SET is_void=1')).length,1);
 assert.ok(r.state.writes.some(x=>x.sql.startsWith('UPDATE behavior_incidents SET is_void=1')));
 const actions=r.state.writes.filter(x=>x.sql.startsWith('INSERT INTO audit_logs')).map(x=>x.args[1]);
 assert.ok(actions.includes('daily_absent_truancy_reversed'));
 assert.ok(actions.includes('daily_attendance_saved'));
 const notices=r.state.writes.filter(x=>x.sql.startsWith('INSERT INTO notification_outbox'));
 assert.ok(notices.some(x=>x.args[1]==='attendance_daily'));
 assert.ok(notices.some(x=>x.args[1]==='truancy'));
});
test('an approved QR late attendance must be corrected through Admin late-record workflow',async()=>{
 const r=rig({daily:'late',qrApproved:true,incidentIds:[]});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,daily('absent')),
  {status:409,code:'late_qr_requires_admin_correction'});
 assert.equal(r.state.rollbacks,1);
 assert.ok(r.state.events.some(x=>x.sql.startsWith('SELECT id FROM late_records')));
 assert.ok(!r.state.writes.some(x=>x.sql.startsWith('INSERT INTO daily_attendance')));
 assert.ok(!r.state.writes.some(x=>x.sql.startsWith('UPDATE behavior_incidents')));
});
test('daily status correction from absent to present produces a correction notice, never re-adds unverified truancy',async()=>{
 const r=rig({daily:'absent',incidentIds:[]});
 await S.dailyWrite(r.pool,teacher,daily('present'));
 assert.equal(r.state.commits,1);
 const notices=r.state.writes.filter(x=>x.sql.startsWith('INSERT INTO notification_outbox'));
 assert.ok(notices.every(x=>x.args[1]==='attendance_daily'));
 assert.ok(notices.some(x=>String(x.args[2]).includes('แก้ไข')));
 assert.equal(r.state.writes.some(x=>x.sql.startsWith('INSERT INTO behavior_incidents')),false);
});
test('backdated period truancy correction cannot silently make adjustments exceed conduct',async()=>{
 const r=rig({daily:'present',incidentIds:[71],conduct:12,adjustment:8});
 await assert.rejects(()=>S.periodWrite(r.pool,teacher,period('present')),
  {status:409,code:'attendance_score_conflict'});
 assert.equal(r.state.commits,0);assert.equal(r.state.rollbacks,1);
 assert.equal(r.state.writes.some(x=>x.sql.startsWith('UPDATE behavior_incidents')),false);
});
test('backdated period correction reverses the single incident, retains score history and notifies families',async()=>{
 const r=rig({daily:'present',incidentIds:[71],conduct:25,adjustment:5});
 const result=await S.periodWrite(r.pool,teacher,period('present'));
 assert.equal(result.truancyNew,0);assert.equal(result.truancyReversed,1);
 assert.equal(r.state.commits,1);
 assert.ok(r.state.writes.some(x=>x.sql.startsWith('UPDATE behavior_incidents SET is_void=1')));
 assert.ok(r.state.writes.some(x=>x.sql.startsWith('UPDATE score_entries SET is_void=1')));
 assert.ok(r.state.writes.some(x=>x.sql.startsWith('INSERT INTO audit_logs')&&x.args[1]==='period_truancy_reversed'));
 assert.ok(r.state.writes.some(x=>x.sql.startsWith('INSERT INTO notification_outbox')&&x.args[1]==='truancy'));
 assert.equal(r.state.writes.some(x=>x.sql.startsWith('DELETE')),false);
});
test('bad linked truancy ledger refuses correction even when adjustment total is zero',async()=>{
 const r=rig({daily:'present',incidentIds:[71],conduct:100,adjustment:0,inconsistent:true});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,daily('absent')),
  {code:'attendance_score_conflict'});
 assert.equal(r.state.rollbacks,1);
});

test('restoring a previously void truancy reinstates only a validated matching ledger',async()=>{
 const r=rig({daily:'present',restoring:true});
 const result=await S.periodWrite(r.pool,teacher,period('absent'));
 assert.equal(result.truancyNew,1);
 assert.equal(r.state.commits,1);
 assert.equal(r.state.writes.filter(x=>x.sql.startsWith('UPDATE score_entries SET is_void=0')).length,1);
});
for(const [name,ledger] of [
 ['missing',[]],
 ['wrong_student',[{student_id:12,score_type:'conduct',points:10,is_void:1}]],
 ['wrong_type',[{student_id:11,score_type:'merit',points:10,is_void:1}]],
 ['wrong_points',[{student_id:11,score_type:'conduct',points:5,is_void:1}]],
 ['already_active',[{student_id:11,score_type:'conduct',points:10,is_void:0}]]
]){
 test('void truancy restoration rejects '+name+' ledger without reactivating incident',async()=>{
  const r=rig({daily:'present',restoring:true,restoreLedger:ledger});
  await assert.rejects(()=>S.periodWrite(r.pool,teacher,period('absent')),
   {status:409,code:'attendance_score_conflict'});
  assert.equal(r.state.commits,0);
  assert.equal(r.state.rollbacks,1);
  assert.equal(r.state.writes.some(x=>x.sql.startsWith('UPDATE behavior_incidents SET is_void=0')),false);
  assert.equal(r.state.writes.some(x=>x.sql.startsWith('UPDATE score_entries SET is_void=0')),false);
 });
}

test('period truancy decision uses current locked daily attendance after concurrent correction',async()=>{
 const r=rig({daily:'present'});
 const exec=r.db.execute.bind(r.db);
 r.db.execute=async(sql,args)=>{
  if(sql.startsWith('SELECT status FROM daily_attendance WHERE student_id=? AND school_date=?')){
   if(sql.endsWith('FOR UPDATE'))return [[{status:'absent'}]];
   return [[{status:'present'}]];
  }
  return exec(sql,args);
 };
 const result=await S.periodWrite(r.pool,teacher,period('absent'));
 assert.equal(result.truancyNew,0,'daily absence suppresses duplicate truancy');
 assert.equal(r.state.writes.filter(x=>x.sql.startsWith('INSERT INTO behavior_incidents')).length,0);
 assert.equal(r.state.commits,1);
});

test('score reversal uses a current locking read instead of pre-lock score snapshot',async()=>{
 const r=rig({daily:'present',conduct:20,adjustment:0});
 const original=r.db.execute.bind(r.db);
 let sawCurrent=false;
 r.db.execute=async(sql,args)=>{
  if(sql.startsWith('SELECT score_type,points FROM score_entries')){
   assert.match(sql,/FOR UPDATE$/);
   sawCurrent=true;
   return [[{score_type:'conduct',points:20},
            {score_type:'adjustment',points:15}]];
  }
  return original(sql,args);
 };
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,daily('absent')),
  {status:409,code:'attendance_score_conflict'});
 assert.equal(sawCurrent,true);
 assert.equal(r.state.commits,0);
 assert.equal(r.state.rollbacks,1);
});
test('score reversal rejects an active incident ledger linked to a different child',async()=>{
 const r=rig({ledger:[{student_id:12,score_type:'conduct',points:10}]});
 await assert.rejects(()=>S.periodWrite(r.pool,teacher,period('present')),
  {status:409,code:'attendance_score_conflict'});
 assert.equal(r.state.commits,0);
});

test('daily stale attendance from second teacher is rejected atomically before notification',async()=>{
 const r=rig({daily:'absent',incidentIds:[]});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,{...daily('present'),
  entries:[{student_id:11,status:'present',expected_status:'present'}]}),
  {status:409,code:'attendance_changed_reload'});
 assert.equal(r.state.commits,0);
 assert.equal(r.state.rollbacks,1);
 assert.equal(r.state.writes.length,0);
});
test('daily unrecorded baseline is not allowed to overwrite a subsequently created row',async()=>{
 const r=rig({daily:'leave',incidentIds:[]});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,{...daily('absent'),
  entries:[{student_id:11,status:'absent',expected_status:null}]}),
  {status:409,code:'attendance_changed_reload'});
 assert.equal(r.state.writes.length,0);
});
test('daily matching baseline preserves repeat-submit behavior without double notification',async()=>{
 const r=rig({daily:'present',incidentIds:[]});
 await S.dailyWrite(r.pool,teacher,{...daily('present'),
  entries:[{student_id:11,status:'present',expected_status:'present'}]});
 assert.equal(r.state.commits,1);
 assert.equal(r.state.writes.filter(x=>x.sql.startsWith('INSERT INTO notification_outbox')).length,0);
});
test('period stale register rejects a competing edit before restoring truancy',async()=>{
 const r=rig({period:'absent',incidentIds:[71],daily:'present'});
 await assert.rejects(()=>S.periodWrite(r.pool,teacher,{...period('present'),
  entries:[{student_id:11,status:'present',expected_status:'present'}]}),
  {status:409,code:'attendance_changed_reload'});
 assert.equal(r.state.commits,0);
 assert.equal(r.state.rollbacks,1);
 assert.equal(r.state.writes.length,0);
});
test('period actual truancy baseline accepts authorized correction and voids linked score once',async()=>{
 const r=rig({period:'absent',daily:'present',incidentIds:[71],conduct:25,adjustment:0});
 const result=await S.periodWrite(r.pool,teacher,{...period('present'),
  entries:[{student_id:11,status:'present',expected_status:'truancy'}]});
 assert.equal(result.truancyReversed,1);
 assert.equal(r.state.commits,1);
});
test('invalid expected attendance status rejected without writing',async()=>{
 const r=rig({daily:'present',incidentIds:[]});
 await assert.rejects(()=>S.dailyWrite(r.pool,teacher,{...daily('present'),
  entries:[{student_id:11,status:'present',expected_status:'truancy'}]}),
  {status:400,code:'invalid_expected_attendance_status'});
 assert.equal(r.state.writes.length,0);
});
