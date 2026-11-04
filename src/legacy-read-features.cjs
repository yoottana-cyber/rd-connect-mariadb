'use strict';
// Authenticated read-only adapters for exact original RD CONNECT UI on MariaDB.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),O=require('./operations.cjs');
const staff=u=>{S.staff(u);return u};
function validSearch(v){
 const query=String(v||'').trim();
 if(query.length<2||query.length>60)throw C.err(400,'search_requires_2_to_60_characters');
 return query;
}
async function searchStudents(db,u,value){
 staff(u);
 const term=validSearch(value);
 const where=u.role==='teacher'
  ?'AND (EXISTS (SELECT 1 FROM classroom_advisors a WHERE a.classroom_id=s.classroom_id AND a.teacher_id=?) OR EXISTS (SELECT 1 FROM timetables t WHERE t.classroom_id=s.classroom_id AND t.teacher_id=? AND t.active=1))'
  :'';
 const args=['%'+term+'%','%'+term+'%',...(u.role==='teacher'?[u.id,u.id]:[])];
 const sql='SELECT s.id,s.student_no,s.full_name,s.roll_no,s.classroom_id,c.label AS classroom_label,c.grade '+
 'FROM students s JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 '+
 'WHERE s.active=1 AND (s.student_no LIKE ? OR s.full_name LIKE ?) '+where+
 ' ORDER BY c.grade,c.room,s.roll_no,s.id LIMIT 60';
 return {items:await D.rows(db,sql,args)};
}
async function monitoringSummary(db,u){
 staff(u);
 // Staff-only schoolwide read; no credentials, guardian links or free-text incidents.
 const sql='SELECT s.id AS student_id,s.student_no,s.full_name,s.classroom_id,c.label AS classroom_label,c.grade,'+
 'COALESCE(x.good_total,0) AS good_total,COALESCE(x.behavior_deducted,0) AS behavior_deducted,'+
 'COALESCE(x.behavior_adjusted,0) AS behavior_adjusted,'+
 'GREATEST(0,COALESCE(x.behavior_deducted,0)-COALESCE(x.behavior_adjusted,0)) AS behavior_remaining,'+
 'COALESCE(n.events,0) AS events FROM students s '+
 'JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 LEFT JOIN ('+
 "SELECT student_id,SUM(CASE WHEN score_type='merit' THEN points ELSE 0 END) AS good_total,"+
 "SUM(CASE WHEN score_type='conduct' THEN points ELSE 0 END) AS behavior_deducted,"+
 "SUM(CASE WHEN score_type='adjustment' THEN points ELSE 0 END) AS behavior_adjusted "+
 'FROM score_entries WHERE is_void=0 GROUP BY student_id) x ON x.student_id=s.id '+
 'LEFT JOIN (SELECT student_id,COUNT(*) AS events FROM behavior_incidents WHERE is_void=0 GROUP BY student_id) n ON n.student_id=s.id '+
 'WHERE s.active=1 ORDER BY c.grade,c.room,s.roll_no,s.id';
 const items=await D.rows(db,sql);
 return {items:items.map(x=>({...x,
  good_total:Number(x.good_total),behavior_deducted:Number(x.behavior_deducted),
  behavior_adjusted:Number(x.behavior_adjusted),behavior_remaining:Number(x.behavior_remaining),
  events:Number(x.events)})),date:C.bkkNow().day,read_only:true};
}
async function legacyAdminUsers(db,u){
 S.admin(u);
 const items=await D.rows(db,"SELECT id,username,display_name,role,active FROM accounts WHERE role IN ('admin','teacher','affairs') ORDER BY role,display_name,id LIMIT 500");
 return {items:items.map(x=>({...x,role:x.role==='affairs'?'staff':x.role,
  student_affairs:x.role==='affairs'?1:0}))};
}
async function legacyAdminRoomStudents(db,u,room){
 S.admin(u);
 const id=C.id(room);
 const result=await O.roster(db,u,{classroom_id:id,page:1,page_size:200});
 // Active-only: never imply archived students have been deleted.
 return {...result,items:result.items.map(x=>({...x,active:1})),active_only:true,read_only:true};
}
module.exports={validSearch,searchStudents,monitoringSummary,legacyAdminUsers,legacyAdminRoomStudents};
