'use strict';
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const {tx,one,rows,log}=D;
function username(v){if(typeof v!=='string'||!(/^[a-z0-9._-]{3,80}$/.test(v)))throw C.err(400,'invalid_username');return v}
function role(v){if(!C.ROLES.includes(v)||v==='admin')throw C.err(400,'invalid_role');return v}
async function upsertAccount(db,u,data,opts={}){
 const uname=username(data.username),r=role(data.role),display=C.saneString(data.display_name,180);
 const old=await one(db,'SELECT id,role FROM accounts WHERE username=? FOR UPDATE',[uname]);
 if(old&&old.role!==r)throw C.err(409,'username_role_conflict');
 if(old&&!opts.update)throw C.err(409,'account_exists');
 if(old){if(data.password){const h=C.freshPassword(data.password);await db.execute('UPDATE accounts SET password_salt=?,password_hash=?,display_name=? WHERE id=?',[h.salt,h.hash,display,old.id]);await db.execute('DELETE FROM sessions WHERE account_id=?',[old.id])}else{await db.execute('UPDATE accounts SET display_name=? WHERE id=?',[display,old.id])}return {id:old.id,updated:true}}
 const pass=C.freshPassword(data.password);const [r0]=await db.execute('INSERT INTO accounts(username,password_salt,password_hash,display_name,role) VALUES(?,?,?,?,?)',[uname,pass.salt,pass.hash,display,r]);return {id:r0.insertId,created:true};
}
async function accounts(db,u){S.admin(u);return rows(db,"SELECT id,username,display_name,role,active FROM accounts WHERE role IN ('teacher','affairs','student','guardian') ORDER BY role,username LIMIT 10000")}
async function accountWrite(p,u,data){S.admin(u);return tx(p,async db=>{const x=await upsertAccount(db,u,data,{update:Boolean(data.update)});await log(db,u.id,'account_upsert','accounts',x.id);return x})}
async function studentWrite(p,u,data){S.admin(u);return tx(p,async db=>{
 const code=C.saneString(data.student_no,32),name=C.saneString(data.full_name,180),roomId=C.id(data.classroom_id),roll=Number(data.roll_no);
 if(!Number.isInteger(roll)||roll<1||roll>200)throw C.err(400,'invalid_roll_no');
 const classroom=await one(db,'SELECT id FROM classrooms WHERE id=? AND active=1 FOR UPDATE',[roomId]);if(!classroom)throw C.err(400,'invalid_classroom');
 const old=await one(db,'SELECT * FROM students WHERE student_no=? FOR UPDATE',[code]);
 let sid;if(old){if(!data.update)throw C.err(409,'student_exists');sid=old.id;
  if(String(old.classroom_id)!==roomId){const histories=await rows(db,'SELECT id FROM student_enrollments WHERE student_id=? AND end_date IS NULL FOR UPDATE',[sid]);for(const h of histories)await db.execute('UPDATE student_enrollments SET end_date=? WHERE id=?',[C.bkkNow().day,h.id]);await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[sid,roomId,C.bkkNow().day,roll]);}
  await db.execute('UPDATE students SET full_name=?,classroom_id=?,roll_no=? WHERE id=?',[name,roomId,roll,sid]);
 }else{
  const [r]=await db.execute('INSERT INTO students(student_no,full_name,classroom_id,roll_no) VALUES(?,?,?,?)',[code,name,roomId,roll]);sid=r.insertId;await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[sid,roomId,C.bkkNow().day,roll]);
 }
 await log(db,u.id,'student_upsert','students',sid);return {id:sid,updated:!!old};
})}
async function accountStudentLink(p,u,data){S.admin(u);return tx(p,async db=>{
 const sid=C.id(data.student_id),uid=C.id(data.account_id),role=data.role;
 const a=await one(db,'SELECT id,role FROM accounts WHERE id=? AND active=1',[uid]);const s=await one(db,'SELECT id FROM students WHERE id=? AND active=1',[sid]);if(!a||!s||a.role!==role)throw C.err(400,'invalid_link');
 if(role==='student')await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[uid,sid]);
 else if(role==='guardian')await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[uid,sid]);else throw C.err(400,'invalid_link_role');await log(db,u.id,'portal_link_created','students',sid);return {ok:true};
})}
async function rules(db,u){S.staff(u);return rows(db,'SELECT id,code,title,category,points,warnings_free FROM conduct_rules WHERE active=1 ORDER BY category,id')}
async function ruleWrite(p,u,data){S.deny(['admin','affairs'],u);const code=C.saneString(data.code,40),title=C.saneString(data.title,180),category=data.category,points=Number(data.points),warnings=Number(data.warnings_free);
 if(!['minor','moderate','serious','very_serious'].includes(category)||!Number.isSafeInteger(points)||points<0||points>100000||!Number.isInteger(warnings)||warnings!==({minor:2,moderate:1,serious:0,very_serious:0}[category]))throw C.err(400,'invalid_rule_or_warning_policy');
 return tx(p,async db=>{const [r]=await db.execute('INSERT INTO conduct_rules(code,title,category,points,warnings_free) VALUES(?,?,?,?,?)',[code,title,category,points,warnings]);await log(db,u.id,'rule_created','conduct_rules',r.insertId);return {id:r.insertId}})
}
async function monitor(db,u,roomId){S.staff(u);await S.teacherRoom(db,u,roomId,'read');return rows(db,`SELECT s.id,s.full_name,s.student_no,s.roll_no,
 COALESCE(SUM(CASE WHEN x.score_type='merit' AND x.is_void=0 THEN x.points ELSE 0 END),0) AS merit,
 COALESCE(SUM(CASE WHEN x.score_type='conduct' AND x.is_void=0 THEN x.points ELSE 0 END),0) AS conduct,
 COALESCE(SUM(CASE WHEN x.score_type='adjustment' AND x.is_void=0 THEN x.points ELSE 0 END),0) AS adjustment
 FROM students s LEFT JOIN score_entries x ON x.student_id=s.id WHERE s.classroom_id=? AND s.active=1 GROUP BY s.id ORDER BY s.roll_no`,[C.id(roomId)])}
