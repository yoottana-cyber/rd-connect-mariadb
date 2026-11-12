'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs');
const R=require('../src/rd-care-readiness-live.cjs');
const Schema=require('../scripts/schema.cjs');
const Server=require('../src/server.cjs');
const C=require('../src/core.cjs');
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_SECRET:'a'.repeat(64),RD_OPERATION_MODE:'live',
 RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
const admin={id:1,role:'admin'};
const base=env.RD_APP_MOUNT;
const TOKEN='f'.repeat(64);
function rig(opts={}){
 const sql=[],originals={one:D.one,rows:D.rows},counts={n:0};
 const rows=async(_db,q,args=[])=>{
  sql.push({q,args});
  assert.match(q,/^\s*SELECT\s/i,'only SELECT statements may execute');
  if(q.includes('information_schema.TABLES'))
   return (opts.tables||R.CORE).map(TABLE_NAME=>({TABLE_NAME}));
  if(q.includes('FROM notification_outbox GROUP BY state'))
   return [{state:'queued',n:4},{state:'sent',n:3},{state:'processing',n:1}];
  if(q.includes('SELECT c.id,c.label,c.grade,c.room FROM classrooms c'))
   return opts.roomGaps??[{id:41,label:'ม.1/1',grade:1,room:1},{id:42,label:'ม.1/2',grade:1,room:2}];
  if(q.includes('FROM accounts WHERE active=1 GROUP BY role'))return [
   {role:'admin',n:1},{role:'teacher',n:95},{role:'affairs',n:5},
   {role:'student',n:1751},{role:'guardian',n:620}];
  throw Error('unexpected rows query: '+q);
 };
 const one=async(_db,q,args=[])=>{
  sql.push({q,args});counts.n++;
  assert.match(q,/^\s*SELECT\s/i,'only SELECT statements may execute');
  if(q.includes('FROM sessions s JOIN accounts a'))
   return opts.session===false?null:{id:opts.role==='teacher'?9:1,
    role:opts.role||'admin',username:'TEST',display_name:'TEST',csrf_hash:'a'.repeat(64)};
  if(q.includes("setting_key='schema_sha256'"))return opts.checksumMissing?null:
   {setting_value:opts.schemaMismatch?'wrong':Schema.SHA};
  if(q.includes("role='admin'"))return {n:1};
  if(q.includes('FROM students WHERE active=1'))return {n:1751};
  if(q.includes('FROM classrooms WHERE active=1'))return {n:48};
  if(q.includes('AS student_wrong_role'))return {student_wrong_role:opts.badLinks||0,guardian_wrong_role:0};
  if(q.includes('FROM classroom_advisors ca')&&q.includes('a.active<>1'))return {n:opts.badAdvisors||0};
  if(q.includes('FROM classrooms c WHERE c.active=1 AND NOT EXISTS'))return {n:opts.emptyAdvisors||0};
  if(q.includes('FROM students s WHERE s.active=1 AND ('))return {n:opts.badEnrollments||0};
  if(q.includes('AS guardian_covered_students'))return {
   active_students:opts.students??1751,
   student_links:opts.studentLinks??1751,
   guardian_covered_students:opts.guardianCoverage??1751};
  if(q.includes('FROM late_records l'))return {n:opts.lateConflicts||0};
  if(q.includes('FROM behavior_incidents b')&&q.includes('LEFT JOIN period_attendance p'))
   return {n:opts.truancyConflicts||0};
  if(q.includes('FROM score_entries e LEFT JOIN behavior_incidents b'))
   return {n:opts.orphanConduct||0};
  if(q.includes('AS inconsistent_incidents'))
   return {n:opts.scoreIncidentMismatch||0};
  if(q.includes('AS over_adjusted'))return {n:opts.scoreConflicts||0};
  throw Error('unexpected one query: '+q);
 };
 D.one=one;D.rows=rows;
 return {sql,calls:counts,restore(){D.one=originals.one;D.rows=originals.rows}};
}
test('admin readiness returns aggregate counts, verified signals and no personal student records',async()=>{
 const mock=rig();
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.ok,true);
  assert.equal(report.production_accepted,false,'field acceptance is never automatic');
  assert.equal(report.operational_mode,'live');
  assert.equal(report.sql_writes,false);
  assert.equal(report.readiness,'WARNINGS_PRESENT');
  assert.equal(report.check_summary.FAIL,0);
  assert.equal(report.check_summary.UNKNOWN,0);
  assert.ok(report.check_summary.WARN>0);
  assert.equal(report.counts.students,1751);
  assert.equal(report.counts.classrooms,48);
  assert.equal(report.counts.push_queued,4);
  assert.deepEqual(report.checks.find(x=>x.id==='ACTIVE_ROSTER').detail,{students:1751,classrooms:48});
  assert.equal(report.checks.find(x=>x.id==='PORTAL_LINK_COVERAGE').detail.students_without_student_account,0);
  assert.deepEqual(report.checks.find(x=>x.id==='PUSH_OUTBOX').detail.states,{queued:4,sent:3,processing:1});
  assert.equal(report.checks.find(x=>x.id==='SCHEMA_CHECKSUM').status,'PASS');
  assert.equal(report.checks.find(x=>x.id==='SCORE_ADJUSTMENT_BALANCE').status,'PASS');
  assert.equal(report.checks.find(x=>x.id==='BEHAVIOR_SCORE_LEDGER').status,'PASS');
  assert.equal(report.checks.find(x=>x.id==='BEHAVIOR_SCORE_LEDGER').detail.orphan_active_conduct_scores,0);
  assert.equal(report.checks.find(x=>x.id==='PUSH_CONFIGURATION').status,'WARN');
  const output=JSON.stringify(report);
  assert.doesNotMatch(output,/student_no|full_name|password|endpoint|subscription_id|token|csrf/);
  assert.ok(mock.sql.every(x=>/^\s*SELECT/i.test(x.q)));
 }finally{mock.restore()}
});
test('data and schema conflicts are counted, not silently turned into healthy zero totals',async()=>{
 const mock=rig({schemaMismatch:true,badLinks:2,lateConflicts:1,scoreConflicts:4});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.equal(report.checks.find(x=>x.id==='SCHEMA_CHECKSUM').status,'FAIL');
  assert.equal(report.checks.find(x=>x.id==='ACCOUNT_LINK_ROLES').status,'FAIL');
  assert.equal(report.checks.find(x=>x.id==='ACCOUNT_LINK_ROLES').detail.mismatched_links,2);
  assert.equal(report.checks.find(x=>x.id==='QR_LATE_DAILY_STATUS').status,'WARN');
  assert.equal(report.checks.find(x=>x.id==='SCORE_ADJUSTMENT_BALANCE').status,'FAIL');
  assert.equal(report.counts.over_adjusted_students,4);
 }finally{mock.restore()}
});
test('optional query or database error is UNKNOWN without exposing SQL error or secrets',async()=>{
 const mock=rig();
 const old=D.one;
 D.one=async(db,sql,args)=>{
  if(sql.includes('AS over_adjusted'))throw Error('private-db-connection@example');
  return old(db,sql,args);
 };
 try{
  const report=await R.scan({},admin,env);
  const c=report.checks.find(x=>x.id==='SCORE_ADJUSTMENT_BALANCE');
  assert.equal(c.status,'UNKNOWN');
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.doesNotMatch(JSON.stringify(report),/private-db-connection@example/);
 }finally{mock.restore()}
});
test('non-admin cannot run even first schema or aggregate query',async()=>{
 const mock=rig();
 try{
  for(const user of [{role:'teacher',id:3},{role:'affairs',id:4},{role:'guardian',id:5},{role:'student',id:6}]){
   await assert.rejects(()=>R.scan({},user,env),{status:403});
  }
  assert.equal(mock.sql.length,0);
 }finally{mock.restore()}
});
async function apiCall(mock,{role='admin',cookie=true,method='GET',route='readiness'}={}){
 const raw=base+'/api/admin/rd-care/'+route;
 const request={url:raw,method,headers:cookie?{cookie:'rd_session='+TOKEN}:{}};
 const output={};
 const response={writeHead(status,headers){output.status=status;output.headers=headers},
  end(body){output.body=JSON.parse(String(body||'{}'))}};
 await Server.handle(request,response,{p:{getConnection:async()=>({release(){}})},cfg:Server.config(env)});
 return output;
}
test('HTTP report requires real admin cookie, does not accept anonymous, teacher or POST',async()=>{
 const mock=rig();
 try{
  const anonymous=await apiCall(mock,{cookie:false});
  assert.equal(anonymous.status,401);
  assert.equal(mock.sql.some(x=>x.q.includes('information_schema')),false);
  const adminResult=await apiCall(mock);
  assert.equal(adminResult.status,200);
  assert.equal(adminResult.body.report,'RD_CARE_READ_ONLY_ADMIN_READINESS_V1');
  assert.equal(adminResult.headers['Cache-Control'],'no-store');
  assert.equal(adminResult.body.production_accepted,false);
 }finally{mock.restore()}
 const teacher=rig({role:'teacher'});
 try{
  const denied=await apiCall(teacher);
  assert.equal(denied.status,403);
  assert.equal(teacher.sql.some(x=>x.q.includes('information_schema')),false);
 }finally{teacher.restore()}
});
test('readiness module and HTTP route never create writes or disclose account identities',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-readiness-live.cjs'),'utf8');
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(src,/S\.admin\(user\)/);
 assert.doesNotMatch(src,/\b(?:INSERT INTO|UPDATE\s+accounts|DELETE FROM|ALTER TABLE|DROP TABLE)\b/i);
 assert.match(server,/if\(uri\.pathname==='\/api\/admin\/rd-care\/readiness'&&req\.method==='GET'\)/);
 assert.match(server,/rd-care-readiness-live\.cjs/);
});

