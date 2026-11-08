'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../src/core.cjs'),Transfer=require('../src/legacy-student-transfer-live.cjs');
const D=require('../src/database.cjs'),Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:5,role:'teacher'};
const planInput={student_id:12,school_year:2569,term:2,to_classroom_id:102};
function rig(options={}){
 const calls=[],states={student:{id:12,classroom_id:101,active:1,roll_no:10},
  plan:{id:33,student_id:12,from_classroom_id:101,to_classroom_id:102,state:'planned'},
  history:[{id:66,classroom_id:101,start_date:'2025-05-01'}]},
  db={
   beginTransaction:async()=>{calls.push({kind:'BEGIN'})},
   commit:async()=>{calls.push({kind:'COMMIT'})},
   rollback:async()=>{calls.push({kind:'ROLLBACK'})},
   release:()=>calls.push({kind:'RELEASE'}),
   execute:async(sql,args=[])=>{
    calls.push({kind:'SQL',sql,args});
    if(sql.startsWith('CREATE TABLE IF NOT EXISTS'))return [{affectedRows:0}];
    if(sql.startsWith('SELECT')){
     if(sql.includes('FROM students WHERE id=? FOR UPDATE'))return [[options.inactive?{...states.student,active:0}:states.student]];
     if(sql.includes('FROM students WHERE id=?'))return [[states.student]];
     if(sql.includes('FROM classrooms WHERE id=?'))return [[{id:102}]];
     if(sql.includes('FROM student_transfer_plans WHERE id=? FOR UPDATE'))
      return [[options.planState?{...states.plan,state:options.planState}:states.plan]];
     if(sql.includes('FROM student_transfer_plans WHERE id=?'))return [[states.plan]];
     if(sql.includes('FROM student_transfer_plans WHERE student_id=?'))return [options.previous?[{id:1}]:[]];
     if(sql.includes('FROM student_transfer_plans p'))return [[{id:33,school_year:2569,term:2,from_classroom_id:101,to_classroom_id:102,
      from_room:'ม.1/1',to_room:'ม.1/2',state:'planned'}]];
     if(sql.includes('FROM daily_attendance'))return [options.today==='daily'?[{id:91}]:[]];
     if(sql.includes('FROM period_attendance'))return [options.today==='period'?[{id:92}]:[]];
     if(sql.includes('FROM late_records'))return [options.today==='late'?[{id:93}]:[]];
     if(sql.includes('FROM students WHERE classroom_id=? AND roll_no=?'))return [options.rollTaken?[{id:44}]:[]];
     if(sql.includes('FROM student_enrollments'))return [options.history||states.history];
     throw Error('Unexpected SELECT '+sql);
    }
    if(sql.startsWith('INSERT INTO student_transfer_plans'))return [{insertId:34,affectedRows:1}];
    if(sql.startsWith('UPDATE students SET'))return [{affectedRows:options.casFail?0:1}];
    if(sql.startsWith('INSERT INTO audit_logs'))return [{affectedRows:1}];
    if(sql.startsWith('UPDATE student_enrollments')||sql.startsWith('INSERT INTO student_enrollments')||
       sql.startsWith('UPDATE student_transfer_plans'))return [{affectedRows:1}];
    throw Error('Unexpected SQL '+sql);
   }
  };
 return {calls,db,pool:{getConnection:async()=>db}};
}
test('transfer input rejects invalid students, terms, targets and destination roll numbers',()=>{
 for(const payload of [
  {...planInput,extra:'bad'}, {...planInput,student_id:'12 OR 1=1'},
  {...planInput,school_year:2800},{...planInput,term:3},{...planInput,to_classroom_id:0}
 ])assert.throws(()=>Transfer.validateCreate(payload));
 for(const payload of [{},{roll_no:0},{roll_no:201},{roll_no:1,force:true}])
  assert.throws(()=>Transfer.validateExecute(payload));
 assert.equal(Transfer.validateExecute({roll_no:14}),14);
});
test('only Admin can view, create or execute plans and no DB write occurs for other roles',async()=>{
 const r=rig();
 for(const user of [teacher,{id:99,role:'guardian'}]){
  await assert.rejects(()=>Transfer.list(r.db,user,12),{status:403});
  await assert.rejects(()=>Transfer.create(r.pool,user,planInput),{status:403});
  await assert.rejects(()=>Transfer.execute(r.pool,user,33,{roll_no:11}),{status:403});
 }
 assert.equal(r.calls.length,0);
});
test('GET plan list never executes DDL, returns actual pending transfer records',async()=>{
 const r=rig();
 const list=await Transfer.list(r.db,admin,12);
 assert.equal(list.schema_ready,true);
 assert.equal(list.items.length,1);
 assert.equal(list.items[0].from_room,'ม.1/1');
 assert.equal(list.items[0].to_room,'ม.1/2');
 assert.equal(list.items[0].state,'planned');
 assert.ok(r.calls.every(x=>x.kind==='SQL'&&x.sql.startsWith('SELECT')));
});
test('GET missing plan table is an explicit empty status, not a fake stored plan',async()=>{
 const r=rig(),old=r.db.execute;
 r.db.execute=async(sql,args)=>{
  if(sql.includes('FROM student_transfer_plans p'))throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});
  return old(sql,args);
 };
 const list=await Transfer.list(r.db,admin,12);
 assert.deepEqual(list,{items:[],schema_ready:false});
 assert.equal(r.calls.some(x=>x.sql?.startsWith('CREATE TABLE')),false);
});
test('plan creation creates table only on Admin POST and never moves a student immediately',async()=>{
 const r=rig();
 const result=await Transfer.create(r.pool,admin,planInput);
 assert.equal(result.ok,true);
 assert.equal(result.state,'planned');
 assert.ok(r.calls.some(x=>x.sql?.startsWith('CREATE TABLE IF NOT EXISTS')));
 const insert=r.calls.find(x=>x.sql?.startsWith('INSERT INTO student_transfer_plans'));
 assert.deepEqual(insert.args.slice(0,3),['12',2569,2]);
 assert.ok(r.calls.some(x=>x.sql?.startsWith('INSERT INTO audit_logs')));
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students')||
  x.sql?.includes('UPDATE student_enrollments')||x.sql?.includes('INSERT INTO student_enrollments')),false);
 assert.ok(r.calls.some(x=>x.kind==='COMMIT'));
});
test('duplicate plans, same-room moves and inactive pupils leave school roster unchanged',async()=>{
 for(const option of [{previous:true},{inactive:true}]){
  const r=rig(option);
  await assert.rejects(()=>Transfer.create(r.pool,admin,planInput),{status:409});
  assert.ok(r.calls.some(x=>x.kind==='ROLLBACK'));
  assert.equal(r.calls.some(x=>x.sql?.startsWith('INSERT INTO student_transfer_plans')),false);
 }
 const r=rig();
 await assert.rejects(()=>Transfer.create(r.pool,admin,{...planInput,to_classroom_id:101}),
  {status:409,code:'transfer_same_room'});
});
test('execution changes only current roster and enrollment boundary, preserves attendance and scores',async()=>{
 const r=rig();
 const out=await Transfer.execute(r.pool,admin,33,{roll_no:18});
 assert.equal(out.state,'applied');
 assert.equal(out.roll_no,18);
 assert.equal(out.effective_date,C.bkkNow().day);
 const close=r.calls.find(x=>x.sql?.startsWith('UPDATE student_enrollments'));
 const enter=r.calls.find(x=>x.sql?.startsWith('INSERT INTO student_enrollments'));
 assert.deepEqual(close.args,[C.bkkNow().day,66]);
 assert.deepEqual(enter.args,[12,102,C.bkkNow().day,18]);
 const changed=r.calls.find(x=>x.sql?.startsWith('UPDATE students SET'));
 assert.deepEqual(changed.args,[102,18,12,101]);
 const plan=r.calls.find(x=>x.sql?.startsWith('UPDATE student_transfer_plans'));
 assert.deepEqual(plan.args,[C.bkkNow().day,18,1,'33']);
 assert.ok(r.calls.some(x=>x.kind==='COMMIT'));
 assert.equal(r.calls.some(x=>/\b(?:UPDATE|DELETE|INSERT)\b.*\b(?:daily_attendance|period_attendance|late_records|score_entries|behavior_incidents|guardian_student_links)\b/i.test(x.sql||'')),false);
});
test('any same-day daily, period, or QR late record blocks the transfer atomically',async()=>{
 for(const today of ['daily','period','late']){
  const r=rig({today});
  await assert.rejects(()=>Transfer.execute(r.pool,admin,33,{roll_no:18}),
   {status:409,code:'transfer_attendance_today'});
  assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students')||
   x.sql?.startsWith('UPDATE student_enrollments')),false);
  assert.ok(r.calls.some(x=>x.kind==='ROLLBACK'));
 }
});
test('occupied destination roll, stale plan, and inconsistent enrollment cannot move students',async()=>{
 for(const [option,expected] of [
  [{rollTaken:true},'transfer_roll_taken'],
  [{planState:'applied'},'transfer_plan_already_processed'],
  [{history:[]},'transfer_enrollment_inconsistent'],
  [{history:[{id:66,classroom_id:102,start_date:'2025-05-01'}]},'transfer_enrollment_inconsistent'],
  [{history:[{id:66,classroom_id:101,start_date:C.bkkNow().day}]},'transfer_enrollment_started_today'],
  [{casFail:true},'transfer_plan_room_changed']
 ]){
  const r=rig(option);
  await assert.rejects(()=>Transfer.execute(r.pool,admin,33,{roll_no:18}),
   {status:409,code:expected});
  assert.ok(r.calls.some(x=>x.kind==='ROLLBACK'));
  assert.equal(r.calls.some(x=>x.kind==='COMMIT'),false);
 }
});
test('school-supplied idempotent SQL matches the embedded table structure',()=>{
 const sql=fs.readFileSync(path.resolve(__dirname,'../db/011_student_transfer_plans_live.sql'),'utf8');
 for(const name of ['student_transfer_plans','student_id','school_year','term','from_classroom_id',
  'to_classroom_id','applied_roll_no','effective_date','fk_transfer_student','fk_transfer_to'])
  assert.ok(sql.includes(name)&&Transfer.CREATE_SQL.includes(name),name);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS/);
 assert.match(Transfer.CREATE_SQL,/FOREIGN KEY/);
});
test('original Admin UI prompts for destination roll while keeping original RAR unchanged',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const compiled=Live.cleanLiveUi('app.js',original);
 assert.ok(compiled.includes("window.prompt('เลขที่ในห้องปลายทาง"));
 assert.ok(compiled.includes('body:{roll_no:Number(requestedRoll)}'));
 assert.ok(original.includes("method:'POST',body:{}});"));
 assert.equal(Live.cleanLiveUi('app.js',compiled),compiled);
 assert.doesNotThrow(()=>new Function(compiled.replace(/^import .*;\s*$/gm,'')));
});
test('original browser bridge uses Admin cookie/CSRF and does not forward Bearer tokens',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 let role='admin';
 const win={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const value=String(url).endsWith('/api/me')?{account:{id:1,role},csrf:'c'.repeat(64)}:
   {items:[],schema_ready:true};
  return new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window:win,document:{
  currentScript:{src:'https://school.invalid'+prefix+'compat-preview.js'}},
  location:{origin:'https://school.invalid',href:'https://school.invalid'+prefix},
  URL,Headers,Response,console});
 assert.equal((await win.fetch(prefix+'api/admin/transfer-plans?student_id=12')).status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/me',prefix+'api/legacy-preview/admin/transfer-plans?student_id=12']);
 calls.length=0;
 const res=await win.fetch(prefix+'api/admin/transfer-plans/33/execute',{
  method:'POST',headers:{Authorization:'Bearer LegacyOnly'},
  body:JSON.stringify({roll_no:18})});
 assert.equal(res.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/me',prefix+'api/legacy-preview/admin/transfer-plans/33/execute']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),'c'.repeat(64));
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 calls.length=0;role='teacher';
 const denied=await win.fetch(prefix+'api/admin/transfer-plans',{
  method:'POST',body:JSON.stringify(planInput)});
 assert.equal(denied.status,403);
 assert.equal(calls.length,1);
});
test('Admin can cancel a pending future plan without changing students or enrollments',async()=>{
 const r=rig();
 const out=await Transfer.cancel(r.pool,admin,33,{});
 assert.equal(out.state,'cancelled');
 const change=r.calls.find(x=>x.sql?.startsWith('UPDATE student_transfer_plans'));
 assert.match(change.sql,/state='cancelled'/);
 assert.deepEqual(change.args,['33']);
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE students')||
  x.sql?.startsWith('UPDATE student_enrollments')||
  x.sql?.startsWith('INSERT INTO student_enrollments')),false);
 assert.ok(r.calls.some(x=>x.sql?.startsWith('INSERT INTO audit_logs')));
 assert.ok(r.calls.some(x=>x.kind==='COMMIT'));
});
test('cancel refuses a completed plan, non-Admin accounts and unexpected request fields',async()=>{
 const r=rig({planState:'applied'});
 await assert.rejects(()=>Transfer.cancel(r.pool,admin,33,{}),
  {status:409,code:'transfer_plan_already_processed'});
 await assert.rejects(()=>Transfer.cancel(r.pool,admin,33,{force:true}),
  {status:400,code:'invalid_transfer_cancel'});
 await assert.rejects(()=>Transfer.cancel(r.pool,teacher,33,{}),{status:403});
 assert.equal(r.calls.some(x=>x.sql?.startsWith('UPDATE student_transfer_plans')),false);
});
test('served Admin editor adds cancel button but retains the exact RAR original',()=>{
 const raw=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const changed=Live.cleanLiveUi('app.js',raw);
 assert.match(changed,/RD_STUDENT_TRANSFER_CANCEL_V59/);
 assert.match(changed,/data-cancel-transfer/);
 assert.match(changed,/api\('\/api\/admin\/transfer-plans\/'\+planId\+'\/cancel'/);
 assert.doesNotMatch(raw,/data-cancel-transfer/);
 assert.doesNotThrow(()=>new Function(changed.replace(/^import .*;\s*$/gm,'')));
});
test('the server keeps Admin transfer mutations behind original feature flags and staff session',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const auth=source.indexOf('const u=await activeAccount(db,req)');
 const write=source.indexOf('const transferAction=uri.pathname.match');
 assert.ok(write>auth);
 const snippet=source.slice(write,write+970);
 assert.match(snippet,/!writeEnabled\(cfg,'admin'\)/);
 assert.match(snippet,/S\.admin\(u\)/);
 assert.match(snippet,/Transfer\.create\(p,u,body\)/);
 assert.match(snippet,/Transfer\.execute\(p,u,transferAction\[1\],body\)/);
 assert.match(snippet,/Transfer\.cancel\(p,u,transferAction\[1\],body\)/);
});
