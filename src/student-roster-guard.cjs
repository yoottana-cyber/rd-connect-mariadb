'use strict';
// Central guard for all Admin roster upserts. The caller must have locked
// the students row (SELECT ... FOR UPDATE) in the same MariaDB transaction.
// School membership is effective-dated; never backdate room/roll edits.
const C=require('./core.cjs'),D=require('./database.cjs');
async function preserve(db,student,newClassroomId,newRoll){
 const sid=C.id(student.id),room=C.id(newClassroomId);
 const roll=Number(newRoll);
 if(!Number.isSafeInteger(roll)||roll<1||roll>200)throw C.err(400,'invalid_roll_no');
 const moving=String(student.classroom_id)!==room;
 const renumbering=Number(student.roll_no)!==roll;
 if(!moving&&!renumbering)return {changed:false};
 const day=C.bkkNow().day;
 const open=await D.rows(db,`SELECT id,classroom_id,roll_no,
  DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date
  FROM student_enrollments WHERE student_id=? AND end_date IS NULL
  ORDER BY id FOR UPDATE`,[sid]);
 if(open.length!==1||String(open[0].classroom_id)!==String(student.classroom_id))
  throw C.err(409,'import_enrollment_inconsistent');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(open[0].start_date))||String(open[0].start_date)>day)
  throw C.err(409,'import_enrollment_inconsistent');
 if(moving){
  // These entries belong to the old classroom on this date. Do not reattribute
  // them just to accept a spreadsheet, even when a batch has many rows.
  for(const table of ['daily_attendance','period_attendance','late_records']){
   const entry=await D.one(db,'SELECT id FROM '+table+' WHERE student_id=? AND school_date=? LIMIT 1 FOR UPDATE',[sid,day]);
   if(entry)throw C.err(409,'import_transfer_attendance_today');
  }
  if(String(open[0].start_date)===day)throw C.err(409,'import_enrollment_started_today');
  const occupied=await D.one(db,`SELECT id FROM students WHERE classroom_id=? AND roll_no=?
   AND active=1 AND id<>? LIMIT 1 FOR UPDATE`,[room,roll,sid]);
  if(occupied)throw C.err(409,'import_transfer_roll_taken');
 }
 if(String(open[0].start_date)===day){
  // Same-room renumbering on the first day changes only that day's roster.
  await db.execute('UPDATE student_enrollments SET roll_no=? WHERE id=?',[roll,open[0].id]);
 }else{
  await db.execute('UPDATE student_enrollments SET end_date=? WHERE id=?',[day,open[0].id]);
  await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',
   [sid,room,day,roll]);
 }
 return {changed:true,moved:moving,renumbered:renumbering};
}
module.exports={preserve};
