'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Policy=require('../src/legacy-notification-policy-live.cjs');
const D=require('../src/database.cjs');
const admin={id:1,role:'admin'},teacher={id:4,role:'teacher'};
function mock(handlers={}){
 const original={one:D.one,rows:D.rows,tx:D.tx,log:D.log},calls=[];
 const connection={async execute(sql,args=[]){calls.push({type:'execute',sql,args});return [{affectedRows:1}]}};
 D.one=async(_db,sql,args=[])=>{calls.push({type:'one',sql,args});return handlers.one?.(sql,args)||null};
 D.rows=async(_db,sql,args=[])=>{calls.push({type:'rows',sql,args});return handlers.rows?.(sql,args)||[]};
 D.tx=async(_p,fn)=>{calls.push({type:'tx'});return fn(connection)};
 D.log=async(_db,actor,action,entity,id)=>{calls.push({type:'audit',actor,action,entity,id})};
 return {calls,restore(){Object.assign(D,original)}};
}
test('only administrators may read/change schoolwide policy; no guest SQL',async()=>{
 const m=mock({one(){throw Error('database forbidden')},rows(){throw Error('database forbidden')}});
 try{
  await assert.rejects(()=>Policy.list({},teacher),{code:'forbidden'});
  await assert.rejects(()=>Policy.save({},teacher,{key:'late',enabled:false}),{code:'forbidden'});
  await assert.rejects(()=>Policy.list({},{id:22,role:'guardian'}),{code:'forbidden'});
  assert.equal(m.calls.length,0);
 }finally{m.restore()}
});
test('admin menu returns actual five event groups and persisted disabled values',async()=>{
 const m=mock({rows(sql,args){
  assert.match(sql,/FROM app_settings/);
  assert.ok(args.includes('school_push_late'));
  return [{setting_key:'school_push_late',setting_value:'0'},
   {setting_key:'school_push_score',setting_value:'0'}];
 }});
 try{
  const r=await Policy.list({},admin);
  assert.equal(r.items.length,7);
  assert.equal(r.items.find(x=>x.key==='attendance_reminder').enabled,true);
  assert.equal(r.items.find(x=>x.key==='message').enabled,true);
  assert.equal(r.dispatcher_confirmed,false);
  assert.equal(r.items.find(x=>x.key==='late').enabled,false);
  assert.equal(r.items.find(x=>x.key==='truancy').enabled,true);
  assert.equal(r.items.find(x=>x.key==='score').enabled,false);
  assert.ok(r.items.every(x=>x.group&&x.label));
 }finally{m.restore()}
});
test('disabling policy prevents queued delivery and creates audit; re-enable does not replay',async()=>{
 let existing=null;
 const m=mock({one(){return existing}});
 try{
  const off=await Policy.save({},admin,{key:'late',enabled:false});
  assert.equal(off.enabled,false);
  assert.deepEqual(m.calls.filter(c=>c.type==='execute').map(c=>c.args),[
   ['school_push_late','0'],['late']]);
  const update=m.calls.find(c=>c.sql?.includes('UPDATE notification_outbox'));
  assert.match(update.sql,/state='failed'/);
  assert.match(update.sql,/state='queued'/);
  const audit=m.calls.find(c=>c.type==='audit');
  assert.equal(audit.action,'school_push_policy_disabled');
  existing={setting_value:'0'};
  const same=await Policy.save({},admin,{key:'late',enabled:false});
  assert.equal(same.unchanged,true);
  assert.equal(m.calls.filter(c=>c.type==='execute').length,2);
  const on=await Policy.save({},admin,{key:'late',enabled:true});
  assert.equal(on.enabled,true);
  assert.equal(m.calls.filter(c=>c.type==='execute').length,3);
  assert.equal(m.calls.filter(c=>c.sql?.includes('UPDATE notification_outbox')).length,1);
 }finally{m.restore()}
});
test('reject unknown keys and malformed status before database work',async()=>{
 const m=mock({});
 try{
  for(const b of [{key:'other',enabled:false},{key:'late',enabled:0},
   {key:'late',enabled:true,account_id:12},null]){
   await assert.rejects(()=>Policy.save({},admin,b));
  }
  assert.equal(m.calls.length,0);
 }finally{m.restore()}
});
test('per-event enabled checks deny unrecognized events and respect database toggle',async()=>{
 let result='0';
 const m=mock({one(){return result===null?null:{setting_value:result}}});
 try{
  assert.equal(await Policy.isEnabled({},'late'),false);
  result='1';assert.equal(await Policy.isEnabled({},'late'),true);
  result=null;assert.equal(await Policy.isEnabled({},'late'),true);
  assert.equal(await Policy.isEnabled({},'unknown_event'),false);
  assert.equal(m.calls.filter(c=>c.type==='one').length,3);
 }finally{m.restore()}
});
test('ordinary attendance/late outbox inserts and affairs notices honor school policy',()=>{
 const service=fs.readFileSync(path.resolve(__dirname,'../src/service.cjs'),'utf8');
 assert.match(service,/INSERT INTO notification_outbox.*SELECT \?,\?,\?,\?,\? WHERE COALESCE/);
 assert.match(service,/school_push_'\+key/);
 const affairs=fs.readFileSync(path.resolve(__dirname,'../src/legacy-affairs-cases-live.cjs'),'utf8');
 assert.match(affairs,/school_push_behavior/);
 assert.match(affairs,/school_push_policy_disabled/);
 const worker=fs.readFileSync(path.resolve(__dirname,'../scripts/push-dispatch.cjs'),'utf8');
 assert.match(worker,/RD_PUSH_DISPATCH_CONFIRM!=='ALLOW_LAB_SYNTHETIC_PUSH_ONLY'/);
 assert.match(worker,/school_push_'\+job\.event_key/);
 assert.match(worker,/push_suppressed_by_school/);
 assert.match(worker,/UPDATE notification_outbox SET state='failed'/);
});
test('old admin page routes policy list and writes with HttpOnly cookie and CSRF',async()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const base='/web/rd-connect-rebuild-lab/',csrf='a'.repeat(64),calls=[];
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const reply=String(url).endsWith('/api/me')?
   {ok:true,account:{id:1,username:'admin',role:'admin'},csrf}:
   {items:[],ok:true};
  return new Response(JSON.stringify(reply),{status:200,headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(script,{window,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 await window.fetch(base+'api/admin/notification-preferences');
 await window.fetch(base+'api/admin/notification-preferences',{method:'POST',
  headers:{Authorization:'Bearer should-not-forward'},
  body:'{"key":"late","enabled":false}'});
 assert.deepEqual(calls.map(c=>c.url),[
  base+'api/legacy-preview/admin/notification-preferences',
  base+'api/me',base+'api/legacy-preview/admin/notification-preferences']);
 assert.equal(calls[2].options.credentials,'same-origin');
 assert.equal(calls[2].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].options.headers.has('Authorization'),false);
});
test('served legacy admin form states that a toggle is not a delivery confirmation',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/admin-notification-policy.js'),'utf8');
 const Live=require('../src/legacy-live-ui.cjs');
 const served=Live.cleanLiveUi('admin-notification-policy.js',original);
 assert.match(served,/ไม่รับรองว่าระบบจัดส่ง Push กำลังทำงาน/);
 assert.match(served,/คิวที่ถูกปิดจะไม่ถูกส่งย้อนหลัง/);
});
