'use strict';
// RD Care facial *candidate* recognition: Admin-only, opt-in, no attendance writes.
// The model runs locally in an authorized browser. Server stores ONLY AES-GCM
// encrypted descriptors and does bounded comparison. Result is never identity proof.
const crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const C=require('./core.cjs');
const FaceEnroll=require('./rd-care-face-enrollment.cjs');
// Bump descriptor version: older 128-D records must never mix with the actual
// 1024-D HSE FaceRes embeddings emitted by Human 3.3.6.
const MODEL='human-faceres-3.3.6-1024-v2',DIMS=1024,MAX_GALLERY=2500;
const lastMatchByActor=new Map();
const hex64=x=>/^[a-f0-9]{64}$/i.test(String(x||''));
function enabled(env){return env?.RD_FACE_RECOGNITION_ENABLED==='1'&&env?.RD_FACE_ENROLLMENT_ENABLED==='1'}
function guard(actor,env){
 if(actor?.role!=='admin')throw C.err(403,'face_recognition_admin_required');
 if(!enabled(env))throw C.err(403,'face_recognition_disabled');
 if(!hex64(env.RD_FACE_ENROLLMENT_KEY))throw C.err(503,'face_enrollment_key_missing');
}
function descriptor(body){
 if(!body||body.model_version!==MODEL||!Array.isArray(body.embedding)||
    body.embedding.length!==DIMS)throw C.err(400,'face_descriptor_invalid');
 const values=body.embedding;
 let square=0;
 for(let i=0;i<DIMS;i++){
  const n=values[i];
  if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>100)
   throw C.err(400,'face_descriptor_invalid');
  square+=n*n;
 }
 if(square<1e-8||square>1e7)throw C.err(400,'face_descriptor_invalid');
 return values;
}
function consent(body){
 if(body?.recognition_guardian_consent_verified!==true||
    body?.recognition_student_assent_verified!==true||
    body?.recognition_purpose_acknowledged!==true)
  throw C.err(400,'face_recognition_specific_consent_required');
 const ref=String(body.recognition_consent_reference||'').trim();
 if(!/^[a-zA-Z0-9ก-๙ _./-]{6,100}$/.test(ref))
  throw C.err(400,'face_recognition_consent_reference_required');
 const signed=C.ymd(body.recognition_consent_date);
 const expires=C.ymd(body.recognition_expires_on),today=C.bkkNow().day;
 if(signed>today||expires<=today||expires<=signed||
    (Date.parse(expires)-Date.parse(signed))>366*86400000)
  throw C.err(400,'face_recognition_consent_window_invalid');
 return {ref,signed,expires};
}
function seal(v,id,sourceHash,env){
 const nonce=crypto.randomBytes(12);
 const cipher=crypto.createCipheriv('aes-256-gcm',
  Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),nonce);
 cipher.setAAD(Buffer.from('rd-face-descriptor-v1:'+id+':'+MODEL+':'+sourceHash));
 const bytes=Buffer.from(JSON.stringify(v),'utf8');
 const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]);
 bytes.fill(0);
 return {ciphertext,nonce,tag:cipher.getAuthTag()};
}
function unseal(row,env){
 const decipher=crypto.createDecipheriv('aes-256-gcm',
  Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),row.descriptor_nonce);
 decipher.setAAD(Buffer.from('rd-face-descriptor-v1:'+row.student_id+':'+MODEL+':'+row.source_sample_sha256));
 decipher.setAuthTag(row.descriptor_tag);
 const bytes=Buffer.concat([decipher.update(row.descriptor_cipher),decipher.final()]);
 try {
  const v=JSON.parse(bytes.toString('utf8'));
  descriptor({embedding:v,model_version:MODEL});
  return v;
 }finally{bytes.fill(0)}
}
// Human FaceRes similarity semantics: Euclidean sum, 25x multiplier,
// normalised into 0.2..0.8. Not an identity probability and not a universal
// face threshold. Always show as "candidate requiring human verification".
// Keep full-precision squared Euclidean distance for ranking.
 // Human's displayed normalized similarity can saturate at 1.0 for multiple
 // different pupils and must never be used to sort or compare runner-ups.
