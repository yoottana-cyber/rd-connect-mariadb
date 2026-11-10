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
