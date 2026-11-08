'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../src/database.cjs');
const Target=require('../src/legacy-notification-target-live.cjs');
const teacher={id:9,role:'teacher'},affairs={id:3,role:'affairs'},
 admin={id:1,role:'admin'},guardian={id:11,role:'guardian'},
 student={id:12,role:'student'};
function stub(result){
 const before=D.one,calls=[];
 D.one=async(_db,sql,args)=>{calls.push({sql,args});return result};
 return {calls,restore(){D.one=before}};
}
test('staff late targets enforce adviser assignment while affairs duty team can view schoolwide',async()=>{
 const m=stub({id:23,student_id:4,classroom_id:2,school_date:'2026-11-07'});
 try{
  const a=await Target.staffTarget({},teacher,'late',23);
  assert.equal(a.kind,'late');assert.equal(a.student_id,4);
  assert.match(m.calls[0].sql,/l.state='approved'/);
  assert.match(m.calls[0].sql,/classroom_advisors ca/);
  assert.deepEqual(m.calls[0].args,['23','9']);
  await Target.staffTarget({},affairs,'late',23);
  assert.doesNotMatch(m.calls[1].sql,/classroom_advisors ca/);
  assert.deepEqual(m.calls[1].args,['23']);
 }finally{m.restore()}
});
test('portal guardian/student targets require a linked student row and role',async()=>{
 const m=stub({id:23,student_id:4,classroom_id:2,school_date:'2026-11-07'});
 try{
  await Target.portalTarget({},guardian,'truancy',23);
  await Target.portalTarget({},student,'late',23);
  assert.match(m.calls[0].sql,/guardian_student_links gl/);
  assert.deepEqual(m.calls[0].args,['23','11']);
  assert.match(m.calls[1].sql,/student_account_links sl/);
  assert.deepEqual(m.calls[1].args,['23','12']);
  await assert.rejects(()=>Target.portalTarget({},teacher,'late',23),{status:403});
  await assert.rejects(()=>Target.portalTarget({},guardian,'attendance_review',23),{status:400,code:'invalid_push_target'});
  assert.equal(m.calls.length,2);
 }finally{m.restore()}
});
test('truant target excludes voided incidents; adviser review targets exclude resolved records',async()=>{
 const m=stub({id:7,student_id:4,classroom_id:2,school_date:'2026-11-07'});
 try{
  await Target.staffTarget({},teacher,'truancy',7);
  await Target.staffTarget({},admin,'attendance_review',7);
  assert.match(m.calls[0].sql,/b.source='truancy' AND b.is_void=0/);
  assert.match(m.calls[0].sql,/classroom_advisors ca/);
  assert.match(m.calls[1].sql,/advisor_review_confirmed/);
  assert.match(m.calls[1].sql,/advisor_review_resolved/);
  assert.match(m.calls[1].sql,/d.status<>'absent'/);
  assert.doesNotMatch(m.calls[1].sql,/classroom_advisors ca/);
 }finally{m.restore()}
});
test('unknown or no-longer-owned targets return explicit denial without invented data',async()=>{
 const m=stub(null);
 try{
  await assert.rejects(()=>Target.staffTarget({},teacher,'late',23),{status:404,code:'push_target_not_found'});
  await assert.rejects(()=>Target.portalTarget({},guardian,'truancy',23),{status:404,code:'push_target_not_found'});
  await assert.rejects(()=>Target.staffTarget({},teacher,'fake',23),{status:400,code:'invalid_push_target'});
  assert.equal(m.calls.length,2);
 }finally{m.restore()}
});
test('late, truancy and adviser review deep links keep the classroom on event date after transfer',async()=>{
 const m=stub({id:31,student_id:4,classroom_id:10,classroom_label:'ม.1/1',school_date:'2026-11-02'});
 try{
  for(const kind of ['late','truancy','attendance_review']){
   const result=await Target.staffTarget({},teacher,kind,31);
   assert.equal(result.classroom_id,10);
   const query=m.calls.at(-1).sql;
   assert.match(query,/JOIN student_enrollments e ON e.student_id=/);
   assert.match(query,/JOIN classrooms c ON c.id=e.classroom_id/);
   assert.match(query,/EXISTS \(SELECT 1 FROM classroom_advisors ca WHERE ca.classroom_id=c.id AND ca.teacher_id=\?\)/);
   assert.doesNotMatch(query,/JOIN classrooms c ON c.id=s.classroom_id/);
   if(kind==='late'){
    assert.match(query,/e.start_date<=l.school_date/);
    assert.match(query,/e.end_date>l.school_date/);
   }else{
    const ref=kind==='truancy'?'b':'p';
    assert.match(query,/e.classroom_id=t.classroom_id/);
    assert.ok(query.includes('e.start_date<='+ref+'.school_date'));
    assert.ok(query.includes('e.end_date>'+ref+'.school_date'));
   }
  }
  for(const kind of ['late','truancy']){
   await Target.portalTarget({},guardian,kind,31);
   const sql=m.calls.at(-1).sql;
   assert.match(sql,/guardian_student_links gl/);
   assert.match(sql,/JOIN student_enrollments e/);
  }
  assert.deepEqual(m.calls.map(x=>x.args),[
   ['31','9'],['31','9'],['31','9'],['31','11'],['31','11']
  ]);
 }finally{m.restore()}
});
test('legacy push deep-link URLs forward via cookie-authenticated API bridge',async()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  return new Response(JSON.stringify({ok:true,id:7,kind:'late'}),
   {headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(code,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 for(const route of ['push/target','portal/push/target','portal/student-push/target']){
  const res=await window.fetch(base+'api/'+route+'?kind=late&id=7',
   {headers:{Authorization:'Bearer obsolete'}});
  assert.equal(res.status,200);
 }
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/legacy-preview/push/target?kind=late&id=7',
  base+'api/legacy-preview/portal/push/target?kind=late&id=7',
  base+'api/legacy-preview/portal/student-push/target?kind=late&id=7']);
 assert.ok(calls.every(x=>x.options.credentials==='same-origin'&&
  x.options.headers.has('Authorization')===false));
});
