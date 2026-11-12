'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/service.cjs');
const admin={id:1,role:'admin'},affairs={id:8,role:'affairs'},
 teacher={id:7,role:'teacher'},outsider={id:91,role:'teacher'},
 guardian={id:99,role:'guardian'};
function fixture(opts={}){
 const config={incident:{id:33,student_id:60,recorded_by:7,
   source:'manual',points_applied:10,is_void:0},
  entries:[{id:44,score_type:'conduct',points:10}],
  sums:[{score_type:'conduct',points:30},{score_type:'adjustment',points:5}],
  ...opts};
 const calls=[],state={commits:0,rollbacks:0};
 const db={async beginTransaction(){calls.push({op:'BEGIN'})},
  async commit(){state.commits++;calls.push({op:'COMMIT'})},
  async rollback(){state.rollbacks++;calls.push({op:'ROLLBACK'})},
  release(){},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql==='SELECT student_id FROM behavior_incidents WHERE id=?')
    return [config.incident?[{student_id:config.incident.student_id}]:[]];
   if(sql==='SELECT id FROM students WHERE id=? FOR UPDATE')
    return [config.noStudent?[]:[{id:60}]];
   if(sql.startsWith('SELECT id,student_id,recorded_by,source,points_applied,is_void'))
    return [config.incident?[config.incident]:[]];
   if(sql.includes('SELECT id,score_type,points FROM score_entries WHERE incident_id=?'))
    return [config.entries];
   if(sql.includes("score_type IN ('conduct','adjustment')"))
    return [config.sums];
   if(sql.startsWith('SELECT sl.account_id AS id FROM student_account_links'))
    return [config.people??[]];
   if(sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
    return [config.advisers??[]];
   if(sql.startsWith('UPDATE ')||sql.startsWith('INSERT INTO audit_logs')||
      sql.startsWith('INSERT INTO notification_outbox'))
    return [{affectedRows:1}];
   throw Error('Unexpected SQL '+sql);
  }};
 return {db,pool:{getConnection:async()=>db},calls,state};
}
test('a teacher can void own manual conduct only when adjustment debt remains valid',async()=>{
 const f=fixture();
 const v=await S.voidIncident(f.pool,teacher,33);
 assert.deepEqual(v,{ok:true,history_retained:true});
 assert.equal(f.state.commits,1);assert.equal(f.state.rollbacks,0);
 assert.deepEqual(f.calls.filter(x=>x.sql?.startsWith('UPDATE ')).map(x=>x.sql),[
  'UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',
  'UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0'
 ]);
 assert.ok(f.calls.some(x=>x.sql?.startsWith('INSERT INTO audit_logs')));
 assert.ok(!f.calls.some(x=>/DELETE FROM/.test(x.sql||'')));
 const studentLock=f.calls.findIndex(x=>x.sql?.startsWith('SELECT id FROM students'));
 const scoreRead=f.calls.findIndex(x=>x.sql?.startsWith('SELECT id,score_type,points'));
 assert.ok(studentLock>=0&&scoreRead>studentLock);
});
test('void of manual deduction that would over-adjust conduct is rejected without writes',async()=>{
 const f=fixture({sums:[{score_type:'conduct',points:12},{score_type:'adjustment',points:8}]});
 await assert.rejects(()=>S.voidIncident(f.pool,teacher,33),
  {status:409,code:'cancel_adjustment_first'});
 assert.equal(f.state.commits,0);assert.equal(f.state.rollbacks,1);
 assert.ok(!f.calls.some(x=>x.sql?.startsWith('UPDATE')));
});
test('no teacher, affairs or Admin can void an automated period-truancy incident directly',async()=>{
 for(const user of [teacher,affairs,admin]){
  const f=fixture({incident:{id:33,student_id:60,recorded_by:7,source:'truancy',points_applied:10,is_void:0}});
  await assert.rejects(()=>S.voidIncident(f.pool,user,33),{status:403,code:'system_record'});
  assert.ok(!f.calls.some(x=>x.sql?.startsWith('UPDATE')));
 }
});
test('authorized staff can cancel warning-only manual incidents without affecting score totals',async()=>{
 const f=fixture({incident:{id:33,student_id:60,recorded_by:7,source:'manual',points_applied:0,is_void:0},
  entries:[]});
 const out=await S.voidIncident(f.pool,affairs,33);
 assert.equal(out.history_retained,true);
 assert.ok(!f.calls.some(x=>x.sql?.includes("score_type IN ('conduct','adjustment')")));
 assert.equal(f.state.commits,1);
});
test('linked scores with impossible ledger totals cannot be silently voided',async()=>{
 for(const opts of [
  {incident:{id:33,student_id:60,recorded_by:7,source:'manual',points_applied:10,is_void:0},entries:[]},
  {entries:[{id:44,score_type:'merit',points:10}]},
  {entries:[{id:44,score_type:'conduct',points:-5}]}
 ]){
  const f=fixture(opts);
  await assert.rejects(()=>S.voidIncident(f.pool,admin,33),
   {status:409,code:'score_incident_state_changed'});
  assert.equal(f.state.rollbacks,1);
  assert.ok(!f.calls.some(x=>x.sql?.startsWith('UPDATE')));
 }
});
test('ordinary teachers cannot void another teacher record; student/guardian cannot call endpoint',async()=>{
 for(const user of [outsider,guardian,{id:13,role:'student'}]){
  const f=fixture();
  await assert.rejects(()=>S.voidIncident(f.pool,user,33),
   {status:403,code:'forbidden'});
  assert.ok(!f.calls.some(x=>x.sql?.startsWith('UPDATE')));
 }
});
test('already-voided records are rejected without changing history',async()=>{
 const f=fixture({incident:{id:33,student_id:60,recorded_by:7,source:'manual',points_applied:10,is_void:1}});
 await assert.rejects(()=>S.voidIncident(f.pool,teacher,33),{code:'not_found'});
 assert.equal(f.state.rollbacks,1);
 assert.ok(!f.calls.some(x=>x.sql?.startsWith('UPDATE')));
});
test('score cancellation is independent of daily homeroom assignments for a teacher who also teaches subjects',async()=>{
 const f=fixture();
 const result=await S.voidIncident(f.pool,teacher,33);
 assert.equal(result.ok,true);
 assert.ok(f.calls.some(x=>x.sql?.includes('FROM classroom_advisors')),
  'advisor notices consult linked teacher accounts; no roster update');
 assert.ok(!f.calls.some(x=>x.sql?.includes('UPDATE students')));
});


