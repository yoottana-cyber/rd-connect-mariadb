'use strict';
const crypto=require('node:crypto'),C=require('./core.cjs');
const POLICY='face-enrollment-v1',MAX_BYTES=180*1024;
function enabled(env){return env?.RD_FACE_ENROLLMENT_ENABLED==='1'}
function admin(u){if(u?.role!=='admin')throw C.err(403,'face_enrollment_admin_required')}
function validKey(env){return /^[a-f0-9]{64}$/i.test(String(env?.RD_FACE_ENROLLMENT_KEY||''))}
function guard(u,env){
 admin(u);
 if(!enabled(env))throw C.err(403,'face_enrollment_disabled');
 if(!validKey(env))throw C.err(503,'face_enrollment_key_missing');
}
function strictDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))
  throw C.err(400,'invalid_consent_date');
 const ms=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)
  throw C.err(400,'invalid_consent_date');
 return {text:value,ms};
}
function validate(body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw C.err(400,'invalid_enrollment');
 const studentId=C.id(body.student_id);
 if(body.guardian_consent_verified!==true||body.student_assent_verified!==true||
    body.purpose_acknowledged!==true)
  throw C.err(400,'guardian_consent_student_assent_required');
 const ref=String(body.consent_reference||'').trim();
 if(!/^[a-zA-Z0-9ก-๙ _./-]{6,100}$/.test(ref))throw C.err(400,'consent_reference_required');
 const signed=strictDate(body.consent_date),expires=strictDate(body.expires_on);
 const now=C.bkkNow().day; // School-local calendar date, not UTC rollover.
 if(signed.text>now||expires.text<=now||expires.ms-signed.ms<=0||
    expires.ms-signed.ms>366*86400000)throw C.err(400,'consent_window_invalid');
 const value=body.sample_base64;
 if(typeof value!=='string'||value.length>Math.ceil(MAX_BYTES/3)*4+4||
   value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))
  throw C.err(400,'invalid_face_sample');
 const sample=Buffer.from(value,'base64');
 if(sample.length<3000||sample.length>MAX_BYTES||sample[0]!==255||
   sample[1]!==216||sample.at(-2)!==255||sample.at(-1)!==217)
  throw C.err(400,'jpeg_sample_required');
 return {studentId,ref,signed:signed.text,expires:expires.text,sample};
}
function seal(sample,id,env){
 const nonce=crypto.randomBytes(12);
 const cipher=crypto.createCipheriv('aes-256-gcm',Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),nonce);
 cipher.setAAD(Buffer.from('rd-care-face-enrollment-v1:'+id));
 const ciphertext=Buffer.concat([cipher.update(sample),cipher.final()]);
 return {ciphertext,nonce,tag:cipher.getAuthTag(),
  sha256:crypto.createHash('sha256').update(sample).digest('hex')};
}
async function status(db,u,env,studentId=null){
 admin(u);
 if(!enabled(env))return {enabled:false,reason:'feature_disabled'};
 if(!validKey(env))return {enabled:false,reason:'encryption_key_missing'};
 if(studentId==null)return {enabled:true,policy:POLICY,recognition_enabled:false};
 const [rows]=await db.execute('SELECT student_id,status,consent_reference,consent_date,expires_on,created_at,updated_at,revoked_at,'+
  '(sample_cipher IS NOT NULL AND sample_nonce IS NOT NULL AND sample_tag IS NOT NULL) AS sample_present '+
  'FROM face_enrollments WHERE student_id=? LIMIT 1',[C.id(studentId)]);
 const record=rows?.[0]||null;
 // Return proof of a complete encrypted record, never the sample, hash or key.
 if(record)record.sample_present=Number(record.sample_present)===1;
 return {enabled:true,policy:POLICY,recognition_enabled:false,record};
}
async function register(db,u,body,env){
 guard(u,env);
 const v=validate(body);
 const [student]=await db.execute('SELECT id FROM students WHERE id=? AND active=1 LIMIT 1',[v.studentId]);
 if(!student?.length)throw C.err(404,'student_not_active');
 const box=seal(v.sample,v.studentId,env);
 const query='INSERT INTO face_enrollments (student_id,sample_cipher,sample_nonce,sample_tag,sample_sha256,consent_reference,consent_date,expires_on,policy_version,status,created_by,updated_by,revoked_at) VALUES(?,?,?,?,?,?,?,?,?,\'pending_review\',?,?,NULL) ON DUPLICATE KEY UPDATE sample_cipher=VALUES(sample_cipher),sample_nonce=VALUES(sample_nonce),sample_tag=VALUES(sample_tag),sample_sha256=VALUES(sample_sha256),consent_reference=VALUES(consent_reference),consent_date=VALUES(consent_date),expires_on=VALUES(expires_on),policy_version=VALUES(policy_version),status=\'pending_review\',updated_by=VALUES(updated_by),revoked_at=NULL';
 await db.beginTransaction();
 try{
  await db.execute(query,[v.studentId,box.ciphertext,box.nonce,box.tag,box.sha256,v.ref,v.signed,v.expires,POLICY,u.id,u.id]);
  await db.execute('INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,?,?)',[v.studentId,u.id,'sample_registered']);
  await db.commit();
 }catch(error){await db.rollback();throw error}
 return {ok:true,student_id:v.studentId,status:'pending_review',recognition_enabled:false};
}
async function revoke(db,u,body,env){
 guard(u,env);
 const sid=C.id(body?.student_id);
 await db.beginTransaction();
 try{
  const [result]=await db.execute('UPDATE face_enrollments SET sample_cipher=NULL,sample_nonce=NULL,sample_tag=NULL,sample_sha256=NULL,status=\'revoked\',revoked_at=UTC_TIMESTAMP(),updated_by=? WHERE student_id=? AND status<>\'revoked\'',[u.id,sid]);
  if(!result?.affectedRows)throw C.err(404,'face_enrollment_not_found');
  await db.execute('INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,?,?)',[sid,u.id,'sample_revoked']);
  await db.commit();
 }catch(error){await db.rollback();throw error}
 return {ok:true,student_id:sid,status:'revoked'};
}
// Server-side expiry cleanup. The original ciphertext is irreversibly removed
// from the live table; organizations must also apply backup retention policy.
async function pruneExpired(db,limit=200){
 const n=Math.min(200,Math.max(1,Number(limit)||200));
 await db.beginTransaction();
 try{
  const [rows]=await db.execute('SELECT student_id FROM face_enrollments WHERE expires_on<? AND status=\'pending_review\' ORDER BY expires_on LIMIT '+n+' FOR UPDATE',[C.bkkNow().day]);
  const ids=rows.map(r=>Number(r.student_id));
  for(const sid of ids){
   await db.execute('UPDATE face_enrollments SET sample_cipher=NULL,sample_nonce=NULL,sample_tag=NULL,sample_sha256=NULL,status=\'expired\',revoked_at=UTC_TIMESTAMP() WHERE student_id=?',[sid]);
   await db.execute('INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,NULL,?)',[sid,'sample_expired']);
  }
  await db.commit();
  return {expired:ids.length};
 }catch(error){await db.rollback();throw error}
}
module.exports={enabled,guard,validate,seal,status,register,revoke,pruneExpired,POLICY};
