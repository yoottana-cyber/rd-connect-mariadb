'use strict';
// Semester ranges are explicit school configuration; never infer past boundaries.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Term=require('./rd-care-portal-term-scores.cjs');
const HISTORY_PREFIX='school_semester_history_';
const settingKey=t=>HISTORY_PREFIX+t.academic_year+'_'+t.semester;
const VALID_DATE=Term.validDate;
const day=v=>v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);
function normalize(item){
 if(!item||typeof item!=='object'||Array.isArray(item))throw C.err(400,'invalid_semester_history');
 const academic_year=Number(item.academic_year),semester=Number(item.semester);
 const start=String(item.start||''),end=String(item.end||'');
 if(!Number.isSafeInteger(academic_year)||academic_year<2500||academic_year>2700||
  ![1,2].includes(semester)||!VALID_DATE(start)||!VALID_DATE(end)||
  start>end||Term.daysBetween(start,end)>366)throw C.err(400,'invalid_semester_history');
 return {academic_year,semester,start,end};
}
const key=t=>t.academic_year+'-'+t.semester;
function validateHistory(items,active=null){
 if(!Array.isArray(items)||items.length>40)throw C.err(400,'invalid_semester_history');
 const list=items.map(normalize).sort((a,b)=>a.start.localeCompare(b.start));
 const seen=new Set();
 for(let i=0;i<list.length;i++){
  const row=list[i];
  if(seen.has(key(row))||(active&&key(row)===key(active))||
   (i>0&&list[i-1].end>=row.start))throw C.err(400,'semester_history_overlap');
  seen.add(key(row));
  if(active&&row.start<=active.end&&row.end>=active.start)throw C.err(400,'semester_history_overlap');
 }
 return list.sort((a,b)=>b.start.localeCompare(a.start));
}
function parseHistory(rows){
 const entries=(rows||[]).filter(row=>/^school_semester_history_\d{4}_[12]$/.test(String(row.setting_key)));
 const list=[];
 for(const row of entries){
  const match=String(row.setting_key).match(/^school_semester_history_(\d{4})_([12])$/);
  const dates=String(row.setting_value).split('|');
  if(dates.length!==2)throw C.err(409,'invalid_saved_semester_history');
  try{list.push(normalize({academic_year:Number(match[1]),semester:Number(match[2]),start:dates[0],end:dates[1]}))}
  catch{throw C.err(409,'invalid_saved_semester_history')}
 }
 try{return validateHistory(list)}catch{throw C.err(409,'invalid_saved_semester_history')}
}
async function catalog(db){
 const keys=['school_academic_year','school_semester','school_semester_start_date','school_semester_end_date'];
 const rows=await D.rows(db,'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN ('+
  keys.map(()=>'?').join(',')+') OR setting_key LIKE ?', [...keys,HISTORY_PREFIX+'%']);
 const values=Object.fromEntries(rows.map(x=>[x.setting_key,String(x.setting_value)]));
 const configured=Term.configured(rows,C.bkkNow().day);
 const start=values.school_semester_start_date,end=values.school_semester_end_date;
 const active=configured.academic_year&&configured.semester&&VALID_DATE(start)&&VALID_DATE(end)&&start<=end&&
  Term.daysBetween(start,end)<=366?
  {academic_year:configured.academic_year,semester:configured.semester,start,end}:null;
 const history=parseHistory(rows);
 const items=history.filter(x=>!active||key(x)!==key(active));
 return {current:active,history:items,now:C.bkkNow().day,
  current_available:!!(active&&active.start<=C.bkkNow().day&&active.end>=C.bkkNow().day),
  reason:configured.reason};
}
async function summary(db,u,studentId,scope){
 S.deny(['student'],u);
 const sid=C.id(studentId);
 if(!await S.studentAllowed(db,u,sid))throw C.err(403,'student_link_required');
 if(typeof scope!=='string'||scope.length>20)throw C.err(400,'invalid_semester_scope');
 const c=await catalog(db);
 const options=[{...(c.current||{}),value:'current',label:'ภาคเรียนปัจจุบัน'},
  ...c.history.map(x=>({...x,value:key(x)})),
  {value:'all',label:'ทุกภาคเรียน'}];
 let period=null,available=true,reason=null;
 if(scope==='current'){
  period=c.current;
  if(!c.current_available){available=false;reason=c.current?'semester_not_current':'semester_dates_not_configured'}
 }else if(scope!=='all'){
  period=c.history.find(x=>key(x)===scope)||null;
  if(!period)throw C.err(400,'semester_not_registered');
 }
 const selection={available,reason,scope,period:period?
  {...period,effective_end:period.end>c.now?c.now:period.end}:null,
  options,read_only:true};
 if(!available)return selection;
 const from=period?.start||null,to=period?selection.period.effective_end:null;
 const inDate=(alias,col)=>from?' AND '+alias+'.'+col+' BETWEEN ? AND ?':'';
 const args=()=>from?[sid,from,to]:[sid];
 const scoreDay="COALESCE(bi.school_date,ma.school_date,aa.school_date,DATE(se.created_at))";
 const joins=" FROM score_entries se LEFT JOIN behavior_incidents bi ON bi.id=se.incident_id "+
  "LEFT JOIN merit_awards ma ON ma.score_entry_id=se.id "+
  "LEFT JOIN adjustment_awards aa ON aa.score_entry_id=se.id";
 const [dailyRows,periodRows,incidents,scoreRows,recent]=await Promise.all([
  D.rows(db,'SELECT d.status,COUNT(*) AS total FROM daily_attendance d WHERE d.student_id=?'+
   inDate('d','school_date')+' GROUP BY d.status',args()),
  D.rows(db,'SELECT COUNT(*) AS total FROM period_attendance p WHERE p.student_id=?'+
   inDate('p','school_date'),args()),
  D.rows(db,"SELECT COUNT(*) AS total,"+
   "SUM(CASE WHEN bi.source='truancy' THEN 1 ELSE 0 END) AS truancy,"+
   "SUM(CASE WHEN bi.points_applied=0 THEN 1 ELSE 0 END) AS warnings "+
   "FROM behavior_incidents bi WHERE bi.student_id=? AND bi.is_void=0"+
   inDate('bi','school_date'),args()),
  D.rows(db,'SELECT se.score_type,SUM(se.points) AS amount'+joins+
   ' WHERE se.student_id=? AND se.is_void=0'+(from?' AND '+scoreDay+' BETWEEN ? AND ?':'')+
   ' GROUP BY se.score_type',args()),
  D.rows(db,'SELECT d.school_date,d.status FROM daily_attendance d WHERE d.student_id=?'+
   inDate('d','school_date')+' ORDER BY d.school_date DESC LIMIT 5',args())
 ]);
 const daily={present:0,late:0,leave:0,absent:0,total:0};
 for(const row of dailyRows){const n=Math.max(0,Number(row.total)||0);
  daily.total+=n;if(Object.hasOwn(daily,row.status)&&row.status!=='total')daily[row.status]+=n}
 const totals={conduct:0,adjustment:0,merit:0};
 for(const row of scoreRows)if(Object.hasOwn(totals,row.score_type))
  totals[row.score_type]=Number(row.amount)||0;
 const n=v=>Math.max(0,Number(v)||0);
 return {...selection,daily,period_records:n(periodRows[0]?.total),
  incidents:{total:n(incidents[0]?.total),truancy:n(incidents[0]?.truancy),warnings:n(incidents[0]?.warnings)},
  scores:{behavior_deducted:totals.conduct,behavior_adjusted:totals.adjustment,
   behavior_remaining:Math.max(0,totals.conduct-totals.adjustment),good_total:totals.merit},
  recent:recent.map(x=>({school_date:day(x.school_date),status:x.status}))};
}
async function adminList(db,u){S.admin(u);const c=await catalog(db);
 return {current:c.current,history:c.history,today:c.now,read_only:true}}
