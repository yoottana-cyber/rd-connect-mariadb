'use strict';
// Admin-only plan and execution for the original student-transfer screen.
// No writes to historical attendance, scores, guardians, or student identity.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const CREATE_SQL=[
 'CREATE TABLE IF NOT EXISTS student_transfer_plans (',
 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,',
 'student_id BIGINT UNSIGNED NOT NULL,',
 'school_year SMALLINT UNSIGNED NOT NULL,',
 'term TINYINT UNSIGNED NOT NULL,',
 'from_classroom_id BIGINT UNSIGNED NOT NULL,',
 'to_classroom_id BIGINT UNSIGNED NOT NULL,',
 "state ENUM('planned','applied','cancelled') NOT NULL DEFAULT 'planned',",
 'created_by BIGINT UNSIGNED NOT NULL,',
 'created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
 'applied_by BIGINT UNSIGNED NULL,',
 'applied_at DATETIME NULL,',
 'effective_date DATE NULL,',
 'applied_roll_no SMALLINT UNSIGNED NULL,',
 'KEY ix_transfer_student (student_id,state,id),',
 'KEY ix_transfer_destination (to_classroom_id),',
 'CONSTRAINT fk_transfer_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,',
 'CONSTRAINT fk_transfer_from FOREIGN KEY (from_classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,',
 'CONSTRAINT fk_transfer_to FOREIGN KEY (to_classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,',
 'CONSTRAINT fk_transfer_created_by FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE RESTRICT,',
 'CONSTRAINT fk_transfer_applied_by FOREIGN KEY (applied_by) REFERENCES accounts(id) ON DELETE SET NULL',
 ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
].join(' ');
let initialized=false;
async function ensureSchema(pool){
 if(initialized)return;
 const db=await pool.getConnection();
 try{
  await db.execute(CREATE_SQL);initialized=true;
 }catch(e){
  if(['ER_TABLEACCESS_DENIED_ERROR','ER_DBACCESS_DENIED_ERROR',
   'ER_SPECIFIC_ACCESS_DENIED_ERROR','ER_CANT_CREATE_TABLE','ER_CANNOT_ADD_FOREIGN'].includes(e?.code))
   throw C.err(503,'student_transfer_schema_install_required');
  throw e;
 }finally{db.release()}
}
function validateCreate(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).sort().join(',')!=='school_year,student_id,term,to_classroom_id')
  throw C.err(400,'invalid_transfer_plan');
 const student_id=C.id(body.student_id),to_classroom_id=C.id(body.to_classroom_id);
 const school_year=Number(body.school_year),term=Number(body.term);
 if(!Number.isInteger(school_year)||school_year<2500||school_year>2700||
  ![1,2].includes(term))throw C.err(400,'invalid_transfer_term');
 return {student_id,to_classroom_id,school_year,term};
}
function validateExecute(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).join(',')!=='roll_no')
  throw C.err(400,'invalid_transfer_execute');
 const roll_no=Number(body.roll_no);
 if(!Number.isInteger(roll_no)||roll_no<1||roll_no>200)
  throw C.err(400,'invalid_transfer_roll');
 return roll_no;
}
async function list(db,u,studentId){
 S.admin(u);
 const sid=C.id(studentId);
 const exists=await D.one(db,'SELECT id FROM students WHERE id=?',[sid]);
 if(!exists)throw C.err(404,'student_not_found');
 try{
  const items=await D.rows(db,[
   'SELECT p.id,p.school_year,p.term,p.from_classroom_id,p.to_classroom_id,',
   'r1.label AS from_room,r2.label AS to_room,p.state,p.applied_roll_no,',
   "DATE_FORMAT(p.effective_date,'%Y-%m-%d') AS effective_date",
   'FROM student_transfer_plans p',
   'JOIN classrooms r1 ON r1.id=p.from_classroom_id',
   'JOIN classrooms r2 ON r2.id=p.to_classroom_id',
   'WHERE p.student_id=? ORDER BY p.id DESC LIMIT 201'
  ].join(' '),[sid]);
  if(items.length>200)throw C.err(413,'student_transfer_history_too_large');
  return {items:items.map(x=>({...x,id:Number(x.id),
   from_classroom_id:Number(x.from_classroom_id),to_classroom_id:Number(x.to_classroom_id),
   school_year:Number(x.school_year),term:Number(x.term),
   applied_roll_no:x.applied_roll_no==null?null:Number(x.applied_roll_no)})),schema_ready:true};
 }catch(e){
  // A read never mutates the schema. The first explicit admin POST can install
  // the missing table, or an operator can run the bundled migration.
  if(e?.code==='ER_NO_SUCH_TABLE')return {items:[],schema_ready:false};
  throw e;
 }
}
async function create(pool,u,body){
 S.admin(u);
 const v=validateCreate(body);
 await ensureSchema(pool); // DDL outside transaction; no implicit partial commit.
 return D.tx(pool,async db=>{
  const student=await D.one(db,
   'SELECT id,classroom_id,active FROM students WHERE id=? FOR UPDATE',[v.student_id]);
  if(!student)throw C.err(404,'student_not_found');
  if(Number(student.active)!==1)throw C.err(409,'transfer_student_inactive');
  if(String(student.classroom_id)===v.to_classroom_id)
   throw C.err(409,'transfer_same_room');
  const dest=await D.one(db,
   'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[v.to_classroom_id]);
  if(!dest)throw C.err(404,'transfer_target_room_not_found');
  const previous=await D.one(db,[
   "SELECT id FROM student_transfer_plans WHERE student_id=? AND school_year=? AND term=?",
   "AND state='planned' LIMIT 1 FOR UPDATE"
  ].join(' '),[v.student_id,v.school_year,v.term]);
  if(previous)throw C.err(409,'transfer_plan_already_exists');
  const [result]=await db.execute([
   'INSERT INTO student_transfer_plans',
   '(student_id,school_year,term,from_classroom_id,to_classroom_id,state,created_by)',
   "VALUES(?,?,?,?,?,'planned',?)"
  ].join(' '),[v.student_id,v.school_year,v.term,student.classroom_id,
   v.to_classroom_id,u.id]);
  await D.log(db,u.id,'student_transfer_planned','student_transfer_plans',result.insertId);
  return {ok:true,id:Number(result.insertId),state:'planned'};
 });
}
async function execute(pool,u,rawId,body){
 S.admin(u);
 const id=C.id(rawId),roll_no=validateExecute(body);
 // Table is created by a prior explicit plan-save; do not install on execute.
 return D.tx(pool,async db=>{
  const seed=await D.one(db,
   'SELECT id,student_id FROM student_transfer_plans WHERE id=?',[id]);
  if(!seed)throw C.err(404,'transfer_plan_not_found');
  // Lock student before plan in both create and execute to serialize plan work.
  const student=await D.one(db,
   'SELECT id,classroom_id,active FROM students WHERE id=? FOR UPDATE',[seed.student_id]);
  if(!student)throw C.err(404,'student_not_found');
  const plan=await D.one(db,
   'SELECT * FROM student_transfer_plans WHERE id=? FOR UPDATE',[id]);
  if(!plan||plan.state!=='planned')
   throw C.err(409,'transfer_plan_already_processed');
  if(Number(student.active)!==1)throw C.err(409,'transfer_student_inactive');
  if(String(student.classroom_id)!==String(plan.from_classroom_id)||
   String(plan.from_classroom_id)===String(plan.to_classroom_id))
   throw C.err(409,'transfer_plan_room_changed');
  const target=await D.one(db,
   'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',
   [plan.to_classroom_id]);
  if(!target)throw C.err(409,'transfer_target_room_not_found');
  const day=C.bkkNow().day;
  // Daily, period and QR late checks all refer to the actual day of execution.
  // Abort rather than reattribute records made by teachers earlier today.
  for(const table of ['daily_attendance','period_attendance','late_records']){
   const today=await D.one(db,
    'SELECT id FROM '+table+' WHERE student_id=? AND school_date=? LIMIT 1 FOR UPDATE',
    [student.id,day]);
   if(today)throw C.err(409,'transfer_attendance_today');
  }
  const collision=await D.one(db,
   'SELECT id FROM students WHERE classroom_id=? AND roll_no=? AND active=1 AND id<>? LIMIT 1 FOR UPDATE',
   [plan.to_classroom_id,roll_no,student.id]);
  if(collision)throw C.err(409,'transfer_roll_taken');
  const open=await D.rows(db,
   'SELECT id,classroom_id,DATE_FORMAT(start_date,\'%Y-%m-%d\') AS start_date FROM student_enrollments WHERE student_id=? AND end_date IS NULL ORDER BY id FOR UPDATE',
   [student.id]);
  if(open.length!==1||String(open[0].classroom_id)!==String(plan.from_classroom_id))
   throw C.err(409,'transfer_enrollment_inconsistent');
  if(String(open[0].start_date)>=day)
   throw C.err(409,'transfer_enrollment_started_today');
  await db.execute('UPDATE student_enrollments SET end_date=? WHERE id=?',[day,open[0].id]);
  await db.execute(
   'INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',
   [student.id,plan.to_classroom_id,day,roll_no]);
  const [moved]=await db.execute(
   'UPDATE students SET classroom_id=?,roll_no=? WHERE id=? AND classroom_id=? AND active=1',
   [plan.to_classroom_id,roll_no,student.id,plan.from_classroom_id]);
  if(Number(moved.affectedRows)!==1)throw C.err(409,'transfer_plan_room_changed');
  await db.execute([
   "UPDATE student_transfer_plans SET state='applied',effective_date=?,applied_roll_no=?,",
   'applied_by=?,applied_at=UTC_TIMESTAMP() WHERE id=? AND state=\'planned\''
  ].join(' '),[day,roll_no,u.id,id]);
  await D.log(db,u.id,'student_transfer_applied','student_transfer_plans',id);
  return {ok:true,state:'applied',id:Number(id),student_id:Number(student.id),
   to_classroom_id:Number(plan.to_classroom_id),roll_no,effective_date:day};
 });
}
// A wrong future plan must be cancellable without executing a classroom move.
async function cancel(pool,u,rawId,body){
 S.admin(u);
 const id=C.id(rawId);
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).length!==0)throw C.err(400,'invalid_transfer_cancel');
 return D.tx(pool,async db=>{
  const seed=await D.one(db,'SELECT id,student_id FROM student_transfer_plans WHERE id=?',[id]);
  if(!seed)throw C.err(404,'transfer_plan_not_found');
  // Match execute lock order: student first, then the requested plan.
  const student=await D.one(db,
   'SELECT id FROM students WHERE id=? FOR UPDATE',[seed.student_id]);
  if(!student)throw C.err(404,'student_not_found');
  const plan=await D.one(db,
   'SELECT id,state FROM student_transfer_plans WHERE id=? FOR UPDATE',[id]);
  if(!plan||plan.state!=='planned')throw C.err(409,'transfer_plan_already_processed');
  const [changed]=await db.execute(
   "UPDATE student_transfer_plans SET state='cancelled' WHERE id=? AND state='planned'",[id]);
  if(Number(changed.affectedRows)!==1)throw C.err(409,'transfer_plan_already_processed');
  await D.log(db,u.id,'student_transfer_cancelled','student_transfer_plans',id);
  return {ok:true,id:Number(id),state:'cancelled'};
 });
}
module.exports={CREATE_SQL,ensureSchema,validateCreate,validateExecute,list,create,execute,cancel};
