'use strict';
// RD Care: read-only student care timeline for authorized school staff.
// Never writes attendance, cases, marks, guardian links, DMC or photos.
// School year date range is used when configured, otherwise a clearly labelled
// rolling 180-day window; never mislabels a rolling window as a semester.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Dmc=require('./rd-care-dmc-history.cjs');
const DAY=86400000;
const statusKeys=['present','absent','leave','late'];
const scoreKeys=['conduct','adjustment','merit'];
function date(v){return v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10)}
function dateValid(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const n=Date.parse(v+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v;
}
function period(settings,today=C.bkkNow().day){
 const keys=Object.fromEntries(settings.map(x=>[x.setting_key,String(x.setting_value||'')]));
 const start=keys.school_semester_start_date,end=keys.school_semester_end_date;
 if(dateValid(start)&&dateValid(end)&&start<=end&&
   (Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/DAY<=366&&start<=today){
  return {from:start,to:end<today?end:today,label:'ช่วงวันที่ภาคเรียนที่โรงเรียนกำหนด',
   academic_year:/^\d{4}$/.test(keys.school_academic_year)?Number(keys.school_academic_year):null,
   semester:['1','2'].includes(keys.school_semester)?Number(keys.school_semester):null,
   source:'school_semester'};
 }
 const from=new Date(Date.parse(today+'T00:00:00Z')-179*DAY).toISOString().slice(0,10);
 return {from,to:today,label:'ย้อนหลัง 180 วัน (ยังไม่ได้กำหนดช่วงภาคเรียนที่ใช้ได้)',
  academic_year:null,semester:null,source:'rolling_180_days'};
}
function numericStats(rows,keys){
 const stats=Object.fromEntries(keys.map(key=>[key,0]));
 for(const r of rows)if(Object.hasOwn(stats,r.status||r.score_type))
  stats[r.status||r.score_type]=Number(r.count||r.total||0);
 return stats;
}
async function overview(db,u,number){
 S.deny(['admin','affairs','teacher'],u);
 const studentNo=Dmc.schoolNo(number);
 // Check the same current advisory-room rule as the DMC history profile,
 // BEFORE reading any sensitive attendance, score or support information.
 const student=await D.one(db,
  'SELECT s.id,s.student_no,s.full_name,s.active,s.roll_no,c.label AS classroom_label '+
  'FROM students s LEFT JOIN classrooms c ON c.id=s.classroom_id '+
  'WHERE s.student_no=? LIMIT 1',[studentNo]);
 if(!student||(!Number(student.active)&&u.role!=='admin'))
  throw C.err(404,'dmc_student_not_found');
 if(!await Dmc.allowed(db,u,student.id))throw C.err(403,'forbidden');
 const settings=await D.rows(db,
  'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN (?,?,?,?)',
  ['school_academic_year','school_semester','school_semester_start_date','school_semester_end_date']);
 const window=period(settings);
 const args=[student.id,window.from,window.to];
 const [attendanceCounts,attendanceRows,truancyRows,scoreCounts,scoreRows,optionalTables]=await Promise.all([
  D.rows(db,'SELECT status,COUNT(*) AS count FROM daily_attendance '+
   'WHERE student_id=? AND school_date BETWEEN ? AND ? GROUP BY status',args),
  D.rows(db,"SELECT DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,status "+
   'FROM daily_attendance WHERE student_id=? AND school_date BETWEEN ? AND ? '+
   'ORDER BY school_date DESC,id DESC LIMIT 35',args),
  D.rows(db,"SELECT DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date,"+
   'reason,warning_number,points_applied FROM behavior_incidents '+
   "WHERE student_id=? AND is_void=0 AND source='truancy' AND school_date BETWEEN ? AND ? "+
   'ORDER BY school_date DESC,id DESC LIMIT 30',args),
  D.rows(db,'SELECT score_type,SUM(points) AS total FROM score_entries '+
   'WHERE student_id=? AND is_void=0 AND created_at>=? '+
   'AND created_at<DATE_ADD(?,INTERVAL 1 DAY) GROUP BY score_type',args),
  D.rows(db,"SELECT DATE_FORMAT(DATE_ADD(created_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS recorded_at,"+
   'score_type,points,reason FROM score_entries WHERE student_id=? AND is_void=0 '+
   'AND created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY) '+
   'ORDER BY created_at DESC,id DESC LIMIT 30',args),
  D.rows(db,"SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() "+
   "AND table_name IN ('late_followup_cases','affairs_cases')")
 ]);
 const existing=new Set(optionalTables.map(x=>String(x.table_name).toLowerCase()));
 const lateAvailable=existing.has('late_followup_cases');
 const affairsAvailable=existing.has('affairs_cases')&&['admin','affairs'].includes(u.role);
 const [lateCases,affairsCases]=await Promise.all([
  lateAvailable?D.rows(db,"SELECT academic_year,semester,state,reason_category,"+
   "DATE_FORMAT(next_check_date,'%Y-%m-%d') AS next_check_date,"+
   "DATE_FORMAT(DATE_ADD(updated_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS updated_at "+
   'FROM late_followup_cases WHERE student_id=? ORDER BY academic_year DESC,semester DESC,id DESC LIMIT 20',[student.id]):[],
  affairsAvailable?D.rows(db,"SELECT measure,state,"+
   "DATE_FORMAT(school_date,'%Y-%m-%d') AS school_date "+
   'FROM affairs_cases WHERE student_id=? ORDER BY school_date DESC,id DESC LIMIT 20',[student.id]):[]
 ]);
 const attendance=numericStats(attendanceCounts,statusKeys);
 const scores=numericStats(scoreCounts,scoreKeys);
 return {ok:true,read_only:true,student:{
   id:Number(student.id),student_no:String(student.student_no),
   full_name:String(student.full_name),classroom_label:String(student.classroom_label||''),
   roll_no:Number(student.roll_no||0)
  },period:window,
  attendance:{counts:attendance,records:attendanceRows.map(r=>({
   school_date:date(r.school_date),status:String(r.status)
  })),recent_limit:35},
  truancy:{count_recent:truancyRows.length,records:truancyRows.map(r=>({
   school_date:date(r.school_date),reason:String(r.reason||''),
   warning_number:Number(r.warning_number||0),points_applied:Number(r.points_applied||0)
  })),recent_limit:30,count_is_limited:truancyRows.length>=30},
  scores:{totals:scores,records:scoreRows.map(r=>({
   recorded_at:String(r.recorded_at||''),type:String(r.score_type),
   points:Number(r.points||0),reason:String(r.reason||'')
  })),recent_limit:30,date_basis:'recorded_at'},
  support:{
   late_followups:{available:lateAvailable,items:lateCases.map(r=>({
    academic_year:Number(r.academic_year),semester:Number(r.semester),
    state:String(r.state),reason_category:String(r.reason_category||'unknown'),
    next_check_date:r.next_check_date?date(r.next_check_date):null,
    updated_at:String(r.updated_at||'')
   }))},
   affairs_cases:{available:affairsAvailable,restricted:!['admin','affairs'].includes(u.role),
    items:affairsCases.map(r=>({measure:String(r.measure),state:String(r.state),
     school_date:date(r.school_date)}))}
  }
 };
}
module.exports={period,dateValid,numericStats,overview};