async function adminSave(pool,u,body){
 S.admin(u);
 if(!body||Object.keys(body).length!==1||!Object.hasOwn(body,'history'))
  throw C.err(400,'invalid_semester_history');
 return D.tx(pool,async db=>{
  const c=await catalog(db);
  const list=validateHistory(body.history,c.current);
  // Future school years and terms are saved as plans in app_settings.
  // This does not switch the configured current term or alter student records.
  const wanted=new Map(list.map(x=>[key(x),x]));
  const existing=new Map(c.history.map(x=>[key(x),x]));
  for(const old of c.history)if(!wanted.has(key(old)))
   await db.execute('DELETE FROM app_settings WHERE setting_key=?',[settingKey(old)]);
  for(const record of list){
   const previous=existing.get(key(record));
   if(previous&&previous.start===record.start&&previous.end===record.end)continue;
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) '+
    'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',
    [settingKey(record),record.start+'|'+record.end]);
  }
  await D.log(db,u.id,'semester_history_saved','app_settings','semester_history');
  return {ok:true,history:list};
 });
}
async function archivePrevious(db,old,next){
 const oldYear=Number(old.academic_year),newYear=Number(next.academic_year);
 const oldSem=Number(old.semester),newSem=Number(next.semester);
 if(oldYear===newYear&&oldSem===newSem)return;
 if(!old.semester_start_date||!old.semester_end_date)return;
 const record=normalize({academic_year:oldYear,semester:oldSem,
  start:old.semester_start_date,end:old.semester_end_date});
 const c=await catalog(db);
 if(c.history.some(x=>key(x)===key(record)))return;
 validateHistory([...c.history,record],null);
 await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) '+
  'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[settingKey(record),record.start+'|'+record.end]);
}

