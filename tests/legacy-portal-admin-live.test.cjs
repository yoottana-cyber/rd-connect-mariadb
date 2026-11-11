'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),
 path=require('node:path'),vm=require('node:vm');
const Portal=require('../src/legacy-portal-admin-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},teacher={id:7,role:'teacher'};
function stub(respond={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const db={async execute(sql,args=[]){calls.push({type:'write',sql,args});return [{insertId:42,affectedRows:1}]}};
 D.one=async (_db,sql,args=[])=>{calls.push({type:'one',sql,args});return respond.one?.(sql,args)||null};
 D.rows=async (_db,sql,args=[])=>{calls.push({type:'rows',sql,args});return respond.rows?.(sql,args)||[]};
 D.tx=async(_p,fn)=>{calls.push({type:'tx'});return fn(db)};
 D.log=async(_db,actor,action,entity,id)=>{calls.push({type:'audit',actor,action,entity,id})};
 return {calls,restore(){Object.assign(D,old)}};
}
test('all existing portal account views and actions are admin-only, without SQL disclosure',async()=>{
 const x=stub({one(){throw Error('not allowed')},rows(){throw Error('not allowed')}});
 try{
  for(const fn of [
   ()=>Portal.summary({},teacher),()=>Portal.accounts({},teacher,{role:'guardian'}),
   ()=>Portal.links({},teacher),()=>Portal.roomStatus({},teacher,1),
   ()=>Portal.create({},teacher,{role:'student',student_id:1}),
   ()=>Portal.reset({},teacher,2),()=>Portal.status({},teacher,2,{active:0}),
   ()=>Portal.archive({},teacher,2,{confirm:'u'}),
   ()=>Portal.attach({},teacher,{guardian_account_id:3,student_id:1,identity_verified:true}),
   ()=>Portal.revoke({},teacher,3,1),
   ()=>Portal.importRow({},teacher,{phase:'student',rows:[{student_no:'10'}]})
  ])await assert.rejects(fn(),{code:'forbidden'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('summary counts actual accounts and missing active guardian links',async()=>{
 const x=stub({one(sql){
  if(sql.includes("role='student'"))return {n:'1751'};
  if(sql.includes("role='guardian'"))return {n:'1740'};
  if(sql.includes('COUNT(*) AS n FROM guardian_student_links'))return {n:'1750'};
  if(sql.includes('NOT EXISTS'))return {n:'1'};
 }});
 try{
  assert.deepEqual(await Portal.summary({},admin),{
   student_accounts:1751,guardian_accounts:1740,links:1750,students_without_guardian:1});
  assert.equal(x.calls.length,4);
  assert.ok(x.calls.every(c=>c.type==='one'));
 }finally{x.restore()}
});
test('paginated guardian and student lists use parameterized filters, never expose password hashes',async()=>{
 const x=stub({one(){return {n:'270'}},rows(){return [{id:'12',username:'guardian01',
  active:1,role:'guardian',student_id:null,display_name:'นาง ก.'}]}});
 try{
  const r=await Portal.accounts({},admin,{role:'guardian',page:'2',limit:'25',q:'_abc%'});
  assert.equal(r.total,270);assert.equal(r.has_more,true);
  assert.equal(r.items[0].active,1);
  const sql=x.calls[1];
  assert.deepEqual(sql.args,['guardian','%\\_abc\\%%','%\\_abc\\%%','%\\_abc\\%%',25,25]);
  assert.match(sql.sql,/a\.role=\?/);
  assert.match(sql.sql,/LIMIT \? OFFSET \?/);
  assert.doesNotMatch(sql.sql,/password_hash|password_salt/);
  assert.equal((await Portal.accounts({},admin,{role:'student'})).items[0].id,12);
  await assert.rejects(()=>Portal.accounts({},admin,{role:'teacher'}),{code:'invalid_portal_role'});
  await assert.rejects(()=>Portal.accounts({},admin,{role:'guardian',limit:10000}),
   {code:'invalid_portal_limit'});
 }finally{x.restore()}
});
test('link view supports every relationship and room status has the required original UI shape',async()=>{
 const x=stub({one(){return {n:1}},rows(sql){
  return sql.includes('guardian_student_links')?
   [{guardian_account_id:'11',student_id:'22',guardian_name:'ก.',student_no:'001',full_name:'ข.'}]:
   [{id:'33',username:'001',student_id:'22',role:'student',active:1}];
 }});
 try{
  const a=await Portal.links({},admin,{page:1,limit:25,q:'001'});
  assert.equal(a.items[0].guardian_account_id,11);
  assert.equal(a.items[0].student_id,22);
  const b=await Portal.roomStatus({},admin,'2');
  assert.deepEqual(b.items,[{id:33,username:'001',student_id:22,role:'student',active:1}]);
  const room=x.calls.find(c=>c.type==='rows'&&c.sql.includes('s.classroom_id=?'));
  assert.deepEqual(room.args,['2']);
 }finally{x.restore()}
});
test('manual student account creation uses the student ID and stores a salted password once',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE id='))return {id:8,student_no:'019460',full_name:'นักเรียน'};
 }});
 try{
  const r=await Portal.create({},admin,{role:'student',student_id:8,username:'019460'});
  assert.equal(r.id,42);assert.equal(r.username,'019460');
  assert.ok(r.temporary_password.length>=8);
  const writes=x.calls.filter(c=>c.type==='write');
  assert.equal(writes.length,2);
  assert.match(writes[0].sql,/INSERT INTO accounts/);
  assert.notEqual(writes[0].args[1],r.temporary_password);
  assert.equal(writes[0].args[0],'019460');
  assert.match(writes[1].sql,/INSERT INTO student_account_links/);
  assert.deepEqual(writes[1].args,[42,'8']);
  assert.ok(x.calls.some(c=>c.action==='portal_account_created'));
 }finally{x.restore()}
});
test('existing student account blocks duplicate provisioning and does not reset its password',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE id='))return {id:8,student_no:'019460',full_name:'นักเรียน'};
  if(sql.includes('student_account_links WHERE student_id='))return {account_id:44};
 }});
 try{
  await assert.rejects(()=>Portal.create({},admin,{role:'student',student_id:8}),
   {code:'portal_student_account_exists'});
  assert.equal(x.calls.filter(c=>c.type==='write').length,0);
 }finally{x.restore()}
});
test('guardian identity acknowledgement is mandatory and link issuance is idempotent',async()=>{
 const x=stub({one(sql){
  if(sql.includes("role='guardian'"))return {id:3};
  if(sql.includes('FROM students'))return {id:8};
  if(sql.includes('guardian_student_links'))return null;
 }});
 try{
  await assert.rejects(()=>Portal.attach({},admin,{guardian_account_id:3,student_id:8}),
   {code:'guardian_identity_confirmation_required'});
  assert.equal(x.calls.length,0);
  const result=await Portal.attach({},admin,{guardian_account_id:3,student_id:8,identity_verified:true});
  assert.equal(result.changed,true);
  assert.equal(x.calls.filter(c=>c.type==='write').length,1);
  assert.match(x.calls.find(c=>c.type==='write').sql,/INSERT INTO guardian_student_links/);
 }finally{x.restore()}
});
test('password reset revokes sessions, status disables access and archive preserves history',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM accounts WHERE id='))return {id:3,username:'guardian01',role:'guardian',active:1};
 }});
 try{
  const pw=await Portal.reset({},admin,3);
  assert.ok(pw.temporary_password.length>=8);
  const unlock=x.calls.find(c=>c.type==='write'&&
   c.sql==='DELETE FROM login_attempts WHERE username=?');
  assert.deepEqual(unlock?.args,['guardian01'],
   'administrator password reset must clear the affected account lock');
  const status=await Portal.status({},admin,3,{active:0,expected_active:1});
  assert.equal(status.active,0);
  const deleted=await Portal.archive({},admin,3,{confirm:'guardian01'});
  assert.equal(deleted.history_retained,true);
  const writes=x.calls.filter(c=>c.type==='write').map(c=>c.sql);
  assert.ok(writes.some(sql=>sql.includes('DELETE FROM sessions')));
  assert.ok(writes.some(sql=>sql.includes('DELETE FROM guardian_student_links')));
  assert.ok(writes.some(sql=>sql.includes('UPDATE accounts SET active=0')));
  assert.ok(!writes.some(sql=>/DELETE FROM (?:students|accounts|score_entries|daily_attendance|period_attendance)/.test(sql)));
 }finally{x.restore()}
});
test('student and guardian import refuse new accounts with missing passwords',async()=>{
 let mode='student';
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'นักเรียน'};
  return null;
 }});
 try{
  const row={student_no:'019460',full_name:'นักเรียน',student_username:'019460',
   student_password:'',guardian_username:'guardian1',guardian_name:'ผู้ปกครอง',
   guardian_password:''};
  await assert.rejects(()=>Portal.importRow({},admin,{phase:'student',rows:[row]}),
   {code:'student_new_password_required'});
  mode='guardian';
  await assert.rejects(()=>Portal.importRow({},admin,{phase:mode,rows:[row],relationships_verified:true}),
   {code:'guardian_new_password_required'});
  assert.equal(x.calls.filter(c=>c.type==='write').length,0);
 }finally{x.restore()}
});
test('browser routes account views and writes with cookie and fresh CSRF only',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='c'.repeat(64),calls=[];
 const w={fetch:async(url,init={})=>{
  calls.push({url:String(url),init});
  const body=String(url).endsWith('/api/me')?{account:{id:1,username:'admin',role:'admin'},csrf}:
   {ok:true,items:[],total:0};
  return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window:w,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},URL,Headers,Response,console});
 await w.fetch(base+'api/admin/portal/summary');
 await w.fetch(base+'api/admin/portal/accounts?role=student&page=2&limit=25');
 await w.fetch(base+'api/admin/portal/links?limit=25');
 const saved=await w.fetch(base+'api/admin/portal/links',{method:'POST',
  headers:{Authorization:'Bearer obsolete'},body:'{"guardian_account_id":7,"student_id":2,"identity_verified":true}'});
 assert.equal(saved.status,200);
 assert.deepEqual(calls.map(c=>c.url),[
  base+'api/legacy-preview/admin/portal/summary',
  base+'api/legacy-preview/admin/portal/accounts?role=student&page=2&limit=25',
  base+'api/legacy-preview/admin/portal/links?limit=25',
  base+'api/me',base+'api/legacy-preview/admin/portal/links'
 ]);
 assert.equal(calls.at(-1).init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls.at(-1).init.credentials,'same-origin');
 assert.ok(!calls.at(-1).init.headers.has('Authorization'));
});
test('served original portal forms use valid password lengths and honest archive labels',()=>{
 const source=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const rendered=source.cleanLiveUi('portal-admin.js',original);
 assert.match(rendered,/minlength="8"/);
 assert.doesNotMatch(rendered,/minlength="4"/);
 const roster=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-roster-import.js'),'utf8');
 const importUi=source.cleanLiveUi('portal-roster-import.js',roster);
 assert.match(importUi,/student_password.length<8/);
 assert.match(importUi,/guardian_password.length<8/);
});

