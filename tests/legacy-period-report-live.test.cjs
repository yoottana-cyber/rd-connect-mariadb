'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs');
const Notes=require('../src/period-teaching-notes.cjs');
const Report=require('../src/legacy-period-report-live.cjs');
const Server=require('../src/server.cjs');
const C=require('../src/core.cjs');
const staff={id:7,role:'teacher'};
const from='2026-11-01',to='2026-11-10';
function rig({owner=true,notes=false,details=[],overrides={},archived=false,history=true}={}){
 const calls=[],originals={one:D.one,rows:D.rows,installed:Notes.installed};
 D.one=async(_db,sql,args=[])=>{
  calls.push({kind:'one',sql,args});
  if(sql.includes('FROM sessions s JOIN accounts a'))
   return {id:7,role:'teacher',username:'teacher',csrf_hash:'a'.repeat(64)};
  if(sql.includes('FROM timetables WHERE id=? AND teacher_id=?'))
   return owner?{id:49,classroom_id:23,active:archived?0:1}:null;
  if(sql.startsWith('SELECT 1 AS ok FROM period_attendance WHERE timetable_id='))
   return history?{ok:1}:null;
  throw Error('unexpected SQL '+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  calls.push({kind:'rows',sql,args});
  if(sql.includes('COUNT(DISTINCT p.school_date)'))
   return [{timetable_id:49,classroom_id:23,day_of_week:2,period:3,end_period:4,
    subject:'คณิตศาสตร์',subject_code:'M102',classroom_label:'ม.1/2',
    dates_recorded:2,recorded:45,present:40,absent:3,truancy:2,
    leave_count:2}];
  if(sql.includes('FROM period_attendance p JOIN students s'))
   return overrides.detailsByOffset?.[args.at(-1)]??details;
  if(sql.includes('FROM period_teaching_notes'))
   return [{school_date:to,note:'เรียนเรื่องสมการ',updated_at:'2026-11-11T02:00:00Z'}];
  throw Error('unexpected rows '+sql);
 };
 Notes.installed=async(...args)=>{
  calls.push({kind:'notes-installed',args});
  return notes;
 };
 return {calls,restore(){D.one=originals.one;D.rows=originals.rows;Notes.installed=originals.installed}};
}
test('summary counts actual recorded lessons only, retains zero late because period schema has no late status',async()=>{
 const mock=rig();
 try{
  const value=await Report.report({},staff,from,to);
  assert.equal(value.read_only,true);
  assert.equal(value.period_late_recorded_separately,false);
  assert.equal(value.items.length,1);
  assert.deepEqual(value.items.map(x=>[x.present,x.absent,x.truancy,x.leave,x.late]),[[40,3,2,2,0]]);
  assert.equal(value.items[0].recorded,45);
  const query=mock.calls.find(x=>x.sql?.includes('COUNT(DISTINCT p.school_date)'));
  assert.deepEqual(query.args,[from,to,'7',from,to]);
  assert.match(query.sql,/WHERE t.teacher_id=\? AND \(t.active=1 OR EXISTS/);
  assert.match(query.sql,/historical.school_date BETWEEN \? AND \?/);
  assert.match(query.sql,/EXISTS \(/);
  assert.match(query.sql,/b.source='truancy' AND b.is_void=0/);
  assert.ok(mock.calls.every(x=>x.kind==='notes-installed'||/^\s*SELECT/.test(x.sql)));
 }finally{mock.restore()}
});
test('details check actual teacher ownership before reading student names or notes',async()=>{
 const mock=rig({owner:false});
 try{
  await assert.rejects(()=>Report.report({},staff,from,to,'49'),{status:404,code:'teacher_course_not_found'});
  assert.equal(mock.calls.filter(x=>x.kind==='rows').length,0);
  assert.equal(mock.calls.filter(x=>x.kind==='notes-installed').length,0);
  assert.deepEqual(mock.calls.find(x=>x.sql?.includes('FROM timetables WHERE id=?')).args,['49','7']);
 }finally{mock.restore()}
});
test('course details return absent, leave, truancy and optional teaching notes, capped to 500',async()=>{
 const details=Array.from({length:501},(_,i)=>({
  school_date:to,student_no:String(i+1),full_name:'นักเรียน '+(i+1),
  roll_no:i+1,status:i===0?'truancy':'absent'
 }));
 const mock=rig({details,notes:true});
 try{
  const value=await Report.report({},staff,from,to,'49');
  assert.equal(value.read_only,true);
  assert.equal(value.items.length,500);
  assert.equal(value.limited,true);
  assert.equal(value.items[0].status,'truancy');
  assert.equal(value.teaching_logs.length,1);
  assert.equal(value.teaching_note_available,true);
  const q=mock.calls.find(x=>x.sql?.includes('FROM period_attendance p JOIN students s'));
  assert.deepEqual(q.args,[23,'49',from,to,0]);
  assert.match(q.sql,/ORDER BY p.school_date DESC,s.student_no,p.id LIMIT 501 OFFSET \?/);
  assert.match(q.sql,/student_enrollments e/);
  assert.match(q.sql,/b.is_void=0/);
  assert.equal(mock.calls.every(x=>x.kind==='notes-installed'||/^\s*SELECT/.test(x.sql)),true);
 }finally{mock.restore()}
});
test('optional note table missing returns empty notes rather than 500, without inventing attendance rows',async()=>{
 const mock=rig({details:[{school_date:to,student_no:'001',full_name:'ตัวอย่าง',status:'leave',roll_no:1}]});
 try{
  const value=await Report.report({},staff,from,to,'49');
  assert.equal(value.teaching_note_available,false);
  assert.deepEqual(value.teaching_logs,[]);
  assert.equal(value.limited,false);
  assert.equal(mock.calls.some(x=>x.sql?.includes('FROM period_teaching_notes')),false);
 }finally{mock.restore()}
});
test('reports reject student/guardian/admin roles, future and >185-day ranges before querying SQL',async()=>{
 const mock=rig();
 try{
  for(const role of ['student','guardian','admin']){
   await assert.rejects(()=>Report.report({}, {...staff,role},from,to),{status:403});
  }
  for(const dates of [
   ['2026-11-10','2026-11-01'],
   ['2026-01-01','2026-11-10'],
   ['2026-11-31',to],
   ['2027-01-01','2027-02-01'],
   ['2026-11-01','2027-11-01']
  ])await assert.rejects(()=>Report.report({},staff,...dates),{status:400});
  assert.equal(mock.calls.length,0);
 }finally{mock.restore()}
});
async function request(method,withCookie,params){
 const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'s'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'};
 const token='f'.repeat(64),out={};
 const req={url:env.RD_APP_MOUNT+'/api/legacy-preview/period-report?'+params,
  method,headers:withCookie?{cookie:'rd_session='+token}:{}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(body){out.body=JSON.parse(String(body||'{}'))}};
 await Server.handle(req,res,{cfg:Server.config(env),p:{getConnection:async()=>({release(){}})}});
 return out;
}
test('native authenticated HTTP route is readable, anonymous blocked and POST not accepted',async()=>{
 const mock=rig();
 try{
  const param='from='+from+'&to='+to;
  const ok=await request('GET',true,param);
  assert.equal(ok.status,200);
  assert.equal(ok.body.items[0].timetable_id,49);
  assert.equal(ok.headers['Cache-Control'],'no-store');
  const unauth=await request('GET',false,param);
  assert.equal(unauth.status,401);
  const post=await request('POST',true,param);
  assert.notEqual(post.status,200);
 }finally{mock.restore()}
});

test('older reports page forward without losing the student roster or returning phantom totals',async()=>{
 const page0=Array.from({length:501},(_,i)=>({school_date:to,student_no:'000'+i,full_name:'นักเรียน '+i,status:'absent',roll_no:i+1}));
 const page1=[{school_date:to,student_no:'000501',full_name:'นักเรียน ถัดไป',status:'leave',roll_no:502}];
 const r=rig({notes:true,overrides:{detailsByOffset:{0:page0,500:page1}}});
 try{
  const first=await Report.report({},staff,from,to,'49','1');
  assert.equal(first.items.length,500);
  assert.equal(first.page,1);assert.equal(first.page_size,500);
  assert.equal(first.has_more,true);
  assert.equal(first.teaching_logs.length,1);
  const second=await Report.report({},staff,from,to,'49','2');
  assert.equal(second.items.length,1);
  assert.equal(second.page,2);
  assert.equal(second.has_more,false);
  assert.equal(second.items[0].student_no,'000501');
  assert.equal(second.teaching_logs.length,0,'teaching notes fetched on first page only');
  const queries=r.calls.filter(x=>x.sql?.includes('FROM period_attendance p JOIN students s'));
  assert.deepEqual(queries.map(x=>x.args.at(-1)),[0,500]);
  assert.equal(r.calls.filter(x=>x.kind==='notes-installed').length,1);
  assert.ok(r.calls.every(x=>x.kind==='notes-installed'||/^\s*SELECT/.test(x.sql)));
 }finally{r.restore()}
});
test('page values are bounded before any student query or session lookup',async()=>{
 const r=rig();
 try{
  for(const page of ['0','-1','1.1','abc','101','999999','1 OR 1=1']){
   await assert.rejects(()=>Report.report({},staff,from,to,'49',page),
    {status:400,code:'invalid_report_page'});
  }
  assert.equal(r.calls.length,0);
 }finally{r.restore()}
});
test('archived lessons remain visible only when the original teacher has actual history',async()=>{
 const r=rig({archived:true});
 try{
  const summary=await Report.report({},staff,from,to);
  assert.equal(summary.items[0].timetable_id,49);
  const query=r.calls.find(x=>x.sql?.includes('COUNT(DISTINCT p.school_date)'));
  assert.match(query.sql,/t.active=1 OR EXISTS/);
  assert.deepEqual(query.args,[from,to,'7',from,to]);
  const detail=await Report.report({},staff,from,to,'49');
  assert.equal(detail.read_only,true);
  assert.ok(r.calls.some(x=>x.sql?.startsWith('SELECT 1 AS ok FROM period_attendance')));
 }finally{r.restore()}
 const unavailable=rig({archived:true,history:false});
 try{
  await assert.rejects(()=>Report.report({},staff,from,to,'49'),
   {status:404,code:'teacher_course_not_found'});
  assert.equal(unavailable.calls.filter(x=>x.kind==='rows').length,0);
 }finally{unavailable.restore()}
});
test('HTTP period report forwards bounded page after authentication and rejects wrong role',async()=>{
 const r=rig({details:[{school_date:to,student_no:'008',full_name:'คนที่แปด',status:'absent'}]});
 try{
  const res=await request('GET',true,'from='+from+'&to='+to+'&timetable_id=49&page=2');
  assert.equal(res.status,200);
  assert.equal(res.body.page,2);
  assert.equal(r.calls.find(x=>x.sql?.includes('FROM period_attendance p JOIN students s')).args.at(-1),500);
  const bad=await request('GET',true,'from='+from+'&to='+to+'&timetable_id=49&page=0');
  assert.equal(bad.status,400);
  assert.equal(bad.body.error,'invalid_report_page');
 }finally{r.restore()}
});
