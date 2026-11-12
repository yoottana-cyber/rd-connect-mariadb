'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/database.cjs'),C=require('../src/core.cjs');
const Drill=require('../src/rd-care-integrity-details-live.cjs');
const Server=require('../src/server.cjs');
const admin={id:1,role:'admin'};
function fixture(values=[]){
 const old=D.rows,calls=[];
 D.rows=async(db,sql,args=[])=>{
  calls.push({sql,args});return values;
 };
 return {calls,restore(){D.rows=old}};
}
test('all bounded drilldowns are read-only and match the corresponding aggregate predicate',async()=>{
 for(const kind of Object.keys(Drill.DEFINITIONS)){
  const f=fixture([{record_id:43,school_date:'2026-11-12',
   classroom_label:'ม.2/3',issue:'period_missing'}]);
  try{
   const result=await Drill.details({},admin,kind);
   assert.equal(result.read_only,true);
   assert.equal(result.scope,'admin_only');
   assert.equal(result.kind,kind);
   assert.equal(result.items.length,1);
   assert.equal(result.items[0].reference_id,'43');
   assert.equal(result.items[0].date,'2026-11-12');
   assert.equal(result.items[0].classroom,'ม.2/3');
   assert.equal(f.calls.length,1);
   assert.match(f.calls[0].sql,/^\s*SELECT/i);
   assert.match(f.calls[0].sql,/LIMIT 51$/);
   assert.doesNotMatch(f.calls[0].sql,/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|REPLACE)\b/i);
   assert.deepEqual(f.calls[0].args,[]);
  }finally{f.restore()}
 }
 assert.match(Drill.DEFINITIONS.truancy.sql,/b.source='truancy' AND b.is_void=0/);
 assert.match(Drill.DEFINITIONS.truancy.sql,/p.status<>'absent'/);
 assert.match(Drill.DEFINITIONS.truancy.sql,/d.status='absent'/);
 assert.match(Drill.DEFINITIONS.ledger_orphans.sql,/e.incident_id IS NULL OR b.id IS NULL OR b.is_void<>0 OR b.student_id<>e.student_id/);
 assert.match(Drill.DEFINITIONS.ledger_mismatch.sql,/WHERE b.is_void=0/);
 assert.match(Drill.DEFINITIONS.late.sql,/l.state='approved'/);
 assert.match(Drill.DEFINITIONS.adjustment.sql,/HAVING SUM\(CASE WHEN score_type='adjustment'/);
});
test('role must be Admin before first SQL and unknown or malicious category cannot reach database',async()=>{
 const f=fixture();
 try{
  for(const role of ['teacher','affairs','student','guardian']){
   await assert.rejects(()=>Drill.details({},{id:99,role},'truancy'),{status:403});
  }
  for(const invalid of [null,undefined,'','TRUANCY','truancy; DROP TABLE students','__proto__',{},7]){
   await assert.rejects(()=>Drill.details({},admin,invalid),{status:400,code:'invalid_integrity_kind'});
  }
  assert.equal(f.calls.length,0);
 }finally{f.restore()}
});
test('drilldown is limited to 50 records, declares more and contains no names or student credentials',async()=>{
 const rows=Array.from({length:51},(_,n)=>({
  record_id:n+1,school_date:new Date('2026-11-12T00:00:00Z'),
  classroom_label:n===0?'<script>alert(1)</script>':'ม.1/1',issue:'incident_score_mismatch',
  student_no:'PRIVATE_STUDENT_NO',full_name:'PRIVATE_STUDENT_NAME',reason:'PRIVATE_REASON',
  account_id:666,username:'PRIVATE_USER'
 }));
 const f=fixture(rows);
 try{
  const output=await Drill.details({},admin,'ledger_mismatch');
  assert.equal(output.items.length,50);
  assert.equal(output.more,true);
  assert.equal(output.limit,50);
  assert.equal(output.items[0].date,'2026-11-12');
  assert.equal(output.items[0].classroom,'<script>alert(1)</script>');
  assert.equal(output.items[49].reference_id,'50');
  assert.doesNotMatch(JSON.stringify(output),/PRIVATE_|student_no|full_name|username|account_id|reason/);
  assert.equal(f.calls.length,1);
 }finally{f.restore()}
});
test('invalid database id returns unavailable and never fabricates a partial report',async()=>{
 for(const bad of [null,0,-1,'NaN','1 OR 1=1',Number.MAX_SAFE_INTEGER+1]){
  const f=fixture([{record_id:bad,issue:'period_missing',school_date:null,classroom_label:null}]);
  try{await assert.rejects(()=>Drill.details({},admin,'truancy'),
   {status:503,code:'integrity_details_unavailable'});}
  finally{f.restore()}
 }
});
const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_DB_NAME:'ratsadaa_rebuild_lab',
 RD_APP_SECRET:'x'.repeat(64),RD_OPERATION_MODE:'live',
 RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
async function request(role,kind,{cookie=true,method='GET'}={}){
 const orig={one:D.one,rows:D.rows},calls=[];
 D.one=async(db,sql)=>{
  calls.push(sql);
  if(!/FROM sessions s JOIN accounts a/.test(sql))throw Error('unexpected_sql_read');
  return {id:1,role,username:'TEST',display_name:'TEST',csrf_hash:C.sha('f'.repeat(64))};
 };
 D.rows=async(db,sql)=>{calls.push(sql);return [{
  record_id:18,school_date:'2026-11-12',classroom_label:'ม.1/1',issue:'daily_missing'}]};
 const output={};
 const req={method,url:env.RD_APP_MOUNT+'/api/admin/rd-care/integrity-details?kind='+encodeURIComponent(kind),
  headers:cookie?{cookie:'rd_session='+'f'.repeat(64)}:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers},
  end(text){output.body=JSON.parse(String(text||'{}'))},setHeader(){}};
 try{
  await Server.handle(req,res,{cfg:Server.config(env),
   p:{getConnection:async()=>({release(){}})}});
  return {output,calls};
 }finally{Object.assign(D,orig)}
}
test('HTTP read-only detail endpoint denies unauthenticated and non-Admin users',async()=>{
 const anonymous=await request('admin','truancy',{cookie:false});
 assert.equal(anonymous.output.status,401);
 assert.equal(anonymous.calls.length,0);
 for(const role of ['teacher','affairs','student','guardian']){
  const denied=await request(role,'truancy');
  assert.equal(denied.output.status,403);
  assert.equal(denied.calls.length,1,'only session may be queried');
 }
 const bad=await request('admin','does-not-exist');
 assert.equal(bad.output.status,400);
 assert.equal(bad.calls.length,1);
 const noWrite=await request('admin','late',{method:'POST'});
 assert.notEqual(noWrite.output.status,200);
 assert.equal(noWrite.calls.some(x=>/FROM late_records/.test(x)),false);
});
test('Admin GET endpoint returns no-store bounded list without personal identifiers',async()=>{
 const accepted=await request('admin','late');
 assert.equal(accepted.output.status,200);
 assert.equal(accepted.output.headers['Cache-Control'],'no-store');
 assert.equal(accepted.output.body.report,'RD_CARE_INTEGRITY_DETAILS_READ_ONLY_V1');
 assert.equal(accepted.output.body.read_only,true);
 assert.equal(accepted.output.body.items[0].reference_id,'18');
 assert.doesNotMatch(JSON.stringify(accepted.output.body),/full_name|student_no|username|password|reason/);
 assert.equal(accepted.calls.length,2,'session plus read-only query');
});
