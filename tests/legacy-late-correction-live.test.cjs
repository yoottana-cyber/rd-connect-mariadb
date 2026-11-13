'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Late=require('../src/legacy-late-qr-live.cjs');
const D=require('../src/database.cjs'),S=require('../src/service.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},teacher={id:3,role:'teacher'},
 student={id:4,role:'student'};
function mock(options={}){
 const before={tx:D.tx,one:D.one,rows:D.rows,log:D.log,notifyStudent:S.notifyStudent};
 const calls=[],db={async execute(sql,args){
  calls.push({sql,args});
  if(sql.startsWith('SELECT id,points_applied FROM behavior_incidents')){
   return [(options.incidents||[]).map(v=>({
    id:v.id,points_applied:options.ledger?.find(x=>x.id===v.id)?.points_applied??10
   }))];
  }
  if(sql.startsWith('SELECT student_id,score_type,points FROM score_entries')){
   const v=options.ledger?.find(x=>String(x.id)===String(args[0]));
   return [[{student_id:v?.wrong_student?999:55,
    score_type:v?.wrong_type?'merit':'conduct',points:v?.points??10}]];
  }
  if(sql.startsWith('SELECT score_type,points FROM score_entries')){
   return [(options.totals||[{score_type:'conduct',points:25},
    {score_type:'adjustment',points:5}]).map(x=>({score_type:x.score_type,points:x.points}))];
  }
  return [{affectedRows:options.affectedRows??1}];
 }};
 D.tx=async(_pool,fn)=>fn(db);
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM late_records WHERE id=')){
   if(options.lateMissing)return null;
   return {id:12,student_id:55,school_date:'2026-11-07',
    state:options.lateState||'approved'};
  }
  if(sql==='SELECT id FROM students WHERE id=? FOR UPDATE')
   return options.studentMissing?null:{id:55};
  if(sql.includes('FROM daily_attendance WHERE student_id=')){
   if(options.dailyMissing)return null;
   return {id:91,status:options.dailyStatus||'late',recorded_by:options.actor??4};
  }
  if(sql.includes('FROM student_account_links WHERE student_id=')){
   if(options.unlinked)return null;
   return {account_id:4};
  }
  throw Error('unexpected one '+sql);
 };
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM behavior_incidents WHERE'))return options.incidents||[];
  if(sql.includes("score_type IN ('conduct','adjustment')"))
   return options.totals||[{score_type:'conduct',points:25},{score_type:'adjustment',points:5}];
  if(sql.includes('JOIN behavior_incidents b ON'))return [{points:options.truancyPoints||10}];
  throw Error('unexpected rows '+sql);
 };
 D.log=async(_db,actor,action,entity,id)=>calls.push({audit:{actor,action,entity,id}});
 S.notifyStudent=async(_db,studentId,key,title,body)=>calls.push({notice:{studentId,key,title,body}});
 return {calls,restore(){
  Object.assign(D,{tx:before.tx,one:before.one,rows:before.rows,log:before.log});
  S.notifyStudent=before.notifyStudent;
 }};
}
test('admin correction requires explicit status/reason and is transactional, not deletion',async()=>{
 const m=mock();
 try{
  const result=await Late.correct({},admin,12,{status:'present',reason:'wrong_scan'});
  assert.deepEqual(result,{ok:true,id:12,school_date:'2026-11-07',status:'present',late_state:'cancelled'});
  assert.ok(m.calls.some(x=>x.sql?.includes('FROM late_records WHERE id=? FOR UPDATE')));
  const studentLock=m.calls.findIndex(x=>x.sql==='SELECT id FROM students WHERE id=? FOR UPDATE');
  const qrLock=m.calls.findIndex(x=>x.sql?.includes('FROM late_records WHERE id=? FOR UPDATE'));
  assert.ok(studentLock>=0&&qrLock>studentLock,'lock pupil before QR row');
  assert.ok(m.calls.some(x=>x.sql?.includes('FROM daily_attendance WHERE student_id=? AND school_date=? FOR UPDATE')));
  assert.ok(m.calls.some(x=>x.sql?.includes('SET status=?,recorded_by=?')));
  assert.ok(m.calls.some(x=>x.sql?.includes("SET state='cancelled'")));
  assert.equal(m.calls.some(x=>/\bDELETE\b/i.test(x.sql||'')),false);
  assert.ok(m.calls.some(x=>x.audit?.action==='late_qr_corrected_present_wrong_scan'&&x.audit.actor===1));
  assert.ok(m.calls.some(x=>x.notice?.key==='attendance_daily'));
 }finally{m.restore()}
});
test('teacher/student and invalid or unspecified changes are rejected before transaction',async()=>{
 const old=D.tx;let transactions=0;
 D.tx=async()=>{transactions++;throw Error('unexpected transaction')};
 try{
  await assert.rejects(()=>Late.correct({},teacher,12,{status:'present',reason:'wrong_scan'}),{status:403});
  await assert.rejects(()=>Late.correct({},student,12,{status:'present',reason:'wrong_scan'}),{status:403});
  for(const body of [{},{status:'present'}, {status:'late',reason:'wrong_scan'},
   {status:'present',reason:'x'},{status:'present',reason:'wrong_scan',other:1}]){
   await assert.rejects(()=>Late.correct({},admin,12,body),{status:400,code:'invalid_late_correction'});
  }
  assert.equal(transactions,0);
 }finally{D.tx=old}
});
test('does not overwrite teacher-edited daily state or re-cancel a cancelled QR',async()=>{
 for(const opts of [{dailyStatus:'present'},{actor:3},{dailyMissing:true},{unlinked:true},{lateState:'cancelled'}]){
  const m=mock(opts);
  try{
   await assert.rejects(()=>Late.correct({},admin,12,{status:'leave',reason:'school_review'}));
   assert.equal(m.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
   assert.equal(m.calls.some(x=>x.audit),false);
  }finally{m.restore()}
 }
});
test('changing QR late to absent voids truancy and associated scores with audit',async()=>{
 const m=mock({incidents:[{id:71},{id:72}],truancyPoints:10});
 try{
  const result=await Late.correct({},admin,12,{status:'absent',reason:'incorrect_status'});
  assert.equal(result.status,'absent');
  assert.equal(m.calls.filter(x=>x.sql?.startsWith('UPDATE behavior_incidents')).length,2);
  assert.equal(m.calls.filter(x=>x.sql?.startsWith('UPDATE score_entries')).length,2);
  assert.equal(m.calls.filter(x=>x.audit?.action==='daily_absent_truancy_reversed').length,2);
 }finally{m.restore()}
});
test('absence correction fails before mutations if conduct balance would be negative',async()=>{
 const m=mock({incidents:[{id:71}],truancyPoints:10,
  totals:[{score_type:'conduct',points:12},{score_type:'adjustment',points:8}]});
 try{
  await assert.rejects(()=>Late.correct({},admin,12,{status:'absent',reason:'wrong_scan'}),
   {status:409,code:'late_correction_score_conflict'});
  assert.equal(m.calls.filter(x=>x.sql?.startsWith('UPDATE')).length,0);
  assert.equal(m.calls.some(x=>x.notice),false);
 }finally{m.restore()}
});
test('QR queue offers correction only to admin with unchanged QR-created daily status',async()=>{
 const old=D.rows;
 D.rows=async()=>[
  {auto_id:12,student_id:55,student_no:'01111',full_name:'คนที่หนึ่ง',
   roll_no:1,classroom_label:'ม.3/1',arrived_at:'08:10',
   daily_status:'late',daily_actor:4,student_account_id:4},
  {auto_id:13,student_id:56,student_no:'01112',full_name:'คนที่สอง',
   roll_no:2,classroom_label:'ม.3/1',arrived_at:'08:11',
   daily_status:'present',daily_actor:7,student_account_id:5}
 ];
 try{
  const a=await Late.queue({},admin,'2026-11-07');
  assert.deepEqual(a.items.map(x=>x.can_delete),[true,false]);
  const t=await Late.queue({},teacher,'2026-11-07');
  assert.deepEqual(t.items.map(x=>x.can_delete),[false,false]);
 }finally{D.rows=old}
});
test('served duty page has direct delete without mandatory daily correction inputs',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/late-gate.js'),'utf8');
 const rendered=Live.cleanLiveUi('late-gate.js',source);
 assert.match(rendered,/RD_LATE_QR_DIRECT_DELETE_V2/);
 assert.match(rendered,/data-qr-delete/);
 assert.doesNotMatch(rendered,/data-qr-correct-status/);
 assert.doesNotMatch(rendered,/กรุณาเลือกสถานะเช็กชื่อที่ถูกต้องและเหตุผลก่อนแก้ไข/);
 assert.match(rendered,/body:\{\}/);
 assert.match(rendered,/สถานะรายวันเป็นยังไม่เช็กชื่อ/);
 assert.equal(Live.cleanLiveUi('late-gate.js',rendered),rendered);
 assert.match(source,/🗑️ ลบรายการมาสาย/);
 assert.doesNotThrow(()=>new Function(rendered.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
test('original QR correction URL validates body and sends admin CSRF only',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',csrf='a'.repeat(64),calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const value=String(url).endsWith('/api/me')?
   {account:{id:1,role:'admin'},csrf}:{ok:true,status:'present'};
  return new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(src,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+prefix},
  URL,Headers,Response,console});
 const res=await window.fetch(prefix+'api/late/qr/auto-12/delete',{
  method:'POST',body:JSON.stringify({status:'present',reason:'wrong_scan'}),
  headers:{Authorization:'Bearer must-not-forward'}});
 assert.equal(res.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  prefix+'api/me',prefix+'api/legacy-preview/late/qr/auto-12/correct']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 assert.equal(calls[1].options.credentials,'same-origin');
 const bad=await window.fetch(prefix+'api/late/qr/auto-12/delete',{method:'POST',body:'{}'});
 assert.equal(bad.status,200);
 assert.equal(calls.length,4);
 assert.equal(calls[2].url,prefix+'api/me');
 assert.equal(calls[3].url,prefix+'api/legacy-preview/late/qr/auto-12/cancel');
 assert.equal(calls[3].options.headers.get('X-RD-CSRF'),csrf);
});

test('QR correction refuses malformed incident ledger without mutating attendance or scores',async()=>{
 for(const ledger of [
  [{id:71,points_applied:10,points:9,wrong_type:0,wrong_student:0}],
  [{id:71,points_applied:10,points:10,wrong_type:1,wrong_student:0}],
  [{id:71,points_applied:10,points:10,wrong_type:0,wrong_student:1}]
 ]){
  const m=mock({incidents:[{id:71}],ledger});
  try{
   await assert.rejects(()=>Late.correct({},admin,12,{status:'absent',reason:'school_review'}),
    {status:409,code:'late_correction_score_conflict'});
   assert.equal(m.calls.some(x=>x.sql?.startsWith('UPDATE')),false);
   assert.equal(m.calls.some(x=>x.notice),false);
  }finally{m.restore()}
 }
});
