'use strict';
// Student and guardian account edits: immutable role and relationships.
// Password changes in the portal remain on the existing verified endpoint.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const Portal=require('./legacy-portal-admin-live.cjs');
const has=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
function strict(body,allowed){
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).some(k=>!allowed.includes(k)))
  throw C.err(400,'invalid_portal_profile_request');
}
function username(v){
 if(typeof v!=='string')throw C.err(400,'invalid_portal_username');
 const name=v.trim().toLowerCase();
 if(!/^[a-z0-9._-]{3,80}$/.test(name))throw C.err(400,'invalid_portal_username');
 return name;
}
function display(v){return C.saneString(v,180);}
function password(v){
 if(typeof v!=='string'||v.length<8||v.length>128||/^(?:\d{13})$/.test(v))
  throw C.err(400,'invalid_portal_password');
 return v;
}
function role(u,isAdmin){
 if(isAdmin)S.admin(u);
 else if(!['student','guardian'].includes(u?.role))throw C.err(403,'portal_required');
}
async function account(db,id,lock=false){
 const a=await D.one(db,`SELECT id,username,display_name,role,active,
  password_salt,password_hash FROM accounts WHERE id=? AND role IN ('student','guardian')`+
  (lock?' FOR UPDATE':''),[C.id(id)]);
 if(!a)throw C.err(404,'portal_account_not_found');
 return a;
}
async function studentLink(db,id){
 return D.one(db,`SELECT s.id,s.student_no,s.full_name FROM student_account_links sl
  JOIN students s ON s.id=sl.student_id WHERE sl.account_id=?`,[C.id(id)]);
}
async function read(db,u,id=null){
 const isAdmin=id!=null;
 role(u,isAdmin);
 const a=await account(db,isAdmin?id:u.id);
 const student=a.role==='student'?await studentLink(db,a.id):null;
 return {ok:true,id:Number(a.id),username:a.username,display_name:a.display_name,
  role:a.role,active:Number(a.active)===1,
  can_edit_username:isAdmin||a.role==='guardian',
  can_edit_display_name:a.role==='guardian',
  can_edit_password:isAdmin,
  student_id:student?.id==null?null:Number(student.id),
  student_no:student?.student_no||null,
  student_full_name:student?.full_name||null};
}
async function save(pool,u,id,body){
 const isAdmin=id!=null;
 role(u,isAdmin);
 strict(body,isAdmin?['username','display_name','password','active']:
  ['username','display_name','current_password']);
 return D.tx(pool,async db=>{
  const a=await account(db,isAdmin?id:u.id,true);
  const previous=a.username;
  const nextName=has(body,'username')?username(body.username):previous;
  const renamed=nextName!==previous;
  if(!isAdmin&&a.role!=='guardian')throw C.err(403,'student_roster_profile_readonly');
  if(a.role==='student'&&has(body,'display_name'))
   throw C.err(400,'student_name_from_school_roster');
  const nextDisplay=a.role==='guardian'&&has(body,'display_name')?
   display(body.display_name):a.display_name;
  const changedDisplay=nextDisplay!==a.display_name;
  const nextActive=isAdmin&&has(body,'active')?
   (body.active===true||body.active===1?1:
    body.active===false||body.active===0?0:NaN):
   Number(a.active);
  if(![0,1].includes(nextActive))throw C.err(400,'invalid_portal_status');
  const statusChanged=nextActive!==Number(a.active);
  const hasNewPassword=isAdmin&&body.password!==undefined&&body.password!=='';
  const pwd=hasNewPassword?password(body.password):null;
  // A portal owner may change a login name, but must prove the password.
  if(!isAdmin&&renamed&&!C.verifyPassword(body.current_password,a.password_salt,a.password_hash))
   throw C.err(403,'incorrect_password');
  if(renamed){
   const used=await D.one(db,'SELECT id FROM accounts WHERE username=? AND id<>? FOR UPDATE',
    [nextName,a.id]);
   if(used)throw C.err(409,'portal_username_exists');
  }
  if(renamed||changedDisplay||statusChanged||pwd){
   const hash=pwd?C.freshPassword(pwd):null;
   if(hash)await db.execute(`UPDATE accounts SET username=?,display_name=?,
    active=?,password_salt=?,password_hash=? WHERE id=?`,
    [nextName,nextDisplay,nextActive,hash.salt,hash.hash,a.id]);
   else await db.execute('UPDATE accounts SET username=?,display_name=?,active=? WHERE id=?',
    [nextName,nextDisplay,nextActive,a.id]);
  }
  const revoke=renamed||statusChanged||Boolean(pwd);
  if(revoke){
   await db.execute('DELETE FROM sessions WHERE account_id=?',[a.id]);
   await db.execute('DELETE FROM login_attempts WHERE username IN (?,?)',
    [previous,nextName]);
  }
  if(renamed||changedDisplay||statusChanged||pwd)
   await D.log(db,u.id,isAdmin?'portal_account_admin_edited':'portal_profile_self_edited',
    'accounts',a.id);
  return {ok:true,id:Number(a.id),username:nextName,
   display_name:nextDisplay,role:a.role,active:nextActive===1,
   changed:renamed||changedDisplay||statusChanged||Boolean(pwd),
   relogin:revoke};
 });
}
module.exports={read,save,username,password};
