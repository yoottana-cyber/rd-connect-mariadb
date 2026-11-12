'use strict';
// RD Care — privileged, READ-ONLY school readiness signals.
// Never write SQL, enumerate a student's personal records or expose secrets.
// Automated checks alone MUST NOT be reported as production acceptance.
const D=require('./database.cjs');
const C=require('./core.cjs');
const S=require('./service.cjs');
const Schema=require('../scripts/schema.cjs');
const Push=require('./legacy-push-delivery-live.cjs');
const CORE=Object.freeze(['accounts','sessions','classrooms','students',
 'classroom_advisors','student_enrollments','student_account_links','guardian_student_links',
 'daily_attendance','period_attendance','late_records',
 'behavior_incidents','score_entries','notification_outbox',
 'push_subscriptions','app_settings','audit_logs']);
const result=(id,status,detail={})=>({id,status,detail});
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
  // Missing record means an unverified install, not evidence of a mismatch.
  if(r?.setting_value==null||r.setting_value==='')return {
   status:'UNKNOWN',detail:{reason:'checksum_not_recorded'}};
  return {status:r.setting_value===Schema.SHA?'PASS':'FAIL',
   detail:{matches_current_app:r.setting_value===Schema.SHA}};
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
 await check('ACTIVE_ACCOUNT_ROLES',async()=>{
  if(!tables?.has('accounts'))return {status:'UNKNOWN'};
  const groups=await D.rows(db,
   'SELECT role,COUNT(*) AS n FROM accounts WHERE active=1 GROUP BY role');
  const totals={admin:0,teacher:0,affairs:0,student:0,guardian:0};
  for(const row of groups){
   const role=String(row.role);
   if(Object.hasOwn(totals,role))totals[role]=integer(row);
  }
  counts.active_roles=totals;
  const staff=totals.teacher+totals.affairs;
  return {status:staff>0?'PASS':'WARN',detail:{roles:totals}};
 });
 await check('ADVISOR_ACCESS_LINKS',async()=>{
  if(['accounts','classrooms','classroom_advisors'].some(t=>!tables?.has(t)))
   return {status:'UNKNOWN'};
  const [invalid,unassigned]=await Promise.all([
   D.one(db,[
    'SELECT COUNT(*) AS n FROM classroom_advisors ca',
    'JOIN accounts a ON a.id=ca.teacher_id',
    'JOIN classrooms c ON c.id=ca.classroom_id',
    "WHERE c.active=1 AND (a.active<>1 OR a.role NOT IN ('admin','teacher','affairs'))"
   ].join(' ')),
   D.one(db,[
    'SELECT COUNT(*) AS n FROM classrooms c WHERE c.active=1 AND NOT EXISTS',
    '(SELECT 1 FROM classroom_advisors ca JOIN accounts a',
    'ON a.id=ca.teacher_id AND a.active=1',
    "AND a.role IN ('admin','teacher','affairs') WHERE ca.classroom_id=c.id)"
   ].join(' '))
  ]);
  counts.invalid_advisor_accounts=integer(invalid);
  counts.rooms_without_active_advisors=integer(unassigned);
  return {status:counts.invalid_advisor_accounts?'FAIL':
   counts.rooms_without_active_advisors?'WARN':'PASS',
   detail:{invalid_accounts:counts.invalid_advisor_accounts,
    rooms_without_active_advisors:counts.rooms_without_active_advisors}};
 });
 await check('ACTIVE_ENROLLMENT_CONSISTENCY',async()=>{
  if(['students','student_enrollments','classrooms'].some(t=>!tables?.has(t)))
   return {status:'UNKNOWN'};
  // Use the school-local day: the MariaDB server clock may be UTC.
  const day=C.bkkNow().day;
  const r=await D.one(db,[
   'SELECT COUNT(*) AS n FROM students s',
   'WHERE s.active=1 AND (',
   '(SELECT COUNT(*) FROM student_enrollments e WHERE e.student_id=s.id',
   'AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)',
   'AND e.classroom_id=s.classroom_id)<>1',
   'OR EXISTS (SELECT 1 FROM student_enrollments e WHERE e.student_id=s.id',
   'AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)',
   'AND e.classroom_id<>s.classroom_id))'
  ].join(' '),[day,day,day,day]);
  counts.active_enrollment_conflicts=integer(r);
  return {status:counts.active_enrollment_conflicts?'FAIL':'PASS',
   detail:{students_with_conflict:counts.active_enrollment_conflicts}};
 });
 await check('PORTAL_LINK_COVERAGE',async()=>{
  if(['accounts','students','student_account_links','guardian_student_links'].some(t=>!tables?.has(t)))
   return {status:'UNKNOWN'};
  const row=await D.one(db,[
   'SELECT',
   '(SELECT COUNT(*) FROM students s WHERE s.active=1) AS active_students,',
   '(SELECT COUNT(*) FROM student_account_links sl',
   "JOIN accounts a ON a.id=sl.account_id AND a.active=1 AND a.role='student'",
   'JOIN students s ON s.id=sl.student_id AND s.active=1) AS student_links,',
   '(SELECT COUNT(DISTINCT gl.student_id) FROM guardian_student_links gl',
   "JOIN accounts a ON a.id=gl.guardian_id AND a.active=1 AND a.role='guardian'",
   'JOIN students s ON s.id=gl.student_id AND s.active=1) AS guardian_covered_students'
  ].join(' '));
  const activeStudents=integer(row,'active_students');
  counts.portal_student_links=integer(row,'student_links');
  counts.portal_guardian_covered_students=integer(row,'guardian_covered_students');
  if(counts.portal_student_links>activeStudents||
     counts.portal_guardian_covered_students>activeStudents)
   throw Error('untrusted_coverage');
  counts.portal_students_without_accounts=activeStudents-counts.portal_student_links;
  counts.portal_students_without_guardian=activeStudents-counts.portal_guardian_covered_students;
  // Guardian enrollment is optional at some schools, so this is a review,
  // never a failure or a claim that the portal account is malfunctioning.
  return {status:counts.portal_students_without_accounts||
    counts.portal_students_without_guardian?'WARN':'PASS',
   detail:{active_students:activeStudents,student_links:counts.portal_student_links,
    guardian_covered_students:counts.portal_guardian_covered_students,
    students_without_student_account:counts.portal_students_without_accounts,
    students_without_linked_guardian:counts.portal_students_without_guardian}};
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
 // Cross-check the committed score/incident ledger after edits and voids.
 // A voided incident with an active conduct score, or an active incident whose
 // applied points disagree with its active scores, merits Admin investigation.
 await check('BEHAVIOR_SCORE_LEDGER',async()=>{
  if(!tables?.has('behavior_incidents')||!tables.has('score_entries'))
   return {status:'UNKNOWN'};
  const [orphans,imbalanced]=await Promise.all([
   D.one(db,[
    'SELECT COUNT(*) AS n FROM score_entries e',
    'LEFT JOIN behavior_incidents b ON b.id=e.incident_id',
    "WHERE e.is_void=0 AND e.score_type='conduct'",
    'AND (e.incident_id IS NULL OR b.id IS NULL OR b.is_void<>0 OR b.student_id<>e.student_id)'
   ].join(' ')),
   D.one(db,[
    'SELECT COUNT(*) AS n FROM (',
    'SELECT b.id FROM behavior_incidents b',
    'LEFT JOIN score_entries e ON e.incident_id=b.id AND e.is_void=0',
    'WHERE b.is_void=0',
    'GROUP BY b.id,b.points_applied',
    "HAVING COALESCE(SUM(CASE WHEN e.score_type='conduct' THEN e.points ELSE 0 END),0)<>b.points_applied",
    "OR COALESCE(SUM(CASE WHEN e.score_type<>'conduct' THEN 1 ELSE 0 END),0)>0",
    ') AS inconsistent_incidents'
   ].join(' '))
  ]);
  counts.orphan_active_conduct_scores=integer(orphans);
  counts.incidents_with_score_mismatch=integer(imbalanced);
  return {status:counts.orphan_active_conduct_scores||
    counts.incidents_with_score_mismatch?'FAIL':'PASS',
   detail:{orphan_active_conduct_scores:counts.orphan_active_conduct_scores,
    incidents_with_score_mismatch:counts.incidents_with_score_mismatch}};
 });
 // Cross-check attendance records against the active truancy incidents
 // created by periodWrite. Daily absence voids per-period truancy records;
 // an active one with missing/changed period status is a ledger discrepancy.
 await check('TRUANCY_ATTENDANCE_CONSISTENCY',async()=>{
  if(['behavior_incidents','daily_attendance','period_attendance'].some(t=>!tables?.has(t)))
   return {status:'UNKNOWN',detail:{reason:'required_table_unavailable'}};
  const row=await D.one(db,[
   'SELECT COUNT(*) AS n FROM behavior_incidents b',
   'LEFT JOIN period_attendance p ON p.student_id=b.student_id',
   'AND p.timetable_id=b.timetable_id AND p.school_date=b.school_date',
   'LEFT JOIN daily_attendance d ON d.student_id=b.student_id AND d.school_date=b.school_date',
   "WHERE b.source='truancy' AND b.is_void=0",
   "AND (p.student_id IS NULL OR p.status<>'absent' OR d.status='absent')"
  ].join(' '));
  counts.truancy_attendance_conflicts=integer(row);
  return {status:counts.truancy_attendance_conflicts?'FAIL':'PASS',
   detail:{records:counts.truancy_attendance_conflicts}};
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
 const statusCounts={PASS:0,WARN:0,FAIL:0,UNKNOWN:0};
 for(const c of checks)if(Object.hasOwn(statusCounts,c.status))statusCounts[c.status]++;
 const readiness=statusCounts.FAIL||statusCounts.UNKNOWN?'REQUIRES_INVESTIGATION':
  statusCounts.WARN?'WARNINGS_PRESENT':'REQUIRES_REAL_USER_ACCEPTANCE';
 return {ok:true,system:'RD Care โรงเรียนรัษฎา',
  report:'RD_CARE_READ_ONLY_ADMIN_READINESS_V1',
  checked_at:new Date().toISOString(),
  audit_scope:'read_only_aggregate_checks',
  sql_writes:false,student_personal_data_returned:false,
  operational_mode:env.RD_OPERATION_MODE==='live'?'live':'lab',
  readiness,check_summary:statusCounts,
  production_accepted:false,
  counts,checks,
  note:'This report checks selected database invariants only. Verify real login, all five roles, save flows and handset Push separately.'};
}

/**
 * Return at most 200 active room labels lacking any eligible adviser.
 * Called only after an explicit Admin click; never expose student/staff details.
 * Mirrors the ADVISOR_ACCESS_LINKS count's active-role predicate.
 */
async function advisorGaps(db,user){
 S.admin(user);
 const records=await D.rows(db,[
  'SELECT c.id,c.label,c.grade,c.room FROM classrooms c',
  'WHERE c.active=1 AND NOT EXISTS (',
  'SELECT 1 FROM classroom_advisors ca JOIN accounts a',
  "ON a.id=ca.teacher_id AND a.active=1 AND a.role IN ('admin','teacher','affairs')",
  'WHERE ca.classroom_id=c.id)',
  'ORDER BY c.grade,c.room,c.id LIMIT 201'
 ].join(' '));
 if(!Array.isArray(records))throw Error('invalid_advisor_room_rows');
 const items=records.slice(0,200).map(row=>{
  const id=String(row.id),grade=Number(row.grade),room=Number(row.room);
  if(!/^\d{1,20}$/.test(id)||!Number.isSafeInteger(grade)||
    !Number.isSafeInteger(room)||grade<1||room<1)throw Error('invalid_advisor_room');
  return {id,label:String(row.label),grade,room};
 });
 return {ok:true,report:'RD_CARE_ADVISOR_GAPS_READ_ONLY_V1',
  read_only:true,items,more:records.length>200};
}
module.exports={scan,advisorGaps,CORE,integer};
