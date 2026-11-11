'use strict';
// Teacher-owned course attendance reports for the original RD Care period hub.
// Read-only; no cross-teacher student access, attendance mutation or Push.
const C=require('./core.cjs'),D=require('./database.cjs');
const Notes=require('./period-teaching-notes.cjs');
const MAX_DETAILS=500;
function validateRange(u,from,to){
 if(!['teacher','affairs'].includes(u?.role))throw C.err(403,'teacher_account_required');
 const start=C.ymd(from),end=C.ymd(to),today=C.bkkNow().day;
 if(start>end||end>today||start>today)throw C.err(400,'invalid_report_period');
 const days=Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000);
 if(!Number.isSafeInteger(days)||days>184)throw C.err(400,'invalid_report_period');
 return {start,end};
}
const n=value=>{
 const count=Number(value||0);
 if(!Number.isSafeInteger(count)||count<0)throw Error('unexpected_report_count');
 return count;
};
const MAX_DETAIL_PAGES=100;
function validatePage(raw){
 if(raw==null||raw==='')return 1;
 const value=String(raw);
 if(!/^[1-9][0-9]{0,2}$/.test(value)||Number(value)>MAX_DETAIL_PAGES)
  throw C.err(400,'invalid_report_page');
 return Number(value);
}
async function report(db,u,from,to,timetableId=null,pageInput=null){
 const {start,end}=validateRange(u,from,to);
 const page=validatePage(pageInput);
 if(timetableId==null||timetableId===''){
  const rows=await D.rows(db,[
   'SELECT t.id AS timetable_id,t.classroom_id,t.day_of_week,',
   't.period_start AS period,t.period_end AS end_period,',
   't.subject,t.subject_code,c.label AS classroom_label,',
   'COUNT(DISTINCT p.school_date) AS dates_recorded,COUNT(p.id) AS recorded,',
   "COALESCE(SUM(p.status='present'),0) AS present,",
   "COALESCE(SUM(p.status='absent'),0) AS absent,",
   "COALESCE(SUM(p.status='leave'),0) AS leave_count,",
   "COALESCE(SUM(CASE WHEN p.status='absent' AND EXISTS (",
   'SELECT 1 FROM behavior_incidents b WHERE b.student_id=p.student_id',
   'AND b.timetable_id=p.timetable_id AND b.school_date=p.school_date',
   "AND b.source='truancy' AND b.is_void=0",
   ') THEN 1 ELSE 0 END),0) AS truancy',
   'FROM timetables t JOIN classrooms c ON c.id=t.classroom_id',
   'LEFT JOIN period_attendance p ON p.timetable_id=t.id',
   'AND p.school_date BETWEEN ? AND ?',
   'WHERE t.teacher_id=? AND (t.active=1 OR EXISTS (',
   'SELECT 1 FROM period_attendance historical',
   'WHERE historical.timetable_id=t.id AND historical.school_date BETWEEN ? AND ?',
   '))',
   'GROUP BY t.id,t.classroom_id,t.day_of_week,t.period_start,t.period_end,',
   't.subject,t.subject_code,c.label',
   'ORDER BY t.day_of_week,t.period_start,t.classroom_id,t.id'
  ].join(' '),[start,end,C.id(u.id),start,end]);
  return {items:rows.map(x=>({...x,
   timetable_id:n(x.timetable_id),
   day_of_week:n(x.day_of_week),period:n(x.period),end_period:n(x.end_period),
   dates_recorded:n(x.dates_recorded),recorded:n(x.recorded),
   present:n(x.present),absent:n(x.absent),truancy:n(x.truancy),
   late:0,leave:n(x.leave_count)
  })),read_only:true,period_late_recorded_separately:false};
 }
 const id=C.id(timetableId);
 // Do not trust a lesson ID from the client. Check ownership before student SQL.
 const slot=await D.one(db,
  'SELECT id,classroom_id,active FROM timetables WHERE id=? AND teacher_id=?',
  [id,C.id(u.id)]);
 if(!slot)throw C.err(404,'teacher_course_not_found');
 if(Number(slot.active)===0){
  // An archived lesson may be read only for dates where attendance exists.
  // History is not deleted when a teacher removes the lesson from their timetable.
  const historic=await D.one(db,
   'SELECT 1 AS ok FROM period_attendance WHERE timetable_id=? AND school_date BETWEEN ? AND ? LIMIT 1',
   [id,start,end]);
  if(!historic)throw C.err(404,'teacher_course_not_found');
 }
 const records=await D.rows(db,[
  "SELECT DATE_FORMAT(p.school_date,'%Y-%m-%d') AS school_date,",
  's.student_no,s.full_name,',
  '(SELECT e.roll_no FROM student_enrollments e',
  'WHERE e.student_id=p.student_id AND e.classroom_id=?',
  'AND e.start_date<=p.school_date',
  'AND (e.end_date IS NULL OR e.end_date>p.school_date)',
  'ORDER BY e.start_date DESC,e.id DESC LIMIT 1) AS roll_no,',
  "CASE WHEN p.status='absent' AND EXISTS (",
  'SELECT 1 FROM behavior_incidents b WHERE b.student_id=p.student_id',
  'AND b.timetable_id=p.timetable_id AND b.school_date=p.school_date',
  "AND b.source='truancy' AND b.is_void=0",
  ") THEN 'truancy' ELSE p.status END AS status",
  'FROM period_attendance p JOIN students s ON s.id=p.student_id',
  'WHERE p.timetable_id=? AND p.school_date BETWEEN ? AND ?',
  "AND p.status IN ('absent','leave')",
  'ORDER BY p.school_date DESC,s.student_no,p.id LIMIT 501 OFFSET ?'
 ].join(' '),[slot.classroom_id,id,start,end,(page-1)*MAX_DETAILS]);
 let teaching_logs=[],notes_available=false;
 if(page===1&&await Notes.installed(db)){
  notes_available=true;
  const notes=await D.rows(db,[
   "SELECT DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,",
   'note_text AS note,updated_at FROM period_teaching_notes',
   'WHERE timetable_id=? AND school_date BETWEEN ? AND ?',
   "AND TRIM(note_text)<>''",
   'ORDER BY school_date DESC LIMIT 501'
  ].join(' '),[id,start,end]);
  teaching_logs=notes.slice(0,MAX_DETAILS);
 }
 return {items:records.slice(0,MAX_DETAILS),teaching_logs,
  limited:records.length>MAX_DETAILS,has_more:records.length>MAX_DETAILS,
  page,page_size:MAX_DETAILS,teaching_note_available:notes_available,
  read_only:true};
}
module.exports={validateRange,validatePage,report,MAX_DETAILS,MAX_DETAIL_PAGES};
