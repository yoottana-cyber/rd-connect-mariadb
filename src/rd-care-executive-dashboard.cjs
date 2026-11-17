'use strict';
// RD Care Executive Dashboard V1, read-only aggregate views.
// Explicit, revocable viewer capability stored in existing app_settings.
// NO new account role and NO schema changes: existing teacher/affairs rights
// remain unchanged. Viewers see ONLY schoolwide/grade/room aggregates, no
// student names, ID numbers, or personal cases.
const C=require('./core.cjs');
const D=require('./database.cjs');
const STAFF=new Set(['admin','teacher','affairs']);
const DAY=86400000;
const accessKey=id=>'rd_exec_view_'+C.id(id);

async function access(db,u){
 if(!u||!STAFF.has(u.role))return {allowed:false,admin:false};
 if(u.role==='admin')return {allowed:true,admin:true};
 const v=await D.one(db,'SELECT setting_value FROM app_settings WHERE setting_key=?',[accessKey(u.id)]);
 return {allowed:v?.setting_value==='1',admin:false};
}
async function authorize(db,u){
 const a=await access(db,u);
 if(!a.allowed)throw C.err(403,'executive_view_forbidden');
 return a;
}
function queryDate(query={}){
 const now=C.bkkNow().day;
 const date=C.ymd(query.date||now);
 const offset=(Date.parse(now+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/DAY;
 if(!Number.isInteger(offset)||offset<0||offset>366)
  throw C.err(400,'executive_date_out_of_range');
 const grade=Number(query.grade??0);
 if(!Number.isInteger(grade)||grade<0||grade>6)
  throw C.err(400,'invalid_executive_grade');
 return {date,grade};
}
function count(row,key){
 const n=Number(row?.[key]??0);
 if(!Number.isSafeInteger(n)||n<0)throw C.err(503,'invalid_executive_aggregate');
 return n;
}
function normalizeRoom(row){
 const enrolled=count(row,'enrolled'),checked=count(row,'checked');
 const present=count(row,'present'),late=count(row,'late'),
  absent=count(row,'absent'),leave=count(row,'leave_count');
 if(checked>enrolled||present+late+absent+leave!==checked)
  throw C.err(503,'invalid_executive_aggregate');
 return {id:Number(row.id),label:String(row.label||''),grade:Number(row.grade),
  enrolled,checked,unchecked:enrolled-checked,present,late,absent,leave,
  coverage_percent:enrolled?Math.round(checked/enrolled*10000)/100:null};
}
function aggregate(rows){
 const total={enrolled:0,checked:0,unchecked:0,present:0,late:0,absent:0,leave:0};
 for(const r of rows)for(const key of Object.keys(total))total[key]+=r[key];
 return {...total,coverage_percent:total.enrolled?
  Math.round(total.checked/total.enrolled*10000)/100:null};
}
function previousDay(date,n){
 return new Date(Date.parse(date+'T00:00:00Z')-DAY*n).toISOString().slice(0,10);
}
async function overview(db,u,query={}){
 await authorize(db,u);
 const f=queryDate(query);
 const sql=[
  'SELECT c.id,c.label,c.grade,',
  'COUNT(DISTINCT e.student_id) AS enrolled,',
  "COUNT(DISTINCT CASE WHEN d.status IN ('present','absent','leave','late') THEN e.student_id END) AS checked,",
  "COUNT(DISTINCT CASE WHEN d.status='present' THEN e.student_id END) AS present,",
  "COUNT(DISTINCT CASE WHEN d.status='late' THEN e.student_id END) AS late,",
  "COUNT(DISTINCT CASE WHEN d.status='absent' THEN e.student_id END) AS absent,",
  "COUNT(DISTINCT CASE WHEN d.status='leave' THEN e.student_id END) AS leave_count",
  'FROM classrooms c LEFT JOIN student_enrollments e',
  'ON e.classroom_id=c.id AND e.start_date<=? AND (e.end_date IS NULL OR e.end_date>?)',
  'AND e.id=(SELECT x.id FROM student_enrollments x',
  'WHERE x.student_id=e.student_id AND x.start_date<=?',
  'AND (x.end_date IS NULL OR x.end_date>?)',
  'ORDER BY x.start_date DESC,x.id DESC LIMIT 1)',
  'LEFT JOIN daily_attendance d ON d.student_id=e.student_id AND d.school_date=?',
  'WHERE c.active=1 AND (?=0 OR c.grade=?)',
  'GROUP BY c.id,c.label,c.grade ORDER BY c.grade,c.room,c.id'
 ].join(' ');
 const roomRows=await D.rows(db,sql,[f.date,f.date,f.date,f.date,f.date,f.grade,f.grade]);
 const rooms=roomRows.map(normalizeRoom);
 const overall=aggregate(rooms);
 const grades=[...new Set(rooms.map(r=>r.grade))].sort((a,b)=>a-b).map(g=>{
  const own=rooms.filter(r=>r.grade===g);
  return {grade:g,rooms:own.length,...aggregate(own)};
 });
 // Recent recorded statuses, explicitly NOT an enrollment-normalized
 // attendance rate. Do not treat unrecorded as absent.
 const from=previousDay(f.date,6);
 const trendSql=[
  'SELECT d.school_date,',
  "SUM(d.status='present') AS present,SUM(d.status='late') AS late,",
  "SUM(d.status='absent') AS absent,SUM(d.status='leave') AS leave_count",
  'FROM daily_attendance d',
  'WHERE d.school_date BETWEEN ? AND ?',
  'AND (?=0 OR EXISTS(SELECT 1 FROM student_enrollments e',
  'JOIN classrooms c ON c.id=e.classroom_id',
  'WHERE e.student_id=d.student_id AND e.start_date<=d.school_date',
  'AND (e.end_date IS NULL OR e.end_date>d.school_date)',
  'AND c.grade=? AND e.id=(SELECT x.id FROM student_enrollments x',
  'WHERE x.student_id=e.student_id AND x.start_date<=d.school_date',
  'AND (x.end_date IS NULL OR x.end_date>d.school_date)',
  'ORDER BY x.start_date DESC,x.id DESC LIMIT 1)))',
  'GROUP BY d.school_date ORDER BY d.school_date'
 ].join(' ');
 const trends=await D.rows(db,trendSql,[from,f.date,f.grade,f.grade]);
 const byDate=new Map(trends.map(r=>{
  const day=typeof r.school_date==='string'?r.school_date:
   new Date(r.school_date).toISOString().slice(0,10);
  const present=count(r,'present'),late=count(r,'late'),
   absent=count(r,'absent'),leave=count(r,'leave_count');
  return [day,{date:day,present,late,absent,leave,recorded:present+late+absent+leave}];
 }));
 const daily=Array.from({length:7},(_,i)=>{
  const date=previousDay(f.date,6-i);
  return byDate.get(date)||{date,present:0,late:0,absent:0,leave:0,recorded:0};
 });
 const incompleteRooms=rooms.filter(x=>x.unchecked>0)
  .sort((a,b)=>b.unchecked-a.unchecked||a.grade-b.grade||a.id-b.id)
  .slice(0,10).map(({id,label,grade,enrolled,checked,unchecked,coverage_percent})=>
   ({id,label,grade,enrolled,checked,unchecked,coverage_percent}));
 return {ok:true,read_only:true,school_date:f.date,grade:f.grade,
  roster_basis:'latest_student_enrollment_on_school_date',
  trend_basis:'recorded_daily_attendance_only_not_enrollment_rate',
  summary:overall,rooms_total:rooms.length,grades,
  incomplete_rooms:incompleteRooms,room_incomplete_total:rooms.filter(r=>r.unchecked>0).length,
  trend:daily,generated_at:new Date().toISOString()};
}
// Personnel position_code is an existing self-editable profile field.
// It is used only to suggest/sort leadership accounts in the Admin picker.
// Authorization always checks the separate, Admin-approved app_settings grant.
const POSITION_NAMES=Object.freeze({
 '1':'ผู้อำนวยการ','2':'รองผู้อำนวยการ',
 '4':'ปฏิบัติหน้าที่รองผู้อำนวยการ'
});
function viewerItem(row){
 const position_code=String(row.position_code||'');
 const source_role=String(row.source_role||'');
 const position_label=POSITION_NAMES[position_code]||'';
 return {id:Number(row.id),display_name:String(row.display_name),
  username:String(row.username),role:row.role,
  position_code,position_label,source_role,
  suggested:Boolean(position_label||source_role==='5'),
  allowed:Number(row.executive_access)===1};
}
async function viewers(db,u){
 if(u?.role!=='admin')throw C.err(403,'forbidden');
 const basic=[
  'SELECT a.id,a.username,a.display_name,a.role,',
  "IF(s.setting_value='1',1,0) AS executive_access",
  'FROM accounts a LEFT JOIN app_settings s',
  "ON s.setting_key=CONCAT('rd_exec_view_',a.id)",
  "WHERE a.active=1 AND a.role IN ('teacher','affairs')",
  'ORDER BY a.display_name,a.id LIMIT 500'
 ].join(' ');
 let list;
 try{
  // Account-linked records only. Imported profiles without accounts
  // cannot be granted access and must never appear as login candidates.
  list=await D.rows(db,[
   'SELECT a.id,a.username,a.display_name,a.role,',
   'p.position_code,p.source_role,',
   "IF(s.setting_value='1',1,0) AS executive_access",
   'FROM accounts a LEFT JOIN personnel_profiles p ON p.account_id=a.id',
   'LEFT JOIN app_settings s',
   "ON s.setting_key=CONCAT('rd_exec_view_',a.id)",
   "WHERE a.active=1 AND a.role IN ('teacher','affairs')",
   "ORDER BY CASE WHEN p.position_code IN ('1','2','4') OR p.source_role='5' THEN 0 ELSE 1 END,",
   'a.display_name,a.id LIMIT 500'
  ].join(' '));
 }catch(error){
  if(error?.code!=='ER_NO_SUCH_TABLE')throw error;
  // Sites that have not installed optional personnel profiles still work.
  list=await D.rows(db,basic);
 }
 return {ok:true,items:list.map(viewerItem),metadata_source:'personnel_profiles',
  selection_requires_admin_grant:true};
}
async function grant(db,u,body){
 if(u?.role!=='admin')throw C.err(403,'forbidden');
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).some(x=>!['account_id','enabled'].includes(x))||
  typeof body.enabled!=='boolean')throw C.err(400,'invalid_executive_grant');
 const id=C.id(body.account_id);
 const account=await D.one(db,
  "SELECT id,role,active FROM accounts WHERE id=? AND active=1 AND role IN ('teacher','affairs')",[id]);
 if(!account)throw C.err(404,'executive_account_not_found');
 const key=accessKey(id);
 await db.beginTransaction();
 try{
  if(body.enabled){
   await db.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES(?,'1') ON DUPLICATE KEY UPDATE setting_value='1'",[key]);
  }else await db.execute('DELETE FROM app_settings WHERE setting_key=?',[key]);
  await db.execute(
   'INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES(?,?,?,?)',
   [C.id(u.id),body.enabled?'executive_view_granted':'executive_view_revoked','accounts',String(id)]);
  await db.commit();
 }catch(e){await db.rollback();throw e}
 return {ok:true,account_id:Number(id),enabled:body.enabled};
}
module.exports={access,authorize,overview,queryDate,normalizeRoom,aggregate,viewerItem,viewers,grant};
