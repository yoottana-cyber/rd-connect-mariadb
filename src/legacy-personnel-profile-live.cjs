'use strict';
// Full staff profile updates, sharing the same personnel_profiles storage and
// sanitizers as the existing manual Add Account form. No new schema.
const C=require('./core.cjs'),D=require('./database.cjs'),Personnel=require('./legacy-personnel-import-live.cjs');
const crypto=require('node:crypto');
const {POSITION,PERSON_TYPE,SUBJECT}=Personnel;
const STAFF=new Set(['teacher','affairs','admin']);
const WRITABLE=new Set(['title','firstname','lastname','username2','role','position',
 'person_type','subject','mobile_no','national_id','password','login_role','active','current_password','revision']);
function text(v,max){
 if(typeof v!=='string')throw C.err(400,'invalid_personnel_field');
 const s=v.trim();
 if(s.length>max||/[\x00-\x1f\x7f<>\ufffd]/.test(s))throw C.err(400,'invalid_personnel_field');
 return s;
}
function coded(v,allowed){
 const s=text(v==null?'':String(v),10);
 if(s&&!allowed.has(s))throw C.err(400,'invalid_personnel_code');
 return s||null;
}
function inputFields(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
   Object.keys(body).some(k=>!WRITABLE.has(k)))
  throw C.err(400,'invalid_personnel_account_request');
 const username=text(body.username2,80).toLowerCase();
 if(!/^[a-z0-9._-]{3,40}$/.test(username))throw C.err(400,'invalid_personnel_username');
 const title=text(body.title,30),firstname=text(body.firstname,100),
  lastname=text(body.lastname,100);
 if(!title||!firstname||!lastname)throw C.err(400,'personnel_name_required');
 const display_name=title+firstname+' '+lastname;
 if(display_name.length>180)throw C.err(400,'personnel_name_too_long');
 const source_role=coded(body.role,new Set(['0','3','4','5']));
 if(!source_role)throw C.err(400,'invalid_personnel_source_role');
 const position_code=coded(body.position,POSITION),
  person_type_code=coded(body.person_type,PERSON_TYPE),
  subject_code=coded(body.subject,SUBJECT);
 const mobile_no=text(body.mobile_no||'',10);
 if(mobile_no&&!/^0\d{9}$/.test(mobile_no))throw C.err(400,'invalid_personnel_mobile');
 const national_id=text(body.national_id||'',13);
 if(national_id&&!/^\d{13}$/.test(national_id))throw C.err(400,'invalid_personnel_national_id');
 const password=body.password===undefined?'':body.password;
 if(typeof password!=='string'||password.length>128||
   /[\x00-\x1f\x7f]/.test(password)||/^\d{13}$/.test(password))
  throw C.err(400,'invalid_personnel_password');
 return {username,title,firstname,lastname,display_name,source_role,
  position_code,person_type_code,subject_code,mobile_no,national_id,password};
}
// Change token covers the account credential, role and EVERY persisted
// personnel field. It is derived server-side and never exposes password hashes
// or full identity numbers. A stale browser form cannot overwrite newer data.
const savedFieldNames=['username','account_id','title','firstname','lastname',
 'source_role','position_code','person_type_code','subject_code','mobile_no',
 'national_id_hash'];
