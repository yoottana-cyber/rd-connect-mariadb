'use strict';
const C=require('./core.cjs');
const TeachingNotes=require('./period-teaching-notes.cjs');
const Enrollment=require('./rd-care-enrollment-asof.cjs');
const D=require('./database.cjs');
const {tx,one,rows,log}=D;
// New truancy incidents follow the same two-warning policy as minor misconduct.
// Historical events and posted ledger entries are never recalculated here.
const TRUANCY_FREE_WARNINGS=2,TRUANCY_DEDUCTION=10;
const deny=(roles,user)=>{if(!roles.includes(user?.role))throw C.err(403,'forbidden')};
const staff=u=>deny(['admin','teacher','affairs'],u);
const admin=u=>deny(['admin'],u);
function dateWindow(date){const v=C.ymd(date);const now=C.bkkNow().day;const age=(Date.parse(now+'T00:00:00Z')-Date.parse(v+'T00:00:00Z'))/86400000;if(age<0||age>14)throw C.err(400,'date_out_of_write_window');return v}
const insertOutbox=async(db,accountId,key,title,body)=>{
 const [result]=await db.execute("INSERT INTO notification_outbox(recipient_id,event_key,title,body,url) SELECT ?,?,?,?,? WHERE COALESCE((SELECT setting_value FROM app_settings WHERE setting_key=?),'1')<>'0'",
  [accountId,key,title,body,'/','school_push_'+key]);
 return Number(result?.affectedRows)||0;
};
async function notifyAdvisors(db,studentId,key,title,body,classroomId=null){
 // For backdated lessons, notify the advisers of the recorded class,
 // not the current advisers of a student who has since transferred.
 const advisors=classroomId==null?
  await rows(db,"SELECT DISTINCT a.teacher_id FROM classroom_advisors a JOIN students s ON s.classroom_id=a.classroom_id JOIN accounts t ON t.id=a.teacher_id AND t.active=1 AND t.role IN ('admin','teacher','affairs') WHERE s.id=?",[studentId]):
  await rows(db,"SELECT DISTINCT a.teacher_id FROM classroom_advisors a JOIN accounts t ON t.id=a.teacher_id AND t.active=1 AND t.role IN ('admin','teacher','affairs') WHERE a.classroom_id=?",[C.id(classroomId)]);
 let queued=0;
 for(const x of advisors)queued+=await insertOutbox(db,x.teacher_id,key,title,body);
 return queued;
}
async function notifyStudent(db,studentId,key,title,body){
 const people=await rows(db,`SELECT sl.account_id AS id FROM student_account_links sl JOIN accounts a ON a.id=sl.account_id AND a.active=1 AND a.role='student' WHERE sl.student_id=?
 UNION SELECT gl.guardian_id AS id FROM guardian_student_links gl JOIN accounts a ON a.id=gl.guardian_id AND a.active=1 AND a.role='guardian' WHERE gl.student_id=?`,[studentId,studentId]);
 let queued=0;
 for(const p of people)queued+=await insertOutbox(db,p.id,key,title,body);
 return queued;
}
async function dailyRooms(db,u){
 staff(u);
 if(u.role==='admin')return rooms(db,u);
 // A taught timetable grants period attendance only, not daily homeroom authority.
 return rows(db,`SELECT DISTINCT c.id,c.grade,c.room,c.label
  FROM classrooms c JOIN classroom_advisors a ON a.classroom_id=c.id
  WHERE c.active=1 AND a.teacher_id=? ORDER BY c.grade,c.room`,[C.id(u.id)]);
}
async function rooms(db,u){
 // Schoolwide classroom catalog is limited to administrators and Student Affairs.
 if(['admin','affairs'].includes(u.role))return rows(db,'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room');
 if(u.role==='teacher')return rows(db,`SELECT DISTINCT c.id,c.grade,c.room,c.label FROM classrooms c LEFT JOIN classroom_advisors a ON a.classroom_id=c.id AND a.teacher_id=? LEFT JOIN timetables t ON t.classroom_id=c.id AND t.teacher_id=? AND t.active=1 WHERE c.active=1 AND (a.teacher_id IS NOT NULL OR t.id IS NOT NULL) ORDER BY c.grade,c.room`,[u.id,u.id]);
 const studentIds=await visibleStudents(db,u);
 if(studentIds.length===0)return [];
 const marks=studentIds.map(()=>'?').join(',');
 return rows(db,`SELECT DISTINCT c.id,c.grade,c.room,c.label FROM classrooms c JOIN students s ON s.classroom_id=c.id WHERE s.id IN (${marks}) ORDER BY c.grade,c.room`,studentIds);
}
async function visibleStudents(db,u){
 if(u.role==='student'){const v=await one(db,'SELECT sl.student_id FROM student_account_links sl JOIN students s ON s.id=sl.student_id AND s.active=1 WHERE sl.account_id=?',[u.id]);return v?[String(v.student_id)]:[]}
 if(u.role==='guardian'){const v=await rows(db,'SELECT gl.student_id FROM guardian_student_links gl JOIN students s ON s.id=gl.student_id AND s.active=1 WHERE gl.guardian_id=?',[u.id]);return v.map(x=>String(x.student_id))}
 return [];
}
async function studentAllowed(db,u,studentId){
 const sid=C.id(studentId);
 if(['admin','affairs'].includes(u.role))return true;
 if(['student','guardian'].includes(u.role))return (await visibleStudents(db,u)).includes(sid);
 if(u.role==='teacher'){
  const match=await one(db,`SELECT 1 AS ok FROM students s LEFT JOIN classroom_advisors a ON a.classroom_id=s.classroom_id AND a.teacher_id=? LEFT JOIN timetables t ON t.classroom_id=s.classroom_id AND t.teacher_id=? AND t.active=1 WHERE s.id=? AND (a.teacher_id IS NOT NULL OR t.id IS NOT NULL) LIMIT 1`,[u.id,u.id,sid]);return !!match;
 }
 return false;
}
async function teacherRoom(db,u,roomId,kind){
 const room=C.id(roomId);
 if(u.role==='admin')return true;
 if(!['teacher','affairs'].includes(u.role))throw C.err(403,'forbidden');
 if(u.role==='affairs'&&kind==='read')return true;
 const a=await one(db,'SELECT 1 AS ok FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?',[room,u.id]);
 if(a)return true;
 if(kind==='read'){const t=await one(db,'SELECT 1 AS ok FROM timetables WHERE classroom_id=? AND teacher_id=? AND active=1',[room,u.id]);if(t)return true}
 throw C.err(403,'not_assigned');
}
// School teachers may choose pupils from any room for conduct/merit/adjustment.
 // Attendance reads/writes retain their separate teacherRoom and timetable checks.
