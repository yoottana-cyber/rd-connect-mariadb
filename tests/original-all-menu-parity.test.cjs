'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),root=path.resolve(__dirname,'..');
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
const html=read('public/index.html'),app=read('public/app.js'),server=read('src/server.cjs');
const sandbox={window:{},location:{origin:'https://ratsada.ac.th'}};
vm.runInNewContext(read('public/rd-original-menus.js'),sandbox,{filename:'rd-original-menus.js'});
const menus=sandbox.window.RDOriginalMenus;
const me={id:2,role:'teacher',display_name:'คุณครูตัวอย่าง'},rooms=[{id:1,label:'ม.1/1'}];
const state={me,rooms,date:'2026-11-04',roomId:1,timetableId:31,page:'daily'};
const context=(page=state)=>{const result={html:''};return {state:page,ROOT:()=>'/web/rd-connect-rebuild-lab/',shell:markup=>{result.html=markup},result}};
const learner={student_id:4,id:4,roll_no:3,student_no:'A1001',full_name:'นักเรียนตัวอย่าง',status:'absent',daily_status:'leave',merit:3,conduct:10,adjustment:2};
test('original CSS stack uses exactly the same 19-file link sequence as SQLite app',()=>{
 const names=['app.css','thai-date-picker.css','theme.css','reference-ui.css','charts.css','login.css',
 'smart-school-ui.css','period-center.css','mobile-app.css','teacher-daily-work.css','late-gate.css',
 'admin-settings.css','student-statistics.css','portal-mobile.css','student-affairs.css',
 'score-recording.css','teacher-score-monitor.css','school-settings.css','rd-design-system.css'];
 const found=[...html.matchAll(/href="\.\/rd-original-([^?"]+)\?v=legacy-full-menu-20261104"/g)].map(x=>x[1]).filter(x=>x!=='adapter.css');
 assert.deepEqual(found,names);
 for(const file of names){
  const content=read('public/rd-original-'+file);assert.ok(content.length>500,file);
  assert.ok(server.includes("'/rd-original-"+file+"':'rd-original-"+file+"'"));
 }
});
test('native RD CONNECT attendance pill buttons preserve original status options and exact student ids',()=>{
 const c=context();menus.daily(c,[learner]);const s=c.result.html;
 for(const marker of ['class="student"','student-name','student-sub','class="pills"','pill absent',
 'data-attendance-pick="4:absent"','data-status-option="late"','data-student="4"',
 'status-select','attendance-list','ยืนยันและบันทึกทั้งห้อง'])
  assert.ok(s.includes(marker),marker);
 assert.match(s,/นักเรียนตัวอย่าง/);
 assert.ok(!s.includes('<script'));
});
test('period attendance renders original read-only daily reference and independent period status',()=>{
 const c=context();menus.period(c,[learner],[{id:31,teacher_id:2,period_start:2,period_end:3,
  classroom_label:'ม.1/1',subject:'วิทยาศาสตร์',subject_code:'ว11101'}]);
 const s=c.result.html;
 for(const marker of ['daily-class-overview','daily-student-badge','daily-watch-students','รายวัน:',
 'data-attendance-pick="4:absent"','รายวิชาและคาบเรียน','หนีเรียน','selected'])
  assert.ok(s.includes(marker),marker);
 assert.ok(s.indexOf('daily-class-overview')<s.indexOf('attendance-list'));
});
test('timetable renders original stacked cards plus safe edit archive actions',()=>{
 const c=context();menus.timetable(c,[{id:31,day_of_week:3,period_start:2,period_end:3,
  classroom_label:'ม.1/1',subject:'วิทยาศาสตร์',subject_code:'ว11101',teacher_name:'ครูตัวอย่าง'}]);
 assert.match(c.result.html,/edit-timetable:31/);
 assert.match(c.result.html,/archive-timetable:31/);
 assert.match(c.result.html,/data-form="timetable"/);
 assert.match(c.result.html,/วันสอน/);
});
test('behavior and merit preserve original separated score workflows without requiring raw DB ID typing',()=>{
 const rules=[{id:1,code:'A',category:'minor',title:'ไม่ส่งงาน',points:5}];
 let c=context({...state,page:'behavior'});menus.behavior(c,[learner],rules,false);
 assert.match(c.result.html,/name="student_id" data-student-select/);
 assert.match(c.result.html,/data-student-search/);
 assert.match(c.result.html,/name="kind"/);
 assert.match(c.result.html,/value="incident"/);
 assert.match(c.result.html,/ประวัติ/);
 c=context({...state,page:'merit'});menus.behavior(c,[learner],rules,true);
 assert.match(c.result.html,/value="merit"/);
 assert.doesNotMatch(c.result.html,/value="incident"/);
});
test('late screen keeps permanent QR workflow and a printable visitor view without unsafe query',()=>{
 const c=context();menus.late(c,[{full_name:'นักเรียนตัวอย่าง',arrived_at:'08:11',classroom_label:'ม.1/1'}]);
 assert.match(c.result.html,/api\/late\/qr.svg/);
 assert.match(c.result.html,/print-late-qr/);
 assert.match(c.result.html,/รายการมาสายวันที่/);
});
test('portal history uses original green cards, daily and period records with escaped user data',()=>{
 const c=context({...state,me:{id:11,role:'guardian',display_name:'ผู้ปกครอง'},page:'history',historyStudent:4});
 menus.records(c,{student:{full_name:'นักเรียน <b>ตัวอย่าง',student_no:'A1001'},
  daily:[{school_date:'2026-11-04',status:'absent'}],
  period:[{school_date:'2026-11-04',subject:'คณิตศาสตร์',period_start:1,status:'present'}],
  score:{totals:{merit:5,conduct:10,adjustment:2,remaining:8},ledger:[],incidents:[]}},[4]);
 assert.match(c.result.html,/rd-portal-card/);
 assert.match(c.result.html,/rd-original-score-cards/);
 assert.match(c.result.html,/ประวัติการเข้าเรียนรายวัน/);
 assert.match(c.result.html,/นักเรียน &lt;b&gt;ตัวอย่าง/);
 assert.doesNotMatch(c.result.html,/<b>ตัวอย่าง/);
});
test('all original menu pages use the current authorized MariaDB endpoints, not old Worker API',()=>{
 const map=['/api/attendance/daily','/api/attendance/period','/api/timetable','/api/behavior/monitor',
 '/api/late/queue','/api/students/'];
 for(const endpoint of map)assert.ok(app.includes(endpoint),endpoint);
 assert.match(app,/window\.RDOriginalMenus\.daily/);
 assert.match(app,/window\.RDOriginalMenus\.period/);
 assert.match(app,/window\.RDOriginalMenus\.behavior/);
 assert.match(app,/window\.RDOriginalMenus\.records/);
 assert.match(app,/data-attendance-pick/);
 assert.match(app,/updateAttendanceSummary/);
 assert.ok(!app.includes('rd-care.pages.dev'));
});
test('new JS module loads before main app script with no unscoped browser API routes',()=>{
 assert.ok(html.indexOf('rd-original-menus.js')<html.indexOf('<script src="./app.js'));
 assert.match(server,/'\/rd-original-menus\.js':'rd-original-menus\.js'/);
});