async function importBatch(p,u,data){S.admin(u);const type=data.type;if(!['accounts','students','links','advisors'].includes(type)||!Array.isArray(data.items)||!data.items.length||data.items.length>150)throw C.err(400,'invalid_import');
 // Transactional batch. Blank passwords only allowed for updating an existing account.
 return tx(p,async db=>{const output=[];for(const item of data.items){
 if(type==='links'){
  const code=C.saneString(item.student_no,32),uname=username(item.account_username),linkedRole=item.role;
  if(!['student','guardian'].includes(linkedRole))throw C.err(400,'invalid_link_role');
  const account=await one(db,'SELECT id FROM accounts WHERE username=? AND role=? AND active=1',[uname,linkedRole]);
  const st=await one(db,'SELECT id FROM students WHERE student_no=? AND active=1',[code]);
  if(!account||!st)throw C.err(400,'link_account_or_student_missing');
  if(linkedRole==='student'){
   const prior=await one(db,'SELECT account_id,student_id FROM student_account_links WHERE account_id=? OR student_id=? FOR UPDATE',[account.id,st.id]);
   if(prior&&(String(prior.account_id)!==String(account.id)||String(prior.student_id)!==String(st.id)))throw C.err(409,'student_account_link_conflict');
   if(!prior)await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[account.id,st.id]);
   output.push({created:!prior,updated:!!prior});
  }else{
   const prior=await one(db,'SELECT 1 AS linked FROM guardian_student_links WHERE guardian_id=? AND student_id=?',[account.id,st.id]);
   if(!prior)await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[account.id,st.id]);
   output.push({created:!prior,updated:!!prior});
  }
 }else if(type==='advisors'){
  const uname=username(item.teacher_username),grade=Number(item.grade),room=Number(item.room);
  if(!Number.isInteger(grade)||grade<1||grade>6||!Number.isInteger(room)||room<1||room>9)throw C.err(400,'invalid_room');
  const teacher=await one(db,"SELECT id FROM accounts WHERE username=? AND role IN ('teacher','affairs') AND active=1",[uname]);
  const classroom=await one(db,'SELECT id FROM classrooms WHERE grade=? AND room=? AND active=1',[grade,room]);
  if(!teacher||!classroom)throw C.err(400,'missing_teacher_or_classroom');
  const old=await one(db,'SELECT 1 AS yes FROM classroom_advisors WHERE teacher_id=? AND classroom_id=?',[teacher.id,classroom.id]);
  if(!old)await db.execute('INSERT INTO classroom_advisors(classroom_id,teacher_id) VALUES(?,?)',[classroom.id,teacher.id]);
  output.push({created:!old,updated:!!old});
 }else if(type==='accounts'){const x=await upsertAccount(db,u,item,{update:Boolean(data.update)});output.push(x)}else{
 const code=C.saneString(item.student_no,32),name=C.saneString(item.full_name,180),roomId=C.id(item.classroom_id),roll=Number(item.roll_no);
 if(!Number.isInteger(roll)||roll<1||roll>200)throw C.err(400,'invalid_roll_no');
 const classroom=await one(db,'SELECT id FROM classrooms WHERE id=? AND active=1',[roomId]);if(!classroom)throw C.err(400,'invalid_classroom');const old=await one(db,'SELECT id,classroom_id FROM students WHERE student_no=? FOR UPDATE',[code]);if(old&&!data.update)throw C.err(409,'student_exists');
 if(old){await db.execute('UPDATE students SET full_name=?,classroom_id=?,roll_no=? WHERE id=?',[name,roomId,roll,old.id]);if(String(old.classroom_id)!==roomId){await db.execute('UPDATE student_enrollments SET end_date=? WHERE student_id=? AND end_date IS NULL',[C.bkkNow().day,old.id]);await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[old.id,roomId,C.bkkNow().day,roll])}output.push({id:old.id,updated:true});}
 else{const [r]=await db.execute('INSERT INTO students(student_no,full_name,classroom_id,roll_no) VALUES(?,?,?,?)',[code,name,roomId,roll]);await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[r.insertId,roomId,C.bkkNow().day,roll]);output.push({id:r.insertId,created:true})}
 }}await log(db,u.id,'batch_import','import',type);return {ok:true,count:output.length,created:output.filter(x=>x.created).length,updated:output.filter(x=>x.updated).length}})
}
// LAB-only unified CSV import: students, optional portal accounts and guardian mapping.
// Each request is one transaction; client divides large files into small chunks.
async function unifiedImport(p,u,data){S.admin(u);
 if(!Array.isArray(data.items)||!data.items.length||data.items.length>20)throw C.err(400,'invalid_unified_batch');
 const update=data.update===true;
 if(new Set(data.items.map(r=>String(r.student_no||'').trim())).size!==data.items.length)throw C.err(409,'duplicate_student_no_in_batch');
 return tx(p,async db=>{
  const output=[];
  for(const item of data.items){
   const code=C.saneString(item.student_no,32),name=C.saneString(item.full_name,180);
   const grade=Number(item.grade),room=Number(item.room),roll=Number(item.roll_no);
   if(!Number.isInteger(grade)||grade<1||grade>6||!Number.isInteger(room)||room<1||room>(grade<=3?9:7)||!Number.isInteger(roll)||roll<1||roll>200)throw C.err(400,'invalid_student_room_or_roll');
   const classroom=await one(db,'SELECT id FROM classrooms WHERE grade=? AND room=? AND active=1',[grade,room]);
   if(!classroom)throw C.err(404,'room_not_found');
   const original=await one(db,'SELECT id,classroom_id FROM students WHERE student_no=? FOR UPDATE',[code]);
   if(original&&!update)throw C.err(409,'student_exists');
   let sid;
   if(original){
    sid=original.id;
    if(String(original.classroom_id)!==String(classroom.id)){
     await db.execute('UPDATE student_enrollments SET end_date=? WHERE student_id=? AND end_date IS NULL',[C.bkkNow().day,sid]);
     await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[sid,classroom.id,C.bkkNow().day,roll]);
    }
    await db.execute('UPDATE students SET full_name=?,classroom_id=?,roll_no=?,active=1 WHERE id=?',[name,classroom.id,roll,sid]);
   }else{
    const [r]=await db.execute('INSERT INTO students(student_no,full_name,classroom_id,roll_no) VALUES(?,?,?,?)',[code,name,classroom.id,roll]);
    sid=r.insertId;
    await db.execute('INSERT INTO student_enrollments(student_id,classroom_id,start_date,roll_no) VALUES(?,?,?,?)',[sid,classroom.id,C.bkkNow().day,roll]);
   }
   // All portal links are checked inside the same transaction: no orphan portal accounts on failure.
   for(const kind of ['student','guardian']){
    const key=kind+'_username',passKey=kind+'_password';
    const uname=String(item[key]||'').trim().toLowerCase();
    if(!uname){if(item[passKey])throw C.err(400,'username_required_with_password');continue}
    const details={username:uname,role:kind,display_name:kind==='student'?name:C.saneString(item.guardian_display_name,180),password:item[passKey]||''};
    const acc=await upsertAccount(db,u,details,{update});
    if(kind==='student'){
     const old=await one(db,'SELECT account_id,student_id FROM student_account_links WHERE account_id=? OR student_id=? FOR UPDATE',[acc.id,sid]);
     if(old&&(String(old.account_id)!==String(acc.id)||String(old.student_id)!==String(sid)))throw C.err(409,'student_link_conflict');
     if(!old)await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[acc.id,sid]);
    }else{
     const old=await one(db,'SELECT 1 AS linked FROM guardian_student_links WHERE guardian_id=? AND student_id=?',[acc.id,sid]);
     if(!old)await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[acc.id,sid]);
    }
   }
   output.push({id:sid,source_row:Number(item.source_row)||0,created:!original,updated:!!original});
  }
  await log(db,u.id,'unified_batch','import','students_guardians');
  return {ok:true,count:output.length,created:output.filter(x=>x.created).length,updated:output.filter(x=>x.updated).length,entries:output};
 });
}
module.exports={username,role,upsertAccount,accounts,accountWrite,studentWrite,accountStudentLink,rules,ruleWrite,monitor,importBatch,unifiedImport};
