'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const cp=require('node:child_process');
const Live=require('../src/legacy-live-ui.cjs');
const D=require('../src/database.cjs');
const Report=require('../src/rd-care-truancy-report.cjs');
const original=p=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',p),'utf8');

test('grouped teacher truancy Push opens the real staff report, not advisory center',async()=>{
 const worker=Live.cleanLiveUi('sw.js',original('sw.js'));
 assert.match(worker,/RD_CARE_TRUANCY_REPORT_CLICK_V1/);
 assert.equal(Live.cleanLiveUi('sw.js',worker),worker,'worker patch idempotent');
 const handlers={},notices=[],opened=[];
 const self={
  registration:{scope:'https://school.example/rd-care/',
   showNotification(title,options){notices.push({title,options});return Promise.resolve()}},
  clients:{matchAll:async()=>[],
   openWindow:async url=>{opened.push(url);return {}}},
  addEventListener:(type,callback)=>{handlers[type]=callback},
  skipWaiting:async()=>{}
 };
 const context={self,URL,console,Date,
  fetch:async()=>({ok:true}),caches:{open:async()=>({})}};
 vm.runInNewContext(worker,context);
 const emit=async payload=>{
  const events=[];
  handlers.push({data:{json:()=>payload},waitUntil:p=>events.push(p)});
  await Promise.all(events);
  return notices.at(-1);
 };
 const click=async notice=>{
  const events=[];
  handlers.notificationclick({notification:{data:notice.options.data,close(){}},
   waitUntil:p=>events.push(p)});
  await Promise.all(events);
  return opened.at(-1);
 };
 const batch=await emit({kind:'school_notice',event_key:'truancy',
  audience:'teacher',batch_count:3,notice_id:1234});
 assert.match(batch.title,/สำคัญ/);
 assert.match(batch.options.body,/รายงานนักเรียนหนีเรียน/);
 assert.equal(new URL(batch.options.data.url).searchParams.get('tab'),'truancyReport');
 assert.equal(new URL(batch.options.data.url).searchParams.get('login'),'staff');
 assert.equal(await click(batch),'https://school.example/rd-care/?login=staff&tab=truancyReport');
 const guardian=await emit({kind:'school_notice',event_key:'truancy',
  audience:'guardian'});
 assert.doesNotMatch(guardian.options.data.url,/truancyReport/);
 assert.equal(new URL(guardian.options.data.url).searchParams.get('tab'),'notifications');
 // Forged cross-origin links cannot escape the school PWA.
 opened.length=0;
 const forged={options:{data:{url:'https://outside.example/?login=staff&tab=truancyReport'}}};
 assert.equal(await click(forged),'https://school.example/rd-care/');
});

test('menu shows recent real truancy counts and keeps existing pending-review badges separate',()=>{
 const app=Live.cleanLiveUi('app.js',original('app.js'));
 const mobile=Live.cleanLiveUi('mobile-nav.js',original('mobile-nav.js'));
 assert.match(app,/RD_CARE_TRUANCY_REPORT_BADGE_V1/);
 assert.match(app,/RD_CARE_TRUANCY_REPORT_NAV_V1/);
 assert.match(app,/rdRefreshTruancyReportCount/);
 assert.match(app,/api\/truancy-report\/count/);
 assert.match(app,/truancyReport:Math\.max\(0,Number\(state\.truancyReportCount\|\|0\)\)/);
 assert.match(app,/if\(requested==='truancyReport'&&state\.truancyReportAccess\?\.allowed\)/);
 assert.match(app,/if\(state\.truancyBadgeUser!==state\.user\?\.id\)/);
 // The old pending-review refresh must not overwrite the new report counter.
 assert.match(app,/querySelectorAll\('\[data-rd-menu-count="advisorCenter"\],\[data-rd-menu-count="alerts"\]'\)/);
 assert.match(app,/querySelectorAll\('\[data-rd-menu-count="truancyReport"\]'\)/);
 // Existing notification tab handlers can run independently of optional badges.
 assert.match(app,/typeof rdRefreshTruancyReportCount==='function'/);
 assert.match(mobile,/RD_CARE_TRUANCY_REPORT_BADGE_V1/);
 assert.match(mobile,/id==='alerts'\|\|id==='truancyReport'/);
 assert.match(mobile,/data-rd-menu-count/);
 assert.equal(Live.cleanLiveUi('mobile-nav.js',mobile),mobile);
 for(const [name,source] of [['app.js',app],['mobile-nav.js',mobile]]){
  const check=cp.spawnSync(process.execPath,['--input-type=module','--check'],{
   input:source,encoding:'utf8',timeout:15000
  });
  assert.equal(check.status,0,name+': '+(check.stderr||'unknown JS syntax error'));
 }
});

test('recent truancy count is SQL-scoped to the teacher room; admin is schoolwide',async()=>{
 const originals={one:D.one,rows:D.rows},queries=[];
 D.one=async(_db,sql,args=[])=>{
  queries.push({sql,args,kind:'one'});
  if(sql.includes('personnel_profiles'))return {source_role:'3',position_code:'3'};
  if(sql.includes('COUNT(*) AS events'))return {events:4};
  throw Error('unexpected one:'+sql);
 };
 D.rows=async(_db,sql,args=[])=>{
  queries.push({sql,args,kind:'rows'});
  if(sql.includes('FROM classrooms c'))return [{id:10,grade:3,room:8,label:'ม.3/8'}];
  throw Error('unexpected rows:'+sql);
 };
 try{
  const adviser=await Report.count({}, {id:77,role:'teacher'});
  assert.equal(adviser.count,4);
  assert.equal(adviser.read_only,true);
  assert.equal(adviser.period_days,30);
  assert.equal(adviser.scope,'assigned_rooms');
  const teacherQuery=queries.find(x=>x.sql.includes('COUNT(*) AS events'));
  assert.match(teacherQuery.sql,/classroom_advisors a/);
  assert.match(teacherQuery.sql,/a\.teacher_id=\?/);
  assert.ok(teacherQuery.args.some(x=>String(x)==='77'));
  assert.doesNotMatch(teacherQuery.sql,/\bAND\s+AND\b/i);
  queries.length=0;
  const admin=await Report.count({}, {id:1,role:'admin'});
  assert.equal(admin.scope,'school');
  const adminQuery=queries.find(x=>x.sql.includes('COUNT(*) AS events'));
  assert.doesNotMatch(adminQuery.sql,/classroom_advisors a/);
  assert.match(adminQuery.sql,/b\.source='truancy'/);
  assert.match(adminQuery.sql,/b\.is_void=0/);
  assert.ok(!queries.some(x=>/\bINSERT\b|\bUPDATE\b|\bDELETE\b/i.test(x.sql)));
  await assert.rejects(()=>Report.count({}, {id:50,role:'guardian'}),/truancy_report_forbidden/);
 }finally{D.one=originals.one;D.rows=originals.rows}
});

test('new count API preserves authenticated GET-only staff bridge',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 assert.match(server,/uri\.pathname==='\/api\/legacy-preview\/truancy-report\/count'&&req\.method==='GET'/);
 assert.match(bridge,/method==='GET'&&route==='truancy-report\/count'/);
 assert.match(bridge,/upstream\('legacy-preview\/truancy-report\/count'\)/);
});
