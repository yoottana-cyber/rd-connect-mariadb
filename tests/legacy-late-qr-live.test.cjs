'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Late=require('../src/legacy-late-qr-live.cjs');
const D=require('../src/database.cjs'),S=require('../src/service.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'},
 teacher={id:3,role:'teacher'},student={id:4,role:'student'};
test('school duty QR URL is permanent, correctly mounted and recognized by student scanner',async()=>{
 const cfg={publicUrl:'https://ratsada.ac.th/web/rd-connect-rebuild-lab'};
 const qr=await Late.print(admin,cfg);
 assert.equal(qr.url,'https://ratsada.ac.th/web/rd-connect-rebuild-lab/?late_qr=gate');
 assert.equal(qr.cutoff_time,'08:00');
 assert.equal(qr.permanent,true);
 assert.match(qr.svg,/<svg/);
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-late-qr-scanner.js'),'utf8');
 const scan=new Function(source.replace(/^export /gm,'')+';return isSchoolLateQr')();
 assert.equal(scan(qr.url,cfg.publicUrl+'/'),true);
 assert.equal(scan('https://evil.example/?late_qr=gate',cfg.publicUrl+'/'),false);
});
test('teacher/affairs late QR queue reads only authorized classroom records, no unsafe delete control',async()=>{
 const old=D.rows,calls=[];
 D.rows=async(_db,sql,args)=>{
  calls.push({sql,args});return [{auto_id:12,student_id:18,student_no:'019460',
   full_name:'ผู้เรียนทดสอบ',roll_no:1,classroom_label:'ม.3/8',
   school_date:'2026-11-05',arrived_at:'08:17',state:'approved'}];
 };
 try{
  const data=await Late.queue({},teacher,'2026-11-05');
  assert.equal(data.date,'2026-11-05');
  assert.equal(data.items.length,1);
  assert.equal(data.items[0].state,'verified');
  assert.equal(data.items[0].can_delete,false);
  assert.equal(data.items[0].can_delete_rejected,false);
  assert.equal(data.items[0].student_no,'019460');
  assert.deepEqual(calls[0].args,['2026-11-05',0,3]);
  assert.match(calls[0].sql,/EXISTS \(SELECT 1 FROM classroom_advisors/);
   assert.match(calls[0].sql,/JOIN student_enrollments e ON e.student_id=l.student_id/);
   assert.match(calls[0].sql,/e.start_date<=l.school_date/);
   assert.match(calls[0].sql,/e.end_date>l.school_date/);
   assert.match(calls[0].sql,/JOIN classrooms c ON c.id=e.classroom_id/);
   assert.match(calls[0].sql,/e.roll_no/);
   assert.match(calls[0].sql,/ca.classroom_id=e.classroom_id/);
   assert.doesNotMatch(calls[0].sql,/ca.classroom_id=s.classroom_id/);
  await Late.queue({},affairs,'2026-11-05');
  assert.deepEqual(calls[1].args,['2026-11-05',1,2]);
  assert.ok(!calls.some(x=>/\bINSERT\b|\bUPDATE\b|\bDELETE\b/.test(x.sql)));
 }finally{D.rows=old}
});
test('portal QR submission accepts only real student with gate intent, rejects unsupported reason',async()=>{
 const old=S.lateSelf,oldOne=D.one;
 const calls=[];
 S.lateSelf=async(_pool,u)=>{
  calls.push({kind:'saved',role:u.role});
  return {ok:true,school_date:'2026-11-05'};
 };
 D.one=async(_db,sql,args)=>{
  calls.push({kind:'receipt',sql,args});return {arrived_at:'08:31'};
 };
 try{
  for(const user of [teacher,admin,affairs]){
   await assert.rejects(()=>Late.submit({}, {},user,{token:'gate',reason:''}),{code:'forbidden'});
  }
  await assert.rejects(()=>Late.submit({}, {},student,{token:'bad',reason:''}),{code:'invalid_late_qr'});
  await assert.rejects(()=>Late.submit({}, {},student,{token:'gate',reason:'เหตุผลทดสอบ'}),
   {code:'late_reason_not_persisted'});
  assert.equal(calls.length,0);
  const submitted=await Late.submit({}, {},student,{token:'gate',reason:''});
  assert.deepEqual(submitted,{ok:true,state:'verified',date:'2026-11-05',arrivedAt:'08:31'});
  assert.equal(calls[0].kind,'saved');
  assert.equal(calls[1].kind,'receipt');
  assert.deepEqual(calls[1].args,[4,'2026-11-05']);
  assert.match(calls[1].sql,/JOIN student_account_links a/);
 }finally{S.lateSelf=old;D.one=oldOne}
});
test('older QR original UI hides unsupported reason entry and avoids deletion promise',()=>{
 const folder=path.resolve(__dirname,'../legacy-original-web');
 const portal=fs.readFileSync(path.join(folder,'portal-ui.js'),'utf8');
 const duty=fs.readFileSync(path.join(folder,'late-gate.js'),'utf8');
 const adaptedPortal=Live.cleanLiveUi('portal-ui.js',portal);
 const adaptedDuty=Live.cleanLiveUi('late-gate.js',duty);
 assert.doesNotMatch(adaptedPortal,/id="lateQrReason"/);
 assert.match(adaptedPortal,/สาเหตุยังไม่รองรับการจัดเก็บ/);
 assert.match(adaptedDuty,/ให้ผู้ดูแลระบบตรวจสอบและแก้ไขพร้อมบันทึกหลักฐาน/);
 assert.doesNotThrow(()=>new Function(adaptedPortal.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 assert.doesNotThrow(()=>new Function(adaptedDuty.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
test('old portal QR + duty print/list bridge use cookie and CSRF, never old bearer token',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='d'.repeat(64),calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const route=String(url).slice((base+'api/').length);
  const data=route==='portal/auth/me'?
   {ok:true,account:{id:4,role:'student',username:'sample'},csrf}:
   {ok:true,date:'2026-11-05',state:'verified',arrivedAt:'08:30',items:[]};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const result=await window.fetch(base+'api/portal/late/qr',{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer ignored'},
  body:JSON.stringify({token:'gate',reason:''})
 });
 assert.equal(result.status,200);
 assert.equal((await result.json()).state,'verified');
 await window.fetch(base+'api/late/qr/print');
 await window.fetch(base+'api/late/qr/queue?date=2026-11-05');
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/portal/auth/me',
  base+'api/legacy-preview/late/qr',
  base+'api/legacy-preview/late/qr/print',
  base+'api/legacy-preview/late/qr/queue?date=2026-11-05']);
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 assert.equal(calls[1].options.credentials,'same-origin');
 assert.equal(calls[1].options.cache,'no-store');
});
test('the public QR SVG and protected school backend agree on gate URL',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/cfg\.publicUrl\+'\/\?late_qr=gate'/);
 assert.match(server,/LegacyLate\.submit\(p,db,u,await reqBody\(req\)\)/);
 assert.match(server,/LegacyLate\.queue\(db,u,uri\.searchParams\.get\('date'\)\)/);
});


test('existing staff late menu opens the working permanent-QR station in live mode',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.match(source,/if\(tab==='late'\)return loadLate\(\)/);
 const served=Live.cleanLiveUi('app.js',source);
 assert.match(served,/if\(tab==='late'\)return lateGate\.load\(\{noticeId:null\}\)/);
 assert.doesNotMatch(served,/if\(tab==='late'\)return loadLate\(\)/);
 assert.match(served,/if\(tab==='lateGate'\)/);
 assert.match(served,/return lateGate\.load\(\{noticeId\}\)/);
 // Ensure the fix is idempotent and does not edit the original reference UI.
 assert.equal(Live.cleanLiveUi('app.js',served),served);
 assert.match(fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8'),
  /if\(tab==='late'\)return loadLate\(\)/);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'')));
});


