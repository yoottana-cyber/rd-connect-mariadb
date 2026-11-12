'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../src/database.cjs'),S=require('../src/service.cjs'),
 Void=require('../src/legacy-score-void-live.cjs'),
 Read=require('../src/legacy-read-features.cjs'),
 LegacyScore=require('../src/legacy-score-bulk.cjs');
const teacher={id:7,role:'teacher'},admin={id:1,role:'admin'};
function fixture(opts={}){
 const originals={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const item={id:12,student_id:6,actor_id:7,score_type:'merit',points:5,
  incident_id:null,is_void:0,...(opts.item||{})};
 const db={async execute(sql,args){
  calls.push({sql,args});
  if(sql.startsWith('SELECT sl.account_id AS id FROM student_account_links'))
   return [opts.people??[]];
  if(sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
   return [opts.advisers??[]];
  return [{affectedRows:1}];
 }};
 D.tx=async(_pool,fn)=>fn(db);
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.startsWith('SELECT student_id FROM score_entries'))return opts.missing?null:{student_id:6};
  if(sql.startsWith('SELECT id FROM students'))return {id:6};
  if(sql.startsWith('SELECT id,student_id,actor_id,score_type'))return item;
  if(sql.startsWith('SELECT id,student_id,recorded_by,source'))
   return {id:45,student_id:6,recorded_by:7,source:'manual',points_applied:10,is_void:0,...(opts.incident||{})};
  throw Error('unexpected one query '+sql);
 };
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('WHERE incident_id=? AND is_void=0 FOR UPDATE'))
   return opts.siblings||[{id:item.id,score_type:'conduct',points:item.points}];
  if(sql.includes("score_type IN ('conduct','adjustment')"))
   return opts.sums||[{score_type:'conduct',points:20},{score_type:'adjustment',points:5}];
  if(sql.includes('FROM student_account_links sl JOIN accounts a'))
   return opts.people??[];
  if(sql.startsWith('SELECT DISTINCT a.teacher_id FROM classroom_advisors'))
   return opts.advisers??[];
  throw Error('unexpected rows query '+sql);
 };
 D.log=async(_db,actor,action,entity,id)=>calls.push({audit:{actor,action,entity,id}});
 return {calls,restore(){
  Object.assign(D,originals);
 }};
}
test('owned merit score is soft-voided and an actor audit remains; no DELETE SQL',async()=>{
 const m=fixture();
 try{
  const result=await Void.cancel({},teacher,12,{});
  assert.equal(result.state,'cancelled');
  assert.equal(m.calls.filter(x=>x.sql?.startsWith('UPDATE score_entries')).length,1);
  assert.match(m.calls.find(x=>x.sql?.startsWith('UPDATE score_entries')).sql,/SET is_void=1/);
  assert.ok(m.calls.some(x=>x.audit?.action==='score_record_cancelled'&&x.audit.actor===7));
  assert.equal(m.calls.some(x=>/\bDELETE\b/i.test(x.sql||'')),false);
 }finally{m.restore()}
});
test('teacher cannot cancel another staff member score or an already-void row',async()=>{
 for(const options of [{item:{actor_id:8},code:'score_cancel_not_owner',status:403},
  {item:{is_void:1},code:'score_record_not_found',status:404}]){
  const m=fixture(options);
  try{
   await assert.rejects(()=>Void.cancel({},teacher,12,{}),{status:options.status,code:options.code});
   assert.equal(m.calls.filter(x=>x.sql?.startsWith('UPDATE')).length,0);
  }finally{m.restore()}
 }
});
test('manual conduct cancellation voids its incident and linked ledger rows with audit',async()=>{
 const m=fixture({item:{score_type:'conduct',points:10,incident_id:45}});
 try{
  const result=await Void.cancel({},teacher,12,{});
  assert.equal(result.state,'cancelled');
  assert.ok(m.calls.some(x=>x.sql?.startsWith('UPDATE behavior_incidents SET is_void=1')));
  assert.ok(m.calls.some(x=>x.sql?.startsWith('UPDATE score_entries SET is_void=1 WHERE incident_id')));
  assert.ok(m.calls.some(x=>x.audit?.action==='manual_incident_cancelled'));
  assert.ok(m.calls.some(x=>x.audit?.action==='score_record_cancelled'));
 }finally{m.restore()}
});
test('cannot cancel conduct if outstanding adjustment would exceed remaining conduct',async()=>{
 const m=fixture({item:{score_type:'conduct',points:10,incident_id:45},
  sums:[{score_type:'conduct',points:12},{score_type:'adjustment',points:8}]});
 try{
  await assert.rejects(()=>Void.cancel({},teacher,12,{}),
   {status:409,code:'cancel_adjustment_first'});
  assert.equal(m.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
 }finally{m.restore()}
});
test('automated truancy cannot be cancelled from score history even by admin',async()=>{
 const m=fixture({item:{actor_id:9,score_type:'conduct',incident_id:45},
  incident:{source:'truancy',recorded_by:9}});
 try{
  await assert.rejects(()=>Void.cancel({},admin,12,{}),
   {status:403,code:'system_score_cannot_cancel'});
  assert.equal(m.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
 }finally{m.restore()}
});
test('invalid body and portal user rejected before opening database transaction',async()=>{
 const originals=D.tx;
 let count=0;D.tx=async()=>{count++;throw Error('unexpected_tx')};
 try{
  await assert.rejects(()=>Void.cancel({},teacher,12,{reason:'extra'}),
   {status:400,code:'invalid_score_cancel_request'});
  await assert.rejects(()=>Void.cancel({},{id:9,role:'student'},12,{}),
   {status:403,code:'forbidden'});
  assert.equal(count,0);
 }finally{D.tx=originals}
});
test('score history enables own merit/manual deductions but never warnings or truancy',async()=>{
 const originals={one:D.one,rows:D.rows,extensionReady:LegacyScore.extensionReady};
 const history=[
  {id:'12',score_type:'merit',points:5,actor_id:7},
  {id:'13',score_type:'conduct',points:10,actor_id:7,source:'manual'},
  {id:'14',score_type:'conduct',points:10,actor_id:7,source:'truancy'},
  {id:'15',score_type:'adjustment',points:5,actor_id:8},
  {id:'warning-1',score_type:'conduct',points:0,actor_id:7,source:'manual',warning_only:1}
 ];
 D.one=async()=>({id:6});
 D.rows=async(_db,sql)=>sql.includes('SELECT h.* FROM')?history:
  [{score_type:'merit',points:5},{score_type:'conduct',points:20}];
 LegacyScore.extensionReady=async()=>false;
 try{
  const data=await Read.scoreHistory({},teacher,6);
  assert.deepEqual(data.items.map(x=>x.can_delete),[1,1,0,0,0]);
  assert.equal(data.read_only,false);
  assert.equal(data.behavior_deducted,20);
  const other=await Read.scoreHistory({},{id:22,role:'teacher'},6);
  assert.deepEqual(other.items.map(x=>x.can_delete),[0,0,0,0,0]);
  assert.equal(other.read_only,true);
 }finally{
  Object.assign(D,{one:originals.one,rows:originals.rows});
  LegacyScore.extensionReady=originals.extensionReady;
 }
});
test('legacy popup cancellation bridge preserves cookie and CSRF, rejects other body fields',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[],csrf='a'.repeat(64);
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const data=String(url).endsWith('/api/me')?
   {ok:true,account:{id:7,role:'teacher'},csrf}:
   {ok:true,state:'cancelled'};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const ok=await window.fetch(base+'api/behavior/records/12/delete',{method:'POST',
  body:'{}',headers:{Authorization:'Bearer old-token','Content-Type':'application/json'}});
 assert.equal(ok.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',
  base+'api/legacy-preview/score/records/12/cancel']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.credentials,'same-origin');
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 const reject=await window.fetch(base+'api/behavior/records/12/delete',{
  method:'POST',body:JSON.stringify({other:1})});
 assert.equal(reject.status,400);
 assert.equal(calls.length,2);
});