function distanceSquared(a,b){
 if(a.length!==DIMS||b.length!==DIMS)return Number.POSITIVE_INFINITY;
 let sum=0;
 for(let i=0;i<DIMS;i++){const diff=a[i]-b[i];sum+=diff*diff}
 return Number.isFinite(sum)?sum:Number.POSITIVE_INFINITY;
}
function similarity(a,b){
 const sum=distanceSquared(a,b);
 if(!Number.isFinite(sum))return 0;
 const dist=Math.round(100*25*sum)/100;
 if(dist===0)return 1;
 return Math.max(0,Math.min(1,(1-Math.sqrt(dist)/100-0.2)/0.6));
}
function gateThresholds(env){
 const threshold=Number(env.RD_FACE_MATCH_SUGGEST_THRESHOLD??'0.78');
 const margin=Number(env.RD_FACE_MATCH_SUGGEST_MARGIN??'0.08');
 if(!Number.isFinite(threshold)||threshold<0.7||threshold>0.98||
    !Number.isFinite(margin)||margin<0.05||margin>0.25)
  throw C.err(503,'face_recognition_threshold_invalid');
 return {threshold,margin};
}
// Admin-only, read-only readiness API: classify recoverable installation
// issues without sending stack traces, encryption key, or database details.
const MODEL_FILES=[
 ['human.js',100000],
 ['blazeface.json',500],['blazeface.bin',1000],
 ['facemesh.json',500],['facemesh.bin',1000],
 ['faceres.json',500],['faceres.bin',1000]
];
async function checkReadiness(db,env,statFile=fs.statSync){
 if(!enabled(env))return {enabled:false,reason:'feature_disabled'};
 if(!hex64(env.RD_FACE_ENROLLMENT_KEY))
  return {enabled:false,reason:'encryption_key_missing'};
 let limits;
 try{limits=gateThresholds(env)}
 catch(error){
  if(error.code==='face_recognition_threshold_invalid')
   return {enabled:false,reason:'threshold_invalid'};
  throw error;
 }
 try{
  // Tests both the table and the independent consent expiry column.
  // A table that was only partially migrated is not considered ready.
  await db.execute(
   'SELECT student_id,recognition_expires_on,descriptor_cipher,model_version '+
   'FROM face_recognition_templates LIMIT 0');
 }catch(error){
  if(error?.code==='ER_NO_SUCH_TABLE')
   return {enabled:false,reason:'schema_missing'};
  if(error?.code==='ER_BAD_FIELD_ERROR')
   return {enabled:false,reason:'schema_outdated'};
  throw error;
 }
 const root=path.resolve(__dirname,'rd-care-human-assets');
 const missing=MODEL_FILES.filter(([filename,minBytes])=>{
  try{
   const file=statFile(path.join(root,filename));
   return !file.isFile()||file.size<minBytes;
  }catch{return true}
 }).map(([filename])=>filename);
 if(missing.length)
  return {enabled:false,reason:'model_assets_missing',missing_files:missing};
 return {enabled:true,model_version:MODEL,dimensions:DIMS,
  attendance_write:false,display_only:true,requires_staff_confirmation:false,
  threshold:limits.threshold};
}
async function status(db,actor,env,studentId=null){
 if(actor?.role!=='admin')throw C.err(403,'face_recognition_admin_required');
 const ready=await checkReadiness(db,env);
 if(!ready.enabled||studentId==null)return ready;
 const id=C.id(studentId);
 const [rows]=await db.execute(
  "SELECT f.status,DATE_FORMAT(f.expires_on,'%Y-%m-%d') AS expires_on,"+
  "(t.student_id IS NOT NULL) AS trained "+
  "FROM face_enrollments f LEFT JOIN face_recognition_templates t ON t.student_id=f.student_id "+
  "AND t.source_sample_sha256=f.sample_sha256 AND t.model_version=? "+
  "AND t.recognition_expires_on>=? AND t.dimensions=? "+
  "WHERE f.student_id=? LIMIT 1",[MODEL,C.bkkNow().day,DIMS,id]);
 const row=rows?.[0];
 return {...ready,
  approved:row?.status==='approved'&&String(row?.expires_on).slice(0,10)>=C.bkkNow().day,
  trained:Number(row?.trained)===1};
}
// Single Admin action: validate a fresh, explicitly reviewed face and BOTH
// consent purposes, then atomically register the photo + encrypted descriptor.
// A missing model, consent or DB table prevents a half-registered record.
async function registerReady(db,actor,body,env,readiness=checkReadiness){
 guard(actor,env);
 // Reject missing recognition permission before even decoding the JPEG sample.
 const permission=consent(body),vector=descriptor(body);
 const enrollment=FaceEnroll.validate(body);
 if(body?.operator_identity_verified!==true)
  throw C.err(400,'face_operator_identity_confirmation_required');
 // One document can cover both purposes only if the operator verifies that it
 // explicitly covers biometric recognition; photo-only consent never suffices.
 if(body?.combined_purpose_document_verified!==true||
    permission.ref!==enrollment.ref||permission.signed!==enrollment.signed||
    permission.expires!==enrollment.expires)
  throw C.err(400,'face_recognition_consent_not_linked');
 const status=await readiness(db,env);
 if(!status.enabled)throw C.err(409,'face_recognition_not_ready');
 const id=enrollment.studentId;
 await db.beginTransaction();
 try{
  const [students]=await db.execute(
   'SELECT id FROM students WHERE id=? AND active=1 LIMIT 1 FOR UPDATE',[id]);
  if(!students?.length)throw C.err(404,'student_not_active');
  const photo=FaceEnroll.seal(enrollment.sample,id,env);
  const template=seal(vector,id,photo.sha256,env);
  await db.execute(
   "INSERT INTO face_enrollments (student_id,sample_cipher,sample_nonce,sample_tag,"+
   "sample_sha256,consent_reference,consent_date,expires_on,policy_version,status,"+
   "created_by,updated_by,revoked_at) VALUES(?,?,?,?,?,?,?,?,?,'approved',?,?,NULL) "+
   "ON DUPLICATE KEY UPDATE sample_cipher=VALUES(sample_cipher),"+
   "sample_nonce=VALUES(sample_nonce),sample_tag=VALUES(sample_tag),"+
   "sample_sha256=VALUES(sample_sha256),consent_reference=VALUES(consent_reference),"+
   "consent_date=VALUES(consent_date),expires_on=VALUES(expires_on),"+
   "policy_version=VALUES(policy_version),status='approved',"+
   "updated_by=VALUES(updated_by),revoked_at=NULL",
   [id,photo.ciphertext,photo.nonce,photo.tag,photo.sha256,
    enrollment.ref,enrollment.signed,enrollment.expires,FaceEnroll.POLICY,
    actor.id,actor.id]);
  await db.execute(
   "INSERT INTO face_recognition_templates(student_id,descriptor_cipher,descriptor_nonce,"+
   "descriptor_tag,source_sample_sha256,model_version,dimensions,"+
   "recognition_consent_reference,recognition_consent_date,recognition_expires_on,"+
   "consent_policy_version,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) "+
   "ON DUPLICATE KEY UPDATE descriptor_cipher=VALUES(descriptor_cipher),"+
   "descriptor_nonce=VALUES(descriptor_nonce),descriptor_tag=VALUES(descriptor_tag),"+
   "source_sample_sha256=VALUES(source_sample_sha256),"+
   "model_version=VALUES(model_version),dimensions=VALUES(dimensions),"+
   "recognition_consent_reference=VALUES(recognition_consent_reference),"+
   "recognition_consent_date=VALUES(recognition_consent_date),"+
   "recognition_expires_on=VALUES(recognition_expires_on),"+
   "consent_policy_version=VALUES(consent_policy_version),"+
   "created_by=VALUES(created_by)",
   [id,template.ciphertext,template.nonce,template.tag,photo.sha256,MODEL,DIMS,
    permission.ref,permission.signed,permission.expires,'face-recognition-v1',actor.id]);
  for(const event of ['sample_registered','sample_approved','descriptor_registered']){
   await db.execute('INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,?,?)',
    [id,actor.id,event]);
  }
  await db.commit();
 }catch(error){await db.rollback();throw error}
 finally{enrollment.sample.fill(0)}
 return {ok:true,student_id:id,status:'approved',trained:true,
  model_version:MODEL,attendance_written:false,requires_staff_confirmation:true};
}
async function enroll(db,actor,body,env){
 guard(actor,env);
 const id=C.id(body?.student_id),vector=descriptor(body);
 const permission=consent(body);
 await db.beginTransaction();
 try{
  const [rows]=await db.execute(
   "SELECT sample_sha256,DATE_FORMAT(expires_on,'%Y-%m-%d') AS expires_on "+
   "FROM face_enrollments WHERE student_id=? "+
   "AND status='approved' AND expires_on>=? AND sample_cipher IS NOT NULL "+
   "AND sample_nonce IS NOT NULL AND sample_tag IS NOT NULL LIMIT 1 FOR UPDATE",
   [id,C.bkkNow().day]);
  const sourceHash=rows?.[0]?.sample_sha256;
  if(!hex64(sourceHash))throw C.err(409,'face_approval_required');
  if(permission.expires>String(rows[0].expires_on).slice(0,10))
   throw C.err(400,'face_recognition_consent_exceeds_source');
  const box=seal(vector,id,sourceHash,env);
  await db.execute(
   "INSERT INTO face_recognition_templates(student_id,descriptor_cipher,descriptor_nonce,"+
   "descriptor_tag,source_sample_sha256,model_version,dimensions,"+
   "recognition_consent_reference,recognition_consent_date,recognition_expires_on,"+
   "consent_policy_version,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) "+
   "ON DUPLICATE KEY UPDATE descriptor_cipher=VALUES(descriptor_cipher),"+
   "descriptor_nonce=VALUES(descriptor_nonce),descriptor_tag=VALUES(descriptor_tag),"+
   "source_sample_sha256=VALUES(source_sample_sha256),"+
   "model_version=VALUES(model_version),dimensions=VALUES(dimensions),"+
   "recognition_consent_reference=VALUES(recognition_consent_reference),"+
   "recognition_consent_date=VALUES(recognition_consent_date),"+
   "recognition_expires_on=VALUES(recognition_expires_on),"+
   "consent_policy_version=VALUES(consent_policy_version),created_by=VALUES(created_by)",
   [id,box.ciphertext,box.nonce,box.tag,sourceHash,MODEL,DIMS,
    permission.ref,permission.signed,permission.expires,'face-recognition-v1',actor.id]);
  await db.execute(
   'INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,?,?)',
   [id,actor.id,'descriptor_registered']);
  await db.commit();
 }catch(error){await db.rollback();throw error}
 return {ok:true,student_id:id,model_version:MODEL,trained:true,
  attendance_write:false,recognition_enabled:true};
}
async function match(db,actor,body,env){
 // Preserve the original single-face API for existing Admin clients.
 const batch=await matchBatch(db,actor,{
  model_version:body?.model_version,
  faces:[{embedding:body?.embedding}],
  student_id:body?.student_id,person_id:body?.person_id
 },env);
 return batch.matches[0];
}
// A single bounded request compares up to four visible faces against ONE
// consent-filtered encrypted gallery. This avoids bypassing the per-Admin
// rate limit and loading the gallery multiple times for the same video frame.
async function matchBatch(db,actor,body,env){
 guard(actor,env);
 if(body?.student_id!=null||body?.person_id!=null)
  throw C.err(400,'face_scan_identity_disallowed');
 if(body?.model_version!==MODEL||!Array.isArray(body.faces)||
    body.faces.length<1||body.faces.length>4)
  throw C.err(400,'face_scan_batch_invalid');
 const probes=body.faces.map(item=>{
  if(!item||item.student_id!=null||item.person_id!=null)
   throw C.err(400,'face_scan_identity_disallowed');
  return descriptor({model_version:MODEL,embedding:item.embedding});
 });
 const {threshold,margin}=gateThresholds(env);
 // Privacy/security: a single process guard limits work from one Admin account.
 const key=String(actor.id),now=Date.now(),previous=lastMatchByActor.get(key)||0;
 if(now-previous<2500)throw C.err(429,'face_scan_rate_limited');
 if(lastMatchByActor.size>200)lastMatchByActor.clear();
 lastMatchByActor.set(key,now);
 const [rows]=await db.execute(
  "SELECT t.student_id,t.descriptor_cipher,t.descriptor_nonce,t.descriptor_tag,"+
  "t.source_sample_sha256,s.student_no,s.full_name,s.roll_no,c.label AS classroom_label "+
  "FROM face_recognition_templates t "+
  "JOIN face_enrollments f ON f.student_id=t.student_id "+
  "AND f.sample_sha256=t.source_sample_sha256 AND f.status='approved' "+
  "AND f.expires_on>=? AND t.recognition_expires_on>=? "+
  "AND f.sample_cipher IS NOT NULL "+
  "JOIN students s ON s.id=t.student_id AND s.active=1 "+
  "JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 "+
  "WHERE t.model_version=? AND t.dimensions=? "+
  "ORDER BY t.student_id LIMIT "+(MAX_GALLERY+1),
  [C.bkkNow().day,C.bkkNow().day,MODEL,DIMS]);
 if(rows.length>MAX_GALLERY)throw C.err(409,'face_gallery_too_large');
 // A common operational problem is that photo enrollment completed, but
 // templates belong to the old 128D model (or were never generated). Do not
 // guess identities. Return aggregate Admin-only counts to explain the reason.
 let emptyGallery=null;
 if(rows.length===0){
  const [counts]=await db.execute(
   "SELECT COUNT(*) AS approved_photos,"+
   "COALESCE(SUM(CASE WHEN t.student_id IS NOT NULL AND "+
   "(t.model_version<>? OR t.dimensions<>?) THEN 1 ELSE 0 END),0) AS incompatible_templates "+
   "FROM face_enrollments f "+
   "JOIN students s ON s.id=f.student_id AND s.active=1 "+
   "JOIN classrooms c ON c.id=s.classroom_id AND c.active=1 "+
   "LEFT JOIN face_recognition_templates t ON t.student_id=f.student_id "+
   "AND t.source_sample_sha256=f.sample_sha256 "+
   "AND t.recognition_expires_on>=? "+
   "WHERE f.status='approved' AND f.expires_on>=? "+
   "AND f.sample_cipher IS NOT NULL",
   [MODEL,DIMS,C.bkkNow().day,C.bkkNow().day]);
  emptyGallery={
   approved_photos:Math.max(0,Number(counts?.[0]?.approved_photos)||0),
   incompatible_templates:Math.max(0,Number(counts?.[0]?.incompatible_templates)||0)
  };
 }
 // Decrypt each authorized, enrolled descriptor only once per frame.
 const gallery=[];
 for(const row of rows){
  try{gallery.push({row,vector:unseal(row,env)})}
  catch{/* A corrupted biometric descriptor cannot qualify. */}
 }
 const matches=probes.map(probe=>{
  let best=null,second=null;
  for(const record of gallery){
   const row=record.row;
   const distance=distanceSquared(probe,record.vector);
   if(!Number.isFinite(distance))continue;
   const score=similarity(probe,record.vector);
   const point={row,score,distance};
   // Rank by unrounded distance rather than normalized/clamped similarity.
   if(!best||distance<best.distance){second=best;best=point}
   else if(!second||distance<second.distance)second=point;
  }
  const score=best?.score||0;
  // Relative L2 separation avoids rejecting an unmistakable closest match
  // merely because both Human display scores clamp to 1.0. This does not
  // replace the minimum matching threshold or the need for independent identity checks.
  const gap=best?second?
   (Math.sqrt(second.distance)-Math.sqrt(best.distance))/
    Math.max(Math.sqrt(second.distance),1e-9):1:0;
  const credible=score>=threshold&&gap>=margin;
  const student=credible?best.row:null;
  // Never return the identity or descriptor of a weak/ambiguous match.
  const reason=credible?'candidate':
   !rows.length?(emptyGallery?.incompatible_templates?'model_migration_needed':
    emptyGallery?.approved_photos?'descriptor_not_registered':'no_approved_faces'):
   score<threshold?'below_threshold':'ambiguous_match';
  return {ok:true,model_version:MODEL,
   outcome:credible?'candidate':'unknown',reason,
   requires_staff_confirmation:false,
   attendance_written:false,students_compared:gallery.length,
   approved_photos:emptyGallery?.approved_photos??null,
   incompatible_templates:emptyGallery?.incompatible_templates??null,
   threshold,required_margin:margin,
   relative_distance_margin:Math.round(gap*1000)/1000,
   similarity:Math.round(score*1000)/1000,
   second_similarity:Math.round((second?.score||0)*1000)/1000,
   candidate:student?{id:Number(student.student_id),student_no:student.student_no,
    full_name:student.full_name,classroom_label:student.classroom_label,
    roll_no:student.roll_no}:null};
 });
 // Two visible faces MUST NOT receive the same pupil identity. Without this
 // rule a single template could label two different people simultaneously.
 const occurrence=new Map();
 for(const item of matches)if(item.candidate?.id!=null)
  occurrence.set(item.candidate.id,(occurrence.get(item.candidate.id)||0)+1);
 for(const item of matches){
  if(item.candidate&&occurrence.get(item.candidate.id)>1){
   item.candidate=null;item.outcome='unknown';item.reason='duplicate_face_assignment';
  }
 }
 return {ok:true,model_version:MODEL,faces_processed:probes.length,
  students_compared:gallery.length,matches,attendance_written:false,
  requires_staff_confirmation:false};
}
async function reference(db,actor,env,body){
 guard(actor,env);
 const id=C.id(body?.student_id);
 const permission=consent(body);
 const [rows]=await db.execute(
  "SELECT sample_cipher,sample_nonce,sample_tag,sample_sha256,"+
  "DATE_FORMAT(expires_on,'%Y-%m-%d') AS expires_on "+
  "FROM face_enrollments WHERE student_id=? AND status='approved' "+
  "AND expires_on>=? LIMIT 1",[id,C.bkkNow().day]);
 const row=rows?.[0];
 if(!row?.sample_cipher||!row?.sample_nonce||!row?.sample_tag||!hex64(row.sample_sha256))
  throw C.err(409,'face_approval_required');
 if(permission.expires>String(row.expires_on).slice(0,10))
  throw C.err(400,'face_recognition_consent_exceeds_source');
 let jpeg;
 try{
  const decipher=crypto.createDecipheriv('aes-256-gcm',
   Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),row.sample_nonce);
  decipher.setAAD(Buffer.from('rd-care-face-enrollment-v1:'+id));
  decipher.setAuthTag(row.sample_tag);
  jpeg=Buffer.concat([decipher.update(row.sample_cipher),decipher.final()]);
 }catch{throw C.err(409,'face_sample_decryption_failed')}
 const hash=crypto.createHash('sha256').update(jpeg).digest('hex');
 if(hash!==row.sample_sha256||jpeg.length<3000||jpeg.length>180*1024||
    jpeg[0]!==255||jpeg[1]!==216||jpeg.at(-2)!==255||jpeg.at(-1)!==217)
  throw C.err(409,'face_sample_corrupt');
 const image=jpeg.toString('base64');
 jpeg.fill(0);
 return {student_id:id,mime:'image/jpeg',sample_base64:image,temporary:true};
}
async function revoke(db,actor,body){
 if(actor?.role!=='admin')throw C.err(403,'face_recognition_admin_required');
 const id=C.id(body?.student_id);
 await db.beginTransaction();
 try{
  const [result]=await db.execute(
   'DELETE FROM face_recognition_templates WHERE student_id=?',[id]);
  if(result?.affectedRows){
   await db.execute(
    'INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,?,?)',
    [id,actor.id,'descriptor_revoked']);
  }
  await db.commit();
 }catch(error){await db.rollback();throw error}
 return {ok:true,student_id:id,trained:false,attendance_write:false};
}
// Manual retention task: expire templates independently of source-image expiry.
async function pruneExpired(db,limit=200){
 const size=Math.max(1,Math.min(200,Number(limit)||200));
 await db.beginTransaction();
 try{
  const today=C.bkkNow().day;
  const [rows]=await db.execute(
   "SELECT t.student_id FROM face_recognition_templates t "+
   "LEFT JOIN face_enrollments f ON f.student_id=t.student_id "+
   "WHERE t.recognition_expires_on<? OR f.student_id IS NULL OR "+
   "f.status<>'approved' OR f.expires_on<? OR "+
   "NOT(f.sample_sha256 <=> t.source_sample_sha256) "+
   "ORDER BY t.student_id LIMIT "+size+" FOR UPDATE",[today,today]);
  const ids=(rows||[]).map(x=>C.id(x.student_id));
  if(ids.length){
   await db.execute('DELETE FROM face_recognition_templates WHERE student_id IN ('+
    ids.map(()=>'?').join(',')+')',ids);
   for(const id of ids)await db.execute(
    'INSERT INTO face_enrollment_audit(student_id,actor_id,event_name) VALUES(?,NULL,?)',
    [id,'descriptor_expired']);
  }
  await db.commit();
  return {expired:ids.length};
 }catch(error){await db.rollback();throw error}
}
module.exports={MODEL,DIMS,MAX_GALLERY,enabled,guard,descriptor,consent,
 distanceSquared,similarity,seal,unseal,checkReadiness,status,registerReady,enroll,match,matchBatch,reference,revoke,pruneExpired};
