'use strict';
// Existing adviser alerts restored with the MariaDB period, incident and audit tables.
// Confirming an ordinary absence is a review decision, NOT a new truancy event:
// this module neither changes scores/attendance nor enqueues Push notifications.
const C=require('./core.cjs');
const D=require('./database.cjs');
const S=require('./service.cjs');
const LIMIT=2000;

function lastThirtyDays(){
 const today=C.bkkNow().day;
 const from=new Date(Date.parse(today+'T00:00:00.000Z')-29*86400000).toISOString().slice(0,10);
 return {from,today};
}
function staff(u){S.staff(u)}
function advisorScope(u){
 staff(u);
 return u.role!=='admin';
}
async function assertAssigned(db,u,roomId){
 if(!advisorScope(u))return;
 const allowed=await D.one(db,
  'SELECT 1 AS ok FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?',
  [roomId,C.id(u.id)]);
 if(!allowed)throw C.err(403,'advisor_room_required');
}
const isTruancy=[
 "EXISTS (SELECT 1 FROM behavior_incidents b",
 " WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id",
 " AND b.school_date=p.school_date AND b.source='truancy' AND b.is_void=0)"
].join('');
const wasReviewed=[
 "EXISTS (SELECT 1 FROM audit_logs al",
 " WHERE al.entity_type='period_attendance'",
 " AND al.entity_id=CAST(p.id AS CHAR)",
 " AND al.action IN ('advisor_review_confirmed','advisor_review_resolved')",
 " AND al.created_at>=p.updated_at)"
].join('');
const advisorMatch="EXISTS (SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=c.id AND ca.teacher_id=?)";
async function alerts(db,u,queryRoom){
 const restricted=advisorScope(u);
 const roomId=queryRoom==null||queryRoom===''?null:C.id(queryRoom);
 if(roomId)await assertAssigned(db,u,roomId);
 const {from,today}=lastThirtyDays(),args=[from,today];
 const where=[
  "p.school_date BETWEEN ? AND ?","p.status='absent'",
  's.active=1','c.active=1',
  "(d.status IS NULL OR d.status<>'absent')",
  'NOT '+isTruancy,'NOT '+wasReviewed
 ];
 if(roomId){where.push('c.id=?');args.push(roomId)}
 if(restricted){where.push(advisorMatch);args.push(C.id(u.id))}
 const sql=[
  'SELECT p.id,s.full_name,s.student_no,c.id AS classroom_id,c.label AS classroom_label,',
  'p.school_date,t.period_start AS period,t.subject,t.subject_code,',
  'd.status AS daily_status',
  'FROM period_attendance p JOIN students s ON s.id=p.student_id',
  'JOIN timetables t ON t.id=p.timetable_id',
  'JOIN classrooms c ON c.id=t.classroom_id',
  'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id',
  'AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date)',
  'LEFT JOIN daily_attendance d ON d.student_id=p.student_id AND d.school_date=p.school_date',
  'WHERE '+where.join(' AND '),
  'ORDER BY p.school_date DESC,c.grade,c.room,t.period_start,p.id DESC',
  'LIMIT '+(LIMIT+1)
 ].join('\n');
 const result=await D.rows(db,sql,args);
 if(result.length>LIMIT)throw C.err(413,'advisor_alert_list_too_large');
 return {items:result.map(x=>({...x,id:Number(x.id),period:Number(x.period),
  classroom_id:Number(x.classroom_id)})),from,to:today};
}
// Fast counter for menu badges: identical unresolved-absence constraints as
// alerts(), but strictly scoped to the authenticated adviser's rooms.
async function pendingCount(db,u){
 const restricted=advisorScope(u),{from,today}=lastThirtyDays();
 const args=[from,today];
 const where=[
  "p.school_date BETWEEN ? AND ?","p.status='absent'",
  's.active=1','c.active=1',
  "(d.status IS NULL OR d.status<>'absent')",
  'NOT '+isTruancy,'NOT '+wasReviewed
 ];
 if(restricted){where.push(advisorMatch);args.push(C.id(u.id))}
 const sql=[
  'SELECT COUNT(*) AS n FROM period_attendance p',
  'JOIN students s ON s.id=p.student_id',
  'JOIN timetables t ON t.id=p.timetable_id',
  'JOIN classrooms c ON c.id=t.classroom_id',
  'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id',
  'AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date)',
  'LEFT JOIN daily_attendance d ON d.student_id=p.student_id AND d.school_date=p.school_date',
  'WHERE '+where.join(' AND ')
 ].join(' ');
 const result=await D.one(db,sql,args);
 const n=Number(result?.n);
 return {pending:Number.isSafeInteger(n)&&n>0?n:0,scope:restricted?'assigned_rooms':'schoolwide',from,to:today};
}
async function truancyAdvisor(db,u){
 const restricted=advisorScope(u);
 const {from,today}=lastThirtyDays(),args=[from,today];
 const where=[
  "b.school_date BETWEEN ? AND ?","b.source='truancy'","b.is_void=0",
  's.active=1','c.active=1'
 ];
 if(restricted){where.push(advisorMatch);args.push(C.id(u.id))}
 const sql=[
  'SELECT b.id,s.full_name,s.student_no,c.id AS classroom_id,c.label AS classroom_label,',
  'b.school_date,t.period_start AS period,t.subject,t.subject_code',
  'FROM behavior_incidents b JOIN students s ON s.id=b.student_id',
  'JOIN timetables t ON t.id=b.timetable_id',
  'JOIN classrooms c ON c.id=t.classroom_id',
  'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id',
  'AND e.start_date<=b.school_date AND (e.end_date IS NULL OR e.end_date>b.school_date)',
  'WHERE '+where.join(' AND '),
  'ORDER BY b.school_date DESC,c.grade,c.room,t.period_start,b.id DESC',
  'LIMIT '+(LIMIT+1)
 ].join('\n');
 const result=await D.rows(db,sql,args);
 if(result.length>LIMIT)throw C.err(413,'advisor_truancy_list_too_large');
 return {items:result.map(x=>({...x,id:Number(x.id),period:Number(x.period),
  classroom_id:Number(x.classroom_id)})),from,to:today};
}
async function review(pool,u,entryId,body){
 const restricted=advisorScope(u),id=C.id(entryId);
 if(!body||Array.isArray(body)||typeof body!=='object'||
    Object.keys(body).length!==1||!['resolved','confirmed'].includes(body.state))
  throw C.err(400,'invalid_advisor_review');
 return D.tx(pool,async db=>{
  // Lock the attendance row so concurrent adviser reviews cannot both commit.
  // Filtering on the adviser assignment also prevents existence probing.
  const where=[
   'p.id=?',"p.status='absent'",'s.active=1','c.active=1',
   "(d.status IS NULL OR d.status<>'absent')",'NOT '+isTruancy
  ];
  const args=[id];
  if(restricted){where.push(advisorMatch);args.push(C.id(u.id))}
  const row=await D.one(db,[
   'SELECT p.id,p.updated_at',
   'FROM period_attendance p JOIN students s ON s.id=p.student_id',
   'JOIN timetables t ON t.id=p.timetable_id',
   'JOIN classrooms c ON c.id=t.classroom_id',
   'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id',
   'AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date)',
   'LEFT JOIN daily_attendance d ON d.student_id=p.student_id AND d.school_date=p.school_date',
   'WHERE '+where.join(' AND '),'FOR UPDATE'
  ].join('\n'),args);
  if(!row)throw C.err(409,'advisor_alert_no_longer_pending');
  const prior=await D.one(db,[
   'SELECT id FROM audit_logs WHERE entity_type=? AND entity_id=?',
   "AND action IN ('advisor_review_confirmed','advisor_review_resolved')",
   'AND created_at>=? ORDER BY id DESC LIMIT 1'
  ].join(' '),['period_attendance',id,row.updated_at]);
  if(prior)throw C.err(409,'advisor_alert_already_reviewed');
  await D.log(db,C.id(u.id),'advisor_review_'+body.state,'period_attendance',id);
  return {ok:true,id:Number(id),state:body.state};
 });
}
module.exports={lastThirtyDays,alerts,pendingCount,truancyAdvisor,review,assertAssigned};
