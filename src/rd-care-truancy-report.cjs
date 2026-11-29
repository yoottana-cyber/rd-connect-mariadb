'use strict';
// RD Care • read-only truancy report. A recorded, non-void truancy incident
// is NOT inferred from an ordinary absence. All data scoping happens in SQL.
const C=require('./core.cjs');
const D=require('./database.cjs');
const Duty=require('./rd-care-personnel-duty-policy.cjs');
const DAY=86400000,PER_PAGE=100,MAX_DAYS=366,MAX_PAGES=500;
function staff(u){
 if(!u||!['admin','teacher','affairs'].includes(u.role))throw C.err(403,'truancy_report_forbidden');
}
async function access(db,u){
 staff(u);
 let source='advisor';
 if(u.role==='admin')source='admin';
 else{
  // The stored personnel duty is Admin-controlled, linked by account_id,
  // and is never derived from the user's display name, client role, or JWT.
  let person=null;
  try{
   person=await D.one(db,
    'SELECT source_role,position_code FROM personnel_profiles WHERE account_id=? LIMIT 1',
    [C.id(u.id)]);
  }catch(error){
   // Absent optional personnel profile cannot promote an ordinary teacher.
   // Still allow their assigned advisory rooms to work.
   if(error?.code!=='ER_NO_SUCH_TABLE')throw error;
  }
  if(Duty.executive(person?.source_role,person?.position_code))source='executive';
  else if(Duty.academic(person?.source_role,person?.position_code))source='academic';
 }
 const schoolwide=source!=='advisor';
 const rooms=await D.rows(db,schoolwide?
  'SELECT c.id,c.grade,c.room,c.label FROM classrooms c WHERE c.active=1 ORDER BY c.grade,c.room,c.id':
  'SELECT DISTINCT c.id,c.grade,c.room,c.label FROM classrooms c JOIN classroom_advisors a ON a.classroom_id=c.id WHERE c.active=1 AND a.teacher_id=? ORDER BY c.grade,c.room,c.id',
  schoolwide?[]:[C.id(u.id)]);
 return {allowed:schoolwide||rooms.length>0,scope:schoolwide?'school':'assigned_rooms',
  access_source:source,rooms:rooms.map(r=>({id:Number(r.id),grade:Number(r.grade),
   room:Number(r.room),label:String(r.label||'')}))};
}
function filters(query={},accessResult,now=C.bkkNow().day){
 const today=C.ymd(now);
 const fromDefault=new Date(Date.parse(today+'T00:00:00Z')-29*DAY).toISOString().slice(0,10);
 const from=C.ymd(query.from||fromDefault),to=C.ymd(query.to||today);
 const delta=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/DAY;
 if(!Number.isInteger(delta)||delta<0||delta>MAX_DAYS||to>today)
  throw C.err(400,'truancy_report_invalid_date_range');
 const raw=String(query.classroom_id??'').trim();
 if(raw&&!/^[1-9][0-9]{0,9}$/.test(raw))throw C.err(400,'invalid_classroom_id');
 const roomId=raw?Number(raw):null;
 if(roomId&&!accessResult.rooms.some(r=>r.id===roomId))
  throw C.err(403,'truancy_report_room_forbidden');
 const page=Number(query.page??1);
 if(!Number.isSafeInteger(page)||page<1||page>MAX_PAGES)throw C.err(400,'invalid_report_page');
 return {from,to,roomId,page};
}
function whereClause(scope,query,userId){
 const clauses=[
  "b.source='truancy'","b.is_void=0",
  'b.school_date BETWEEN ? AND ?',
  // Each array element is joined using AND below. Keep the entire EXISTS
  // expression together so no invalid "AND AND" reaches MariaDB.
  'EXISTS (SELECT 1 FROM student_enrollments e WHERE e.student_id=b.student_id'+
  ' AND e.classroom_id=t.classroom_id AND e.start_date<=b.school_date'+
  ' AND (e.end_date IS NULL OR e.end_date>b.school_date))'
 ];
 const args=[query.from,query.to];
 if(scope==='assigned_rooms'){
  clauses.push('EXISTS (SELECT 1 FROM classroom_advisors a WHERE a.classroom_id=t.classroom_id AND a.teacher_id=?)');
  args.push(C.id(userId));
 }
 if(query.roomId){clauses.push('t.classroom_id=?');args.push(query.roomId)}
 return {where:clauses.join(' AND '),args};
}
const FROM=[
 'FROM behavior_incidents b',
 'JOIN timetables t ON t.id=b.timetable_id',
 'JOIN students s ON s.id=b.student_id',
 'JOIN classrooms c ON c.id=t.classroom_id'
].join(' ');
function nonNegative(row,key){
 const n=Number(row?.[key]??0);
 if(!Number.isSafeInteger(n)||n<0)throw C.err(503,'truancy_report_invalid_aggregate');
 return n;
}
async function report(db,u,query={}){
 const permission=await access(db,u);
 if(!permission.allowed)throw C.err(403,'truancy_report_no_assigned_room');
 const f=filters(query,permission);
 const {where,args}=whereClause(permission.scope,f,u.id);
 const source=FROM+' WHERE '+where;
 const [total,roomRows,details]=await Promise.all([
  D.one(db,'SELECT COUNT(*) AS events,COUNT(DISTINCT b.student_id) AS students,'+
   'COUNT(DISTINCT t.classroom_id) AS classrooms '+source,args),
  D.rows(db,'SELECT c.id AS classroom_id,c.grade,c.room,c.label AS classroom_label,'+
   'COUNT(*) AS events,COUNT(DISTINCT b.student_id) AS students '+
   source+' GROUP BY c.id,c.grade,c.room,c.label ORDER BY c.grade,c.room,c.id',args),
  D.rows(db,'SELECT b.id,b.student_id,s.student_no,s.full_name,'+
   'c.id AS classroom_id,c.label AS classroom_label,'+
   "DATE_FORMAT(b.school_date,'%Y-%m-%d') AS school_date,"+
   't.period_start AS period,t.subject,t.subject_code,b.recorded_by,'+
   'teaching.display_name AS teacher_name '+
   FROM+' LEFT JOIN accounts teaching ON teaching.id=t.teacher_id WHERE '+where+
   ' ORDER BY b.school_date DESC,t.period_start DESC,b.id DESC LIMIT ? OFFSET ?',
   [...args,PER_PAGE,(f.page-1)*PER_PAGE])
 ]);
 const summary={
  events:nonNegative(total,'events'),
  students:nonNegative(total,'students'),
  classrooms:nonNegative(total,'classrooms')
 };
 return {ok:true,read_only:true,scope:permission.scope,access_source:permission.access_source,
  from:f.from,to:f.to,classroom_id:f.roomId,page:f.page,page_size:PER_PAGE,
  pages:Math.max(1,Math.ceil(summary.events/PER_PAGE)),summary,
  rooms:permission.rooms,by_room:roomRows.map(r=>({
   classroom_id:Number(r.classroom_id),classroom_label:String(r.classroom_label||''),
   grade:Number(r.grade),room:Number(r.room),
   events:nonNegative(r,'events'),students:nonNegative(r,'students')
  })),
  items:details.map(r=>({
   id:Number(r.id),student_id:Number(r.student_id),
   student_no:String(r.student_no||''),full_name:String(r.full_name||''),
   classroom_id:Number(r.classroom_id),classroom_label:String(r.classroom_label||''),
   school_date:String(r.school_date||''),period:Number(r.period),
   subject:String(r.subject||''),subject_code:String(r.subject_code||''),
   // Teacher of this timetable lesson, not the adviser or incident recorder.
   teacher_name:String(r.teacher_name||''),
   recorded_by:Number(r.recorded_by)||null
  }))
 };
}
// Real recent incidents, NOT an unread or unacknowledged notification count.
// Same archived-incident, enrollment-date and room SQL predicates as report().
async function count(db,u){
 const permission=await access(db,u);
 if(!permission.allowed)throw C.err(403,'truancy_report_no_assigned_room');
 const to=C.bkkNow().day;
 const from=new Date(Date.parse(to+'T00:00:00Z')-29*DAY).toISOString().slice(0,10);
 const {where,args}=whereClause(permission.scope,{from,to,roomId:null},u.id);
 const summary=await D.one(db,'SELECT COUNT(*) AS events FROM '+FROM+' WHERE '+where,args);
 return {ok:true,read_only:true,scope:permission.scope,
  count:nonNegative(summary,'events'),period_days:30,from,to};
}

module.exports={access,filters,whereClause,report,count,MAX_DAYS,PER_PAGE};
