'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const Dashboard=require('../src/rd-care-dashboard-ui.cjs');
const Guard=require('../src/rd-care-navigation-guard.cjs');
const Executive=require('../src/rd-care-executive-navigation.cjs');
const Pilot=require('../src/rd-care-face-pilot-adapter.cjs');

const originalGuard=Guard.patchStaffNavigation(Dashboard.patchDashboard(source));
const executive=Executive.patch('app.js',originalGuard);
function routeAllowed(source,role,affairs=0){
 const begin=source.indexOf('function allowedStaffTab(tab){');
 const end=source.indexOf('\n}',begin);
 assert.ok(begin!==-1&&end>begin,'compiled staff navigation guard exists');
 const definition=source.slice(begin,end+2);
 const state={user:{role,student_affairs:affairs}};
 const getNavigation=()=>[['dashboard','หน้าหลัก','🏠'],['attendance','เช็กชื่อรายวัน','📅']];
 return new Function('state','staffNavigationItems',definition+'\nreturn allowedStaffTab;')(state,getNavigation);
}
test('reproduces original bug: compiling nav before Face Pilot does not authorize displayed pilot',()=>{
 assert.match(executive,/RD_CARE_STAFF_NAV_GUARD_V1/);
 assert.match(executive,/RD_CARE_EXECUTIVE_NAV_V1/);
 assert.equal(routeAllowed(executive,'admin')('facePilot'),false);
 assert.equal(routeAllowed(executive,'admin')('attendance'),true);
});
test('V3 default pilot allows admin but denies teachers and remains fail-closed',()=>{
 const staff=Pilot.patch('app.js',executive,'admin');
 assert.match(staff,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(staff,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\)/);
 assert.equal(routeAllowed(staff,'admin')('facePilot'),true);
 for(const role of ['teacher','staff','affairs','guardian']){
  assert.equal(routeAllowed(staff,role)('facePilot'),false,role);
 }
 assert.equal(routeAllowed(staff,'teacher')('dashboard'),true);
 assert.equal(routeAllowed(staff,'teacher')('admin'),false);
 assert.equal(routeAllowed(staff,'admin')('nonexistent'),false);
 assert.equal(routeAllowed(staff,'admin')('periodCheckin'),false); // stub omits periodAttendance
 assert.equal(Pilot.patch('app.js',staff,'admin'),staff);
});
test('optional affairs mode checks the same role and assigned duty as the pilot page',()=>{
 const staff=Pilot.patch('app.js',executive,'all');
 assert.equal(routeAllowed(staff,'admin')('facePilot'),true);
 assert.equal(routeAllowed(staff,'affairs')('facePilot'),true);
 assert.equal(routeAllowed(staff,'teacher',1)('facePilot'),true);
 assert.equal(routeAllowed(staff,'staff',1)('facePilot'),true);
 assert.equal(routeAllowed(staff,'teacher',0)('facePilot'),false);
 assert.equal(routeAllowed(staff,'staff',0)('facePilot'),false);
 assert.match(staff,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\|\|state\.user\?\.role==='affairs'\|\|Number\(state\.user\?\.student_affairs\)===1\)/);
 assert.equal(routeAllowed(staff,'teacher',0)('attendance'),true);
});
test('pilot refuses to install when compiled guard is absent or its anchor changed',()=>{
 assert.equal(Pilot.patch('app.js',source,'admin'),source);
 const broken=executive.replace(Pilot.ALLOWED_STAFF_TAB,' return false;');
 assert.equal(Pilot.patch('app.js',broken,'admin'),broken);
 assert.doesNotMatch(broken,/RD_CARE_FACE_CAMERA_PILOT_V1/);
});
