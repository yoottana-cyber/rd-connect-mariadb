'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const P=require('../src/legacy-personnel-import-live.cjs');
const {preview:serve}=require('../src/legacy-preview.cjs');
const secret='strong-school-test-secret-with-64-characters-12345678901234567';
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'};
const sample=(username='teacher1')=>({title:'นาย',firstname:'สมชาย',
 lastname:'ตัวอย่าง',username2:username,role:'3',password:'SecurePass12345',
 national_id:'',position:'3',person_type:'1',subject:'2',mobile_no:'0812345678',
 source_row:3});
const body=(items,mode='skip')=>({mode,people:items});
const accountForm=(username='teacher1')=>{const {source_row,...fields}=sample(username);return fields};
test('old 4-field personnel files and new 11-field personnel registry both normalize',()=>{
 const old=P.normalize({username:'T001',full_name:'ครูสมหญิง ตัวอย่าง',
  role:'teacher',password:'SecurePassword1234'});
 assert.equal(old.username,'t001');
 assert.equal(old.full_name,'ครูสมหญิง ตัวอย่าง');
 assert.equal(old.account_role,'teacher');
 const full=P.normalize(sample());
 assert.equal(full.full_name,'นายสมชาย ตัวอย่าง');
 assert.equal(full.position_code,'3');
 assert.equal(full.person_type_code,'1');
 assert.equal(full.subject_code,'2');
 assert.equal(full.mobile_no,'0812345678');
 assert.equal(full.account_role,'teacher');
 const affairs=P.normalize({...sample('affairs1'),role:'4',position:'12'});
 assert.equal(affairs.account_role,'affairs');
 const head=P.normalize({...sample('head1'),position:'24'});
 assert.equal(head.account_role,'teacher','head-grade position does not silently become admin');
 const executive=P.normalize({...sample('director1'),role:'5',position:'1',password:''});
 assert.equal(executive.account_role,null);
 assert.equal(executive.profile_only,true,'executive profile must not create privileged admin');
 const generic=P.normalize({...sample('staff1'),role:'4',position:'6',password:''});
 assert.equal(generic.account_role,null,'generic staff is not student affairs');
 const oldAffairs=P.normalize({username:'staff2',full_name:'งานกิจการ ตัวอย่าง',
  role:'staff',password:'SecurityPassword1234'});
 assert.equal(oldAffairs.account_role,'affairs','legacy staff represents school affairs explicitly');
});
test('single original teacher.xls contract refuses legacy four-field personnel import batches',()=>{
 const old={username:'legacy1',full_name:'Sample Teacher',role:'teacher',password:'SecurePass2026'};
 assert.throws(()=>P.validateBatch(body([old])),{code:'personnel_teacher_xls_required'});
 const valid=sample('newteacher');
 assert.equal(P.validateBatch(body([valid])).items.length,1);
 const notXls={...valid,legacy_extra:true};
 assert.throws(()=>P.validateBatch(body([notXls])),{code:'personnel_teacher_xls_required'});
});

