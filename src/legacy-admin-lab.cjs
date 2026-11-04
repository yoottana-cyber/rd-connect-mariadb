'use strict';
// LAB-only authenticated administrative writes reusing MariaDB's audit/txn rules.
// Keep history, NEVER physically delete teacher, timetable or student records.
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const {tx,one,log}=D;
const yes=v=>{
 if(v!==0&&v!==1&&v!==false&&v!==true)throw C.err(400,'invalid_account_status');
 return Number(Boolean(v));
};
async function updateUser(pool,u,accountId,input){
 S.admin(u);const id=C.id(accountId);
 if(String(u.id)===id)throw C.err(403,'cannot_change_own_account');
 if(!input||typeof input!=='object')throw C.err(400,'invalid_account');
 if(Object.keys(input).some(k=>!['display_name','active','student_affairs'].includes(k)))
  throw C.err(400,'invalid_account_update');
 const name=C.saneString(input.display_name,180),active=yes(input.active);
 return tx(pool,async db=>{
  const old=await one(db,'SELECT id,role,active FROM accounts WHERE id=? FOR UPDATE',[id]);
  if(!old||old.role==='admin')throw C.err(403,'protected_or_missing_account');
  let role=old.role;
  if(old.role==='teacher'&&typeof input.student_affairs==='boolean'&&input.student_affairs)
   role='affairs';
  // Existing affairs users are allowed to teach; cannot silently demote them.
  await db.execute('UPDATE accounts SET display_name=?,active=?,role=? WHERE id=?',
   [name,active,role,id]);
  if(Number(old.active)!==active||role!==old.role)
   await db.execute('DELETE FROM sessions WHERE account_id=?',[id]);
  await log(db,u.id,'legacy_admin_account_updated','accounts',id);
  return {ok:true,id:Number(id),active,role};
 });
}
async function disableUser(pool,u,accountId,confirmation){
 S.admin(u);const id=C.id(accountId);
 if(String(u.id)===id)throw C.err(403,'cannot_change_own_account');
 return tx(pool,async db=>{
  const user=await one(db,'SELECT id,username,role,active FROM accounts WHERE id=? FOR UPDATE',[id]);
  if(!user||user.role==='admin')throw C.err(403,'protected_or_missing_account');
  if(confirmation!==user.username)throw C.err(400,'confirmation_username_mismatch');
  await db.execute('UPDATE accounts SET active=0 WHERE id=?',[id]);
  await db.execute('DELETE FROM sessions WHERE account_id=?',[id]);
  await log(db,u.id,'legacy_admin_account_disabled','accounts',id);
  return {ok:true,archived:true,history_retained:true};
 });
}
module.exports={yes,updateUser,disableUser};