test('student app scanner accepts current printed QR and rejects other origins or menus',()=>{
 const QR=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-late-qr-scanner.js'),'utf8');
 const validate=new Function(QR.replace(/^export /gm,'')+';return isSchoolLateQr')();
 const app='https://ratsada.ac.th/web/rd-connect-rebuild-lab/?login=student';
 for(const path of [
  'https://ratsada.ac.th/web/rd-connect-rebuild-lab/?late_qr=gate',
  'https://ratsada.ac.th/web/rd-connect-rebuild-lab/index.html?late_qr=gate'
 ])assert.equal(validate(path,app),true);
 for(const path of [
  'https://ratsada.ac.th/?late_qr=gate',
  'https://ratsada.ac.th/web/another-app/?late_qr=gate',
  'https://evil.example/web/rd-connect-rebuild-lab/?late_qr=gate',
  'http://ratsada.ac.th/web/rd-connect-rebuild-lab/?late_qr=gate'
 ])assert.equal(validate(path,app),false);
});

test('QR confirmation is not an automatic attendance write from an unauthenticated scan',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../src/legacy-live-ui.cjs'),'utf8');
 assert.match(html,/กรุณากดปุ่มยืนยันด้านล่างเพื่อบันทึกมาสาย/);
 const backend=fs.readFileSync(path.resolve(__dirname,'../src/legacy-late-qr-live.cjs'),'utf8');
 assert.match(backend,/S\.deny\(\['student'\],u\)/);
 assert.match(backend,/body\.token!=='gate'/);
});


test('duty QR queue displays shared private pupil photos beside names, not a second upload or extra API',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/late-gate.js'),'utf8');
 const live=Live.cleanLiveUi('late-gate.js',src);
 assert.match(live,/rd-late-pupil-name/);
 assert.match(live,/data-rd-late-photo="\$\{Number\(item\.student_id\)\}"/);
 assert.match(live,/\$\{esc\(item\.full_name\)\}/);
 assert.equal((live.match(/data-rd-late-photo/g)||[]).length,1);
 assert.doesNotMatch(src,/data-rd-late-photo/,'original archive remains unchanged');
 assert.equal(Live.cleanLiveUi('late-gate.js',live),live,'server-side UI patch must be idempotent');
 const shared=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-student-photo-display.js'),'utf8');
 assert.match(shared,/\.late-qr-entry \.rd-late-pupil-name\[data-rd-late-photo\]/);
 assert.match(shared,/slot\(name,name\.dataset\.rdLatePhoto,'late'\)/);
 assert.match(shared,/student-photos\/visible\?ids=/);
 assert.match(shared,/api\/student-photos\/'\+id\+'\/image/);
 assert.match(shared,/function openZoom\(trigger\)/);
 const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-student-photos.css'),'utf8');
 assert.match(css,/\.rd-shell \.late-qr-entry \.rd-photo-shared-late/);
 assert.match(css,/@media\(max-width:420px\)/);
 assert.doesNotMatch(css,/\.rd-photo-fab/,'floating control stays removed');
});