test('voiding a manual warning or deduction notifies family and advisers with matching event switch',async()=>{
 for(const opts of [
  {entries:[{id:44,score_type:'conduct',points:10}],people:[{id:120},{id:130}],
   advisers:[{teacher_id:51},{teacher_id:52}],expectedKey:'score'},
  {incident:{id:33,student_id:60,recorded_by:7,source:'manual',points_applied:0,is_void:0},
   entries:[],people:[{id:120}],advisers:[{teacher_id:51}],expectedKey:'behavior'}
 ]){
  const f=fixture(opts);
  const result=await S.voidIncident(f.pool,teacher,33);
  assert.equal(result.ok,true);
  const out=f.calls.filter(x=>x.sql?.startsWith('INSERT INTO notification_outbox'));
  const recipientIds=[...opts.people.map(x=>x.id),...opts.advisers.map(x=>x.teacher_id)];
  assert.deepEqual(out.map(x=>x.args[0]),recipientIds);
  assert.ok(out.every(x=>x.args[1]===opts.expectedKey&&
   x.args[5]==='school_push_'+opts.expectedKey));
  assert.ok(f.calls.findIndex(x=>x.sql?.startsWith('INSERT INTO audit_logs'))<
   f.calls.findIndex(x=>x.sql?.startsWith('INSERT INTO notification_outbox')));
 }
});
test('denied or repeated manual incident cancellation never emits correction Push',async()=>{
 for(const opts of [
  {incident:{id:33,student_id:60,recorded_by:7,source:'manual',points_applied:10,is_void:1}},
  {incident:{id:33,student_id:60,recorded_by:7,source:'truancy',points_applied:10,is_void:0}},
  {sums:[{score_type:'conduct',points:12},{score_type:'adjustment',points:8}]}
 ]){
  const f=fixture({...opts,people:[{id:120}]});
  await assert.rejects(()=>S.voidIncident(f.pool,teacher,33));
  assert.equal(f.calls.filter(x=>x.sql?.startsWith('INSERT INTO notification_outbox')).length,0);
 }
});
