'use strict';
// School settings backed by existing app_settings, with admin-only transactions.
// Audit records actor and timestamp. The existing 21-table schema does not
// store old/new value pairs; the UI must not claim that it does.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const KEYS=Object.freeze([
 'school_name','academic_year','semester','semester_start_date','semester_end_date',
 'school_start_time','late_cutoff_time','first_period_start_time',
 'period_duration_minutes','lunch_after_period','lunch_break_minutes',
 'between_period_break_minutes'
]);
function defaults(){
 const year=Number(C.bkkNow().day.slice(0,4))+543;
 return {school_name:'โรงเรียนรัษฎา',academic_year:year,semester:1,
  semester_start_date:null,semester_end_date:null,school_start_time:'08:00',
  late_cutoff_time:'08:00',first_period_start_time:'08:30',
  period_duration_minutes:50,lunch_after_period:0,lunch_break_minutes:0,
  between_period_break_minutes:0};
}
const numbers=new Set(['academic_year','semester','period_duration_minutes',
 'lunch_after_period','lunch_break_minutes','between_period_break_minutes']);
const isTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function validate(raw){
 if(!raw||Array.isArray(raw)||typeof raw!=='object'||
  Object.keys(raw).length!==KEYS.length||Object.keys(raw).some(x=>!KEYS.includes(x)))
  throw C.err(400,'invalid_school_settings');
 const data={};
 for(const k of KEYS)data[k]=raw[k];
 if(typeof data.school_name!=='string'||data.school_name.trim().length<2||
  data.school_name.trim().length>100||/[\x00-\x1f<>]/.test(data.school_name))
  throw C.err(400,'invalid_school_name');
 data.school_name=data.school_name.trim();
 function integer(k,min,max){
  const v=data[k];
  if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)
   throw C.err(400,'invalid_school_setting_'+k);
 }
 integer('academic_year',2500,2700);
 integer('semester',1,2);
 if(![40,45,50].includes(data.period_duration_minutes))
  throw C.err(400,'invalid_period_duration');
 integer('lunch_after_period',0,9);
 integer('lunch_break_minutes',0,180);
 integer('between_period_break_minutes',0,30);
 if(data.lunch_after_period===0?data.lunch_break_minutes!==0:
   data.lunch_break_minutes<15)throw C.err(400,'invalid_school_lunch');
 for(const k of ['school_start_time','late_cutoff_time','first_period_start_time'])
  if(!isTime(data[k]))throw C.err(400,'invalid_school_time');
 if(data.late_cutoff_time<data.school_start_time)
  throw C.err(400,'late_cutoff_before_school_start');
 for(const k of ['semester_start_date','semester_end_date']){
  if(data[k]==='')data[k]=null;
  if(data[k]!==null)data[k]=C.ymd(data[k]);
 }
 if(Boolean(data.semester_start_date)!==Boolean(data.semester_end_date)||
    (data.semester_end_date&&data.semester_start_date>data.semester_end_date)||
    (data.semester_end_date&&require('./rd-care-portal-term-scores.cjs').daysBetween(
     data.semester_start_date,data.semester_end_date)>366))
  throw C.err(400,'invalid_semester_date_range');
 const [hours,minutes]=data.first_period_start_time.split(':').map(Number);
 const breaks=data.lunch_after_period>0?data.lunch_break_minutes:0;
 const recess=(9-(data.lunch_after_period?1:0))*data.between_period_break_minutes;
 if((hours*60+minutes)+10*data.period_duration_minutes+breaks+recess>1440)
  throw C.err(400,'school_period_exceeds_day');
 return data;
}
async function persisted(db,lock=false){
 const sql='SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN ('+
  KEYS.map(()=>'?').join(',')+')'+(lock?' FOR UPDATE':'');
 const rows=await D.rows(db,sql,KEYS.map(k=>'school_'+k));
 return Object.fromEntries(rows.map(r=>[r.setting_key.slice(7),String(r.setting_value)]));
}
function restore(values){
 const data=defaults();
 for(const k of KEYS){
  if(Object.hasOwn(values,k)){
   data[k]=numbers.has(k)?Number(values[k]):values[k];
   if((k==='semester_start_date'||k==='semester_end_date')&&data[k]==='')data[k]=null;
  }
 }
 return data;
}
async function read(db,u){
 S.admin(u);
 const [values,history]=await Promise.all([
  persisted(db),
  D.rows(db,[
   'SELECT l.created_at,COALESCE(a.display_name,?) AS actor_name',
   'FROM audit_logs l LEFT JOIN accounts a ON a.id=l.actor_id',
   "WHERE l.action='school_settings_saved' AND l.entity_type='app_settings'",
   'ORDER BY l.id DESC LIMIT 50'
  ].join(' '),['ผู้ดูแลระบบ'])
 ]);
 return {settings:restore(values),history:history.map(x=>({...x,
  // No fabricated snapshots: this schema records who/when only.
  previous:null,next:null})),history_details_available:false};
}
async function save(pool,u,body){
 S.admin(u);
 const data=validate(body);
 return D.tx(pool,async db=>{
  const old=restore(await persisted(db,true));
  const changed=KEYS.filter(k=>String(old[k]??'')!==String(data[k]??''));
  // Archive the outgoing term's confirmed dates before changing current settings.
  await require('./rd-care-semester-overview.cjs').archivePrevious(db,old,data);
  for(const key of changed){
   const value=data[key]??'';
   await db.execute([
    'INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',
    'ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)'
   ].join(' '),['school_'+key,String(value)]);
  }
  // Reject a new current semester that overlaps an archived semester.
  // Run inside the same transaction so an invalid change rolls back atomically.
  if(changed.some(k=>['academic_year','semester','semester_start_date','semester_end_date'].includes(k))){
   const Semesters=require('./rd-care-semester-overview.cjs');
   const currentCatalog=await Semesters.catalog(db);
   Semesters.validateHistory(currentCatalog.history,currentCatalog.current);
  }
  if(changed.length)await D.log(db,u.id,'school_settings_saved','app_settings','school');
  return {ok:true,unchanged:changed.length===0,changed_fields:changed};
 });
}
async function lateCutoff(db){
 const record=await D.one(db,"SELECT setting_value FROM app_settings WHERE setting_key='school_late_cutoff_time'");
 const value=record?.setting_value;
 return isTime(value)?value:'08:00';
}
module.exports={KEYS,defaults,validate,restore,read,save,lateCutoff};
