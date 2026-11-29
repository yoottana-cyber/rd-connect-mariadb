'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const Badge=require('../src/rd-care-menu-badges-live.cjs');
const Delivery=require('../src/legacy-push-delivery-live.cjs');
const Live=require('../src/legacy-live-ui.cjs');

test('portal intro hides technical build while keeping actual Push enrollment',()=>{
 const entry=read('src/rd-care-portal-entry.js');
 assert.match(entry,/__rdCarePortalPushEnroll/);
 assert.doesNotMatch(entry,/rd-push-intro-build/);
 assert.match(entry,/01\/05/);
});
test('menu badges show actual unread pupil messages and advisor-scoped pending work only',()=>{
 for(const name of ['app.js','navigation-ui.js','mobile-nav.js','portal-ui.js']){
  const original=read('legacy-original-web/'+name);
  const updated=Badge.patch(name,original);
  assert.match(updated,/RD_CARE_MENU_COUNTERS_V1/);
  assert.match(updated,name==='app.js'?/data-rd-menu-count/:/rd-care-menu-badge/);
  assert.equal(Badge.patch(name,updated),updated);
  assert.equal(original.includes('RD_CARE_MENU_COUNTERS_V1'),false);
  const syntax=cp.spawnSync(process.execPath,['--input-type=module','--check'],{
   input:updated,encoding:'utf8',timeout:10000});
  assert.equal(syntax.status,0,syntax.stderr||name);
 }
 const app=Badge.patch('app.js',read('legacy-original-web/app.js'));
 assert.match(app,/api\('\/api\/alerts\/count'\)/);
 assert.doesNotMatch(app,/Number\(overview\?\.alerts\)/);
 const portal=Badge.patch('portal-ui.js',read('legacy-original-web/portal-ui.js'));
 assert.match(portal,/id==='messages'&&Number\(state\.messageUnread\)>0/);
 assert.doesNotMatch(portal,/id==='truancyHistory'&&Number\(state\.messageUnread\)/);
 assert.match(Badge.CSS,/rd-care-menu-badge/);
});
test('role-scoped count route must never use schoolwide dashboard metrics',()=>{
 const backend=read('src/legacy-advisor-alerts-live.cjs');
 const server=read('src/server.cjs');
 const bridge=read('src/legacy-compat-preview.js');
 assert.match(backend,/async function pendingCount\(db,u\)/);
 assert.match(backend,/advisorScope\(u\)/);
 assert.match(backend,/advisorMatch/);
 assert.match(backend,/COUNT\(\*\) AS n FROM period_attendance p/);
 assert.match(server,/legacy-preview\/advisor\/alerts\/count/);
 assert.match(bridge,/route==='alerts\/count'/);
});
test('three new truants send one batch per adviser, but six individual pupil-family notices',async()=>{
 const source=read('src/service.cjs');
 const notices=[],incidents=new Map();
 let id=400;
 const db={execute:async(sql,args=[])=>{
  if(sql.startsWith('INSERT INTO notification_outbox')){
   notices.push({recipient:String(args[0]),event:args[1],title:args[2],body:args[3]});
   return [{affectedRows:1}];
  }
  if(sql.startsWith('INSERT INTO behavior_incidents')){
   incidents.set(String(args[0]),{id:++id,is_void:0,points_applied:0,warning_number:1});
   return [{insertId:id}];
  }
  if(sql.startsWith('INSERT INTO')||sql.startsWith('UPDATE'))return [{affectedRows:1}];
  throw Error('Unexpected SQL: '+sql);
 }};
 const C={id:x=>String(x),ymd:x=>String(x),bkkNow:()=>({day:'2026-11-27'}),
  weekday:()=>5,PERIOD:['present','absent','leave'],
  err:(status,code)=>Object.assign(Error(code),{status,code})};
 const D={
  tx:async(_pool,fn)=>fn(db),
  one:async(_db,sql,args)=>{
   if(sql.startsWith('SELECT * FROM timetables'))
    return {id:5,teacher_id:7,classroom_id:3,day_of_week:5,period_start:2};
   if(sql.startsWith('SELECT id FROM students WHERE id='))return {id:args[0]};
   if(sql.startsWith('SELECT id,is_void,points_applied,warning_number'))
    return incidents.get(String(args[0]))||null;
   if(sql.startsWith('SELECT status FROM daily_attendance'))return null;
   if(sql.startsWith('SELECT COUNT(*) AS n FROM behavior_incidents'))return {n:0};
   throw Error('Unexpected read: '+sql);
  },
  rows:async(_db,sql)=>{
   if(sql.startsWith('SELECT sl.account_id'))return [{id:101},{id:102}];
   if(sql.startsWith('SELECT DISTINCT a.teacher_id'))return [{teacher_id:201},{teacher_id:202}];
   throw Error('Unexpected list: '+sql);
  },
  log:async()=>{}
 };
 const m={exports:{}};
 const requireMock=name=>({
  './core.cjs':C,'./database.cjs':D,
  './period-teaching-notes.cjs':{write:async()=>({saved:false})},
  './rd-care-enrollment-asof.cjs':{}
 })[name];
 vm.runInNewContext('(function(require,module,exports){'+source+'\n})',
  {},{timeout:2000})(requireMock,m,m.exports);
 const body={timetable_id:5,school_date:'2026-11-27',
  entries:[11,12,13].map(student_id=>({student_id,status:'absent'}))};
 const first=await m.exports.periodWrite({},{id:7,role:'teacher'},body);
 assert.equal(first.truancyNew,3);
 assert.equal(notices.filter(x=>['201','202'].includes(x.recipient)).length,2);
 assert.equal(notices.filter(x=>['101','102'].includes(x.recipient)).length,6);
 assert.ok(notices.filter(x=>['201','202'].includes(x.recipient))
  .every(x=>x.title==='แจ้งหนีเรียนรวม 3 คน'));
 const second=await m.exports.periodWrite({},{id:7,role:'teacher'},body);
 assert.equal(second.truancyNew,0);
 assert.equal(notices.length,8,'replay must not generate another batch');
});
test('only authenticated adviser-grouped truancy carries anonymous count to iPhone',()=>{
 const job={id:801,recipient_role:'teacher',event_key:'truancy',title:'แจ้งหนีเรียนรวม 3 คน'};
 const payload=JSON.parse(Delivery.payloadFor(job));
 assert.equal(payload.batch_count,3);
 assert.equal(payload.notice_id,801);
 assert.doesNotMatch(JSON.stringify(payload),/student_no|full_name|classroom_id/);
 const pupil=JSON.parse(Delivery.payloadFor({...job,recipient_role:'student'}));
 assert.equal(pupil.batch_count,undefined);
 const untrusted=JSON.parse(Delivery.payloadFor({...job,title:'แจ้งหนีเรียนรวม 9999 คน'}));
 assert.equal(untrusted.batch_count,undefined);
 const worker=Live.cleanLiveUi('sw.js',read('legacy-original-web/sw.js'));
 assert.match(worker,/RD_CARE_ADVISOR_TRUANCY_BATCH_PUSH_V1/);
 assert.match(worker,/advisorBatch\?'\.\/\?login=staff&tab=truancyReport'/);
 assert.match(worker,/tab==='truancyReport'&&q\.get\('login'\)==='staff'/);
 assert.match(worker,/batch_count/);
 const check=cp.spawnSync(process.execPath,['--check'],{input:worker,encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
});

test('actual LIVE staff/portal/worker adaptations retain badges and parse as browser scripts',()=>{
 for(const name of ['app.js','navigation-ui.js','mobile-nav.js','portal-ui.js','sw.js']){
  const compiled=Live.cleanLiveUi(name,read('legacy-original-web/'+name));
  const needed=name==='sw.js'?'RD_CARE_ADVISOR_TRUANCY_BATCH_PUSH_V1':'RD_CARE_MENU_COUNTERS_V1';
  assert.match(compiled,new RegExp(needed),name+' must include the active adapter');
  const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],{
   input:compiled,encoding:'utf8',timeout:15000});
  assert.equal(check.status,0,check.stderr?.slice(0,800)||name);
 }
});


