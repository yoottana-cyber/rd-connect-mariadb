'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Live=require('../src/legacy-live-ui.cjs');
const Panel=require('../src/rd-care-readiness-ui.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const archived=fs.readFileSync(path.join(root,'app.js'),'utf8');
const served=Live.cleanLiveUi('app.js',archived);
const strip=js=>js.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');

test('live RD Care Dashboard includes admin-only on-demand health panel without modifying archived app',()=>{
 assert.match(served,/RD_CARE_DASHBOARD_V1/);
 assert.match(served,/RD_CARE_ADMIN_READINESS_PANEL_V1/);
 assert.match(served,/\$\{admin\?'<section class="rd-care-dash-section" aria-labelledby="rdCareReadinessTitle"/);
 assert.match(served,/id="rdCareReadinessRun"/);
 assert.match(served,/id="rdCareReadinessResult"/);
 assert.match(served,/await api\('\/api\/admin\/rd-care\/readiness'\)/);
 assert.match(served,/document\.createElement\('p'\)/);
 assert.match(served,/line\.textContent=/);
 assert.match(served,/button\.disabled=true/);
 assert.equal(Panel.patch(served),served);
 assert.equal(Live.cleanLiveUi('app.js',served),served);
 assert.doesNotThrow(()=>new Function(strip(served)));
 assert.doesNotMatch(archived,/RD_CARE_ADMIN_READINESS_PANEL_V1/);
});
function dashboard(role){
 const start=served.indexOf('function renderDashboard(){');
 const end=served.indexOf('let attendanceRequestId=0;',start);
 assert.ok(start>=0&&end>start);
 let html='';
 const state={tab:'dashboard',date:'2026-11-10',
  user:{id:1,role,display_name:'Test User'},stats:{rooms:48,students:1751},advisorToday:null};
 const $=()=>null,$$=()=>[],safeRun=fn=>fn();
 const create=new Function('state','mount','$','$$','safeRun','api',
  'bindFilters','loadDashboard','canTeach','dateToday','roleName','esc',
  'formatThaiDate','teacherDailyWorkMarkup','renderAttendanceCharts','filters','toast','showTab','allowedStaffTab',
  served.slice(start,end)+'\nreturn renderDashboard;');
 const render=create(state,x=>{html=x},$,$$,safeRun,async()=>({}),
  ()=>{},()=>{},()=>role==='teacher',()=> '2026-11-10',
  ()=>role==='admin'?'ผู้ดูแลระบบ':'ครู',String,x=>x,()=>'',()=>'',()=>'',()=>{},()=>{},()=>true);
 render();
 return html;
}
test('health check card is visible only to admin, not teacher, staff, student or guardian',()=>{
 assert.match(dashboard('admin'),/id="rdCareReadinessRun"/);
 for(const role of ['teacher','staff','student','guardian'])
  assert.doesNotMatch(dashboard(role),/id="rdCareReadinessRun"/);
});
test('dashboard report only runs on a button click; rendering the dashboard does not fetch readiness',()=>{
 const start=served.indexOf('function renderDashboard(){');
 const end=served.indexOf('let attendanceRequestId=0;',start);
 const code=served.slice(start,end);
 assert.match(code,/\$\('#rdCareReadinessRun'\)\?\.addEventListener\('click'/);
 assert.match(code,/if\(!target\.isConnected\|\|state\.tab!=='dashboard'\)return/);
 assert.match(code,/line\.textContent=/);
 assert.doesNotMatch(code,/target\.innerHTML=/);
 assert.doesNotMatch(code,/setInterval\(|setTimeout\(/);
});
test('unknown dashboard layout remains unchanged to avoid corrupting an older live release',()=>{
 const old='function renderDashboard(){ return true }';
 assert.equal(Panel.patch(old),old);
});


test('on-demand Admin report renders WARN counts, missing rows and explanations as safe text',async()=>{
 const start=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const end=served.indexOf(" $('#refreshDashboard')?.addEventListener",start);
 assert.ok(start>0&&end>start);
 const listeners=new Map(),target={isConnected:true,textContent:'',nodes:[],
  append(node){this.nodes.push(node)}};
 const button={isConnected:true,disabled:false,addEventListener(type,fn){listeners.set(type,fn)}};
 const select=id=>id==='#rdCareReadinessRun'?button:id==='#rdCareReadinessResult'?target:null;
 const report={readiness:'WARNINGS_PRESENT',check_summary:{PASS:1,WARN:1,FAIL:0,UNKNOWN:1},
  checks:[
   {id:'ACTIVE_ROSTER',status:'PASS',detail:{students:1751,classrooms:48}},
   {id:'PORTAL_LINK_COVERAGE',status:'WARN',
    detail:{students_without_student_account:551,students_without_linked_guardian:651}},
   {id:'SCHEMA_CHECKSUM',status:'UNKNOWN',detail:{reason:'checksum_not_recorded'}}
  ]};
 let calls=0;
 const api=async url=>{assert.equal(url,'/api/admin/rd-care/readiness');calls++;return report};
 const runtime=new Function('$','safeRun','api','state','document',served.slice(start,end));
 runtime(select,fn=>fn(),api,{tab:'dashboard'},{createElement:()=>({textContent:''})});
 assert.equal(calls,0,'not automatically fetched on dashboard render');
 await listeners.get('click')();
 assert.equal(calls,1);
 assert.equal(button.disabled,false);
 assert.match(target.textContent,/มีรายการควรตรวจเพิ่มเติม/);
 assert.match(target.nodes[0].textContent,/ผ่าน 1 .* ควรตรวจ 1 .* ยังตรวจไม่ได้ 1/);
 assert.match(target.nodes[1].textContent,/รหัสโครงสร้างฐานข้อมูล — UNKNOWN/);
 assert.match(target.nodes[1].textContent,/ยังไม่มีรหัสโครงสร้างฐานข้อมูลที่บันทึกไว้/);
 assert.match(target.nodes[2].textContent,/นักเรียนที่ยังไม่มีบัญชี: 551/);
 assert.match(target.nodes[2].textContent,/นักเรียนที่ยังไม่มีผู้ปกครองเชื่อม: 651/);
 assert.equal(target.nodes.some(n=>Object.hasOwn(n,'innerHTML')),false);
});


test('health panel reveals safe HTTP status and actionable remedy instead of a generic error',async()=>{
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const finish=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 assert.ok(begin>0&&finish>begin);
 const cases=[
  [404,/HTTP 404.*src\/server\.cjs/],
  [403,/HTTP 403.*สิทธิ์ Admin/],
  [500,/HTTP 500.*Error Log/],
  [502,/HTTP 502.*Node\.js/],
  [0,/ไม่สามารถติดต่อ API ได้/]
 ];
 for(const [status,pattern] of cases){
  const listeners=new Map();
  const target={isConnected:true,textContent:'',append(){}};
  const button={isConnected:true,disabled:false,addEventListener(type,fn){listeners.set(type,fn)}};
  const ui=new Function('$','safeRun','api','state','document',
   served.slice(begin,finish));
  const err=new Error('PRIVATE_SERVER_DETAIL_DO_NOT_SHOW');
  if(status)err.httpStatus=status;
  ui(id=>id==='#rdCareReadinessRun'?button:id==='#rdCareReadinessResult'?target:null,
   fn=>fn(),async()=>{throw err},{tab:'dashboard'},{createElement:()=>({})});
  assert.equal(listeners.has('click'),true);
  await listeners.get('click')();
  assert.match(target.textContent,pattern);
  assert.doesNotMatch(target.textContent,/PRIVATE_SERVER_DETAIL_DO_NOT_SHOW/);
  assert.equal(button.disabled,false);
 }
});


test('Admin can inspect active rooms missing advisers on demand, then open staff administration',async()=>{
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const finish=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 assert.ok(begin>0&&finish>begin);
 const node=tag=>({
  tag,textContent:'',isConnected:true,disabled:false,style:{},children:[],events:{},
  setAttribute(name,value){this[name]=value},
  addEventListener(name,handler){this.events[name]=handler},
  append(child){this.children.push(child)}
 });
 const target=node('div'),run=node('button'),navigation=[];
 const payload={readiness:'WARNINGS_PRESENT',
  check_summary:{PASS:12,WARN:1,FAIL:0,UNKNOWN:0},
  checks:[{id:'ADVISOR_ACCESS_LINKS',status:'WARN',
   detail:{invalid_accounts:0,rooms_without_active_advisors:2}}]};
 const calls=[];
 const api=async endpoint=>{
  calls.push(endpoint);
  if(endpoint==='/api/admin/rd-care/readiness')return payload;
  if(endpoint==='/api/admin/rd-care/advisor-gaps')return {
   ok:true,report:'RD_CARE_ADVISOR_GAPS_READ_ONLY_V1',read_only:true,more:false,
   items:[{id:'44',label:'ม.1/2',grade:1,room:2},{id:'45',label:'<script>alert(1)</script>',grade:1,room:3}]
  };
  throw Error('unexpected '+endpoint);
 };
 const ui=new Function('$','safeRun','api','state','document','showTab',served.slice(begin,finish));
 ui(id=>id==='#rdCareReadinessRun'?run:id==='#rdCareReadinessResult'?target:null,
  fn=>fn(),api,{tab:'dashboard'},{createElement:node},name=>navigation.push(name));
 assert.equal(calls.length,0);
 await run.events.click();
 assert.deepEqual(calls,['/api/admin/rd-care/readiness']);
 const gapsButton=target.children.find(x=>x.textContent==='ดูรายชื่อห้องที่ยังไม่มีครูที่ปรึกษา');
 assert.ok(gapsButton,'only the WARN check exposes a room list action');
 await gapsButton.events.click();
 assert.deepEqual(calls,['/api/admin/rd-care/readiness','/api/admin/rd-care/advisor-gaps']);
 const output=target.children[target.children.indexOf(gapsButton)+1];
 assert.match(output.textContent,/2 ห้อง/);
 const list=output.children.find(x=>x.tag==='ol');
 assert.deepEqual(list.children.map(x=>x.textContent),['ม.1/2','<script>alert(1)</script>']);
 assert.ok(list.style.maxHeight);
 const open=output.children.find(x=>x.tag==='button');
 assert.match(open.textContent,/ครูและระบบ/);
 await open.events.click();
 assert.deepEqual(navigation,['admin']);
 assert.equal(list.children.some(x=>Object.hasOwn(x,'innerHTML')),false);
});
test('room gap listing handles failed GET privately and leaves readiness report visible',async()=>{
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const finish=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 const node=tag=>({
  tag,textContent:'',isConnected:true,disabled:false,style:{},children:[],events:{},
  setAttribute(){},addEventListener(name,fn){this.events[name]=fn},
  append(x){this.children.push(x)}
 });
 const target=node('div'),btn=node('button');
 const ui=new Function('$','safeRun','api','state','document',served.slice(begin,finish));
 ui(id=>id==='#rdCareReadinessRun'?btn:id==='#rdCareReadinessResult'?target:null,
  fn=>fn(),async url=>{
   if(url.includes('/readiness'))return {readiness:'WARNINGS_PRESENT',check_summary:{WARN:1},
    checks:[{id:'ADVISOR_ACCESS_LINKS',status:'WARN',detail:{rooms_without_active_advisors:1}}]};
   const error=new Error('PRIVATE_MYSQL_HOST_NAME');
   error.httpStatus=403;throw error;
  },{tab:'dashboard'},{createElement:node});
 await btn.events.click();
 const gap=target.children.find(x=>x.tag==='button');
 assert.ok(gap);
 await gap.events.click();
 const output=target.children[target.children.indexOf(gap)+1];
 assert.match(output.textContent,/HTTP 403/);
 assert.doesNotMatch(output.textContent,/PRIVATE_MYSQL_HOST_NAME/);
 assert.equal(gap.disabled,false);
});


test('menu/API audit panel is visible only to Admin and runs only on click',async()=>{
 assert.match(dashboard('admin'),/id="rdCareMenuApiRun"/);
 for(const role of ['teacher','staff','student','guardian'])
  assert.doesNotMatch(dashboard(role),/id="rdCareMenuApiRun"/);
 const begin=served.indexOf(" $('#rdCareMenuApiRun')?.addEventListener('click',");
 const end=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 assert.ok(begin>0&&end>begin);
 const node=tag=>({tag,textContent:'',isConnected:true,disabled:false,
  style:{},events:{},children:[],addEventListener(name,fn){this.events[name]=fn},
  append(x){this.children.push(x)}});
 const button=node('button'),target=node('div'),requests=[];
 const testAudit={report:'RD_CARE_MENU_API_STATIC_AUDIT_V1',total_routes:76,
  summary:{UNMAPPED_501:2,FORWARDED_BACKEND_UNVERIFIED:58,WRITE_NOT_EXECUTED:9,DYNAMIC_ROUTE_REVIEW:7},
  routes:[{route:'/api/no-handler',status:'UNMAPPED_501',files:['app.js']},
   {route:'<script>window.evil()</script>',status:'UNMAPPED_501',files:['report.js']},
   {route:'/api/dashboard',status:'FORWARDED_BACKEND_UNVERIFIED',files:['app.js']}]};
 const api=async url=>{requests.push(url);return testAudit};
 const run=new Function('$','safeRun','api','state','document',served.slice(begin,end));
 run(id=>id==='#rdCareMenuApiRun'?button:id==='#rdCareMenuApiResult'?target:null,
  fn=>fn(),api,{tab:'dashboard'},{createElement:node});
 assert.equal(requests.length,0);
 await button.events.click();
 assert.deepEqual(requests,['/api/admin/rd-care/menu-api-audit']);
 assert.match(target.textContent,/76 เส้นทาง/);
 assert.match(target.children[0].textContent,/เส้นทางอาจตอบ 501: 2/);
 const list=target.children.find(x=>x.tag==='ol');
 assert.ok(list);
 assert.equal(list.children.length,2);
 assert.equal(list.children[1].textContent,'<script>window.evil()</script> — report.js');
 assert.equal(list.children.some(x=>Object.hasOwn(x,'innerHTML')),false);
 assert.match(target.children.at(-1).textContent,/ไม่ได้บันทึกข้อมูลจริง/);
 assert.equal(button.disabled,false);
});
test('menu/API audit error is shown without leaking backend messages or secrets',async()=>{
 const begin=served.indexOf(" $('#rdCareMenuApiRun')?.addEventListener('click',");
 const end=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 const button={isConnected:true,disabled:false,addEventListener(_key,fn){this.click=fn}};
 const target={isConnected:true,textContent:'',append(){}};
 const run=new Function('$','safeRun','api','state','document',served.slice(begin,end));
 run(id=>id==='#rdCareMenuApiRun'?button:id==='#rdCareMenuApiResult'?target:null,
  fn=>fn(),async()=>{const e=new Error('MYSQL_PASSWORD=secret');e.httpStatus=500;throw e},
  {tab:'dashboard'},{createElement:()=>({})});
 await button.click();
 assert.match(target.textContent,/HTTP 500/);
 assert.doesNotMatch(target.textContent,/MYSQL_PASSWORD|secret/);
 assert.equal(button.disabled,false);
});


test('Admin menu/API panel lists all simulated writes in an expandable safe-text section',async()=>{
 const begin=served.indexOf(" $('#rdCareMenuApiRun')?.addEventListener('click',");
 const end=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 assert.ok(begin>0&&end>begin);
 const node=tag=>({
  tag,textContent:'',isConnected:true,disabled:false,
  style:{},events:{},children:[],
  append(child){this.children.push(child)},
  addEventListener(name,fn){this.events[name]=fn}
 });
 const button=node('button'),target=node('div');
 const response={
  total_routes:60,discovered_write_routes:3,
  summary:{UNMAPPED_501:0,FORWARDED_BACKEND_UNVERIFIED:20,WRITE_NOT_EXECUTED:2},
  write_contract_summary:{FORWARDED_METHOD_UNVERIFIED:1,
   INPUT_PERMISSION_OR_CONFIRMATION_GUARD:1,RETIRED_UI:1},
  routes:[
   {route:'/api/attendance',method:'POST',files:['app.js'],status:'WRITE_NOT_EXECUTED',
    write_contract:{status:'FORWARDED_METHOD_UNVERIFIED'}},
   {route:'/api/portal/late/qr',method:'POST',files:['portal-ui.js'],status:'WRITE_NOT_EXECUTED',
    write_contract:{status:'INPUT_PERMISSION_OR_CONFIRMATION_GUARD'}},
   {route:'<img src=x onerror=alert(1)>',method:'POST',files:['obsolete.js'],
    obsolete:true,status:'OBSOLETE_OR_INACTIVE_UI'}
  ]
 };
 const fn=new Function('$','safeRun','api','state','document',served.slice(begin,end));
 fn(id=>id==='#rdCareMenuApiRun'?button:id==='#rdCareMenuApiResult'?target:null,
  job=>job(),async()=>response,{tab:'dashboard'},{createElement:node});
 await button.events.click();
 assert.match(target.textContent,/จำลองเส้นทางบันทึก 3 รายการ/);
 assert.match(target.children[1].textContent,/ส่งต่อได้แต่ยังไม่ยืนยัน Backend 1/);
 const drawer=target.children.find(x=>x.tag==='details');
 assert.ok(drawer);
 assert.match(drawer.children[0].textContent,/ทั้ง 3 เส้นทาง/);
 const rows=drawer.children[1].children;
 assert.equal(rows.length,3);
 assert.match(rows[0].textContent,/ไม่ได้ทดสอบ Backend จริง/);
 assert.match(rows[1].textContent,/ข้อมูล สิทธิ์ หรือการยืนยันที่ถูกต้อง/);
 assert.equal(rows[2].textContent.includes('<img src=x onerror=alert(1)>'),true);
 assert.ok(rows.every(x=>!Object.hasOwn(x,'innerHTML')));
 assert.equal(button.disabled,false);
});


test('Admin can expand each failed health check to safe room/date/type/reference rows on demand',async()=>{
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const finish=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 const node=tag=>({
  tag,textContent:'',isConnected:true,disabled:false,style:{},children:[],events:{},
  setAttribute(name,value){this[name]=value},
  addEventListener(name,fn){this.events[name]=fn},
  append(...items){this.children.push(...items)}
 });
 const target=node('div'),run=node('button'),calls=[];
 const report={readiness:'REQUIRES_INVESTIGATION',check_summary:{FAIL:3,WARN:1},
  checks:[
   {id:'TRUANCY_ATTENDANCE_CONSISTENCY',status:'FAIL',detail:{records:2}},
   {id:'BEHAVIOR_SCORE_LEDGER',status:'FAIL',
    detail:{orphan_active_conduct_scores:1,incidents_with_score_mismatch:1}},
   {id:'QR_LATE_DAILY_STATUS',status:'WARN',detail:{records:1}},
   {id:'SCORE_ADJUSTMENT_BALANCE',status:'FAIL',detail:{students_with_conflict:1}}
  ]};
 const api=async endpoint=>{
  calls.push(endpoint);
  if(endpoint==='/api/admin/rd-care/readiness')return report;
  assert.match(endpoint,/^\/api\/admin\/rd-care\/integrity-details\?kind=/);
  return {ok:true,read_only:true,more:true,items:[{
   reference_id:'17',date:'2026-11-12',classroom:'<img src=x onerror=alert(1)>',issue:'period_missing'
  }]};
 };
 const runtime=new Function('$','safeRun','api','state','document',served.slice(begin,finish));
 runtime(id=>id==='#rdCareReadinessRun'?run:id==='#rdCareReadinessResult'?target:null,
  fn=>fn(),api,{tab:'dashboard'},{createElement:node});
 assert.equal(calls.length,0);
 await run.events.click();
 assert.deepEqual(calls,['/api/admin/rd-care/readiness']);
 const buttons=target.children.filter(x=>x.tag==='button'&&x.textContent.startsWith('ดูรายละเอียด:'));
 assert.equal(buttons.length,5);
 for(const button of buttons){
  assert.match(button.textContent,/ดูรายละเอียด:/);
  await button.events.click();
  assert.equal(button.disabled,false);
  const output=target.children[target.children.indexOf(button)+1];
  assert.match(output.textContent,/1 รายการ/);
  const wrapper=output.children.find(x=>x.tag==='div');
  const table=wrapper.children.find(x=>x.tag==='table');
  const head=table.children.find(x=>x.tag==='thead').children[0];
  assert.deepEqual(head.children.map(x=>x.textContent),['วันที่','ห้องเรียน','ประเภทปัญหา','รหัสอ้างอิง']);
  const cells=table.children.find(x=>x.tag==='tbody').children[0].children;
  assert.deepEqual(cells.map(x=>x.textContent),[
   '2026-11-12','<img src=x onerror=alert(1)>','ไม่มีเช็กชื่อรายคาบ','17'
  ]);
  assert.ok(output.children.some(x=>/50 รายการแรก/.test(x.textContent)));
  assert.equal(cells.some(x=>Object.hasOwn(x,'innerHTML')),false);
 }
 assert.deepEqual(calls.slice(1).sort(),[
  'adjustment','late','ledger_mismatch','ledger_orphans','truancy'
 ].map(kind=>'/api/admin/rd-care/integrity-details?kind='+kind).sort());
});
test('drilldown actions are omitted when check is healthy or still UNKNOWN',async()=>{
 const begin=served.indexOf(" $('#rdCareReadinessRun')?.addEventListener('click',");
 const finish=served.indexOf(" $('#refreshDashboard')?.addEventListener",begin);
 const node=tag=>({tag,textContent:'',isConnected:true,disabled:false,style:{},children:[],
  setAttribute(){},append(x){this.children.push(x)},addEventListener(name,fn){this[name]=fn}});
 const target=node('div'),btn=node('button');
 const runtime=new Function('$','safeRun','api','state','document',served.slice(begin,finish));
 runtime(id=>id==='#rdCareReadinessRun'?btn:id==='#rdCareReadinessResult'?target:null,
  fn=>fn(),async()=>({readiness:'REQUIRES_INVESTIGATION',check_summary:{PASS:1,UNKNOWN:1},
   checks:[
    {id:'TRUANCY_ATTENDANCE_CONSISTENCY',status:'PASS',detail:{records:0}},
    {id:'BEHAVIOR_SCORE_LEDGER',status:'UNKNOWN',detail:{orphan_active_conduct_scores:3}}
   ]}),{tab:'dashboard'},{createElement:node});
 await btn.click();
 assert.equal(target.children.filter(x=>x.tag==='button'&&x.textContent.startsWith('ดูรายละเอียด:')).length,0);
 assert.ok(target.children.some(x=>x.textContent==='คัดลอกสรุปผลตรวจ (ไม่รวมข้อมูลนักเรียน)'));
});