test('import validation rejects malformed/duplicate/sensitive fields without leaking them',()=>{
 const raw=sample();
 for(const x of [
  {...raw,username2:'teacher@domain'},
  {...raw,role:'admin'},
  {...raw,person_type:'9'},
  {...raw,subject:'99'},
  {...raw,position:'99'},
  {...raw,mobile_no:'1234'},
  {...raw,national_id:'123abc'},
  {...raw,password:'1234567890123'}
 ])assert.throws(()=>P.normalize(x));
 assert.throws(()=>P.validateBatch(body([raw,raw])) ,{code:'duplicate_personnel_username'});
 assert.throws(()=>P.validateBatch(body([raw],'override')),{code:'invalid_personnel_batch'});
 const res=P.publicItem(P.normalize({...raw,national_id:'1234567890123'}),{
  status:'ready',message:'ตรวจผ่าน'});
 assert.equal(JSON.stringify(res).includes('1234567890123'),false);
 assert.equal(JSON.stringify(res).includes('SecurePass12345'),false);
});
test('national ID is encrypted with AES-GCM and indexed by deterministic keyed HMAC',()=>{
 const id='1234567890123',a=P.sensitive(id,secret),b=P.sensitive(id,secret);
 assert.equal(a.last4,'0123');
 assert.equal(a.hash,b.hash);
 assert.notDeepEqual(a.cipher,b.cipher);
 assert.equal(a.cipher.includes(Buffer.from(id,'utf8')),false);
 const key=crypto.createHash('sha256').update('RD-PERSONNEL-V1:'+secret).digest();
 const decrypt=crypto.createDecipheriv('aes-256-gcm',key,a.cipher.subarray(0,12));
 decrypt.setAuthTag(a.cipher.subarray(12,28));
 const plain=Buffer.concat([decrypt.update(a.cipher.subarray(28)),decrypt.final()]);
 assert.equal(plain.toString('utf8'),id);
 assert.deepEqual(P.sensitive('',secret),{cipher:null,hash:null,last4:null});
 assert.throws(()=>P.sensitive(id,'insecure'),{code:'personnel_crypto_unavailable'});
 assert.ok(!P.PROFILE_TABLE.includes('national_id VARCHAR'),
  'source ID must never persist as plaintext');
});
function fixture(){
 const accounts=new Map(),profiles=new Map(),writes=[];
 let nextId=20,commits=0,rollbacks=0;
 const connection={
  async execute(sql,params=[]){
   writes.push({sql,params});
   if(sql.startsWith('CREATE TABLE IF NOT EXISTS personnel_profiles'))return [{affectedRows:0}];
   if(sql.startsWith('SELECT id FROM accounts WHERE username=?')){
    const account=accounts.get(params[0]);
    return [account?[{id:account.id}]:[]];
   }
   if(sql.startsWith('SELECT username FROM personnel_profiles WHERE username=?')||
      sql.startsWith('SELECT username,account_id FROM personnel_profiles WHERE username=? FOR UPDATE')){
    const profile=profiles.get(params[0]);
    return [profile?[profile]:[]];
   }
   if(sql.startsWith('SELECT id,username,role,active,display_name FROM accounts')){
    return [[...accounts.values()].filter(a=>params.includes(a.username))];
   }
   if(sql.startsWith('SELECT username,account_id FROM personnel_profiles')){
    return [[...profiles.values()].filter(x=>params.includes(x.username))];
   }
   if(sql.startsWith('INSERT INTO accounts(')){
    const [username,, ,display_name,role]=params;
    const acc={id:++nextId,username,display_name,role,active:1};
    if(accounts.has(username))throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});
    accounts.set(username,acc);
    return [{insertId:acc.id,affectedRows:1}];
   }
   if(sql.startsWith('UPDATE accounts SET display_name=')){
    const acc=[...accounts.values()].find(x=>String(x.id)===String(params[1]));
    if(!acc)throw Error('account does not exist');
    acc.display_name=params[0];return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO personnel_profiles(')){
    const username=params[0];
    if(profiles.has(username))throw Error('profile duplicate');
    const row={username,account_id:params[1],national_id_hash:params[11]};
    profiles.set(username,row);
    return [{affectedRows:1}];
   }
   if(sql.startsWith('UPDATE personnel_profiles SET')){
    const x=profiles.get(params.at(-1));
    if(!x)throw Error('missing profile');
    x.account_id=params[0];return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO audit_logs('))return [{affectedRows:1}];
   throw Error('unexpected query '+sql);
  },
  async beginTransaction(){writes.push('BEGIN')},
  async commit(){commits++;writes.push('COMMIT')},
  async rollback(){rollbacks++;writes.push('ROLLBACK')},
  release(){writes.push('RELEASE')}
 };
 return {connection,accounts,profiles,writes,pool:{async getConnection(){return connection}},
  get commits(){return commits},get rollbacks(){return rollbacks}};
}
test('personnel preview is read-only, admin-only, and keeps existing password/role',async()=>{
 const db=fixture();
 db.accounts.set('teacher1',{id:7,username:'teacher1',display_name:'ครูเดิม',
  role:'teacher',active:1});
 const before=await P.preview(db.connection,admin,body([sample()],'update'));
 assert.equal(before.items[0].status,'update');
 assert.match(before.items[0].message,/คงรหัสผ่านและสิทธิ์เดิม/);
 const skipped=await P.preview(db.connection,admin,body([sample()],'skip'));
 assert.equal(skipped.items[0].status,'skipped');
 const newcomer=await P.preview(db.connection,admin,body([sample('newone')]));
 assert.equal(newcomer.items[0].status,'ready');
 assert.equal(db.writes.some(x=>x.sql?.startsWith('INSERT')),false);
 await assert.rejects(()=>P.preview(db.connection,teacher,body([sample()])),{code:'forbidden'});
 const conflict=fixture();
 conflict.accounts.set('teacher1',{id:11,username:'teacher1',role:'guardian',active:1});
 const res=await P.preview(conflict.connection,admin,body([sample()],'update'));
 assert.equal(res.items[0].status,'error');
});
test('commit inserts teacher/affairs accounts and profile-only executive, never mutates role on re-import',async()=>{
 const db=fixture();
 const rows=[sample('teacher1'),{...sample('affairs1'),username2:'affairs1',
  role:'4',position:'12',password:'SufficientSecurePass2026'},
  {...sample('executive1'),username2:'executive1',role:'5',position:'1',password:''}];
 const result=await P.commit(db.pool,admin,body(rows),secret);
 assert.equal(result.created,3);
 assert.equal(result.profiles_only,1);
 assert.equal(db.accounts.get('teacher1').role,'teacher');
 assert.equal(db.accounts.get('affairs1').role,'affairs');
 assert.equal(db.accounts.has('executive1'),false);
 assert.equal(db.profiles.size,3);
 assert.equal(db.commits,1);
 const inserted=db.writes.filter(x=>x.sql?.startsWith('INSERT INTO accounts('));
 assert.equal(inserted.length,2);
 assert.equal(inserted.some(x=>x.params.join(' ').includes('SecurePass12345')),false);
 const acctRole=db.accounts.get('teacher1').role;
 const reimport=P.normalize({...sample('teacher1'),role:'3',position:'12',
  password:'DeliberatelyDifferentPassword'});
 assert.equal(reimport.account_role,'affairs');
 const updated=await P.commit(db.pool,admin,body([{
  ...sample('teacher1'),position:'12',password:'DifferentPassword12345'
 }],'update'),secret);
 assert.equal(updated.updated,1);
 assert.equal(db.accounts.get('teacher1').role,acctRole,
  'existing teacher must not be silently escalated to affairs');
 assert.equal(db.writes.some(x=>x.sql?.startsWith('UPDATE accounts SET password_hash')),false);
 assert.equal(db.writes.some(x=>x.sql?.startsWith('DELETE FROM sessions')),false);
});
test('commit refuses protected accounts and unsafe input before transactions',async()=>{
 const db=fixture();
 db.accounts.set('teacher1',{id:5,username:'teacher1',display_name:'Guardian',
  role:'guardian',active:1});
 await assert.rejects(()=>P.commit(db.pool,admin,body([sample()],'update'),secret),{
  code:'personnel_import_conflict'
 });
 assert.equal(db.rollbacks,1);
 assert.equal(db.writes.some(x=>x.sql?.startsWith('UPDATE accounts SET')),false);
 await assert.rejects(()=>P.commit(db.pool,teacher,body([sample()],'update'),secret),{code:'forbidden'});
 const long=[sample('teacher1'),sample('teacher2'),sample('teacher3'),
  sample('teacher4'),sample('teacher5'),sample('teacher6')];
 await assert.rejects(()=>P.commit(db.pool,admin,body(long),secret),{
  code:'invalid_personnel_batch'});
});

test('individual Add Account uses position 12, not the retired RD CONNECT permission selector',()=>{
 const affairs=P.validateNewAccount({...accountForm('affairs1'),national_id:'1234567890123',
  position:'12',role:'3',login_role:'teacher'});
 assert.equal(affairs.account_role,'affairs','position 12 grants school affairs despite old teacher value');
 const teacher=P.validateNewAccount({...accountForm('teacher1'),national_id:'1234567890123',
  position:'3',role:'4',login_role:'affairs',
  password:'StrongAffairsPassword2026'});
 assert.equal(teacher.account_role,'teacher','old role selector must not elevate an ordinary position');
 const modern=P.validateNewAccount({...accountForm('affairs3'),national_id:'1234567890123',
  position:'12',password:'StrongAffairsPassword2026'});
 assert.equal(modern.account_role,'affairs','no login_role field required');
 for(const classification of ['0','3','4','5']){
  const a=P.validateNewAccount({...accountForm('works'+classification),
   role:classification,position:'3',national_id:'1234567890123'});
  assert.equal(a.source_role,classification);
  assert.equal(a.account_role,'teacher','work level alone cannot grant special privileges');
 }
 for(const classification of ['0','5']){
  const a=P.validateNewAccount({...accountForm('worksaff'+classification),
   role:classification,position:'12',national_id:'1234567890123',
   password:'AffairsSecurePassword2026'});
  assert.equal(a.account_role,'affairs','only Admin-assigned position 12 grants affairs access');
 }
 for(const value of [
  {...accountForm('t001'),login_role:'admin',national_id:'1234567890123'},
  {...accountForm('t001'),login_role:'guardian',national_id:'1234567890123'},
  {...accountForm('t001'),national_id:''},
  {...accountForm('t001'),password:'short',national_id:'1234567890123'}
 ])assert.throws(()=>P.validateNewAccount(value));
});
test('Admin can create executive and general work-level accounts without Admin privileges',async()=>{
 const db=fixture();
 for(const [code,username,national] of [
  ['5','directoraccount','1234567890123'],['0','generalaccount','1234567890124']
 ]){
  const saved=await P.createAccount(db.pool,admin,{
   ...accountForm(username),role:code,position:code==='5'?'1':'6',
   national_id:national,password:'ApprovedStaffPassword2026'
  },secret);
  assert.equal(saved.created,true);
  assert.equal(saved.role,'teacher');
  assert.equal(db.accounts.get(username).role,'teacher');
 }
 assert.equal(db.commits,2);
});
test('real MariaDB Add Account creates account and full personnel profile atomically and checks usernames',async()=>{
 const db=fixture();
 assert.equal((await P.checkUsername(db.connection,admin,'Teacher1')).available,true);
 const person={...accountForm('teacher1'),national_id:'1234567890123',position:'12',
  login_role:'teacher',password:'StrongTeacherPassword123'};
 const saved=await P.createAccount(db.pool,admin,person,secret);
 assert.equal(saved.created,true);
 assert.equal(saved.username,'teacher1');
 assert.equal(saved.role,'affairs','position 12 controls new login role');
 assert.equal(db.accounts.get('teacher1').role,'affairs');
 assert.equal(db.profiles.get('teacher1').account_id,saved.account_id);
 assert.equal(db.commits,1);
 const insert=db.writes.find(x=>x.sql?.startsWith('INSERT INTO personnel_profiles('));
 assert.ok(insert);
 assert.equal(insert.params[0],'teacher1');
 assert.ok(Buffer.isBuffer(insert.params[10]));
 assert.equal(insert.params[11].length,64);
 assert.equal(insert.params[12],'0123');
 assert.doesNotMatch(JSON.stringify(saved),/1234567890123|StrongTeacherPassword123/);
 const checked=await P.checkUsername(db.connection,admin,'teacher1');
 assert.equal(checked.available,false);
 assert.equal(checked.existing_account,true);
 assert.equal(checked.existing_profile,true);
 await assert.rejects(()=>P.createAccount(db.pool,admin,person,secret),
  {code:'personnel_username_exists'});
 assert.equal(db.commits,1);
 await assert.rejects(()=>P.checkUsername(db.connection,teacher,'teacher1'),
  {code:'forbidden'});
 await assert.rejects(()=>P.createAccount(db.pool,teacher,person,secret),
  {code:'forbidden'});
});
test('Add Account accepts position-based student-affairs login for existing school staff role 4',async()=>{
 const db=fixture();
 const record={...accountForm('affairs2'),role:'4',position:'12',
  login_role:'affairs',password:'StrongAffairsPassword2026',
  national_id:'1234567890123'};
 const result=await P.createAccount(db.pool,admin,record,secret);
 assert.equal(result.role,'affairs');
 assert.equal(db.accounts.get('affairs2').role,'affairs');
 assert.equal(db.profiles.get('affairs2').account_id,result.account_id);
 const allowed=Object.keys(P.validateNewAccount(record));
 assert.ok(allowed.includes('subject_code'));
 assert.ok(allowed.includes('person_type_code'));
});

function request(name,mode='live'){
 const got={status:0,headers:{},body:''};
 const yes=serve({method:'GET'},{
  writeHead(status,headers){got.status=status;got.headers=headers},
  end(body){got.body=String(body||'')}
 },{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}
 },()=>({'Content-Security-Policy':"script-src 'self'"}),
 (_res,status,payload)=>{got.status=status;got.body=JSON.stringify(payload);return true});
 assert.equal(yes,true);return got;
}
test('existing import center is enhanced by an optional LIVE script, without touching required Login modules',()=>{
 const html=request('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/script type="module" src="\.\/app\.js(?:\?[^"]*)?"/);
 assert.match(html.body,/personnel-import-addon\.js\?rd_personnel=20261117_admin_levels_v2/);
 const addon=request('personnel-import-addon.js');
 assert.equal(addon.status,200);
 assert.equal(addon.headers['Cache-Control'],'no-store');
 assert.doesNotThrow(()=>new Function(addon.body));
 assert.match(addon.body,/personnelImportForm/);
 assert.match(addon.body,/classroom|teacher1_username|position_code|position|person_type/);
 assert.match(addon.body,/role:'admin'|session\.user\?\.role!=='admin'/);
 assert.match(addon.body,/legacy|personnel-import\/preview/);
 assert.match(addon.body,/rdPersonnelEnhanced='1'/);
 assert.match(addon.body,/enhanceCreateAccount\(form\)/);
 assert.match(addon.body,/admin\/personnel-username/);
 assert.match(addon.body,/admin\/personnel-create/);
 assert.match(addon.body,/เลขบัตรประชาชน 13 หลัก/);
 assert.match(addon.body,/ทำงานในระดับ/);
 assert.match(addon.body,/position.value==='12'/);
 assert.doesNotMatch(addon.body,/สิทธิ์ใช้งาน RD CONNECT/);
 assert.match(addon.body,/event\.stopImmediatePropagation\(\)/);
 const older=request('personnel-import.js');
 assert.equal(older.status,200);
 assert.doesNotMatch(older.body,/personnel-import-addon\.js/);
 const lab=request('personnel-import-addon.js','lab');
 assert.equal(lab.status,404);
});

test('personnel import refuses a profile already linked to a different account',async()=>{
 const db=fixture();
 db.accounts.set('teacher1',{id:7,username:'teacher1',display_name:'ครูหนึ่ง',
  role:'teacher',active:1});
 db.profiles.set('teacher1',{username:'teacher1',account_id:8});
 const before=await P.preview(db.connection,admin,body([sample()],'update'));
 assert.equal(before.items[0].status,'error');
 assert.match(before.items[0].message,/บัญชีอื่น/);
 const writesBefore=db.writes.length;
 await assert.rejects(()=>P.commit(db.pool,admin,body([sample()],'update'),secret),
  {status:409,code:'personnel_import_conflict'});
 assert.equal(db.commits,0);
 assert.equal(db.rollbacks,1);
 assert.equal(db.profiles.get('teacher1').account_id,8);
 assert.equal(db.accounts.get('teacher1').display_name,'ครูหนึ่ง');
 assert.equal(db.writes.slice(writesBefore).some(x=>x.sql?.startsWith('UPDATE personnel_profiles')),false);
});
test('personnel import never reclaims a linked profile when its original account was renamed',async()=>{
 const db=fixture();
 db.profiles.set('teacher1',{username:'teacher1',account_id:44});
 const preview=await P.preview(db.connection,admin,body([sample()],'update'));
 assert.equal(preview.items[0].status,'error');
 await assert.rejects(()=>P.commit(db.pool,admin,body([sample()],'update'),secret),
  {status:409,code:'personnel_import_conflict'});
 assert.equal(db.accounts.has('teacher1'),false);
 assert.equal(db.profiles.get('teacher1').account_id,44);
});
test('personnel import may safely link an unassigned profile to its matching existing account',async()=>{
 const db=fixture();
 db.accounts.set('teacher1',{id:7,username:'teacher1',display_name:'ครูหนึ่ง',
  role:'teacher',active:1});
 db.profiles.set('teacher1',{username:'teacher1',account_id:null});
 const preview=await P.preview(db.connection,admin,body([sample()],'update'));
 assert.equal(preview.items[0].status,'update');
 const saved=await P.commit(db.pool,admin,body([sample()],'update'),secret);
 assert.equal(saved.updated,1);
 assert.equal(db.profiles.get('teacher1').account_id,7);
 assert.equal(db.commits,1);
});