test('read-only per-role readiness detects invalid advisors and mismatched enrollments',async()=>{
 const mock=rig({badAdvisors:2,emptyAdvisors:1,badEnrollments:3});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.equal(report.checks.find(x=>x.id==='ACTIVE_ACCOUNT_ROLES').status,'PASS');
  assert.equal(report.counts.active_roles.teacher,95);
  assert.equal(report.checks.find(x=>x.id==='ADVISOR_ACCESS_LINKS').status,'FAIL');
  assert.equal(report.counts.invalid_advisor_accounts,2);
  assert.equal(report.counts.rooms_without_active_advisors,1);
  assert.equal(report.checks.find(x=>x.id==='ACTIVE_ENROLLMENT_CONSISTENCY').status,'FAIL');
  assert.equal(report.counts.active_enrollment_conflicts,3);
  assert.equal(report.checks.find(x=>x.id==='PORTAL_LINK_COVERAGE').status,'PASS');
  assert.equal(report.counts.portal_student_links,1751);
  const enrol=mock.sql.find(x=>x.q.includes('FROM students s WHERE s.active=1 AND ('));
  assert.ok(enrol);
  assert.match(enrol.q,/student_enrollments/);
  assert.equal(enrol.args.length,4);
  assert.ok(enrol.args.every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)));
  assert.equal(new Set(enrol.args).size,1);
  assert.ok(mock.sql.every(x=>/^\s*SELECT/.test(x.q)));
 }finally{mock.restore()}
});
test('unassigned rooms and zero linked portal accounts show WARN, never fabricated success',async()=>{
 const mock=rig({emptyAdvisors:3,studentLinks:0,guardianCoverage:0});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(x=>x.id==='ADVISOR_ACCESS_LINKS').status,'WARN');
  assert.equal(report.checks.find(x=>x.id==='PORTAL_LINK_COVERAGE').status,'WARN');
  assert.equal(report.counts.rooms_without_active_advisors,3);
  assert.equal(report.counts.portal_guardian_covered_students,0);
  assert.equal(report.production_accepted,false);
 }finally{mock.restore()}
});
test('missing enrollment table reports UNKNOWN rather than passing role-level consistency',async()=>{
 const missing=R.CORE.filter(t=>t!=='student_enrollments');
 const mock=rig({tables:missing});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(x=>x.id==='ACTIVE_ENROLLMENT_CONSISTENCY').status,'UNKNOWN');
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
 }finally{mock.restore()}
});


