'use strict';
// Non-destructive parity extensions. Uses existing MariaDB 21-table schema.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const {one,rows,tx,log}=D;
const Enrollment=require('./rd-care-enrollment-asof.cjs');
const yesNo=v=>{if(typeof v!=='boolean')throw C.err(400,'boolean_required');return v?1:0};
const filterText=(v,max=80)=>{const s=String(v||'').trim();if(s.length>max)throw C.err(400,'filter_too_long');return s};
const positive=(v,def,max)=>{const n=v==null||v===''?def:Number(v);if(!Number.isSafeInteger(n)||n<1||n>max)throw C.err(400,'invalid_pagination');return n};

async function roster(db,u,query={}){
 S.admin(u);
 const roomId=query.classroom_id?C.id(query.classroom_id):null;
 const search=filterText(query.search);
 const page=positive(query.page,1,100000);
 const size=positive(query.page_size,40,200);
 const where=['s.active=1'],args=[];
 if(roomId){where.push('s.classroom_id=?');args.push(roomId)}
 if(search){where.push('(s.student_no LIKE ? OR s.full_name LIKE ?)');args.push('%'+search+'%','%'+search+'%')}
 const condition=where.join(' AND ');
 const result=await one(db,`SELECT COUNT(*) AS total FROM students s WHERE ${condition}`,args);
 const list=await rows(db,`SELECT s.id,s.student_no,s.full_name,s.roll_no,s.classroom_id,c.label AS classroom_label,s.active FROM students s JOIN classrooms c ON c.id=s.classroom_id WHERE ${condition} ORDER BY c.grade,c.room,s.roll_no,s.id LIMIT ? OFFSET ?`,[...args,size,(page-1)*size]);
 return {items:list,total:Number(result?.total||0),page,page_size:size};
}
async function advisorOverview(db,u){
 S.admin(u);
 const entries=await rows(db,`SELECT c.id AS classroom_id,c.label,c.grade,c.room,a.teacher_id,acct.display_name AS teacher_name
 FROM classrooms c LEFT JOIN classroom_advisors a ON a.classroom_id=c.id LEFT JOIN accounts acct ON acct.id=a.teacher_id
 WHERE c.active=1 ORDER BY c.grade,c.room,acct.display_name,acct.id`);
 const output=[];
 for(const x of entries){let item=output[output.length-1];if(!item||String(item.classroom_id)!==String(x.classroom_id)){
 item={classroom_id:x.classroom_id,label:x.label,grade:x.grade,room:x.room,advisors:[]};output.push(item);
 }if(x.teacher_id!=null)item.advisors.push({id:x.teacher_id,display_name:x.teacher_name});}
 return {items:output};
}
async function attendanceOverview(db,u,date){
 S.staff(u);
 const day=C.ymd(date);
 if(day>C.bkkNow().day)throw C.err(400,'future_history_date');
 const historical=day!==C.bkkNow().day;
 let where='c.active=1';
 const staffScope=[];
 if(u.role==='teacher'){
  where+=' AND EXISTS (SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=c.id AND ca.teacher_id=?)';
  staffScope.push(C.id(u.id));
 }
 // One latest effective enrollment per student/day prevents an overlap
 // across two legacy classroom assignments from counting a pupil twice.
 // The rule must match the dated roster and membership guards used for writes.
 const historicalFrom=`FROM classrooms c LEFT JOIN student_enrollments e
  ON e.classroom_id=c.id AND e.start_date<=?
  AND (e.end_date IS NULL OR e.end_date>?)
  ${Enrollment.effectiveEnrollmentCondition('e')}
 LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=?`;
 const currentFrom=`FROM classrooms c LEFT JOIN students s ON s.classroom_id=c.id AND s.active=1
 LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?`;
 const list=await rows(db,`SELECT c.id,c.label,c.grade,c.room,
  COUNT(${historical?'e.student_id':'s.id'}) AS total,
  COUNT(d.id) AS checked,
  COALESCE(SUM(d.status='present'),0) AS present,
  COALESCE(SUM(d.status='absent'),0) AS absent,
  COALESCE(SUM(d.status='leave'),0) AS leave_count,
  COALESCE(SUM(d.status='late'),0) AS late
  ${historical?historicalFrom:currentFrom}
  WHERE ${where}
  GROUP BY c.id,c.label,c.grade,c.room ORDER BY c.grade,c.room`,
 historical?[day,day,...Enrollment.effectiveEnrollmentArgs(day),day,...staffScope]:[day,...staffScope]);
 return {day,items:list.map(x=>({id:x.id,label:x.label,total:Number(x.total),checked:Number(x.checked),present:Number(x.present),absent:Number(x.absent),leave:Number(x.leave_count),late:Number(x.late)}))};
}
async function accountStatus(p,u,accountId,active){
 S.admin(u);const id=C.id(accountId),value=yesNo(active);
 if(String(id)===String(u.id))throw C.err(403,'cannot_change_own_account');
 return tx(p,async db=>{
  const item=await one(db,'SELECT id,role,active FROM accounts WHERE id=? FOR UPDATE',[id]);
  if(!item||item.role==='admin')throw C.err(403,'protected_or_missing_account');
  if(Number(item.active)===value)return {ok:true,changed:false};
  await db.execute('UPDATE accounts SET active=? WHERE id=?',[value,id]);
  await db.execute('DELETE FROM sessions WHERE account_id=?',[id]);
  await log(db,u.id,value?'account_activated':'account_deactivated','accounts',id);
  return {ok:true,changed:true};
 });
}
async function portalLinks(db,u,studentNo){
 S.admin(u);const code=filterText(studentNo,32);if(!code)throw C.err(400,'student_no_required');
 const student=await one(db,'SELECT id,student_no,full_name,classroom_id FROM students WHERE student_no=?',[code]);
 if(!student)return {student:null,links:[]};
 const list=await rows(db,`SELECT a.id,a.username,a.display_name,a.role,a.active FROM accounts a JOIN
 (SELECT account_id AS id FROM student_account_links WHERE student_id=?
  UNION SELECT guardian_id AS id FROM guardian_student_links WHERE student_id=?) v ON v.id=a.id
 ORDER BY a.role,a.username`,[student.id,student.id]);
 return {student,links:list};
}
function loginName(value){if(typeof value!=='string'||!/^[a-z0-9._-]{3,80}$/.test(value))throw C.err(400,'invalid_username');return value}
async function portalLinkByKey(p,u,input){
 S.admin(u);
 const code=C.saneString(input.student_no,32),uname=loginName(input.account_username),role=input.role;
 if(!['student','guardian'].includes(role)||!['link','unlink'].includes(input.operation))throw C.err(400,'invalid_portal_link_request');
 return tx(p,async db=>{
  const a=await one(db,'SELECT id,active FROM accounts WHERE username=? AND role=?',[uname,role]);
  const s=await one(db,'SELECT id FROM students WHERE student_no=? AND active=1',[code]);
  if(!a||!s)throw C.err(404,'portal_account_or_student_missing');
  if(input.operation==='link'&&!a.active)throw C.err(403,'inactive_portal_account');
  if(role==='student'){
   const prior=await one(db,'SELECT account_id,student_id FROM student_account_links WHERE account_id=? OR student_id=? FOR UPDATE',[a.id,s.id]);
   if(input.operation==='link'){
    if(prior&&(String(prior.account_id)!==String(a.id)||String(prior.student_id)!==String(s.id)))throw C.err(409,'student_link_conflict');
    if(!prior)await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[a.id,s.id]);
   }else{
    if(!prior||String(prior.account_id)!==String(a.id)||String(prior.student_id)!==String(s.id))throw C.err(404,'link_not_found');
    await db.execute('DELETE FROM student_account_links WHERE account_id=? AND student_id=?',[a.id,s.id]);
   }
  }else{
   const prior=await one(db,'SELECT 1 AS existing FROM guardian_student_links WHERE guardian_id=? AND student_id=? FOR UPDATE',[a.id,s.id]);
   if(input.operation==='link'){if(!prior)await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[a.id,s.id]);}
   else {if(!prior)throw C.err(404,'link_not_found');await db.execute('DELETE FROM guardian_student_links WHERE guardian_id=? AND student_id=?',[a.id,s.id]);}
  }
  await log(db,u.id,input.operation==='link'?'portal_link_added':'portal_link_revoked','students',s.id);
  return {ok:true,student_id:s.id};
 });
}
module.exports={filterText,positive,roster,advisorOverview,attendanceOverview,accountStatus,portalLinks,portalLinkByKey};
