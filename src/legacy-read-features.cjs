'use strict';
// Authenticated read-only adapters for exact original RD CONNECT UI on MariaDB.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),O=require('./operations.cjs');
const LegacyScore=require('./legacy-score-bulk.cjs');
const LegacyAdjust=require('./legacy-adjustment-lab.cjs');
const staff=u=>{S.staff(u);return u};
function validSearch(v){
 const query=String(v||'').trim();
 if(query.length<2||query.length>60)throw C.err(400,'search_requires_2_to_60_characters');
 return query;
}
async function searchStudents(db,u,value){
 staff(u);
 const term=validSearch(value);
 // Staff schoolwide student lookup is available for conduct, merit and
 // adjustment; edit and attendance privileges remain independently gated.
 const args=['%'+term+'%','%'+term+'%'];
 const sql='SELECT s.id,s.student_no,s.full_name,s.roll_no,s.classroom_id,c.label AS classroom_label,c.grade '+
 'FROM students s JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 '+
 'WHERE s.active=1 AND (s.student_no LIKE ? OR s.full_name LIKE ?) '+
 'ORDER BY c.grade,c.room,s.roll_no,s.id LIMIT 60';
 return {items:await D.rows(db,sql,args)};
}
async function monitoringSummary(db,u){
 staff(u);
 // Staff-only schoolwide read; no credentials, guardian links or free-text incidents.
 const sql='SELECT s.id AS student_id,s.student_no,s.full_name,s.classroom_id,c.label AS classroom_label,c.grade,'+
 'COALESCE(x.good_total,0) AS good_total,COALESCE(x.behavior_deducted,0) AS behavior_deducted,'+
 'COALESCE(x.behavior_adjusted,0) AS behavior_adjusted,'+
 'GREATEST(0,COALESCE(x.behavior_deducted,0)-COALESCE(x.behavior_adjusted,0)) AS behavior_remaining,'+
 'COALESCE(n.events,0) AS events FROM students s '+
 'JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 LEFT JOIN ('+
 "SELECT student_id,SUM(CASE WHEN score_type='merit' THEN points ELSE 0 END) AS good_total,"+
 "SUM(CASE WHEN score_type='conduct' THEN points ELSE 0 END) AS behavior_deducted,"+
 "SUM(CASE WHEN score_type='adjustment' THEN points ELSE 0 END) AS behavior_adjusted "+
 'FROM score_entries WHERE is_void=0 GROUP BY student_id) x ON x.student_id=s.id '+
 'LEFT JOIN (SELECT student_id,COUNT(*) AS events FROM behavior_incidents WHERE is_void=0 GROUP BY student_id) n ON n.student_id=s.id '+
 'WHERE s.active=1 ORDER BY c.grade,c.room,s.roll_no,s.id';
 const items=await D.rows(db,sql);
 const annotated=items.map(x=>({...x,
  good_total:Number(x.good_total),behavior_deducted:Number(x.behavior_deducted),
  behavior_adjusted:Number(x.behavior_adjusted),behavior_remaining:Number(x.behavior_remaining),
  events:Number(x.events),
  // Corrections of truancy can invalidate a prior adjustment balance.
  // Surface such history to staff, without silently rewriting any scores.
  score_integrity_issue:Number(x.behavior_adjusted)>Number(x.behavior_deducted)}));
 return {items:annotated,score_integrity_alerts:annotated.filter(x=>x.score_integrity_issue).length,
  date:C.bkkNow().day,read_only:true};
}
async function legacyAdminUsers(db,u){
 S.admin(u);
 // The personnel work level is a descriptive classification, NOT the login
 // permission. The old listing exposed only accounts.role, causing a principal
 // with source_role=5 to appear incorrectly as a teacher.
 const base="SELECT id,username,display_name,role,active FROM accounts WHERE role IN ('admin','teacher','affairs') ORDER BY role,display_name,id LIMIT 500";
 let items;
 try{
  items=await D.rows(db,`SELECT a.id,a.username,a.display_name,a.role,a.active,
   COALESCE(p.source_role,q.source_role) AS work_level,
   COALESCE(p.position_code,q.position_code) AS position_code
   FROM accounts a LEFT JOIN personnel_profiles p ON p.account_id=a.id
   LEFT JOIN personnel_profiles q ON q.username=a.username AND q.account_id IS NULL
   WHERE a.role IN ('admin','teacher','affairs')
   ORDER BY a.role,a.display_name,a.id LIMIT 500`);
 }catch(error){
  // Personnel metadata is optional on older/partially migrated installs.
  // Keep the protected Admin account roster usable on schema mismatch;
  // never mask connectivity/permission failures or change any account role.
  if(!['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR'].includes(error?.code))
   throw error;
  console.warn('RD_CARE_ADMIN_ROSTER_METADATA_FALLBACK',String(error.code));
  items=await D.rows(db,base);
 }
 return {items:items.map(x=>({
  id:Number(x.id),username:x.username,display_name:x.display_name,
  role:x.role==='affairs'?'staff':x.role,
  active:x.active,student_affairs:x.role==='affairs'?1:0,
  work_level:['0','3','4','5'].includes(String(x.work_level??''))?String(x.work_level):null,
  position_code:x.position_code==null?null:String(x.position_code)
 }))};
}
async function legacyAdminRoomStudents(db,u,room){
 S.admin(u);
 const id=C.id(room);
 const list=await D.rows(db,'SELECT id,student_no,full_name,classroom_id,roll_no,active FROM students WHERE classroom_id=? ORDER BY roll_no,student_no,id LIMIT 200',[id]);
 return {items:list.map(x=>({...x,active:Number(x.active)})),read_only:false};
}
async function adminStudentSearch(db,u,value){
 S.admin(u);
 const term=validSearch(value);
 const rows=await D.rows(db,
  `SELECT s.id,s.student_no,s.full_name,s.roll_no,s.classroom_id,
   s.active,c.label AS classroom_label
   FROM students s JOIN classrooms c ON c.id=s.classroom_id
   WHERE s.student_no LIKE ? OR s.full_name LIKE ?
   ORDER BY CASE WHEN s.student_no=? THEN 0 ELSE 1 END,
     c.grade,c.room,s.roll_no,s.id LIMIT 20`,
  ['%'+term+'%','%'+term+'%',term]);
 return {items:rows.map(row=>({...row,active:Number(row.active)}))};
}
function offset(v){
 const n=v==null||v===''?0:Number(v);
 if(!Number.isSafeInteger(n)||n<0||n>100000)throw C.err(400,'invalid_offset');
 return n;
}
// Minimal, schema-stable read fallback for installations with different
// optional merit/adjustment metadata. No writes, no score recalculation.
function scoreHistorySqlCode(error){
 const code=String(error?.code||'');
 return /^ER_[A-Z0-9_]{1,64}$/.test(code)?code:'sql_error';
}
function isScoreHistorySqlFailure(error){
 return /^ER_[A-Z0-9_]+$/.test(String(error?.code||''))||
   typeof error?.sqlState==='string';
}
async function basicScoreHistory(db,studentId,skip){
 // The limit is a validated integer produced by offset(). We fetch both
 // streams up to the requested window and merge chronologically in JS.
 // These two core tables are already used by the live score summary.
 const limit=skip+41;
 const scoreRows=await D.rows(db,
  `SELECT id,score_type,points,reason,created_at,actor_id,incident_id
    FROM score_entries WHERE student_id=? AND is_void=0
    ORDER BY created_at DESC,id DESC LIMIT ${limit}`,[studentId]);
 let warningRows=[];
 try{
  warningRows=await D.rows(db,
   `SELECT id,reason,created_at,recorded_by,warning_number,source,school_date
     FROM behavior_incidents
     WHERE student_id=? AND is_void=0 AND points_applied=0
     ORDER BY created_at DESC,id DESC LIMIT ${limit}`,[studentId]);
 }catch(e){
  if(!isScoreHistorySqlFailure(e))throw e;
  console.warn('RD_SCORE_HISTORY_WARNING_FALLBACK',scoreHistorySqlCode(e));
 }
 const events=[
  ...scoreRows.map(r=>({
   ...r,id:String(r.id),warning_number:0,source:null,
   affairs_category:null,action_name:r.reason,
   teacher_name:'',record_date:r.created_at,warning_only:0
  })),
  ...warningRows.map(r=>({
   id:'warning-'+r.id,score_type:'conduct',points:0,reason:r.reason,
   created_at:r.created_at,actor_id:r.recorded_by,warning_number:r.warning_number,
   source:r.source,affairs_category:null,action_name:r.reason,
   teacher_name:'',record_date:r.school_date,warning_only:1
  }))
 ];
 events.sort((a,b)=>{
  const ta=Number(new Date(a.created_at))||0,tb=Number(new Date(b.created_at))||0;
  if(ta!==tb)return tb-ta;
  const na=Number(String(a.id).replace(/^warning-/,''))||0;
  const nb=Number(String(b.id).replace(/^warning-/,''))||0;
  return nb-na;
 });
 return events.slice(skip,skip+41);
}
async function scoreHistory(db,u,studentId,start=0){
 staff(u);
 const sid=C.id(studentId),skip=offset(start);
 const student=await D.one(db,'SELECT id FROM students WHERE id=? AND active=1',[sid]);
 if(!student)throw C.err(404,'student_not_found');
 // Optional merit_awards is guarded by the complete 003 migration. For old
 // databases, never refer to a table that does not exist.
 let merit=false,adjustment=false;
 try{
  merit=await LegacyScore.extensionReady(db);
  // Optional 004 may be absent or have a different older layout.
  adjustment=merit&&await LegacyAdjust.ready(db);
 }catch(e){
  if(!isScoreHistorySqlFailure(e))throw e;
  console.warn('RD_SCORE_HISTORY_METADATA_FALLBACK',scoreHistorySqlCode(e));
 }
 const meritJoin=merit?
  'LEFT JOIN merit_awards m ON m.score_entry_id=x.id LEFT JOIN merit_rules mr ON mr.id=m.merit_rule_id':
  '';
 const adjustmentJoin=adjustment?
  'LEFT JOIN adjustment_awards aw ON aw.score_entry_id=x.id LEFT JOIN adjustment_rules ar ON ar.id=aw.adjustment_rule_id':
  '';
 const eventDate=adjustment?'COALESCE(aw.school_date,m.school_date,b.school_date,DATE(x.created_at))':
  merit?'COALESCE(m.school_date,b.school_date,DATE(x.created_at))':
  'COALESCE(b.school_date,DATE(x.created_at))';
 const action=adjustment?'COALESCE(ar.title,mr.title,c.title)':
  merit?'COALESCE(mr.title,c.title)':'c.title';
 // Warning-only incidents (0 point) have NO score_entry row. Include them
 // exactly once alongside score rows so teachers see warnings 1/2, not just
 // deductions. They remain read-only in this compatibility UI.
 const historySql=
  'SELECT h.* FROM ('+
  'SELECT CAST(x.id AS CHAR) AS id,x.score_type,x.points,x.reason,x.created_at,x.actor_id,'+
  'b.warning_number,b.source,c.category AS affairs_category,'+action+' AS action_name,'+
  'a.display_name AS teacher_name,'+eventDate+' AS record_date,0 AS warning_only '+
  'FROM score_entries x '+
  'LEFT JOIN behavior_incidents b ON b.id=x.incident_id '+
  'LEFT JOIN conduct_rules c ON c.id=b.rule_id '+
  'LEFT JOIN accounts a ON a.id=x.actor_id '+meritJoin+' '+adjustmentJoin+' '+
  'WHERE x.student_id=? AND x.is_void=0 '+
  'UNION ALL '+
  "SELECT CONCAT('warning-',b.id) AS id,'conduct' AS score_type,0 AS points,"+
  'b.reason,b.created_at,b.recorded_by AS actor_id,b.warning_number,b.source,'+
  'c.category AS affairs_category,c.title AS action_name,a.display_name AS teacher_name,'+
  'b.school_date AS record_date,1 AS warning_only '+
  'FROM behavior_incidents b '+
  'LEFT JOIN conduct_rules c ON c.id=b.rule_id '+
  'LEFT JOIN accounts a ON a.id=b.recorded_by '+
  'WHERE b.student_id=? AND b.points_applied=0 AND b.is_void=0'+
  ') h ORDER BY h.created_at DESC,h.id DESC LIMIT 41 OFFSET ?';
 let items,summary,historyDetailsPartial=false;
 try{
  [items,summary]=await Promise.all([
   D.rows(db,historySql,[sid,sid,skip]),
   D.rows(db,"SELECT score_type,SUM(points) AS points FROM score_entries WHERE student_id=? AND is_void=0 GROUP BY score_type",[sid])
  ]);
 }catch(e){
  if(!isScoreHistorySqlFailure(e))throw e;
  // Keep core student score history accessible when complex optional joins
  // or UNION metadata fail on a different installed MariaDB schema.
  console.warn('RD_SCORE_HISTORY_DETAIL_FALLBACK',scoreHistorySqlCode(e));
  historyDetailsPartial=true;
  items=await basicScoreHistory(db,sid,skip);
  summary=await D.rows(db,
   "SELECT score_type,SUM(points) AS points FROM score_entries WHERE student_id=? AND is_void=0 GROUP BY score_type",[sid]);
 }
 const totals=Object.fromEntries(summary.map(r=>[r.score_type,Number(r.points)||0]));
 // Never silently present an over-adjusted or malformed ledger as a healthy
 // zero balance. Preserve existing numeric response fields for old clients,
 // but expose a verified warning to the RD Care score history UI.
 const scoreIntegrityIssue=summary.some(r=>r.points==null||r.points===''||
   !Number.isSafeInteger(Number(r.points))||Number(r.points)<0)||
   (totals.adjustment||0)>(totals.conduct||0);
 return {student_id:Number(sid),
  items:items.slice(0,40).map(x=>({
   ...x,score_type:x.score_type==='merit'?'good':x.score_type,
   // Conduct scores are stored as positive deductions in MariaDB. Display
   // individual deductions as negative values; do not alter ledger totals.
   points:x.score_type==='conduct'&&Number(x.points)>0?-Math.abs(Number(x.points)):Number(x.points)||0,
   warning_no:Number(x.warning_number)||0,
   // Warning-only and automated records are never cancelled from score history.
   // The minimal fallback does not prove the source for conduct entries.
   can_delete:/^[1-9][0-9]*$/.test(String(x.id))&&
    (u.role==='admin'||String(x.actor_id)===String(u.id))&&
    (x.score_type!=='conduct'||(!scoreIntegrityIssue&&x.source==='manual'))?1:0
  })),has_more:items.length>40,next_offset:items.length>40?skip+40:0,
  good_total:totals.merit||0,behavior_deducted:totals.conduct||0,
  behavior_adjusted:totals.adjustment||0,
  behavior_remaining:Math.max(0,(totals.conduct||0)-(totals.adjustment||0)),
  score_integrity_issue:scoreIntegrityIssue,
  history_details_partial:historyDetailsPartial,
  read_only:!items.some(x=>/^[1-9][0-9]*$/.test(String(x.id))&&
   (u.role==='admin'||String(x.actor_id)===String(u.id))&&
   (x.score_type!=='conduct'||(!scoreIntegrityIssue&&x.source==='manual')))};
}
module.exports={validSearch,searchStudents,monitoringSummary,scoreHistory,legacyAdminUsers,legacyAdminRoomStudents,adminStudentSearch};