async function adminActivate(pool,u,body){
 S.admin(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).length!==2||
    !Object.hasOwn(body,'academic_year')||!Object.hasOwn(body,'semester'))
  throw C.err(400,'invalid_semester_activation');
 const academic_year=Number(body.academic_year),semester=Number(body.semester);
 if(!Number.isSafeInteger(academic_year)||academic_year<2500||academic_year>2700||
    ![1,2].includes(semester))throw C.err(400,'invalid_semester_activation');
 return D.tx(pool,async db=>{
  // Coordinate switches with ordinary school-settings saves.
  const settingKeys=['school_academic_year','school_semester',
   'school_semester_start_date','school_semester_end_date'];
  await D.rows(db,'SELECT setting_key FROM app_settings WHERE setting_key IN ('+
   settingKeys.map(()=>'?').join(',')+') FOR UPDATE',settingKeys);
  const c=await catalog(db);
  const selected=c.history.find(item=>
   item.academic_year===academic_year&&item.semester===semester);
  if(!selected)throw C.err(404,'semester_not_registered');
  // Saving future plans is allowed; making an unstarted term current is not.
  if(selected.start>c.now)throw C.err(409,'semester_not_started');
  const remaining=c.history.filter(item=>key(item)!==key(selected));
  const previous=c.current;
  if(previous&&key(previous)!==key(selected))remaining.push(previous);
  validateHistory(remaining,selected);
  // Four current-semester settings and their history row switch atomically.
  // No attendance, scores, timetable, account or student data is modified.
  await db.execute('DELETE FROM app_settings WHERE setting_key=?',[settingKey(selected)]);
  if(previous&&key(previous)!==key(selected))
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) '+
    'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',
    [settingKey(previous),previous.start+'|'+previous.end]);
  for(const [name,value] of Object.entries({
   school_academic_year:selected.academic_year,
   school_semester:selected.semester,
   school_semester_start_date:selected.start,
   school_semester_end_date:selected.end
  })){
   await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?) '+
    'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)',[name,String(value)]);
  }
  await D.log(db,u.id,'semester_activated','app_settings',
   String(selected.academic_year)+'-'+String(selected.semester));
  return {ok:true,current:selected};
 });
}

module.exports={summary,catalog,adminList,adminSave,adminActivate,archivePrevious,validateHistory,parseHistory,HISTORY_PREFIX,settingKey};
