'use strict';
// School administrator student roster actions for the existing original UI.
// All updates are transactional; identity is student_no, never the classroom roll.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const {tx,one,log}=D;
const fields=new Set(['id','classroom_id','roll_no','student_no','full_name','active']);
function parse(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).some(key=>!fields.has(key)))throw C.err(400,'invalid_student_request');
 const student_no=C.saneString(input.student_no,32);
 const full_name=C.saneString(input.full_name,180);
 const classroom_id=C.id(input.classroom_id);
 const roll_no=Number(input.roll_no);
 if(!Number.isSafeInteger(roll_no)||roll_no<1||roll_no>200)
  throw C.err(400,'invalid_roll_no');
 const active=Number(input.active);
 if(![0,1].includes(active)||![0,1,'0','1',true,false].includes(input.active))
  throw C.err(400,'invalid_student_status');
 return {student_no,full_name,classroom_id,roll_no,active};
}
async function revokeStudentSessions(db,id){
 // A suspended student must not retain an authenticated session.
 // Guardians may have other children; never revoke their accounts/sessions.
 await db.execute(`DELETE FROM sessions WHERE account_id IN
  (SELECT account_id FROM student_account_links WHERE student_id=?)`,[id]);
}
async function create(p,u,input){
 S.admin(u);
 const v=parse(input);
 if(v.active!==1||input.id!==undefined)throw C.err(400,'invalid_new_student');
 return tx(p,async db=>{
  const room=await one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[v.classroom_id]);
  if(!room)throw C.err(404,'room_not_found');
  const existing=await one(db,'SELECT id FROM students WHERE student_no=? FOR UPDATE',[v.student_no]);
  if(existing)throw C.err(409,'student_number_exists');
  const [result]=await db.execute(
   'INSERT INTO students(student_no,full_name,classroom_id,roll_no,active) VALUES(?,?,?,?,1)',
   [v.student_no,v.full_name,v.classroom_id,v.roll_no]);
  const sid=result.insertId,day=C.bkkNow().day;
  await db.execute(
   'INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',
   [sid,v.classroom_id,day,v.roll_no]);
  await log(db,u.id,'student_created','students',sid);
  return {ok:true,id:sid,created:true};
 });
}
async function update(p,u,id,input){
 S.admin(u);
 const sid=C.id(id),v=parse(input);
 if(input.id!=null&&C.id(input.id)!==sid)throw C.err(400,'student_id_mismatch');
 return tx(p,async db=>{
  const old=await one(db,
   'SELECT id,student_no,classroom_id,roll_no,active FROM students WHERE id=? FOR UPDATE',[sid]);
  if(!old)throw C.err(404,'student_not_found');
  if(v.student_no!==String(old.student_no))throw C.err(409,'student_number_immutable');
  // A room transfer changes the child's attendance history. Use the separate
  // school transfer workflow rather than silently moving an existing record.
  if(v.classroom_id!==String(old.classroom_id))throw C.err(409,'use_student_transfer');
  await db.execute('UPDATE students SET full_name=?,roll_no=?,active=? WHERE id=?',
   [v.full_name,v.roll_no,v.active,sid]);
  if(Number(old.roll_no)!==v.roll_no)
   await db.execute(
    'UPDATE student_enrollments SET roll_no=? WHERE student_id=? AND end_date IS NULL',
    [v.roll_no,sid]);
  if(Number(old.active)!==v.active&&v.active===0)await revokeStudentSessions(db,sid);
  await log(db,u.id,'student_updated','students',sid);
  return {ok:true,id:Number(sid),active:v.active,updated:true};
 });
}
async function archive(p,u,id,body){
 S.admin(u);
 const sid=C.id(id);
 if(!body||typeof body.confirm!=='string'||Object.keys(body).some(k=>k!=='confirm'))
  throw C.err(400,'student_confirmation_required');
 return tx(p,async db=>{
  const old=await one(db,
   'SELECT id,student_no,active FROM students WHERE id=? FOR UPDATE',[sid]);
  if(!old)throw C.err(404,'student_not_found');
  if(body.confirm!==String(old.student_no))throw C.err(400,'student_confirmation_mismatch');
  if(Number(old.active)!==0){
   await db.execute('UPDATE students SET active=0 WHERE id=?',[sid]);
   await revokeStudentSessions(db,sid);
   await log(db,u.id,'student_archived','students',sid);
  }
  // Links and all student attendance/score history are retained.
  // Portal access to suspended students is forbidden by visibleStudents().
  return {ok:true,id:Number(sid),archived:true,history_retained:true};
 });
}
// A student's historic classroom membership is independent of the current
// roster. Never backfill or invent enrollments from today's classroom.
async function enrollments(db,u,studentId){
 S.admin(u);
 const sid=C.id(studentId);
 const student=await D.one(db,'SELECT id FROM students WHERE id=?',[sid]);
 if(!student)throw C.err(404,'student_not_found');
 const items=await D.rows(db,[
  'SELECT e.id,e.classroom_id,c.label AS classroom_label,e.roll_no,',
  "DATE_FORMAT(e.start_date,'%Y-%m-%d') AS start_date,",
  "DATE_FORMAT(e.end_date,'%Y-%m-%d') AS end_date",
  'FROM student_enrollments e',
  'JOIN classrooms c ON c.id=e.classroom_id',
  'WHERE e.student_id=? ORDER BY e.start_date DESC,e.id DESC LIMIT 2001'
 ].join(' '),[sid]);
 if(items.length>2000)throw C.err(413,'student_enrollment_history_too_large');
 return {items:items.map(x=>({...x,id:Number(x.id),classroom_id:Number(x.classroom_id),
  roll_no:Number(x.roll_no)})),source:'student_enrollments'};
}
module.exports={parse,create,update,archive,enrollments};
