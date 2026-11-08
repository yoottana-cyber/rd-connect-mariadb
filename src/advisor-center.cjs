'use strict';
// Read-only advisor work queue. No student data escapes beyond server-side role scope.
// Note: absent in a period while daily attendance is NOT absent is a review signal,
// NOT an automatic finding of misconduct or an acknowledgement state.
const C=require('./core.cjs');
const D=require('./database.cjs');
const S=require('./service.cjs');

const pageNumber=(v,defaultValue,limit)=>{
 const n=v==null||v===''?defaultValue:Number(v);
 if(!Number.isSafeInteger(n)||n<1||n>limit)throw C.err(400,'invalid_pagination');
 return n;
};
const isSchoolStaff=u=>['admin','affairs','teacher'].includes(u?.role);
const isAdvisorOnly=u=>u.role==='teacher';

async function periodCases(db,u,query={}){
 if(!isSchoolStaff(u))throw C.err(403,'forbidden');
 const day=C.ymd(query.date||C.bkkNow().day);
 const classroomId=query.classroom_id==null||query.classroom_id===''?null:C.id(query.classroom_id);
 const page=pageNumber(query.page,1,10000),pageSize=pageNumber(query.page_size,50,100);
 const scoped=isAdvisorOnly(u);
 // Reject a teacher's explicit query for a foreign room before touching student data.
 if(scoped&&classroomId){
  const advisor=await D.one(db,'SELECT 1 AS ok FROM classroom_advisors WHERE classroom_id=? AND teacher_id=?',[classroomId,C.id(u.id)]);
  if(!advisor)throw C.err(403,'advisor_room_required');
 }
 const where=["p.school_date=?","p.status='absent'","s.active=1","c.active=1","(d.status IS NULL OR d.status<>'absent')"];
 const params=[day];
 if(classroomId){where.push('c.id=?');params.push(classroomId)}
 if(scoped){where.push('EXISTS (SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=c.id AND ca.teacher_id=?)');params.push(C.id(u.id))}
 const from=`FROM period_attendance p
 JOIN students s ON s.id=p.student_id
 JOIN timetables t ON t.id=p.timetable_id
 JOIN classrooms c ON c.id=t.classroom_id
 JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=c.id
  AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date)
 JOIN accounts teacher ON teacher.id=t.teacher_id
 LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.school_date=p.school_date
 WHERE ${where.join(' AND ')}`;
 const count=await D.one(db,`SELECT COUNT(*) AS total ${from}`,params);
 const items=await D.rows(db,`SELECT p.id,s.student_no,s.full_name,e.roll_no,c.id AS classroom_id,c.label AS classroom_label,
 t.subject,t.subject_code,t.period_start,t.period_end,teacher.display_name AS subject_teacher,
 d.status AS daily_status,p.updated_at
 ${from} ORDER BY c.grade,c.room,s.roll_no,t.period_start,p.id LIMIT ? OFFSET ?`,[...params,pageSize,(page-1)*pageSize]);
 return {day,scope:scoped?'advisor_rooms':'school',page,page_size:pageSize,total:Number(count?.total||0),items};
}
module.exports={pageNumber,isSchoolStaff,isAdvisorOnly,periodCases};