test('cancel requires a valid positive conduct ledger consistent with incident points',async()=>{
 const scenarios=[
  {name:'missing score entry',siblings:[]},
  {name:'unrelated active award',siblings:[{id:12,score_type:'conduct',points:10},{id:13,score_type:'merit',points:5}]},
  {name:'negative linked deduction',siblings:[{id:12,score_type:'conduct',points:-10}]},
  {name:'fractional linked deduction',siblings:[{id:12,score_type:'conduct',points:0.5}]},
  {name:'incorrect incident points',incident:{points_applied:12}},
  {name:'extra conduct deduction',siblings:[{id:12,score_type:'conduct',points:10},{id:20,score_type:'conduct',points:5}]}
 ];
 for(const scenario of scenarios){
  const m=fixture({item:{score_type:'conduct',points:10,incident_id:45},...scenario});
  try{
   await assert.rejects(()=>Void.cancel({},teacher,12,{}),
    {status:409,code:'score_incident_state_changed'},scenario.name);
   assert.ok(!m.calls.some(x=>x.sql?.startsWith('UPDATE ')),scenario.name);
   assert.ok(!m.calls.some(x=>x.audit),scenario.name);
  }finally{m.restore()}
 }
});
test('an orphan conduct score and invalid free-standing award cannot be erased from history',async()=>{
 const scenarios=[
  {score_type:'conduct',incident_id:null,points:10},
  {score_type:'merit',incident_id:null,points:-5},
  {score_type:'adjustment',incident_id:null,points:0},
  {score_type:'merit',incident_id:45,points:5},
  {score_type:'other',incident_id:null,points:5}
 ];
 for(const item of scenarios){
  const m=fixture({item});
  try{
   await assert.rejects(()=>Void.cancel({},admin,12,{}),
    {status:409,code:'score_incident_state_changed'});
   assert.equal(m.calls.some(x=>x.sql?.startsWith('UPDATE')),false,JSON.stringify(item));
  }finally{m.restore()}
 }
});
test('corrupted or nonfinite conduct/adjustment aggregates cannot silently permit cancellation',async()=>{
 for(const sums of [
  [{score_type:'conduct',points:'NaN'},{score_type:'adjustment',points:0}],
  [{score_type:'conduct',points:20},{score_type:'adjustment',points:-2}],
  [{score_type:'conduct',points:21.5},{score_type:'adjustment',points:3}],
  [{score_type:'conduct',points:18},{score_type:'adjustment',points:11}]
 ]){
  const m=fixture({item:{score_type:'conduct',points:10,incident_id:45},sums});
  try{
   await assert.rejects(()=>Void.cancel({},admin,12,{}),
    {status:409,code:'cancel_adjustment_first'});
   assert.ok(!m.calls.some(x=>x.sql?.startsWith('UPDATE ')));
  }finally{m.restore()}
 }
});


