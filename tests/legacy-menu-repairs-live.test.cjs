'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),
 crypto=require('node:crypto'),Module=require('node:module');
const original=Module._load;
Module._load=function(name,parent,main){
 if(name==='mysql2/promise')return {createPool(){throw Error('no_real_database')}};
 return original.apply(this,arguments);
};
const Menu=require('../src/legacy-menu-repairs-live.cjs');
const D=require('../src/database.cjs');
const Server=require('../src/server.cjs');
Module._load=original;
const admin={id:1,role:'admin'},teacher={id:2,role:'teacher'};
function fixture(rows){
 const old=D.rows,calls=[];
 D.rows=async(_db,sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('FROM timetables t WHERE t.active=1'))
   return rows.filter(x=>Number(x.active)===1);
  return rows;
 };
 return {calls,restore(){D.rows=old}};
}
test('student statistics returns active and paused counts including empty classrooms',async()=>{
 const mock=fixture([{id:1,grade:1,room:1,label:'ม.1/1',student_count:'40',inactive_count:'2'},
  {id:2,grade:1,room:2,label:'ม.1/2',student_count:'0',inactive_count:'1'}]);
 try{
  const data=await Menu.studentStatistics({},admin);
  assert.equal(data.items.length,2);
  assert.deepEqual(data.items[0],{id:1,grade:1,room:1,label:'ม.1/1',student_count:40,inactive_count:2});
  assert.equal(data.items[1].student_count,0);
  assert.deepEqual(data.totals,{active_students:40,inactive_students:3,active_rooms:2});
  assert.equal(data.read_only,true);
  assert.match(mock.calls[0].sql,/LEFT JOIN students s ON s.classroom_id=c.id/);
  assert.match(mock.calls[0].sql,/WHERE c.active=1/);
  assert.match(mock.calls[0].sql,/s.active=0/);
  assert.doesNotMatch(mock.calls[0].sql,/\bINSERT\b|\bUPDATE\b|\bDELETE\b/i);
 }finally{mock.restore()}
});
test('both admin-only datasets reject teacher, affairs, student and guardian without SQL',async()=>{
 const mock=fixture([]);
 try{
  for(const role of ['teacher','affairs','student','guardian']){
   await assert.rejects(()=>Menu.studentStatistics({}, {id:3,role}),{code:'forbidden'});
   await assert.rejects(()=>Menu.timetableAudit({}, {id:3,role}),{code:'forbidden'});
  }
  assert.equal(mock.calls.length,0);
 }finally{mock.restore()}
});
test('timetable collision auditor covers teacher and room overlaps for double periods',async()=>{
 const entries=[
 {id:1,teacher_user_id:7,classroom_id:1,day_of_week:1,period:1,end_period:2,active:1},
 {id:2,teacher_user_id:7,classroom_id:2,day_of_week:1,period:2,end_period:2,active:1},
 {id:3,teacher_user_id:8,classroom_id:1,day_of_week:1,period:2,end_period:3,active:1},
 {id:4,teacher_user_id:7,classroom_id:1,day_of_week:1,period:1,end_period:2,active:0}
 ];
 const mock=fixture(entries);
 try{
  const r=await Menu.timetableAudit({},admin);
  assert.deepEqual(r.clashes.map(x=>[x.first_id,x.second_id]),[[1,2],[1,3]]);
  assert.deepEqual(r.clashes[0].causes,['teacher']);
  assert.deepEqual(r.clashes[1].causes,['classroom']);
  assert.deepEqual(r.clashes[0].periods,[2]);
  assert.equal(r.truncated,false);
  assert.equal(r.active_count,3);
  assert.equal(r.clashes_complete,true);
  assert.equal(r.unshown_conflict_count,0);
  assert.match(mock.calls[0].sql,/JOIN accounts a ON a.id=t.teacher_id/);
  assert.match(mock.calls[1].sql,/FROM timetables t WHERE t.active=1/);
  assert.match(mock.calls[1].sql,/LIMIT 10001/);
 }finally{mock.restore()}
});
test('same teacher and same room in a double period is ONE conflict pair',()=>{
 const entries=[
 {id:10,teacher_user_id:1,classroom_id:2,day_of_week:4,period:1,end_period:2,active:1},
 {id:11,teacher_user_id:1,classroom_id:2,day_of_week:4,period:1,end_period:2,active:1}
 ];
 assert.deepEqual(Menu.timetableClashes(entries),[{
  first_id:10,second_id:11,causes:['classroom','teacher'],periods:[1,2]
 }]);
});
test('large timetable inventory marks incomplete scan instead of saying no conflict',async()=>{
 const items=Array.from({length:3001},(_,i)=>({
  id:i+1,teacher_user_id:8,classroom_id:1,day_of_week:1,
  period:1,end_period:1,active:0
 }));
 const mock=fixture(items);
 try{
  const r=await Menu.timetableAudit({},admin);
  assert.equal(r.items.length,3000);assert.equal(r.truncated,true);
  assert.equal(r.active_count,0);assert.equal(r.clashes_complete,true);
  assert.deepEqual(r.clashes,[]);
 }finally{mock.restore()}
});
const base='/web/rd-connect-rebuild-lab/';
function bridge(){
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const calls=[],csrf='a'.repeat(64);
 const window={fetch:async(url,opts={})=>{
  calls.push({url:String(url),opts});
  const route=String(url).slice((base+'api/').length);
  const role=route.startsWith('portal/')?'student':'teacher';
  const reply=(route==='me'||route==='portal/auth/me')?
   {ok:true,account:{id:3,username:'sample',role},csrf}:
   {ok:true,expires_in:30*86400,items:[],clashes:[]};
  return new Response(JSON.stringify(reply),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 return {fetch:window.fetch,calls,csrf};
}
test('both keep-alive requests use cookie, fresh CSRF, and never forward bearer secrets',async()=>{
 const {fetch,calls,csrf}=bridge();
 for(const route of ['auth/keep-alive','portal/auth/keep-alive']){
  const res=await fetch(base+'api/'+route,{method:'POST',headers:{Authorization:'Bearer forbidden'}});
  assert.equal(res.status,200);
  assert.equal((await res.json()).expires_in,30*86400);
 }
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',base+'api/auth/keep-alive',
  base+'api/portal/auth/me',base+'api/portal/auth/keep-alive']);
 for(const x of [calls[1],calls[3]]){
  assert.equal(x.opts.method,'POST');
  assert.equal(x.opts.credentials,'same-origin');
  assert.equal(x.opts.headers.get('X-RD-CSRF'),csrf);
  assert.equal(x.opts.headers.has('Authorization'),false);
 }
});
test('existing admin menus are bridged directly to their read-only API',async()=>{
 const {fetch,calls}=bridge();
 await fetch(base+'api/admin/student-statistics');
 await fetch(base+'api/admin/timetable/audit');
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/legacy-preview/admin/student-statistics',
  base+'api/legacy-preview/admin/timetable/audit']);
 assert.ok(calls.every(x=>x.opts.credentials==='same-origin'&&x.opts.cache==='no-store'));
});
test('native keep-alive extends only remembered cookie sessions after CSRF and role check',async()=>{
 const oldOne=D.one,raw='f'.repeat(64),csrf='a'.repeat(64),writes=[];
 let role='teacher',affectedRows=1;
 D.one=async(_db,sql,args)=>{
  assert.match(sql,/FROM sessions s JOIN accounts a/);
  assert.deepEqual(args,[crypto.createHash('sha256').update(raw).digest('hex')]);
  return {id:7,username:'sample',display_name:'Teacher',role,
   csrf_hash:crypto.createHash('sha256').update(csrf).digest('hex')};
 };
 const db={async execute(sql,args){
  writes.push({sql,args});return [{affectedRows}];
 },release(){}};
 const env={RD_DB_NAME:'ratsadaa_rebuild_lab',RD_DB_HOST:'localhost',
  RD_DB_USER:'stub',RD_DB_PASSWORD:'stub',
  RD_PUBLIC_ORIGIN:'https://school.example',RD_APP_SECRET:'super-long-test-app-secret-value-with-at-least-48-characters',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
 const cfg=Server.config(env);
 async function request(endpoint,token=csrf){
  const headers={cookie:'rd_session='+raw,'x-rd-csrf':token};
  const req={url:cfg.mount+'/api/'+endpoint,headers,method:'POST'};
  return new Promise((resolve,reject)=>{
   const response={headers:{},setHeader(k,v){this.headers[k]=v},
    writeHead(status,head){this.status=status;this.headers={...this.headers,...head}},
    end(payload){resolve({status:this.status,body:JSON.parse(payload),headers:this.headers})}};
   Server.handle(req,response,{p:{getConnection:async()=>db},cfg}).catch(reject);
  });
 }
 try{
  const a=await request('auth/keep-alive');
  assert.equal(a.status,200);assert.equal(a.body.expires_in,2592000);
  assert.match(a.headers['Set-Cookie'],/Max-Age=2592000/);
  assert.match(writes[0].sql,/TIMESTAMPDIFF\(SECOND,created_at,expires_at\)>86400/);
  assert.deepEqual(writes[0].args,[crypto.createHash('sha256').update(raw).digest('hex')]);
  affectedRows=0;
  const denied=await request('auth/keep-alive');
  assert.equal(denied.status,409);assert.equal(denied.body.error,'session_not_remembered');
  const wrong=await request('auth/keep-alive','b'.repeat(64));
  assert.equal(wrong.status,403);assert.equal(wrong.body.error,'csrf_required');
  role='student';
  const badRole=await request('auth/keep-alive');
  assert.equal(badRole.status,403);
  const portal=await request('portal/auth/keep-alive');
  assert.equal(portal.status,409); // student role is allowed, but session not remembered
 }finally{D.one=oldOne}
});

test('administrator room totals reject negative, fractional, duplicate or non-finite aggregate results',async()=>{
 const base={id:8,grade:2,room:1,label:'ม.2/1',student_count:'40',inactive_count:'0'};
 for(const rows of [
  [{...base,student_count:'bad'}],
  [{...base,student_count:-1}],
  [{...base,student_count:'1.5'}],
  [{...base,student_count:'9007199254740992'}],
  [{...base,inactive_count:'Infinity'}],
  [{...base,inactive_count:{amount:2}}],
  [{...base,grade:7}],
  [{...base,label:null}],
  [{...base,id:0}],
  [{...base},{...base,id:9}],
  [{...base},{...base,id:9,room:1}]
 ]){
  const m=fixture(rows);
  try{
   await assert.rejects(()=>Menu.studentStatistics({},admin),
    {status:500,code:'invalid_student_statistics'});
   assert.ok(m.calls.every(x=>/^\s*SELECT/.test(x.sql)));
  }finally{m.restore()}
 }
});
test('student-room inventory allows zero inactive rows and provides full valid totals',async()=>{
 const m=fixture([
  {id:'11',grade:'4',room:'2',label:'ม.4/2',student_count:null,inactive_count:null},
  {id:12,grade:4,room:3,label:'ม.4/3',student_count:'36',inactive_count:'4'}
 ]);
 try{
  const data=await Menu.studentStatistics({},admin);
  assert.equal(data.items[0].student_count,0);
  assert.equal(data.items[0].inactive_count,0);
  assert.deepEqual(data.totals,{active_students:36,inactive_students:4,active_rooms:2});
 }finally{m.restore()}
});

test('hidden active 3001st lesson still triggers a fully counted timetable conflict',async()=>{
 const entries=Array.from({length:3001},(_,i)=>({
  id:i+1,teacher_user_id:i+200,classroom_id:i+4000,
  day_of_week:1,period:1,end_period:1,active:1,
  classroom_label:'ม.1/1',teacher_name:'ครู'
 }));
 entries[3000].teacher_user_id=entries[0].teacher_user_id;
 const mock=fixture(entries);
 try{
  const result=await Menu.timetableAudit({},admin);
  assert.equal(result.items.length,3000);
  assert.equal(result.truncated,true);
  assert.equal(result.active_count,3001);
  assert.equal(result.clashes_complete,true);
  assert.equal(result.unshown_conflict_count,1);
  assert.deepEqual(result.clashes.map(x=>[x.first_id,x.second_id]),[[1,3001]]);
  assert.deepEqual(result.clashes[0].causes,['teacher']);
  assert.ok(mock.calls.every(x=>/^\s*SELECT/.test(x.sql)));
 }finally{mock.restore()}
});
test('audit refuses an oversized active schedule rather than displaying false clean result',async()=>{
 const active=Array.from({length:10001},(_,i)=>({
  id:i+1,teacher_user_id:i+1,classroom_id:i+1,
  day_of_week:1,period:1,end_period:1,active:1
 }));
 const mock=fixture(active);
 try{
  await assert.rejects(()=>Menu.timetableAudit({},admin),
   {status:413,code:'timetable_audit_too_large'});
  assert.equal(mock.calls.length,2);
 }finally{mock.restore()}
});
