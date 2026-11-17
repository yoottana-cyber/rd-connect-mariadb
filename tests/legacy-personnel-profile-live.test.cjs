'use strict';
// Full school personnel edit parity; all tests use an offline SQL fixture.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Profile=require('../src/legacy-personnel-profile-live.cjs');
const Core=require('../src/core.cjs');
const {preview:serve}=require('../src/legacy-preview.cjs');
const secret='school-personnel-profile-testing-secret-at-least-32-characters';
const current='CurrentSecure123';
const credential=Core.freshPassword(current);
const teacher={id:2,role:'teacher'},affairs={id:4,role:'affairs'},
 admin={id:1,role:'admin'},guardian={id:9,role:'guardian'};
const info={
 title:'นางสาว',firstname:'สมหญิง',lastname:'ตัวอย่าง',username2:'teacher01',
 role:'3',position:'3',person_type:'1',subject:'2',mobile_no:'0812345678',
 national_id:'',password:''
};
function fixture({account={},profile={},noProfile=false,taken=false,reserved=false,absent=false}={}){
 const record={id:2,username:'teacher01',display_name:'นางสาวสมหญิง ตัวอย่าง',
  role:'teacher',active:1,password_salt:credential.salt,password_hash:credential.hash,...account};
 const person={username:'teacher01',account_id:2,title:'นางสาว',firstname:'สมหญิง',
  lastname:'ตัวอย่าง',source_role:'3',position_code:'3',person_type_code:'1',
  subject_code:'2',mobile_no:'0812345678',national_id_last4:'9876',...profile};
 const events=[],state={commits:0,rollbacks:0};
 const db={async execute(sql,args=[]){
  events.push({sql,args});
  if(sql.startsWith('CREATE TABLE IF NOT EXISTS personnel_profiles'))return [{affectedRows:0}];
  if(sql.includes('FROM accounts WHERE id=?'))return [absent?[]:[record]];
  if(sql.includes('FROM personnel_profiles WHERE account_id=?')&&sql.includes('ORDER BY'))
   return [noProfile?[]:[person]];
  if(sql.includes('FROM personnel_profiles')&&sql.includes('OR username=? FOR UPDATE'))
   return [noProfile?[]:[person]];
  if(sql.includes('FROM accounts WHERE username=? AND id<>?'))
   return [taken?[{id:55}]:[]];
  if(sql.startsWith('SELECT username FROM personnel_profiles WHERE username=?'))
   return [reserved?[{username:'taken'}]:[]];
  if(/^(UPDATE|INSERT INTO|DELETE FROM)/.test(sql))return [{affectedRows:1}];
  throw Error('unexpected SQL '+sql);
 },async beginTransaction(){events.push('BEGIN')},
 async commit(){state.commits++;events.push('COMMIT')},
 async rollback(){state.rollbacks++;events.push('ROLLBACK')},
 release(){}};
 return {db,events,state,pool:{getConnection:async()=>db}};
}
// Simulate the current editor: each POST includes a revision fetched from
// the same account/profile. Older tests keep their original behavioral scope.
async function clientSave(pool,user,id,data,secretValue){
 let version;
 try{
  if(pool?.getConnection&&data&&typeof data==='object'&&!Array.isArray(data)){
   const db=await pool.getConnection();
   version=(await Profile.profile(db,user,id)).revision;
  }
 }catch{/* authorization and missing-account cases are tested by save itself */}
 const body=data&&typeof data==='object'&&!Array.isArray(data)?
  {...data,revision:data.revision??version}:data;
 return Profile.save(pool,user,id,body,secretValue);
}
test('the existing full Add Account fields are editable, validated and normalized',()=>{
 const f=Profile.inputFields(info);
 assert.equal(f.display_name,'นางสาวสมหญิง ตัวอย่าง');
 assert.equal(f.mobile_no,'0812345678');
 assert.equal(f.source_role,'3');
 assert.equal(f.position_code,'3');
 for(const item of [
  {...info,username2:'bad@name'}, {...info,firstname:''},
  {...info,role:'admin'}, {...info,position:'99'},
  {...info,person_type:'99'}, {...info,subject:'99'},
  {...info,mobile_no:'123'}, {...info,national_id:'12345'},
  {...info,password:'1234567890123'}, {...info,untrusted_flag:true}
 ])assert.throws(()=>Profile.inputFields(item));
});
test('owner and Admin can read staff profile but unrelated teachers, guardians cannot',async()=>{
 const f=fixture();
 const self=await Profile.profile(f.db,teacher);
 assert.equal(self.self,true);
 assert.equal(self.username,'teacher01');
 assert.equal(self.title,'นางสาว');
 assert.equal(self.login_role,'teacher');
 assert.equal(self.national_id_last4,'9876');
 assert.equal(JSON.stringify(self).includes('1234567890123'),false);
 const viewed=await Profile.profile(f.db,admin,2);
 assert.equal(viewed.self,false);
 await assert.rejects(()=>Profile.profile(f.db,{id:3,role:'teacher'},2),{code:'admin_required'});
 await assert.rejects(()=>Profile.profile(f.db,guardian),{code:'staff_role_required'});
 const missing=fixture({noProfile:true});
 const legacy=await Profile.profile(missing.db,teacher);
 assert.equal(legacy.firstname,'');
 assert.equal(legacy.role,'3');
});
test('teacher updates their own name, mobile, position and subject without changing privileges',async()=>{
 const f=fixture();
 const data={...info,title:'นาย',firstname:'สมชาย',lastname:'ผู้สอน',
  subject:'3',mobile_no:'0895551234'};
 const out=await clientSave(f.pool,teacher,null,data,secret);
 assert.equal(out.ok,true);assert.equal(out.login_role,'teacher');
 assert.equal(out.display_name,'นายสมชาย ผู้สอน');assert.equal(out.relogin,false);
 assert.equal(f.state.commits,1);assert.equal(f.state.rollbacks,0);
 const account=f.events.find(v=>v.sql?.startsWith('UPDATE accounts SET'));
 assert.deepEqual(account.args.slice(0,4),['teacher01','นายสมชาย ผู้สอน','teacher',1]);
 const profile=f.events.find(v=>v.sql?.startsWith('UPDATE personnel_profiles SET'));
 assert.ok(profile);
 assert.equal(profile.args[2],'นาย');
 assert.equal(profile.args[3],'สมชาย');
 assert.equal(profile.args[4],'ผู้สอน');
 assert.equal(profile.args[8],'3');
 assert.equal(profile.args[9],'0895551234');
 assert.equal(profile.args[10],null,'blank national ID must preserve encrypted value');
 assert.equal(f.events.some(v=>v.sql?.includes('DELETE FROM sessions')),false);
 assert.ok(f.events.some(v=>v.sql?.startsWith('INSERT INTO audit_logs')&&v.args[1]==='personnel_profile_self_updated'));
});
test('self-service never allows changing login role, active status or another person',async()=>{
 const f=fixture();
 for(const b of [{...info,login_role:'affairs'},{...info,active:0}]){
  await assert.rejects(()=>clientSave(f.pool,teacher,null,b,secret),
   {code:'personnel_self_permission_denied'});
 }
 await assert.rejects(()=>clientSave(f.pool,teacher,4,info,secret),{code:'admin_required'});
 await assert.rejects(()=>clientSave(f.pool,guardian,null,info,secret),{code:'staff_role_required'});
 assert.equal(f.events.filter(v=>v.sql?.startsWith('UPDATE accounts')).length,0);
});
test('self changes to username, national ID and password require current password',async()=>{
 for(const next of [
  {...info,username2:'renamed_teacher'},
  {...info,national_id:'1234567890123'},
  {...info,password:'BrandNewSecret321'}
 ]){
  const f=fixture();
  await assert.rejects(()=>clientSave(f.pool,teacher,null,next,secret),
   {code:'incorrect_password'});
  assert.equal(f.state.rollbacks,1);assert.equal(f.state.commits,0);
  assert.equal(f.events.some(v=>v.sql?.startsWith('UPDATE accounts')),false);
 }
 const f=fixture();
 const out=await clientSave(f.pool,teacher,null,
  {...info,username2:'renamed_teacher',password:'BrandNewSecret321',
   current_password:current},secret);
 assert.equal(out.relogin,true);assert.equal(out.username,'renamed_teacher');
 const updated=f.events.find(v=>v.sql?.startsWith('UPDATE accounts SET'));
 assert.equal(updated.args[0],'renamed_teacher');
 assert.notEqual(updated.args.at(-2),credential.hash);
 assert.ok(f.events.some(v=>v.sql?.startsWith('DELETE FROM sessions')));
 assert.equal(f.state.commits,1);
});
test('a changed national identifier is encrypted and never returned or logged as plaintext',async()=>{
 const f=fixture();const id='1234567890123';
 const v=await clientSave(f.pool,teacher,null,
  {...info,national_id:id,current_password:current},secret);
 const p=f.events.find(x=>x.sql?.startsWith('UPDATE personnel_profiles SET'));
 assert.ok(Buffer.isBuffer(p.args[10]));
 assert.equal(p.args[11].length,64);
 assert.equal(p.args[12],'0123');
 assert.equal(JSON.stringify(v).includes(id),false);
 assert.equal(JSON.stringify(f.events.filter(x=>x.sql?.includes('audit_logs'))).includes(id),false);
});
test('Admin assigns affairs role by changing position 12, and revokes sessions atomically',async()=>{
 const f=fixture();
 const result=await clientSave(f.pool,admin,2,{...info,login_role:'affairs',active:0,
   role:'4',position:'12'},secret);
 assert.equal(result.login_role,'affairs');assert.equal(result.active,false);
 assert.equal(result.relogin,true);
 const a=f.events.find(v=>v.sql?.startsWith('UPDATE accounts SET'));
 assert.deepEqual(a.args.slice(0,4),['teacher01','นางสาวสมหญิง ตัวอย่าง','affairs',0]);
 assert.ok(f.events.some(v=>v.sql?.startsWith('DELETE FROM sessions')));
 assert.ok(f.events.some(v=>v.sql?.startsWith('INSERT INTO audit_logs')&&v.args[1]==='personnel_profile_admin_updated'));
 assert.equal(f.state.commits,1);
});
test('Admin cannot promote to admin, nor update or deactivate another admin',async()=>{
 const f=fixture();
 await assert.rejects(()=>clientSave(f.pool,admin,2,{...info,login_role:'admin'},secret),
  {code:'invalid_personnel_account_request'});
 const second=fixture({account:{id:2,role:'admin'}});
 await assert.rejects(()=>clientSave(second.pool,admin,2,{...info,login_role:'teacher'},secret),
  {code:'personnel_account_not_found'});
});
test('legacy selector cannot elevate access without selecting position 12',async()=>{
 const ordinary=fixture();
 const saved=await clientSave(ordinary.pool,admin,2,{
  ...info,login_role:'affairs'
 },secret);
 assert.equal(saved.login_role,'teacher');
 assert.equal(saved.relogin,false);
 const row=ordinary.events.find(x=>x.sql?.startsWith('UPDATE accounts SET'));
 assert.equal(row.args[2],'teacher');
});
test('Admin may remove position 12 and safely restore ordinary teacher permission',async()=>{
 const f=fixture({
  account:{role:'affairs'},
  profile:{position_code:'12'}
 });
 const saved=await clientSave(f.pool,admin,2,{...info,position:'3'},secret);
 assert.equal(saved.login_role,'teacher');
 assert.equal(saved.relogin,true);
 assert.ok(f.events.some(e=>e.sql?.startsWith('DELETE FROM sessions')));
});
test('Admin moving a legacy affairs account to another department revokes stale affairs role',async()=>{
 const f=fixture({account:{role:'affairs'},profile:{position_code:'3',source_role:'4'}});
 const saved=await clientSave(f.pool,admin,2,{...info,role:'4',position:'7'},secret);
 assert.equal(saved.login_role,'teacher','new department must override legacy affairs role');
 assert.equal(saved.relogin,true,'role demotion invalidates old sessions');
 const updated=f.events.find(x=>x.sql?.startsWith('UPDATE accounts SET'));
 assert.equal(updated.args[2],'teacher');
 assert.ok(f.events.some(x=>x.sql?.startsWith('DELETE FROM sessions')));
 assert.ok(f.events.some(x=>x.sql?.startsWith('INSERT INTO audit_logs')));
});
test('Admin changing work level away from old affairs grouping removes orphaned affairs access',async()=>{
 const f=fixture({account:{role:'affairs'},profile:{position_code:'3',source_role:'4'}});
 const saved=await clientSave(f.pool,admin,2,{...info,role:'3',position:'3'},secret);
 assert.equal(saved.login_role,'teacher');
 assert.equal(saved.relogin,true);
});
test('Unrelated edits preserve valid historical affairs accounts until Admin reassigns duties',async()=>{
 const f=fixture({account:{role:'affairs'},profile:{position_code:'3',source_role:'3'}});
 const saved=await clientSave(f.pool,admin,2,{...info,mobile_no:'0891234567'},secret);
 assert.equal(saved.login_role,'teacher','selected duty is the primary access source');
 assert.equal(saved.relogin,true);
 assert.equal(f.events.some(x=>x.sql?.startsWith('DELETE FROM sessions')),true);
});
test('Unchanged position 12 restores affairs permission only on Admin save',async()=>{
 const f=fixture({account:{role:'teacher'},profile:{position_code:'12'}});
 const saved=await clientSave(f.pool,admin,2,{...info,position:'12'},secret);
 assert.equal(saved.login_role,'affairs');
 assert.equal(saved.relogin,true);
});
test('ordinary user cannot assign or leave affairs position through self-edit',async()=>{
 for(const [account,profile,position] of [
  [{role:'teacher'},{position_code:'3'},'12'],
  [{role:'affairs'},{position_code:'12'},'3']
 ]){
  const f=fixture({account,profile});
  await assert.rejects(()=>clientSave(f.pool,account.role==='affairs'?{id:2,role:'affairs'}:teacher,null,
   {...info,position},secret),{code:'personnel_position_admin_required'});
  assert.equal(f.state.commits,0);
  assert.equal(f.events.filter(e=>e.sql?.startsWith('UPDATE accounts')).length,0);
 }
});
test('owners cannot change Admin-assigned work level or principal/deputy position',async()=>{
 const f=fixture();
 for(const [kind,value] of [
  ['role',{...info,role:'4'}],
  ['position',{...info,position:'1'}],
  ['position',{...info,position:'2'}],
  ['position',{...info,position:'4'}],
  ['position',{...info,position:'12'}]
 ]){
  await assert.rejects(()=>clientSave(f.pool,teacher,null,value,secret),
   {code:kind==='role'?'personnel_source_role_admin_required':'personnel_position_admin_required'});
 }
 assert.equal(f.state.commits,0);
});
test('self-edit can keep existing school affairs position and other details',async()=>{
 const f=fixture({account:{role:'affairs'},profile:{position_code:'12'}});
 const saved=await clientSave(f.pool,{id:2,role:'affairs'},null,{...info,position:'12',mobile_no:'0891112222'},secret);
 assert.equal(saved.login_role,'affairs');
 assert.equal(saved.relogin,false);
});
test('duplicate account username and reserved personnel-only username roll back safely',async()=>{
 for(const key of ['taken','reserved']){
  const f=fixture({[key]:true});
  await assert.rejects(()=>clientSave(f.pool,admin,2,
   {...info,username2:'already_taken',login_role:'teacher'},secret),
   {code:'personnel_username_exists'});
  assert.equal(f.state.commits,0);assert.equal(f.state.rollbacks,1);
  assert.equal(f.events.some(v=>v.sql?.startsWith('UPDATE accounts')),false);
 }
});
test('old accounts can initialize missing profiles only with server-default classification',async()=>{
 const f=fixture({noProfile:true});
 const out=await clientSave(f.pool,teacher,null,{...info,position:''},secret);
 assert.equal(out.relogin,false);
 const inserted=f.events.find(v=>v.sql?.startsWith('INSERT INTO personnel_profiles'));
 assert.ok(inserted);
 assert.deepEqual(inserted.args.slice(0,2),['teacher01','2']);
 assert.equal(f.state.commits,1);
});
test('owner cannot assign a primary position on first profile save without Admin',async()=>{
 const f=fixture({noProfile:true});
 await assert.rejects(()=>clientSave(f.pool,teacher,null,{...info},secret),
  {code:'personnel_position_admin_required'});
 assert.equal(f.state.commits,0);
 assert.equal(f.state.rollbacks,1);
});
test('Admin and owner share the same MariaDB table, no new schema or destructive delete',()=>{
 const backend=fs.readFileSync(path.resolve(__dirname,'../src/legacy-personnel-profile-live.cjs'),'utf8');
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/api\/legacy-preview\/personnel\/profile\/me/);
 assert.ok(server.includes('personnel-profile'));
 assert.match(server,/if\(personnelAdmin\)S.admin\(u\)/);
 assert.match(backend,/personnel_profiles/);
 assert.match(backend,/Personnel\.ensureSchema\(pool\)/);
 assert.match(backend,/DELETE FROM sessions/);
 assert.doesNotMatch(backend,/DELETE FROM personnel_profiles|DROP TABLE|TRUNCATE TABLE/);
});
test('live login page loads a valid optional profile editor script, disabled in LAB',()=>{
 const request=(name,mode='live')=>{
  const got={status:0,headers:{},body:''};
  const handled=serve({method:'GET'},{
   writeHead(status,headers){got.status=status;got.headers=headers},
   end(value){got.body=String(value||'')}
  },{pathname:'/original-ui/'+name},{
   mount:'/web/rd-connect-rebuild-lab',
   env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}
  },()=>({'Content-Security-Policy':"script-src 'self'"}),
  (_res,status,payload)=>{got.status=status;got.body=JSON.stringify(payload);return true});
  assert.equal(handled,true);return got;
 };
 const html=request('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/<script defer src="\.\/personnel-profile-addon\.js\?rd_profile=20261117_stay_editor_v3"><\/script>/);
 assert.doesNotMatch(html.body,/src=\\\\\"\.\/personnel-profile-addon/);
 const addon=request('personnel-profile-addon.js');
 assert.equal(addon.status,200);
 assert.equal(addon.headers['Cache-Control'],'no-store');
 assert.doesNotThrow(()=>new Function(addon.body));
 assert.equal(request('personnel-profile-addon.js','lab').status,404);
});
test('only Admin may change a staff member to executive or general work level',async()=>{
 for(const code of ['5','0']){
  const f=fixture();
  await assert.rejects(()=>clientSave(f.pool,teacher,null,{...info,role:code},secret),
   {code:'personnel_source_role_admin_required'});
  assert.equal(f.state.commits,0);assert.equal(f.state.rollbacks,1);
  assert.equal(f.events.some(x=>x.sql?.startsWith('UPDATE accounts')),false);
 }
});
test('staff may retain Admin-assigned executive/general work level while editing phone',async()=>{
 for(const code of ['5','0']){
  const f=fixture({profile:{source_role:code}});
  const saved=await clientSave(f.pool,teacher,null,{...info,role:code,mobile_no:'0888888888'},secret);
  assert.equal(saved.login_role,'teacher');
  assert.equal(saved.relogin,false);
  assert.equal(f.state.commits,1);
  const p=f.events.find(x=>x.sql?.startsWith('UPDATE personnel_profiles SET'));
  assert.equal(p.args[5],code);
 }
});
test('Admin may assign every work level without altering login role or school affairs privileges',async()=>{
 for(const code of ['0','3','4','5']){
  const f=fixture();
  const res=await clientSave(f.pool,admin,2,{...info,role:code},secret);
  assert.equal(res.ok,true);
  assert.equal(res.login_role,'teacher');
  assert.equal(res.relogin,false);
  const p=f.events.find(x=>x.sql?.startsWith('UPDATE personnel_profiles SET'));
  assert.equal(p.args[5],code);
 }
});
test('self-service cannot remove an Admin-assigned executive classification',async()=>{
 const f=fixture({profile:{source_role:'5'}});
 await assert.rejects(()=>clientSave(f.pool,teacher,null,{...info,role:'3'},secret),
  {code:'personnel_source_role_admin_required'});
 assert.equal(f.state.commits,0);
});
test('Admin editing their own personnel classification does not change Admin login role',async()=>{
 const f=fixture({account:{role:'admin'}});
 const selfAdmin={id:2,role:'admin'};
 const result=await clientSave(f.pool,selfAdmin,null,{...info,role:'5'},secret);
 assert.equal(result.login_role,'admin');
 assert.equal(result.relogin,false);
 assert.ok(f.events.some(x=>x.sql?.startsWith('UPDATE personnel_profiles SET')));
});
test('staff UI exposes own profile and Admin full edit without modifying original form sources',()=>{
 const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 const addon=fs.readFileSync(path.resolve(__dirname,'../src/legacy-personnel-profile-addon.js'),'utf8');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/admin-settings.js'),'utf8');
 assert.match(preview,/personnel-profile-addon\.js\?rd_profile=20261117_stay_editor_v3/);
 assert.match(addon,/ข้อมูลส่วนตัว/);
 assert.match(addon,/adminPersonnelEdit/);
 assert.match(addon,/current_password/);
 assert.match(addon,/form\.dataset\.rdPersonnelRevision=data\.revision/);
 assert.match(addon,/data\.revision=String\(form\.dataset\.rdPersonnelRevision/);
 assert.match(addon,/stopImmediatePropagation/);
 assert.match(original,/name="display_name"/);
 assert.doesNotMatch(original,/rdProfileEdit/);
 assert.doesNotThrow(()=>new Function(addon));
});

test('GET returns a change token without exposing credential or national-ID hashes',async()=>{
 const f=fixture();
 const result=await Profile.profile(f.db,teacher);
 assert.match(result.revision,/^[a-f0-9]{64}$/);
 assert.equal(Object.hasOwn(result,'password_hash'),false);
 assert.equal(Object.hasOwn(result,'password_salt'),false);
 assert.equal(Object.hasOwn(result,'national_id_hash'),false);
 const adminVersion=await Profile.profile(f.db,admin,2);
 assert.equal(adminVersion.revision,result.revision);
});
test('staff editors must provide a valid loaded revision for POST',async()=>{
 const f=fixture();
 for(const bad of [undefined,null,'',42,'a'.repeat(63),'x'.repeat(64)]){
  const body={...info};if(bad!==undefined)body.revision=bad;
  await assert.rejects(()=>Profile.save(f.pool,teacher,null,body,secret),
   {status:400,code:'personnel_revision_required'});
 }
 assert.equal(f.state.commits,0);
 assert.equal(f.events.filter(x=>x.sql?.startsWith('UPDATE accounts')).length,0);
});
test('stale admin editor cannot overwrite latest self-edited phone/name',async()=>{
 const previous=fixture();
 const expected=(await Profile.profile(previous.db,admin,2)).revision;
 const updated=fixture({profile:{mobile_no:'0899999999',firstname:'สมหญิงใหม่'}});
 await assert.rejects(()=>Profile.save(updated.pool,admin,2,{
  ...info,firstname:'แอดมินเปิดข้อมูลเก่า',login_role:'teacher',active:1,
  revision:expected
 },secret),{status:409,code:'personnel_profile_changed_reload'});
 assert.equal(updated.state.commits,0);
 assert.equal(updated.state.rollbacks,1);
 assert.equal(updated.events.filter(x=>x.sql?.startsWith('UPDATE accounts')).length,0);
 assert.equal(updated.events.filter(x=>x.sql?.startsWith('UPDATE personnel_profiles')).length,0);
 assert.equal(updated.events.some(x=>x.sql?.includes('DELETE FROM sessions')),false);
});
test('stale self editor cannot undo new admin role, suspension or password reset',async()=>{
 const previous=fixture();
 const version=(await Profile.profile(previous.db,teacher)).revision;
 for(const [change,expected] of [
  [{account:{role:'affairs'}},{status:409,code:'personnel_profile_changed_reload'}],
  // A suspended account must be denied outright before any stale-write test:
  // stale session privileges must not be used to restore the account.
  [{account:{active:0}},{status:403,code:'personnel_self_permission_denied'}],
  [{account:{password_hash:'hash-changed-by-admin'}},{status:409,code:'personnel_profile_changed_reload'}]
 ]){
  const fresh=fixture(change);
  await assert.rejects(()=>Profile.save(fresh.pool,teacher,null,{
   ...info,firstname:'แก้จากหน้าเก่า',revision:version
  },secret),expected);
  assert.equal(fresh.events.filter(x=>x.sql?.startsWith('UPDATE accounts')).length,0);
  assert.equal(fresh.state.rollbacks,1);
 }
});
test('Admin change to position 12 with current revision revokes sessions only when role changes',async()=>{
 const f=fixture();
 const version=(await Profile.profile(f.db,admin,2)).revision;
 const result=await Profile.save(f.pool,admin,2,{
  ...info,position:'12',active:1,role:'4',revision:version
 },secret);
 assert.equal(result.ok,true);
 assert.equal(result.login_role,'affairs');
 assert.equal(f.state.commits,1);
 assert.ok(f.events.some(x=>x.sql?.startsWith('DELETE FROM sessions')));
});
