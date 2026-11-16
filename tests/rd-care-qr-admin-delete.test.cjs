'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Late=require('../src/legacy-late-qr-live.cjs');
const D=require('../src/database.cjs'),S=require('../src/service.cjs');
const Live=require('../src/legacy-live-ui.cjs');
function fixture(options={}){
 const old={tx:D.tx,one:D.one,rows:D.rows,log:D.log,notifyStudent:S.notifyStudent};
 const calls=[],db={
  async execute(sql,args){
   calls.push({sql,args});return [{affectedRows:options.affectedRows??1}];
  }
 };
 D.tx=async(_pool,fn)=>fn(db);
 D.one=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql==='SELECT student_id FROM late_records WHERE id=?')
   return options.lateMissing?null:{student_id:55};
  if(sql.includes('SELECT id FROM students WHERE id=? FOR UPDATE'))
   return {id:55};
  if(sql.includes("FROM late_records WHERE id=? FOR UPDATE"))
   return {id:12,student_id:55,school_date:'2026-11-07',state:options.state||'approved'};
  if(sql.includes('FROM daily_attendance WHERE student_id=?'))
   return options.dailyMissing?null:{id:91,status:options.status||'late',recorded_by:options.actor??4};
  if(sql.includes('FROM student_account_links WHERE student_id=?'))
   return options.unlinked?null:{account_id:4};
  throw Error('unexpected SQL '+sql);
 };
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});
  if(sql.includes("FROM behavior_incidents WHERE"))return options.incidents||[];
  throw Error('unexpected rows '+sql);
 };
 D.log=async(_db,actor,action,entity,id)=>{calls.push({audit:{actor,action,entity,id}})};
 S.notifyStudent=async(_db,studentId,type,title,message)=>{
  calls.push({notification:{studentId,type,title,message}});
 };
 return {calls,restore(){
  Object.assign(D,{tx:old.tx,one:old.one,rows:old.rows,log:old.log});
  S.notifyStudent=old.notifyStudent;
 }};
}
const admin={id:1,role:'admin'};
test('admin deletes only QR-owned late daily row, retains cancelled record and audit',async()=>{
 const f=fixture();
 try{
  const result=await Late.cancel({},admin,12,{});
  assert.deepEqual(result,{ok:true,id:12,school_date:'2026-11-07',
   late_state:'cancelled',daily_status:'unmarked'});
  const student=f.calls.findIndex(x=>x.sql==='SELECT id FROM students WHERE id=? FOR UPDATE');
  const late=f.calls.findIndex(x=>x.sql?.includes('FROM late_records WHERE id=? FOR UPDATE'));
  assert.ok(student>=0&&late>student,'student lock precedes QR record lock');
  assert.ok(f.calls.some(x=>x.sql?.startsWith('DELETE FROM daily_attendance WHERE id=?')&&
   x.args.join(',')==='91,55,2026-11-07,4'));
  assert.ok(f.calls.some(x=>x.sql?.includes("UPDATE late_records SET state='cancelled'")));
  assert.equal(f.calls.filter(x=>x.audit).length,2);
  assert.ok(f.calls.some(x=>x.audit?.action==='late_qr_cancelled_admin_school_review'),
   'cancellation records the authorised role and default school-review reason');
  assert.ok(f.calls.some(x=>x.audit?.action==='daily_qr_late_unmarked'));
  assert.ok(f.calls.some(x=>x.notification?.type==='attendance_daily'));
  assert.equal(f.calls.some(x=>x.sql?.startsWith('UPDATE daily_attendance SET status=')),false);
 }finally{f.restore()}
});
test('cancel rejects non-admin and unexpected body before opening transaction',async()=>{
 const old=D.tx;let count=0;
 D.tx=async()=>{count++;throw Error('unauthorized transaction')};
 try{
  await assert.rejects(Late.cancel({}, {id:5,role:'teacher'},12,{}),{status:403});
  await assert.rejects(Late.cancel({}, {id:6,role:'student'},12,{}),{status:403});
  for(const bad of [null,[],{status:'present'},{reason:'invalid_reason'},
   {reason:''},{reason:'wrong_scan',status:'present'},'{}'])
   await assert.rejects(Late.cancel({},admin,12,bad),{status:400,code:'invalid_late_cancel'});
  assert.equal(count,0);
 }finally{D.tx=old}
});
test('affairs may cancel with approved reason, while teacher is still denied',async()=>{
 const f=fixture();
 try{
  const result=await Late.cancel({},{id:2,role:'affairs'},12,{reason:'wrong_scan'});
  assert.equal(result.late_state,'cancelled');
  assert.ok(f.calls.some(x=>x.audit?.action==='late_qr_cancelled_affairs_wrong_scan'));
  assert.ok(f.calls.some(x=>x.sql?.startsWith('DELETE FROM daily_attendance WHERE id=?')));
 }finally{f.restore()}
});

