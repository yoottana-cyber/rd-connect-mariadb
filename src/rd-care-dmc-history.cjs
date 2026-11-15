'use strict';
// RD Care DMC history. Only school student_no is used to match the existing roster.
// National ID (DMC column C) is deliberately not stored in this feature.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const FIELDS=[
 'school_code','school_name','grade','room','gender','prefix','given_name','surname',
 'birth_date','age','weight','height','blood_type','religion','ethnicity','nationality',
 'house_no','village','road','subdistrict','district','province',
 'guardian_prefix','guardian_name','guardian_surname','guardian_occupation','guardian_relationship',
 'father_prefix','father_name','father_surname','father_occupation',
 'mother_prefix','mother_name','mother_surname','mother_occupation',
 'disadvantage','cannot_discharge'
];
const FIELDS_SET=new Set(FIELDS);
const TABLE='student_dmc_history';
const CREATE_TABLE="CREATE TABLE student_dmc_history ("+
 "id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,"+
 "student_id BIGINT UNSIGNED NOT NULL,"+
 "academic_year SMALLINT UNSIGNED NOT NULL,"+
 "semester TINYINT UNSIGNED NOT NULL,"+
 "profile_json LONGTEXT NOT NULL,"+
 "national_id_enc VARCHAR(255) NULL,"+
 "created_by BIGINT UNSIGNED NULL,"+
 "updated_by BIGINT UNSIGNED NULL,"+
 "created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,"+
 "updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,"+
 "UNIQUE KEY uq_dmc_student_term(student_id,academic_year,semester),"+
 "INDEX ix_dmc_year_term(academic_year,semester),"+
 "CONSTRAINT fk_dmc_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,"+
 "CONSTRAINT fk_dmc_creator FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE SET NULL,"+
 "CONSTRAINT fk_dmc_editor FOREIGN KEY(updated_by) REFERENCES accounts(id) ON DELETE SET NULL"+
 ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
