'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=p=>fs.readFileSync(path.join(root,p),'utf8');
const Adapter=require('../src/rd-care-face-pilot-adapter.cjs');
const Dashboard=require('../src/rd-care-dashboard-ui.cjs');
const Tailwind=require('../src/rd-care-tailwind-shell.cjs');
const V3=require('../src/rd-care-app-shell-v3.cjs');
const NavigationGuard=require('../src/rd-care-navigation-guard.cjs');
const Executive=require('../src/rd-care-executive-navigation.cjs');
const Groups=require('../src/rd-care-navigation-categories.cjs');
const original=source('legacy-original-web/app.js');
const script=source('src/rd-care-face-pilot.js');
const css=source('src/rd-care-face-pilot.css');

test('face pilot adapter is opt-in and preserves live attendance navigation and roles',()=>{
 const base=V3.patch(Tailwind.patch('app.js',NavigationGuard.patchStaffNavigation(Dashboard.patchDashboard(original))));
 assert.match(base,/RD_CARE_STAFF_NAV_GUARD_V1/);
 assert.match(base,/RD_CARE_APP_SHELL_V3/);
 assert.equal(Adapter.patch('app.js',base,false),base);
 assert.equal(Adapter.patch('portal-entry.js',base,true),base);
 const admin=Adapter.patch('app.js',base,'admin');
 const pilotNav=admin.slice(admin.indexOf(Adapter.NAV),admin.indexOf(Adapter.NAV)+280);
 const pilotGuard=admin.slice(admin.indexOf("if(tab==='facePilot'){"),
   admin.indexOf("if(tab==='facePilot'){")+320);
 assert.match(pilotNav,/\(state\.user\?\.role==='admin'\)/);
 assert.doesNotMatch(pilotNav,/student_affairs|role==='affairs'/);
 assert.match(pilotGuard,/if\(!\(state\.user\?\.role==='admin'\)\)/);
 assert.doesNotMatch(pilotGuard,/student_affairs|role==='affairs'/);
 assert.equal(Adapter.patch('app.js',admin,'admin'),admin);
 const patched=Adapter.patch('app.js',base,true);
 assert.match(patched,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(patched,/state\.user\?\.role==='admin'/);
 assert.match(patched,/state\.user\?\.student_affairs/);
 assert.match(patched,/\['facePilot','ทดลองกล้องสแกนใบหน้า','📷'\]/);
 assert.match(patched,/if\(tab==='facePilot'\)/);
 assert.match(patched,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'/);
 assert.match(patched,/requested==='lateGate'\|\|requested==='facePilot'/);
 assert.match(patched,/window\.RDFacePilot\?\.stop\?\.\(\)/);
 assert.match(patched,/confirmAttendanceExit\(\)/);
 assert.match(patched,/api\('\/api\/legacy-preview\/student-search\?query='/);
 assert.match(patched,/loadAttendance\(\)/);
 assert.equal(Adapter.patch('app.js',patched,true),patched,'no duplicate menu or handler');
 assert.equal((patched.match(/if\(tab==='facePilot'\)/g)||[]).length,2,
  'one route guard and one page handler');
 assert.doesNotMatch(original,/RD_CARE_FACE_CAMERA_PILOT_V1/);
});
test('pilot composes after executive navigation without losing startup routes',()=>{
 const executive=Executive.patch('app.js',NavigationGuard.patchStaffNavigation(Dashboard.patchDashboard(original)));
 assert.match(executive,/RD_CARE_EXECUTIVE_NAV_V1/);
 assert.match(executive,/\(requested==='executive'&&state\.executiveAllowed\)/);
 assert.equal(executive.includes(Adapter.BOOT),false);
 assert.ok(executive.includes(Adapter.BOOT_EXEC));
 const admin=Adapter.patch('app.js',executive,'admin');
 assert.match(admin,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(admin,/requested==='lateGate'\|\|requested==='facePilot'\|\|/);
 assert.match(admin,/\(requested==='executive'&&state\.executiveAllowed\)/);
 assert.match(admin,/if\(!\(state\.user\?\.role==='admin'\)\)/);
 assert.match(admin,/\['facePilot','ทดลองกล้องสแกนใบหน้า','📷'\]/);
 assert.equal(Adapter.patch('app.js',admin,'admin'),admin);
 const affairs=Adapter.patch('app.js',executive,'all');
 assert.match(affairs,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(affairs,/role==='affairs'/);
 assert.match(affairs,/requested==='facePilot'/);
});
test('missing anchors fail closed without changing an existing application module',()=>{
 const sourceWithChangedNav=original.replace(Adapter.NAV,'const navs=[other];');
 assert.equal(Adapter.patch('app.js',sourceWithChangedNav,true),sourceWithChangedNav);
});
test('pilot uses only local video, browser-supported face boxes and manual read-only lookup',()=>{
 new vm.Script(script,{filename:'rd-care-face-pilot.js'});
 assert.match(script,/navigator\.mediaDevices\.getUserMedia/);
 assert.match(script,/audio:false/);
 assert.match(script,/typeof window\.FaceDetector==='function'/);
 assert.match(script,/\.detector\.detect\(video\)/);
 assert.match(script,/\.boundingBox/);
 assert.match(script,/getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/);
 assert.match(script,/visibilitychange/);
 assert.match(script,/pagehide/);
 assert.match(script,/MutationObserver/);
 assert.match(script,/active\.host\.isConnected/);
 assert.match(script,/current\.observer\?\.disconnect\(\)/);
 assert.match(script,/document\.hidden/);
 assert.match(script,/search\(q\)/);
 assert.match(script,/ไม่บันทึกการมาเรียน/);
 assert.match(script,/ยืนยันและแสดงชื่อบนกล้อง \(ทดลอง\)/);
 assert.match(script,/การเลือกนักเรียนและยืนยันด้านล่างเป็นการจำลองเท่านั้น/);
 assert.doesNotMatch(script,/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|MediaRecorder|toDataURL|toBlob|createImageBitmap|faceDescriptor|generateEmbedding|extractEmbedding/i);
 assert.doesNotMatch(script,/\/api\/attendance\/|\/api\/late\/|\/api\/behavior\/|\/api\/push\//);
});
test('staff nav categorizes pilot; CSS adapts to desktop and mobile without media storage',()=>{
 const group=Groups.GROUPS.find(x=>x.id==='attendance');
 assert.ok(group.pages.includes('facePilot'));
 assert.match(css,/\.rd-face-pilot-layout/);
 assert.match(css,/@media\(max-width:1100px\)/);
 assert.match(css,/@media\(max-width:780px\)/);
 assert.match(css,/\[data-rd-ui="v3"\]/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});

test('LIVE production Face Pilot callback injection produces parsable staff app JavaScript',()=>{
 // Test the actual generated JS: source adapters can be syntactically valid
 // while the app.js they inject is invalid (e.g. missing callback commas).
 const fixture='function facePilotProductionPage(){\n '+
  Adapter.NAV+"['attendance','เช็กชื่อ','📋']];\n"+
  Adapter.ALLOWED_STAFF_TAB+'\n'+Adapter.CLEANUP+'\n'+Adapter.SHOW+
  '\n'+Adapter.BOOT+'}\n}';
 const patched=Adapter.patch('app.js',fixture,'admin',true);
 assert.match(patched,/RD_CARE_FACE_CAMERA_PILOT_V1/);
 assert.match(patched,/preview:id=>api/);
 assert.match(patched,/approve:body=>api/);
 assert.match(patched,/revoke:body=>api/);
 assert.doesNotThrow(()=>new vm.Script(patched,{filename:'served-live-face-pilot-app.js'}));
});