test('guardian import replaces password and clears only guardian login lock',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'นักเรียน'};
  if(sql.includes('FROM accounts WHERE username=? FOR UPDATE'))return {id:31,role:'guardian',active:1};
  if(sql.includes('FROM guardian_student_links'))return {guardian_id:31};
 }});
 try{
  const out=await Portal.importRow({},admin,{phase:'guardian',relationships_verified:true,
   rows:[{student_no:'019460',guardian_username:'guardian-demo',
    guardian_name:'ผู้ปกครอง',guardian_password:'new-secure-password'}]});
  assert.equal(out.ok,true);
  const unlock=x.calls.filter(c=>c.type==='write'&&c.sql==='DELETE FROM login_attempts WHERE username=?');
  assert.deepEqual(unlock.map(c=>c.args),[['guardian-demo']]);
  assert.ok(!x.calls.some(c=>c.sql?.includes('DELETE FROM guardian_student_links')));
 }finally{x.restore()}
});
test('student reimport preserves renamed Username when column is blank and refreshes the school roster name',async()=>{
 const f=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'ชื่อใหม่จากทะเบียน'};
  if(sql.includes('FROM student_account_links sl'))return {id:31,username:'student_custom',role:'student',active:1};
  return null;
 }});
 try{
  const result=await Portal.importRow({},admin,{phase:'student',
   rows:[{student_no:'019460',student_username:'',student_password:''}]});
  assert.equal(result.items[0].created,false);
  const updated=f.calls.find(x=>x.sql?.startsWith('UPDATE accounts SET display_name=? WHERE id=?'));
  assert.deepEqual(updated.args,['ชื่อใหม่จากทะเบียน',31]);
  assert.equal(f.calls.some(x=>/UPDATE accounts SET username=|DELETE FROM sessions|DELETE FROM (student_account_links|guardian_student_links)/.test(x.sql||'')),false);
 }finally{f.restore()}
});
test('explicit conflicting student Username during reimport is rejected without silently renaming the account',async()=>{
 const f=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'ชื่อนักเรียน'};
  if(sql.includes('FROM student_account_links sl'))return {id:31,username:'student_custom',role:'student',active:1};
  return null;
 }});
 try{
  await assert.rejects(()=>Portal.importRow({},admin,{phase:'student',
   rows:[{student_no:'019460',student_username:'019460',student_password:''}]}),
   {code:'portal_student_username_conflict'});
  assert.equal(f.calls.filter(x=>x.type==='write').length,0);
 }finally{f.restore()}
});
test('student import stops if linked account has a different portal role',async()=>{
 const f=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'ชื่อนักเรียน'};
  if(sql.includes('FROM student_account_links sl'))return {id:31,username:'019460',role:'guardian',active:1};
  return null;
 }});
 try{
  await assert.rejects(()=>Portal.importRow({},admin,{phase:'student',
   rows:[{student_no:'019460',student_username:'',student_password:''}]}),
   {code:'portal_student_account_wrong_role'});
  assert.equal(f.calls.filter(x=>x.type==='write').length,0);
 }finally{f.restore()}
});
test('normal guardian import without password preserves existing lock and password',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM students WHERE student_no'))return {id:99,full_name:'นักเรียน'};
  if(sql.includes('FROM accounts WHERE username=? FOR UPDATE'))return {id:31,role:'guardian',active:1};
  if(sql.includes('FROM guardian_student_links'))return {guardian_id:31};
 }});
 try{
  await Portal.importRow({},admin,{phase:'guardian',relationships_verified:true,
   rows:[{student_no:'019460',guardian_username:'guardian-demo',
    guardian_name:'ผู้ปกครอง',guardian_password:''}]});
  assert.equal(x.calls.some(c=>c.sql==='DELETE FROM login_attempts WHERE username=?'),false);
  assert.equal(x.calls.some(c=>c.sql?.includes('SET password_salt=')),false);
 }finally{x.restore()}
});
test('guardian login failure in live portal is explained without account enumeration',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.match(served,/บัญชีถูกพักการเข้าสู่ระบบชั่วคราว/);
 assert.match(served,/ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีไม่พร้อมใช้งาน/);
 assert.ok(original.includes('}catch(error){message(error.message,true)}'));
});


