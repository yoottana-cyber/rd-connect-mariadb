'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Settings=require('../src/legacy-school-settings-live.cjs');
const Late=require('../src/legacy-late-qr-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},teacher={id:7,role:'teacher'};
function dbStub(handlers={}){
 const old={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const connection={async execute(sql,args=[]){calls.push({kind:'execute',sql,args});return [{affectedRows:1}]}};
 D.one=async (_db,sql,args=[])=>{calls.push({kind:'one',sql,args});return handlers.one?.(sql,args)||null};
 D.rows=async (_db,sql,args=[])=>{calls.push({kind:'rows',sql,args});return handlers.rows?.(sql,args)||[]};
 D.tx=async (_p,fn)=>{calls.push({kind:'tx'});return fn(connection)};
 D.log=async (_db,actor,action,type,id)=>{calls.push({kind:'audit',actor,action,type,id})};
 return {calls,restore(){Object.assign(D,old)}};
}
test('only admin can read/write school settings, no SQL without permission',async()=>{
 const x=dbStub({one(){throw Error('illegal query')},rows(){throw Error('illegal query')}});
 try{
  await assert.rejects(()=>Settings.read({},teacher),{code:'forbidden'});
  await assert.rejects(()=>Settings.save({},teacher,Settings.defaults()),{code:'forbidden'});
  assert.equal(x.calls.length,0);
 }finally{x.restore()}
});
test('school form validates 12 fields and rejects inconsistent dates, period clocks and cutoff',()=>{
 const normal=Settings.defaults();
 assert.equal(Object.keys(normal).length,12);
 assert.deepEqual(Settings.validate({...normal}),normal);
 for(const changed of [
  {...normal,evil:'1'},
  {...normal,period_duration_minutes:30},
  {...normal,lunch_after_period:0,lunch_break_minutes:50},
  {...normal,lunch_after_period:5,lunch_break_minutes:0},
  {...normal,late_cutoff_time:'07:59'},
  {...normal,semester_start_date:'2026-11-01',semester_end_date:null},
  {...normal,semester_start_date:'2026-11-29',semester_end_date:'2026-11-20'},
  {...normal,first_period_start_time:'23:15'},
  {...normal,academic_year:'2569'},
  {...normal,semester:3}
 ])assert.throws(()=>Settings.validate(changed));
 const good={...normal,first_period_start_time:'08:20',period_duration_minutes:45,
  lunch_after_period:5,lunch_break_minutes:45,between_period_break_minutes:10,
  late_cutoff_time:'08:15',semester_start_date:'2026-11-01',
  semester_end_date:'2027-03-31'};
 assert.deepEqual(Settings.validate(good),good);
});
test('school settings read uses actual app_settings keys, not placeholder defaults when values exist',async()=>{
 const x=dbStub({rows(sql){
  if(sql.includes('FROM app_settings'))return [
   {setting_key:'school_name',setting_value:'โรงเรียนรัษฎา'},
   {setting_key:'school_late_cutoff_time',setting_value:'08:20'},
   {setting_key:'school_period_duration_minutes',setting_value:'40'},
   {setting_key:'school_academic_year',setting_value:'2569'}
  ];
  if(sql.includes('FROM audit_logs'))return [{created_at:'2026-11-05T10:00:00Z',actor_name:'Admin'}];
 }});
 try{
  const value=await Settings.read({},admin);
  assert.equal(value.settings.late_cutoff_time,'08:20');
  assert.equal(value.settings.period_duration_minutes,40);
  assert.equal(value.settings.academic_year,2569);
  assert.equal(value.history_details_available,false);
  assert.equal(value.history[0].previous,null);
  assert.equal(value.history[0].next,null);
  assert.equal(x.calls.filter(c=>c.kind==='rows').length,2);
 }finally{x.restore()}
});
test('school settings write stores changed keys only under transaction and one audit record',async()=>{
 const original=Settings.defaults(),next={...original,
  school_name:'โรงเรียนรัษฎา แห่งใหม่',late_cutoff_time:'08:10'};
 const x=dbStub({rows(sql){
  if(sql.includes('FROM app_settings'))return [
   {setting_key:'school_name',setting_value:original.school_name},
   {setting_key:'school_late_cutoff_time',setting_value:original.late_cutoff_time},
   {setting_key:'school_academic_year',setting_value:original.academic_year.toString()},
   {setting_key:'school_semester',setting_value:'1'}];
 }});
 try{
  const saved=await Settings.save({},admin,next);
  assert.equal(saved.ok,true);assert.equal(saved.unchanged,false);
  assert.deepEqual(saved.changed_fields,['school_name','late_cutoff_time']);
  const writes=x.calls.filter(c=>c.kind==='execute');
  assert.equal(writes.length,2);
  assert.deepEqual(writes.map(x=>x.args[0]),['school_school_name','school_late_cutoff_time']);
  assert.deepEqual(x.calls.filter(c=>c.kind==='audit').map(c=>c.action),['school_settings_saved']);
  assert.equal(x.calls.filter(c=>c.kind==='tx').length,1);
 }finally{x.restore()}
});
test('configured late cutoff is visible to permanent duty QR; missing config defaults to 08:00',async()=>{
 let value='08:15';
 const x=dbStub({one(){return value===null?null:{setting_value:value}}});
 try{
  assert.equal(await Settings.lateCutoff({}),'08:15');
  const cfg={publicUrl:'https://ratsada.ac.th/web/rd-connect-rebuild-lab'};
  const qr=await Late.print(admin,cfg,{});
  assert.equal(qr.cutoff_time,'08:15');
  assert.match(qr.svg,/<svg/);
  value=null;
  assert.equal(await Settings.lateCutoff({}),'08:00');
  assert.equal((await Late.print(admin,cfg,{})).cutoff_time,'08:00');
 }finally{x.restore()}
});
test('legacy server applies cutoff check before saving late attendance',()=>{
 const svc=fs.readFileSync(path.resolve(__dirname,'../src/service.cjs'),'utf8');
 assert.match(svc,/require\('\.\/legacy-school-settings-live\.cjs'\)\.lateCutoff\(db\)/);
 assert.match(svc,/now\.mins<hour\*60\+minute/);
 assert.doesNotMatch(svc,/now\.mins<480/);
 const srv=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(srv,/LegacyLate\.print\(u,cfg,db\)/);
 assert.match(srv,/LegacySchoolSettings\.save\(p,u,await reqBody\(req\)\)/);
});
test('browser old form uses secure cookie and CSRF to save without old Bearer tokens',async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='f'.repeat(64),calls=[];
 const win={fetch:async(url,init={})=>{
  calls.push({route:String(url),init});
  const data=String(url).endsWith('/api/me')?
   {ok:true,account:{id:1,username:'admin',role:'admin'},csrf}:
   {ok:true,settings:Settings.defaults(),history:[]};
  return new Response(JSON.stringify(data),{status:200,
   headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window:win,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const got=await win.fetch(base+'api/admin/school-settings');
 assert.equal(got.status,200);
 const saved=await win.fetch(base+'api/admin/school-settings',{method:'POST',
  headers:{Authorization:'Bearer old-unsafe-secret'},
  body:JSON.stringify(Settings.defaults())});
 assert.equal(saved.status,200);
 assert.deepEqual(calls.map(x=>x.route),[
  base+'api/legacy-preview/admin/school-settings',
  base+'api/me',base+'api/legacy-preview/admin/school-settings']);
 assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].init.credentials,'same-origin');
 assert.equal(calls[2].init.headers.has('Authorization'),false);
});
test('original UI admits audit history lacks old/new values rather than inventing diffs',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/school-settings.js'),'utf8');
 const served=Live.cleanLiveUi('school-settings.js',original);
 assert.match(served,/ยังไม่เก็บรายละเอียดค่าก่อน–หลัง/);
 assert.match(served,/ไม่มีรายละเอียดค่าก่อน–หลัง/);
 assert.doesNotMatch(served,/ผู้แก้ไข วันเวลา และค่าก่อน–หลัง เพื่อให้ตรวจสอบย้อนหลังได้/);
});
