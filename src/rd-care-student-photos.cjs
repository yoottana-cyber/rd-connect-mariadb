'use strict';
// RD Care student photos: private upload/student-photos/<student_id>.webp.
// Current classroom advisors (plus admin) may edit; read permission follows
// existing student visibility (including linked student/guardian accounts). Images are
// processed to at most 800px width/WebP quality 1.0 on the client and verified here.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const MAX_BYTES=2*1024*1024,MAX_WIDTH=800,MAX_HEIGHT=3200;
const MAX_BASE64=Math.ceil(MAX_BYTES/3)*4;
const DEFAULT_DIR=path.resolve(__dirname,'../upload/student-photos');
const DENY_APACHE='Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n';
function staff(u){
 if(!['admin','teacher','affairs'].includes(u?.role))throw C.err(403,'photo_staff_required');
}
function uploadDir(env={}){
 const setting=env?.RD_STUDENT_PHOTO_DIR;
 if(setting!==undefined && (typeof setting!=='string'||!path.isAbsolute(setting)))
  throw C.err(500,'photo_directory_invalid');
 const result=path.resolve(setting||DEFAULT_DIR);
 const blocked=[path.resolve(__dirname,'../public'),path.resolve(__dirname,'../legacy-original-web')];
 if(blocked.some(dir=>result===dir||result.startsWith(dir+path.sep)))
  throw C.err(500,'photo_directory_must_be_private');
 return result;
}
function photoPath(studentId,env={}){
 return path.join(uploadDir(env),C.id(studentId)+'.webp');
}
function webpDimensions(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<30||buffer.toString('ascii',0,4)!=='RIFF'||
    buffer.toString('ascii',8,12)!=='WEBP'||buffer.readUInt32LE(4)!==buffer.length-8)
  throw C.err(400,'photo_must_be_webp');
 let pos=12,width=0,height=0,sawImage=false;
 while(pos+8<=buffer.length){
  const tag=buffer.toString('ascii',pos,pos+4),size=buffer.readUInt32LE(pos+4);
  const data=pos+8,next=data+size+(size%2);
  if(size<1||next>buffer.length)throw C.err(400,'photo_must_be_webp');
  if(tag==='VP8 '&&size>=10){
   if(buffer[data+3]!==0x9d||buffer[data+4]!==1||buffer[data+5]!==0x2a)
    throw C.err(400,'photo_must_be_webp');
   width=buffer.readUInt16LE(data+6)&0x3fff;
   height=buffer.readUInt16LE(data+8)&0x3fff;sawImage=true;break;
  }
  if(tag==='VP8L'&&size>=5){
   if(buffer[data]!==0x2f)throw C.err(400,'photo_must_be_webp');
   width=1+buffer[data+1]+((buffer[data+2]&0x3f)<<8);
   height=1+(buffer[data+2]>>6)+(buffer[data+3]<<2)+((buffer[data+4]&0x0f)<<10);
   sawImage=true;break;
  }
  if(tag==='VP8X'&&size>=10){
   width=1+buffer.readUIntLE(data+4,3);
   height=1+buffer.readUIntLE(data+7,3);sawImage=true;
   // Extended WebP may hold an alpha/image chunk after VP8X.
  }
  pos=next;
 }
 if(!sawImage||width<32||height<32||width>MAX_WIDTH||height>MAX_HEIGHT)
  throw C.err(400,'photo_invalid_dimensions');
 return {width,height};
}
function decodeImage(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).length!==1||typeof body.image_base64!=='string')
  throw C.err(400,'invalid_photo_payload');
 const b64=body.image_base64;
 if(!b64||b64.length>MAX_BASE64||b64.length%4===1||
  !/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw C.err(413,'photo_too_large_or_invalid');
 const buffer=Buffer.from(b64,'base64');
 if(!buffer.length||buffer.length>MAX_BYTES||buffer.toString('base64')!==b64)
  throw C.err(413,'photo_too_large_or_invalid');
 const dims=webpDimensions(buffer);
 return {buffer,sha256:crypto.createHash('sha256').update(buffer).digest('hex'),...dims};
}
async function advisorRoom(db,u,roomId){
 staff(u);if(u.role==='admin')return true;
 // Not 'read': timetabled teachers must NOT gain portrait permissions.
 return S.teacherRoom(db,u,roomId,'daily');
}
async function rooms(db,u){
 staff(u);
 const items=u.role==='admin'
  ?await D.rows(db,'SELECT id,label FROM classrooms WHERE active=1 ORDER BY grade,room')
  :await D.rows(db,'SELECT c.id,c.label FROM classroom_advisors ca JOIN classrooms c ON c.id=ca.classroom_id AND c.active=1 WHERE ca.teacher_id=? ORDER BY c.grade,c.room',[C.id(u.id)]);
 return {items:items.map(x=>({id:Number(x.id),label:String(x.label)}))};
}
async function fileStat(name){
 try{
  const stat=await fs.lstat(name);
  return stat.isFile()&&!stat.isSymbolicLink()?stat:null;
 }catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return null;throw e}
}
async function roster(db,u,roomId,env={}){
 const room=C.id(roomId);await advisorRoom(db,u,room);
 const students=await D.rows(db,
  'SELECT id,student_no,full_name,roll_no FROM students WHERE classroom_id=? AND active=1 ORDER BY roll_no,student_no LIMIT 300',[room]);
 const items=await Promise.all(students.map(async s=>{
  const stat=await fileStat(photoPath(s.id,env));
  return {id:Number(s.id),student_no:String(s.student_no),
   full_name:String(s.full_name),roll_no:Number(s.roll_no),
   has_photo:!!stat,photo_version:stat?String(Math.trunc(stat.mtimeMs))+'-'+String(stat.size):null};
 }));
 return {items};
}

