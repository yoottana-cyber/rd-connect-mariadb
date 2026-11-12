'use strict';
// Historical attendance and dated Dashboard: READ ONLY, authenticated, staff-scoped.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Notes=require('./period-teaching-notes.cjs');
const Enrollment=require('./rd-care-enrollment-asof.cjs');
const statusDaily=new Set(['present','absent','leave','late']);
const statusPeriod=new Set(['present','absent','leave']);
function selectedDate(input){
 const day=C.ymd(input);
 if(day>C.bkkNow().day)throw C.err(400,'future_history_date');
 return day;
}
function isToday(date){return date===C.bkkNow().day}
async function historicalRoster(db,u,classroomId,date){
 S.staff(u);
 const room=C.id(classroomId),day=selectedDate(date);
 await S.teacherRoom(db,u,room,'read');
 if(isToday(day))return {items:await S.students(db,u,room),
  roster_info:{date:day,source:'current'}};
 const rows=await D.rows(db,[
  'SELECT s.id,s.student_no,s.full_name,e.roll_no,e.classroom_id',
  'FROM student_enrollments e JOIN students s ON s.id=e.student_id',
  'WHERE e.classroom_id=? AND e.start_date<=?',
  'AND (e.end_date IS NULL OR e.end_date>?)',
  Enrollment.effectiveEnrollmentCondition('e'),
  'ORDER BY e.roll_no,s.student_no'
 ].join(' '),[room,day,day,...Enrollment.effectiveEnrollmentArgs(day)]);
 const unique=new Map();
 for(const row of rows)if(!unique.has(String(row.id)))unique.set(String(row.id),row);
 return {items:[...unique.values()],roster_info:{date:day,source:'student_enrollments'}};
}
async function historicalDaily(db,u,classroomId,date){
 const day=selectedDate(date),room=C.id(classroomId);
 if(isToday(day)){
  const items=await S.dailyRead(db,u,room,day);
  return {items:items.filter(x=>statusDaily.has(x.status)).map(x=>({
   student_id:x.student_id,status:x.status
  }))};
 }
 const {items:students}=await historicalRoster(db,u,room,day);
 if(!students.length)return {items:[]};
 const ids=students.map(s=>C.id(s.id)),marks=ids.map(()=>'?').join(',');
 const rows=await D.rows(db,
  'SELECT student_id,status FROM daily_attendance WHERE school_date=? AND student_id IN ('+marks+')',
  [day,...ids]);
 return {items:rows.filter(x=>statusDaily.has(x.status)).map(x=>({
  student_id:x.student_id,status:x.status
 }))};
}
async function historicalPeriod(db,u,timetableId,classroomId,date){
 const day=selectedDate(date),id=C.id(timetableId),room=C.id(classroomId);
 if(!['teacher','affairs'].includes(u?.role))
  throw C.err(403,'teacher_account_required');
 const timetable=await D.one(db,
  'SELECT id,teacher_id,classroom_id FROM timetables WHERE id=?',[id]);
 if(!timetable)throw C.err(404,'timetable_not_found');
 if(String(timetable.classroom_id)!==room)throw C.err(403,'period_room_mismatch');
 if(String(timetable.teacher_id)!==String(u.id))throw C.err(403,'not_owner');
 const {items:roster}=await historicalRoster(db,u,room,day);
 if(!roster.length)return {items:[],daily_items:[],
  teaching_note:'',teaching_note_updated_at:null,teaching_note_available:false};
 const ids=roster.map(x=>C.id(x.id)),marks=ids.map(()=>'?').join(',');
 const [period,daily,incidents]=await Promise.all([
  D.rows(db,'SELECT student_id,status FROM period_attendance WHERE timetable_id=? AND school_date=? AND student_id IN ('+marks+')',[id,day,...ids]),
  D.rows(db,'SELECT student_id,status FROM daily_attendance WHERE school_date=? AND student_id IN ('+marks+')',[day,...ids]),
  D.rows(db,"SELECT DISTINCT student_id FROM behavior_incidents WHERE timetable_id=? AND school_date=? AND source='truancy' AND is_void=0 AND student_id IN ("+marks+")",[id,day,...ids])
 ]);
 const truancy=new Set(incidents.map(x=>String(x.student_id)));
 const note=await Notes.read(db,id,day);
 return {
  items:period.filter(x=>statusPeriod.has(x.status)).map(x=>({
   student_id:x.student_id,
   status:x.status==='absent'&&truancy.has(String(x.student_id))?'truancy':x.status
  })),
  daily_items:daily.filter(x=>statusDaily.has(x.status)).map(x=>({
   student_id:x.student_id,status:x.status
  })),
  teaching_note:note.teaching_note||'',
  teaching_note_updated_at:note.teaching_note_updated_at||null,
  teaching_note_available:note.teaching_note_available===true
 };
}
function sevenDates(day){
 const result=[],date=new Date(day+'T00:00:00Z');
 for(let i=6;i>=0;i--){
  const d=new Date(date);d.setUTCDate(date.getUTCDate()-i);
  result.push(d.toISOString().slice(0,10));
 }
 return result;
}
async function dashboard(db,u,date){
 S.staff(u);
 const day=selectedDate(date),historical=!isToday(day);
 const scalar=async(sql,args=[])=>{
  const row=await D.one(db,sql,args);return Number(row?.n||0);
 };
 const dates=sevenDates(day);
 const [rooms,students,daily,period,absent_period,alerts,late,summary,trend]=
  await Promise.all([
   scalar(historical?
    'SELECT COUNT(DISTINCT e.classroom_id) AS n FROM student_enrollments e WHERE e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)':
    'SELECT COUNT(*) AS n FROM classrooms WHERE active=1',historical?[day,day]:[]),
   scalar(historical?
    'SELECT COUNT(DISTINCT e.student_id) AS n FROM student_enrollments e WHERE e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)':
    'SELECT COUNT(*) AS n FROM students WHERE active=1',historical?[day,day]:[]),
   scalar('SELECT COUNT(*) AS n FROM daily_attendance WHERE school_date=?',[day]),
   scalar('SELECT COUNT(*) AS n FROM period_attendance WHERE school_date=?',[day]),
   scalar("SELECT COUNT(*) AS n FROM period_attendance WHERE school_date=? AND status='absent'",[day]),
   scalar([
    'SELECT COUNT(*) AS n FROM period_attendance p',
    'LEFT JOIN daily_attendance d ON d.student_id=p.student_id AND d.school_date=p.school_date',
    "WHERE p.school_date=? AND p.status='absent'",
    "AND (d.status IS NULL OR d.status<>'absent')",
    'AND NOT EXISTS (SELECT 1 FROM behavior_incidents b',
    'WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id',
    "AND b.school_date=p.school_date AND b.source='truancy' AND b.is_void=0)",
    'AND NOT EXISTS (SELECT 1 FROM audit_logs a',
    "WHERE a.entity_type='period_attendance' AND a.entity_id=CAST(p.id AS CHAR)",
    "AND a.action IN ('advisor_review_confirmed','advisor_review_resolved')",
    'AND a.created_at>=p.updated_at)'
   ].join(' '),[day]),
   scalar("SELECT COUNT(*) AS n FROM late_records WHERE school_date=? AND state='approved'",[day]),
   D.rows(db,'SELECT status,COUNT(*) AS n FROM daily_attendance WHERE school_date=? GROUP BY status',[day]),
   D.rows(db,[
    "SELECT DATE_FORMAT(school_date,'%Y-%m-%d') AS day,status,COUNT(*) AS n",
    'FROM daily_attendance WHERE school_date BETWEEN ? AND ?',
    'GROUP BY school_date,status ORDER BY school_date,status'
   ].join(' '),[dates[0],day])
  ]);
 const daily_statuses={present:0,absent:0,leave:0,late:0};
 for(const row of summary)if(statusDaily.has(row.status))
  daily_statuses[row.status]=Number(row.n);
 const trendByDay=new Map(dates.map(d=>[d,{date:d,present:0,absent:0,leave:0,late:0}]));
 for(const row of trend){
  const item=trendByDay.get(String(row.day));
  if(item&&statusDaily.has(row.status))item[row.status]=Number(row.n);
 }
 return {rooms,students,daily,period,absent_period,alerts,late,
  daily_statuses,daily_trend:[...trendByDay.values()],
  day,graph_unavailable:false,lab_partial_metrics:false,
  verified_source:'mariadb_committed_records'};
}
module.exports={selectedDate,sevenDates,historicalRoster,historicalDaily,historicalPeriod,dashboard};
