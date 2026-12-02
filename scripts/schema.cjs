'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pool,settings,rows,one}=require('../src/database.cjs');
const C=require('../src/core.cjs');
const SQL=fs.readFileSync(path.join(__dirname,'../db/001_schema.sql'),'utf8');
const TABLES=[...SQL.matchAll(/CREATE TABLE\s+([a-z_]+)\s*\(/g)].map(x=>x[1]);
const FK=(SQL.match(/FOREIGN KEY\s*\(/g)||[]).length;
const SHA=crypto.createHash('sha256').update(SQL).digest('hex');
const STATEMENTS=SQL.split(/;\s*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
const ALLOW='CREATE_NEW_EMPTY_RD_CONNECT_LAB_ONLY';
function guard(env,mode){const cfg=settings(env);if(!/_lab$/.test(cfg.database))throw Error('schema_lab_database_required');if(mode!=='--verify'&&env.RD_SCHEMA_CONFIRM!==ALLOW)throw Error('schema_lab_confirmation_required');return cfg}
async function count(p){const [a,b]=await Promise.all([
 rows(p,"SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME"),
 rows(p,"SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY'")]);return {tables:a.map(x=>x.TABLE_NAME),fks:Number(b[0]?.n||0)}}
// Additive, reviewed LAB extension: the original 21-table schema checksum stays unchanged.
const ADDON='period_teaching_notes';
async function verify(p){
 const actual=await count(p);
 const optional=actual.tables.includes(ADDON);
 const scoreNames=['merit_rules','score_bulk_requests','merit_awards'];
 const foundScore=scoreNames.filter(name=>actual.tables.includes(name));
 // All three optional tables are required: request uniqueness, rules, and the
 // immutable merit award dates. A half-imported 003 must STOP startup.
 if(foundScore.length!==0&&foundScore.length!==scoreNames.length)
  throw Error('score_bulk_partial_install');
 const scoreInstalled=foundScore.length===scoreNames.length;
 const adjustmentNames=['adjustment_rules','adjustment_awards'];
 const foundAdjust=adjustmentNames.filter(name=>actual.tables.includes(name));
 if(foundAdjust.length!==0&&foundAdjust.length!==adjustmentNames.length)
  throw Error('adjustment_partial_install');
 const adjustmentInstalled=foundAdjust.length===adjustmentNames.length;
 if(adjustmentInstalled&&!scoreInstalled)throw Error('adjustment_requires_score_schema');
 const affairsNames=['affairs_cases','affairs_case_reviews'];
 const affairsFound=affairsNames.filter(n=>actual.tables.includes(n));
 if(affairsFound.length!==0&&affairsFound.length!==affairsNames.length)
  throw Error('affairs_cases_partial_install');
 const affairsInstalled=affairsFound.length===affairsNames.length;
 const termInstalled=actual.tables.includes('term_snapshots');
 const studentMessagesInstalled=actual.tables.includes('student_messages');
 const pushReceiptsInstalled=actual.tables.includes('push_delivery_receipts');
 let receiptFkParts=0;
 if(pushReceiptsInstalled){
  // The school receipt table predates migration 009 and may use the same
  // composite UNIQUE as the index supporting its outbox foreign key.
  const refs=await rows(p,[
   'SELECT COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME',
   'FROM information_schema.KEY_COLUMN_USAGE',
   "WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='push_delivery_receipts'",
   'AND REFERENCED_TABLE_NAME IS NOT NULL'
  ].join(' '));
  const valid=new Map(refs.map(r=>[r.COLUMN_NAME,
   [r.REFERENCED_TABLE_NAME,r.REFERENCED_COLUMN_NAME].join('.')]));
  if(!['notification_outbox.id','push_subscriptions.id'].includes(valid.get('outbox_id'))||
     valid.get('subscription_id')!=='push_subscriptions.id')
   throw Error('push_receipt_foreign_key_mismatch');
  if(refs.length!==2||valid.get('outbox_id')!=='notification_outbox.id')
   throw Error('push_receipt_foreign_key_mismatch');
  receiptFkParts=refs.length;
 }
 const dailyFace=actual.tables.includes('face_daily_templates')?1:0;
 const gate=actual.tables.includes('gate_arrivals')?1:0;
 const expected=gate+dailyFace+TABLES.length+(optional?1:0)+(scoreInstalled?3:0)+(adjustmentInstalled?2:0)+
  (affairsInstalled?2:0)+(termInstalled?1:0)+(studentMessagesInstalled?1:0)+
  (pushReceiptsInstalled?1:0);
 const expectedFk=2*gate+dailyFace+FK+(optional?2:0)+(scoreInstalled?3:0)+(adjustmentInstalled?2:0)+
  (affairsInstalled?4:0)+(termInstalled?1:0)+(studentMessagesInstalled?3:0)+
  receiptFkParts;
 if(actual.tables.length!==expected||TABLES.some(x=>!actual.tables.includes(x))||actual.fks!==expectedFk)
  throw Error('schema_inventory_mismatch');
 const state=await one(p,"SELECT setting_value FROM app_settings WHERE setting_key='schema_sha256'");
 if(state?.setting_value!==SHA)throw Error('schema_checksum_mismatch');
 if(optional){
  const columns=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?",[ADDON]);
  const names=new Set(columns.map(x=>x.COLUMN_NAME));
  if(['id','timetable_id','school_date','note_text','updated_by','created_at','updated_at'].some(x=>!names.has(x)))
   throw Error('teaching_notes_schema_mismatch');
  const unique=await rows(p,"SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='uq_period_note' ORDER BY SEQ_IN_INDEX",[ADDON]);
  if(unique.map(x=>x.COLUMN_NAME).join(',')!=='timetable_id,school_date')
   throw Error('teaching_notes_unique_key_missing');
 }
 if(scoreInstalled){
  const unique=await rows(p,"SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='uq_score_bulk_actor_request' ORDER BY SEQ_IN_INDEX",['score_bulk_requests']);
  if(unique.map(x=>x.COLUMN_NAME).join(',')!=='actor_id,request_id')
   throw Error('score_bulk_unique_key_missing');
  const cols=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",['score_bulk_requests']);
  if(['actor_id','request_id','payload_sha256','result_json'].some(x=>!cols.some(c=>c.COLUMN_NAME===x)))
   throw Error('score_bulk_schema_mismatch');
  const merit=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",['merit_rules']);
  if(['id','code','title','points','active'].some(x=>!merit.some(c=>c.COLUMN_NAME===x)))
   throw Error('merit_rules_schema_mismatch');
  const awards=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",['merit_awards']);
  if(['score_entry_id','merit_rule_id','school_date'].some(x=>!awards.some(c=>c.COLUMN_NAME===x)))
   throw Error('merit_awards_schema_mismatch');
 }
 if(adjustmentInstalled){
  const ruleCols=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",['adjustment_rules']);
  if(['id','code','title','points','active'].some(x=>!ruleCols.some(c=>c.COLUMN_NAME===x)))
   throw Error('adjustment_rules_schema_mismatch');
  const awardCols=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",['adjustment_awards']);
  if(['score_entry_id','adjustment_rule_id','school_date'].some(x=>!awardCols.some(c=>c.COLUMN_NAME===x)))
   throw Error('adjustment_awards_schema_mismatch');
 }
 if(termInstalled){
  const cols=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?",['term_snapshots']);
  const names=new Set(cols.map(x=>x.COLUMN_NAME));
  for(const field of ['id','academic_year','semester','source_date','captured_by',
   'captured_name','captured_at','rooms_json','students_json','lessons_json','content_sha256'])
   if(!names.has(field))throw Error('term_snapshot_schema_mismatch');
  const unique=await rows(p,"SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='uq_term_snapshot_year_semester' ORDER BY SEQ_IN_INDEX",['term_snapshots']);
  if(unique.map(x=>x.COLUMN_NAME).join(',')!=='academic_year,semester')
   throw Error('term_snapshot_unique_key_missing');
 }
 if(studentMessagesInstalled){
  const cols=await rows(p,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?",['student_messages']);
  const names=new Set(cols.map(x=>x.COLUMN_NAME));
  for(const k of ['id','student_id','recipient_account_id','sender_id','request_id',
   'subject','body','read_at','created_at'])if(!names.has(k))
    throw Error('student_messages_schema_mismatch');
  const uq=await rows(p,"SELECT COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='uq_student_message_sender_request' ORDER BY SEQ_IN_INDEX",['student_messages']);
  if(uq.map(x=>x.COLUMN_NAME).join(',')!=='sender_id,request_id')
   throw Error('student_messages_unique_key_missing');
 }
 if(pushReceiptsInstalled){
  const cols=await rows(p,[
   'SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE',
   'FROM information_schema.COLUMNS',
   'WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?'
  ].join(' '),['push_delivery_receipts']);
  const names=new Map(cols.map(x=>[x.COLUMN_NAME,x]));
  for(const k of ['id','outbox_id','subscription_id','state','attempts',
   'http_status','error_code','next_attempt_at','last_attempt_at','created_at','updated_at'])
   if(!names.has(k))throw Error('push_receipt_schema_mismatch');
  if(names.get('next_attempt_at').IS_NULLABLE!=='NO'||
     !['pending','retry','accepted','invalid','failed'].every(key=>
       String(names.get('state').COLUMN_TYPE).includes("'"+key+"'")))
   throw Error('push_receipt_schema_mismatch');
  const uq=await rows(p,[
   'SELECT COLUMN_NAME FROM information_schema.STATISTICS',
   'WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?',
   'ORDER BY SEQ_IN_INDEX'
  ].join(' '),['push_delivery_receipts','uq_push_receipt']);
  if(uq.map(x=>x.COLUMN_NAME).join(',')!=='outbox_id,subscription_id')
   throw Error('push_receipt_unique_key_missing');
 }
 return {tables:actual.tables.length,fks:actual.fks,checksum_valid:true,
  teaching_notes_installed:optional,score_bulk_installed:scoreInstalled,
  adjustment_installed:adjustmentInstalled,affairs_cases_installed:affairsInstalled,
  term_snapshots_installed:termInstalled,student_messages_installed:studentMessagesInstalled,
  push_delivery_receipts_installed:pushReceiptsInstalled,
  push_receipt_layout:pushReceiptsInstalled?'existing_retry_schema':null};
}
async function run(mode,env=process.env){guard(env,mode);const p=pool(env);const db=await p.getConnection();let gotLock=false;try{
 const a=await one(db,"SELECT GET_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()),5) AS acquired");if(Number(a?.acquired)!==1)throw Error('schema_install_lock_busy');gotLock=true;
 if(mode==='--verify'){const r=await verify(db);console.log('RD_REBUILD_SCHEMA_VERIFY_PASS '+JSON.stringify({...r,production:'NO_GO'}));return}
 const inventory=await count(db);if(inventory.tables.length>0)throw Error('new_database_not_empty_refused');const collation=await one(db,'SELECT DEFAULT_CHARACTER_SET_NAME AS charset FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=DATABASE()');if(collation?.charset!=='utf8mb4')throw Error('utf8mb4_database_required');
 if(mode==='--check'){console.log('RD_REBUILD_SCHEMA_PREFLIGHT_PASS '+JSON.stringify({database:settings(env).database,planned_tables:TABLES.length,planned_fks:FK,production:'NO_GO'}));return}
 if(mode!=='--install')throw Error('invalid_mode');
 // CREATE TABLE auto-commits on MariaDB. On failure preserve partial schema and STOP.
 for(const statement of STATEMENTS){if(!/^\s*(?:--[^\n]*\n\s*)*CREATE TABLE\s+[a-z_]+\s*\(/.test(statement))throw Error('unexpected_schema_statement');await db.query(statement)}
 // School's standard 48 room catalog: M1-M3 nine rooms each, M4-M6 seven each.
 for(let grade=1;grade<=6;grade++)for(let room=1;room<=(grade<=3?9:7);room++)await db.execute('INSERT INTO classrooms(grade,room,label) VALUES(?,?,?)',[grade,room,`ม.${grade}/${room}`]);
 await db.execute('INSERT INTO app_settings(setting_key,setting_value) VALUES(?,?)',['schema_sha256',SHA]);
 const ready=await verify(db);const room=await one(db,'SELECT COUNT(*) AS n FROM classrooms');if(Number(room.n)!==48)throw Error('room_seed_failed');
 console.log('RD_REBUILD_SCHEMA_INSTALLED '+JSON.stringify({...ready,rooms:48,production:'NO_GO'}));
 }finally{if(gotLock)try{await db.query("SELECT RELEASE_LOCK(CONCAT('rd_rebuild_schema_',DATABASE()))")}catch{}db.release();await p.end()}}
if(require.main===module){run(process.argv[2]).catch(e=>{console.error('RD_REBUILD_SCHEMA_STOPPED ('+(e.message&&/^[a-z0-9_]+$/.test(e.message)?e.message:'db_or_sql_error')+'). DO NOT RETRY INSTALL ON PARTIAL SCHEMA.');process.exitCode=1})}
module.exports={TABLES,FK,SHA,STATEMENTS,ALLOW,guard,count,verify,run};
