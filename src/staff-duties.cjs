'use strict';
// Server-side, request-scoped capabilities. Grade heads only see aggregate data for their assigned grades.
const C=require('./core.cjs'),D=require('./database.cjs');
const {one,rows,tx,log}=D;
const isAffairs=u=>u?.role==='admin'||u?.role==='affairs'||(u?.role==='teacher'&&u.affairs_duty===true);
const admin=u=>{if(u?.role!=='admin')throw C.err(403,'admin_required')};
function grade(v){const n=Number(v);if(!/^[1-6]$/.test(String(v))||!Number.isInteger(n))throw C.err(400,'invalid_grade');return n}
async function ownDuties(db,u){
 if(!['teacher','affairs'].includes(u.role))return {affairs_duty:false,head_grades:[]};
 const a=await one(db,'SELECT account_id FROM staff_affairs_assignments WHERE account_id=?',[u.id]);
 const heads=await rows(db,'SELECT grade FROM grade_level_heads WHERE account_id=? ORDER BY grade',[u.id]);
 return {affairs_duty:u.role==='affairs'||Boolean(a),head_grades:heads.map(x=>Number(x.grade))};
}
async function inventory(db,u){
 admin(u);
 const [people,heads]=await Promise.all([
  rows(db,`SELECT a.id,a.username,a.display_name,a.role,a.active,
  EXISTS(SELECT 1 FROM staff_affairs_assignments f WHERE f.account_id=a.id) AS additional_affairs
  FROM accounts a WHERE a.role IN ('teacher','affairs') ORDER BY a.display_name,a.id`),
  rows(db,`SELECT h.grade,h.account_id,a.display_name FROM grade_level_heads h
  JOIN accounts a ON a.id=h.account_id ORDER BY h.grade`)
 ]);
 return {people:people.map(x=>({...x,additional_affairs:Boolean(Number(x.additional_affairs))})),heads};
}
async function grantAffairs(pool,u,input){
 admin(u);const uid=C.id(input?.account_id);if(typeof input?.enabled!=='boolean')throw C.err(400,'enabled_boolean_required');
 return tx(pool,async db=>{
  const person=await one(db,"SELECT id,role,active FROM accounts WHERE id=? FOR UPDATE",[uid]);
  if(!person||person.role!=='teacher'||!Number(person.active))throw C.err(400,'active_teacher_required');
  if(input.enabled)await db.execute('INSERT INTO staff_affairs_assignments(account_id,assigned_by) VALUES(?,?) ON DUPLICATE KEY UPDATE assigned_by=VALUES(assigned_by)',[uid,u.id]);
  else await db.execute('DELETE FROM staff_affairs_assignments WHERE account_id=?',[uid]);
  await log(db,u.id,input.enabled?'affairs_duty_granted':'affairs_duty_revoked','accounts',uid);
  return {ok:true};
 });
}
async function assignHead(pool,u,input){
 admin(u);const g=grade(input?.grade),uid=input?.account_id?C.id(input.account_id):null;
 return tx(pool,async db=>{
  // Grade row lock prevents two admin sessions from assigning the same grade concurrently.
  const lock=await one(db,'SELECT id FROM classrooms WHERE grade=? ORDER BY id LIMIT 1 FOR UPDATE',[g]);
  if(!lock)throw C.err(400,'grade_not_found');
  if(uid){const person=await one(db,"SELECT id,role,active FROM accounts WHERE id=? FOR UPDATE",[uid]);
   if(!person||!['teacher','affairs'].includes(person.role)||!Number(person.active))throw C.err(400,'active_teacher_required')}
  if(uid)await db.execute('INSERT INTO grade_level_heads(grade,account_id,assigned_by) VALUES(?,?,?) ON DUPLICATE KEY UPDATE account_id=VALUES(account_id),assigned_by=VALUES(assigned_by)',[g,uid,u.id]);
  else await db.execute('DELETE FROM grade_level_heads WHERE grade=?',[g]);
  await log(db,u.id,uid?'grade_head_assigned':'grade_head_revoked','classrooms',g);
  return {ok:true};
 });
}
async function gradeReport(db,u,query={}){
 if(!['teacher','affairs','admin'].includes(u?.role))throw C.err(403,'forbidden');
 const g=grade(query.grade),day=C.ymd(query.date||C.bkkNow().day);
 if(u.role==='teacher'&&!isAffairs(u)&&!u.head_grades?.includes(g))throw C.err(403,'grade_not_assigned');
 const items=await rows(db,`SELECT c.id,c.label,COUNT(s.id) AS total,COUNT(d.id) AS checked,
 COALESCE(SUM(d.status='present'),0) AS present,COALESCE(SUM(d.status='absent'),0) AS absent,
 COALESCE(SUM(d.status='leave'),0) AS leave_count,COALESCE(SUM(d.status='late'),0) AS late
 FROM classrooms c LEFT JOIN students s ON s.classroom_id=c.id AND s.active=1
 LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=?
 WHERE c.active=1 AND c.grade=? GROUP BY c.id,c.label,c.room ORDER BY c.room`,[day,g]);
 return {grade:g,day,items:items.map(x=>({id:x.id,label:x.label,total:Number(x.total),checked:Number(x.checked),present:Number(x.present),absent:Number(x.absent),leave:Number(x.leave_count),late:Number(x.late)}))};
}
module.exports={isAffairs,admin,grade,ownDuties,inventory,grantAffairs,assignHead,gradeReport};