test('warnings remain visible in aggregate without labeling partial portal links fully ready',async()=>{
 const mock=rig({guardianCoverage:650});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(c=>c.id==='PORTAL_LINK_COVERAGE').status,'WARN');
  assert.equal(report.readiness,'WARNINGS_PRESENT');
  assert.equal(report.counts.portal_students_without_accounts,0);
  assert.equal(report.counts.portal_students_without_guardian,1101);
  const summary=report.check_summary;
  assert.equal(summary.PASS+summary.WARN+summary.FAIL+summary.UNKNOWN,report.checks.length);
  assert.equal(summary.FAIL,0);
  assert.equal(summary.UNKNOWN,0);
 }finally{mock.restore()}
});
test('missing schema checksum is UNKNOWN, not falsely reported as a mismatch',async()=>{
 const mock=rig({checksumMissing:true});
 try{
  const report=await R.scan({},admin,env);
  const check=report.checks.find(c=>c.id==='SCHEMA_CHECKSUM');
  assert.equal(check.status,'UNKNOWN');
  assert.equal(check.detail.reason,'checksum_not_recorded');
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.equal(report.check_summary.UNKNOWN,1);
 }finally{mock.restore()}
});
test('unlinked portal accounts are counted without asserting that every family must have an account',async()=>{
 const mock=rig({studentLinks:1200,guardianCoverage:1100});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(c=>c.id==='PORTAL_LINK_COVERAGE').status,'WARN');
  assert.equal(report.counts.portal_students_without_accounts,551);
  assert.equal(report.counts.portal_students_without_guardian,651);
  assert.equal(report.production_accepted,false);
 }finally{mock.restore()}
});
test('invalid portal aggregate counts report UNKNOWN rather than negative missing-account counts',async()=>{
 const mock=rig({studentLinks:3000});
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(c=>c.id==='PORTAL_LINK_COVERAGE').status,'UNKNOWN');
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.equal(Object.hasOwn(report.counts,'portal_students_without_accounts'),false);
 }finally{mock.restore()}
});