test('successful score cancellations notify active linked families exactly once inside the audit transaction',async()=>{
 const variants=[
  {item:{score_type:'merit',points:5},key:'score'},
  {item:{score_type:'adjustment',points:5},key:'score'},
  {item:{score_type:'conduct',points:10,incident_id:45},key:'score'}
 ];
 for(const variant of variants){
  const m=fixture({...variant,people:[{id:20},{id:30}]});
  try{
   const result=await Void.cancel({},teacher,12,{});
   assert.equal(result.state,'cancelled');
   const pushes=m.calls.filter(x=>x.sql?.startsWith('INSERT INTO notification_outbox'));
   assert.equal(pushes.length,2);
   assert.deepEqual(pushes.map(x=>x.args[0]),[20,30]);
   assert.ok(pushes.every(x=>x.args[1]===variant.key));
   assert.ok(pushes.every(x=>x.args[5]==='school_push_'+variant.key));
   assert.ok(pushes.every(x=>x.args[3].includes('ยกเลิกรายการคะแนน')));
   assert.ok(m.calls.findIndex(x=>x.audit?.action==='score_record_cancelled')<
    m.calls.findIndex(x=>x.sql?.startsWith('INSERT INTO notification_outbox')));
  }finally{m.restore()}
 }
});
test('cancelling a manual conduct deduction also notifies each assigned adviser exactly once',async()=>{
 const m=fixture({item:{score_type:'conduct',points:10,incident_id:45},
  people:[{id:20},{id:30}],advisers:[{teacher_id:50},{teacher_id:51}]});
 try{
  const out=await Void.cancel({},teacher,12,{});
  assert.equal(out.state,'cancelled');
  const queued=m.calls.filter(x=>x.sql?.startsWith('INSERT INTO notification_outbox'));
  assert.deepEqual(queued.map(x=>x.args[0]),[20,30,50,51]);
  assert.ok(queued.every(x=>x.args[1]==='score'));
  assert.equal(m.calls.filter(x=>x.sql?.includes('FROM classroom_advisors')).length,1);
 }finally{m.restore()}
});
test('denied score cancellation never queues recipient notifications',async()=>{
 for(const opts of [{item:{is_void:1}},{item:{actor_id:999}},
  {item:{score_type:'conduct',points:10,incident_id:45},
   sums:[{score_type:'conduct',points:12},{score_type:'adjustment',points:8}]}]){
  const m=fixture({...opts,people:[{id:30}]});
  try{
   await assert.rejects(()=>Void.cancel({},teacher,12,{}));
   assert.equal(m.calls.filter(x=>x.sql?.startsWith('INSERT INTO notification_outbox')).length,0);
  }finally{m.restore()}
 }
});
