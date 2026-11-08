'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../src/database.cjs');
const Students=require('../src/legacy-student-management.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:5,role:'teacher'};
function mock({exists=true,rows}={}){
 const previous={one:D.one,rows:D.rows},calls=[];
 D.one=async(db,sql,args=[])=>{
  calls.push({sql,args});
  assert.match(sql,/FROM students WHERE id=/);
  return exists?{id:12}:null;
 };
 D.rows=async(db,sql,args=[])=>{
  calls.push({sql,args});
  return rows||[
   {id:'24',classroom_id:'9',classroom_label:'ม.2/1',roll_no:'5',
    start_date:'2026-05-01',end_date:'2026-09-30'},
   {id:'25',classroom_id:'17',classroom_label:'ม.2/2',roll_no:'6',
    start_date:'2026-10-01',end_date:null}
  ];
 };
 return {calls,restore(){Object.assign(D,previous)}};
}
test('Admin student editor reads historical enrollments, not current classroom data',async()=>{
 const h=mock();
 try{
  const result=await Students.enrollments({},admin,'12');
  assert.equal(result.source,'student_enrollments');
  assert.equal(result.items.length,2);
  assert.equal(result.items[0].start_date,'2026-05-01');
  assert.equal(result.items[0].end_date,'2026-09-30');
  assert.equal(result.items[1].end_date,null);
  assert.equal(result.items[1].classroom_id,17);
  const query=h.calls.find(x=>x.sql.includes('FROM student_enrollments e'));
  assert.match(query.sql,/e.student_id=\?/);
  assert.match(query.sql,/DATE_FORMAT\(e.start_date/);
  assert.match(query.sql,/ORDER BY e.start_date DESC,e.id DESC LIMIT 2001/);
  assert.deepEqual(query.args,['12']);
  assert.equal(h.calls.filter(x=>/\bUPDATE\b|\bINSERT\b|\bDELETE\b/.test(x.sql)).length,0);
 }finally{h.restore()}
});
test('Other roles and invalid student IDs cannot inspect enrollment history',async()=>{
 const h=mock();
 try{
  await assert.rejects(()=>Students.enrollments({},teacher,'12'),{status:403});
  await assert.rejects(()=>Students.enrollments({},admin,'12 OR 1=1'),{status:400,code:'invalid_id'});
  assert.equal(h.calls.length,0);
 }finally{h.restore()}
});
test('Missing student or excessive enrollment history fails clearly without invented rows',async()=>{
 let h=mock({exists:false});
 try{await assert.rejects(()=>Students.enrollments({},admin,'12'),{status:404,code:'student_not_found'})}
 finally{h.restore()}
 h=mock({rows:Array.from({length:2001},(_,i)=>({id:i+1,student_id:12}))});
 try{await assert.rejects(()=>Students.enrollments({},admin,'12'),{status:413,code:'student_enrollment_history_too_large'})}
 finally{h.restore()}
});
test('Admin transfer plans and enrollment history use independent authenticated MariaDB bridges',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),method:options.method});
  return new Response(JSON.stringify(String(url).endsWith('/api/me')?{account:{id:1,role:'admin'},csrf:'a'.repeat(64)}:{items:[{classroom_label:'ม.2/1'}]}),{
   headers:{'Content-Type':'application/json'}
  });
 }};
 vm.runInNewContext(source,{window,document:{
  currentScript:{src:'https://example.edu'+prefix+'compat-preview.js'}},
  location:{href:'https://example.edu'+prefix,origin:'https://example.edu'},
  URL,Headers,Response,console});
 const history=await window.fetch(prefix+'api/admin/enrollments?student_id=12');
 assert.equal(history.status,200);
 assert.deepEqual(JSON.parse(await history.text()),{items:[{classroom_label:'ม.2/1'}]});
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/legacy-preview/admin/enrollments?student_id=12'
 ]);
 calls.length=0;
 const plans=await window.fetch(prefix+'api/admin/transfer-plans?student_id=12');
 assert.equal(plans.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/me',prefix+'api/legacy-preview/admin/transfer-plans?student_id=12']);
 calls.length=0;
 const invalid=await window.fetch(prefix+'api/admin/transfer-plans/5/execute',
  {method:'POST',body:'{}'});
 assert.equal(invalid.status,400);
 assert.deepEqual(calls.map(x=>x.url),[prefix+'api/me']);
 calls.length=0;
 const approved=await window.fetch(prefix+'api/admin/transfer-plans/5/execute',
  {method:'POST',body:JSON.stringify({roll_no:19})});
 assert.equal(approved.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/me',prefix+'api/legacy-preview/admin/transfer-plans/5/execute']);
});
test('Student editor still loads history when transfer-plan service rejects request',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const rendered=Live.cleanLiveUi('app.js',original);
 assert.match(rendered,/RD_STUDENT_HISTORY_FALLBACK_V56/);
 assert.match(rendered,/admin\/enrollments\?student_id/);
 assert.match(rendered,/plans\.unavailable===true/);
 assert.match(rendered,/plansUnavailable\?'hidden'/);
 assert.match(rendered,/ระบบแผนย้ายห้องยังไม่พร้อมใช้งาน/);
 assert.ok(!original.includes('RD_STUDENT_HISTORY_FALLBACK_V56'));
 assert.equal(Live.cleanLiveUi('app.js',rendered),rendered);
 assert.doesNotThrow(()=>new Function(rendered.replace(/^import .*;\s*$/gm,'')));
});
