'use strict';
// Student dashboard V3: one authenticated read model for all selected summaries.
// All year/term boundaries originate from the school's app_settings records.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Semesters=require('./rd-care-semester-overview.cjs');
const {validDate}=require('./rd-care-portal-term-scores.cjs');
const DATE_LIMIT=40;
const typeDay=v=>v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);
const trimDate=(v,today)=>v>today?today:v;
const key=t=>t.academic_year+'-'+t.semester;
const rangeError=message=>C.err(400,message);
function periods(c){
 const all=[...(c.current?[c.current]:[]),...(c.history||[])];
 const seen=new Set();
 return all.filter(x=>{
  if(seen.has(key(x)))return false;
  seen.add(key(x));return true;
 }).sort((a,b)=>b.start.localeCompare(a.start));
}
function scopeOptions(c){
 // Planned future terms belong in the admin calendar, not student/guardian filters.
 const today=typeof c.now==='string'?c.now:C.bkkNow().day;
 const all=periods(c).filter(term=>term.start<=today);
 const years=[...new Set(all.map(x=>x.academic_year))].sort((a,b)=>b-a);
 return {
  academic_years:years,
  semesters:all.map(t=>({academic_year:t.academic_year,semester:t.semester,
   start:t.start,end:t.end,is_current:!!c.current&&key(c.current)===key(t)})),
  default:{scope:'current',range_mode:'full'},
  missing_current_dates:!c.current
 };
}
function intersect(a,b,c,d){
 const start=a>c?a:c,end=b<d?b:d;
 return start<=end?{start,end}:null;
}
function queryPlan(c,request={}){
 const today=c.now;
 const all=periods(c),scope=String(request.scope||'current');
 const range_mode=String(request.range_mode||'full');
 if(!['current','semester','academic_year','all'].includes(scope))
  throw rangeError('invalid_dashboard_scope');
 if(!['full','today','last7','last30','custom'].includes(range_mode))
  throw rangeError('invalid_dashboard_range_mode');
 const academic_year=request.academic_year==null||request.academic_year===''?null:Number(request.academic_year);
 const semester=request.semester==null||request.semester===''?null:Number(request.semester);
 if(academic_year!==null&&(!Number.isSafeInteger(academic_year)||academic_year<2500||academic_year>2700))
  throw rangeError('invalid_dashboard_academic_year');
 if(semester!==null&&![1,2].includes(semester))
  throw rangeError('invalid_dashboard_semester');
 const result={scope,range_mode,academic_year,semester,available:true,reason:null,
  intervals:[],partial:false,today,read_only:true};
 if(scope==='current'){
  if(!c.current){
   result.available=false;result.reason='semester_dates_not_configured';return result;
  }
  if(c.current_available===false){
   result.available=false;result.reason='semester_not_current';return result;
  }
  result.academic_year=c.current.academic_year;
  result.semester=c.current.semester;
  result.intervals=[c.current];
 }else if(scope==='semester'){
  if(academic_year===null||semester===null)throw rangeError('dashboard_semester_required');
  result.intervals=all.filter(x=>x.academic_year===academic_year&&x.semester===semester);
  if(!result.intervals.length){result.available=false;result.reason='semester_not_registered';return result}
 }else if(scope==='academic_year'){
  if(academic_year===null)throw rangeError('dashboard_academic_year_required');
  result.intervals=all.filter(x=>x.academic_year===academic_year);
  if(!result.intervals.length){result.available=false;result.reason='academic_year_not_registered';return result}
  result.partial=new Set(result.intervals.map(x=>x.semester)).size!==2;
 }else{
  // The all-time view covers every recorded year, even before term settings
  // were first entered. It never silently limits summaries to a 90-day list.
  result.intervals=[{start:'1000-01-01',end:today}];
 }
 let bounded=result.intervals.map(x=>({start:x.start,end:trimDate(x.end,today)}))
  .filter(x=>x.start<=x.end);
 if(!bounded.length){result.available=false;result.reason='semester_not_started';return result}
 let filter=null;
 if(range_mode==='today')filter={start:today,end:today};
 if(range_mode==='last7')filter={start:new Date(Date.parse(today+'T00:00:00Z')-6*86400000).toISOString().slice(0,10),end:today};
 if(range_mode==='last30')filter={start:new Date(Date.parse(today+'T00:00:00Z')-29*86400000).toISOString().slice(0,10),end:today};
 if(range_mode==='custom'){
  const from=String(request.from||''),to=String(request.to||'');
  if(!validDate(from)||!validDate(to)||from>to||to>today)
   throw rangeError('invalid_dashboard_date_range');
  filter={start:from,end:to};
 }
 if(filter)bounded=bounded.map(x=>intersect(x.start,x.end,filter.start,filter.end)).filter(Boolean);
 if(!bounded.length){result.available=false;result.reason='no_dates_in_selected_scope';return result}
 result.intervals=bounded.sort((a,b)=>a.start.localeCompare(b.start));
 result.from=result.intervals[0].start;
 result.to=result.intervals.at(-1).end;
 if(scope==='all'&&range_mode==='full')result.from=null;
 return result;
}
function sqlRange(dateExpr,plan){
 const intervals=plan.intervals;
 if(!intervals.length||intervals.length>DATE_LIMIT)throw rangeError('invalid_dashboard_intervals');
 const sql='('+intervals.map(()=>dateExpr+' BETWEEN ? AND ?').join(' OR ')+')';
 return {sql,args:intervals.flatMap(x=>[x.start,x.end])};
}
async function assertStudent(db,u,studentId){
 // Each student and guardian can read only linked active students.
 S.deny(['student','guardian'],u);
 const sid=C.id(studentId);
 if(!await S.studentAllowed(db,u,sid))throw C.err(403,'student_link_required');
 return sid;
}
async function scopes(db,u,studentId){
 const sid=await assertStudent(db,u,studentId);
 const c=await Semesters.catalog(db);
 return {student_id:sid,...scopeOptions(c),read_only:true};
}
async function summary(db,u,studentId,request={}){
 const sid=await assertStudent(db,u,studentId);
 const c=await Semesters.catalog(db);
 const options=scopeOptions(c),plan=queryPlan(c,request);
 const selection={
  student_id:sid,options,selection:{
   scope:plan.scope,range_mode:plan.range_mode,academic_year:plan.academic_year,
   semester:plan.semester,from:plan.from||null,to:plan.to||null,
   intervals:plan.intervals,partial:plan.partial
  },available:plan.available,reason:plan.reason,read_only:true
 };
 if(!plan.available)return selection;
 const daily=sqlRange('d.school_date',plan);
 const periods=sqlRange('p.school_date',plan);
 const incidents=sqlRange('bi.school_date',plan);
 const scoreDay='COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at))';
 const scores=sqlRange(scoreDay,plan);
 const scoreJoins=' FROM score_entries se '+
  'LEFT JOIN behavior_incidents bi ON bi.id=se.incident_id '+
  'LEFT JOIN merit_awards ma ON ma.score_entry_id=se.id '+
  'LEFT JOIN adjustment_awards aa ON aa.score_entry_id=se.id';
 const [dayRows,periodRows,incidentRows,scoreRows,recent]=await Promise.all([
  D.rows(db,'SELECT d.status,COUNT(*) AS total FROM daily_attendance d WHERE d.student_id=? AND '+
   daily.sql+' GROUP BY d.status',[sid,...daily.args]),
  D.rows(db,'SELECT COUNT(*) AS total FROM period_attendance p WHERE p.student_id=? AND '+
   periods.sql,[sid,...periods.args]),
  D.rows(db,'SELECT COUNT(*) AS total,'+
   " SUM(CASE WHEN bi.source='truancy' THEN 1 ELSE 0 END) AS truancy,"+
   ' SUM(CASE WHEN bi.points_applied=0 THEN 1 ELSE 0 END) AS warnings '+
   'FROM behavior_incidents bi WHERE bi.student_id=? AND bi.is_void=0 AND '+
   incidents.sql,[sid,...incidents.args]),
  D.rows(db,'SELECT se.score_type,SUM(se.points) AS amount'+scoreJoins+
   ' WHERE se.student_id=? AND se.is_void=0 AND '+scores.sql+
   ' GROUP BY se.score_type',[sid,...scores.args]),
  D.rows(db,'SELECT d.school_date,d.status FROM daily_attendance d WHERE d.student_id=? AND '+
   daily.sql+' ORDER BY d.school_date DESC LIMIT 5',[sid,...daily.args])
 ]);
 const dailyCounts={present:0,late:0,leave:0,absent:0,total:0};
 for(const row of dayRows){
  const count=Math.max(0,Number(row.total)||0);
  dailyCounts.total+=count;
  if(row.status!=='total'&&Object.hasOwn(dailyCounts,row.status))dailyCounts[row.status]+=count;
 }
 const n=v=>Math.max(0,Number(v)||0);
 const score={conduct:0,adjustment:0,merit:0};
 for(const row of scoreRows)if(Object.hasOwn(score,row.score_type))
  score[row.score_type]=Number(row.amount)||0;
 return {...selection,
  daily:dailyCounts,
  period_records:n(periodRows[0]?.total),
  incidents:{total:n(incidentRows[0]?.total),truancy:n(incidentRows[0]?.truancy),
   warnings:n(incidentRows[0]?.warnings)},
  scores:{behavior_deducted:score.conduct,behavior_adjusted:score.adjustment,
   behavior_remaining:Math.max(0,score.conduct-score.adjustment),good_total:score.merit},
  recent:recent.map(x=>({school_date:typeDay(x.school_date),status:x.status}))
 };
}
module.exports={scopes,summary,queryPlan,sqlRange,scopeOptions,periods};
