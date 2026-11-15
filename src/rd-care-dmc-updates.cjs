'use strict';
// RD Care DMC diff, append-only revisions, and safe restore.
// No personal data is logged. Every write is admin-only and transactional.
const crypto=require('node:crypto'),C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Dmc=require('./rd-care-dmc-history.cjs');
const TABLES=['student_dmc_import_runs','student_dmc_revisions'];
const CREATE_RUNS="CREATE TABLE student_dmc_import_runs ("+
 "id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,"+
 "academic_year SMALLINT UNSIGNED NOT NULL,semester TINYINT UNSIGNED NOT NULL,"+
 "source_name VARCHAR(180) NOT NULL,created_by BIGINT UNSIGNED NOT NULL,"+
 "started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,"+
 "completed_at TIMESTAMP NULL DEFAULT NULL,"+
 "UNIQUE KEY uq_dmc_run_id(id),"+
 "INDEX ix_dmc_runs_term(academic_year,semester,started_at),"+
 "CONSTRAINT fk_dmc_run_actor FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT"+
 ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
const CREATE_REVISIONS="CREATE TABLE student_dmc_revisions ("+
 "id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,"+
 "run_id BIGINT UNSIGNED NULL,student_id BIGINT UNSIGNED NOT NULL,"+
 "academic_year SMALLINT UNSIGNED NOT NULL,semester TINYINT UNSIGNED NOT NULL,"+
 "action ENUM('insert','update','restore') NOT NULL,"+
 "before_profile_json LONGTEXT NULL,after_profile_json LONGTEXT NULL,"+
 "before_national_id_enc VARCHAR(255) NULL,after_national_id_enc VARCHAR(255) NULL,"+
 "changed_fields_json VARCHAR(2000) NOT NULL,reason VARCHAR(300) NULL,"+
 "actor_id BIGINT UNSIGNED NOT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,"+
 "UNIQUE KEY uq_dmc_run_student(run_id,student_id),"+
 "INDEX ix_dmc_revision_student(student_id,academic_year,semester,id),"+
 "INDEX ix_dmc_revision_run(run_id),"+
 "CONSTRAINT fk_dmc_rev_run FOREIGN KEY(run_id) REFERENCES student_dmc_import_runs(id) ON DELETE RESTRICT,"+
 "CONSTRAINT fk_dmc_rev_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,"+
 "CONSTRAINT fk_dmc_rev_actor FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT"+
 ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