test('live guardian password reset reveals the one-time secret before any table refresh',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const rendered=Live.cleanLiveUi('portal-admin.js',original);
 assert.match(rendered,/RD_RESET_SECRET_VISIBLE_V52/);
 assert.doesNotMatch(rendered,/toast\('รีเซ็ตรหัสผ่านสำเร็จ'\);await load\(/);
 assert.match(rendered,/showResetCredentialOnce\(r\);toast/);
 assert.equal(Live.cleanLiveUi('portal-admin.js',rendered),rendered,
  'already served JS must not be transformed twice');
 assert.doesNotThrow(()=>new Function(rendered.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 const app=Live.cleanLiveUi('app.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/portal-admin\.js\?rd_portal_status=20261112_v2/);
 assert.match(original,/await load\(\{username:account.username,temporary_password:r.temporary_password\}\)/,
  'immutable original RAR asset was not modified');
});

test('one-time reset credential display supports copy and erases the visible password on close',async()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const live=Live.cleanLiveUi('portal-admin.js',original);
 const start=live.indexOf('function showResetCredentialOnce(response){');
 const end=live.indexOf('let roomId=rooms?',start);
 assert.ok(start>=0&&end>start,'live credential UI helper must exist');
 const snippet=live.slice(start,end);
 const events={copied:[],created:0,closed:0};
 const workspace={prepend(panel){this.panel=panel}};
 const inputs={},buttons={};
 const fakeElement=()=>({value:'',textContent:'',listener:null,
  addEventListener(event,fn){if(event==='click')this.listener=fn},
  focus(){this.focused=true},select(){this.selected=true}});
 const nodes=['[data-reset-username]','[data-reset-secret]','[data-reset-copy-status]',
  '[data-reset-copy]','[data-reset-close]'];
 const panel={innerHTML:'',attributes:{},className:'',id:'',
  setAttribute(k,v){this.attributes[k]=v},
  querySelector(k){return inputs[k]||buttons[k]||null},
  remove(){events.closed++},scrollIntoView(){}};
 for(const n of nodes){
  if(n.endsWith('copy]')||n.endsWith('close]'))buttons[n]=fakeElement();
  else inputs[n]=fakeElement();
 }
 const document={querySelector:()=>workspace, getElementById:()=>null,
  createElement(){events.created++;return panel}};
 const navigator={clipboard:{async writeText(value){events.copied.push(value)}}};
 const show=new Function('document','navigator',snippet+'; return showResetCredentialOnce')(document,navigator);
 assert.throws(()=>show({username:'guardian-demo'}),/เซิร์ฟเวอร์ไม่ส่งรหัสชั่วคราว/);
 assert.equal(events.created,0,'an absent password must not create a misleading success panel');
 show({username:'guardian-demo',temporary_password:'temporary-example-only'});
 assert.equal(events.created,1);
 assert.equal(workspace.panel,panel);
 assert.equal(panel.attributes.role,'status');
 assert.equal(inputs['[data-reset-secret]'].value,'temporary-example-only');
 assert.doesNotMatch(panel.innerHTML,/temporary-example-only/,
  'the secret must be added as an input value, never injected as HTML');
 await buttons['[data-reset-copy]'].listener();
 assert.deepEqual(events.copied,['temporary-example-only']);
 buttons['[data-reset-close]'].listener();
 assert.equal(inputs['[data-reset-secret]'].value,'');
 assert.equal(inputs['[data-reset-username]'].value,'');
 assert.equal(events.closed,1);
});

test('portal status toggle must match the version seen by Admin; stale changes never revoke sessions',async()=>{
 const x=stub({one(sql){
  if(sql.includes('FROM accounts WHERE id='))
   return {id:3,username:'guardian03',role:'guardian',active:0};
 }});
 try{
  await assert.rejects(()=>Portal.status({},admin,3,{active:1}),{
   status:400,code:'portal_status_revision_required'
  });
  await assert.rejects(()=>Portal.status({},admin,3,{active:1,expected_active:1}),{
   status:409,code:'portal_status_changed_reload'
  });
  const unchanged=await Portal.status({},admin,3,{active:0,expected_active:0});
  assert.deepEqual(unchanged,{ok:true,active:0,changed:false});
  assert.equal(x.calls.filter(c=>c.type==='write'||c.type==='audit').length,0);
  const activated=await Portal.status({},admin,3,{active:1,expected_active:0});
  assert.deepEqual(activated,{ok:true,active:1,changed:true});
  assert.equal(x.calls.filter(c=>c.type==='write'&&c.sql.startsWith('UPDATE accounts')).length,1);
  assert.equal(x.calls.filter(c=>c.type==='write'&&c.sql.startsWith('DELETE FROM sessions')).length,1);
  assert.equal(x.calls.filter(c=>c.type==='audit').length,1);
 }finally{x.restore()}
});