test('important truancy appears in advisor center and the actual LIVE worker, without student names in Push',()=>{
 const app=Live.cleanLiveUi('app.js',read('legacy-original-web/app.js'));
 assert.match(app,/RD_CARE_ADVISOR_TRUANCY_IMPORTANT_V1/);
 assert.match(app,/todayTruancyPeople/);
 assert.match(app,/rd-care-advisor-important/);
 assert.match(app,/พบการหนีเรียน|มีรายการหนีเรียนวันนี้/);
 const worker=Live.cleanLiveUi('sw.js',read('legacy-original-web/sw.js'));
 assert.match(worker,/RD_CARE_ADVISOR_TRUANCY_PRIORITY_V2/);
 assert.match(worker,/สำคัญ • แจ้งนักเรียนหนีเรียน/);
 assert.match(worker,/requireInteraction:urgent\|\|advisorBatch/);
 assert.match(worker,/metadata\.batch_count/);
 const payload=JSON.parse(Delivery.payloadFor({
  id:505,recipient_role:'teacher',event_key:'truancy',title:'แจ้งหนีเรียนรวม 5 คน'
 }));
 assert.equal(payload.batch_count,5);
 assert.deepEqual(Object.keys(payload).sort(),
  ['audience','batch_count','event_key','kind','notice_id'].sort());
 assert.equal(Delivery.isPriorityAdvisorTruancy({
  id:505,recipient_role:'teacher',event_key:'truancy',title:'แจ้งหนีเรียนรวม 5 คน'
 }),true);
 assert.equal(Delivery.isPriorityAdvisorTruancy({
  id:505,recipient_role:'guardian',event_key:'truancy',title:'แจ้งหนีเรียนรวม 5 คน'
 }),false);
 const syntax=cp.spawnSync(process.execPath,['--input-type=module','--check'],{
  input:app,encoding:'utf8',timeout:15000});
 assert.equal(syntax.status,0,syntax.stderr?.slice(0,800)||'adapted staff script');
});
