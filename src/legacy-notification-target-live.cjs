'use strict';
// Resolve original UI deep-link targets using real MariaDB records.
// No write, no fallback to another student, and no authorization by URL alone.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const STAFF_KINDS=new Set(['late','truancy','attendance_review']);
const PORTAL_KINDS=new Set(['late','truancy']);
const day="DATE_FORMAT(%COLUMN%,'%Y-%m-%d')";
function definition(kind){
 if(kind==='late')return {
  joins:[
   'FROM late_records l JOIN students s ON s.id=l.student_id',
   'JOIN student_enrollments e ON e.student_id=s.id AND e.start_date<=l.school_date AND (e.end_date IS NULL OR e.end_date>l.school_date)',
   'JOIN classrooms c ON c.id=e.classroom_id'
  ].join(' '),
  select:[
   'l.id,l.student_id,c.id AS classroom_id,s.full_name,c.label AS classroom_label,',
   day.replace('%COLUMN%','l.school_date')+' AS school_date,',
   "DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at"
  ].join(' '),
  where:["l.id=?","l.state='approved'","s.active=1","c.active=1"],
  alias:'l'
 };
 if(kind==='truancy')return {
  joins:[
   'FROM behavior_incidents b JOIN students s ON s.id=b.student_id',
   'JOIN timetables t ON t.id=b.timetable_id',
   'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=t.classroom_id AND e.start_date<=b.school_date AND (e.end_date IS NULL OR e.end_date>b.school_date)',
   'JOIN classrooms c ON c.id=e.classroom_id'
  ].join(' '),
  select:['b.id,b.student_id,c.id AS classroom_id,s.full_name,c.label AS classroom_label,',
   day.replace('%COLUMN%','b.school_date')+' AS school_date,',
   't.period_start AS period,t.subject,t.subject_code'].join(' '),
  where:["b.id=?","b.source='truancy'","b.is_void=0","s.active=1","c.active=1"],
  alias:'b'
 };
 return {
  joins:[
   'FROM period_attendance p JOIN students s ON s.id=p.student_id',
   'JOIN timetables t ON t.id=p.timetable_id',
   'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=t.classroom_id AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date)',
   'JOIN classrooms c ON c.id=e.classroom_id',
   'LEFT JOIN daily_attendance d ON d.student_id=p.student_id AND d.school_date=p.school_date'
  ].join(' '),
  select:['p.id,p.student_id,c.id AS classroom_id,s.full_name,c.label AS classroom_label,',
   day.replace('%COLUMN%','p.school_date')+' AS school_date,',
   't.period_start AS period,t.subject,t.subject_code'].join(' '),
  where:[
   'p.id=?',"p.status='absent'","s.active=1","c.active=1",
   "(d.status IS NULL OR d.status<>'absent')",
   "NOT EXISTS (SELECT 1 FROM behavior_incidents b WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id AND b.school_date=p.school_date AND b.source='truancy' AND b.is_void=0)",
   "NOT EXISTS (SELECT 1 FROM audit_logs al WHERE al.entity_type='period_attendance' AND al.entity_id=CAST(p.id AS CHAR) AND al.action IN ('advisor_review_confirmed','advisor_review_resolved') AND al.created_at>=p.updated_at)"
  ],
  alias:'p'
 };
}
async function resolve(db,u,kind,inputId,audience){
 const allowed=audience==='staff'?STAFF_KINDS:PORTAL_KINDS;
 if(!allowed.has(kind))throw C.err(400,'invalid_push_target');
 const id=C.id(inputId),def=definition(kind),where=[...def.where],args=[id];
 if(audience==='staff'){
  S.staff(u);
  // The ordinary adviser review list requires an adviser assignment even
  // for Student Affairs; late-duty queues are schoolwide for affairs.
  if(u.role!=='admin'&&!(kind==='late'&&u.role==='affairs')){
   where.push('EXISTS (SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=c.id AND ca.teacher_id=?)');
   args.push(C.id(u.id));
  }
 }else{
  const role=audience==='guardian'?'guardian':'student';
  if(u?.role!==role)throw C.err(403,'forbidden');
  if(role==='guardian'){
   where.push('EXISTS (SELECT 1 FROM guardian_student_links gl WHERE gl.student_id=s.id AND gl.guardian_id=?)');
  }else{
   where.push('EXISTS (SELECT 1 FROM student_account_links sl WHERE sl.student_id=s.id AND sl.account_id=?)');
  }
  args.push(C.id(u.id));
 }
 const result=await D.one(db,[
  'SELECT '+def.select,def.joins,'WHERE '+where.join(' AND '),'LIMIT 1'
 ].join(' '),args);
 if(!result)throw C.err(404,'push_target_not_found');
 return {...result,id:Number(result.id),student_id:Number(result.student_id),
  classroom_id:Number(result.classroom_id),kind};
}
const staffTarget=(db,u,kind,id)=>resolve(db,u,kind,id,'staff');
const portalTarget=(db,u,kind,id)=>resolve(db,u,kind,id,u?.role==='guardian'?'guardian':'student');
module.exports={definition,resolve,staffTarget,portalTarget};