const REQUIRED={
 student_dmc_import_runs:['id','academic_year','semester','source_name','created_by','started_at','completed_at'],
 student_dmc_revisions:['id','run_id','student_id','academic_year','semester','action','before_profile_json','after_profile_json',
  'before_national_id_enc','after_national_id_enc','changed_fields_json','reason','actor_id','created_at']
};
const REQUIRED_REVIEW=new Set(['prefix','given_name','surname','birth_date','national_id']);
const admin=u=>S.admin(u);
const validNumber=x=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<1)throw C.err(400,'dmc_invalid_id');return n};
async function schema(db){
 const rows=await D.rows(db,
  'SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN (?,?)',TABLES);
 const cols=new Map(TABLES.map(name=>[name,new Set()]));
 for(const row of rows)cols.get(String(row.table_name))?.add(String(row.column_name).toLowerCase());
 const missing=TABLES.filter(name=>!cols.get(name).size);
 const partial=TABLES.filter(name=>cols.get(name).size&&REQUIRED[name].some(k=>!cols.get(name).has(k)));
 return {installed:!missing.length&&!partial.length,
  reason:partial.length?'mismatch':missing.length?'missing':null,
  missing_tables:missing};
}
async function ready(db){
 const state=await schema(db);
 if(!state.installed)throw C.err(503,'dmc_revision_schema_'+state.reason);
}
async function status(db,u){
 S.deny(['admin','affairs','teacher'],u);
 return {ok:true,...await schema(db),can_install:u.role==='admin'};
}
async function install(db,u){
 admin(u);
 await Dmc.schemaStatus(db).then(r=>{if(!r.installed)throw C.err(409,'dmc_schema_missing')});
 const current=await schema(db);
 if(current.installed)return {ok:true,already_installed:true};
 if(current.reason!=='missing')throw C.err(409,'dmc_revision_schema_mismatch');
 for(const [table,sql] of [[TABLES[0],CREATE_RUNS],[TABLES[1],CREATE_REVISIONS]]){
  if(!current.missing_tables.includes(table))continue;
  try{await db.query(sql)}
  catch(e){
   if(e.code==='ER_TABLE_EXISTS_ERROR')continue;
   if(/DENIED|ACCESS/.test(String(e.code)))throw C.err(503,'dmc_revision_install_privilege');
   throw C.err(503,'dmc_revision_install_failed');
  }
 }
 await ready(db);
 await D.log(db,u.id,'dmc_revision_schema_installed','student_dmc_revisions','setup');
 return {ok:true,installed:true};
}
function requestRows(body,max=25){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  !Array.isArray(body.rows)||body.rows.length<1||body.rows.length>max)
  throw C.err(400,'dmc_invalid_update');
 const term=Dmc.period(body.academic_year,body.semester),seen=new Set();
 const items=body.rows.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||
   Object.keys(row).some(k=>!['student_no','profile','national_id','expected','approve_risky'].includes(k)))
   throw C.err(400,'dmc_invalid_update');
  const no=Dmc.schoolNo(row.student_no);
  if(seen.has(no))throw C.err(400,'dmc_duplicate_student_no');
  seen.add(no);
  const data=Dmc.profile(row.profile),nationalId=Dmc.nationalId(row.national_id);
  if(!nationalId)throw C.err(400,'dmc_invalid_national_id');
  return {no,data,nationalId,expected:row.expected,approved:row.approve_risky===true};
 });
 return {term,items};
}
const cleanName=s=>String(s||'').replace(/^(เด็กชาย|เด็กหญิง|นาย|นางสาว|นาง)/,'')
 .replace(/[\s.]/g,'');
const sameName=(data,name)=>cleanName(data.prefix+data.given_name+data.surname)===cleanName(name);
function currentHash(student,term,old,env){
 if(typeof env?.RD_APP_SECRET!=='string'||env.RD_APP_SECRET.length<48)
  throw C.err(503,'dmc_encryption_key_unavailable');
 const data=JSON.stringify([
  Number(student.id),term.year,term.semester,
  old?String(old.profile_json):null,old?String(old.national_id_enc||''):null
 ]);
 return crypto.createHmac('sha256',env.RD_APP_SECRET).update('dmc-preview-v1:').update(data).digest('hex');
}
function assess(student,term,old,row,env){
 const before=old?Dmc.profile(JSON.parse(String(old.profile_json))):null;
 const changed=Dmc.FIELDS.filter(k=>(before?.[k]??'')!==row.data[k]);
 const oldNational=old?Dmc.decryptNationalId(old.national_id_enc,env):'';
 if(oldNational!==row.nationalId)changed.push('national_id');
 const nameMismatch=!sameName(row.data,student.full_name);
 const risky=nameMismatch||changed.some(x=>REQUIRED_REVIEW.has(x));
 const state=!old?'new':changed.length===0?'unchanged':risky?'review':'changed';
 return {student_no:row.no,status:state,changed_fields:changed,
  // Never disclose national-ID digits in comparison output.
  diff:changed.map(k=>k==='national_id'?
   {field:k,before:'(ปกปิด)',after:'(ปกปิด)'}:
   {field:k,before:before?.[k]??'',after:row.data[k]}),
  review_required:risky&&state!=='unchanged',
  name_mismatch:nameMismatch,
  registered_name:String(student.full_name),
  expected:currentHash(student,term,old,env)};
}
const queryFor=(count,locked)=>'SELECT s.id,s.student_no,s.full_name,h.id AS history_id,h.profile_json,h.national_id_enc '+
 'FROM students s LEFT JOIN student_dmc_history h ON h.student_id=s.id AND h.academic_year=? AND h.semester=? '+
 'WHERE s.active=1 AND s.student_no IN ('+Array(count).fill('?').join(',')+')'+
 (locked?' FOR UPDATE':'');
