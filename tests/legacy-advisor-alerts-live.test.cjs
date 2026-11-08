'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../src/legacy-advisor-alerts-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},teacher={id:7,role:'teacher'};
const affairs={id:8,role:'affairs'};
function patch(handlers){
 const old={rows:D.rows,one:D.one,log:D.log,tx:D.tx};
 const calls=[];
 D.rows=async (_db,sql,args=[])=>{calls.push({fn:'rows',sql,args});return handlers.rows?.(sql,args)||[]};
 D.one=async (_db,sql,args=[])=>{calls.push({fn:'one',sql,args});return handlers.one?.(sql,args)||null};
 D.log=async (...args)=>{calls.push({fn:'log',args});return handlers.log?.(...args)};
 D.tx=async (pool,fn)=>{calls.push({fn:'tx'});return fn({})};
 return {calls,restore(){Object.assign(D,old)}};
}
test('students and guardians cannot open alerts/truancy or review records',async()=>{
 const x=patch({rows(){throw Error('no_rows')},one(){throw Error('no_reads')}});
 try{
  for(const role of ['student','guardian']){
   const u={id:10,role};
   await assert.rejects(()=>A.alerts({},u,'1'),{code:'forbidden'});
   await assert.rejects(()=>A.truancyAdvisor({},u),{code:'forbidden'});
   await assert.rejects(()=>A.review({},u,1,{state:'confirmed'}),{code:'forbidden'});
  }
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('teacher and student affairs can only view classrooms where assigned as adviser',async()=>{
 const x=patch({one(){return null}});
 try{
  for(const u of [teacher,affairs])
   await assert.rejects(()=>A.alerts({},u,'99'),{code:'advisor_room_required'});
  assert.equal(x.calls.length,2);
  assert.deepEqual(x.calls.map(v=>v.args),[['99','7'],['99','8']]);
 }finally{x.restore()}
});
test('pending alerts exclude daily absences, active truancy and already-reviewed records',async()=>{
 const sample={id:33,student_no:'99999',full_name:'ผู้เรียน',classroom_id:2,
  classroom_label:'ม.2/1',period_start:2,period:2,subject:'คณิต'};
 const x=patch({one(){return {ok:1}},rows(){return [sample]}});
 try{
  const out=await A.alerts({},teacher,'2');
  assert.equal(out.items[0].id,33);
  assert.equal(out.items[0].period,2);
  const query=x.calls.find(v=>v.fn==='rows');
  assert.match(query.sql,/p.status='absent'/);
  assert.match(query.sql,/d.status<>'absent'/);
  assert.match(query.sql,/b.source='truancy' AND b.is_void=0/);
  assert.match(query.sql,/al.action IN \('advisor_review_confirmed','advisor_review_resolved'\)/);
  assert.match(query.sql,/al.created_at>=p.updated_at/);
  assert.match(query.sql,/classroom_advisors ca/);
  assert.ok(query.args.includes('2')&&query.args.includes('7'));
  assert.doesNotMatch(query.sql,/\bINSERT\b|\bUPDATE\b|\bDELETE\b/i);
 }finally{x.restore()}
});
test('admin sees schoolwide pending alerts; teacher without selected room stays scoped',async()=>{
 const x=patch({rows(){return []}});
 try{
  await A.alerts({},admin);
  await A.alerts({},teacher);
  const q=x.calls.filter(v=>v.fn==='rows');
  assert.equal(q.length,2);
  assert.doesNotMatch(q[0].sql,/classroom_advisors ca/);
  assert.match(q[1].sql,/classroom_advisors ca/);
  assert.equal(q[1].args.at(-1),'7');
 }finally{x.restore()}
});
test('truancy history reads active incidents without touching behavior scores',async()=>{
 const x=patch({rows(){return [{id:11,full_name:'ผู้เรียน',classroom_id:1,period:'3'}]}});
 try{
  const out=await A.truancyAdvisor({},affairs);
  assert.equal(out.items[0].period,3);
  const query=x.calls.find(v=>v.fn==='rows');
  assert.match(query.sql,/b.source='truancy'/);
  assert.match(query.sql,/b.is_void=0/);
  assert.match(query.sql,/classroom_advisors ca/);
  assert.equal(query.args.at(-1),'8');
  assert.ok(!x.calls.some(v=>v.fn==='log'));
 }finally{x.restore()}
});
test('review records one audit action under row lock, without score or push mutations',async()=>{
 const x=patch({one(sql){
  if(sql.includes('FROM period_attendance'))return {id:55,updated_at:'2026-11-05 08:30:00'};
  return null;
 }});
 try{
  const out=await A.review({},teacher,55,{state:'resolved'});
  assert.deepEqual(out,{ok:true,id:55,state:'resolved'});
  const read=x.calls.find(v=>v.fn==='one'&&v.sql.includes('FROM period_attendance'));
  assert.match(read.sql,/FOR UPDATE/);
  assert.match(read.sql,/classroom_advisors ca/);
  assert.deepEqual(read.args,['55','7']);
  const last=x.calls.find(v=>v.fn==='one'&&v.sql.includes('FROM audit_logs'));
  assert.deepEqual(last.args,['period_attendance','55','2026-11-05 08:30:00']);
  const logs=x.calls.filter(v=>v.fn==='log');
  assert.equal(logs.length,1);
  assert.deepEqual(logs[0].args.slice(1),['7','advisor_review_resolved','period_attendance','55']);
  assert.equal(x.calls.filter(v=>v.fn==='tx').length,1);
 }finally{x.restore()}
});
test('review cannot submit twice or act after attendance changed',async()=>{
 let first=true;
 const x=patch({one(sql){
  if(sql.includes('FROM period_attendance'))return first?
   {id:55,updated_at:'2026-11-05 08:30:00'}:null;
  return {id:201};
 }});
 try{
  await assert.rejects(()=>A.review({},admin,55,{state:'confirmed'}),
   {code:'advisor_alert_already_reviewed'});
  assert.equal(x.calls.filter(v=>v.fn==='log').length,0);
  first=false;
  await assert.rejects(()=>A.review({},admin,55,{state:'resolved'}),
   {code:'advisor_alert_no_longer_pending'});
  assert.equal(x.calls.filter(v=>v.fn==='log').length,0);
 }finally{x.restore()}
});
test('malformed review IDs, states and forbidden roles reject before DB work',async()=>{
 const x=patch({});
 try{
  await assert.rejects(()=>A.review({},admin,'1;DELETE',{state:'confirmed'}),{code:'invalid_id'});
  await assert.rejects(()=>A.review({},admin,1,{state:'wrong'}),{code:'invalid_advisor_review'});
  await assert.rejects(()=>A.review({},admin,1,{state:'resolved',actor_id:1}),
   {code:'invalid_advisor_review'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('advisor alert/review and truancy use the enrolled room at the time of the record',async()=>{
 const x=patch({rows(){return []},one(sql){
  return sql.includes('FROM period_attendance')?{id:55,updated_at:'2026-11-05 08:30:00'}:null;
 }});
 try{
  await A.alerts({},admin);
  await A.truancyAdvisor({},admin);
  await A.review({},admin,55,{state:'confirmed'});
  const queries=x.calls.filter(c=>c.sql).map(c=>c.sql);
  const alert=queries.find(s=>s.includes('FROM period_attendance')&&!s.includes('FOR UPDATE'));
  const truancy=queries.find(s=>s.startsWith('SELECT b.id')&&s.includes('FROM behavior_incidents b'));
  const review=queries.find(s=>s.includes('FROM period_attendance')&&s.includes('FOR UPDATE'));
  for(const query of [alert,review]){
   assert.match(query,/JOIN classrooms c ON c.id=t.classroom_id/);
   assert.match(query,/JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id/);
   assert.match(query,/e.start_date<=p.school_date/);
   assert.match(query,/e.end_date>p.school_date/);
   assert.doesNotMatch(query,/c.id=s.classroom_id/);
  }
  assert.match(truancy,/JOIN classrooms c ON c.id=t.classroom_id/);
  assert.match(truancy,/e.start_date<=b.school_date/);
  assert.match(truancy,/e.end_date>b.school_date/);
  assert.equal(x.calls.filter(c=>c.fn==='log').length,1);
 }finally{x.restore()}
});
test('browser maps old existing alert routes through secure cookie bridge',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[],csrf='f'.repeat(64);
 const w={fetch:async (url,opts={})=>{
  calls.push({url:String(url),opts});
  const response=String(url).endsWith('/api/me')?
   {ok:true,account:{id:7,username:'teacher',role:'teacher'},csrf}:
   {ok:true,items:[],state:'resolved'};
  return new Response(JSON.stringify(response),{status:200,
   headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(src,{window:w,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 await w.fetch(base+'api/alerts?classroom_id=1');
 await w.fetch(base+'api/truancy/advisor');
 const saved=await w.fetch(base+'api/alerts/55/review',{method:'POST',body:'{"state":"resolved"}'});
 assert.equal(saved.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/legacy-preview/advisor/alerts?classroom_id=1',
  base+'api/legacy-preview/advisor/truancy',
  base+'api/me',
  base+'api/legacy-preview/advisor/alerts/55/review'
 ]);
 assert.equal(calls[3].opts.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[3].opts.credentials,'same-origin');
 assert.ok(!calls[3].opts.headers.has('Authorization'));
});
test('server registers authenticated GET and POST routes for legacy menu',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(src,/LegacyAdvisorAlerts\.alerts\(db,u,uri\.searchParams\.get\('classroom_id'\)\)/);
 assert.match(src,/LegacyAdvisorAlerts\.truancyAdvisor\(db,u\)/);
 assert.match(src,/LegacyAdvisorAlerts\.review\(p,u,legacyReview\[1\],await reqBody\(req\)\)/);
});
