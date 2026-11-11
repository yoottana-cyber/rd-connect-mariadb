'use strict';
// Portal relationships must stay visible and cannot rebind suspended accounts.
// All database fixtures are read-only/in-memory; no school data is touched.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Portal=require('../src/legacy-portal-admin-live.cjs');
const D=require('../src/database.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:8,role:'teacher'};
function stub(reply={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const db={execute:async(sql,args=[])=>{
  calls.push({type:'write',sql,args});return [{affectedRows:1,insertId:42}]}};
 D.one=async(_db,sql,args=[])=>{
  calls.push({type:'one',sql,args});
  return reply.one?.(sql,args)??null;
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({type:'rows',sql,args});
  return reply.rows?.(sql,args)??[];
 };
 D.tx=async(_pool,cb)=>{calls.push({type:'tx'});return cb(db)};
 D.log=async(_db,actor,action,entity,id)=>{
  calls.push({type:'audit',actor,action,entity,id});
 };
 return {calls,restore(){Object.assign(D,old)}};
}
test('portal linked guardians remain visible and revocable even when the student has no current classroom',async()=>{
 const x=stub({one(){return {n:1}},rows(){
  return [{guardian_account_id:'31',student_id:'67',guardian_name:'ผู้ปกครอง',
   guardian_username:'guardian31',guardian_active:'0',
   student_active:'0',student_no:'000067',full_name:'นักเรียน',
   classroom_label:null}];
 }});
 try{
  const result=await Portal.links({},admin,{page:1,limit:25,q:'000067'});
  assert.equal(result.total,1);
  assert.equal(result.items[0].guardian_account_id,31);
  assert.equal(result.items[0].student_id,67);
  assert.equal(result.items[0].guardian_active,0);
  assert.equal(result.items[0].student_active,0);
  assert.equal(result.items[0].classroom_label,null);
  const queries=x.calls.filter(c=>c.sql?.includes('FROM guardian_student_links gl'));
  assert.equal(queries.length,2,'count and listing use the same relationship criteria');
  for(const q of queries){
   assert.match(q.sql,/LEFT JOIN classrooms c ON c.id=s.classroom_id/);
   assert.doesNotMatch(q.sql,/JOIN students s ON s.id=gl.student_id JOIN classrooms c/);
  }
  assert.match(x.calls.find(c=>c.type==='rows').sql,/g.active AS guardian_active/);
  assert.match(x.calls.find(c=>c.type==='rows').sql,/s.active AS student_active/);
  assert.ok(x.calls.every(c=>c.type!=='write'));
 }finally{x.restore()}
});
test('suspended guardian import refuses new links, password resets and profile edits',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no='))return {id:67,full_name:'เด็ก'};
  if(sql.includes('FROM accounts WHERE username=? FOR UPDATE'))
   return {id:31,role:'guardian',active:0};
 }});
 try{
  await assert.rejects(()=>Portal.importRow({},admin,{
   phase:'guardian',relationships_verified:true,rows:[{student_no:'000067',
    guardian_username:'guardian31',guardian_name:'ผู้ปกครอง',
    guardian_password:'NewGuardianSecret123'}]
  }),{status:409,code:'portal_guardian_account_suspended'});
  assert.equal(x.calls.filter(c=>c.type==='write'||c.type==='audit').length,0);
  assert.ok(x.calls.every(c=>!c.sql?.includes('INSERT INTO guardian_student_links')));
 }finally{x.restore()}
});
test('suspended linked student account import cannot reset credentials or overwrite school name',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no='))return {id:67,full_name:'ชื่อใหม่'};
  if(sql.includes('FROM student_account_links sl'))
   return {id:55,username:'000067',role:'student',active:0};
 }});
 try{
  await assert.rejects(()=>Portal.importRow({},admin,{
   phase:'student',rows:[{student_no:'000067',
    student_username:'000067',student_password:'NewStudentSecret123'}]
  }),{status:409,code:'portal_student_account_suspended'});
  assert.equal(x.calls.filter(c=>c.type==='write'||c.type==='audit').length,0);
 }finally{x.restore()}
});
test('manual link still requires a verified active guardian and student; teacher cannot link anyone',async()=>{
 const x=stub({one(sql){
  if(sql.includes("role='guardian' AND active=1"))return null;
  if(sql.includes('FROM students WHERE id='))return {id:67};
 }});
 try{
  await assert.rejects(()=>Portal.attach({},admin,{
   guardian_account_id:31,student_id:67,identity_verified:true
  }),{status:404,code:'portal_link_target_not_found'});
  await assert.rejects(()=>Portal.attach({},teacher,{
   guardian_account_id:31,student_id:67,identity_verified:true
  }),{status:403,code:'forbidden'});
  assert.equal(x.calls.filter(c=>c.type==='write').length,0);
 }finally{x.restore()}
});
test('live UI identifies both people before linking, labels suspended relationships and keeps immutable source intact',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const served=Live.cleanLiveUi('portal-admin.js',source);
 assert.notEqual(served,source);
 assert.match(served,/RD_CARE_PORTAL_RELATIONSHIP_GUARD_V1/);
 assert.match(served,/บัญชีผู้ปกครองถูกระงับ/);
 assert.match(served,/ไม่มีห้องปัจจุบัน/);
 assert.match(served,/ทะเบียนนักเรียนไม่ใช้งาน/);
 assert.match(served,/guardian\.display_name/);
 assert.match(served,/student\.student_no/);
 assert.match(served,/guardian\.active/);
 assert.match(served,/rooms\.find\(x=>x.id===roomId\)/);
 assert.doesNotMatch(source,/RD_CARE_PORTAL_RELATIONSHIP_GUARD_V1/);
 assert.equal(Live.cleanLiveUi('portal-admin.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 const appSource=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const app=Live.cleanLiveUi('app.js',appSource);
 assert.match(app,/portal-admin\.js\?rd_guardian_links=20261112_v1/);
});
