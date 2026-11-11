'use strict';
// Read-only, current-roster Student Affairs report. Historical case statuses
// are displayed as their CURRENT status; score balances are lifetime totals.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const MAX_DAYS=366;
function authorize(u){S.deny(['admin','affairs'],u)}
function filters(input={}){
 const today=C.bkkNow().day,first=today.slice(0,8)+'01';
 const from=C.ymd(input.from||first),to=C.ymd(input.to||today);
 if(from>to||to>today||
  (Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000>MAX_DAYS)
  throw C.err(400,'invalid_report_period');
 const grade=String(input.grade||'0');
 if(!/^[0-6]$/.test(grade))throw C.err(400,'invalid_report_grade');
 const classroom_id=input.classroom_id&&String(input.classroom_id)!=='0'?C.id(input.classroom_id):null;
 return {from,to,grade:Number(grade),classroom_id};
}
const keys=[
 'students','conduct_period','adjustment_period','merit_period',
 'conduct_all','adjustment_all','remaining_all',
 'reprimand_count','probation_count','active_cases','resolved_cases','cancelled_cases'
];
function addStats(stats,row){
 stats.students++;
 for(const key of keys.slice(1))stats[key]+=Number(row[key]||0);
 if(row.conduct_period>0)stats.students_with_conduct++;
 if(row.reprimand_count+row.probation_count>0)stats.students_with_cases++;
 return stats;
}
function emptyTotals(){
 return Object.fromEntries([...keys,'students_with_conduct','students_with_cases'].map(k=>[k,0]));
}
function normalized(row){
 const next={
  student_id:String(row.student_id),
  student_no:String(row.student_no),
  full_name:String(row.full_name),
  classroom_id:String(row.classroom_id),
  classroom_label:String(row.classroom_label),
  grade:Number(row.grade),
  room:Number(row.room)
 };
 for(const key of keys.slice(1))next[key]=Number(row[key]||0);
 return next;
}
async function report(db,u,params={}){
 authorize(u);
 const f=filters(params);
 if(f.classroom_id){
  const cls=await D.one(db,'SELECT id,grade FROM classrooms WHERE id=? AND active=1',[f.classroom_id]);
  if(!cls)throw C.err(404,'report_classroom_not_found');
  if(f.grade&&Number(cls.grade)!==f.grade)throw C.err(400,'report_classroom_grade_mismatch');
 }
 // 'score_entries.created_at' is interpreted in the DB session timezone.
 // The UI labels it "recorded during the selected period", not school_date.
 const sql=`SELECT s.id AS student_id,s.student_no,s.full_name,
  s.classroom_id,c.label AS classroom_label,c.grade,c.room,
  COALESCE(sc.conduct_period,0) AS conduct_period,
  COALESCE(sc.adjustment_period,0) AS adjustment_period,
  COALESCE(sc.merit_period,0) AS merit_period,
  COALESCE(sc.conduct_all,0) AS conduct_all,
  COALESCE(sc.adjustment_all,0) AS adjustment_all,
  GREATEST(0,COALESCE(sc.conduct_all,0)-COALESCE(sc.adjustment_all,0)) AS remaining_all,
  COALESCE(ac.reprimand_count,0) AS reprimand_count,
  COALESCE(ac.probation_count,0) AS probation_count,
  COALESCE(ac.active_cases,0) AS active_cases,
  COALESCE(ac.resolved_cases,0) AS resolved_cases,
  COALESCE(ac.cancelled_cases,0) AS cancelled_cases
 FROM students s JOIN classrooms c ON c.id=s.classroom_id AND c.active=1
 LEFT JOIN (
  SELECT student_id,
   SUM(CASE WHEN score_type='conduct' AND created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY)
    THEN points ELSE 0 END) AS conduct_period,
   SUM(CASE WHEN score_type='adjustment' AND created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY)
    THEN points ELSE 0 END) AS adjustment_period,
   SUM(CASE WHEN score_type='merit' AND created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY)
    THEN points ELSE 0 END) AS merit_period,
   SUM(CASE WHEN score_type='conduct' THEN points ELSE 0 END) AS conduct_all,
   SUM(CASE WHEN score_type='adjustment' THEN points ELSE 0 END) AS adjustment_all
  FROM score_entries WHERE is_void=0 GROUP BY student_id
 ) sc ON sc.student_id=s.id
 LEFT JOIN (
  SELECT student_id,
   SUM(CASE WHEN measure='reprimand' THEN 1 ELSE 0 END) AS reprimand_count,
   SUM(CASE WHEN measure='probation' THEN 1 ELSE 0 END) AS probation_count,
   SUM(CASE WHEN state='active' THEN 1 ELSE 0 END) AS active_cases,
   SUM(CASE WHEN state='resolved' THEN 1 ELSE 0 END) AS resolved_cases,
   SUM(CASE WHEN state='cancelled' THEN 1 ELSE 0 END) AS cancelled_cases
  FROM affairs_cases WHERE school_date BETWEEN ? AND ?
  GROUP BY student_id
 ) ac ON ac.student_id=s.id
 WHERE s.active=1 AND (?=0 OR c.grade=?) AND (? IS NULL OR s.classroom_id=?)
 ORDER BY c.grade,c.room,s.roll_no,s.student_no,s.id LIMIT 5001`;
 const args=[f.from,f.to,f.from,f.to,f.from,f.to,f.from,f.to,
  f.grade,f.grade,f.classroom_id,f.classroom_id];
 const fetched=await D.rows(db,sql,args);
 if(fetched.length>5000)throw C.err(413,'affairs_report_too_large');
 const students=fetched.map(normalized);
 const rooms=new Map(),summary=emptyTotals();
 for(const row of students){
  addStats(summary,row);
  if(!rooms.has(row.classroom_id))rooms.set(row.classroom_id,{
   classroom_id:row.classroom_id,classroom_label:row.classroom_label,
   grade:row.grade,room:row.room,...emptyTotals()
  });
  addStats(rooms.get(row.classroom_id),row);
 }
 return {
  read_only:true,filters:f,
  generated_at:new Date().toISOString(),
  score_period_basis:'score_entries.created_at (database session time)',
  case_period_basis:'affairs_cases.school_date',
  classroom_basis:'current_student_classroom',
  case_state_basis:'current_case_state',
  summary,rooms:[...rooms.values()],students
 };
}
// Count non-void behavior incidents by recorded school_date, not score entries.
// Warnings are included as events, but zero-point warnings are separated from
// deductions; this avoids treating an incident as an automatic score change.
const TREND_TYPES=Object.freeze(['minor','moderate','serious','very_serious','truancy','unclassified']);
function summarizeTrends(rows,f){
 const months=new Map();
 const start=f.from.slice(0,7),end=f.to.slice(0,7);
 let month=start;
 while(month<=end){
  months.set(month,{month,events:0,warnings:0,points_deducted:0});
  const y=Number(month.slice(0,4)),m=Number(month.slice(5));
  month=(m===12?y+1:y)+'-'+String(m===12?1:m+1).padStart(2,'0');
 }
 const byType=new Map(TREND_TYPES.map(category=>[category,{
  category,events:0,warnings:0,points_deducted:0
 }]));
 const byRule=new Map();
 let events=0,warnings=0,points=0;
 for(const row of rows){
  const ym=String(row.ym),type=String(row.category);
  if(!months.has(ym)||!byType.has(type))throw C.err(500,'invalid_trend_result');
  const count=Number(row.events),warn=Number(row.warnings),deducted=Number(row.points_deducted);
  if(![count,warn,deducted].every(Number.isSafeInteger)||count<0||warn<0||warn>count||deducted<0)
   throw C.err(500,'invalid_trend_result');
  const current=months.get(ym),category=byType.get(type);
  for(const target of [current,category]){
   target.events+=count;target.warnings+=warn;target.points_deducted+=deducted;
  }
  const title=String(row.rule_title||'ไม่ระบุเกณฑ์');
  const key=type+'\u0000'+title;
  const rule=byRule.get(key)||{category:type,rule_title:title,events:0,
   warnings:0,points_deducted:0};
  rule.events+=count;rule.warnings+=warn;rule.points_deducted+=deducted;
  byRule.set(key,rule);
  events+=count;warnings+=warn;points+=deducted;
 }
 return {summary:{events,warnings,points_deducted:points},
  months:[...months.values()],
  categories:[...byType.values()],
  top_rules:[...byRule.values()].sort((a,b)=>b.events-a.events||
   a.rule_title.localeCompare(b.rule_title,'th')).slice(0,15)};
}
async function trends(db,u,params={}){
 authorize(u);
 const f=filters(params);
 if(f.classroom_id){
  const room=await D.one(db,'SELECT id,grade FROM classrooms WHERE id=? AND active=1',
   [f.classroom_id]);
  if(!room)throw C.err(404,'report_classroom_not_found');
  if(f.grade&&Number(room.grade)!==f.grade)throw C.err(400,'report_classroom_grade_mismatch');
 }
 const sql=`SELECT DATE_FORMAT(b.school_date,'%Y-%m') AS ym,
  CASE WHEN b.source='truancy' THEN 'truancy'
   WHEN cr.category IN ('minor','moderate','serious','very_serious') THEN cr.category
   ELSE 'unclassified' END AS category,
  CASE WHEN b.source='truancy' THEN 'หนีเรียน'
   WHEN cr.id IS NOT NULL THEN cr.title ELSE 'ไม่ระบุเกณฑ์' END AS rule_title,
  COUNT(*) AS events,
  SUM(CASE WHEN b.points_applied=0 THEN 1 ELSE 0 END) AS warnings,
  SUM(b.points_applied) AS points_deducted
  FROM behavior_incidents b
  JOIN students s ON s.id=b.student_id
  -- A single incident must not be multiplied by overlapping enrollment rows.
  -- Select exactly one effective classroom at the incident date (latest start/id).
  JOIN classrooms c ON c.id=(
   SELECT e.classroom_id FROM student_enrollments e
   WHERE e.student_id=b.student_id AND e.start_date<=b.school_date
    AND (e.end_date IS NULL OR e.end_date>b.school_date)
   ORDER BY e.start_date DESC,e.id DESC LIMIT 1
  )
  LEFT JOIN conduct_rules cr ON cr.id=b.rule_id
  WHERE b.is_void=0 AND b.school_date BETWEEN ? AND ?
   AND (?=0 OR c.grade=?) AND (? IS NULL OR c.id=?)
  GROUP BY 1,2,3
  ORDER BY 1,events DESC,2
  LIMIT 10001`;
 const rows=await D.rows(db,sql,[f.from,f.to,f.grade,f.grade,
  f.classroom_id,f.classroom_id]);
 if(rows.length>10000)throw C.err(413,'report_trends_too_large');
 return {read_only:true,filters:f,generated_at:new Date().toISOString(),
  incident_date_basis:'behavior_incidents.school_date',
  classroom_basis:'student_enrollments_on_incident_date',
  warning_basis:'incidents with zero deducted points',
  ...summarizeTrends(rows,f)};
}
// Executive attendance snapshot uses the roster on the selected date.
// This is separate from lifetime scores grouped by the current student room.
async function attendanceSnapshot(db,u,params={}){
 authorize(u);
 const f=filters(params);
 if(f.classroom_id){
  const room=await D.one(db,'SELECT id,grade FROM classrooms WHERE id=?',[f.classroom_id]);
  if(!room)throw C.err(404,'report_classroom_not_found');
  if(f.grade&&Number(room.grade)!==f.grade)throw C.err(400,'report_classroom_grade_mismatch');
 }
 const sql=`SELECT
  COUNT(DISTINCT e.student_id) AS enrolled,
  COUNT(DISTINCT CASE WHEN d.status IN ('present','absent','leave','late')
   THEN e.student_id END) AS checked,
  COUNT(DISTINCT CASE WHEN d.status='present' THEN e.student_id END) AS present,
  COUNT(DISTINCT CASE WHEN d.status='absent' THEN e.student_id END) AS absent,
  COUNT(DISTINCT CASE WHEN d.status='leave' THEN e.student_id END) AS leave_count,
  COUNT(DISTINCT CASE WHEN d.status='late' THEN e.student_id END) AS late
  FROM student_enrollments e
  JOIN classrooms c ON c.id=e.classroom_id
  LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=?
  WHERE e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
   AND e.id=(
    SELECT x.id FROM student_enrollments x
    WHERE x.student_id=e.student_id AND x.start_date<=?
     AND (x.end_date IS NULL OR x.end_date>?)
    ORDER BY x.start_date DESC,x.id DESC LIMIT 1
   )
   AND (?=0 OR c.grade=?) AND (? IS NULL OR c.id=?)`;
 const data=await D.one(db,sql,[f.to,f.to,f.to,f.to,f.to,f.grade,f.grade,f.classroom_id,f.classroom_id])||{};
 const names=['enrolled','checked','present','absent','leave_count','late'];
 const values=Object.fromEntries(names.map(key=>[key,Number(data[key]??0)]));
 if(!names.every(key=>Number.isSafeInteger(values[key])&&values[key]>=0)||
  values.checked>values.enrolled||
  values.checked!==values.present+values.absent+values.leave_count+values.late)
  throw C.err(500,'invalid_attendance_snapshot');
 return {read_only:true,school_date:f.to,filters:f,
  roster_basis:'student_enrollments_on_school_date',
  status_basis:'daily_attendance_on_school_date',
  ...values,unchecked:values.enrolled-values.checked,
  coverage_percent:values.enrolled?
   Math.round(values.checked*10000/values.enrolled)/100:0};
}
// Student-level daily roster, reconstructed from enrollment on the report date.
// Inactive students are included when they belonged to the school on that day.
async function attendanceRoster(db,u,params={}){
 authorize(u);
 const f=filters(params);
 if(f.classroom_id){
  const room=await D.one(db,'SELECT id,grade FROM classrooms WHERE id=?',[f.classroom_id]);
  if(!room)throw C.err(404,'report_classroom_not_found');
  if(f.grade&&Number(room.grade)!==f.grade)
   throw C.err(400,'report_classroom_grade_mismatch');
 }
 const sql=`SELECT s.student_no,s.full_name,e.roll_no,
  c.id AS classroom_id,c.label AS classroom_label,c.grade,c.room,
  d.status AS attendance_status
  FROM student_enrollments e
  JOIN students s ON s.id=e.student_id
  JOIN classrooms c ON c.id=e.classroom_id
  LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=?
  WHERE e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)
   AND e.id=(
    SELECT x.id FROM student_enrollments x WHERE x.student_id=e.student_id
     AND x.start_date<=? AND (x.end_date IS NULL OR x.end_date>?)
    ORDER BY x.start_date DESC,x.id DESC LIMIT 1
   )
   AND (?=0 OR c.grade=?) AND (? IS NULL OR c.id=?)
  ORDER BY c.grade,c.room,e.roll_no,s.student_no LIMIT 5001`;
 const rows=await D.rows(db,sql,[f.to,f.to,f.to,f.to,f.to,
  f.grade,f.grade,f.classroom_id,f.classroom_id]);
 if(rows.length>5000)throw C.err(413,'daily_roster_report_too_large');
 const statuses=new Set(['present','absent','late','leave']);
 const items=rows.map(row=>{
  const status=row.attendance_status==null?'unchecked':String(row.attendance_status);
  const roll=row.roll_no==null?null:Number(row.roll_no);
  if(!statuses.has(status)&&status!=='unchecked')
   throw C.err(500,'invalid_daily_roster_report');
  if(roll!==null&&(!Number.isSafeInteger(roll)||roll<0)||
     !Number.isSafeInteger(Number(row.grade))||Number(row.grade)<1||
     !String(row.student_no||'').trim()||!String(row.classroom_label||'').trim())
   throw C.err(500,'invalid_daily_roster_report');
  return {student_no:String(row.student_no),full_name:String(row.full_name||''),
   roll_no:roll,classroom_id:String(row.classroom_id),
   classroom_label:String(row.classroom_label),grade:Number(row.grade),
   status};
 });
 const summary={enrolled:items.length,checked:0,unchecked:0,
  present:0,late:0,absent:0,leave_count:0};
 for(const item of items){
  if(item.status==='unchecked')summary.unchecked++;
  else{
   summary.checked++;
   const field=item.status==='leave'?'leave_count':item.status;
   summary[field]++;
  }
 }
 return {read_only:true,school_date:f.to,filters:f,
  roster_basis:'latest_student_enrollment_on_school_date',
  items,summary};
}
module.exports={authorize,filters,emptyTotals,addStats,report,
 TREND_TYPES,summarizeTrends,trends,attendanceSnapshot,attendanceRoster};