test('advisor gap list is read-only, uses same active-role rule, and contains room labels only',async()=>{
 const mock=rig();
 try{
  const data=await R.advisorGaps({},admin);
  assert.equal(data.report,'RD_CARE_ADVISOR_GAPS_READ_ONLY_V1');
  assert.equal(data.read_only,true);
  assert.deepEqual(data.items,[
   {id:'41',label:'ม.1/1',grade:1,room:1},
   {id:'42',label:'ม.1/2',grade:1,room:2}
  ]);
  assert.equal(data.more,false);
  const sql=mock.sql.find(x=>x.q.includes('SELECT c.id,c.label,c.grade,c.room FROM classrooms c'));
  assert.ok(sql);
  assert.match(sql.q,/a\.active=1 AND a\.role IN \('admin','teacher','affairs'\)/);
  assert.match(sql.q,/WHERE ca\.classroom_id=c\.id/);
  assert.match(sql.q,/ORDER BY c\.grade,c\.room,c\.id LIMIT 201/);
  assert.ok(mock.sql.every(x=>/^\s*SELECT/.test(x.q)));
  assert.doesNotMatch(JSON.stringify(data),/student_no|full_name|password|username|account_id/);
 }finally{mock.restore()}
});
test('advisor gap list enforces Admin before any SQL and returns bounded results',async()=>{
 const many=Array.from({length:201},(_,i)=>({id:i+1,label:'ห้อง '+(i+1),grade:1,room:i+1}));
 const mock=rig({roomGaps:many});
 try{
  for(const u of [{role:'teacher',id:4},{role:'affairs',id:5},{role:'student',id:6},{role:'guardian',id:7}]){
   await assert.rejects(()=>R.advisorGaps({},u),{status:403});
  }
  assert.equal(mock.sql.length,0);
  const data=await R.advisorGaps({},admin);
  assert.equal(data.items.length,200);
  assert.equal(data.more,true);
 }finally{mock.restore()}
});
test('HTTP advisor gap endpoint accepts Admin GET only and never writes to DB',async()=>{
 const mock=rig();
 try{
  const anonymous=await apiCall(mock,{cookie:false,route:'advisor-gaps'});
  assert.equal(anonymous.status,401);
  const out=await apiCall(mock,{route:'advisor-gaps'});
  assert.equal(out.status,200);
  assert.equal(out.body.report,'RD_CARE_ADVISOR_GAPS_READ_ONLY_V1');
  assert.equal(out.body.items.length,2);
  assert.equal(out.headers['Cache-Control'],'no-store');
  const post=await apiCall(mock,{route:'advisor-gaps',method:'POST'});
  assert.notEqual(post.status,200);
 }finally{mock.restore()}
 const mockTeacher=rig({role:'teacher'});
 try{
  const forbidden=await apiCall(mockTeacher,{route:'advisor-gaps'});
  assert.equal(forbidden.status,403);
  assert.equal(mockTeacher.sql.some(x=>x.q.includes('SELECT c.id,c.label,c.grade,c.room')),false);
 }finally{mockTeacher.restore()}
});


