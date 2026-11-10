'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Guard=require('../src/rd-care-navigation-guard.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const originals=path.resolve(__dirname,'../legacy-original-web');
const staffOriginal=fs.readFileSync(path.join(originals,'app.js'),'utf8');
const mobileOriginal=fs.readFileSync(path.join(originals,'mobile-nav.js'),'utf8');
const served=Live.cleanLiveUi('app.js',staffOriginal);
const servedMobile=Live.cleanLiveUi('mobile-nav.js',mobileOriginal);
function stripModules(js){return js.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')}
function navigationFor(role,student_affairs=0){
 const begin=served.indexOf('function staffNavigationItems(){');
 const end=served.indexOf('function chrome(content){',begin);
 assert.ok(begin>=0&&end>begin,'role navigation helpers installed');
 const helper=served.slice(begin,end);
 const state={user:{id:7,role,student_affairs,display_name:'ROLE TEST'}};
 return new Function('state','canTeach',helper+
  '\nreturn {items:staffNavigationItems(),allowed:allowedStaffTab};')(
   state,()=>['teacher','staff'].includes(role));
}
test('LIVE staff and mobile routes install atomic navigation guards without altering original RAR files',()=>{
 assert.match(served,/RD_CARE_STAFF_NAV_GUARD_V1/);
 assert.match(servedMobile,/RD_CARE_STAFF_MOBILE_NAV_V1/);
 assert.equal(Live.cleanLiveUi('app.js',served),served);
 assert.equal(Live.cleanLiveUi('mobile-nav.js',servedMobile),servedMobile);
 assert.doesNotThrow(()=>new Function(stripModules(served)));
 assert.doesNotThrow(()=>new Function(stripModules(servedMobile)));
 assert.match(served,/if\(typeof allowedStaffTab==='function'&&!allowedStaffTab\(tab\)\)/);
 assert.match(served,/items\.filter\(\(\[tab\]\)=>allowedStaffTab\(tab\)\)/);
 assert.doesNotMatch(staffOriginal,/RD_CARE_STAFF_NAV_GUARD_V1/);
 assert.doesNotMatch(mobileOriginal,/RD_CARE_STAFF_MOBILE_NAV_V1/);
});
test('teacher/staff/admin role matrix drives sidebar, dashboard shortcuts and direct navigation',()=>{
 const admin=navigationFor('admin');
 const teacher=navigationFor('teacher');
 const staff=navigationFor('staff');
 const affairsTeacher=navigationFor('teacher',1);
 const affairsStaff=navigationFor('staff',1);
 for(const n of [admin,teacher,staff,affairsTeacher,affairsStaff]){
  const ids=n.items.map(x=>x[0]);
  assert.equal(new Set(ids).size,ids.length,'one entry per menu');
  for(const id of ids)assert.equal(n.allowed(id),true,id);
  assert.equal(n.allowed('periodCheckin'),true,'internal period attendance alias');
  assert.equal(n.allowed('not_real_tab'),false);
  assert.equal(n.allowed(''),false);
  assert.equal(n.allowed(null),false);
  assert.equal(n.allowed('__proto__'),false);
  assert.equal(n.allowed('notifications'),true,'notifications are part of main nav');
 }
 for(const id of ['admin','adminStudents','schoolSettings','studentStatistics',
  'portalStudentAccounts','portalGuardianAccounts','portalGuardianLinks','termSnapshots','timetableAudit']){
  assert.equal(admin.allowed(id),true,id);
  assert.equal(teacher.allowed(id),false,id);
  assert.equal(staff.allowed(id),false,id);
 }
 assert.equal(admin.allowed('myTimetable'),false,'admin must not see teacher timetable');
 assert.equal(teacher.allowed('myTimetable'),true);
 assert.equal(staff.allowed('myTimetable'),true);
 assert.equal(admin.allowed('studentAffairs'),true);
 assert.equal(teacher.allowed('studentAffairs'),false);
 assert.equal(staff.allowed('studentAffairs'),false);
 assert.equal(affairsTeacher.allowed('studentAffairs'),true);
 assert.equal(affairsStaff.allowed('studentAffairs'),true);
 assert.equal(admin.allowed('portalAccounts'),true,'legacy admin alias');
 assert.equal(teacher.allowed('portalAccounts'),false);
});
test('a denied tab is stopped before it mutates state or calls another handler',async()=>{
 const begin=served.indexOf('async function showTab(tab,{preserveDate=false}={}){');
 const end=served.indexOf('async function loadDashboard(){',begin);
 assert.ok(begin>=0&&end>begin);
 const showTabSource=served.slice(begin,end);
 const state={tab:'dashboard',date:'2026-11-10',user:{id:9,role:'teacher',student_affairs:0}};
 const nav=navigationFor('teacher');
 const warnings=[];
 const showTab=new Function('allowedStaffTab','toast',showTabSource+'\nreturn showTab;')(
  nav.allowed,(message,fail)=>warnings.push({message,fail}));
 await showTab('schoolSettings');
 assert.equal(state.tab,'dashboard');
 assert.equal(warnings.length,1);
 assert.equal(warnings[0].fail,true);
 assert.match(warnings[0].message,/ไม่มีสิทธิ์/);
});
test('mobile bar only renders actions from the same role-filtered navigation',()=>{
 const module=stripModules(servedMobile);
 const mobileMarkup=new Function('groupNavigation',module+'\nreturn mobileMarkup;')(
  items=>[{id:'all',label:'เมนู',icon:'•',items}]);
 for(const [role,affairs] of [['admin',0],['teacher',0],['staff',0],['staff',1]]){
  const nav=navigationFor(role,affairs);
  const content=mobileMarkup({navs:nav.items,user:{role,display_name:'TEST'},active:()=>false,pending:2});
  for(const id of [...content.matchAll(/data-tab="([^"]+)"/g)].map(x=>x[1]))
   assert.equal(nav.allowed(id),true,id+' must be in the main nav');
  assert.equal(content.includes('id="rdMobileSheet"'),true);
 }
 const reduced=mobileMarkup({navs:[['dashboard','หน้าหลัก','🏠'],['notifications','แจ้งเตือน','🔔']],
  user:{role:'teacher',display_name:'T'},active:()=>false,pending:0});
 assert.doesNotMatch(reduced,/data-tab="periodAttendance"/);
 assert.doesNotMatch(reduced,/data-tab="advisorCenter"/);
});
test('student and guardian portals remain separate from staff menu and account rights',()=>{
 const portal=Live.cleanLiveUi('portal-ui.js',
  fs.readFileSync(path.join(originals,'portal-ui.js'),'utf8'));
 assert.match(portal,/state\.account\.role==='guardian'/);
 assert.match(portal,/data-portal-child-picker/);
 assert.match(portal,/RD_CARE_PORTAL_DASHBOARD_V2/);
 for(const id of ['portalStudentAccounts','portalGuardianAccounts']){
  assert.doesNotMatch(portal,new RegExp('data-portal-open="'+id+'"'));
 }
 assert.doesNotThrow(()=>new Function(stripModules(portal)));
});
test('unknown legacy layout cannot be left partially guarded',()=>{
 const old='function chrome(content){}\nasync function showTab(tab){}';
 assert.equal(Guard.patchStaffNavigation(old),old);
 const mobile='export const oldNav=true;';
 assert.equal(Guard.patchMobileNavigation(mobile),mobile);
});
