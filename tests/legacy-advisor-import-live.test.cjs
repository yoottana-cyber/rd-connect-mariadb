'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Advisor=require('../src/legacy-advisor-import-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'};
const body=(advisors,existingMode='skip')=>({advisors,existingMode});
const row=(classroom,username,full_name='ครูตัวอย่าง',password='')=>({
 classroom,username,full_name,password,source_row:2
});
function fake(){
 const calls=[],log=[],accounts=[
  {id:5,username:'teacher1',display_name:'ครู ก',role:'teacher',active:1},
  {id:6,username:'affairs1',display_name:'ครู ข',role:'affairs',active:1},
  {id:7,username:'student1',display_name:'นักเรียน',role:'student',active:1},
  {id:8,username:'disabled1',display_name:'ครูหยุดงาน',role:'teacher',active:0}
 ],rooms=[{id:101,label:'ม.1/1'},{id:102,label:'ม.1/2'},{id:103,label:'ม.1/3'}],
 links=[{classroom_id:101,teacher_id:5},{classroom_id:101,teacher_id:6}];
 let nextId=20,saved;
 const db={
  async beginTransaction(){
   calls.push('begin');
   saved={accounts:structuredClone(accounts),links:structuredClone(links),nextId,log:structuredClone(log)};
  },
  async commit(){calls.push('commit')},
  async rollback(){
   calls.push('rollback');
   if(saved){accounts.splice(0,accounts.length,...saved.accounts);links.splice(0,links.length,...saved.links);
    log.splice(0,log.length,...saved.log);nextId=saved.nextId}
  },
  release(){calls.push('release')},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.startsWith('SELECT id,label FROM classrooms')){
    return [rooms.filter(x=>args.map(String).includes(x.label))];
   }
   if(sql.startsWith('SELECT id,username,display_name,role,active FROM accounts')){
    return [accounts.filter(x=>args.includes(x.username))];
   }
   if(sql.startsWith('SELECT classroom_id,teacher_id FROM classroom_advisors')){
    return [links.filter(x=>args.map(String).includes(String(x.classroom_id)))];
   }
   if(sql.startsWith('INSERT INTO accounts(')){
    const [username,salt,hash,display_name]=args;
    const id=nextId++;
    accounts.push({id,username,display_name,role:'teacher',active:1,salt,hash});
    return [{insertId:id,affectedRows:1}];
   }
   if(sql.startsWith('UPDATE accounts SET display_name')){
    const [name,id]=args;const a=accounts.find(x=>String(x.id)===String(id));
    a.display_name=name;return [{affectedRows:1}];
   }
   if(sql.startsWith('DELETE FROM classroom_advisors')){
    for(let i=links.length-1;i>=0;i--)if(String(links[i].classroom_id)===String(args[0]))links.splice(i,1);
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO classroom_advisors')){
    links.push({classroom_id:Number(args[0]),teacher_id:Number(args[1])});
    return [{affectedRows:1}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){
    log.push({actor_id:args[0],action:args[1],entity:args[2],id:args[3]});
    return [{affectedRows:1}];
   }
   throw Error('unexpected SQL: '+sql);
  }
 };
 return {db,pool:{getConnection:async()=>db},calls,log,accounts,rooms,links};
}
test('import only permits Admin; preview reads current teacher and room records without writes',async()=>{
 const f=fake(),input=body([
  row('ม.1/1','teacher1','ครู ก'),
  row('ม.1/2','teacher1','ครู ก'),
  row('ม.1/2','affairs1','ครู ข')
 ]);
 await assert.rejects(()=>Advisor.preview(f.db,{id:7,role:'teacher'},input),
  {status:403,code:'forbidden'});
 await assert.rejects(()=>Advisor.commit(f.pool,{id:7,role:'guardian'},input),
  {status:403,code:'forbidden'});
 const out=await Advisor.preview(f.db,admin,input);
 assert.equal(out.items.length,3);
 assert.equal(out.items[0].status,'skipped');
 assert.equal(out.items[1].mode,'link');
 assert.equal(out.items[2].mode,'link');
 assert.equal(out.items[1].status,'ready');
 assert.equal(f.calls.some(x=>x.sql?.startsWith('INSERT')||x.sql?.startsWith('DELETE')),false);
 assert.ok(!JSON.stringify(out).includes('password'));
});
test('skip mode adds multiple advisor rooms without removing existing teachers or changing their credentials',async()=>{
 const f=fake(),input=body([
  row('ม.1/2','teacher1','ครู ก'),
  row('ม.1/2','affairs1','ครู ข'),
  row('ม.1/3','teacher1','ครู ก','ignored-password-123')
 ]);
 const r=await Advisor.commit(f.pool,admin,input);
 assert.equal(r.ok,true);assert.equal(r.items.length,3);
 assert.equal(r.assigned,3);assert.equal(r.replacedRooms,0);
 assert.deepEqual(f.links.filter(x=>x.classroom_id===101).map(x=>x.teacher_id),[5,6]);
 assert.deepEqual(f.links.filter(x=>x.classroom_id===102).map(x=>x.teacher_id).sort(),[5,6]);
 assert.deepEqual(f.links.filter(x=>x.classroom_id===103).map(x=>x.teacher_id),[5]);
 assert.equal(f.accounts.length,4);
 assert.equal(f.accounts.find(x=>x.id===6).role,'affairs');
 assert.equal(f.calls.some(x=>x.sql?.includes('password_hash')&&x.sql.startsWith('UPDATE')),false);
 assert.equal(f.calls.some(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')),false);
 assert.equal(f.calls.includes('commit'),true);
 assert.equal(JSON.stringify(r).includes('ignored-password'),false);
});
test('replace mode honors complete room group and safely removes second advisor, without deleting account or student history',async()=>{
 const f=fake(),input=body([row('ม.1/1','teacher1','ครู ก')],'replace');
 assert.equal((await Advisor.preview(f.db,admin,input)).items[0].mode,'replace');
 const out=await Advisor.commit(f.pool,admin,input);
 assert.equal(out.replacedRooms,1);
 assert.deepEqual(f.links.filter(x=>x.classroom_id===101).map(x=>x.teacher_id),[5]);
 assert.equal(f.accounts.some(x=>x.id===6),true);
 assert.equal(f.log.some(x=>x.action==='advisor_import_replaced'&&x.id==='101'),true);
 assert.equal(f.calls.some(x=>/students|student_enrollments|daily_attendance/i.test(x.sql||'')),false);
});
test('new account created only as teacher with password hash; existing account name may update, password does not',async()=>{
 const f=fake(),input=body([
  row('ม.1/1','teacher1','ครูชื่อใหม่'),
  row('ม.1/1','newstaff','ครูใหม่','verylongpass-123')
 ],'replace');
 const out=await Advisor.commit(f.pool,admin,input);
 assert.equal(out.ok,true);
 assert.equal(out.updated,1);
 assert.equal(f.accounts.find(x=>x.id===5).display_name,'ครูชื่อใหม่');
 const fresh=f.accounts.find(x=>x.username==='newstaff');
 assert.ok(fresh&&fresh.id>=20);assert.equal(fresh.role,'teacher');
 assert.equal(typeof fresh.hash,'string');assert.equal(fresh.hash.length,128);
 assert.equal(typeof fresh.salt,'string');assert.equal(fresh.salt.length,32);
 assert.equal(JSON.stringify(out).includes('verylongpass'),false);
 assert.equal(f.calls.some(x=>x.sql?.startsWith('UPDATE accounts')&&/password/.test(x.sql)),false);
 assert.ok(f.links.some(x=>x.classroom_id===101&&x.teacher_id===fresh.id));
});
test('conflicting room capacity, non-teacher roles and short new passwords cannot be committed',async()=>{
 for(const input of [
  body([row('ม.1/1','newstaff','ครูใหม่','verylongpass-123')]),
  body([row('ม.1/2','student1','นักเรียน')]),
  body([row('ม.1/2','newstaff','ครูใหม่','1234')]),
  body([row('ม.1/2','disabled1','ครูหยุดงาน')]),
  body([row('ม.9/9','teacher1','ครู ก')])
 ]){
  const f=fake(),preview=await Advisor.preview(f.db,admin,input);
  assert.equal(preview.items[0].status,'error');
  await assert.rejects(()=>Advisor.commit(f.pool,admin,input),
   {status:409,code:'advisor_import_conflict'});
  assert.equal(f.calls.some(x=>x.sql?.startsWith('INSERT INTO accounts')||
   x.sql?.startsWith('INSERT INTO classroom_advisors')||
   x.sql?.startsWith('DELETE FROM classroom_advisors')),false);
  assert.equal(f.calls.includes('rollback'),true);
 }
});
test('reject duplicate names/rooms, malformed rows, unsupported mode and cross-room name mismatch',()=>{
 for(const input of [
  body([row('ม.1/2','teacher1','ครู ก'),row('ม.1/2','teacher1','ครู ก')]),
  body([row('ม.1/2','teacher1','ครู ก'),row('ม.1/3','teacher1','ครูคนละชื่อ')]),
  body([row('ม.1/2','t1','ครู ก')]),
  body([row('ม.1/2','teacher1','ครู ก','1234567890123')]),
  body([row('ม.1/2','teacher1','ครู ก')],'overwrite'),
  body([row('ม.1/2','teacher1','ครู ก'),row('ม.1/2','teacher2','ครู ข'),
    row('ม.1/2','teacher3','ครู ค')]),
  body(Array.from({length:6},(_,i)=>row('ม.1/2','teacher'+i,'ครู ก')))
 ]){
  assert.throws(()=>Advisor.inputRows(input,5));
 }
});
test('repeat replace mode is idempotent and does not reset advisor link timestamps unnecessarily',async()=>{
 const f=fake(),input=body([row('ม.1/1','teacher1','ครู ก'),row('ม.1/1','affairs1','ครู ข')],'replace');
 const output=await Advisor.commit(f.pool,admin,input);
 assert.equal(output.replacedRooms,0);
 assert.equal(output.skipped,2);
 assert.equal(f.calls.some(x=>x.sql?.startsWith('DELETE FROM classroom_advisors')),false);
});
test('staff import UI accepts one username in multiple rooms even with skip mode and retains same-room duplicates restriction',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/advisor-import.js'),'utf8');
 const patched=Live.cleanLiveUi('advisor-import.js',source);
 assert.ok(patched.includes('RD_ADVISOR_MULTI_ROOM_V57'));
 assert.equal(Live.cleanLiveUi('advisor-import.js',patched),patched);
 assert.ok(source.includes('ให้ใช้โหมดแทนที่หากครูดูแลหลายห้อง'));
 const factory=new Function(patched.replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'')+
  '\nreturn prepareAdvisorRows;')();
 const head=['classroom','full_name','username','password'];
 const first=[head,['ม.1/1','ครู ก','teacher1',''],['ม.1/2','ครู ก','teacher1','']];
 const result=factory(first,[{label:'ม.1/1'},{label:'ม.1/2'}],{existingMode:'skip'});
 assert.deepEqual(result.map(x=>x.status),['ready','ready']);
 const same=factory([head,['ม.1/1','ครู ก','teacher1',''],['ม.1/1','ครู ก','teacher1','']],
  [{label:'ม.1/1'}],{existingMode:'skip'});
 assert.equal(same[1].status,'error');
});
test('legacy import bridge verifies Admin session and CSRF; no old bearer token forwarded',async()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 let role='admin';
 const win={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const payload=String(url).endsWith('/api/me')?
   {account:{id:1,role},csrf:'a'.repeat(64)}:{ok:true,items:[]};
  return new Response(JSON.stringify(payload),{status:200,headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(code,{window:win,document:{
  currentScript:{src:'https://example.edu'+prefix+'compat-preview.js'}},
  location:{href:'https://example.edu'+prefix,origin:'https://example.edu'},
  URL,Headers,Response,console});
 const request=win.fetch(prefix+'api/admin/advisors/commit',{
  method:'POST',headers:{Authorization:'Bearer OldToken'},
  body:JSON.stringify(body([row('ม.1/2','teacher1','ครู ก')]))
 });
 assert.equal((await request).status,200);
 assert.deepEqual(calls.map(x=>x.url),[prefix+'api/me',prefix+'api/legacy-preview/admin/advisors/commit']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),'a'.repeat(64));
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 calls.length=0;role='teacher';
 const response=await win.fetch(prefix+'api/admin/advisors/preview',{
  method:'POST',body:JSON.stringify(body([row('ม.1/2','teacher1','ครู ก')]))
 });
 assert.equal(response.status,403);assert.equal(calls.length,1);
});
test('HTTP routes are after authenticated session and preview cannot bypass feature flags or admin role',()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const auth=code.indexOf('const u=await activeAccount(db,req)');
 const route=code.indexOf("'/api/legacy-preview/admin/advisors/preview'");
 const block=code.slice(route,route+750);
 assert.ok(route>auth);
 assert.match(block,/S\.admin\(u\)/);
 assert.match(block,/!writeEnabled\(cfg,'admin'\)/);
 assert.match(block,/AdvisorImport\.preview\(db,u,body\)/);
 assert.match(block,/AdvisorImport\.commit\(p,u,body\)/);
 assert.match(code.slice(auth,auth+180),/csrf\(req,u\)/);
});
