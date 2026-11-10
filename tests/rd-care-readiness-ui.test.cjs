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
