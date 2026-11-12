'use strict';
// Read-only current-semester score report for the linked student/guardian portal.
// Uses the school's configured term dates, never assumes a 90-day semester.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const VALID=/^\d{4}-\d{2}-\d{2}$/;
const day=v=>v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);
function validDate(v){if(typeof v!=='string'||!VALID.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;}
function daysBetween(a,b){return (Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000}
const scoredDay="COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at))";
const scoreJoins="FROM score_entries se "+
 "LEFT JOIN behavior_incidents bi ON bi.id=se.incident_id "+
 "LEFT JOIN merit_awards ma ON ma.score_entry_id=se.id "+
 "LEFT JOIN adjustment_awards aa ON aa.score_entry_id=se.id ";
function configured(values,today){
 const settings=Object.fromEntries(values.map(x=>[x.setting_key,String(x.setting_value)]));
 const from=settings.school_semester_start_date,to=settings.school_semester_end_date;
 const academic_year=Number(settings.school_academic_year);
 const semester=Number(settings.school_semester);
 const metadata={available:false,academic_year:Number.isSafeInteger(academic_year)&&academic_year>=2500&&academic_year<=2700?academic_year:null,
  semester:[1,2].includes(semester)?semester:null,start:from||null,end:to||null};
 if(!from||!to)return {...metadata,reason:'semester_dates_not_configured'};
 if(!validDate(from)||!validDate(to)||from>to||daysBetween(from,to)>366)
  return {...metadata,reason:'semester_dates_invalid'};
 if(today<from||today>to)return {...metadata,reason:'semester_not_current'};
 return {...metadata,available:true,reason:null,effective_end:today<to?today:to};
}
function scoreShape(entries,incidents,totals){
 const good=entries.filter(x=>x.score_type==='merit').map(x=>({
  record_date:day(x.score_date||x.created_at),points:Number(x.points),reason:x.reason}));
 const ids=new Set(incidents.map(x=>String(x.id)));
 const history=incidents.map(x=>{
  const points=Number(x.points_applied)||0,warning=Number(x.warning_number)||0;
  const category=x.source==='truancy'?'หนีเรียนรายคาบ':String(x.rule_name||'ความผิดพฤติกรรม');
  const reason=String(x.reason||'');
  return {record_date:day(x.school_date),score_type:'conduct',points,
   reason:category+(reason&&reason!==category?' • '+reason:''),warning_no:warning,
   warning_limit:x.source==='truancy'?2:Number(x.warnings_free)||0,source:x.source,
   is_warning:points===0,event_id:Number(x.id)};
 });
 const other=entries.filter(x=>x.score_type==='adjustment'||
  (x.score_type==='conduct'&&(!x.incident_id||!ids.has(String(x.incident_id)))))
  .map(x=>({record_date:day(x.score_date||x.created_at),score_type:x.score_type,
   points:Number(x.points),reason:x.reason,warning_no:0,is_warning:false}));
 const behavior=[...history,...other].sort((a,b)=>
  b.record_date.localeCompare(a.record_date)||Number(b.event_id||0)-Number(a.event_id||0));
 const amounts={conduct:0,adjustment:0,merit:0};
 for(const t of totals)if(Object.hasOwn(amounts,t.score_type))amounts[t.score_type]=Number(t.amount)||0;
 return {good,behavior,good_total:amounts.merit,
  behavior_deducted:amounts.conduct,behavior_adjusted:amounts.adjustment,
  behavior_remaining:Math.max(0,amounts.conduct-amounts.adjustment)};
}
async function current(db,u,studentId){
 S.deny(['student','guardian'],u);
 const sid=C.id(studentId);
 // Scope check happens before any term/settings or score queries.
 if(!await S.studentAllowed(db,u,sid))throw C.err(403,'student_link_required');
 const keys=['school_academic_year','school_semester','school_semester_start_date','school_semester_end_date'];
 const values=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN (?,?,?,?)',keys);
 const term=configured(values,C.bkkNow().day);
 if(!term.available)return term;
 const args=[sid,term.start,term.effective_end];
 const [entries,incidents,totals]=await Promise.all([
  D.rows(db,'SELECT se.id,se.incident_id,se.score_type,se.points,se.reason,se.created_at,'+
   scoredDay+' AS score_date '+scoreJoins+
   'WHERE se.student_id=? AND se.is_void=0 AND '+scoredDay+
   ' BETWEEN ? AND ? ORDER BY score_date DESC,se.id DESC LIMIT 5001',args),
  D.rows(db,"SELECT bi.id,bi.school_date,bi.source,bi.warning_number,bi.points_applied,"+
   "bi.reason,cr.title AS rule_name,cr.warnings_free FROM behavior_incidents bi "+
   "LEFT JOIN conduct_rules cr ON cr.id=bi.rule_id "+
   "WHERE bi.student_id=? AND bi.is_void=0 AND bi.school_date BETWEEN ? AND ? "+
   "ORDER BY bi.school_date DESC,bi.id DESC LIMIT 5001",args),
  D.rows(db,'SELECT se.score_type,SUM(se.points) AS amount '+scoreJoins+
   'WHERE se.student_id=? AND se.is_void=0 AND '+scoredDay+
   ' BETWEEN ? AND ? GROUP BY se.score_type',args)
 ]);
 if(entries.length>5000||incidents.length>5000)
  return {...term,available:false,reason:'semester_score_history_too_large'};
 return {...term,score:scoreShape(entries,incidents,totals),partial_history:false,read_only:true};
}
module.exports={current,configured,scoreShape,validDate,daysBetween};
