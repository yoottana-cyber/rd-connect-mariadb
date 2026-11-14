'use strict';
// Enable the existing printed "gate" QR to work with the school MariaDB,
// without inventing request history or resetting daily attendance.
const C=require('./core.cjs'),D=require('./database.cjs'),
 S=require('./service.cjs'),QR=require('qrcode');
async function print(u,cfg,db){
 S.staff(u);
 const cutoff=db?await require('./legacy-school-settings-live.cjs').lateCutoff(db):'08:00';
 const url=cfg.publicUrl+'/?late_qr=gate';
 const svg=await QR.toString(url,{type:'svg',errorCorrectionLevel:'M',margin:3,width:400});
 return {url,svg,cutoff_time:cutoff,permanent:true};
}
async function queue(db,u,schoolDate){
 S.staff(u);
 const date=C.ymd(schoolDate||C.bkkNow().day);
 const isSchoolwide=u.role==='admin'||u.role==='affairs';
 const entries=await D.rows(db,`SELECT l.id AS auto_id,l.student_id,
  s.student_no,s.full_name,e.roll_no,c.label AS classroom_label,l.school_date,
  DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at,
  l.state,d.status AS daily_status,d.recorded_by AS daily_actor,
  sl.account_id AS student_account_id
  FROM late_records l
  JOIN students s ON s.id=l.student_id
  JOIN student_enrollments e ON e.student_id=l.student_id
   AND e.start_date<=l.school_date AND (e.end_date IS NULL OR e.end_date>l.school_date)
  JOIN classrooms c ON c.id=e.classroom_id
  LEFT JOIN daily_attendance d ON d.student_id=l.student_id AND d.school_date=l.school_date
  LEFT JOIN student_account_links sl ON sl.student_id=l.student_id
  WHERE l.school_date=? AND l.state='approved'
    AND (?=1 OR EXISTS (SELECT 1 FROM classroom_advisors ca
      WHERE ca.classroom_id=e.classroom_id AND ca.teacher_id=?))
  ORDER BY l.arrived_at DESC,l.id DESC LIMIT 2001`,[date,isSchoolwide?1:0,u.id]);
 if(entries.length>2000)throw C.err(413,'late_queue_too_large');
 return {date,items:entries.map(row=>({
  id:Number(row.auto_id),auto_id:Number(row.auto_id),
  student_id:String(row.student_id),student_no:String(row.student_no),
  full_name:String(row.full_name),roll_no:Number(row.roll_no),
  classroom_label:String(row.classroom_label),school_date:date,
  arrived_at:String(row.arrived_at),state:'verified',
  // Admin can correct only a QR-created "late" that was not changed
  // later by a teacher. The old status cannot be reconstructed automatically.
  can_delete:['admin','affairs'].includes(u.role)&&row.daily_status==='late'&&
   row.student_account_id!=null&&String(row.daily_actor)===String(row.student_account_id),
  can_delete_rejected:false
 }))};
}
async function submit(pool,readConnection,u,body){
 S.deny(['student'],u);
 if(!body||typeof body!=='object'||Array.isArray(body)||body.token!=='gate')
  throw C.err(400,'invalid_late_qr');
 if(body.reason!==undefined&&(typeof body.reason!=='string'||body.reason.trim()))
  throw C.err(409,'late_reason_not_persisted');
 const result=await S.lateSelf(pool,u);
 const latest=await D.one(readConnection,`SELECT
  DATE_FORMAT(DATE_ADD(l.arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at
  FROM late_records l JOIN student_account_links a ON a.student_id=l.student_id
  WHERE a.account_id=? AND l.school_date=? AND l.state='approved'
  ORDER BY l.id DESC LIMIT 1`,[u.id,result.school_date]);
 return {ok:true,state:'verified',date:result.school_date,arrivedAt:
  latest?.arrived_at||null};
}
// Explicit daily-state correction: a QR link does not contain the prior status.
// Cancel the late row and set the administrator-chosen correct status atomically.
// Audit reason uses a fixed code because audit_logs has no detail JSON column.
async function correct(pool,u,recordId,body){
 S.deny(['admin','affairs'],u);
 const keys=body&&typeof body==='object'&&!Array.isArray(body)?
  Object.keys(body).sort().join(','):'';
 if(keys!=='reason,status'||!['present','absent','leave'].includes(body.status)||
    !['wrong_scan','incorrect_status','school_review'].includes(body.reason))
  throw C.err(400,'invalid_late_correction');
 const id=C.id(recordId);
 return D.tx(pool,async db=>{
  // Every attendance and score writer must lock the student first.
  // QR correction used to lock late_records before the student, which could
  // deadlock against simultaneous teacher attendance edits.
  const pointer=await D.one(db,'SELECT student_id FROM late_records WHERE id=?',[id]);
  if(!pointer)throw C.err(404,'late_record_not_found');
  const student=await D.one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',
   [C.id(pointer.student_id)]);
  if(!student)throw C.err(404,'late_record_not_found');
  const late=await D.one(db,`SELECT id,student_id,
   DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,state
   FROM late_records WHERE id=? FOR UPDATE`,[id]);
  if(!late||late.state!=='approved')throw C.err(404,'late_record_not_found');
  const sid=C.id(late.student_id),date=C.ymd(late.school_date);
  const daily=await D.one(db,
   'SELECT id,status,recorded_by FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',
   [sid,date]);
  const link=await D.one(db,'SELECT account_id FROM student_account_links WHERE student_id=?',[sid]);
  if(!daily||daily.status!=='late'||!link||String(daily.recorded_by)!==String(link.account_id))
   throw C.err(409,'late_attendance_already_changed');
  // Daily absence suppresses truancy for the same school day. Keep the
  // score/incident ledger consistent with existing dailyWrite semantics.
  if(body.status==='absent'){
   const incidents=await D.rows(db,
    "SELECT id FROM behavior_incidents WHERE student_id=? AND school_date=? AND source='truancy' AND is_void=0 FOR UPDATE",
    [sid,date]);
   if(incidents.length){
    // Reuse the same integrity check as daily and period corrections.
    // Any mismatch rolls back both the QR correction and score changes.
    try{
     await S.guardTruancyReversal(db,sid,incidents.map(item=>item.id));
    }catch(error){
     if(error?.code==='attendance_score_conflict')
      throw C.err(409,'late_correction_score_conflict');
     throw error;
    }
    for(const incident of incidents){
     await db.execute('UPDATE behavior_incidents SET is_void=1 WHERE id=? AND is_void=0',[incident.id]);
     await db.execute('UPDATE score_entries SET is_void=1 WHERE incident_id=? AND is_void=0',[incident.id]);
     await D.log(db,u.id,'daily_absent_truancy_reversed','behavior_incidents',incident.id);
    }
   }
  }
  const [updated]=await db.execute(
   "UPDATE daily_attendance SET status=?,recorded_by=? WHERE id=? AND status='late' AND recorded_by=?",
   [body.status,C.id(u.id),daily.id,C.id(link.account_id)]);
  if(Number(updated?.affectedRows)!==1)throw C.err(409,'late_attendance_already_changed');
  const [cancelled]=await db.execute("UPDATE late_records SET state='cancelled' WHERE id=? AND state='approved'",[id]);
  if(Number(cancelled?.affectedRows)!==1)throw C.err(409,'late_record_not_found');
  await D.log(db,u.id,'late_qr_corrected_'+body.status+'_'+body.reason,'late_records',id);
  await D.log(db,u.id,'daily_late_corrected_to_'+body.status,'daily_attendance',daily.id);
  // A prior Push cannot be recalled. Queue a new correction notice instead.
  await S.notifyStudent(db,sid,'attendance_daily','แก้ไขการเข้าเรียน',
   'โรงเรียนแก้ไขสถานะวันที่ '+date+' เป็น '+body.status);
  return {ok:true,id:Number(id),school_date:date,status:body.status,late_state:'cancelled'};
 });
}

