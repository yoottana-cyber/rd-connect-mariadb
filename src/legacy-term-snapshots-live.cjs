'use strict';
// Immutable reference captures for the ORIGINAL term snapshots page.
// Snapshots are append-only, separate from active students, advisers, timetable,
// scores and attendance. There is no retrospective reconstruction of past terms.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const School=require('./legacy-school-settings-live.cjs');

const MAX_ROOMS=1000,MAX_STUDENTS=10000,MAX_LESSONS=20000;
const assertAdmin=u=>S.admin(u);
function numeric(v,min,max,error){
 const n=Number(v);
 if(!Number.isSafeInteger(n)||n<min||n>max)throw C.err(400,error);
 return n;
}
function idNumber(v){
 const n=Number(v);
 if(!Number.isSafeInteger(n)||n<1)throw C.err(409,'term_snapshot_invalid_source');
 return n;
}
function day(v){
 if(v instanceof Date)return v.toISOString().slice(0,10);
 return C.ymd(String(v).slice(0,10));
}
function timestamp(v){
 if(v instanceof Date)return v.toISOString();
 const s=String(v??'');
 if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s))return s.replace(' ','T')+'Z';
 return s;
}
function termInput(q){
 if(!q||typeof q!=='object'||Array.isArray(q)||
   Object.keys(q).some(k=>!['year','semester','classroom_id'].includes(k)))
  throw C.err(400,'invalid_term_query');
 const yearProvided=q.year!==undefined&&q.year!==null&&q.year!=='';
 const semProvided=q.semester!==undefined&&q.semester!==null&&q.semester!=='';
 if(yearProvided!==semProvided)throw C.err(400,'invalid_term_query');
 const year=yearProvided?numeric(q.year,2500,2700,'invalid_term_year'):null;
 const semester=semProvided?numeric(q.semester,1,2,'invalid_term_semester'):null;
 const room=q.classroom_id==null||q.classroom_id===''?0:
  numeric(q.classroom_id,1,100000000,'invalid_term_room');
 return {year,semester,room};
}
function captureInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||
   Object.keys(b).length!==3||
   Object.keys(b).some(x=>!['academic_year','semester','confirm'].includes(x))||
   b.confirm!==true)throw C.err(400,'invalid_term_capture_confirmation');
 return {year:numeric(b.academic_year,2500,2700,'invalid_term_year'),
  semester:numeric(b.semester,1,2,'invalid_term_semester')};
}
async function schemaReady(db){
 const row=await D.one(db,"SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='term_snapshots'");
 return Number(row?.n)===1;
}
async function current(db){
 const keys=['school_academic_year','school_semester'];
 const rows=await D.rows(db,
  'SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN (?,?)',keys);
 const fields=Object.fromEntries(rows.map(x=>[x.setting_key,String(x.setting_value)]));
 const defaults=School.defaults();
 const academic_year=Object.hasOwn(fields,'school_academic_year')?
  numeric(fields.school_academic_year,2500,2700,'invalid_term_year'):defaults.academic_year;
 const semester=Object.hasOwn(fields,'school_semester')?
  numeric(fields.school_semester,1,2,'invalid_term_semester'):defaults.semester;
 return {academic_year,semester};
}
function sourceShape(rooms,students,lessons){
 const roomIds=new Set(rooms.map(r=>idNumber(r.id)));
 if(rooms.length>MAX_ROOMS||students.length>MAX_STUDENTS||lessons.length>MAX_LESSONS)
  throw C.err(413,'term_snapshot_too_large');
 const roomRows=rooms.map(r=>({id:idNumber(r.id),grade:Number(r.grade),
  room:Number(r.room),label:String(r.label)}));
 const studentRows=students.map(s=>{
  if(!roomIds.has(idNumber(s.classroom_id)))throw C.err(409,'term_snapshot_invalid_source');
  return {id:idNumber(s.id),classroom_id:idNumber(s.classroom_id),
   roll_no:Number(s.roll_no),student_no:String(s.student_no),full_name:String(s.full_name)};
 });
 const lessonRows=lessons.map(t=>{
  if(!roomIds.has(idNumber(t.classroom_id)))throw C.err(409,'term_snapshot_invalid_source');
  return {id:idNumber(t.id),classroom_id:idNumber(t.classroom_id),
   day_of_week:Number(t.day_of_week),period:Number(t.period_start??t.period),
   end_period:Number(t.period_end??t.end_period),subject_code:String(t.subject_code),
   subject:String(t.subject),teacher_name:String(t.teacher_name)};
 });
 return {rooms:roomRows,students:studentRows,lessons:lessonRows};
}
async function liveSource(db){
 // Queries run within the same REPEATABLE READ transaction during capture.
 // The preview is explicitly labelled current, never historical.
 const [rooms,students,lessons]=await Promise.all([
  D.rows(db,'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room,id'),
  D.rows(db,[
   'SELECT s.id,s.classroom_id,s.roll_no,s.student_no,s.full_name',
   'FROM students s JOIN classrooms c ON c.id=s.classroom_id AND c.active=1',
   'WHERE s.active=1 ORDER BY c.grade,c.room,s.roll_no,s.student_no,s.id'
  ].join(' ')),
  D.rows(db,[
   'SELECT t.id,t.classroom_id,t.day_of_week,t.period_start,t.period_end,',
   't.subject_code,t.subject,a.display_name AS teacher_name',
   'FROM timetables t JOIN classrooms c ON c.id=t.classroom_id AND c.active=1',
   'JOIN accounts a ON a.id=t.teacher_id WHERE t.active=1',
   'ORDER BY c.grade,c.room,t.day_of_week,t.period_start,t.id'
  ].join(' '))
 ]);
 return sourceShape(rooms,students,lessons);
}
function digest(parts){
 return crypto.createHash('sha256').update(parts.join('\n'),'utf8').digest('hex');
}
function serialized(source){
 const parts=[JSON.stringify(source.rooms),JSON.stringify(source.students),
  JSON.stringify(source.lessons)];
 if(parts.some(p=>Buffer.byteLength(p,'utf8')>8000000))
  throw C.err(413,'term_snapshot_too_large');
 return {parts,hash:digest(parts)};
}
function stored(row){
 const parts=[row.rooms_json,row.students_json,row.lessons_json];
 if(parts.some(p=>typeof p!=='string')||digest(parts)!==String(row.content_sha256))
  throw C.err(409,'term_snapshot_integrity_failed');
 try{
  const [rooms,students,lessons]=parts.map(JSON.parse);
  if(!Array.isArray(rooms)||!Array.isArray(students)||!Array.isArray(lessons))
   throw Error('invalid');
  return sourceShape(rooms,students,lessons);
 }catch(e){
  if(e?.code==='term_snapshot_invalid_source'||e?.code==='term_snapshot_too_large')throw e;
  throw C.err(409,'term_snapshot_integrity_failed');
 }
}
function view(source,{year,semester,room,sourceDate,record=null,setupRequired=false}){
 const counts=new Map(source.rooms.map(r=>[r.id,{students:0,lessons:0}]));
 for(const s of source.students)counts.get(s.classroom_id).students++;
 for(const l of source.lessons)counts.get(l.classroom_id).lessons++;
 return {year,semester,source_date:sourceDate,
  preview:record===null,record,capture_allowed:record===null&&!setupRequired,
  setup_required:setupRequired,
  rooms:source.rooms.map(r=>({...r,...counts.get(r.id)})),
  students:room?source.students.filter(s=>s.classroom_id===room):[],
  lessons:room?source.lessons.filter(l=>l.classroom_id===room):[]};
}
async function read(db,u,query={}){
 assertAdmin(u);
 const requested=termInput(query);
 const curr=await current(db);
 const year=requested.year??curr.academic_year;
 const semester=requested.semester??curr.semester;
 const ready=await schemaReady(db);
 const snapshots=ready?await D.rows(db,[
  'SELECT academic_year,semester,source_date,captured_at,captured_name',
  'FROM term_snapshots ORDER BY academic_year DESC,semester DESC LIMIT 100'
 ].join(' ')):[];
 const isCurrent=year===curr.academic_year&&semester===curr.semester;
 const saved=ready?await D.one(db,[
  'SELECT academic_year,semester,source_date,captured_at,captured_name,',
  'rooms_json,students_json,lessons_json,content_sha256',
  'FROM term_snapshots WHERE academic_year=? AND semester=?'
 ].join(' '),[year,semester]):null;
 if(!saved&&!isCurrent)throw C.err(404,'term_snapshot_not_found');
 const source=saved?stored(saved):await liveSource(db);
 const reference=saved?{
  captured_by:String(saved.captured_name),captured_at:timestamp(saved.captured_at)
 }:null;
 return {current:curr,
  snapshots:snapshots.map(r=>({academic_year:Number(r.academic_year),
   semester:Number(r.semester)})),
  view:view(source,{year,semester,room:requested.room,
   sourceDate:saved?day(saved.source_date):C.bkkNow().day,
   record:reference,setupRequired:!ready})};
}
async function capture(pool,u,body){
 assertAdmin(u);
 const requested=captureInput(body);
 return D.tx(pool,async db=>{
  if(!await schemaReady(db))throw C.err(409,'term_snapshot_schema_not_installed');
  const curr=await current(db);
  if(requested.year!==curr.academic_year||requested.semester!==curr.semester)
   throw C.err(409,'term_snapshot_current_term_only');
  const prior=await D.one(db,[
   'SELECT id FROM term_snapshots WHERE academic_year=? AND semester=? FOR UPDATE'
  ].join(' '),[requested.year,requested.semester]);
  if(prior)throw C.err(409,'term_snapshot_already_exists');
  const actor=await D.one(db,
   "SELECT display_name FROM accounts WHERE id=? AND role='admin' AND active=1",
   [C.id(u.id)]);
  if(!actor)throw C.err(403,'admin_required');
  const source=await liveSource(db);
  if(!source.rooms.length||!source.students.length)throw C.err(409,'term_snapshot_empty_source');
  const s=serialized(source),capturedOn=C.bkkNow().day;
  let result;
  try{
   [result]=await db.execute([
    'INSERT INTO term_snapshots',
    '(academic_year,semester,source_date,captured_by,captured_name,',
    'rooms_json,students_json,lessons_json,content_sha256)',
    'VALUES(?,?,?,?,?,?,?,?,?)'
   ].join(' '),[requested.year,requested.semester,capturedOn,C.id(u.id),
    String(actor.display_name),...s.parts,s.hash]);
  }catch(e){
   if(e?.code==='ER_DUP_ENTRY')throw C.err(409,'term_snapshot_already_exists');
   throw e;
  }
  await D.log(db,C.id(u.id),'term_snapshot_captured','term_snapshots',result.insertId);
  return {ok:true,academic_year:requested.year,semester:requested.semester,
   source_date:capturedOn,rooms:source.rooms.length,students:source.students.length,
   lessons:source.lessons.length,history_retained:true};
 });
}
module.exports={MAX_ROOMS,MAX_STUDENTS,MAX_LESSONS,termInput,captureInput,
 schemaReady,current,sourceShape,liveSource,serialized,stored,read,capture};
