'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Cases=require('../src/legacy-affairs-cases-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const admin={id:1,role:'admin'},affairs={id:8,role:'affairs'};
function rig({prior=false,caseState='active',active=true,recipients=[12,13],schoolPolicy='1'}={}){
 const logs=[],outbox=[],calls=[],track={commits:0,rollbacks:0},db={
  async beginTransaction(){calls.push('BEGIN')},
  async commit(){track.commits++},
  async rollback(){track.rollbacks++},
  release(){calls.push('RELEASE')},
  async execute(sql,args=[]){
   calls.push({sql,args});
   if(sql.includes('information_schema.tables'))
    return [[{table_name:'affairs_cases'},{table_name:'affairs_case_reviews'}]];
   if(sql.includes('FROM affairs_cases c')&&sql.includes('FOR UPDATE'))
    return [[{id:44,student_id:19460,state:caseState,classroom_id:38,student_active:active?1:0}]];
   if(sql.includes('FROM audit_logs')&&sql.includes('entity_id=?'))
    return [prior?[{id:22}]:[]];
   if(sql.includes('FROM classroom_advisors ca'))
    return [recipients.map(id=>({id}))];
   if(sql.includes("school_push_behavior"))return [[{setting_value:schoolPolicy}]];
   if(sql.startsWith('INSERT INTO notification_outbox')){
    outbox.push(args);return [{insertId:outbox.length}];
   }
   if(sql.startsWith('INSERT INTO audit_logs')){
    logs.push(args);return [{insertId:81}];
   }
   throw Error('Unexpected SQL '+sql);
  }
 };
 return {p:{getConnection:async()=>db},calls,logs,outbox,track};
}
test('manual advisor notice queues only generic behavior messages to current authorized advisers',async()=>{
 const r=rig();
 const result=await Cases.notifyAdvisors(r.p,affairs,44,'/web/rd-connect-rebuild-lab');
 assert.deepEqual(result,{ok:true,queued:2,delivery:'queued'});
 assert.equal(r.outbox.length,2);
 assert.deepEqual(r.outbox.map(row=>row[0]),[12,13]);
 for(const row of r.outbox){
  assert.equal(row[1],'แจ้งงานติดตามจากฝ่ายกิจการนักเรียน');
  assert.equal(row[3],'/web/rd-connect-rebuild-lab/');
  assert.doesNotMatch(row.join(' '),/19460|ภาคทัณฑ์|ทัณฑ์บน|reprimand|probation/);
  assert.ok(row[2].includes('ประสานงาน'));
 }
 assert.equal(r.logs.length,1);
 assert.equal(r.logs[0][1],'affairs_case_advisors_notified');
 assert.equal(r.track.commits,1);
 assert.ok(r.calls.some(x=>typeof x==='object'&&x.sql.includes('WHERE c.id=? FOR UPDATE')));
 assert.ok(r.calls.some(x=>typeof x==='object'&&x.sql.includes("pref.event_key='behavior'")));
 assert.ok(r.calls.some(x=>typeof x==='object'&&x.sql.includes('ca.classroom_id=?')));
 assert.ok(!r.calls.some(x=>typeof x==='object'&&/(INSERT|UPDATE|DELETE)\s+(score_entries|behavior_incidents|students|guardian_student_links)/i.test(x.sql)));
});
test('repeated clicks do not insert a second notification and active preferences are respected',async()=>{
 const previouslySent=rig({prior:true});
 const result=await Cases.notifyAdvisors(previouslySent.p,admin,44);
 assert.equal(result.already_queued,true);
 assert.equal(result.queued,0);
 assert.equal(previouslySent.outbox.length,0);
 assert.equal(previouslySent.logs.length,0);
 const noAdvisers=rig({recipients:[]});
 const noResult=await Cases.notifyAdvisors(noAdvisers.p,affairs,44);
 assert.equal(noResult.reason,'no_eligible_advisor');
 assert.equal(noAdvisers.outbox.length,0);
 assert.equal(noAdvisers.logs.length,0,'no recipients means another attempt can be made once assignments exist');
});
test('schoolwide notification switch disables case adviser notices without creating a queue',async()=>{
 const r=rig({schoolPolicy:'0'});
 const result=await Cases.notifyAdvisors(r.p,affairs,44);
 assert.equal(result.queued,0);
 assert.equal(result.reason,'school_push_policy_disabled');
 assert.equal(r.outbox.length,0);
 assert.equal(r.logs.length,0);
});
test('roles, cancellation and archived students cannot queue notifications',async()=>{
 const r=rig();
 await assert.rejects(()=>Cases.notifyAdvisors(r.p,{id:7,role:'teacher'},44),{code:'forbidden'});
 await assert.rejects(()=>Cases.notifyAdvisors(r.p,{id:8,role:'guardian'},44),{code:'forbidden'});
 await assert.rejects(()=>Cases.notifyAdvisors(r.p,{id:8,role:'student'},44),{code:'forbidden'});
 assert.equal(r.calls.length,0);
 for(const opts of [{caseState:'cancelled'},{active:false}]){
  const p=rig(opts);
  await assert.rejects(()=>Cases.notifyAdvisors(p.p,admin,44),{code:'case_not_notifiable'});
  assert.equal(p.outbox.length,0);
  assert.equal(p.track.rollbacks,1);
 }
});
test('queue write is rolled back if audit insert fails, preventing a partial case notice',async()=>{
 const r=rig();
 const execute=r.p.getConnection;
 r.p.getConnection=async()=>{const db=await execute();return {...db,
  execute:async(sql,args)=>{if(sql.startsWith('INSERT INTO audit_logs'))throw Error('db_unavailable');return db.execute(sql,args)}
 }};
 await assert.rejects(()=>Cases.notifyAdvisors(r.p,affairs,44),/db_unavailable/);
 assert.equal(r.track.rollbacks,1);
 assert.equal(r.track.commits,0);
});
test('original case screen shows manual advisor button and staff notification center shows only own inbox',async()=>{
 const oldCases=fs.readFileSync(path.join(root,'student-affairs.js'),'utf8');
 const oldApp=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const oldSettings=fs.readFileSync(path.join(root,'notification-settings.js'),'utf8');
 const c=Live.cleanLiveUi('student-affairs.js',oldCases);
 const a=Live.cleanLiveUi('app.js',oldApp);
 const n=Live.cleanLiveUi('notification-settings.js',oldSettings);
 assert.match(c,/data-affairs-case-notify/);
 assert.match(c,/bind\('\[data-affairs-case-notify\]'/);
 assert.match(c,/notify-advisors/);
 assert.match(c,/เข้าคิวแจ้งครูที่ปรึกษา/);
 assert.match(c,/await showMonitorDetail\(\)/);
 assert.match(c,/id="affairsMonitorRoom"/);
 assert.match(n,/RD_AFFAIRS_ADVISOR_INBOX_V24/);
 assert.match(n,/api\('\/api\/notifications'\)/);
 assert.match(n,/rd-affairs-advisor-inbox/);
 assert.match(a,/notification-settings\.js\?rd_notify_pushstate=20261107_v54/);
 assert.match(a,/student-affairs\.js\?rd_affairs_trends=20261105_v26/);
 for(const [name,js] of [['student-affairs.js',c],['notification-settings.js',n]]){
  assert.equal(Live.cleanLiveUi(name,js),js,'must be idempotent');
  assert.doesNotThrow(()=>new Function(js.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
 }
 const doc={querySelector:()=>null};
 let markup='';
 const create=(new Function('document',
  n.replace(/^export /gm,'')+'\nreturn createNotificationSettings;'))(doc);
 const ui=create({api:async route=>{
  if(route==='/api/notifications')return {items:[
   {title:'แจ้งงานติดตามจากฝ่ายกิจการนักเรียน',event_key:'behavior',
    body:'มีรายการที่ต้องประสานงานสำหรับห้องที่ท่านเป็นครูที่ปรึกษา',
    state:'queued',created_at:'2026-11-05'},
   {title:'แจ้งคะแนน',event_key:'score',body:'ห้ามรวมในรายการนี้'}]};
  if(route.startsWith('/api/dashboard'))return {alerts:0};
  return {items:[]};
 },pwaTools:{check:async()=>({canPush:false,enabled:false,permission:'default',subscribed:false,
  installed:false})},mount:x=>{markup=x},toast:()=>{},safeRun:()=>{},
  showTab:()=>{},getAlerts:()=>0});
 await ui.load();
 assert.match(markup,/งานประสานจากฝ่ายกิจการนักเรียน/);
 assert.match(markup,/มีรายการที่ต้องประสานงานสำหรับห้องที่ท่านเป็นครูที่ปรึกษา/);
 assert.doesNotMatch(markup,/ห้ามรวมในรายการนี้/);
 assert.match(markup,/อยู่ในคิวแจ้งเตือน/);
});
test('bridge honors cookie/CSRF for queueing and reads the signed-in account inbox',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const prefix='/web/rd-connect-rebuild-lab/',calls=[];
 const native=async(url,opt={})=>{
  calls.push({url,opt});
  if(url===prefix+'api/me')
   return new Response(JSON.stringify({account:{id:8,role:'affairs',display_name:'ครูฝ่ายกิจการ'},csrf:'f'.repeat(64)}));
  return new Response(JSON.stringify({ok:true,items:[]}));
 };
 const window={fetch:native};
 vm.runInNewContext(src,{window,document:{currentScript:{src:'https://ratsada.ac.th'+prefix+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+prefix,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 await window.fetch(prefix+'api/notifications');
 assert.equal(calls.at(-1).url,prefix+'api/notifications');
 await window.fetch(prefix+'api/affairs/cases/44/notify-advisors',{
  method:'POST',body:JSON.stringify({})
 });
 assert.equal(calls.at(-1).url,prefix+'api/legacy-preview/affairs/cases/44/notify-advisors');
 assert.equal(calls.at(-1).opt.headers.get('X-RD-CSRF'),'f'.repeat(64));
 assert.equal(calls.at(-1).opt.credentials,'same-origin');
 assert.equal(calls.at(-1).opt.headers.has('Authorization'),false);
});