/* Admin-only cancellation: keep the QR row for audit and unmark only the
   late attendance written by that pupil's QR, never guess its prior status. */
async function cancel(pool,u,recordId,body){
 S.deny(['admin','affairs'],u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
    (Object.keys(body).length!==0&&
     !(Object.keys(body).length===1&&['wrong_scan','incorrect_status','school_review'].includes(body.reason))))
  throw C.err(400,'invalid_late_cancel');
 const id=C.id(recordId);
 return D.tx(pool,async db=>{
  const pointer=await D.one(db,'SELECT student_id FROM late_records WHERE id=?',[id]);
  if(!pointer)throw C.err(404,'late_record_not_found');
  const student=await D.one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',
   [C.id(pointer.student_id)]);
  if(!student)throw C.err(404,'late_record_not_found');
  const late=await D.one(db,
   "SELECT id,student_id,DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,state FROM late_records WHERE id=? FOR UPDATE",[id]);
  if(!late||late.state!=='approved')throw C.err(404,'late_record_not_found');
  const sid=C.id(late.student_id),date=C.ymd(late.school_date);
  const daily=await D.one(db,
   'SELECT id,status,recorded_by FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',
   [sid,date]);
  const link=await D.one(db,'SELECT account_id FROM student_account_links WHERE student_id=?',[sid]);
  if(!daily||daily.status!=='late'||!link||
     String(daily.recorded_by)!==String(link.account_id))
   throw C.err(409,'late_attendance_already_changed');
  const incidents=await D.rows(db,
   "SELECT id FROM behavior_incidents WHERE student_id=? AND school_date=? AND source='truancy' AND is_void=0 FOR UPDATE",
   [sid,date]);
  if(incidents.length)throw C.err(409,'late_correction_score_conflict');
  const [deleted]=await db.execute(
   "DELETE FROM daily_attendance WHERE id=? AND student_id=? AND school_date=? AND status='late' AND recorded_by=?",
   [daily.id,sid,date,C.id(link.account_id)]);
  if(Number(deleted?.affectedRows)!==1)throw C.err(409,'late_attendance_already_changed');
  const [changed]=await db.execute(
   "UPDATE late_records SET state='cancelled' WHERE id=? AND state='approved'",[id]);
  if(Number(changed?.affectedRows)!==1)throw C.err(409,'late_record_not_found');
  await D.log(db,u.id,'late_qr_cancelled_'+u.role+'_'+(body.reason||'school_review'),'late_records',id);
  await D.log(db,u.id,'daily_qr_late_unmarked','daily_attendance',daily.id);
  await S.notifyStudent(db,sid,'attendance_daily','ยกเลิกการลงชื่อมาสาย',
   'โรงเรียนยกเลิกการลงชื่อมาสายวันที่ '+date+' กรุณาติดต่อครูเพื่อตรวจสอบสถานะการเข้าเรียน');
  return {ok:true,id:Number(id),school_date:date,late_state:'cancelled',daily_status:'unmarked'};
 });
}
// Attendance stays late; only the QR arrival time is adjusted.
// Never modify a QR record once a teacher has overwritten its daily mark.
async function changeTime(pool,u,recordId,body){
 S.deny(['admin','affairs'],u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).sort().join(',')!=='expected_time,reason,time'||
   !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(body.time))||
   !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(String(body.expected_time))||
   !['incorrect_time','school_review'].includes(body.reason))
  throw C.err(400,'invalid_late_time');
 const id=C.id(recordId);
 return D.tx(pool,async db=>{
  const pointer=await D.one(db,'SELECT student_id FROM late_records WHERE id=?',[id]);
  if(!pointer)throw C.err(404,'late_record_not_found');
  const sid=C.id(pointer.student_id);
  if(!await D.one(db,'SELECT id FROM students WHERE id=? FOR UPDATE',[sid]))
   throw C.err(404,'late_record_not_found');
  const row=await D.one(db,`SELECT id,student_id,
   DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,state,
   DATE_FORMAT(DATE_ADD(arrived_at,INTERVAL 7 HOUR),'%H:%i') AS arrived_at
   FROM late_records WHERE id=? FOR UPDATE`,[id]);
  if(!row||row.state!=='approved')throw C.err(404,'late_record_not_found');
  if(String(row.arrived_at)!==body.expected_time)throw C.err(409,'late_time_changed_reload');
  const cutoff=await require('./legacy-school-settings-live.cjs').lateCutoff(db);
  if(body.time<cutoff)throw C.err(400,'late_time_before_cutoff');
  const daily=await D.one(db,
   'SELECT id,status,recorded_by FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE',
   [sid,row.school_date]);
  const link=await D.one(db,'SELECT account_id FROM student_account_links WHERE student_id=?',[sid]);
  if(!daily||daily.status!=='late'||!link||
     String(daily.recorded_by)!==String(link.account_id))
   throw C.err(409,'late_attendance_already_changed');
  if(body.time===body.expected_time)
   return {ok:true,id:Number(id),school_date:row.school_date,arrived_at:body.time,unchanged:true};
  const [updated]=await db.execute(
   "UPDATE late_records SET arrived_at=DATE_SUB(CONCAT(?, ' ', ?, ':00'),INTERVAL 7 HOUR) WHERE id=? AND state='approved'",
   [row.school_date,body.time,id]);
  if(Number(updated?.affectedRows)!==1)throw C.err(409,'late_time_changed_reload');
  await D.log(db,u.id,'late_qr_time_'+body.expected_time.replace(':','')+'_to_'+
   body.time.replace(':','')+'_'+body.reason,'late_records',id);
  await S.notifyStudent(db,sid,'attendance_daily','แก้ไขเวลามาสาย',
   'โรงเรียนแก้ไขเวลามาสายวันที่ '+row.school_date+' เป็น '+body.time+' น.');
  return {ok:true,id:Number(id),school_date:row.school_date,arrived_at:body.time};
 });
}
module.exports={print,queue,submit,correct,cancel,changeTime};