test('post-write score ledger flags active conduct linked to void incidents and mismatched incident points',async()=>{
 const mock=rig({orphanConduct:3,scoreIncidentMismatch:2});
 try{
  const r=await R.scan({},admin,env);
  const check=r.checks.find(x=>x.id==='BEHAVIOR_SCORE_LEDGER');
  assert.ok(check);
  assert.equal(check.status,'FAIL');
  assert.deepEqual(check.detail,{orphan_active_conduct_scores:3,incidents_with_score_mismatch:2});
  assert.equal(r.counts.orphan_active_conduct_scores,3);
  assert.equal(r.counts.incidents_with_score_mismatch,2);
  assert.equal(r.readiness,'REQUIRES_INVESTIGATION');
  const probes=mock.sql.filter(x=>x.q.includes('score_entries e')||x.q.includes('AS inconsistent_incidents'));
  assert.equal(probes.length,2);
  assert.ok(probes.every(x=>/^\s*SELECT/.test(x.q)));
  assert.ok(probes[0].q.includes("e.is_void=0 AND e.score_type='conduct'"));
  assert.match(probes[1].q,/WHERE b.is_void=0/,
   'zero-point warnings must be checked; zero points with no ledger should pass');
  assert.ok(probes[1].q.includes('SUM(CASE WHEN'));
  assert.equal(r.production_accepted,false);
 }finally{mock.restore()}
});
test('score-ledger SQL read error is UNKNOWN without disclosing private error text',async()=>{
 const mock=rig();
 const old=D.one;
 D.one=async(db,sql,args)=>{
  if(sql.includes('AS inconsistent_incidents'))throw Error('PRIVATE_MARIADB_HOST');
  return old(db,sql,args);
 };
 try{
  const r=await R.scan({},admin,env);
  assert.equal(r.checks.find(x=>x.id==='BEHAVIOR_SCORE_LEDGER').status,'UNKNOWN');
  assert.equal(r.readiness,'REQUIRES_INVESTIGATION');
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE_MARIADB_HOST/);
 }finally{mock.restore()}
});

test('read-only readiness detects truancy conflicts against daily and period attendance',async()=>{
 const mock=rig({truancyConflicts:2});
 try{
  const report=await R.scan({},admin,env);
  const check=report.checks.find(c=>c.id==='TRUANCY_ATTENDANCE_CONSISTENCY');
  assert.equal(check.status,'FAIL');
  assert.equal(check.detail.records,2);
  assert.equal(report.counts.truancy_attendance_conflicts,2);
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  const query=mock.sql.find(x=>x.q.includes('LEFT JOIN period_attendance p'));
  assert.ok(query);
  assert.match(query.q,/b.source='truancy' AND b.is_void=0/);
  assert.match(query.q,/p.status<>'absent'/);
  assert.match(query.q,/d.status='absent'/);
  assert.ok(mock.sql.every(x=>/^\\s*SELECT/i.test(x.q)));
 }finally{mock.restore()}
});
test('missing daily or period table leaves cross-check UNKNOWN and does not fabricate PASS',async()=>{
 const mock=rig({tables:R.CORE.filter(x=>x!=='period_attendance')});
 try{
  const report=await R.scan({},admin,env);
  const check=report.checks.find(c=>c.id==='TRUANCY_ATTENDANCE_CONSISTENCY');
  assert.equal(check.status,'UNKNOWN');
  assert.equal(check.detail.reason,'required_table_unavailable');
  assert.equal(report.readiness,'REQUIRES_INVESTIGATION');
  assert.equal(mock.sql.some(x=>x.q.includes('LEFT JOIN period_attendance p')),false);
 }finally{mock.restore()}
});
test('read-only ledger probe also includes warning-only incidents so phantom deduction can be found',async()=>{
 const mock=rig();
 try{
  const report=await R.scan({},admin,env);
  assert.equal(report.checks.find(c=>c.id==='BEHAVIOR_SCORE_LEDGER').status,'PASS');
  const sql=mock.sql.find(x=>x.q.includes('AS inconsistent_incidents'));
  assert.ok(sql);
  assert.match(sql.q,/WHERE b.is_void=0/);
  assert.doesNotMatch(sql.q,/WHERE b.is_void=0 AND b.points_applied>0/);
  assert.match(sql.q,/COALESCE\\(SUM\\(CASE WHEN e.score_type='conduct'/);
 }finally{mock.restore()}
});
