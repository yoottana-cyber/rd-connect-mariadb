'use strict';
// LIVE MariaDB personnel import used by the EXISTING import center.
// Never gives an administrator role based on a source-school position code.
// No plaintext national identifiers or passwords are stored in profiles.
const crypto=require('node:crypto');
const C=require('./core.cjs'),D=require('./database.cjs'),S=require('./service.cjs');
const POSITION=new Set('0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26'.split(' '));
const PERSON_TYPE=new Set('1 2 3 4 5'.split(' '));
const SUBJECT=new Set('0 1 2 3 4 5 6 7 8 9 10'.split(' '));
const SOURCE_ROLE=new Set(['0','3','4','5']);
const HEADER_OLD=['username','full_name','role','password'];
const HEADER_FORM=['title','firstname','lastname','username2','password','role','national_id','position','person_type','subject','mobile_no'];
const PROFILE_TABLE=[
 'CREATE TABLE IF NOT EXISTS personnel_profiles (',
 'username VARCHAR(80) NOT NULL PRIMARY KEY,',
 'account_id BIGINT UNSIGNED NULL UNIQUE,',
 'title VARCHAR(30) NOT NULL DEFAULT \'\',',
 'firstname VARCHAR(100) NOT NULL DEFAULT \'\',',
 'lastname VARCHAR(100) NOT NULL DEFAULT \'\',',
 'source_role VARCHAR(10) NOT NULL,',
 'position_code VARCHAR(3) NULL,',
 'person_type_code VARCHAR(3) NULL,',
 'subject_code VARCHAR(3) NULL,',
 'mobile_no VARCHAR(10) NULL,',
 'national_id_cipher VARBINARY(96) NULL,',
 'national_id_hash CHAR(64) NULL UNIQUE,',
 'national_id_last4 CHAR(4) NULL,',
 'updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
 'CONSTRAINT fk_personnel_profiles_account FOREIGN KEY (account_id)',
 'REFERENCES accounts(id) ON DELETE SET NULL',
 ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
].join(' ');
function value(v,max=100){
 if(v===null||v===undefined||v==='')return '';
 if(typeof v!=='string'&&typeof v!=='number')throw C.err(400,'invalid_personnel_field');
 const x=String(v).trim();
 if(x.length>max||/[\x00-\x1f\x7f<>\ufffd]/.test(x))throw C.err(400,'invalid_personnel_field');
 return x;
}
function code(v,options){
 const raw=value(v,10);
 if(!raw)return null;
 if(!options.has(raw))throw C.err(400,'invalid_personnel_code');
 return raw;
}
function normalize(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw C.err(400,'invalid_personnel_row');
 const source_row=Number(raw.source_row)||0;
 const username=value(raw.username||raw.username2,80).toLowerCase();
 if(!/^[a-z0-9._-]{3,40}$/.test(username))throw C.err(400,'invalid_personnel_username');
 const password=typeof raw.password==='string'?raw.password:'';
 if(password.length>128||/[\x00-\x1f\x7f]/.test(password)||
  /^\d{13}$/.test(password))throw C.err(400,'invalid_personnel_password');
 let legacy=false,title='',firstname='',lastname='',full_name='',source_role,role;
 const hasParts=Object.hasOwn(raw,'firstname')||Object.hasOwn(raw,'lastname')||
  Object.hasOwn(raw,'title')||Object.hasOwn(raw,'username2');
 if(hasParts){
  title=value(raw.title,30);
  firstname=value(raw.firstname,100);
  lastname=value(raw.lastname,100);
  if(!title||!firstname||!lastname)throw C.err(400,'personnel_name_required');
  full_name=title+firstname+' '+lastname;
  source_role=value(raw.role,10);
  if(!SOURCE_ROLE.has(source_role))throw C.err(400,'invalid_personnel_source_role');
 }else{
  legacy=true;
  full_name=value(raw.display_name||raw.full_name,180);
  if(!full_name)throw C.err(400,'personnel_name_required');
  source_role=value(raw.role,10).toLowerCase();
  if(!['teacher','staff'].includes(source_role))throw C.err(400,'invalid_personnel_source_role');
 }
 const position_code=code(raw.position,POSITION);
 const person_type_code=code(raw.person_type,PERSON_TYPE);
 const subject_code=code(raw.subject,SUBJECT);
 const mobile_no=value(raw.mobile_no,10);
 if(mobile_no&&!/^0\d{9}$/.test(mobile_no))throw C.err(400,'invalid_personnel_mobile');
 const national_id=value(raw.national_id,13);
 if(national_id&&!/^\d{13}$/.test(national_id))throw C.err(400,'invalid_personnel_national_id');
 // Source form: 3=teacher; 4=generic staff; 0=public; 5=executive.
 // Position 12 explicitly identifies school-affairs work.
 // Generic staff/management must NOT be silently granted affairs/admin.
 if(legacy)role=source_role==='staff'?'affairs':'teacher';
 else role=position_code==='12'&&['3','4'].includes(source_role)?'affairs':
  source_role==='3'?'teacher':null;
 if(full_name.length>180)throw C.err(400,'personnel_name_too_long');
 if(role&&!password){} // Existing accounts never need a password to import metadata.
 return {source_row,username,full_name,title,firstname,lastname,source_role,
  position_code,person_type_code,subject_code,mobile_no,national_id,
  password,account_role:role,profile_only:!role};
}
function validateBatch(body,limit=50){
 if(!body||typeof body!=='object'||Array.isArray(body)||
  !['skip','update'].includes(body.mode)||!Array.isArray(body.people)||
  !body.people.length||body.people.length>limit)
  throw C.err(400,'invalid_personnel_batch');
 // Only the canonical eleven school personnel columns are accepted by
 // this endpoint. The old four-field CSV/XLSX import contract is retired.
 const allowed=new Set([...HEADER_FORM,'source_row']);
 for(const entry of body.people){
  if(!entry||typeof entry!=='object'||Array.isArray(entry)||
    !HEADER_FORM.every(key=>Object.hasOwn(entry,key))||
    Object.keys(entry).some(key=>!allowed.has(key)))
   throw C.err(400,'personnel_teacher_xls_required');
 }
 const items=body.people.map(normalize),seen=new Set();
 for(const item of items){
  if(seen.has(item.username))throw C.err(400,'duplicate_personnel_username');
  seen.add(item.username);
 }
 return {mode:body.mode,items};
}
async function indexedAccounts(db,items,lock=false){
 const placeholders=items.map(()=>'?').join(',');
 const rows=await D.rows(db,'SELECT id,username,role,active,display_name FROM accounts WHERE username IN ('+
  placeholders+')'+(lock?' FOR UPDATE':''),items.map(x=>x.username));
 return new Map(rows.map(x=>[String(x.username).toLowerCase(),x]));
}
async function indexedProfiles(db,items,lock=false){
 try{
  const rows=await D.rows(db,
   'SELECT username,account_id FROM personnel_profiles WHERE username IN ('+
    items.map(()=>'?').join(',')+')'+(lock?' FOR UPDATE':''),
   items.map(x=>x.username));
  return new Map(rows.map(x=>[String(x.username).toLowerCase(),x]));
 }catch(error){
  if(error?.code==='ER_NO_SUCH_TABLE'&&!lock)return new Map();
  throw error;
 }
}
function classify(item,account,profile,mode){
 // Username alone is not permission to steal an existing personnel profile.
 // A profile already linked to another account is an integrity conflict;
 // only an unlinked profile may be attached to the matching account.
 if(profile?.account_id!=null&&
    (!account||String(profile.account_id)!==String(account.id)))
  return {status:'error',message:'ทะเบียนบุคลากรเชื่อมกับบัญชีอื่น กรุณาตรวจสอบความสัมพันธ์ก่อนนำเข้า'};
 if(account&&(!['teacher','affairs'].includes(account.role)))
  return {status:'error',message:'Username นี้เป็นบัญชีที่มีสิทธิ์อื่น ห้ามเขียนทับ'};
 if(account&&Number(account.active)!==1)
  return {status:'error',message:'บัญชีถูกปิดใช้งาน กรุณาตรวจสอบก่อนนำเข้า'};
 const present=Boolean(account||profile);
 if(present&&mode==='skip')return {status:'skipped',message:'ข้าม Username ที่มีอยู่แล้ว'};
 if(!present&&item.account_role){
  const min=item.account_role==='affairs'?12:10;
  if(item.password.length<min)return {status:'error',message:'บัญชีใหม่ต้องมีรหัสผ่านอย่างน้อย '+min+' ตัวอักษร'};
 }
 if(present)return {status:'update',message:account?
  'อัปเดตชื่อและข้อมูลบุคลากร โดยคงรหัสผ่านและสิทธิ์เดิม':
  'อัปเดตทะเบียนบุคลากร (ไม่มีบัญชีเข้าสู่ระบบ)'};
 return item.account_role?
  {status:'ready',message:'เพิ่มบัญชี '+(item.account_role==='affairs'?'ฝ่ายกิจการ':'ครู')+' และข้อมูลบุคลากร'}:
  {status:'ready',message:'เพิ่มทะเบียนบุคลากรเท่านั้น ไม่สร้างบัญชีเข้าสู่ระบบ'};
}
function publicItem(item,result){
 return {source_row:item.source_row,username:item.username,display_name:item.full_name,
  role:item.account_role||'profile_only',source_role:item.source_role,
  status:result.status,message:result.message||''};
}
async function preview(db,u,body){
 S.admin(u);
 const {mode,items}=validateBatch(body);
 const [accounts,profiles]=await Promise.all([indexedAccounts(db,items),indexedProfiles(db,items)]);
 return {ok:true,items:items.map(item=>publicItem(item,
  classify(item,accounts.get(item.username),profiles.get(item.username),mode)))};
}
function sensitive(value,secret){
 if(!value)return {cipher:null,hash:null,last4:null};
 if(typeof secret!=='string'||secret.length<32)throw C.err(500,'personnel_crypto_unavailable');
 const key=crypto.createHash('sha256').update('RD-PERSONNEL-V1:'+secret).digest();
 const iv=crypto.randomBytes(12);
 const enc=crypto.createCipheriv('aes-256-gcm',key,iv);
 const ciphertext=Buffer.concat([enc.update(value,'utf8'),enc.final()]);
 return {
  cipher:Buffer.concat([iv,enc.getAuthTag(),ciphertext]),
  hash:crypto.createHmac('sha256',key).update(value).digest('hex'),
  last4:value.slice(-4)
 };
}
let schemaReady=false;
async function ensureSchema(pool){
 if(schemaReady)return;
 const connection=await pool.getConnection();
 try{
  await connection.execute(PROFILE_TABLE);
  schemaReady=true;
 }catch(error){
  if(['ER_TABLEACCESS_DENIED_ERROR','ER_DBACCESS_DENIED_ERROR',
   'ER_SPECIFIC_ACCESS_DENIED_ERROR'].includes(error?.code))
   throw C.err(503,'personnel_profile_schema_install_required');
  throw error;
 }finally{connection.release()}
}
async function commit(pool,u,body,secret){
 S.admin(u);
 const {mode,items}=validateBatch(body,5);
 await ensureSchema(pool);
 return D.tx(pool,async db=>{
  const accounts=await indexedAccounts(db,items,true);
  const profiles=await indexedProfiles(db,items,true);
  const results=[];
  let created=0,updated=0,skipped=0,profilesOnly=0;
  for(const item of items){
   const account=accounts.get(item.username),profile=profiles.get(item.username);
   const decision=classify(item,account,profile,mode);
   if(decision.status==='error')throw C.err(409,'personnel_import_conflict');
   if(decision.status==='skipped'){
    skipped++;results.push(publicItem(item,decision));continue;
   }
   let accountId=account?.id||null;
   if(!account&&item.account_role){
    const credentials=C.freshPassword(item.password);
    const [createdAccount]=await db.execute(
     'INSERT INTO accounts(username,password_salt,password_hash,display_name,role) VALUES(?,?,?,?,?)',
     [item.username,credentials.salt,credentials.hash,item.full_name,item.account_role]);
    accountId=createdAccount.insertId;
   }else if(account){
    await db.execute('UPDATE accounts SET display_name=? WHERE id=?',
     [item.full_name,accountId]);
   }
   // An optional national ID remains unchanged when the input is blank.
   // Actual ID is encrypted with AES-GCM, searchable only by a keyed HMAC,
   // never echoed in previews or stored in plaintext.
   const id=sensitive(item.national_id,secret);
   const detail=[item.full_name,item.title,item.firstname,item.lastname,item.source_role,
    item.position_code,item.person_type_code,item.subject_code,item.mobile_no,
    id.cipher,id.hash,id.last4];
   if(profile){
    await db.execute([
     'UPDATE personnel_profiles SET',
     'account_id=?,title=?,firstname=?,lastname=?,source_role=?,',
     'position_code=?,person_type_code=?,subject_code=?,mobile_no=?,',
     'national_id_cipher=COALESCE(?,national_id_cipher),',
     'national_id_hash=COALESCE(?,national_id_hash),',
     'national_id_last4=COALESCE(?,national_id_last4)',
     'WHERE username=?'
    ].join(' '),[accountId,...detail.slice(1),item.username]);
   }else{
    await db.execute([
     'INSERT INTO personnel_profiles(username,account_id,title,firstname,lastname,source_role,',
     'position_code,person_type_code,subject_code,mobile_no,national_id_cipher,',
     'national_id_hash,national_id_last4) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ].join(' '),[item.username,accountId,...detail.slice(1)]);
   }
   const change=decision.status==='update'?'personnel_import_updated':'personnel_import_created';
   await D.log(db,u.id,change,'accounts',accountId||item.username);
   if(decision.status==='update')updated++;else created++;
   if(!accountId)profilesOnly++;
   results.push(publicItem(item,{...decision,
    status:decision.status==='update'?'updated':'imported'}));
  }
  return {ok:true,created,updated,skipped,profiles_only:profilesOnly,items:results};
 });
}

// Individual account form: Admin selects the existing "position / primary duty".
// Position 12 (student affairs officer) maps to the existing affairs LOGIN role.
// Other positions create standard teacher/staff accounts. The legacy login_role
// field is accepted for old clients but never used to grant permissions.
function validateNewAccount(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).some(k=>![
     ...HEADER_FORM,'login_role'
    ].includes(k))||
    (body.login_role!==undefined&&!['teacher','affairs'].includes(body.login_role)))
  throw C.err(400,'invalid_personnel_account_request');
 const item=normalize(body);
 // This field describes the registry classification, not API permissions.
 // Admin may create accounts for executives or general personnel, too.
 // Internal account roles remain teacher by default or affairs at position 12.
 if(!item.title||!item.firstname||!item.lastname)
  throw C.err(400,'personnel_name_required');
 if(!item.national_id||!/^\d{13}$/.test(item.national_id))
  throw C.err(400,'personnel_national_id_required');
 const account_role=item.position_code==='12'?'affairs':'teacher';
 const minimum=account_role==='affairs'?12:10;
 if(item.password.length<minimum)
  throw C.err(400,'personnel_password_minimum');
 return {...item,account_role,profile_only:false};
}
async function checkUsername(db,u,raw){
 S.admin(u);
 const username=value(raw,80).toLowerCase();
 if(!/^[a-z0-9._-]{3,40}$/.test(username))
  throw C.err(400,'invalid_personnel_username');
 const acct=await D.one(db,'SELECT id FROM accounts WHERE username=?',[username]);
 let profile=null;
 try{
  profile=await D.one(db,'SELECT username FROM personnel_profiles WHERE username=?',[username]);
 }catch(e){if(e?.code!=='ER_NO_SUCH_TABLE')throw e}
 return {ok:true,username,available:!acct&&!profile,
  existing_account:Boolean(acct),existing_profile:Boolean(profile)};
}
async function createAccount(pool,u,body,secret){
 S.admin(u);
 const item=validateNewAccount(body);
 await ensureSchema(pool);
 return D.tx(pool,async db=>{
  const account=await D.one(db,'SELECT id FROM accounts WHERE username=? FOR UPDATE',
   [item.username]);
  if(account)throw C.err(409,'personnel_username_exists');
  const previous=await D.one(db,
   'SELECT username,account_id FROM personnel_profiles WHERE username=? FOR UPDATE',
   [item.username]);
  if(previous?.account_id)throw C.err(409,'personnel_username_exists');
  const pass=C.freshPassword(item.password),id=sensitive(item.national_id,secret);
  const [newAccount]=await db.execute(
   'INSERT INTO accounts(username,password_salt,password_hash,display_name,role) VALUES(?,?,?,?,?)',
   [item.username,pass.salt,pass.hash,item.full_name,item.account_role]);
  const accountId=newAccount.insertId;
  const params=[accountId,item.title,item.firstname,item.lastname,item.source_role,
   item.position_code,item.person_type_code,item.subject_code,item.mobile_no,
   id.cipher,id.hash,id.last4];
  if(previous){
   await db.execute([
    'UPDATE personnel_profiles SET',
    'account_id=?,title=?,firstname=?,lastname=?,source_role=?,',
    'position_code=?,person_type_code=?,subject_code=?,mobile_no=?,',
    'national_id_cipher=?,national_id_hash=?,national_id_last4=?',
    'WHERE username=? AND account_id IS NULL'
   ].join(' '),[...params,item.username]);
  }else{
   await db.execute([
    'INSERT INTO personnel_profiles(username,account_id,title,firstname,lastname,source_role,',
    'position_code,person_type_code,subject_code,mobile_no,national_id_cipher,',
    'national_id_hash,national_id_last4) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
   ].join(' '),[item.username,...params]);
  }
  await D.log(db,u.id,'personnel_account_created','accounts',accountId);
  return {ok:true,created:true,account_id:Number(accountId),
   username:item.username,display_name:item.full_name,role:item.account_role};
 });
}
module.exports={HEADER_OLD,HEADER_FORM,PROFILE_TABLE,POSITION,PERSON_TYPE,SUBJECT,
 normalize,validateBatch,classify,publicItem,preview,commit,sensitive,ensureSchema,
 validateNewAccount,checkUsername,createAccount};
