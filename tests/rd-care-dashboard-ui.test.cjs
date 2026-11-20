'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Dashboard=require('../src/rd-care-dashboard-ui.cjs');
const LiveUI=require('../src/legacy-live-ui.cjs');
const base=path.resolve(__dirname,'..');
const original=fs.readFileSync(path.join(base,'legacy-original-web/app.js'),'utf8');
const css=fs.readFileSync(path.join(base,'src/legacy-professional-ui.css'),'utf8');
const available={
 rooms:48,students:1751,daily:1500,period:3420,absent_period:19,alerts:6,late:8,
 daily_statuses:{present:1392,late:22,leave:45,absent:41},
 daily_trend:[{date:'2026-11-09',present:1392,late:22,leave:45,absent:41}],
 verified_source:'mariadb_committed_records',day:'2026-11-09'
};
function render(role,stats=available,opts={}){
 const patched=Dashboard.patchDashboard(original);
 assert.match(patched,/RD_CARE_DASHBOARD_V1/);
 assert.equal(Dashboard.patchDashboard(patched),patched);
 const begin=patched.indexOf('function dashboardCount(');
 const end=patched.indexOf('let attendanceRequestId=0;',begin);
 assert.ok(begin>0&&end>begin);
 let mounted='',filters=0;
 const nav=[],buttons=[];
 const state={
  tab:'dashboard',date:opts.date||'2026-11-09',
  stats,
  user:{id:role==='admin'?1:7,role,display_name:'ผู้ใช้งาน <ตัวอย่าง>',
   student_affairs:opts.studentAffairs?1:0},
  advisorToday:opts.advisorToday===false?null:{items:[{id:14,label:'ม.1/1',students:35,checked:25}]},
  advisorTodayUnavailable:Boolean(opts.unavailable)
 };
 const context={
  state,
  dateToday:()=>opts.today||'2026-11-09',
  roleName:()=>role==='admin'?'ผู้ดูแลระบบ':role==='staff'?'ฝ่ายกิจการนักเรียน':'ครู',
  canTeach:()=>['teacher','staff'].includes(role),
  esc:s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),
  formatThaiDate:s=>s,
  teacherDailyWorkMarkup:(_summary,{unavailable})=>
   unavailable?'<section data-test="work-unavailable">โหลดงานไม่สำเร็จ</section>':
    '<section data-test="work">ห้องที่ปรึกษา</section>',
  filters:()=>'<form id="dashboardFilters"><input type="date"></form>',
  mount:value=>mounted=value,
  bindFilters:()=>{filters++},
  $:()=>null,
  $$:selector=>selector==='[data-quick-tab]'?buttons:[],
  safeRun:callback=>callback(),
  showTab:tab=>{nav.push(tab)},
  loadDashboard:()=>{},
  toast:()=>{},
  console
 };
 vm.runInNewContext(patched.slice(begin,end)+'\nrenderDashboard();',context,
  {timeout:1500});
 return {html:mounted,filters,nav,buttons,context};
}
test('original app is immutable and RD Care patched rendering keeps all existing event binding',()=>{
 assert.match(original,/function renderDashboard\(\)/);
 assert.doesNotMatch(original,/RD_CARE_DASHBOARD_V1/);
 const adapted=LiveUI.cleanLiveUi('app.js',original);
 assert.match(adapted,/RD_CARE_DASHBOARD_V1/);
 assert.match(adapted,/bindFilters\(loadDashboard\)/);
 assert.match(adapted,/\[data-quick-tab\]/);
 assert.match(adapted,/\[data-daily-room\]/);
 const second=LiveUI.cleanLiveUi('app.js',adapted);
 assert.equal(second,adapted,'patch must be idempotent');
});
test('daily statuses, review queue and schoolwide totals render exact verified API values',()=>{
 const x=render('admin');
 assert.ok(x.html.includes('RD Care'));
 assert.ok(x.html.includes('1,392'));
 assert.ok(x.html.includes('1,751'));
 assert.ok(x.html.includes('3,420'));
 assert.ok(x.html.includes('>22<'));
 assert.ok(x.html.includes('>45<'));
 assert.ok(x.html.includes('>41<'));
 assert.ok(x.html.includes('>6<'));
 assert.match(x.html,/ทั้งโรงเรียน/);
 assert.match(x.html,/ไม่ใช่ข้อสรุปว่านักเรียนหนีเรียน/);
 assert.match(x.html,/class="rd-care-dash-trend"/);
 assert.match(x.html,/id="rdCareAttendanceShare"/);
 assert.match(x.html,/rd-care-dash-ring[\s\S]*?<strong>1,500<\/strong>/);
 assert.match(x.html,/id="dashboardFilters"/);
 assert.doesNotMatch(x.html,/ratsada-campus\.webp/);
 assert.match(x.html,/id="refreshDashboard"/);
 assert.match(x.html,/href="#rdCareDashboardDates"/);
 assert.match(x.html,/<aside class="rd-care-dash-column" aria-label="งานติดตามและตัวกรอง">/);
 assert.ok(x.html.indexOf('rdCareOverviewTitle')<x.html.indexOf('rdCareTrendsTitle'));
 assert.equal(x.filters,1);
 assert.doesNotMatch(x.html,/ผู้ใช้งาน <ตัวอย่าง>/);
 assert.match(x.html,/ผู้ใช้งาน &lt;ตัวอย่าง&gt;/);
});
test('missing fields remain unknown, not fabricated as a count of zero',()=>{
 const x=render('teacher',{rooms:1,students:undefined,daily:null,
  daily_statuses:{present:0,late:null}});
 assert.match(x.html,/สถานะการมาเรียนวันนี้/);
 assert.match(x.html,/นักเรียนในทะเบียน[\s\S]*?—/);
 assert.match(x.html,/บันทึกรายวัน[\s\S]*?—/);
 assert.match(x.html,/มาเรียน[\s\S]*?>0</);
 assert.match(x.html,/rd-care-dash-ring[\s\S]*?<strong>—<\/strong>/);
 assert.ok((x.html.match(/>—</g)||[]).length>=5);
});
test('dashboard calendar highlights the selected date, marks today and disables future dates',()=>{
 const x=render('admin',available,{date:'2028-02-27',today:'2028-02-28'});
 assert.match(x.html,/id="rdCareDashboardCalendar"[^>]*aria-label="กุมภาพันธ์ 2571"/);
 assert.match(x.html,/data-dashboard-date="2028-02-27"[^>]*aria-pressed="true">27<\/button>/);
 assert.match(x.html,/data-dashboard-date="2028-02-28"[^>]*aria-pressed="false" aria-current="date">28<\/button>/);
 assert.match(x.html,/data-dashboard-date="2028-02-29"[^>]*aria-pressed="false" disabled>29<\/button>/);
 assert.doesNotMatch(x.html,/data-dashboard-date="2028-02-30"/);
});
test('teacher and Student Affairs receive assigned-room work before schoolwide indicators',()=>{
 const t=render('teacher');
 const a=render('staff',available,{studentAffairs:true});
 for(const x of [t,a]){
  assert.ok(x.html.indexOf('data-test="work"')<x.html.indexOf('rdCareAttendanceTitle'));
  assert.match(x.html,/data-quick-tab="myTimetable"/);
  assert.match(x.html,/data-quick-tab="attendance"/);
  assert.match(x.html,/data-quick-tab="periodAttendance"/);
  assert.doesNotMatch(x.html,/data-quick-tab="portalGuardianAccounts"/);
 }
 assert.match(a.html,/data-quick-tab="studentAffairs"/);
 assert.doesNotMatch(t.html,/data-quick-tab="studentAffairs"/);
});
test('admin has appropriate management shortcuts but not an invented staff timetable',()=>{
 const x=render('admin');
 assert.match(x.html,/data-quick-tab="adminStudents"/);
 assert.match(x.html,/data-quick-tab="schoolSettings"/);
 assert.match(x.html,/data-quick-tab="portalGuardianAccounts"/);
 assert.match(x.html,/data-quick-tab="studentAffairs"/);
 assert.doesNotMatch(x.html,/data-quick-tab="myTimetable"/);
 assert.doesNotMatch(x.html,/data-test="work"/);
});
test('failed adviser room summary is explicit, and dashboard never presents missing work as completed',()=>{
 const x=render('teacher',available,{unavailable:true});
 assert.match(x.html,/data-test="work-unavailable"/);
 assert.match(x.html,/โหลดงานไม่สำเร็จ/);
 assert.match(x.html,/ข้อมูลภาพรวมทั้งโรงเรียน/);
});
test('Dashboard CSS supports touch devices, large desktops, dark mode and keyboard controls',()=>{
 assert.match(css,/RD Care Dashboard v1/);
 for(const word of ['.rd-care-dashboard','.rd-care-dash-daily',
  '.rd-care-dash-board','.rd-care-dash-trend-bars','.rd-care-dash-shortcuts','.rd-care-dash-stat',
  '.rd-care-dash-date-filter','.rd-care-dash-note',
  '.rd-care-dash-more>summary:focus-visible','[data-theme="dark"]']){
  assert.ok(css.includes(word),'style missing: '+word);
 }
 assert.match(css,/@container \(min-width: 810px\)/);
 assert.match(css,/writing-mode:\s*vertical-lr/);
 assert.match(css,/@media\(max-width:780px\)/);
 assert.match(css,/@media\(max-width:420px\)/);
 assert.doesNotMatch(css.split('/* RD Care Dashboard v1')[1],
  /\b(?:display\s*:\s*none|pointer-events\s*:\s*none)\b/);
});
test('attendance trend exposes exact daily counts under strict style CSP',()=>{
 const chart=Dashboard.renderAttendanceCharts({daily_trend:[
  {date:'2026-11-07',present:0,late:0,leave:0,absent:0},
  {date:'2026-11-08',present:1,late:null,leave:0,absent:0},
  ...available.daily_trend
 ]});
 assert.match(chart,/<time datetime="2026-11-07"[^>]*>07\/11<\/time>/);
 assert.match(chart,/มาเรียน 1,392 · ขาด 41 · มาสาย 22 · ลา 45/);
 assert.match(chart,/<strong>1,500<\/strong>\s*<meter min="0" max="1500" value="1500"/);
 assert.match(chart,/<meter min="0" max="1500" value="0"/);
 assert.doesNotMatch(chart,/2026-11-08|\sstyle=|<script/i);
 assert.match(Dashboard.renderAttendanceCharts({}),/ยังไม่มีข้อมูลแนวโน้มการเช็กชื่อ/);
 const adapted=Dashboard.patchDashboard(original);
 assert.doesNotMatch(adapted,/from '\.\/dashboard-charts\.js'/);
 assert.match(adapted,/function renderAttendanceCharts\(stats\)/);
});
