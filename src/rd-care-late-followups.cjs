'use strict';
// Student late followups are supportive, NOT disciplinary cases.
// The two private tables are created only after a deliberate admin action.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Report=require('./rd-care-late-statistics.cjs');
const TABLES=['late_followup_cases','late_followup_events'];
const STATES=new Set(['open','monitoring','resolved']);
const CATEGORIES=new Set(['unknown','travel','family','health','schedule','other']);
const EVENT_TYPES=new Set(['conversation','guardian_contact','support','observation','outcome']);
const CREATE_CASES=`CREATE TABLE late_followup_cases (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 state ENUM('open','monitoring','resolved') NOT NULL DEFAULT 'open',
 reason_category ENUM('travel','family','health','schedule','other','unknown') NOT NULL DEFAULT 'unknown',
 summary TEXT NOT NULL, plan TEXT NULL, assigned_to BIGINT UNSIGNED NULL,
 next_check_date DATE NULL, version INT UNSIGNED NOT NULL DEFAULT 1,
 created_by BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_late_followup_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_late_followup_assignee FOREIGN KEY(assigned_to) REFERENCES accounts(id) ON DELETE SET NULL,
 CONSTRAINT fk_late_followup_author FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE SET NULL,
 UNIQUE KEY uq_late_followup_term(student_id,academic_year,semester),
 INDEX ix_late_followup_state(state,next_check_date),
 INDEX ix_late_followup_assignee(assigned_to,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
const CREATE_EVENTS=`CREATE TABLE late_followup_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 case_id BIGINT UNSIGNED NOT NULL,
 event_type ENUM('created','updated','conversation','guardian_contact','support','observation','outcome') NOT NULL,
 previous_state ENUM('open','monitoring','resolved') NULL,
 new_state ENUM('open','monitoring','resolved') NULL,
 note TEXT NOT NULL, actor_id BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_late_followup_event_case FOREIGN KEY(case_id) REFERENCES late_followup_cases(id) ON DELETE RESTRICT,
 CONSTRAINT fk_late_followup_event_actor FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE SET NULL,
 INDEX ix_late_followup_events_case(case_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
function staff(u){S.deny(['admin','affairs','teacher'],u)}
function manager(u){S.deny(['admin','affairs'],u)}
function text(value,max,{optional=false}={}){
 if(optional&&(value==null||value===''))return '';
 if(typeof value!=='string'||!value.trim()||value.length>max||
  /[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))
  throw C.err(400,'invalid_late_followup_text');
 return value.trim();
}
function nextDate(value){
 if(value==null||value==='')return null;
 const day=C.ymd(value),now=C.bkkNow().day;
 if((Date.parse(day+'T00:00:00Z')-Date.parse(now+'T00:00:00Z'))/86400000>365)
  throw C.err(400,'invalid_late_followup_date');
 return day;
}
function category(value){if(!CATEGORIES.has(value))throw C.err(400,'invalid_late_followup_category');return value}
function state(value){if(!STATES.has(value))throw C.err(400,'invalid_late_followup_state');return value}
function idOrNull(value){return value==null||value===''?null:C.id(value)}
function yearTerm(year,semester){
 const y=Number(year),term=Number(semester);
 if(!Number.isInteger(y)||y<2500||y>2700||![1,2].includes(term))
  throw C.err(400,'invalid_late_followup_term');
 return {academic_year:y,semester:term};
}
async function schemaStatus(db){
 const rows=await D.rows(db,`SELECT table_name FROM information_schema.tables
  WHERE table_schema=DATABASE() AND table_name IN (?,?)`,TABLES);
 const names=new Set(rows.map(x=>String(x.table_name).toLowerCase()));
 if(names.size===0)return {installed:false,setup_required:true,reason:'missing'};
 if(TABLES.some(x=>!names.has(x)))return {installed:false,setup_required:true,reason:'partial'};
 const cols=await D.rows(db,`SELECT table_name,column_name FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name IN (?,?)`,TABLES);
 const found=new Set(cols.map(x=>x.table_name+'.'+x.column_name));
 const required=[
  'late_followup_cases.id','late_followup_cases.student_id','late_followup_cases.academic_year',
  'late_followup_cases.semester','late_followup_cases.state','late_followup_cases.reason_category',
  'late_followup_cases.summary','late_followup_cases.plan','late_followup_cases.assigned_to',
  'late_followup_cases.next_check_date','late_followup_cases.version',
  'late_followup_events.id','late_followup_events.case_id','late_followup_events.event_type',
  'late_followup_events.note','late_followup_events.actor_id'];
 if(required.some(x=>!found.has(x)))
  return {installed:false,setup_required:true,reason:'mismatch'};
 return {installed:true,setup_required:false};
}
async function requireReady(db){
 const status=await schemaStatus(db);
 if(!status.installed)throw C.err(503,'late_followup_schema_'+status.reason);
}
async function install(pool,u){
 S.admin(u);
 const status=await schemaStatus(pool);
 if(status.installed)return {ok:true,already_installed:true};
 if(status.reason!=='missing')throw C.err(409,'late_followup_schema_incomplete');
 // Explicit admin setup only; never create tables during a GET or on startup.
 // No existing tables are dropped or altered. MariaDB DDL auto-commits.
 try{
  await pool.query(CREATE_CASES);
  await pool.query(CREATE_EVENTS);
  await requireReady(pool);
 }catch(error){
  if(['ER_TABLEACCESS_DENIED_ERROR','ER_DBACCESS_DENIED_ERROR',
      'ER_SPECIFIC_ACCESS_DENIED_ERROR','ER_ACCESS_DENIED_ERROR'].includes(error.code))
   throw C.err(503,'late_followup_setup_privilege_required');
  throw C.err(503,'late_followup_setup_incomplete');
 }
 await D.log(pool,u.id,'late_followup_schema_installed','late_followup_cases','setup');
 return {ok:true,installed:true};
}
async function allowed(db,u,studentId){
 staff(u);
 if(['admin','affairs'].includes(u.role))return true;
 const student=C.id(studentId);
 const row=await D.one(db,`SELECT s.id FROM students s
  JOIN classroom_advisors ca ON ca.classroom_id=s.classroom_id AND ca.teacher_id=?
  WHERE s.id=? AND s.active=1 LIMIT 1`,[C.id(u.id),student]);
 return !!row;
}
async function assigneeAllowed(db,studentId,assignee){
 if(assignee==null)return true;
 const row=await D.one(db,`SELECT ca.teacher_id FROM students s
  JOIN classroom_advisors ca ON ca.classroom_id=s.classroom_id
  JOIN accounts a ON a.id=ca.teacher_id AND a.active=1
    AND a.role IN ('teacher','affairs')
  WHERE s.id=? AND ca.teacher_id=? LIMIT 1`,[studentId,assignee]);
 return !!row;
}
async function list(db,u,query={}){
 staff(u);
 if(!query||typeof query!=='object'||Array.isArray(query))
  throw C.err(400,'invalid_late_followup_request');
 const readiness=await schemaStatus(db);
 if(!readiness.installed)return {ok:true,...readiness,items:[],term_options:[]};
 const now=C.bkkNow().day;
 const available=await Report.selection(db,{term:query.term||undefined,min_late:query.min_late||3},now);
 const selected=available.term_options.find(x=>x.value===available.term);
 const term=available.term==='current'?
  await require('./rd-care-semester-overview.cjs').catalog(db).then(x=>x.current):
  /^\d{4}-[12]$/.test(available.term)?{
   academic_year:Number(available.term.slice(0,4)),
   semester:Number(available.term.slice(-1))}:null;
 if(!selected||!term)return {ok:true,installed:true,items:[],term_options:available.term_options,
  term:'',requires_term:true,min_late:available.min_late};
 const yearTermKey=yearTerm(term.academic_year,term.semester);
 const search=String(query.q||'').trim();
 if(search.length>80)throw C.err(400,'invalid_late_followup_request');
 const room=query.classroom_id?C.id(query.classroom_id):null;
 const due=String(query.due||'all');
 if(!['all','overdue','today','next7','unscheduled'].includes(due))
  throw C.err(400,'invalid_late_followup_due');
 const next7=new Date(Date.parse(now+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
 const offset=Number(query.offset||0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000)
  throw C.err(400,'invalid_late_followup_page');
 const args=[yearTermKey.academic_year,yearTermKey.semester,selected.from,selected.to];
 let where=" WHERE s.active=1";
 if(u.role==='teacher'){
  where+=` AND EXISTS(SELECT 1 FROM classroom_advisors ca
   WHERE ca.classroom_id=s.classroom_id AND ca.teacher_id=?)`;
  args.push(C.id(u.id));
 }
 if(room){where+=' AND s.classroom_id=?';args.push(room)}
 if(search){where+=' AND (s.student_no LIKE ? OR s.full_name LIKE ?)';
  args.push('%'+search+'%','%'+search+'%')}
 // Filter followup dates without changing historical lateness or case records.
 if(due!=='all'){
  where+=" AND f.id IS NOT NULL AND f.state<>'resolved'";
  if(due==='overdue'){where+=' AND f.next_check_date < ?';args.push(now)}
  if(due==='today'){where+=' AND f.next_check_date = ?';args.push(now)}
  if(due==='next7'){where+=' AND f.next_check_date > ? AND f.next_check_date <= ?';args.push(now,next7)}
  if(due==='unscheduled')where+=' AND f.next_check_date IS NULL';
 }
 const records=await D.rows(db,`SELECT s.id AS student_id,s.student_no,s.full_name,
  c.label AS classroom_label,s.classroom_id,COUNT(d.id) AS late_count,
  f.id AS followup_id,f.state AS followup_state,
  f.assigned_to,DATE_FORMAT(f.next_check_date,'%Y-%m-%d') AS next_check_date,f.version,
  a.display_name AS assigned_name
  FROM students s JOIN classrooms c ON c.id=s.classroom_id
  LEFT JOIN daily_attendance d ON d.student_id=s.id AND d.status='late'
   AND d.school_date BETWEEN ? AND ?
  LEFT JOIN late_followup_cases f ON f.student_id=s.id
   AND f.academic_year=? AND f.semester=?
  LEFT JOIN accounts a ON a.id=f.assigned_to`+
  where+` GROUP BY s.id,s.student_no,s.full_name,c.label,s.classroom_id,
   f.id,f.state,f.assigned_to,f.next_check_date,f.version,a.display_name
   HAVING late_count>=? OR f.id IS NOT NULL
   ORDER BY (f.state='open') DESC,(f.state='monitoring') DESC,late_count DESC,
    c.label,s.student_no LIMIT 101 OFFSET ?`,
  // Date-range placeholders precede the term join.
  [selected.from,selected.to,yearTermKey.academic_year,yearTermKey.semester,
   ...args.slice(4),available.min_late,offset]);
 // Semester summary is adviser-scoped and ignores search/pagination.
 const scopeArgs=[yearTermKey.academic_year,yearTermKey.semester];
 let scope=" WHERE f.academic_year=? AND f.semester=? AND s.active=1";
 if(u.role==='teacher'){
  scope+=` AND EXISTS(SELECT 1 FROM classroom_advisors ca
   WHERE ca.classroom_id=s.classroom_id AND ca.teacher_id=?)`;
  scopeArgs.push(C.id(u.id));
 }
 if(room){scope+=' AND s.classroom_id=?';scopeArgs.push(room)}
 const counts=await D.one(db,`SELECT
  COALESCE(SUM(CASE WHEN f.state<>'resolved' AND f.next_check_date<? THEN 1 ELSE 0 END),0) AS overdue,
  COALESCE(SUM(CASE WHEN f.state<>'resolved' AND f.next_check_date=? THEN 1 ELSE 0 END),0) AS today,
  COALESCE(SUM(CASE WHEN f.state<>'resolved' AND f.next_check_date>? AND f.next_check_date<=? THEN 1 ELSE 0 END),0) AS next7,
  COALESCE(SUM(CASE WHEN f.state<>'resolved' AND f.next_check_date IS NULL THEN 1 ELSE 0 END),0) AS unscheduled,
  COALESCE(SUM(CASE WHEN f.state<>'resolved' THEN 1 ELSE 0 END),0) AS open_total
  FROM late_followup_cases f JOIN students s ON s.id=f.student_id`+scope,
  [now,now,now,next7,...scopeArgs]);
 const dueSummary=Object.fromEntries(['overdue','today','next7','unscheduled','open_total']
  .map(key=>[key,Number(counts?.[key]||0)]));
 const rooms=u.role==='teacher'?
  await D.rows(db,`SELECT DISTINCT c.id,c.label FROM classrooms c
   JOIN classroom_advisors ca ON ca.classroom_id=c.id AND ca.teacher_id=?
   WHERE c.active=1 ORDER BY c.label`,[C.id(u.id)]):await S.rooms(db,u);
 return {ok:true,installed:true,term:available.term,term_label:selected.label,
  from:selected.from,to:selected.to,academic_year:yearTermKey.academic_year,
  semester:yearTermKey.semester,term_options:available.term_options,
  min_late:available.min_late,due,today:now,due_summary:dueSummary,offset,has_more:records.length>100,
  rooms:rooms.map(r=>({id:Number(r.id),label:String(r.label)})),
  items:records.slice(0,100).map(r=>({
   student_id:Number(r.student_id),student_no:String(r.student_no),full_name:String(r.full_name),
   classroom_id:Number(r.classroom_id),classroom_label:String(r.classroom_label),
   late_count:Number(r.late_count),followup_id:r.followup_id==null?null:Number(r.followup_id),
   followup_state:r.followup_state||null,assigned_name:r.assigned_name||null,
   next_check_date:r.next_check_date?String(r.next_check_date).slice(0,10):null,
   version:r.version==null?null:Number(r.version)
  }))};
}
async function get(db,u,id){
 staff(u);await requireReady(db);
 const fid=C.id(id);
 const row=await D.one(db,`SELECT f.id,f.student_id,f.academic_year,f.semester,f.state,
  f.reason_category,f.summary,f.plan,f.assigned_to,
  DATE_FORMAT(f.next_check_date,'%Y-%m-%d') AS next_check_date,f.version,
  DATE_FORMAT(DATE_ADD(f.created_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS created_at,
  s.full_name,s.student_no,c.label AS classroom_label,
  a.display_name AS assigned_name
  FROM late_followup_cases f JOIN students s ON s.id=f.student_id
  JOIN classrooms c ON c.id=s.classroom_id
  LEFT JOIN accounts a ON a.id=f.assigned_to WHERE f.id=?`,[fid]);
 if(!row)throw C.err(404,'late_followup_not_found');
 if(!await allowed(db,u,row.student_id))throw C.err(403,'forbidden');
 const [events,advisors]=await Promise.all([
  D.rows(db,`SELECT e.id,e.event_type,e.previous_state,e.new_state,e.note,
   DATE_FORMAT(DATE_ADD(e.created_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS created_at,
   COALESCE(a.display_name,'บัญชีที่ไม่ใช้งานแล้ว') AS actor_name
   FROM late_followup_events e LEFT JOIN accounts a ON a.id=e.actor_id
   WHERE e.case_id=? ORDER BY e.id DESC LIMIT 150`,[fid]),
  D.rows(db,`SELECT ca.teacher_id AS id,a.display_name AS name FROM students s
   JOIN classroom_advisors ca ON ca.classroom_id=s.classroom_id
   JOIN accounts a ON a.id=ca.teacher_id AND a.active=1
    AND a.role IN ('teacher','affairs')
   WHERE s.id=? ORDER BY name`,[row.student_id])
 ]);
 return {ok:true,item:{...row,id:Number(row.id),student_id:Number(row.student_id),
  academic_year:Number(row.academic_year),semester:Number(row.semester),
  version:Number(row.version),assigned_to:row.assigned_to==null?null:Number(row.assigned_to),
  plan:row.plan||'',next_check_date:row.next_check_date?String(row.next_check_date).slice(0,10):null},
  advisors:advisors.map(a=>({id:Number(a.id),name:String(a.name)})),
  events:events.map(e=>({...e,id:Number(e.id)})),
  can_manage:['admin','affairs'].includes(u.role),can_note:true};
}
async function create(pool,u,body){
 manager(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).sort().join(',')!=='academic_year,assigned_to,next_check_date,plan,reason_category,semester,student_id,summary')
  throw C.err(400,'invalid_late_followup_request');
 const student=C.id(body.student_id),term=yearTerm(body.academic_year,body.semester);
 const summary=text(body.summary,1000),plan=text(body.plan,1500,{optional:true});
 const assigned=idOrNull(body.assigned_to),next=nextDate(body.next_check_date);
 const reason=category(body.reason_category);
 return D.tx(pool,async db=>{
  await requireReady(db);
  const person=await D.one(db,'SELECT id,active FROM students WHERE id=? FOR UPDATE',[student]);
  if(!person||!Number(person.active))throw C.err(404,'student_not_found');
  const calendar=await require('./rd-care-semester-overview.cjs').catalog(db);
  const record=[...(calendar.current?[calendar.current]:[]),...calendar.history]
   .find(x=>x.academic_year===term.academic_year&&x.semester===term.semester);
  if(!record||record.start>C.bkkNow().day)throw C.err(400,'invalid_late_followup_term');
  if(!await assigneeAllowed(db,student,assigned))
   throw C.err(400,'late_followup_invalid_assignee');
  const old=await D.one(db,'SELECT id FROM late_followup_cases WHERE student_id=? AND academic_year=? AND semester=?',
   [student,term.academic_year,term.semester]);
  if(old)throw C.err(409,'late_followup_already_exists');
  const [created]=await db.execute(`INSERT INTO late_followup_cases
   (student_id,academic_year,semester,reason_category,summary,plan,assigned_to,next_check_date,created_by)
   VALUES(?,?,?,?,?,?,?,?,?)`,
   [student,term.academic_year,term.semester,reason,summary,plan||null,assigned,next,C.id(u.id)]);
  await db.execute(`INSERT INTO late_followup_events
   (case_id,event_type,previous_state,new_state,note,actor_id)
   VALUES(?,'created',NULL,'open',?,?)`,
   [created.insertId,'เปิดการติดตาม: '+summary,C.id(u.id)]);
  await D.log(db,u.id,'late_followup_created','late_followup_cases',created.insertId);
  return {ok:true,id:Number(created.insertId),state:'open'};
 });
}
async function update(pool,u,id,body){
 manager(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).sort().join(',')!=='assigned_to,expected_version,next_check_date,note,plan,reason_category,state,summary')
  throw C.err(400,'invalid_late_followup_request');
 const fid=C.id(id),expected=C.id(body.expected_version);
 const next=nextDate(body.next_check_date),reason=category(body.reason_category),
  currentState=state(body.state),summary=text(body.summary,1000),
  plan=text(body.plan,1500,{optional:true}),note=text(body.note,1000),
  assigned=idOrNull(body.assigned_to);
 return D.tx(pool,async db=>{
  await requireReady(db);
  const row=await D.one(db,'SELECT id,student_id,version,state FROM late_followup_cases WHERE id=? FOR UPDATE',[fid]);
  if(!row)throw C.err(404,'late_followup_not_found');
  if(Number(row.version)!==expected)throw C.err(409,'late_followup_changed_reload');
  if(!await assigneeAllowed(db,row.student_id,assigned))throw C.err(400,'late_followup_invalid_assignee');
  const [result]=await db.execute(`UPDATE late_followup_cases SET state=?,reason_category=?,
   summary=?,plan=?,assigned_to=?,next_check_date=?,version=version+1
   WHERE id=? AND version=?`,
   [currentState,reason,summary,plan||null,assigned,next,fid,expected]);
  if(Number(result.affectedRows)!==1)throw C.err(409,'late_followup_changed_reload');
  await db.execute(`INSERT INTO late_followup_events
   (case_id,event_type,previous_state,new_state,note,actor_id)
   VALUES(?,'updated',?,?,?,?)`,
   [fid,row.state,currentState,note,C.id(u.id)]);
  await D.log(db,u.id,'late_followup_updated','late_followup_cases',fid);
  return {ok:true,id:Number(fid),version:expected+1,state:currentState};
 });
}
async function addNote(pool,u,id,body){
 staff(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).sort().join(',')!=='event_type,note')
  throw C.err(400,'invalid_late_followup_request');
 const fid=C.id(id),event=body.event_type;
 if(!EVENT_TYPES.has(event))throw C.err(400,'invalid_late_followup_event_type');
 const note=text(body.note,1500);
 return D.tx(pool,async db=>{
  await requireReady(db);
  const row=await D.one(db,'SELECT id,student_id,state FROM late_followup_cases WHERE id=? FOR UPDATE',[fid]);
  if(!row)throw C.err(404,'late_followup_not_found');
  if(!await allowed(db,u,row.student_id))throw C.err(403,'forbidden');
  await db.execute(`INSERT INTO late_followup_events
   (case_id,event_type,previous_state,new_state,note,actor_id)
   VALUES(?,?,?,?,?,?)`,
   [fid,event,row.state,row.state,note,C.id(u.id)]);
  await D.log(db,u.id,'late_followup_note_added','late_followup_cases',fid);
  return {ok:true,id:Number(fid),recorded:true};
 });
}
module.exports={schemaStatus,install,allowed,list,get,create,update,addNote,
 text,nextDate,yearTerm,CREATE_CASES,CREATE_EVENTS};