test('cancel is refused when teacher edited attendance or incident ledger is active',async()=>{
 for(const options of [
  {status:'present'},{actor:3},{dailyMissing:true},{unlinked:true},
  {state:'cancelled'},{incidents:[{id:9}]},{lateMissing:true}
 ]){
  const f=fixture(options);
  try{
   await assert.rejects(Late.cancel({},admin,12,{}));
   assert.equal(f.calls.some(x=>x.sql?.startsWith('DELETE FROM daily_attendance')),false);
   assert.equal(f.calls.some(x=>x.audit),false);
  }finally{f.restore()}
 }
});
test('served QR list removes the correction form and binds its visible delete button directly',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/late-gate.js'),'utf8');
 const served=Live.cleanLiveUi('late-gate.js',original);
 assert.match(served,/RD_LATE_QR_DIRECT_DELETE_V2/);
 assert.match(served,/data-qr-delete/);
 assert.match(served,/\/api\/late\/qr\/auto-'\+id\+'\/delete/);
 assert.match(served,/body:\{\}/);
 assert.doesNotMatch(served,/data-qr-correct-status/);
 assert.doesNotMatch(served,/data-qr-correct-reason/);
 assert.doesNotMatch(served,/กรุณาเลือกสถานะเช็กชื่อที่ถูกต้องและเหตุผลก่อนแก้ไข/);
 assert.match(served,/“ยังไม่เช็กชื่อ”/);
 assert.equal(Live.cleanLiveUi('late-gate.js',served),served);
 assert.doesNotMatch(original,/RD_LATE_QR_DIRECT_DELETE_V2/);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 const app=Live.cleanLiveUi('app.js',fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8'));
 assert.match(app,/late-gate\.js\?rd_late_delete=20261113_v2/);
 const worker=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/sw.js'),'utf8');
 assert.match(worker,/rd-care-shell-v131/);
});
test('admin QR cancel bridge requires session CSRF and rejects bearer injection',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='f'.repeat(64),calls=[];
 const make=role=>{
  const window={fetch:async(url,options={})=>{
   calls.push({url:String(url),options});
   const data=String(url).endsWith('/api/me')?
    {account:{id:1,role},csrf}:{ok:true};
   return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
  }};
  vm.runInNewContext(source,{window,
   document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
   location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
   URL,Headers,Response,console});
  return window.fetch;
 };
 const adminFetch=make('admin');
 const result=await adminFetch(base+'api/late/qr/auto-12/cancel',{
  method:'POST',body:'{}',headers:{Authorization:'Bearer forged'}
 });
 assert.equal(result.status,200);
 assert.deepEqual(calls.map(x=>x.url),[base+'api/me',
  base+'api/legacy-preview/late/qr/auto-12/cancel']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 assert.equal((await adminFetch(base+'api/late/qr/auto-12/cancel',
  {method:'POST',body:'{"status":"present"}'})).status,400);
 assert.equal(calls.length,2);
 const fetchTeacher=make('teacher');
 assert.equal((await fetchTeacher(base+'api/late/qr/auto-12/cancel',
  {method:'POST',body:'{}'})).status,403);
 assert.equal(calls.at(-1).url,base+'api/me');
});
test('cancel endpoint remains guarded by live write, server auth and CSRF',()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(code,/const qrCancel=uri\.pathname\.match/);
 assert.match(code,/S\.deny\(\['admin','affairs'\],u\);\s+return LegacyLate\.cancel/);
 assert.match(code,/const qrCancel=uri\.pathname\.match\(\/\^/);
 assert.match(code,/!writeEnabled\(cfg,'daily'\)/);
 assert.match(code,/if\(req\.method==='POST'\)csrf\(req,u\)/);
});


test('original button /delete with empty payload now delegates to admin /cancel with same CSRF',async()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='9'.repeat(64),calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const data=String(url).endsWith('/api/me')?
   {account:{id:1,role:'admin'},csrf}:{ok:true};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(script,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const deleted=await window.fetch(base+'api/late/qr/auto-12/delete',{
  method:'POST',body:'{}'
 });
 assert.equal(deleted.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',base+'api/legacy-preview/late/qr/auto-12/cancel'
 ]);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 const corrected=await window.fetch(base+'api/late/qr/auto-12/delete',{
  method:'POST',body:JSON.stringify({status:'present',reason:'wrong_scan'})
 });
 assert.equal(corrected.status,200);
 assert.equal(calls.at(-1).url,base+'api/legacy-preview/late/qr/auto-12/correct');
 const invalid=await window.fetch(base+'api/late/qr/auto-12/delete',{
  method:'POST',body:'{"status":"late"}'
 });
 assert.equal(invalid.status,400);
 assert.equal(calls.length,4);
});
test('actual served staff JS contains no mandatory correction form, not just standalone adapter',async()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_APP_SECRET:'x'.repeat(64),RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_OPERATION_MODE:'live'});
 async function readAsset(asset){
  return new Promise((resolve,reject)=>{
   const req={method:'GET',url:'/web/rd-connect-rebuild-lab/'+asset,headers:{}};
   const res={writeHead(status,headers){this.status=status;this.headers=headers},
    end(bytes){resolve({status:this.status,body:String(bytes||''),headers:this.headers})}};
   Server.handle(req,res,{cfg,p:{getConnection(){throw Error('read-only asset should not use database')}}}).catch(reject);
  });
 }
 const duty=await readAsset('late-gate.js?rd_late_delete=20261113_v2');
 const app=await readAsset('app.js');
 assert.equal(duty.status,200);
 assert.equal(app.status,200);
 assert.match(duty.body,/RD_LATE_QR_DIRECT_DELETE_V2/);
 assert.match(duty.body,/data-qr-delete/);
 assert.doesNotMatch(duty.body,/data-qr-correct-status/);
 assert.doesNotMatch(duty.body,/กรุณาเลือกสถานะเช็กชื่อที่ถูกต้องและเหตุผลก่อนแก้ไข/);
 assert.match(app.body,/late-gate\.js\?rd_late_delete=20261113_v2/);
 assert.match(duty.headers['Cache-Control'],/no-store/);
});