const staff=u=>S.deny(['admin','affairs','teacher'],u);
const admin=u=>S.admin(u);
function schoolNo(value){
 if(typeof value!=='string'||!value.trim()||value.trim().length>32||
  !/^[0-9A-Za-z._/-]+$/.test(value.trim()))throw C.err(400,'dmc_invalid_student_no');
 return value.trim();
}
function period(y,s){
 const year=Number(y),semester=Number(s);
 if(!Number.isInteger(year)||year<2500||year>2700||![1,2].includes(semester))
  throw C.err(400,'dmc_invalid_term');
 return {year,semester};
}
function nationalId(value){
 if(value==null||value==='')return '';
 if(typeof value!=='string'||!/^[0-9]{13}$/.test(value))
  throw C.err(400,'dmc_invalid_national_id');
 return value;
}
function encryptionKey(env){
 if(typeof env?.RD_APP_SECRET!=='string'||env.RD_APP_SECRET.length<48)
  throw C.err(503,'dmc_encryption_key_unavailable');
 return crypto.createHash('sha256').update('rd-care-dmc-national-id-v1:')
  .update(env.RD_APP_SECRET).digest();
}
function encryptNationalId(value,env){
 if(!value)return null;
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',encryptionKey(env),iv);
 const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return 'v1:'+iv.toString('base64')+':'+cipher.getAuthTag().toString('base64')+':'+data.toString('base64');
}
function decryptNationalId(value,env){
 if(!value)return '';
 const parts=String(value).split(':');
 if(parts.length!==4||parts[0]!=='v1')throw C.err(503,'dmc_encryption_format_invalid');
 try{
  const decipher=crypto.createDecipheriv('aes-256-gcm',encryptionKey(env),Buffer.from(parts[1],'base64'));
  decipher.setAuthTag(Buffer.from(parts[2],'base64'));
  return decipher.update(Buffer.from(parts[3],'base64'),undefined,'utf8')+decipher.final('utf8');
 }catch{throw C.err(503,'dmc_decryption_failed')}
}
function profile(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!FIELDS_SET.has(k)))throw C.err(400,'dmc_invalid_profile');
 const clean={};
 for(const k of FIELDS){
  const v=value[k];
  if(v==null||v===''){clean[k]='';continue}
  if(typeof v!=='string'&&typeof v!=='number')throw C.err(400,'dmc_invalid_profile');
  const str=String(v).trim();
  if(str.length>200||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(str))
   throw C.err(400,'dmc_invalid_profile');
  clean[k]=str;
 }
 if(!clean.given_name||!clean.surname||!clean.grade)throw C.err(400,'dmc_invalid_profile');
 if(JSON.stringify(clean).length>7000)throw C.err(400,'dmc_invalid_profile');
 return clean;
}
async function schemaStatus(db){
 const cols=await D.rows(db,"SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?",[TABLE]);
 const found=new Set(cols.map(x=>String(x.column_name).toLowerCase()));
 if(!cols.length)return {installed:false,reason:'missing'};
 const required=['id','student_id','academic_year','semester','profile_json','national_id_enc','created_by','updated_by','updated_at'];
 if(required.some(k=>!found.has(k)))return {installed:false,reason:'mismatch'};
 return {installed:true};
}
async function ready(db){const status=await schemaStatus(db);if(!status.installed)throw C.err(503,'dmc_schema_'+status.reason)}
async function status(db,u){staff(u);return {ok:true,...await schemaStatus(db),can_import:u.role==='admin'}}
async function install(db,u){
 admin(u);
 const current=await schemaStatus(db);
 if(current.installed)return {ok:true,already_installed:true};
 if(current.reason!=='missing')throw C.err(409,'dmc_schema_mismatch');
 try{await db.query(CREATE_TABLE)}
 catch(e){
  if(e.code==='ER_TABLE_EXISTS_ERROR'&&(await schemaStatus(db)).installed)return {ok:true,already_installed:true};
  if(/DENIED|ACCESS/.test(String(e.code)))throw C.err(503,'dmc_install_privilege_required');
  throw C.err(503,'dmc_install_failed');
 }
 await ready(db);
 await D.log(db,u.id,'student_dmc_history_installed','student_dmc_history','setup');
 return {ok:true,installed:true};
}
async function preview(db,u,body){
 admin(u);
 if(!body||!Array.isArray(body.student_nos)||body.student_nos.length<1||body.student_nos.length>150||
  Object.keys(body).some(k=>k!=='student_nos'))throw C.err(400,'dmc_invalid_preview');
 const ids=body.student_nos.map(schoolNo);
 if(new Set(ids).size!==ids.length)throw C.err(400,'dmc_duplicate_student_no');
 const students=await D.rows(db,'SELECT student_no,full_name FROM students WHERE active=1 AND student_no IN ('+
  ids.map(()=>'?').join(',')+')',ids);
 const matches=new Map(students.map(r=>[String(r.student_no),String(r.full_name)]));
 return {ok:true,matched:ids.filter(x=>matches.has(x)),
  missing:ids.filter(x=>!matches.has(x)),names:Object.fromEntries(matches)};
}
async function write(pool,u,body,env){
 admin(u);
 if(!body||!Array.isArray(body.rows)||body.rows.length<1||body.rows.length>25||
  Object.keys(body).sort().join(',')!=='academic_year,rows,semester')
  throw C.err(400,'dmc_invalid_import');
 const p=period(body.academic_year,body.semester);
 const rows=body.rows.map(x=>{
  if(!x||typeof x!=='object'||Array.isArray(x)||
     Object.keys(x).sort().join(',')!=='national_id,profile,student_no')throw C.err(400,'dmc_invalid_import');
  return {no:schoolNo(x.student_no),national_id:nationalId(x.national_id),data:profile(x.profile)};
 });
 if(new Set(rows.map(x=>x.no)).size!==rows.length)throw C.err(400,'dmc_duplicate_student_no');
 return D.tx(pool,async db=>{
  await ready(db);
  let inserted=0,updated=0;const missing=[];
  for(const row of rows){
   const student=await D.one(db,'SELECT id FROM students WHERE student_no=? AND active=1 FOR UPDATE',[row.no]);
   if(!student){missing.push(row.no);continue}
   const old=await D.one(db,'SELECT id FROM student_dmc_history WHERE student_id=? AND academic_year=? AND semester=? FOR UPDATE',
    [student.id,p.year,p.semester]);
   const serialized=JSON.stringify(row.data),ciphertext=encryptNationalId(row.national_id,env);
   if(old){
    await db.execute('UPDATE student_dmc_history SET profile_json=?,national_id_enc=?,updated_by=? WHERE id=?',
     [serialized,ciphertext,u.id,old.id]);updated++;
   }else{
    await db.execute('INSERT INTO student_dmc_history(student_id,academic_year,semester,profile_json,national_id_enc,created_by,updated_by) VALUES(?,?,?,?,?,?,?)',
     [student.id,p.year,p.semester,serialized,ciphertext,u.id,u.id]);inserted++;
   }
  }
  if(inserted+updated)await D.log(db,u.id,'student_dmc_history_import','student_dmc_history',String(p.year)+'-'+p.semester);
  return {ok:true,inserted,updated,missing,processed:rows.length};
 });
}
async function allowed(db,u,studentId){
 staff(u);
 // All staff teachers may READ school-wide student history. Attendance edits,
 // photo management, DMC import and national-ID access remain independently protected.
 C.id(studentId);
 return true;
}
async function lookup(db,u,no,env){
 staff(u);await ready(db);
 const key=schoolNo(no);
 const student=await D.one(db,'SELECT s.id,s.student_no,s.full_name,s.roll_no,c.label AS classroom_label,s.active FROM students s LEFT JOIN classrooms c ON c.id=s.classroom_id WHERE s.student_no=? LIMIT 1',[key]);
 if(!student||(!Number(student.active)&&u.role!=='admin'))throw C.err(404,'dmc_student_not_found');
 if(!await allowed(db,u,student.id))throw C.err(403,'forbidden');
 const rows=await D.rows(db,"SELECT academic_year,semester,profile_json,national_id_enc,DATE_FORMAT(DATE_ADD(updated_at,INTERVAL 7 HOUR),'%Y-%m-%d %H:%i') AS updated_at FROM student_dmc_history WHERE student_id=? ORDER BY academic_year DESC,semester DESC LIMIT 24",[student.id]);
 return {ok:true,student:{id:Number(student.id),student_no:String(student.student_no),full_name:String(student.full_name),roll_no:Number(student.roll_no||0),classroom_label:String(student.classroom_label||'')},
  history:rows.map(r=>({academic_year:Number(r.academic_year),semester:Number(r.semester),
   profile:JSON.parse(String(r.profile_json)),
   ...(u.role==='admin'?{national_id:decryptNationalId(r.national_id_enc,env)}:{}),
   updated_at:String(r.updated_at)}))};
}
// Uses the ACTIVE school roster, not the old grade/room saved in DMC files.
// Teachers, Admin and student-affairs can browse all current classrooms.
// Student/guardian accounts have no access to these endpoints.
async function classrooms(db,u){
 staff(u);
 const rows=await D.rows(db,
  'SELECT id,grade,room,label FROM classrooms WHERE active=1 ORDER BY grade,room,id');
 return {ok:true,items:rows.map(r=>({
  id:Number(r.id),grade:Number(r.grade),room:Number(r.room),label:String(r.label||'')
 }))};
}
async function roster(db,u,classroomId){
 staff(u);
 const roomId=C.id(classroomId);
 const room=await D.one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 LIMIT 1',[roomId]);
 if(!room)throw C.err(404,'dmc_classroom_not_found');
 const rows=await D.rows(db,'SELECT student_no,full_name,roll_no FROM students '+
  'WHERE classroom_id=? AND active=1 ORDER BY roll_no,student_no LIMIT 501',[roomId]);
 if(rows.length>500)throw C.err(409,'dmc_classroom_too_large');
 return {ok:true,classroom_id:roomId,items:rows.map(r=>({
  student_no:String(r.student_no),full_name:String(r.full_name),
  roll_no:Number(r.roll_no||0)
 }))};
}
async function search(db,u,query){
 staff(u);
 const q=String(query||'').trim();
 if(q.length<2||q.length>60)throw C.err(400,'dmc_invalid_search');
 const args=['%'+q+'%','%'+q+'%'];
 const where="WHERE s.active=1 AND (s.student_no LIKE ? OR s.full_name LIKE ?)";
 const rows=await D.rows(db,'SELECT s.student_no,s.full_name,c.label AS classroom_label FROM students s LEFT JOIN classrooms c ON c.id=s.classroom_id '+where+' ORDER BY c.grade,c.room,s.roll_no,s.student_no LIMIT 30',args);
 return {ok:true,items:rows.map(r=>({student_no:String(r.student_no),full_name:String(r.full_name),classroom_label:String(r.classroom_label||'')}))};
}
module.exports={FIELDS,CREATE_TABLE,schoolNo,nationalId,encryptNationalId,decryptNationalId,period,profile,schemaStatus,status,install,preview,write,lookup,search,classrooms,roster,allowed};