function parseIds(raw){
 if(typeof raw!=='string'||raw.length>1200||!/^[1-9]\d*(?:,[1-9]\d*)*$/.test(raw))
  throw C.err(400,'invalid_photo_ids');
 const list=raw.split(',');
 if(list.length>80)throw C.err(400,'photo_ids_limit');
 const ids=[...new Set(list.map(item=>C.id(item)))];
 return ids;
}
async function visible(db,u,raw,env={}){
 if(!['admin','affairs','teacher','student','guardian'].includes(u?.role))
  throw C.err(403,'forbidden');
 const ids=parseIds(raw);
 let permitted=[];
 if(u.role==='admin'||u.role==='affairs'){
  permitted=ids;
 }else if(u.role==='teacher'){
  const marks=ids.map(()=>'?').join(',');
  const matching=await D.rows(db,
   'SELECT s.id FROM students s WHERE s.active=1 AND s.id IN ('+marks+') '+
   'AND (EXISTS (SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=s.classroom_id AND ca.teacher_id=?) '+
   'OR EXISTS (SELECT 1 FROM timetables t WHERE t.classroom_id=s.classroom_id AND t.teacher_id=? AND t.active=1))',
   [...ids,C.id(u.id),C.id(u.id)]);
  permitted=matching.map(x=>String(x.id));
 }else{
  const linked=await S.visibleStudents(db,u);
  const allowed=new Set(linked.map(String));
  permitted=ids.filter(id=>allowed.has(String(id)));
 }
 if(!permitted.length)return {items:[]};
 const marks=permitted.map(()=>'?').join(',');
 const students=await D.rows(db,
  'SELECT s.id,s.full_name,s.roll_no,c.label AS classroom_label FROM students s '+
  'JOIN classrooms c ON c.id=s.classroom_id '+
  'WHERE s.active=1 AND s.id IN ('+marks+')',permitted);
 const found=await Promise.all(students.map(async s=>{
  const stat=await fileStat(photoPath(s.id,env));
  return stat?{id:Number(s.id),photo_version:String(Math.trunc(stat.mtimeMs))+'-'+stat.size,
   full_name:String(s.full_name),classroom_label:String(s.classroom_label),
   roll_no:Number(s.roll_no)}:null;
 }));
 return {items:found.filter(Boolean)};
}
async function readableStudent(db,u,studentId){
 const id=C.id(studentId);
 if(!['admin','affairs','teacher','student','guardian'].includes(u?.role))
  throw C.err(403,'forbidden');
 const row=await D.one(db,'SELECT id,classroom_id FROM students WHERE id=? AND active=1',[id]);
 if(!row)throw C.err(404,'student_not_found');
 if(u.role==='teacher')await S.teacherRoom(db,u,row.classroom_id,'read');
 if(['student','guardian'].includes(u.role)&&!await S.studentAllowed(db,u,id))
  throw C.err(403,'student_link_required');
 return row;
}
async function currentStudent(db,u,studentId){
 staff(u);const id=C.id(studentId);
 const row=await D.one(db,'SELECT id,classroom_id FROM students WHERE id=? AND active=1',[id]);
 if(!row)throw C.err(404,'student_not_found');
 await advisorRoom(db,u,row.classroom_id);
 return row;
}
async function read(db,u,studentId,env={}){
 await readableStudent(db,u,studentId);
 const file=photoPath(studentId,env);
 const stat=await fileStat(file);
 if(!stat)throw C.err(404,'student_photo_not_found');
 try{
  return {bytes:await fs.readFile(file),mime_type:'image/webp'};
 }catch(e){if(e.code==='ENOENT')throw C.err(404,'student_photo_not_found');throw e}
}
async function protectFolder(folder){
 // Apache may serve project files without passing requests to Node; deny there
 // as well. Real isolation should also keep upload/ outside public document root.
 const parent=path.dirname(folder);
 try{
  const dirInfo=await fs.lstat(folder);
  if(dirInfo.isSymbolicLink()||!dirInfo.isDirectory())throw C.err(503,'photo_upload_directory_invalid');
  for(const dir of [parent,folder]){
   const htaccess=path.join(dir,'.htaccess');
   try{await fs.writeFile(htaccess,DENY_APACHE,{flag:'wx',mode:0o600})}
   catch(e){if(e.code!=='EEXIST')throw e}
  }
 }catch(e){
  if(e.status)throw e;
  throw C.err(503,'photo_upload_directory_unwritable');
 }
}
async function ensureFolder(env={}){
 const dir=uploadDir(env);
 try{await fs.mkdir(dir,{recursive:true,mode:0o700})}
 catch{throw C.err(503,'photo_upload_directory_unwritable')}
 await protectFolder(dir);
 return dir;
}
async function audit(db,u,action,id){
 try{await D.log(db,u.id,action,'students',id)}
 catch(e){console.error('RD_STUDENT_PHOTO_AUDIT_FAILED',e?.code||'error')}
}
async function write(db,u,studentId,body,env={}){
 // Authorization precedes all filesystem writes and file decoding.
 const id=C.id(studentId);
 await currentStudent(db,u,id);
 const {buffer,sha256,width,height}=decodeImage(body);
 const dir=await ensureFolder(env),file=path.join(dir,id+'.webp');
 const temp=path.join(dir,'.'+id+'-'+crypto.randomBytes(12).toString('hex')+'.tmp');
 try{
  // Strictly private, write+fsync before atomic rename to the stable filename.
  const fh=await fs.open(temp,'wx',0o600);
  try{await fh.writeFile(buffer);await fh.sync()}finally{await fh.close()}
  await fs.rename(temp,file);
 }catch(e){
  try{await fs.unlink(temp)}catch{}
  if(e.status)throw e;
  throw C.err(503,'photo_upload_write_failed');
 }
 await audit(db,u,'student_photo_saved',id);
 return {ok:true,student_id:Number(id),sha256,width,height,format:'webp'};
}
async function remove(db,u,studentId,body,env={}){
 const id=C.id(studentId);
 await currentStudent(db,u,id);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)
  throw C.err(400,'invalid_photo_remove_request');
 let removed=false;
 try{await fs.unlink(photoPath(id,env));removed=true}
 catch(e){
  if(e.code!=='ENOENT'&&e.code!=='ENOTDIR')throw C.err(503,'photo_upload_write_failed');
 }
 if(removed)await audit(db,u,'student_photo_removed',id);
 return {ok:true,student_id:Number(id),removed};
}
module.exports={MAX_BYTES,MAX_WIDTH,MAX_HEIGHT,MAX_BASE64,DEFAULT_DIR,uploadDir,photoPath,
 webpDimensions,decodeImage,advisorRoom,rooms,roster,parseIds,visible,readableStudent,currentStudent,read,write,remove};
