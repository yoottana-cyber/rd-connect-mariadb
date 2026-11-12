'use strict';
// Original six-column XLSX/CSV importer -> persistent MariaDB, 20 rows per tx.
// No credentials in responses or logs; school admins only.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs'),A=require('./admin.cjs');
function convert(x,mode){
 if(!x||typeof x!=='object'||Array.isArray(x))throw C.err(400,'invalid_import_row');
 const classroom=String(x.classroom||'').trim();
 const match=classroom.match(/^ม\.\s*([1-6])\s*\/\s*([1-9])$/);
 if(!match)throw C.err(400,'invalid_classroom');
 const grade=Number(match[1]),room=Number(match[2]);
 if(room>(grade<=3?9:7))throw C.err(400,'invalid_classroom');
 const roll=Number(x.roll_no);
 if(!Number.isSafeInteger(roll)||roll<1||roll>200)throw C.err(400,'invalid_roll_no');
 const row={student_no:C.saneString(String(x.student_no||''),32),
  full_name:C.saneString(String(x.full_name||''),180),
  grade,room,roll_no:roll,source_row:Number(x.source_row)||0};
 if(mode==='with_accounts'){
  const uname=String(x.username||'').trim().toLowerCase();
  const password=String(x.password||'');
  if(uname){
   if(!/^[a-z0-9._-]{3,80}$/.test(uname))throw C.err(400,'invalid_username');
   if(password&&(password.length<8||password.length>128))
    throw C.err(400,'password_minimum_8');
   row.student_username=uname;
   row.student_password=password;
  }else if(password)throw C.err(400,'username_required_with_password');
 }
 return row;
}
function validate(b,limit){
 if(!b||!['roster_only','with_accounts'].includes(b.account_mode)||!Array.isArray(b.students)||
    b.students.length<1||b.students.length>limit)throw C.err(400,'invalid_import_batch');
 return b.students;
}
async function lookup(db,students){
 const unique=[...new Set(students.map(x=>x.student_no))];
 if(unique.length===0)return new Set();
 const existing=await D.rows(db,
  'SELECT student_no FROM students WHERE student_no IN ('+unique.map(()=>'?').join(',')+')',unique);
 return new Set(existing.map(x=>String(x.student_no)));
}
async function health(db,u){
 S.admin(u);
 return {ok:true,issues:[],backend:'mariadb',max_commit_chunk:20};
}
async function preview(db,u,b){
 S.admin(u);
 const raw=validate(b,200),items=[];
 const prepared=[];
 for(const x of raw){
  const source_row=Number(x?.source_row)||0;
  try{prepared.push({source_row,data:convert(x,b.account_mode)});}
  catch(e){items.push({source_row,status:'error',message:e.code||'ข้อมูลไม่ถูกต้อง'});}
 }
 // Both the browser and direct API callers must see the same identity
 // conflicts BEFORE Commit; do not promise a valid username twice.
 const seen=new Set(),duplicate=new Set(),logins=new Set(),duplicateLogins=new Set();
 for(const entry of prepared){
  const number=entry.data.student_no.toLowerCase();
  if(seen.has(number))duplicate.add(number);
  seen.add(number);
  const username=entry.data.student_username;
  if(username){
   if(logins.has(username))duplicateLogins.add(username);
   logins.add(username);
  }
 }
 const unique=prepared.filter(x=>
  !duplicate.has(x.data.student_no.toLowerCase())&&
  !duplicateLogins.has(x.data.student_username));
 const existing=await lookup(db,unique.map(x=>x.data));
 for(const x of prepared){
  const number=x.data.student_no;
  if(duplicate.has(number.toLowerCase())||duplicateLogins.has(x.data.student_username)){
   items.push({source_row:x.source_row,status:'error',
    message:duplicate.has(number.toLowerCase())?
     'เลขประจำตัวนักเรียนซ้ำภายในชุดข้อมูลนี้ กรุณาเหลือเพียงแถวเดียว':
     'Username ซ้ำภายในชุดข้อมูลนี้ กรุณาให้แต่ละบัญชีมีชื่อผู้ใช้ไม่ซ้ำกัน'});
   continue;
  }
  items.push({source_row:x.source_row,
   status:existing.has(number)?'update':'ready',
   message:existing.has(number)?'พบข้อมูลเดิม จะอัปเดตตามเลขประจำตัวนักเรียน':'พร้อมนำเข้า MariaDB'});
 }
 return {items};
}
function savedRows(result){
 return (result.entries||[]).map(x=>({
  source_row:x.source_row,status:x.created?'imported':'updated',
  message:x.created?'เพิ่มข้อมูลใน MariaDB แล้ว':'อัปเดตข้อมูลใน MariaDB แล้ว'
 }));
}
async function conflictMessage(p,row){
 let db;
 try{
  db=await p.getConnection();
  // Query only the unique classroom/roll slot; never include a student's identity in error text.
  const held=await D.one(db,`SELECT s.id FROM students s
   JOIN classrooms c ON c.id=s.classroom_id
   WHERE c.grade=? AND c.room=? AND s.roll_no=? AND s.active=1
     AND s.student_no<>? LIMIT 1`,
   [row.grade,row.room,row.roll_no,row.student_no]);
  return held?'เลขที่นี้มีนักเรียนรายอื่นใช้อยู่ในห้องเดียวกัน กรุณาตรวจสอบห้องเรียนและเลขที่':
   'ข้อมูลซ้ำกับรายการในฐานข้อมูล กรุณาตรวจสอบเลขประจำตัวและบัญชีที่เชื่อมโยง';
 }catch{
  return 'ข้อมูลซ้ำในฐานข้อมูล กรุณาตรวจสอบทะเบียนนักเรียน';
 }finally{db?.release()}
}
const RECOVERABLE_IMPORT_CONFLICTS=new Set([
 'duplicate_record','import_transfer_attendance_today','import_enrollment_started_today',
 'import_transfer_roll_taken','import_enrollment_inconsistent'
]);
const TRANSFER_MESSAGES={
 import_transfer_attendance_today:'วันนี้มีการเช็กชื่อรายวัน รายคาบ หรือ QR มาสายแล้ว จึงย้ายห้องด้วยไฟล์นี้ไม่ได้ กรุณาตรวจสอบแผนย้ายห้อง',
 import_enrollment_started_today:'นักเรียนเริ่มสังกัดห้องนี้วันนี้แล้ว ไม่สามารถย้ายซ้ำในวันเดียวกัน',
 import_transfer_roll_taken:'เลขที่ปลายทางมีนักเรียนใช้งานอยู่แล้ว กรุณาแก้เลขที่หรือห้องปลายทาง',
 import_enrollment_inconsistent:'ประวัติการสังกัดห้องไม่สอดคล้องกับทะเบียน กรุณาตรวจสอบก่อนนำเข้าซ้ำ'
};
function conflictCode(error){return D.sqlError(error).code;}
async function importConflictMessage(p,row,error){
 const code=conflictCode(error);
 return code==='duplicate_record'?conflictMessage(p,row):
  TRANSFER_MESSAGES[code]||'ข้อมูลนำเข้าขัดแย้งกับทะเบียนปัจจุบัน';
}
async function commit(p,u,b){
 S.admin(u);
 const raw=validate(b,20);
 const prepared=raw.map(x=>convert(x,b.account_mode));
 // Never apply two conflicting identities from the same API batch, even
 // if a caller bypasses the original Excel/CSV preview in the browser.
 // Reimporting a single student on another day remains an allowed update.
 const ids=new Set(),usernames=new Set();
 for(const row of prepared){
  const id=row.student_no.toLowerCase();
  if(ids.has(id))throw C.err(409,'duplicate_import_student_no');
  ids.add(id);
  if(row.student_username){
   if(usernames.has(row.student_username))
    throw C.err(409,'duplicate_import_username');
   usernames.add(row.student_username);
  }
 }
 try{
  const result=await A.unifiedImport(p,u,{items:prepared,update:true});
  return {ok:true,count:result.count,items:savedRows(result)};
 }catch(e){
  // MariaDB uniquely indexes (classroom_id, roll_no, active).
  // One conflicting row rolls back the *entire* 20-row transaction.
  // Retry only this known conflict class one row per transaction, so
  // successful classmates remain saved and conflicts are visible individually.
  if(!RECOVERABLE_IMPORT_CONFLICTS.has(conflictCode(e)))throw e;
  const items=[];let count=0;
  for(const row of prepared){
   try{
    const result=await A.unifiedImport(p,u,{items:[row],update:true});
    items.push(...savedRows(result));count+=result.count;
   }catch(rowError){
    if(!RECOVERABLE_IMPORT_CONFLICTS.has(conflictCode(rowError)))throw rowError;
    items.push({source_row:row.source_row,status:'error',
     message:await importConflictMessage(p,row,rowError)});
   }
  }
  return {ok:true,count,items};
 }
}
module.exports={convert,validate,lookup,health,preview,commit};
