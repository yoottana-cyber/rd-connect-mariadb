'use strict';
// Student/guardian MariaDB portal views for existing original UI.
// No JWT/bearer secrets, school-wide query, messaging claims or schema writes.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const portal=u=>{S.deny(['student','guardian'],u);return u};
const day=v=>C.ymd(v);
function range(from,to){
 const start=day(from),end=day(to),today=C.bkkNow().day;
 const d=(Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000;
 if(d<0||d>89||end>today)throw C.err(400,'invalid_portal_date_range');
 return {start,end};
}
const date=v=>v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
async function children(db,u){
 portal(u);
 const ids=await S.visibleStudents(db,u);
 if(!ids.length)return {items:[]};
 const bind=ids.map(()=>'?').join(',');
 const rows=await D.rows(db,'SELECT s.id,s.student_no,s.full_name,s.classroom_id,c.label AS classroom_label '+
 'FROM students s JOIN classrooms c ON c.id=s.classroom_id WHERE s.active=1 AND s.id IN ('+bind+') ORDER BY s.full_name,s.id',ids);
 return {items:rows.map(s=>({...s,id:Number(s.id)}))};
}
async function records(db,u,studentId,from,to){
 portal(u);
 const sid=C.id(studentId),span=range(from,to);
 if(!await S.studentAllowed(db,u,sid))throw C.err(403,'student_link_required');
 const args=[sid,span.start,span.end];
 const queries=[
  D.rows(db,'SELECT d.school_date,d.status,c.label AS classroom_label,e.roll_no '+
   'FROM daily_attendance d JOIN student_enrollments e ON e.student_id=d.student_id '+
   'AND e.start_date<=d.school_date AND (e.end_date IS NULL OR e.end_date>d.school_date) '+
   'JOIN classrooms c ON c.id=e.classroom_id '+
   'WHERE d.student_id=? AND d.school_date BETWEEN ? AND ? ORDER BY d.school_date DESC',args),
  D.rows(db,'SELECT p.school_date,CASE WHEN p.status=\'absent\' AND EXISTS (SELECT 1 FROM behavior_incidents b WHERE b.student_id=p.student_id AND b.timetable_id=p.timetable_id AND b.school_date=p.school_date AND b.source=\'truancy\' AND b.is_void=0) THEN \'truancy\' ELSE p.status END AS status,t.subject,t.period_start AS period,c.label AS classroom_label,e.roll_no FROM period_attendance p '+
   'JOIN timetables t ON t.id=p.timetable_id '+
   'JOIN student_enrollments e ON e.student_id=p.student_id AND e.classroom_id=t.classroom_id '+
   'AND e.start_date<=p.school_date AND (e.end_date IS NULL OR e.end_date>p.school_date) '+
   'JOIN classrooms c ON c.id=e.classroom_id '+
   'WHERE p.student_id=? AND p.school_date BETWEEN ? AND ? ORDER BY p.school_date DESC,t.period_start',args),
  D.rows(db,'SELECT l.school_date,l.arrived_at,l.state,c.label AS classroom_label,e.roll_no '+
   'FROM late_records l JOIN student_enrollments e ON e.student_id=l.student_id '+
   'AND e.start_date<=l.school_date AND (e.end_date IS NULL OR e.end_date>l.school_date) '+
   'JOIN classrooms c ON c.id=e.classroom_id '+
   'WHERE l.student_id=? AND l.school_date BETWEEN ? AND ? ORDER BY l.school_date DESC',args),
  D.rows(db,'SELECT bi.school_date,bi.warning_number,bi.points_applied,t.period_start AS period,t.subject,c.label AS classroom_label,e.roll_no FROM behavior_incidents bi '+
   'JOIN timetables t ON t.id=bi.timetable_id '+
   'JOIN student_enrollments e ON e.student_id=bi.student_id AND e.classroom_id=t.classroom_id '+
   'AND e.start_date<=bi.school_date AND (e.end_date IS NULL OR e.end_date>bi.school_date) '+
   'JOIN classrooms c ON c.id=e.classroom_id '+
   "WHERE bi.student_id=? AND bi.school_date BETWEEN ? AND ? AND bi.source='truancy' AND bi.is_void=0 ORDER BY bi.school_date DESC,t.period_start",args),
  // A backdated incident, merit or adjustment belongs to its actual school
  // date, not the staff member's later entry timestamp. This matches the
  // authorized full-semester report and avoids misleading custom-date totals.
  D.rows(db,'SELECT se.id,se.incident_id,se.score_type,se.points,se.reason,se.created_at,'+
   "COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at)) AS score_date "+
   "FROM score_entries se "+
   "LEFT JOIN behavior_incidents bi ON bi.id=se.incident_id "+
   "LEFT JOIN merit_awards ma ON ma.score_entry_id=se.id "+
   "LEFT JOIN adjustment_awards aa ON aa.score_entry_id=se.id "+
   "WHERE se.student_id=? AND se.is_void=0 AND "+
   "COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at)) BETWEEN ? AND ? "+
   "ORDER BY score_date DESC,se.id DESC LIMIT 500",args),
  D.rows(db,"SELECT se.score_type,SUM(se.points) AS amount FROM score_entries se "+
   "LEFT JOIN behavior_incidents bi ON bi.id=se.incident_id "+
   "LEFT JOIN merit_awards ma ON ma.score_entry_id=se.id "+
   "LEFT JOIN adjustment_awards aa ON aa.score_entry_id=se.id "+
   "WHERE se.student_id=? AND se.is_void=0 AND "+
   "COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at)) BETWEEN ? AND ? "+
   "GROUP BY se.score_type",args),
  // All-time aggregates are independent of the selected period. No LIMIT or date filter.
  // This query executes only AFTER studentAllowed() has verified this account.
  D.rows(db,'SELECT score_type,SUM(points) AS amount FROM score_entries '+
   'WHERE student_id=? AND is_void=0 GROUP BY score_type',[sid])
 ];
 const [daily,period,late,truancy,entries,totals,allTotals]=await Promise.all(queries);
 // Every active warning exists in behavior_incidents, including 0-point
 // warnings which have NO score_entries. Read only the authorized pupil.
 const incidents=await D.rows(db,
  "SELECT bi.id,bi.school_date,bi.created_at,bi.source,bi.warning_number,bi.points_applied,bi.reason,"+
  " cr.title AS rule_name,cr.warnings_free"+
  " FROM behavior_incidents bi LEFT JOIN conduct_rules cr ON cr.id=bi.rule_id"+
  " WHERE bi.student_id=? AND bi.is_void=0 AND bi.school_date BETWEEN ? AND ?"+
  " ORDER BY bi.school_date DESC,bi.id DESC LIMIT 500",args);
 const good=entries.filter(x=>x.score_type==='merit').map(x=>({
  record_date:date(x.score_date||x.created_at),points:Number(x.points),reason:x.reason}));
 const incidentIds=new Set(incidents.map(x=>String(x.id)));
 const history=incidents.map(x=>{
  const points=Number(x.points_applied)||0,warning=Number(x.warning_number)||0;
  const category=x.source==='truancy'?'หนีเรียนรายคาบ':String(x.rule_name||'ความผิดพฤติกรรม');
  const reason=String(x.reason||'');
  return {record_date:date(x.school_date),score_type:'conduct',points,
   reason:category+(reason&&reason!==category?' • '+reason:''),warning_no:warning,
   warning_limit:x.source==='truancy'?2:Number(x.warnings_free)||0,source:x.source,
   is_warning:points===0,event_id:Number(x.id)};
 });
 // Keep stand-alone historical ledger deductions, if any, without duplicating
 // an incident already shown above. Adjustments remain separate credits.
 const ledger=entries.filter(x=>x.score_type==='adjustment'||
  (x.score_type==='conduct'&&(!x.incident_id||!incidentIds.has(String(x.incident_id)))))
  .map(x=>({record_date:date(x.score_date||x.created_at),score_type:x.score_type,
   points:Number(x.points),reason:x.reason,warning_no:0,is_warning:false}));
 const behavior=[...history,...ledger].sort((a,b)=>
  b.record_date.localeCompare(a.record_date)||Number(b.event_id||0)-Number(a.event_id||0));
 const sums={conduct:0,adjustment:0,merit:0};
 const allSums={conduct:0,adjustment:0,merit:0};
 for(const e of totals)if(Object.hasOwn(sums,e.score_type))sums[e.score_type]=Number(e.amount)||0;
 for(const e of allTotals)if(Object.hasOwn(allSums,e.score_type))allSums[e.score_type]=Number(e.amount)||0;
 return {daily:daily.map(x=>({...x,school_date:date(x.school_date)})),
  period:period.map(x=>({...x,school_date:date(x.school_date)})),
  late:late.map(x=>({...x,school_date:date(x.school_date)})),
  truancy:truancy.map(x=>({...x,school_date:date(x.school_date),status:'truancy'})),
  good,behavior,good_total:sums.merit,behavior_deducted:sums.conduct,
  behavior_adjusted:sums.adjustment,behavior_remaining:Math.max(0,sums.conduct-sums.adjustment),
  // Distinguish all recorded, non-void items from period-limited totals.
  all_time_scores:{behavior_deducted:allSums.conduct,behavior_adjusted:allSums.adjustment,
   behavior_remaining:Math.max(0,allSums.conduct-allSums.adjustment),good_total:allSums.merit},
  partial_history:entries.length===500||incidents.length===500,read_only:true};
}
async function guardianTruancy(db,u,from,to){
 portal(u);
 if(u.role!=='guardian')throw C.err(403,'guardian_required');
 const span=range(from,to);
 const items=await D.rows(db,'SELECT s.id AS student_id,s.full_name,c.label AS classroom_label,'+
 'bi.school_date,bi.warning_number,bi.points_applied,t.period_start AS period,t.subject '+
 'FROM behavior_incidents bi JOIN guardian_student_links g ON g.student_id=bi.student_id AND g.guardian_id=? '+
 'JOIN students s ON s.id=bi.student_id AND s.active=1 '+
 'JOIN timetables t ON t.id=bi.timetable_id '+
 'JOIN student_enrollments e ON e.student_id=s.id AND e.classroom_id=t.classroom_id '+
 'AND e.start_date<=bi.school_date AND (e.end_date IS NULL OR e.end_date>bi.school_date) '+
 'JOIN classrooms c ON c.id=e.classroom_id '+
 "WHERE bi.source='truancy' AND bi.is_void=0 AND bi.school_date BETWEEN ? AND ? "+
 'ORDER BY bi.school_date DESC,t.period_start',[u.id,span.start,span.end]);
 return {items:items.map(x=>({...x,school_date:date(x.school_date)}))};
}
module.exports={portal,range,children,records,guardianTruancy};
