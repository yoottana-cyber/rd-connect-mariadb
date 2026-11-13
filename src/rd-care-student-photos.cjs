'use strict';
// Current advisor rooms only: a taught class or general score permission
// does not grant rights to upload student portraits.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const MAX_BYTES=260*1024,MAX_SIDE=1600,MAX_BASE64=Math.ceil(MAX_BYTES/3)*4;
function staff(u){
 if(!['admin','teacher','affairs'].includes(u?.role))throw C.err(403,'photo_staff_required');
}
function photoError(e){
 if(e?.code==='ER_NO_SUCH_TABLE')throw C.err(503,'student_photos_table_missing');
 throw e;
}
function photoDimensions(buffer){
 if(buffer.length<100||buffer[0]!==0xff||buffer[1]!==0xd8||
    buffer[buffer.length-2]!==0xff||buffer[buffer.length-1]!==0xd9)
  throw C.err(400,'photo_must_be_jpeg');
 let i=2,w=0,h=0;
 while(i+4<buffer.length){
  if(buffer[i]!==0xff)break;
  while(buffer[i]===0xff)i++;
  const marker=buffer[i++];
  if(marker===0xda||marker===0xd9)break;
  if(marker===0xd8||marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
  if(i+2>buffer.length)break;
  const size=buffer.readUInt16BE(i);
  if(size<2||i+size>buffer.length)break;
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   if(size<7)break;
   h=buffer.readUInt16BE(i+3);w=buffer.readUInt16BE(i+5);break;
  }
  i+=size;
 }
 if(w<32||h<32||w>MAX_SIDE||h>MAX_SIDE)throw C.err(400,'photo_invalid_dimensions');
 return {width:w,height:h};
}
function decodeImage(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).length!==1||typeof body.image_base64!=='string')
  throw C.err(400,'invalid_photo_payload');
 const b64=body.image_base64;
 if(!b64||b64.length>MAX_BASE64||b64.length%4===1||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))
  throw C.err(413,'photo_too_large_or_invalid');
 const buffer=Buffer.from(b64,'base64');
 if(!buffer.length||buffer.length>MAX_BYTES||buffer.toString('base64')!==b64)
  throw C.err(413,'photo_too_large_or_invalid');
 const size=photoDimensions(buffer);
 return {buffer,sha256:crypto.createHash('sha256').update(buffer).digest('hex'),...size};
}
async function advisorRoom(db,u,roomId){
 staff(u);
 if(u.role==='admin')return true;
 return S.teacherRoom(db,u,roomId,'daily');
}
async function rooms(db,u){
 staff(u);
 try{
  const items=u.role==='admin'
   ?await D.rows(db,'SELECT id,label FROM classrooms WHERE active=1 ORDER BY grade,room')
   :await D.rows(db,'SELECT c.id,c.label FROM classroom_advisors ca JOIN classrooms c ON c.id=ca.classroom_id AND c.active=1 WHERE ca.teacher_id=? ORDER BY c.grade,c.room',[C.id(u.id)]);
  return {items:items.map(x=>({id:Number(x.id),label:String(x.label)}))};
 }catch(e){photoError(e)}
}
async function roster(db,u,roomId){
 const room=C.id(roomId);
 await advisorRoom(db,u,room);
 try{
  const found=await D.rows(db,'SELECT s.id,s.student_no,s.full_name,s.roll_no, IF(p.student_id IS NULL,0,1) AS has_photo, DATE_FORMAT(p.updated_at,\'%Y%m%d%H%i%s\') AS photo_version FROM students s LEFT JOIN student_photos p ON p.student_id=s.id WHERE s.classroom_id=? AND s.active=1 ORDER BY s.roll_no,s.student_no LIMIT 300',[room]);
  return {items:found.map(x=>({id:Number(x.id),student_no:String(x.student_no),
   full_name:String(x.full_name),roll_no:Number(x.roll_no),has_photo:Boolean(x.has_photo),
   photo_version:x.photo_version||null}))};
 }catch(e){photoError(e)}
}
async function currentStudent(db,u,studentId,{lock=false}={}){
 staff(u);
 const id=C.id(studentId);
 const row=await D.one(db,'SELECT id,classroom_id FROM students WHERE id=? AND active=1'+
   (lock?' FOR UPDATE':''),[id]);
 if(!row)throw C.err(404,'student_not_found');
 await advisorRoom(db,u,row.classroom_id);
 return row;
}
async function read(db,u,studentId){
 await currentStudent(db,u,studentId);
 let row;
 try{row=await D.one(db,'SELECT mime_type,photo,sha256 FROM student_photos WHERE student_id=?',
  [C.id(studentId)])}catch(e){photoError(e)}
 if(!row)throw C.err(404,'student_photo_not_found');
 return {bytes:row.photo,mime_type:row.mime_type,sha256:row.sha256};
}
async function transaction(db,work){
 // The request already holds this authenticated connection. Opening a second
 // pool connection here can exhaust the school pool during parallel uploads.
 await db.beginTransaction();
 try{const value=await work();await db.commit();return value}
 catch(e){try{await db.rollback()}catch{}throw e}
}
async function write(db,u,studentId,body){
 staff(u);
 const decoded=decodeImage(body),id=C.id(studentId);
 try{
  return await transaction(db,async()=>{
   await currentStudent(db,u,id,{lock:true});
   await db.execute('INSERT INTO student_photos (student_id,mime_type,photo,byte_size,sha256,updated_by) VALUES(?,\'image/jpeg\',?,?,?,?) ON DUPLICATE KEY UPDATE mime_type=VALUES(mime_type),photo=VALUES(photo),byte_size=VALUES(byte_size),sha256=VALUES(sha256),updated_by=VALUES(updated_by),updated_at=CURRENT_TIMESTAMP',
    [id,decoded.buffer,decoded.buffer.length,decoded.sha256,C.id(u.id)]);
   await D.log(db,u.id,'student_photo_saved','students',id);
   return {ok:true,student_id:Number(id),sha256:decoded.sha256};
  });
 }catch(e){photoError(e)}
}
async function remove(db,u,studentId,body){
 staff(u);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)
  throw C.err(400,'invalid_photo_remove_request');
 const id=C.id(studentId);
 try{
  return await transaction(db,async()=>{
   await currentStudent(db,u,id,{lock:true});
   const [result]=await db.execute('DELETE FROM student_photos WHERE student_id=?',[id]);
   if(Number(result.affectedRows))await D.log(db,u.id,'student_photo_removed','students',id);
   return {ok:true,student_id:Number(id),removed:Number(result.affectedRows)>0};
  });
 }catch(e){photoError(e)}
}
module.exports={MAX_BYTES,MAX_SIDE,decodeImage,photoDimensions,advisorRoom,rooms,roster,currentStudent,read,write,remove};
