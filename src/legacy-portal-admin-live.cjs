'use strict';
// Existing RD CONNECT student/guardian account administration on MariaDB.
// Keeps attendance and score history intact. No schema migration or fake data.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function keys(v,allowed){if(!obj(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw C.err(400,'invalid_portal_request')}
function username(v){if(typeof v!=='string'||!/^[a-z0-9._-]{3,80}$/.test(v))throw C.err(400,'invalid_portal_username');return v}
function password(v){if(typeof v!=='string'||v.length<8||v.length>128||/^\d{13}$/.test(v))throw C.err(400,'invalid_portal_password');return v}
const secret=()=>crypto.randomBytes(18).toString('base64url');
function integer(v,def,max,name,min=1){const n=v==null||v===''?def:Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw C.err(400,name);return n}
function pageOpts(q={}){
 const page=integer(q.page,1,100000,'invalid_portal_page');
 const limit=integer(q.limit,25,250,'invalid_portal_limit');
 const search=String(q.q??'').trim();
 if(search.length>100||/[\x00-\x1f]/.test(search))throw C.err(400,'invalid_portal_search');
 const status=q.status==null||q.status===''?'all':String(q.status);
 if(!['all','active','suspended'].includes(status))throw C.err(400,'invalid_portal_status_filter');
 return {page,limit,status,search:search.replace(/[\\%_]/g,s=>'\\'+s)};
}
async function summary(db,u){
 S.admin(u);
 const queries=[
  "SELECT COUNT(*) AS n FROM accounts WHERE role='student'",
  "SELECT COUNT(*) AS n FROM accounts WHERE role='guardian'",
  'SELECT COUNT(*) AS n FROM guardian_student_links',
  'SELECT COUNT(*) AS n FROM students s WHERE s.active=1 AND NOT EXISTS ('+
  'SELECT 1 FROM guardian_student_links gl JOIN accounts g ON g.id=gl.guardian_id AND g.active=1 WHERE gl.student_id=s.id)'
 ];
 const counts=await Promise.all(queries.map(sql=>D.one(db,sql)));
 return {student_accounts:Number(counts[0]?.n||0),guardian_accounts:Number(counts[1]?.n||0),
  links:Number(counts[2]?.n||0),students_without_guardian:Number(counts[3]?.n||0)};
}
async function accounts(db,u,q={}){
 S.admin(u);
 if(!['student','guardian'].includes(q.role))throw C.err(400,'invalid_portal_role');
 const f=pageOpts(q),args=[q.role],where=['a.role=?'];
 if(f.status!=='all'){where.push('a.active=?');args.push(f.status==='active'?1:0)}
 if(f.search){where.push('(a.username LIKE ? OR a.display_name LIKE ? OR s.student_no LIKE ?)');
  args.push(...Array(3).fill('%'+f.search+'%'))}
 const from=['FROM accounts a','LEFT JOIN student_account_links sl ON sl.account_id=a.id',
  'LEFT JOIN students s ON s.id=sl.student_id','LEFT JOIN classrooms c ON c.id=s.classroom_id',
  'WHERE '+where.join(' AND ')].join(' ');
 const total=Number((await D.one(db,'SELECT COUNT(*) AS n '+from,args))?.n||0);
 const items=await D.rows(db,['SELECT a.id,a.username,a.display_name,a.role,a.active,',
  's.id AS student_id,s.student_no,c.label AS classroom_label',from,
  'ORDER BY a.username,a.id LIMIT ? OFFSET ?'].join(' '),[...args,f.limit,(f.page-1)*f.limit]);
 return {items:items.map(r=>({...r,id:Number(r.id),active:Number(r.active),
  student_id:r.student_id==null?null:Number(r.student_id)})),
  total,page:f.page,limit:f.limit,has_more:f.page*f.limit<total};
}
async function links(db,u,q={}){
 S.admin(u);const f=pageOpts(q),where=[],args=[];
 if(f.status!=='all'){where.push('g.active=?');args.push(f.status==='active'?1:0)}
 if(f.search){where.push('(g.username LIKE ? OR g.display_name LIKE ? OR s.student_no LIKE ? OR s.full_name LIKE ?)');
  args.push(...Array(4).fill('%'+f.search+'%'))}
 const from=['FROM guardian_student_links gl',
  "JOIN accounts g ON g.id=gl.guardian_id AND g.role='guardian'",
  'JOIN students s ON s.id=gl.student_id','LEFT JOIN classrooms c ON c.id=s.classroom_id',
  where.length?'WHERE '+where.join(' AND '):''].join(' ');
 const total=Number((await D.one(db,'SELECT COUNT(*) AS n '+from,args))?.n||0);
 const items=await D.rows(db,['SELECT g.id AS guardian_account_id,',
  'g.display_name AS guardian_name,g.username AS guardian_username,g.active AS guardian_active,',
  's.id AS student_id,s.full_name,s.student_no,s.active AS student_active,c.label AS classroom_label',from,
  'ORDER BY g.username,s.student_no LIMIT ? OFFSET ?'].join(' '),
  [...args,f.limit,(f.page-1)*f.limit]);
 return {items:items.map(x=>({...x,guardian_account_id:Number(x.guardian_account_id),
  student_id:Number(x.student_id),guardian_active:Number(x.guardian_active),
  student_active:Number(x.student_active)})),total,page:f.page,limit:f.limit,
  has_more:f.page*f.limit<total};
}
async function roomStatus(db,u,room){
 S.admin(u);const rid=C.id(room);
 const rows=await D.rows(db,['SELECT a.id,a.username,a.role,a.active,sl.student_id',
  'FROM student_account_links sl JOIN students s ON s.id=sl.student_id AND s.classroom_id=?',
  "JOIN accounts a ON a.id=sl.account_id AND a.role='student'",
  'ORDER BY s.roll_no,s.student_no'].join(' '),[rid]);
 return {items:rows.map(x=>({...x,id:Number(x.id),student_id:Number(x.student_id),active:Number(x.active)}))};
}
async function account(db,id){
 const a=await D.one(db,"SELECT id,username,display_name,role,active FROM accounts WHERE id=? AND role IN ('student','guardian') FOR UPDATE",[C.id(id)]);
 if(!a)throw C.err(404,'portal_account_not_found');return a;
}
async function newAccount(db,name,role,display,pass){
 const exists=await D.one(db,'SELECT id FROM accounts WHERE username=? FOR UPDATE',[name]);
 if(exists)throw C.err(409,'portal_username_exists');
 const h=C.freshPassword(pass);
 const [r]=await db.execute('INSERT INTO accounts(username,password_salt,password_hash,display_name,role,active) VALUES(?,?,?,?,?,1)',
  [name,h.salt,h.hash,display,role]);
 return r.insertId;
}
async function create(p,u,b){
 S.admin(u);keys(b,['role','student_id','username','password','display_name']);
 if(!['student','guardian'].includes(b.role))throw C.err(400,'invalid_portal_role');
 const hasPass=b.password!==undefined&&b.password!=='';
 const pass=hasPass?password(b.password):secret();
 return D.tx(p,async db=>{
  let name,display,sid;
  if(b.role==='student'){
   if(b.display_name!==undefined)throw C.err(400,'invalid_portal_request');
   sid=C.id(b.student_id);
   const s=await D.one(db,'SELECT id,student_no,full_name FROM students WHERE id=? AND active=1 FOR UPDATE',[sid]);
   if(!s)throw C.err(404,'portal_student_not_found');
   const prior=await D.one(db,'SELECT account_id FROM student_account_links WHERE student_id=? FOR UPDATE',[sid]);
   if(prior)throw C.err(409,'portal_student_account_exists');
   name=username(b.username||s.student_no);display=String(s.full_name);
  }else{
   if(b.student_id!==undefined)throw C.err(400,'invalid_portal_request');
   name=username(b.username);display=C.saneString(b.display_name,180);
  }
  const id=await newAccount(db,name,b.role,display,pass);
  if(sid)await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[id,sid]);
  await D.log(db,u.id,'portal_account_created','accounts',id);
  return {ok:true,id:Number(id),role:b.role,username:name,temporary_password:hasPass?undefined:pass};
 });
}
async function reset(p,u,id){
 S.admin(u);return D.tx(p,async db=>{
  const a=await account(db,id),pass=secret(),h=C.freshPassword(pass);
  await db.execute('UPDATE accounts SET password_salt=?,password_hash=? WHERE id=?',[h.salt,h.hash,a.id]);
  await db.execute('DELETE FROM sessions WHERE account_id=?',[a.id]);
  // Authenticated admin password resets should clear only this account's
  // previous login lock; otherwise the new password still cannot be used.
  await db.execute('DELETE FROM login_attempts WHERE username=?',[a.username]);
  await D.log(db,u.id,'portal_password_reset','accounts',a.id);
  return {ok:true,username:a.username,temporary_password:pass};
 });
}
async function status(p,u,id,b){
 S.admin(u);keys(b,['active','expected_active']);
 const active=integer(b.active,-1,1,'invalid_portal_status',0);
 // Do not let an outdated status button undo a suspension by another Admin.
 // The protected account row is locked in this transaction by account().
 const expected=integer(b.expected_active,-1,1,'portal_status_revision_required',0);
 return D.tx(p,async db=>{
  const a=await account(db,id);
  if(Number(a.active)!==expected)throw C.err(409,'portal_status_changed_reload');
  if(active===expected)return {ok:true,active,changed:false};
  await db.execute('UPDATE accounts SET active=? WHERE id=?',[active,a.id]);
  await db.execute('DELETE FROM sessions WHERE account_id=?',[a.id]);
  await D.log(db,u.id,active?'portal_account_activated':'portal_account_suspended','accounts',a.id);
  return {ok:true,active,changed:true};
 });
}
async function archive(p,u,id,b){
 S.admin(u);keys(b,['confirm']);
 return D.tx(p,async db=>{
  const a=await account(db,id);
  if(b.confirm!==a.username)throw C.err(400,'portal_username_confirmation_mismatch');
  await db.execute('DELETE FROM sessions WHERE account_id=?',[a.id]);
  if(a.role==='student')await db.execute('DELETE FROM student_account_links WHERE account_id=?',[a.id]);
  else await db.execute('DELETE FROM guardian_student_links WHERE guardian_id=?',[a.id]);
  await db.execute('UPDATE accounts SET active=0 WHERE id=?',[a.id]);
  await D.log(db,u.id,'portal_account_unlinked_archived','accounts',a.id);
  return {ok:true,archived:true,history_retained:true};
 });
}
async function attach(p,u,b){
 S.admin(u);keys(b,['guardian_account_id','student_id','identity_verified']);
 if(b.identity_verified!==true)throw C.err(400,'guardian_identity_confirmation_required');
 const gid=C.id(b.guardian_account_id),sid=C.id(b.student_id);
 return D.tx(p,async db=>{
  const g=await D.one(db,"SELECT id FROM accounts WHERE id=? AND role='guardian' AND active=1 FOR UPDATE",[gid]);
  const s=await D.one(db,'SELECT id FROM students WHERE id=? AND active=1 FOR UPDATE',[sid]);
  if(!g||!s)throw C.err(404,'portal_link_target_not_found');
  const prior=await D.one(db,'SELECT guardian_id FROM guardian_student_links WHERE guardian_id=? AND student_id=? FOR UPDATE',[gid,sid]);
  if(prior)return {ok:true,changed:false};
  await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[gid,sid]);
  await D.log(db,u.id,'portal_guardian_link_created','students',sid);
  return {ok:true,changed:true};
 });
}
async function revoke(p,u,guardian,student){
 S.admin(u);const gid=C.id(guardian),sid=C.id(student);
 return D.tx(p,async db=>{
  const prior=await D.one(db,'SELECT guardian_id FROM guardian_student_links WHERE guardian_id=? AND student_id=? FOR UPDATE',[gid,sid]);
  if(!prior)throw C.err(404,'portal_link_not_found');
  await db.execute('DELETE FROM guardian_student_links WHERE guardian_id=? AND student_id=?',[gid,sid]);
  await D.log(db,u.id,'portal_guardian_link_revoked','students',sid);
  return {ok:true};
 });
}
async function importRow(p,u,b){
 S.admin(u);keys(b,['phase','rows','relationships_verified']);
 if(!['student','guardian'].includes(b.phase)||!Array.isArray(b.rows)||b.rows.length!==1||!obj(b.rows[0]))
  throw C.err(400,'invalid_portal_import');
 const r=b.rows[0];keys(r,['student_no','full_name','student_username','student_password',
  'guardian_name','guardian_username','guardian_password']);
 const no=C.saneString(r.student_no,32);
 // Omitted username preserves a previously customized existing login;
 // newly created student accounts still use the student number.
 const requestedStudentUser=r.student_username?username(r.student_username):null;
 const studentUser=requestedStudentUser||username(no);
 if(b.phase==='guardian'&&b.relationships_verified!==true)
  throw C.err(400,'guardian_identity_confirmation_required');
 return D.tx(p,async db=>{
  const s=await D.one(db,'SELECT id,full_name FROM students WHERE student_no=? AND active=1 FOR UPDATE',[no]);
  if(!s)throw C.err(404,'portal_student_not_found');
  if(b.phase==='student'){
   const linked=await D.one(db,['SELECT a.id,a.username,a.role,a.active FROM student_account_links sl',
    'JOIN accounts a ON a.id=sl.account_id WHERE sl.student_id=? FOR UPDATE'].join(' '),[s.id]);
   if(linked&&linked.role&&linked.role!=='student')
    throw C.err(409,'portal_student_account_wrong_role');
   if(linked&&Number(linked.active)!==1)
    throw C.err(409,'portal_student_account_suspended');
   if(linked&&requestedStudentUser&&linked.username!==requestedStudentUser)
    throw C.err(409,'portal_student_username_conflict');
   let id=linked?.id,created=false;
   if(!id){
    if(!r.student_password)throw C.err(400,'student_new_password_required');
    id=await newAccount(db,studentUser,'student',String(s.full_name),password(r.student_password));
    await db.execute('INSERT INTO student_account_links(account_id,student_id) VALUES(?,?)',[id,s.id]);
    created=true;
   }else if(r.student_password){
    const h=C.freshPassword(password(r.student_password));
    await db.execute('UPDATE accounts SET password_salt=?,password_hash=? WHERE id=?',[h.salt,h.hash,id]);
    await db.execute('DELETE FROM sessions WHERE account_id=?',[id]);
    await db.execute('DELETE FROM login_attempts WHERE username=?',[studentUser]);
   }
   // Student names remain sourced from the school roster, not login edits.
   // Re-import never changes account links, score or attendance histories.
   if(!created)await db.execute('UPDATE accounts SET display_name=? WHERE id=?',
    [String(s.full_name),id]);
   await D.log(db,u.id,created?'portal_student_import_created':'portal_student_import_updated','accounts',id);
   return {ok:true,items:[{student_no:no,role:'student',created}]};
  }
  const guardianUser=username(r.guardian_username);
  const display=C.saneString(r.guardian_name,180);
  const existing=await D.one(db,'SELECT id,role,active FROM accounts WHERE username=? FOR UPDATE',[guardianUser]);
  if(existing&&existing.role!=='guardian')throw C.err(409,'portal_username_exists');
  if(existing&&Number(existing.active)!==1)throw C.err(409,'portal_guardian_account_suspended');
  let gid=existing?.id,created=false;
  if(!gid){
   if(!r.guardian_password)throw C.err(400,'guardian_new_password_required');
   gid=await newAccount(db,guardianUser,'guardian',display,password(r.guardian_password));
   created=true;
  }else{
   await db.execute('UPDATE accounts SET display_name=? WHERE id=?',[display,gid]);
   if(r.guardian_password){
    const h=C.freshPassword(password(r.guardian_password));
    await db.execute('UPDATE accounts SET password_salt=?,password_hash=? WHERE id=?',[h.salt,h.hash,gid]);
    await db.execute('DELETE FROM sessions WHERE account_id=?',[gid]);
    await db.execute('DELETE FROM login_attempts WHERE username=?',[guardianUser]);
   }
  }
  const linked=await D.one(db,'SELECT guardian_id FROM guardian_student_links WHERE guardian_id=? AND student_id=? FOR UPDATE',[gid,s.id]);
  if(!linked)await db.execute('INSERT INTO guardian_student_links(guardian_id,student_id) VALUES(?,?)',[gid,s.id]);
  await D.log(db,u.id,'portal_guardian_import_linked','students',s.id);
  return {ok:true,items:[{student_no:no,role:'guardian',created,linked:!linked}]};
 });
}
module.exports={pageOpts,summary,accounts,links,roomStatus,create,reset,status,archive,attach,revoke,importRow};