async function students(db,u,roomId){
 staff(u);
 const room=C.id(roomId);
 // Attendance/roster API: teachers can read only their adviser or timetable rooms.
 // Schoolwide score selection is authorized separately by scoreStudentAllowed.
 if(u.role==='teacher')await teacherRoom(db,u,room,'read');
 return rows(db,`SELECT id,student_no,full_name,roll_no,classroom_id FROM students WHERE classroom_id=? AND active=1 ORDER BY roll_no,student_no`,[room]);
}
// Score entry explicitly permits authorized staff to select active students
// across the school. This route must never be reused for daily attendance.
async function scoreRoster(db,u,roomId){
 staff(u);
 const room=C.id(roomId);
 return rows(db,`SELECT id,student_no,full_name,roll_no,classroom_id FROM students WHERE classroom_id=? AND active=1 ORDER BY roll_no,student_no`,[room]);
}
async function scoreStudentAllowed(db,u,studentId){
 staff(u);
 const row=await one(db,'SELECT id FROM students WHERE id=? AND active=1',[C.id(studentId)]);
 return !!row;
}
async function advisers(db,u,roomId){admin(u);return rows(db,`SELECT a.teacher_id AS id,u.display_name FROM classroom_advisors a JOIN accounts u ON u.id=a.teacher_id WHERE a.classroom_id=?`,[C.id(roomId)])}
async function setAdvisors(pool,u,roomId,ids){admin(u);const rid=C.id(roomId);if(!Array.isArray(ids)||ids.length>4)throw C.err(400,'invalid_advisors');const next=[...new Set(ids.map(C.id))];return tx(pool,async db=>{
  const room=await one(db,'SELECT id FROM classrooms WHERE id=? FOR UPDATE',[rid]);if(!room)throw C.err(404,'room_not_found');
  for(const a of next){const user=await one(db,"SELECT id FROM accounts WHERE id=? AND role IN ('teacher','affairs') AND active=1",[a]);if(!user)throw C.err(400,'invalid_teacher')}
  await db.execute('DELETE FROM classroom_advisors WHERE classroom_id=?',[rid]);for(const a of next)await db.execute('INSERT INTO classroom_advisors(classroom_id,teacher_id) VALUES(?,?)',[rid,a]);await log(db,u.id,'advisors_set','classrooms',rid);return {ok:true};
})}
async function timetableList(db,u){staff(u);return rows(db,`SELECT t.id,t.teacher_id,t.classroom_id,t.day_of_week,t.period_start,t.period_end,t.subject_code,t.subject,c.label AS classroom_label,a.display_name AS teacher_name FROM timetables t JOIN classrooms c ON c.id=t.classroom_id JOIN accounts a ON a.id=t.teacher_id WHERE t.active=1 ${u.role==='admin'?'':'AND t.teacher_id=?'} ORDER BY t.day_of_week,t.period_start,t.classroom_id`,u.role==='admin'?[]:[u.id]);}
async function lockScheduleResources(db,old,lesson){
 const teachers=[...new Set([old?.teacher_id,lesson.teacher_id].filter(Boolean).map(String))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
 const classrooms=[...new Set([old?.classroom_id,lesson.classroom_id].filter(Boolean).map(String))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0);
 // Row locks on parent rows serialize all writers touching teacher or room, including INSERT.
 for(const a of teachers){const r=await one(db,"SELECT id,role FROM accounts WHERE id=? AND active=1 FOR UPDATE",[a]);if(!r||!['teacher','affairs'].includes(r.role))throw C.err(400,'invalid_teacher')}
 for(const r of classrooms){const room=await one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[r]);if(!room)throw C.err(400,'invalid_classroom')}
}
function checkScheduleBaseline(old,expected){
 if(expected===undefined)return;
 const keys=['classroom_id','day_of_week','period_start','period_end','subject_code','subject'];
 if(!expected||typeof expected!=='object'||Array.isArray(expected)||
   keys.some(k=>!Object.hasOwn(expected,k))||
   Object.keys(expected).some(k=>!keys.includes(k)))
  throw C.err(400,'invalid_expected_timetable');
 const baseline=C.schedule({...expected,teacher_id:old.teacher_id});
 if(keys.some(key=>String(baseline[key])!==String(old[key])))
  throw C.err(409,'timetable_changed_reload');
}
async function scheduleWrite(pool,u,input,entryId,archive=false,expected=undefined){staff(u);const newInput=archive?null:C.schedule({...input,teacher_id:u.role==='admin'?input.teacher_id:u.id});return tx(pool,async db=>{
 let old=null;
 if(entryId){old=await one(db,'SELECT * FROM timetables WHERE id=? FOR UPDATE',[C.id(entryId)]);if(!old||!old.active)throw C.err(404,'timetable_not_found');if(u.role!=='admin'&&String(old.teacher_id)!==String(u.id))throw C.err(403,'not_owner');checkScheduleBaseline(old,expected);const h=await one(db,'SELECT 1 AS ok FROM period_attendance WHERE timetable_id=? LIMIT 1',[old.id]);if(h)throw C.err(409,'timetable_has_attendance_history')}
 if(archive){await lockScheduleResources(db,old,{teacher_id:String(old.teacher_id),classroom_id:String(old.classroom_id)});await db.execute('UPDATE timetables SET active=0,archived_at=UTC_TIMESTAMP() WHERE id=?',[old.id]);await log(db,u.id,'timetable_archived','timetables',old.id);return {ok:true}}
 if(u.role!=='admin'&&String(newInput.teacher_id)!==String(u.id))throw C.err(403,'not_owner');
 await lockScheduleResources(db,old,newInput);
 const conflict=await one(db,`SELECT id FROM timetables WHERE active=1 AND day_of_week=? AND period_start<=? AND period_end>=? AND (classroom_id=? OR teacher_id=?) AND id<>? LIMIT 1 FOR UPDATE`,[newInput.day_of_week,newInput.period_end,newInput.period_start,newInput.classroom_id,newInput.teacher_id,old?.id||0]);
 if(conflict)throw C.err(409,'timetable_conflict');
 if(old){await db.execute('UPDATE timetables SET teacher_id=?,classroom_id=?,day_of_week=?,period_start=?,period_end=?,subject_code=?,subject=? WHERE id=?',[newInput.teacher_id,newInput.classroom_id,newInput.day_of_week,newInput.period_start,newInput.period_end,newInput.subject_code,newInput.subject,old.id]);await log(db,u.id,'timetable_updated','timetables',old.id);return {id:old.id}}
 const [res]=await db.execute('INSERT INTO timetables(teacher_id,classroom_id,day_of_week,period_start,period_end,subject_code,subject) VALUES(?,?,?,?,?,?,?)',[newInput.teacher_id,newInput.classroom_id,newInput.day_of_week,newInput.period_start,newInput.period_end,newInput.subject_code,newInput.subject]);await log(db,u.id,'timetable_created','timetables',res.insertId);return {id:res.insertId};
})}
async function memberOnDate(db,studentId,roomId,date,lock=false){
 const sid=C.id(studentId),room=C.id(roomId),forUpdate=lock?' FOR UPDATE':'';
 if(date===C.bkkNow().day)
  return one(db,'SELECT id FROM students WHERE id=? AND classroom_id=? AND active=1'+forUpdate,[sid,room]);
 return one(db,`SELECT s.id FROM students s
  JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=?
   AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
   ${Enrollment.effectiveEnrollmentCondition('e')}
  WHERE s.id=? AND s.active=1`+forUpdate,[room,date,date,...Enrollment.effectiveEnrollmentArgs(date),sid]);
}
// Call only after the student's attendance row has been locked. Prevent
// reversing automatic truancy deductions already used by adjustments.
async function guardTruancyReversal(db,studentId,incidentIds){
 if(!incidentIds.length)return 0;
 const sid=C.id(studentId),ids=incidentIds.map(C.id);
 if(new Set(ids).size!==ids.length)throw C.err(409,'attendance_score_conflict');
 // Locking reads see the most recent committed ledger, even if a prior
 // non-locking authorization query established an older REPEATABLE READ view.
 const incidents=await rows(db,`SELECT id,points_applied FROM behavior_incidents
  WHERE student_id=? AND source='truancy' AND is_void=0
   AND id IN (${ids.map(()=>'?').join(',')}) FOR UPDATE`,[sid,...ids]);
 if(incidents.length!==ids.length)throw C.err(409,'attendance_score_conflict');
 let reversal=0;
 for(const incident of incidents){
  const ledger=await rows(db,`SELECT student_id,score_type,points FROM score_entries
   WHERE incident_id=? AND is_void=0 FOR UPDATE`,[incident.id]);
  const expected=Number(incident.points_applied);
  if(expected===0&&ledger.length===0)continue; // Warning-only truancy has no score ledger.
  if(!Number.isSafeInteger(expected)||expected<=0||ledger.length===0||
     ledger.some(entry=>String(entry.student_id)!==String(sid)||
      entry.score_type!=='conduct'||!Number.isSafeInteger(Number(entry.points))||
      Number(entry.points)<=0))
   throw C.err(409,'attendance_score_conflict');
  const sum=ledger.reduce((total,entry)=>total+Number(entry.points),0);
  if(!Number.isSafeInteger(sum)||sum!==expected)
   throw C.err(409,'attendance_score_conflict');
  reversal+=sum;
 }
 if(!Number.isSafeInteger(reversal))throw C.err(409,'attendance_score_conflict');
 const balances=await rows(db,`SELECT score_type,points FROM score_entries
  WHERE student_id=? AND is_void=0 AND score_type IN ('conduct','adjustment')
  FOR UPDATE`,[sid]);
 let conduct=0,adjustment=0;
 for(const entry of balances){
  const value=Number(entry.points);
  if(!Number.isSafeInteger(value)||value<=0)throw C.err(409,'attendance_score_conflict');
  if(entry.score_type==='conduct')conduct+=value;
  else if(entry.score_type==='adjustment')adjustment+=value;
 }
 if(!Number.isSafeInteger(conduct)||!Number.isSafeInteger(adjustment)||
    conduct-reversal<adjustment)
  throw C.err(409,'attendance_score_conflict');
 return reversal;
}
async function dailyRead(db,u,roomId,date){
 staff(u);
 const room=C.id(roomId),day=C.ymd(date);
 await teacherRoom(db,u,room,'read');
 if(day!==C.bkkNow().day)return rows(db,`SELECT s.id AS student_id,s.full_name,s.student_no,e.roll_no,d.status
  FROM student_enrollments e JOIN students s ON s.id=e.student_id
  LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
  WHERE e.classroom_id=? AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
  ${Enrollment.effectiveEnrollmentCondition('e')}
  AND s.active=1 ORDER BY e.roll_no,s.student_no`,[day,room,day,day,...Enrollment.effectiveEnrollmentArgs(day)]);
 return rows(db,`SELECT s.id AS student_id,s.full_name,s.student_no,s.roll_no,d.status
  FROM students s LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
  WHERE s.classroom_id=? AND s.active=1 ORDER BY s.roll_no`,[day,room]);
}
async function dailyWrite(pool,u,data){staff(u);const roomId=C.id(data.classroom_id),date=dateWindow(data.school_date);if(!Array.isArray(data.entries)||data.entries.length<1||data.entries.length>120)throw C.err(400,'invalid_attendance_entries');if(new Set(data.entries.map(x=>String(x.student_id))).size!==data.entries.length)throw C.err(400,'duplicate_student');return tx(pool,async db=>{
 await teacherRoom(db,u,roomId,'daily');await one(db,'SELECT id FROM classrooms WHERE id=? FOR UPDATE',[roomId]);
 for(const e of data.entries){const sid=C.id(e.student_id);if(!C.ATTENDANCE.includes(e.status))throw C.err(400,'invalid_status');const student=await memberOnDate(db,sid,roomId,date,true);if(!student)throw C.err(403,'student_not_in_room');const priorDaily=await one(db,'SELECT status FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',[sid,date]);
  if(Object.hasOwn(e,'expected_status')){
   if(e.expected_status!==null&&!C.ATTENDANCE.includes(e.expected_status))
    throw C.err(400,'invalid_expected_attendance_status');
   if((priorDaily?.status??null)!==e.expected_status)
    throw C.err(409,'attendance_changed_reload');
  }
  // A QR-approved late mark is owned by the duty-station correction flow:
  // silently editing daily_attendance would strand an approved late_record.
  if(priorDaily?.status==='late'&&e.status!=='late'){
   const qr=await one(db,"SELECT id FROM late_records WHERE student_id=? AND school_date=? AND state='approved' FOR UPDATE",[sid,date]);
   if(qr)throw C.err(409,'late_qr_requires_admin_correction');
  }
  await db.execute('INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),recorded_by=VALUES(recorded_by)',[sid,date,e.status,u.id]);
  if(e.status==='absent'){
   const voided=await rows(db,"SELECT id FROM behavior_incidents WHERE student_id=? AND school_date=? AND source='truancy' AND is_void=0 FOR UPDATE",[sid,date]);
   if(voided.length)await guardTruancyReversal(db,sid,voided.map(x=>x.id));
   for(const incident of voided){
    await db.execute('UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0',[incident.id]);
    await db.execute('UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',[incident.id]);
    await log(db,u.id,'daily_absent_truancy_reversed','behavior_incidents',incident.id);
   }
   if(voided.length){
    await notifyStudent(db,sid,'truancy','แก้ไขรายการหนีเรียน',
     `โรงเรียนบันทึกขาดเรียนรายวันวันที่ ${date} และยกเลิกรายการหนีเรียนรายคาบ ${voided.length} รายการ พร้อมคะแนนที่เกี่ยวข้อง (ถ้ามี)`);
    await notifyAdvisors(db,sid,'truancy','แก้ไขรายการหนีเรียน',
     `โรงเรียนแก้ไขสถานะรายวันวันที่ ${date} กรุณาตรวจสอบรายการหนีเรียนรายคาบที่ถูกยกเลิก`,roomId);
   }
  }
  if(priorDaily?.status!==e.status){
   if(priorDaily?.status)
    await notifyStudent(db,sid,'attendance_daily','แก้ไขการเข้าเรียน',
     `โรงเรียนแก้ไขสถานะรายวันวันที่ ${date} จาก ${priorDaily.status} เป็น ${e.status}`);
   else if(['absent','late'].includes(e.status))
    await notifyStudent(db,sid,'attendance_daily','แจ้งการเข้าเรียน',`สถานะรายวัน ${e.status} วันที่ ${date}`);
  }}
 await log(db,u.id,'daily_attendance_saved','classrooms',roomId);return {ok:true,count:data.entries.length};
})}
async function periodRead(db,u,id,date){
 staff(u);
 const day=C.ymd(date),t=await one(db,'SELECT * FROM timetables WHERE id=? AND active=1',[C.id(id)]);
 if(!t)throw C.err(404,'not_found');
 if(u.role!=='admin'&&String(t.teacher_id)!==String(u.id))throw C.err(403,'not_owner');
 if(day!==C.bkkNow().day)return rows(db,`SELECT s.id AS student_id,s.student_no,s.full_name,e.roll_no,p.status,d.status AS daily_status,
  CASE WHEN p.status='absent' AND EXISTS (
   SELECT 1 FROM behavior_incidents b
    WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id
     AND b.school_date=p.school_date
     AND b.source='truancy' AND b.is_void=0
  ) THEN 1 ELSE 0 END AS truancy_active
  FROM student_enrollments e JOIN students s ON s.id=e.student_id
  LEFT JOIN period_attendance p ON p.student_id=s.id AND p.timetable_id=? AND p.school_date=?
  LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
  WHERE e.classroom_id=? AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
  ${Enrollment.effectiveEnrollmentCondition('e')}
  AND s.active=1 ORDER BY e.roll_no,s.student_no`,[t.id,day,day,t.classroom_id,day,day,...Enrollment.effectiveEnrollmentArgs(day)]);
 return rows(db,`SELECT s.id AS student_id,s.student_no,s.full_name,s.roll_no,p.status,d.status AS daily_status,
  CASE WHEN p.status='absent' AND EXISTS (
   SELECT 1 FROM behavior_incidents b
    WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id
     AND b.school_date=p.school_date
     AND b.source='truancy' AND b.is_void=0
  ) THEN 1 ELSE 0 END AS truancy_active
  FROM students s LEFT JOIN period_attendance p ON p.student_id=s.id AND p.timetable_id=? AND p.school_date=?
  LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
  WHERE s.classroom_id=? AND s.active=1 ORDER BY s.roll_no`,[t.id,day,day,t.classroom_id]);
}
async function periodWrite(pool,u,data,opts={}){staff(u);const legacySplit=opts.legacySplit===true;const tid=C.id(data.timetable_id),date=dateWindow(data.school_date);if(!Array.isArray(data.entries)||data.entries.length<1||data.entries.length>120)throw C.err(400,'invalid_period_entries');if(new Set(data.entries.map(x=>String(x.student_id))).size!==data.entries.length)throw C.err(400,'duplicate_student');return tx(pool,async db=>{
 const t=await one(db,'SELECT * FROM timetables WHERE id=? AND active=1 FOR UPDATE',[tid]);if(!t)throw C.err(404,'timetable_not_found');if(u.role!=='admin'&&String(t.teacher_id)!==String(u.id))throw C.err(403,'not_owner');if(C.weekday(date)!==Number(t.day_of_week))throw C.err(400,'wrong_weekday');
 if(opts.requiredRoomId&&String(t.classroom_id)!==String(opts.requiredRoomId))throw C.err(403,'period_room_mismatch');
 if(opts.requireCompleteRoster){
  const active=date===C.bkkNow().day?
    await rows(db,'SELECT id FROM students WHERE classroom_id=? AND active=1 FOR UPDATE',[t.classroom_id]):
    await rows(db,`SELECT e.student_id AS id FROM student_enrollments e
     JOIN students s ON s.id=e.student_id
     WHERE e.classroom_id=? AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
     ${Enrollment.effectiveEnrollmentCondition('e')}
     AND s.active=1 FOR UPDATE`,[t.classroom_id,date,date,...Enrollment.effectiveEnrollmentArgs(date)]);
  const expected=new Set(active.map(x=>String(x.id)));
  if(expected.size!==data.entries.length||data.entries.some(x=>!expected.has(String(x.student_id))))
   throw C.err(409,'stale_lab_period_roster');
 }
 let truancyNew=0,truancyReversed=0;
 // Group only adviser delivery within THIS saved lesson. Pupil/guardian outbox
 // entries stay individual. Never merge independent dates or other classes.
 const advisorNew=new Set(),advisorReversed=new Set();
 for(const e of data.entries){const sid=C.id(e.student_id);if(!(legacySplit?['present','absent','leave','truancy']:C.PERIOD).includes(e.status))throw C.err(400,'invalid_status');const s=await memberOnDate(db,sid,t.classroom_id,date,true);if(!s)throw C.err(403,'student_not_in_room');
 const prior=await one(db,"SELECT id,is_void,points_applied,warning_number FROM behavior_incidents WHERE student_id=? AND timetable_id=? AND school_date=? AND source='truancy' FOR UPDATE",[sid,tid,date]);
 if(Object.hasOwn(e,'expected_status')){
  const status=e.expected_status;
  if(status!==null&&!['present','absent','leave','truancy'].includes(status))
   throw C.err(400,'invalid_expected_attendance_status');
  const previous=await one(db,'SELECT status FROM period_attendance WHERE student_id=? AND timetable_id=? AND school_date=? FOR UPDATE',[sid,tid,date]);
  const effective=previous?.status==='absent'&&prior&&!Number(prior.is_void)?'truancy':(previous?.status??null);
  if(effective!==status)throw C.err(409,'attendance_changed_reload');
 }
 await db.execute('INSERT INTO period_attendance(student_id,timetable_id,school_date,status,recorded_by) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),recorded_by=VALUES(recorded_by)',[sid,tid,date,e.status==='truancy'?'absent':e.status,u.id]);
 // Reverse a prior truancy event when marked present/leave or daily absent.
 // Read the committed daily state after acquiring the student's FOR UPDATE lock.
 // A plain consistent read can reuse an earlier REPEATABLE READ snapshot.
 const daily=await one(db,'SELECT status FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',[sid,date]);if(legacySplit&&e.status==='truancy'&&daily?.status==='absent')
  throw C.err(409,'daily_absent_truancy_conflict');
 const shouldTruant=(legacySplit?e.status==='truancy':e.status==='absent')&&daily?.status!=='absent';
 if(!shouldTruant&&prior&&!prior.is_void){
  await guardTruancyReversal(db,sid,[prior.id]);
  truancyReversed++;
  await db.execute('UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0',[prior.id]);
  await db.execute('UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',[prior.id]);
  await log(db,u.id,'period_truancy_reversed','behavior_incidents',prior.id);
  if(!opts.suppressNotifications){
   await notifyStudent(db,sid,'truancy','แก้ไขรายการหนีเรียน',
    `โรงเรียนแก้ไขรายการหนีเรียนรายคาบวันที่ ${date} และยกเลิกผลคะแนนที่เกี่ยวข้อง (หากมี)`);
   advisorReversed.add(sid);
  }
 }
 else if(shouldTruant){let incidentId=prior?.id,warningNo=0,points=0;
 const freshOrRestored=!prior||!!prior.is_void;
 if(prior&&prior.is_void){
  // A cancelled incident may only be restored with its original, intact ledger.
  // Otherwise restoring it would silently resurrect missing or unrelated scores.
  const ledger=await rows(db,
   'SELECT student_id,score_type,points,is_void FROM score_entries WHERE incident_id=? FOR UPDATE',
   [prior.id]);
  const expected=Number(prior.points_applied);
  if(!(expected===0&&ledger.length===0)&&
    (!Number.isSafeInteger(expected)||expected<=0||ledger.length===0||
     ledger.some(row=>String(row.student_id)!==String(sid)||
      row.score_type!=='conduct'||Number(row.is_void)!==1||
      !Number.isSafeInteger(Number(row.points))||Number(row.points)<=0)||
     ledger.reduce((sum,row)=>sum+Number(row.points),0)!==expected))
   throw C.err(409,'attendance_score_conflict');
  truancyNew++;
  await db.execute('UPDATE behavior_incidents SET is_void=0 WHERE id=?',[prior.id]);
  await db.execute('UPDATE score_entries SET is_void=0 WHERE incident_id=?',[prior.id]);
 }
 else if(!prior){
  // Lock the student before this count (memberOnDate above). Only active
  // truancy events count. Older charged events are not rewritten on rollout.
  const history=await one(db,
   "SELECT COUNT(*) AS n FROM behavior_incidents WHERE student_id=? AND source='truancy' AND is_void=0",
   [sid]);
  const count=Number(history?.n);
  if(!Number.isSafeInteger(count)||count<0||count>=2147483647)
   throw C.err(409,'truancy_warning_count_invalid');
  warningNo=count+1;points=warningNo>TRUANCY_FREE_WARNINGS?TRUANCY_DEDUCTION:0;
  truancyNew++;
  const [ins]=await db.execute(
   "INSERT INTO behavior_incidents(student_id,rule_id,recorded_by,reason,school_date,warning_number,points_applied,source,timetable_id) VALUES(?,NULL,?,'หนีเรียนรายคาบ',?,?,?,'truancy',?)",
   [sid,u.id,date,warningNo,points,tid]);
  incidentId=ins.insertId;
  if(points>0)await db.execute(
   "INSERT INTO score_entries(student_id,actor_id,score_type,points,reason,incident_id) VALUES(?,?,'conduct',?,'หนีเรียนรายคาบ',?)",
   [sid,u.id,points,incidentId]);
 }
 // A correction/replay of an existing lesson cannot create another alert.
 if(freshOrRestored&&!opts.suppressNotifications){
  const warningNumber=Number(prior?.warning_number||0);
  const warning=prior?(Number(prior.points_applied)>0?'หักคะแนน 10':warningNumber>0?'ตักเตือนครั้งที่ '+warningNumber+' จาก 2':'แจ้งหนีเรียน'):
    points>0?'หักคะแนน '+points:'ตักเตือนครั้งที่ '+warningNo+' จาก 2';
  await notifyStudent(db,sid,'truancy','แจ้งหนีเรียนรายคาบ',
   `หนีเรียนวันที่ ${date} • ${warning}`);
  advisorNew.add(sid);
 }
}
 }
 // One queued notice per adviser per saved room/period/date, not per pupil.
 // The detail page still reads all incidents and each pupil is notified
 // separately. A correction is never folded into a new truancy notice.
 if(!opts.suppressNotifications){
  const detail=`วันที่ ${date} • คาบ ${Number(t.period_start)||'-'} • เปิดศูนย์ครูที่ปรึกษาเพื่อดูรายชื่อ`;
  if(advisorNew.size){
   await notifyAdvisors(db,advisorNew.values().next().value,'truancy',
    `แจ้งหนีเรียนรวม ${advisorNew.size} คน`,
    `มีนักเรียนหนีเรียน ${advisorNew.size} คน • ${detail}`,t.classroom_id);
  }
  if(advisorReversed.size){
   await notifyAdvisors(db,advisorReversed.values().next().value,'truancy',
    `แก้ไขรายการหนีเรียนรวม ${advisorReversed.size} คน`,
    `มีการยกเลิกหนีเรียน ${advisorReversed.size} คน • ${detail}`,t.classroom_id);
  }
 }
 let teachingNoteSaved=false;
 if(Object.hasOwn(opts,'teachingNote')){
  const result=await TeachingNotes.write(db,u.id,tid,date,opts.teachingNote);
  teachingNoteSaved=result.saved;
 }
 await log(db,u.id,'period_attendance_saved','timetables',tid);
 return {ok:true,count:data.entries.length,truancyNew,truancyReversed,teachingNoteSaved};
})}
async function scores(db,u,studentId){const sid=C.id(studentId);if(!await studentAllowed(db,u,sid))throw C.err(403,'forbidden');const [ledger,incidents,allSums]=await Promise.all([rows(db,'SELECT score_type,points,is_void,reason,created_at FROM score_entries WHERE student_id=? ORDER BY id DESC LIMIT 300',[sid]),rows(db,'SELECT id,reason,warning_number,points_applied,school_date,is_void,recorded_by,source FROM behavior_incidents WHERE student_id=? ORDER BY id DESC LIMIT 150',[sid]),rows(db,`SELECT score_type,SUM(points) AS n FROM score_entries WHERE student_id=? AND is_void=0 GROUP BY score_type`,[sid])]);const sums=Object.fromEntries(allSums.map(x=>[x.score_type,Number(x.n)]));return {totals:{merit:sums.merit||0,conduct:sums.conduct||0,adjustment:sums.adjustment||0,remaining:Math.max(0,(sums.conduct||0)-(sums.adjustment||0))},ledger,incidents}}
async function addIncident(pool,u,data){staff(u);const sid=C.id(data.student_id),rid=C.id(data.rule_id),date=dateWindow(data.school_date);return tx(pool,async db=>{
 if(!await scoreStudentAllowed(db,u,sid))throw C.err(403,'forbidden');await one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',[sid]);const rule=await one(db,'SELECT * FROM conduct_rules WHERE id=? AND active=1',[rid]);if(!rule)throw C.err(404,'rule_not_found');if(['serious','very_serious'].includes(rule.category)&&!['admin','affairs'].includes(u.role))throw C.err(403,'affairs_only');
 const [count]=await db.execute('SELECT COUNT(*) AS n FROM behavior_incidents WHERE student_id=? AND rule_id=? AND is_void=0',[sid,rid]);const warn=Number(count[0].n)+1;const points=warn>Number(rule.warnings_free)?Number(rule.points):0;
 const [res]=await db.execute("INSERT INTO behavior_incidents(student_id,rule_id,recorded_by,reason,school_date,warning_number,points_applied) VALUES(?,?,?,?,?,?,?)",[sid,rid,u.id,C.saneString(data.reason||rule.title,255),date,warn,points]);if(points>0)await db.execute("INSERT INTO score_entries(student_id,actor_id,score_type,points,reason,incident_id) VALUES(?,?,'conduct',?,?,?)",[sid,u.id,points,rule.title,res.insertId]);const outcome=points>0?'หักคะแนน '+points+' คะแนน':'ตักเตือนครั้งที่ '+warn+' จาก '+Number(rule.warnings_free);
 const detail=('รายการพฤติกรรม '+rule.title+' วันที่ '+date+' • '+outcome).slice(0,240);
 await notifyStudent(db,sid,points>0?'score':'behavior',points>0?'แจ้งหักคะแนนพฤติกรรม':'แจ้งตักเตือนพฤติกรรม',detail);
 await notifyAdvisors(db,sid,points>0?'score':'behavior',points>0?'แจ้งนักเรียนถูกหักคะแนน':'แจ้งนักเรียนได้รับคำเตือน',
  ('นักเรียนในห้องที่ปรึกษามี'+detail).slice(0,255));
 await log(db,u.id,'incident_created','behavior_incidents',res.insertId);
 return {id:res.insertId,warning_number:warn,points_applied:points};
})}
async function scoreAdd(pool,u,data){staff(u);
 const sid=C.id(data.student_id),kind=data.score_type;
 if(!['merit','adjustment'].includes(kind))throw C.err(400,'invalid_score_type');
 // Teachers can apply approved adjustments; remaining conduct debt is checked atomically.
 const points=Number(data.points);
 if(!Number.isSafeInteger(points)||points<1||points>100000)throw C.err(400,'invalid_points');
 return tx(pool,async db=>{
  if(!await scoreStudentAllowed(db,u,sid))throw C.err(403,'forbidden');
  // Lock student row so competing adjustments for the same child serialize.
  const student=await one(db,'SELECT id FROM students WHERE id=? AND active=1 FOR UPDATE',[sid]);
  if(!student)throw C.err(404,'student_not_found');
  if(kind==='adjustment'){
   const sums=await rows(db,`SELECT score_type,COALESCE(SUM(points),0) AS amount FROM score_entries WHERE student_id=? AND is_void=0 AND score_type IN ('conduct','adjustment') GROUP BY score_type`,[sid]);
   const amount=Object.fromEntries(sums.map(x=>[x.score_type,Number(x.amount)]));
   const remaining=Math.max(0,(amount.conduct||0)-(amount.adjustment||0));
   if(points>remaining)throw C.err(409,'adjustment_exceeds_remaining_conduct');
  }
  const [r]=await db.execute('INSERT INTO score_entries(student_id,actor_id,score_type,points,reason) VALUES(?,?,?,?,?)',[sid,u.id,kind,points,C.saneString(data.reason,255)]);
  await log(db,u.id,'score_created','score_entries',r.insertId);
  await notifyStudent(db,sid,'score','แจ้งคะแนน',`มีการบันทึกคะแนน ${kind}`);
  return {id:r.insertId};
 })
}
// The legacy /api/behavior/incident/:id/void route must obey the same
// score and truancy invariants as the original score-history cancellation.
// Lock the student before touching incidents so concurrent adjustments and
// awards cannot race a cancellation. Preserve all rows as soft-voided history.
async function voidIncident(pool,u,incidentId){
 staff(u);
 const id=C.id(incidentId);
 return tx(pool,async db=>{
  const pointer=await one(db,'SELECT student_id FROM behavior_incidents WHERE id=?',[id]);
  if(!pointer)throw C.err(404,'not_found');
  const sid=C.id(pointer.student_id);
  const pupil=await one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',[sid]);
  if(!pupil)throw C.err(404,'not_found');
  const item=await one(db,
   'SELECT id,student_id,recorded_by,source,points_applied,is_void FROM behavior_incidents WHERE id=? AND student_id=? FOR UPDATE',
   [id,sid]);
  if(!item||Number(item.is_void)!==0)throw C.err(404,'not_found');
  if(u.role!=='admin'&&u.role!=='affairs'&&String(item.recorded_by)!==String(u.id))
   throw C.err(403,'forbidden');
  // Automatic truancy is owned by period attendance. Even an administrator
  // must correct the originating attendance record to reverse that event.
  if(item.source!=='manual')throw C.err(403,'system_record');
  const linked=await rows(db,
   "SELECT id,score_type,points FROM score_entries WHERE incident_id=? AND is_void=0 FOR UPDATE",
   [id]);
  if(linked.some(entry=>entry.score_type!=='conduct'||
    !Number.isSafeInteger(Number(entry.points))||Number(entry.points)<0))
   throw C.err(409,'score_incident_state_changed');
  const deduction=linked.reduce((total,entry)=>total+Number(entry.points),0);
  if((Number(item.points_applied)||0)!==deduction)
   throw C.err(409,'score_incident_state_changed');
  if(deduction){
   const totals=await rows(db,
    "SELECT score_type,COALESCE(SUM(points),0) AS points FROM score_entries WHERE student_id=? AND is_void=0 AND score_type IN ('conduct','adjustment') GROUP BY score_type",
    [sid]);
   const sums=Object.fromEntries(totals.map(x=>[x.score_type,Number(x.points)]));
   if(!Number.isFinite(sums.conduct??0)||!Number.isFinite(sums.adjustment??0)||
     (sums.conduct||0)-deduction<(sums.adjustment||0))
    throw C.err(409,'cancel_adjustment_first');
  }
  // A warning-only event may legitimately have zero ledger rows.
  await db.execute('UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',[id]);
  await db.execute('UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0',[id]);
  await log(db,u.id,'incident_voided','behavior_incidents',id);
  // Queue exactly one correction per linked active account, within the
  // transaction. Repeating a void is rejected before reaching this point.
  const notificationType=deduction>0?'score':'behavior';
  const correction='โรงเรียนยกเลิกรายการ'+
   (deduction>0?'หักคะแนนพฤติกรรม':'ตักเตือนพฤติกรรม')+
   'ที่เคยบันทึก กรุณาตรวจสอบประวัติล่าสุด';
  await notifyStudent(db,sid,notificationType,'แก้ไขประวัติพฤติกรรม',correction);
  await notifyAdvisors(db,sid,notificationType,'แก้ไขรายการนักเรียนในความดูแล',correction);
  return {ok:true,history_retained:true};
 });
}
async function lateSelf(pool,u){deny(['student'],u);const now=C.bkkNow();return tx(pool,async db=>{
 const cutoff=await require('./legacy-school-settings-live.cjs').lateCutoff(db);
 const [hour,minute]=cutoff.split(':').map(Number);
 if(now.mins<hour*60+minute)throw C.err(400,'late_gate_not_open');
 const link=await one(db,`SELECT sl.student_id FROM student_account_links sl
   JOIN students s ON s.id=sl.student_id AND s.active=1
   WHERE sl.account_id=? FOR UPDATE`,[u.id]);
  if(!link)throw C.err(403,'student_account_missing');const sid=link.student_id;
 const existing=await one(db,'SELECT id,state FROM late_records WHERE student_id=? AND school_date=? FOR UPDATE',[sid,now.day]);
 if(existing){
  // The response to the first scan may be lost. A re-scan confirms the same
  // approved late record without creating a new event, score or notification.
  const daily=await one(db,
   'SELECT status,recorded_by FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',
   [sid,now.day]);
  if(existing.state==='approved'&&daily?.status==='late'&&
     String(daily.recorded_by)===String(u.id))
   return {ok:true,school_date:now.day,replayed:true};
  // An admin-cancelled QR is kept to preserve history and the unique student/date key.
  // The pupil can scan again only while no daily attendance exists.
  if(existing.state==='cancelled'&&!daily){
   const [changed]=await db.execute(
    "UPDATE late_records SET state='approved',arrived_at=UTC_TIMESTAMP() WHERE id=? AND student_id=? AND school_date=? AND state='cancelled'",
    [C.id(existing.id),sid,now.day]);
   if(Number(changed?.affectedRows)!==1)throw C.err(409,'late_already_recorded');
   // Insert without ON DUPLICATE UPDATE: do not overwrite a teacher entry.
   await db.execute(
    "INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,'late',?)",
    [sid,now.day,u.id]);
   await notifyStudent(db,sid,'late','แจ้งมาสาย',`ลงชื่อมาสายวันที่ ${now.day}`);
   await notifyAdvisors(db,sid,'late','นักเรียนมาสาย',
    `มีนักเรียนลงชื่อมาสายวันที่ ${now.day}`);
   await log(db,u.id,'late_self_rescan_after_cancel','late_records',existing.id);
   return {ok:true,school_date:now.day,rescanned:true};
  }
  throw C.err(409,'late_already_recorded');
 }
 // A first QR scan must not replace attendance that a teacher recorded.
 // A plain INSERT and the transaction also protect against concurrent writes.
 const recorded=await one(db,
  'SELECT status,recorded_by FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',
  [sid,now.day]);
 if(recorded)throw C.err(409,'late_already_recorded');
 await db.execute("INSERT INTO late_records(student_id,school_date,arrived_at,state) VALUES(?,?,UTC_TIMESTAMP(),'approved')",[sid,now.day]);
 await db.execute("INSERT INTO daily_attendance(student_id,school_date,status,recorded_by) VALUES(?,?,'late',?)",[sid,now.day,u.id]);await notifyStudent(db,sid,'late','แจ้งมาสาย',`ลงชื่อมาสายวันที่ ${now.day}`);
 await notifyAdvisors(db,sid,'late','นักเรียนมาสาย',
  `มีนักเรียนลงชื่อมาสายวันที่ ${now.day}`);
 await log(db,u.id,'late_self_check','students',sid);return {ok:true,school_date:now.day};
})}
async function lateQueue(db,u,date){
 staff(u);
 const day=C.ymd(date),past=day!==C.bkkNow().day;
 const joins=past?
  'JOIN student_enrollments e ON e.student_id=l.student_id AND e.start_date<=l.school_date AND (e.end_date IS NULL OR e.end_date>l.school_date) JOIN classrooms c ON c.id=e.classroom_id':
  'JOIN classrooms c ON c.id=s.classroom_id';
 const from='FROM late_records l JOIN students s ON s.id=l.student_id '+joins;
 const select='SELECT l.student_id,s.full_name,c.label AS classroom_label,l.arrived_at '+from;
 if(u.role==='admin'||u.role==='affairs')
  return rows(db,select+" WHERE l.school_date=? AND l.state='approved' ORDER BY l.arrived_at DESC",[day]);
 return rows(db,select+" JOIN classroom_advisors a ON a.classroom_id=c.id AND a.teacher_id=? WHERE l.school_date=? AND l.state='approved' ORDER BY l.arrived_at DESC",[u.id,day]);
}
async function records(db,u,sid){const studentId=C.id(sid);if(!await studentAllowed(db,u,studentId))throw C.err(403,'forbidden');const student=await one(db,'SELECT id,student_no,full_name,classroom_id FROM students WHERE id=? AND active=1',[studentId]);if(!student)throw C.err(404,'student_not_found');const [daily,period,late,score]=await Promise.all([rows(db,'SELECT school_date,status FROM daily_attendance WHERE student_id=? ORDER BY school_date DESC LIMIT 120',[studentId]),rows(db,`SELECT p.school_date,
  CASE WHEN p.status='absent' AND EXISTS (
   SELECT 1 FROM behavior_incidents b
    WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id
     AND b.school_date=p.school_date
     AND b.source='truancy' AND b.is_void=0
  ) THEN 'truancy' ELSE p.status END AS status,
  t.subject,t.period_start FROM period_attendance p JOIN timetables t ON t.id=p.timetable_id WHERE p.student_id=? ORDER BY p.school_date DESC LIMIT 120`,[studentId]),rows(db,'SELECT school_date,arrived_at,state FROM late_records WHERE student_id=? ORDER BY school_date DESC LIMIT 60',[studentId]),scores(db,u,studentId)]);return {student,daily,period,late,score};}
async function dashboard(db,u){
 if(['student','guardian'].includes(u.role))return {students:await visibleStudents(db,u)};
 staff(u);const day=C.bkkNow().day;
 const [students]=await db.execute('SELECT COUNT(*) AS n FROM students WHERE active=1');
 const [present]=await db.execute('SELECT status,COUNT(*) AS n FROM daily_attendance WHERE school_date=? GROUP BY status',[day]);
 return {students:Number(students[0].n),day,attendance:Object.fromEntries(present.map(x=>[x.status,Number(x.n)]))};
}
module.exports={deny,staff,admin,dateWindow,guardTruancyReversal,notifyAdvisors,notifyStudent,rooms,dailyRooms,visibleStudents,studentAllowed,scoreStudentAllowed,teacherRoom,students,scoreRoster,advisers,setAdvisors,timetableList,scheduleWrite,dailyRead,dailyWrite,periodRead,periodWrite,scores,addIncident,scoreAdd,voidIncident,lateSelf,lateQueue,records,dashboard};
