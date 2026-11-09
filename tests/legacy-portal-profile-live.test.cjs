'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const P=require('../src/legacy-portal-profile-live.cjs'),D=require('../src/database.cjs'),
 C=require('../src/core.cjs');
const admin={id:1,role:'admin'},guardian={id:22,role:'guardian'},
 student={id:33,role:'student'},teacher={id:7,role:'teacher'};
const current='CurrentGuardianPass123';
const auth=C.freshPassword(current);
function fixture({role='guardian',name='parent22',collision=false}={}){
 const record={id:role==='student'?33:22,username:name,display_name:'ชื่อผู้ปกครอง',
  role,active:1,password_salt:auth.salt,password_hash:auth.hash};
 const saved={one:D.one,tx:D.tx,log:D.log};const queries=[],state={commits:0,rollbacks:0};
 const db={async execute(sql,args=[]){queries.push({sql,args});return [{affectedRows:1}]},release(){}};
 D.one=async(_db,sql,args=[])=>{
  queries.push({sql,args});
  if(sql.includes('FROM accounts WHERE id=?'))return record;
  if(sql.includes('FROM student_account_links sl'))return {id:91,student_no:'19091',full_name:'นักเรียนตัวอย่าง'};
  if(sql.includes('FROM accounts WHERE username=?'))return collision?{id:99}:null;
  throw Error('unhandled SQL '+sql);
 };
 D.log=async(_db,actor,action,entity,id)=>queries.push({kind:'audit',actor,action,entity,id});
 D.tx=async(_pool,fn)=>{
  try{const result=await fn(db);state.commits++;return result}
  catch(error){state.rollbacks++;throw error}
 };
 return {db,queries,state,restore(){Object.assign(D,saved)}};
}
test('Admin and portal owner see a minimal role-bound account profile',async()=>{
 const f=fixture();
 try{
  const own=await P.read(f.db,guardian),other=await P.read(f.db,admin,22);
  assert.equal(own.id,22);assert.equal(other.id,22);
  assert.equal(own.can_edit_username,true);
  assert.equal(own.can_edit_display_name,true);
  assert.ok(!JSON.stringify(own).includes(auth.hash));
  await assert.rejects(()=>P.read(f.db,teacher,22),{code:'forbidden'});
  await assert.rejects(()=>P.read(f.db,student,22),{code:'forbidden'});
 }finally{f.restore()}
});
test('student name comes from school roster and is not editable in portal',async()=>{
 const f=fixture({role:'student'});
 try{
  const profile=await P.read(f.db,student);
  assert.equal(profile.student_full_name,'นักเรียนตัวอย่าง');
  assert.equal(profile.student_no,'19091');
  assert.equal(profile.can_edit_username,false);
  assert.equal(profile.can_edit_display_name,false);
  await assert.rejects(()=>P.save({},student,null,{username:'other'}),{code:'student_roster_profile_readonly'});
  await assert.rejects(()=>P.save({},admin,33,{username:'newstudent',display_name:'ชื่อผิด'}),{code:'student_name_from_school_roster'});
  assert.ok(!f.queries.some(x=>x.sql?.startsWith('UPDATE accounts')));
 }finally{f.restore()}
});
test('guardian can edit own displayed name with current session and without changing any linked students',async()=>{
 const f=fixture();
 try{
  const a=await P.save({},guardian,null,{display_name:'ชื่อผู้ปกครองใหม่'});
  assert.equal(a.changed,true);assert.equal(a.relogin,false);
  assert.equal(a.display_name,'ชื่อผู้ปกครองใหม่');
  assert.equal(f.state.commits,1);
  assert.ok(f.queries.some(x=>x.sql?.startsWith('UPDATE accounts SET')));
  assert.equal(f.queries.some(x=>x.sql?.includes('guardian_student_links')),false);
  assert.equal(f.queries.some(x=>x.sql?.startsWith('DELETE FROM sessions')),false);
 }finally{f.restore()}
});
test('guardian cannot rename own login without verifying their current password',async()=>{
 const f=fixture();
 try{
  await assert.rejects(()=>P.save({},guardian,null,{username:'newparent22'}),{code:'incorrect_password'});
  await assert.rejects(()=>P.save({},guardian,null,{username:'newparent22',current_password:'wrong'}),{code:'incorrect_password'});
  assert.equal(f.state.rollbacks,2);
  assert.equal(f.queries.some(x=>x.sql?.startsWith('UPDATE accounts')),false);
 }finally{f.restore()}
});
test('guardian can change login name and revoked sessions are not reusable',async()=>{
 const f=fixture();
 try{
  const a=await P.save({},guardian,null,{username:'newparent22',current_password:current});
  assert.equal(a.username,'newparent22');assert.equal(a.relogin,true);
  assert.ok(f.queries.some(x=>x.sql?.startsWith('DELETE FROM sessions')));
  const locks=f.queries.find(x=>x.sql?.startsWith('DELETE FROM login_attempts'));
  assert.deepEqual(locks.args,['parent22','newparent22']);
  assert.equal(f.queries.some(x=>/UPDATE (students|guardian_student_links|student_account_links)/.test(x.sql||'')),false);
 }finally{f.restore()}
});
test('Admin can update guardian username, displayed name, password and active status in one transaction',async()=>{
 const f=fixture();
 try{
  const a=await P.save({},admin,22,{username:'parent_new',display_name:'ผู้ปกครองใหม่',
   password:'NewGuardianPassword123',active:0});
  assert.equal(a.role,'guardian');assert.equal(a.active,false);
  assert.equal(a.relogin,true);assert.equal(f.state.commits,1);
  const update=f.queries.find(x=>x.sql?.startsWith('UPDATE accounts SET'));
  assert.equal(update.args[0],'parent_new');
  assert.equal(update.args[1],'ผู้ปกครองใหม่');
  assert.equal(update.args[2],0);
  assert.ok(update.args[3]!==auth.salt);
  assert.equal(f.queries.some(x=>x.sql?.includes('UPDATE student_account_links')),false);
  assert.ok(f.queries.some(x=>x.kind==='audit'&&x.action==='portal_account_admin_edited'));
 }finally{f.restore()}
});
test('Admin can change student login without changing student identity, linked student or score',async()=>{
 const f=fixture({role:'student'});
 try{
  const a=await P.save({},admin,33,{username:'student_new'});
  assert.equal(a.role,'student');assert.equal(a.relogin,true);
  assert.equal(f.queries.filter(x=>x.sql?.startsWith('UPDATE accounts')).length,1);
  assert.equal(f.queries.some(x=>/UPDATE students|DELETE FROM (score_entries|student_account_links|guardian_student_links)/.test(x.sql||'')),false);
 }finally{f.restore()}
});
test('duplicate username is rejected before any write and rolls back',async()=>{
 const f=fixture({collision:true});
 try{
  await assert.rejects(()=>P.save({},admin,22,{username:'another'}),{code:'portal_username_exists'});
  assert.equal(f.state.commits,0);assert.equal(f.state.rollbacks,1);
  assert.equal(f.queries.some(x=>x.sql?.startsWith('UPDATE accounts')),false);
 }finally{f.restore()}
});
test('requests cannot change role, student links or guardian links by smuggling extra fields',async()=>{
 const f=fixture();
 try{
  for(const b of [{role:'admin'},{guardian_student_links:[99]},{student_id:98},{active:0},{password:'X'.repeat(12)}])
   await assert.rejects(()=>P.save({},guardian,null,b),{code:'invalid_portal_profile_request'});
  await assert.rejects(()=>P.save({},teacher,22,{display_name:'fake'}),{code:'forbidden'});
  await assert.rejects(()=>P.save({},admin,22,{role:'admin'}),{code:'invalid_portal_profile_request'});
  assert.equal(f.queries.some(x=>x.sql?.startsWith('UPDATE accounts')),false);
 }finally{f.restore()}
});
test('password validation rejects short passwords and 13-digit national ID defaults',()=>{
 for(const bad of ['1234567','1234567890123',''])assert.throws(()=>P.password(bad));
 for(const ok of ['GoodPassword123','r'.repeat(20)])assert.equal(P.password(ok),ok);
});
test('the account editing APIs and forms preserve the original RAR files and CSRF gate',()=>{
 const s=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 const addon=fs.readFileSync(path.resolve(__dirname,'../src/legacy-portal-profile-addon.js'),'utf8');
 assert.match(s,/portalOwnProfile/);assert.match(s,/portalAdminProfile/);
 assert.match(s,/Profile\.save\(p,u,id,await reqBody\(req\)\)/);
 assert.match(bridge,/ownPortalProfile/);
 assert.match(bridge,/editPortalAccount/);
 assert.match(preview,/portal-profile-addon.js\?rd_portal_profile=20261109_v1/);
 assert.match(addon,/data-reset-portal/);
 assert.match(addon,/data-portal-panel="account"/);
 assert.doesNotThrow(()=>new Function(addon));
 const orig=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 assert.doesNotMatch(orig,/data-rd-edit-portal/);
});
