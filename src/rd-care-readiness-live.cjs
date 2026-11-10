'use strict';
// RD Care — privileged, READ-ONLY school readiness signals.
// Never write SQL, enumerate a student's personal records or expose secrets.
// Automated checks alone MUST NOT be reported as production acceptance.
const D=require('./database.cjs');
const S=require('./service.cjs');
const Schema=require('../scripts/schema.cjs');
const Push=require('./legacy-push-delivery-live.cjs');
const CORE=Object.freeze(['accounts','sessions','classrooms','students',
 'classroom_advisors','student_account_links','guardian_student_links',
 'daily_attendance','period_attendance','late_records',
 'behavior_incidents','score_entries','notification_outbox',
 'push_subscriptions','app_settings','audit_logs']);
const result=(id,status,detail={})=>({id,status,...detail});
const integer=(row,key='n')=>{
 const x=Number(row?.[key]);
 if(!Number.isSafeInteger(x)||x<0)throw Error('untrusted_aggregate');
 return x;
};
async function scan(db,user,env=process.env){
 S.admin(user); // before the first SQL statement
 const checks=[],counts={};
 async function check(id,fn){
  try{const x=await fn();checks.push(result(id,x.status,x.detail));}
  catch{checks.push(result(id,'UNKNOWN',{reason:'read_only_query_failed'}));}
 }
 let tables=null;
 await check('REQUIRED_TABLES',async()=>{
  const rows=await D.rows(db,
   'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  tables=new Set(rows.map(x=>String(x.TABLE_NAME)));
  const absent=CORE.filter(n=>!tables.has(n));
  counts.tables=tables.size;
  return {status:absent.length?'FAIL':'PASS',
   detail:{required:CORE.length,missing:absent}};
 });
 await check('SCHEMA_CHECKSUM',async()=>{
  if(!tables?.has('app_settings'))return {status:'UNKNOWN',detail:{reason:'settings_table_unavailable'}};
  const r=await D.one(db,
   "SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
  return {status:r?.setting_value===Schema.SHA?'PASS':'FAIL',
   detail:{matches_current_app:r?.setting_value===Schema.SHA}};
 });
 await check('ACTIVE_ADMIN',async()=>{
  if(!tables?.has('accounts'))return {status:'UNKNOWN'};
  const row=await D.one(db,
   "SELECT COUNT(*) AS n FROM accounts WHERE active=1 AND role='admin'");
  counts.active_admins=integer(row);
  return {status:counts.active_admins>0?'PASS':'FAIL',detail:{count:counts.active_admins}};
 });
 await check('ACTIVE_ROSTER',async()=>{
  if(!tables?.has('students')||!tables.has('classrooms'))return {status:'UNKNOWN'};
  const [students,rooms]=await Promise.all([
   D.one(db,'SELECT COUNT(*) AS n FROM students WHERE active=1'),
   D.one(db,'SELECT COUNT(*) AS n FROM classrooms WHERE active=1')
  ]);
  counts.students=integer(students);counts.classrooms=integer(rooms);
  return {status:counts.students&&counts.classrooms?'PASS':'WARN',
   detail:{students:counts.students,classrooms:counts.classrooms}};
 });
 await check('ACCOUNT_LINK_ROLES',async()=>{
  if(['accounts','student_account_links','guardian_student_links'].some(t=>!tables?.has(t)))
   return {status:'UNKNOWN'};
  const row=await D.one(db,[
   'SELECT',
   "(SELECT COUNT(*) FROM student_account_links sl JOIN accounts a ON a.id=sl.account_id WHERE a.active=1 AND a.role<>'student') AS student_wrong_role,",
   "(SELECT COUNT(*) FROM guardian_student_links gl JOIN accounts a ON a.id=gl.guardian_id WHERE a.active=1 AND a.role<>'guardian') AS guardian_wrong_role"
  ].join(' '));
  counts.active_wrong_role_links=integer(row,'student_wrong_role')+integer(row,'guardian_wrong_role');
  return {status:counts.active_wrong_role_links?'FAIL':'PASS',
   detail:{mismatched_links:counts.active_wrong_role_links}};
 });
 await check('QR_LATE_DAILY_STATUS',async()=>{
  if(!tables?.has('late_records')||!tables.has('daily_attendance'))return {status:'UNKNOWN'};
  const row=await D.one(db,[
   'SELECT COUNT(*) AS n FROM late_records l',
   'LEFT JOIN daily_attendance d ON d.student_id=l.student_id AND d.school_date=l.school_date',
   "WHERE l.state='approved' AND (d.id IS NULL OR d.status<>'late')"
  ].join(' '));
  counts.approved_late_without_daily=integer(row);
  return {status:counts.approved_late_without_daily?'WARN':'PASS',
   detail:{records:counts.approved_late_without_daily}};
 });
 await check('SCORE_ADJUSTMENT_BALANCE',async()=>{
  if(!tables?.has('score_entries'))return {status:'UNKNOWN'};
  const row=await D.one(db,[
   'SELECT COUNT(*) AS n FROM (',
   "SELECT student_id FROM score_entries WHERE is_void=0 AND score_type IN ('conduct','adjustment')",
   'GROUP BY student_id',
   "HAVING SUM(CASE WHEN score_type='adjustment' THEN points ELSE 0 END)>",
   "SUM(CASE WHEN score_type='conduct' THEN points ELSE 0 END)",
   ') AS over_adjusted'
  ].join(' '));
  counts.over_adjusted_students=integer(row);
  return {status:counts.over_adjusted_students?'FAIL':'PASS',
   detail:{students_with_conflict:counts.over_adjusted_students}};
 });
 await check('PUSH_CONFIGURATION',async()=>{
  const push=Push.readiness(env);
  return {status:push.ready?'PASS':'WARN',
   detail:{dispatch_configured:push.ready,reason:push.ready?'ready':push.code}};
 });
 await check('PUSH_OUTBOX',async()=>{
  if(!tables?.has('notification_outbox'))return {status:'UNKNOWN'};
  const r=await D.rows(db,
   'SELECT state,COUNT(*) AS n FROM notification_outbox GROUP BY state');
  const states={};
  for(const x of r){
   const key=String(x.state);
   if(!['queued','processing','sent','failed'].includes(key))continue;
   states[key]=integer(x);
  }
  counts.push_queued=states.queued||0;
  counts.push_processing=states.processing||0;
  return {status:'PASS',detail:{states}};
 });
 const attention=checks.some(c=>['FAIL','UNKNOWN'].includes(c.status));
 return {ok:true,system:'RD Care โรงเรียนรัษฎา',
  report:'RD_CARE_READ_ONLY_ADMIN_READINESS_V1',
  checked_at:new Date().toISOString(),
  audit_scope:'read_only_aggregate_checks',
  sql_writes:false,student_personal_data_returned:false,
  operational_mode:env.RD_OPERATION_MODE==='live'?'live':'lab',
  readiness:attention?'REQUIRES_INVESTIGATION':'REQUIRES_REAL_USER_ACCEPTANCE',
  production_accepted:false,
  counts,checks,
  note:'This report checks selected database invariants only. Verify real login, all five roles, save flows and handset Push separately.'};
}
module.exports={scan,CORE,integer};
