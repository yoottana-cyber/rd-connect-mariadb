'use strict';
// RD Care Executive Dashboard V2. Read-only school aggregates.
// Access uses the Admin-controlled personnel fields, NEVER a client-provided
// role label or a self-edited position. Old manual app_settings grants ignored.
const C=require('./core.cjs');
const D=require('./database.cjs');
const Duty=require('./rd-care-personnel-duty-policy.cjs');
const STAFF=new Set(['admin','teacher','affairs']);
const DAY=86400000;
async function access(db,u){
 if(!u||!STAFF.has(u.role))return {allowed:false,admin:false};
 if(u.role==='admin')return {allowed:true,admin:true,source:'system_admin'};
 // Only records explicitly linked to the authenticated account count.
 // An orphan/imported record matching a username MUST NOT grant access.
 let p=null;
 try{
  p=await D.one(db,
   'SELECT source_role,position_code FROM personnel_profiles WHERE account_id=? LIMIT 1',
   [C.id(u.id)]);
 }catch(error){
  if(error?.code!=='ER_NO_SUCH_TABLE')throw error;
 }
 return {allowed:Duty.executive(p?.source_role,p?.position_code),
  admin:false,source:'admin_set_personnel_duty'};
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
// Directors are identified by BOTH Admin-controlled personnel fields.
const POSITION_NAMES=Duty.EXECUTIVE_POSITIONS;
function viewerItem(row){
 const position_code=String(row.position_code||'');
 const source_role=String(row.source_role||'');
 const position_label=POSITION_NAMES[position_code]||'';
 const allowed=Duty.executive(source_role,position_code);
 return {id:Number(row.id),display_name:String(row.display_name||''),
  username:String(row.username||''),role:row.role,
  position_code,position_label,source_role,
  suggested:source_role==='5'||Boolean(position_label),
  allowed};
}
async function viewers(db,u){
 if(u?.role!=='admin')throw C.err(403,'forbidden');
 let list=[];
 try{
  list=await D.rows(db,[
   'SELECT a.id,a.username,a.display_name,a.role,',
   'p.position_code,p.source_role',
   'FROM accounts a LEFT JOIN personnel_profiles p ON p.account_id=a.id',
   "WHERE a.active=1 AND a.role IN ('teacher','affairs')",
   "ORDER BY CASE WHEN p.source_role='5' THEN 0 ELSE 1 END,",
   'a.display_name,a.id LIMIT 500'
  ].join(' '));
 }catch(error){
  if(error?.code!=='ER_NO_SUCH_TABLE')throw error;
 }
 return {ok:true,items:list.map(viewerItem),metadata_source:'personnel_profiles',
  selection_requires_admin_grant:false,
  permissions_basis:'work_level_5_and_director_or_deputy_primary_duty'};
}
async function grant(db,u){
 if(u?.role!=='admin')throw C.err(403,'forbidden');
 // Removed deliberately: an old button or stale client cannot override
 // current personnel duties or re-grant access to a former principal.
 throw C.err(410,'executive_grant_replaced_by_personnel_duty');
}
module.exports={access,authorize,overview,queryDate,normalizeRoom,aggregate,viewerItem,viewers,grant};
