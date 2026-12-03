'use strict';
const crypto=require('node:crypto'),C=require('./core.cjs'),S=require('./service.cjs');
const {consent}=require('./rd-care-face-recognition.cjs');
const model='faceapi-1.7.15-128';
function vector(values){
 if(!Array.isArray(values)||values.length!==128||!values.every(n=>Number.isFinite(n)&&Math.abs(n)<=10)||!values.some(n=>n!==0))
  throw C.err(400,'invalid_face_vector');
 const bytes=Buffer.alloc(512);
 values.forEach((n,i)=>bytes.writeFloatLE(n,i*4));
 return bytes;
}
function crypt(key,id,nonce,tag){
 const fn=tag?crypto.createDecipheriv:crypto.createCipheriv;
 const cipher=fn('aes-256-gcm',key,nonce);
 cipher.setAAD(Buffer.from(model+':'+id));
 if(tag)cipher.setAuthTag(tag);
 return cipher;
}
async function handle(db,u,env,action,body){
 if(env.RD_FACE_DAILY_STORE_ENABLED!=='1')throw C.err(403,'daily_store_disabled');
 if(!/^[0-9a-f]{64}$/i.test(env.RD_FACE_ENROLLMENT_KEY||''))throw C.err(503,'face_enrollment_key_missing');
 S.staff(u);
 const room=C.id(body.classroom_id);
 await S.teacherRoom(db,u,room,'daily');
 const key=Buffer.from(env.RD_FACE_ENROLLMENT_KEY,'hex'),today=C.bkkNow().day;
 if(action==='register'||action==='remove'){
  S.admin(u);
  const id=C.id(body.student_id);
  const [students]=await db.execute('SELECT id FROM students WHERE id=? AND classroom_id=? AND active=1',[id,room]);
  if(!students.length)throw C.err(403,'student_not_in_room');
  if(action==='remove'){
   await db.execute('DELETE t FROM face_daily_templates t JOIN students s ON s.id=t.student_id WHERE s.id=? AND s.classroom_id=?',[id,room]);
   return {ok:true};
  }
  const permission=consent(body),bytes=vector(body.embedding),nonce=crypto.randomBytes(12);
  const cipher=crypt(key,id,nonce);
  const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);bytes.fill(0);
  const [result]=await db.execute('INSERT INTO face_daily_templates (student_id,encrypted_vector,nonce,auth_tag,consent_ref,signed_on,expires_on,registered_by) SELECT id,?,?,?,?,?,?,? FROM students WHERE id=? AND classroom_id=? AND active=1 ON DUPLICATE KEY UPDATE encrypted_vector=VALUES(encrypted_vector),nonce=VALUES(nonce),auth_tag=VALUES(auth_tag),consent_ref=VALUES(consent_ref),signed_on=VALUES(signed_on),expires_on=VALUES(expires_on),registered_by=VALUES(registered_by)',[encrypted,nonce,cipher.getAuthTag(),permission.ref,permission.signed,permission.expires,u.id,id,room]);
  if(!result.affectedRows)throw C.err(409,'student_not_in_room');
  return {ok:true};
 }
 const from=' FROM face_daily_templates t JOIN students s ON s.id=t.student_id WHERE s.classroom_id=? AND s.active=1 AND t.expires_on>=?';
 if(action==='status'){
  try{
   if(body.include_registered===true){
    S.admin(u);
    const [rows]=await db.execute('SELECT t.student_id'+from,[room,today]);
    const [expiry]=await db.execute(`SELECT t.student_id,DATE_FORMAT(t.expires_on,'%Y-%m-%d') AS expires,
     t.expires_on<? AS expired FROM face_daily_templates t JOIN students s ON s.id=t.student_id
     WHERE s.classroom_id=? AND s.active=1 AND t.expires_on<=DATE_ADD(?,INTERVAL 30 DAY)
     ORDER BY t.expires_on,s.student_no`,[today,room,today]);
    return {expiry,total:rows.length,registered:rows.map(row=>String(row.student_id))};
   }
   const [rows]=await db.execute('SELECT COUNT(*) AS total'+from,[room,today]);
   return {total:Number(rows[0].total)};
  }catch(error){
   if(error.code==='ER_NO_SUCH_TABLE')throw C.err(503,'daily_face_table_missing');
   if(error.code==='ER_BAD_FIELD_ERROR')throw C.err(503,'daily_face_schema_mismatch');
   if(error.code==='ER_TABLEACCESS_DENIED_ERROR')throw C.err(503,'daily_face_db_access_denied');
   throw error;
  }
 }
 if(action!=='match')throw C.err(404,'unknown_api');
 if(!Array.isArray(body.faces)||body.faces.length>16)throw C.err(400,'invalid_face_batch');
 const probes=body.faces.map(vector);
 const [rows]=await db.execute('SELECT t.student_id,t.nonce,t.auth_tag,t.encrypted_vector'+from,[room,today]);
 const gallery=rows.map(row=>{
  const cipher=crypt(key,row.student_id,row.nonce,row.auth_tag);
  return {id:String(row.student_id),bytes:Buffer.concat([cipher.update(row.encrypted_vector),cipher.final()])};
 });
 try{
  const ids=probes.map(probe=>{
   const scores=gallery.map(({id,bytes})=>{
    let sum=0;for(let i=0;i<512;i+=4)sum+=(probe.readFloatLE(i)-bytes.readFloatLE(i))**2;
    return {id,d:Math.sqrt(sum)};
   }).sort((a,b)=>a.d-b.d);
   return scores.length&&scores[0].d<=0.45&&(!scores[1]||scores[1].d-scores[0].d>=0.08)?scores[0].id:null;
  });
  return {ids};
 }finally{for(const item of gallery)item.bytes.fill(0);for(const probe of probes)probe.fill(0)}
}
module.exports={handle,vector,crypt};