async function available(db,term,items,locked){
 const data=await D.rows(db,queryFor(items.length,locked),
  [term.year,term.semester,...items.map(i=>i.no)]);
 return new Map(data.map(x=>[String(x.student_no),{
  student:{id:x.id,full_name:x.full_name,student_no:x.student_no},
  old:x.history_id==null?null:{
   id:x.history_id,profile_json:x.profile_json,national_id_enc:x.national_id_enc}
 }]));
}
async function compare(db,u,body,env){
 admin(u);
 const {term,items}=requestRows(body);
 await Dmc.schemaStatus(db).then(r=>{if(!r.installed)throw C.err(503,'dmc_schema_missing')});
 await ready(db);
 const students=await available(db,term,items,false);
 return {ok:true,items:items.map(item=>{
  const found=students.get(item.no);
  return found?assess(found.student,term,found.old,item,env):
   {student_no:item.no,status:'missing',changed_fields:[],review_required:false};
 })};
}
async function begin(db,u,body){
 admin(u);
 if(!body||Object.keys(body).some(k=>!['academic_year','semester','source_name'].includes(k)))
  throw C.err(400,'dmc_invalid_run');
 const term=Dmc.period(body.academic_year,body.semester);
 const base=await Dmc.schemaStatus(db);
 if(!base.installed)throw C.err(503,'dmc_schema_missing');
 const name=String(body.source_name||'').trim();
 if(!name||name.length>180||/[\/\\\u0000-\u001f]/.test(name))
  throw C.err(400,'dmc_invalid_source_name');
 await ready(db);
 const result=await db.execute(
  'INSERT INTO student_dmc_import_runs(academic_year,semester,source_name,created_by) VALUES(?,?,?,?)',
  [term.year,term.semester,name,u.id]);
 return {ok:true,run_id:Number(result[0].insertId)};
}
async function apply(pool,u,body,env){
 admin(u);
 if(!body||Object.keys(body).some(k=>!['run_id','academic_year','semester','rows'].includes(k)))
  throw C.err(400,'dmc_invalid_update');
 const runId=validNumber(body.run_id),{term,items}=requestRows(body);
 for(const row of items){
  if(typeof row.expected!=='string'||!/^[0-9a-f]{64}$/.test(row.expected))
   throw C.err(400,'dmc_preview_required');
 }
 return D.tx(pool,async db=>{
  await ready(db);
  const run=await D.one(db,'SELECT id,academic_year,semester,created_by,completed_at FROM student_dmc_import_runs WHERE id=? FOR UPDATE',[runId]);
  if(!run||Number(run.created_by)!==Number(u.id))throw C.err(403,'dmc_run_not_owned');
  if(run.completed_at)throw C.err(409,'dmc_run_completed');
  if(Number(run.academic_year)!==term.year||Number(run.semester)!==term.semester)
   throw C.err(409,'dmc_run_term_mismatch');
  const availableItems=await available(db,term,items,true);
  const updated=[],skipped=[],review=[],missing=[];
  for(const item of items){
   const found=availableItems.get(item.no);
   if(!found){missing.push(item.no);continue}
   const {student,old}=found;
   const existing=await D.one(db,'SELECT id FROM student_dmc_revisions WHERE run_id=? AND student_id=? LIMIT 1',[runId,student.id]);
   if(existing){skipped.push({student_no:item.no,reason:'already_processed'});continue}
   const result=assess(student,term,old,item,env);
   if(!crypto.timingSafeEqual(Buffer.from(result.expected,'hex'),Buffer.from(item.expected,'hex')))
    throw C.err(409,'dmc_preview_stale');
   if(result.status==='unchanged'){skipped.push({student_no:item.no,reason:'unchanged'});continue}
   if(result.review_required&&!item.approved){
    review.push({student_no:item.no,changed_fields:result.changed_fields});continue
   }
   const serialized=JSON.stringify(item.data);
   const ciphertext=old&&Dmc.decryptNationalId(old.national_id_enc,env)===item.nationalId?
    old.national_id_enc:Dmc.encryptNationalId(item.nationalId,env);
   if(old){
    await db.execute('UPDATE student_dmc_history SET profile_json=?,national_id_enc=?,updated_by=? WHERE id=?',
     [serialized,ciphertext,u.id,old.id]);
   }else{
    await db.execute('INSERT INTO student_dmc_history(student_id,academic_year,semester,profile_json,national_id_enc,created_by,updated_by) VALUES(?,?,?,?,?,?,?)',
     [student.id,term.year,term.semester,serialized,ciphertext,u.id,u.id]);
   }
   await db.execute(
    'INSERT INTO student_dmc_revisions(run_id,student_id,academic_year,semester,action,before_profile_json,after_profile_json,before_national_id_enc,after_national_id_enc,changed_fields_json,actor_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    [runId,student.id,term.year,term.semester,old?'update':'insert',
     old?String(old.profile_json):null,serialized,old?.national_id_enc||null,ciphertext,
     JSON.stringify(result.changed_fields),u.id]);
   updated.push({student_no:item.no,status:old?'updated':'inserted'});
  }
  if(updated.length)await D.log(db,u.id,'dmc_import_update','student_dmc_import_runs',runId);
  return {ok:true,updated,skipped,review,missing};
 });
}
async function finish(db,u,runId){
 admin(u);await ready(db);const id=validNumber(runId);
 const run=await D.one(db,'SELECT id,created_by FROM student_dmc_import_runs WHERE id=?',[id]);
 if(!run||Number(run.created_by)!==Number(u.id))throw C.err(403,'dmc_run_not_owned');
 await db.execute('UPDATE student_dmc_import_runs SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP) WHERE id=?',[id]);
 return {ok:true,run_id:id};
}
async function runs(db,u){
 admin(u);await ready(db);
 const rows=await D.rows(db,
  "SELECT r.id,r.academic_year,r.semester,r.source_name,r.started_at,r.completed_at,a.display_name AS actor,"+
  "COUNT(v.id) AS changes,SUM(CASE WHEN v.action='insert' THEN 1 ELSE 0 END) AS inserted,"+
  "SUM(CASE WHEN v.action='update' THEN 1 ELSE 0 END) AS updated"+
  " FROM student_dmc_import_runs r JOIN accounts a ON a.id=r.created_by"+
  " LEFT JOIN student_dmc_revisions v ON v.run_id=r.id"+
  " GROUP BY r.id ORDER BY r.id DESC LIMIT 40");
 return {ok:true,items:rows.map(x=>({
  run_id:Number(x.id),academic_year:Number(x.academic_year),semester:Number(x.semester),
  source_name:String(x.source_name),actor:String(x.actor),
  started_at:x.started_at,completed:!!x.completed_at,changes:Number(x.changes),
  inserted:Number(x.inserted),updated:Number(x.updated)
 }))};
}
async function changes(db,u,number){
 S.deny(['admin','teacher','affairs'],u);
 const no=Dmc.schoolNo(number);
 const row=await D.one(db,
  'SELECT id,student_no,full_name,active FROM students WHERE student_no=?',[no]);
 if(!row||(!Number(row.active)&&u.role!=='admin'))throw C.err(404,'dmc_student_not_found');
 if(!await Dmc.allowed(db,u,row.id))throw C.err(403,'forbidden');
 await ready(db);
 const history=await D.rows(db,
  'SELECT v.id,v.academic_year,v.semester,v.action,v.changed_fields_json,v.reason,'+
  'v.before_profile_json,v.after_profile_json,'+
  "DATE_FORMAT(DATE_ADD(v.created_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS at_time,"+
  'a.display_name AS actor FROM student_dmc_revisions v JOIN accounts a ON a.id=v.actor_id'+
  ' WHERE v.student_id=? ORDER BY v.id DESC LIMIT 50',[row.id]);
 return {ok:true,student:{student_no:no,full_name:String(row.full_name)},items:history.map(r=>{
  const keys=JSON.parse(r.changed_fields_json);
  const before=r.before_profile_json?JSON.parse(String(r.before_profile_json)):{};
  const after=r.after_profile_json?JSON.parse(String(r.after_profile_json)):{};
  return {
   id:Number(r.id),academic_year:Number(r.academic_year),semester:Number(r.semester),
   action:r.action,changed_fields:keys,
   // National ID is never returned in plaintext, even to the importing Admin.
   ...(u.role==='admin'?{diff:keys.filter(k=>k!=='national_id')
    .map(k=>({field:k,before:before[k]??'',after:after[k]??''}))}:{}),
   reason:r.reason||null,at_time:r.at_time,actor:r.actor
  };
 })};
}
async function restore(pool,u,body){
 admin(u);
 if(!body||Object.keys(body).sort().join(',')!=='confirm,reason,revision_id')
  throw C.err(400,'dmc_invalid_restore');
 const id=validNumber(body.revision_id),no=Dmc.schoolNo(body.confirm);
 const reason=String(body.reason||'').trim();
 if(reason.length<10||reason.length>300)throw C.err(400,'dmc_restore_reason_required');
 return D.tx(pool,async db=>{
  await ready(db);
  const revision=await D.one(db,'SELECT v.*,s.student_no FROM student_dmc_revisions v JOIN students s ON s.id=v.student_id WHERE v.id=? FOR UPDATE',[id]);
  if(!revision||String(revision.student_no)!==no)throw C.err(400,'dmc_restore_confirmation_failed');
  const last=await D.one(db,'SELECT id FROM student_dmc_revisions WHERE student_id=? AND academic_year=? AND semester=? ORDER BY id DESC LIMIT 1 FOR UPDATE',
   [revision.student_id,revision.academic_year,revision.semester]);
  if(!last||Number(last.id)!==id)throw C.err(409,'dmc_restore_not_latest');
  const old=await D.one(db,
   'SELECT id,profile_json,national_id_enc FROM student_dmc_history WHERE student_id=? AND academic_year=? AND semester=? FOR UPDATE',
   [revision.student_id,revision.academic_year,revision.semester]);
  if((old?.profile_json??null)!==(revision.after_profile_json??null)||
    (old?.national_id_enc??null)!==(revision.after_national_id_enc??null))
   throw C.err(409,'dmc_restore_stale');
  const prev=revision.before_profile_json??null,prevEnc=revision.before_national_id_enc??null;
  if(prev==null){
   if(old)await db.execute('DELETE FROM student_dmc_history WHERE id=?',[old.id]);
  }else if(old){
   await db.execute('UPDATE student_dmc_history SET profile_json=?,national_id_enc=?,updated_by=? WHERE id=?',
    [prev,prevEnc,u.id,old.id]);
  }else{
   await db.execute('INSERT INTO student_dmc_history(student_id,academic_year,semester,profile_json,national_id_enc,created_by,updated_by) VALUES(?,?,?,?,?,?,?)',
    [revision.student_id,revision.academic_year,revision.semester,prev,prevEnc,u.id,u.id]);
  }
  const fields=JSON.parse(String(revision.changed_fields_json));
  await db.execute(
   'INSERT INTO student_dmc_revisions(run_id,student_id,academic_year,semester,action,before_profile_json,after_profile_json,before_national_id_enc,after_national_id_enc,changed_fields_json,reason,actor_id) VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?)',
   [revision.student_id,revision.academic_year,revision.semester,'restore',
    revision.after_profile_json??null,prev,revision.after_national_id_enc??null,prevEnc,
    JSON.stringify(fields),reason,u.id]);
  await D.log(db,u.id,'dmc_revision_restored','student_dmc_revisions',id);
  return {ok:true,restored_revision_id:id};
 });
}
module.exports={CREATE_RUNS,CREATE_REVISIONS,schema,status,install,requestRows,assess,currentHash,compare,begin,apply,finish,runs,changes,restore};