function revision(account,detail){
 const credentials=['id','username','display_name','role','active',
  'password_salt','password_hash'].map(k=>String(account[k]??''));
 const personal=detail===null?null:savedFieldNames.map(k=>String(detail[k]??''));
 return crypto.createHash('sha256').update(JSON.stringify([credentials,personal])).digest('hex');
}
function authorize(u,accountId){
 if(!STAFF.has(u?.role))throw C.err(403,'staff_role_required');
 const self=accountId==null||String(accountId)===String(u.id);
 if(!self&&u.role!=='admin')throw C.err(403,'admin_required');
 return {id:self?C.id(u.id):C.id(accountId),self};
}
async function profile(db,u,accountId=null){
 const {id,self}=authorize(u,accountId);
 const account=await D.one(db,'SELECT id,username,display_name,role,active,password_salt,password_hash FROM accounts WHERE id=?',[id]);
 if(!account||!STAFF.has(account.role)||(!self&&account.role==='admin'))
  throw C.err(404,'personnel_account_not_found');
 let detail=null;
 try{detail=await D.one(db,`SELECT username,account_id,title,firstname,lastname,source_role,position_code,
  person_type_code,subject_code,mobile_no,national_id_last4,national_id_hash
  FROM personnel_profiles WHERE account_id=? OR (username=? AND account_id IS NULL)
  ORDER BY account_id DESC LIMIT 1`,[id,account.username]);}
 catch(e){if(e?.code!=='ER_NO_SUCH_TABLE')throw e}
 return {ok:true,revision:revision(account,detail),account_id:Number(account.id),username:account.username,
  username2:account.username,display_name:account.display_name,login_role:account.role,
  active:Number(account.active)===1,self,
  title:detail?.title||'',firstname:detail?.firstname||'',
  lastname:detail?.lastname||'',role:detail?.source_role||
   (account.role==='admin'?'5':account.role==='teacher'?'3':'4'),
  position:detail?.position_code||'',person_type:detail?.person_type_code||'',
  subject:detail?.subject_code||'',mobile_no:detail?.mobile_no||'',
  national_id_last4:detail?.national_id_last4||'',national_id_saved:Boolean(detail?.national_id_last4)};
}
async function save(pool,u,accountId,body,secret){
 const {id,self}=authorize(u,accountId);
 const data=inputFields(body);
 if(self&&(Object.hasOwn(body,'login_role')||Object.hasOwn(body,'active')))
  throw C.err(403,'personnel_self_permission_denied');
 if(!self&&body.login_role!==undefined&&
  !['teacher','affairs'].includes(body.login_role))
  throw C.err(400,'invalid_personnel_account_request');
 if(self&&typeof body.current_password!=='undefined'&&
  typeof body.current_password!=='string')
  throw C.err(400,'incorrect_password');
 await Personnel.ensureSchema(pool);
 return D.tx(pool,async db=>{
  const old=await D.one(db,`SELECT id,username,display_name,role,active,password_salt,password_hash
   FROM accounts WHERE id=? FOR UPDATE`,[id]);
  if(!old||!STAFF.has(old.role)||(!self&&old.role==='admin'))
   throw C.err(404,'personnel_account_not_found');
  // "ทำงานในระดับ" is school personnel metadata, not an account permission.
  // Admin can save any listed level: teacher(3), staff(4), executive(5),
  // and general(0). Real access remains in accounts.role and explicit grants.
  const changingLogin=data.username!==String(old.username);
  const needsPassword=self&&(changingLogin||Boolean(data.password)||Boolean(data.national_id));
  if(needsPassword&&!C.verifyPassword(body.current_password||'',old.password_salt,old.password_hash))
   throw C.err(403,'incorrect_password');
  const active=self?Number(old.active):(
   body.active===undefined?Number(old.active):
   body.active===true||body.active===1||body.active==='1'?1:
   body.active===false||body.active===0||body.active==='0'?0:NaN);
  if(![0,1].includes(active))throw C.err(400,'invalid_account_status');
  if(self&&!active)throw C.err(403,'personnel_self_permission_denied');
  const profiles=await D.rows(db,`SELECT username,account_id,title,firstname,lastname,
   source_role,position_code,person_type_code,subject_code,mobile_no,national_id_hash
   FROM personnel_profiles
   WHERE account_id=? OR username=? FOR UPDATE`,[id,old.username]);
  if(profiles.length>1||profiles.some(x=>x.account_id!=null&&String(x.account_id)!==id))
   throw C.err(409,'personnel_profile_conflict');
  const original=profiles[0]||null;
  if(typeof body.revision!=='string'||!/^[a-f0-9]{64}$/.test(body.revision))
   throw C.err(400,'personnel_revision_required');
  if(revision(old,original)!==body.revision)
   throw C.err(409,'personnel_profile_changed_reload');
  // Owners may keep their Admin-assigned executive/general classification,
  // but cannot independently acquire or drop those classifications.
  const originalSourceRole=String(original?.source_role||'');
  if(self&&u.role!=='admin'&&data.source_role!==originalSourceRole&&
   (['0','5'].includes(data.source_role)||['0','5'].includes(originalSourceRole)))
   throw C.err(403,'personnel_source_role_admin_required');
  // Personnel may correct their own public profile, but may never award or
  // revoke schoolwide student-affairs access by editing position code 12.
  // Admin is the only actor who can assign or remove this sensitive duty.
  const originalPosition=String(original?.position_code||'');
  if(self&&u.role!=='admin'&&data.position_code!==originalPosition&&
   (data.position_code==='12'||originalPosition==='12'))
   throw C.err(403,'personnel_position_admin_required');
  // A legacy affairs account may have a different saved position. An Admin
  // reassignment of EITHER duty or work level must re-evaluate that stale role:
  // position 12 grants affairs, every other position means ordinary staff.
  // Unrelated name/phone edits do not unexpectedly demote legacy accounts.
  // Owners never acquire permissions through self-service profile edits.
  const adminReassigned=!self&&(
   data.position_code!==originalPosition||
   data.source_role!==originalSourceRole);
  const role=old.role==='admin'?'admin':
   self?old.role:
   data.position_code==='12'?'affairs':
   adminReassigned?'teacher':old.role;
  if(!['teacher','affairs','admin'].includes(role)||
   (!self&&role==='admin'))throw C.err(403,'personnel_self_permission_denied');
  if(data.password&&data.password.length<(role==='affairs'?12:10))
   throw C.err(400,'personnel_password_minimum');
  if(changingLogin){
   const taken=await D.one(db,'SELECT id FROM accounts WHERE username=? AND id<>? FOR UPDATE',
    [data.username,id]);
   const reserved=await D.one(db,'SELECT username FROM personnel_profiles WHERE username=? FOR UPDATE',
    [data.username]);
   if(taken||reserved)throw C.err(409,'personnel_username_exists');
  }
  // A blank national ID means unchanged. No plaintext national ID is returned.
  const sensitive=Personnel.sensitive(data.national_id,secret);
  const pwd=data.password?C.freshPassword(data.password):null;
  const roleChanged=role!==old.role,disabled=active!==Number(old.active);
  if(pwd){
   await db.execute(`UPDATE accounts SET username=?,display_name=?,role=?,active=?,
    password_salt=?,password_hash=? WHERE id=?`,
    [data.username,data.display_name,role,active,pwd.salt,pwd.hash,id]);
  }else await db.execute('UPDATE accounts SET username=?,display_name=?,role=?,active=? WHERE id=?',
   [data.username,data.display_name,role,active,id]);
  const parts=[data.title,data.firstname,data.lastname,data.source_role,
   data.position_code,data.person_type_code,data.subject_code,data.mobile_no,
   sensitive.cipher,sensitive.hash,sensitive.last4];
  if(original){
   await db.execute(`UPDATE personnel_profiles SET username=?,account_id=?,
    title=?,firstname=?,lastname=?,source_role=?,position_code=?,person_type_code=?,
    subject_code=?,mobile_no=?,national_id_cipher=COALESCE(?,national_id_cipher),
    national_id_hash=COALESCE(?,national_id_hash),
    national_id_last4=COALESCE(?,national_id_last4)
    WHERE username=?`,[data.username,id,...parts,original.username]);
  }else await db.execute(`INSERT INTO personnel_profiles
   (username,account_id,title,firstname,lastname,source_role,position_code,
    person_type_code,subject_code,mobile_no,national_id_cipher,national_id_hash,national_id_last4)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,[data.username,id,...parts]);
  // Credential, role or suspension changes immediately revoke all sessions.
  const relogin=Boolean(pwd)||roleChanged||disabled||changingLogin;
  if(relogin)await db.execute('DELETE FROM sessions WHERE account_id=?',[id]);
  if(pwd||changingLogin)
   await db.execute('DELETE FROM login_attempts WHERE username IN (?,?)',
    [old.username,data.username]);
  await D.log(db,u.id,self?'personnel_profile_self_updated':'personnel_profile_admin_updated',
   'accounts',id);
  return {ok:true,account_id:Number(id),username:data.username,
   display_name:data.display_name,login_role:role,active:active===1,relogin};
 });
}
module.exports={authorize,inputFields,revision,profile,save};
