'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Categories=require('../src/rd-care-navigation-categories.cjs');
const LiveUI=require('../src/legacy-live-ui.cjs');
const Preview=require('../src/legacy-preview.cjs');
const Inplace=require('../src/rd-care-personnel-inplace-refresh.cjs');
const original=name=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',name),'utf8');

function navModule(){
 let src=original('navigation-ui.js');
 src=LiveUI.addNotificationsNavigation('navigation-ui.js',src);
 src=Preview.patchStudentPhotoNavigation('navigation-ui.js',src);
 src=LiveUI.cleanLiveUi('navigation-ui.js',src);
 src=Categories.patch('navigation-ui.js',src);
 assert.match(src,/RD_CARE_MENU_CATEGORIES_20261117_V1/);
 assert.equal(Categories.patch('navigation-ui.js',src),src,'repeated patch does not duplicate groups');
 const code=src.replace(/^export /gm,'')+'\n;({NAV_GROUPS,groupNavigation,pageLocation,renderSidebarNavigation})';
 return vm.runInNewContext(code,{console});
}
test('all main menu pages belong to one clear category including new live pages',()=>{
 const ui=navModule();
 const groups=ui.NAV_GROUPS;
 assert.equal(groups.length,8);
 const pageIds=groups.flatMap(g=>Array.from(g.pages));
 assert.equal(new Set(pageIds).size,pageIds.length,'no page may be assigned to two groups');
 for(const tab of ['attendance','periodAttendance','late','lateGate','lateStatistics',
  'lateFollowups','behavior','adjustment','good','studentAffairs','studentPhotos',
  'studentHistory','portalStudentAccounts','portalGuardianAccounts',
  'portalGuardianLinks','executive','attendanceReports','notifications','admin'])
  assert.ok(pageIds.includes(tab),'unclassified page: '+tab);
 assert.equal(groups.find(g=>g.id==='lateness').label,'งานมาสายและติดตาม');
 assert.equal(groups.find(g=>g.id==='management').label,'ตั้งค่าและบริหารระบบ');
});
test('role-filtered sidebar and mobile share grouping without duplicate destinations',()=>{
 const {groupNavigation,pageLocation,renderSidebarNavigation}=navModule();
 const navs=[
  ['dashboard','หน้าหลัก','🏠'],['attendance','เช็กชื่อ','📅'],
  ['late','รายการมาสาย','⏰'],['late','รายการมาสาย','⏰'],
  ['lateFollowups','ติดตามมาสาย','🤝'],['good','ความดี','⭐'],
  ['portalStudentAccounts','บัญชีนักเรียน','🎓'],['executive','รายงานผู้บริหาร','📊'],
  ['notifications','แจ้งเตือน','🔔'],['admin','จัดการ','⚙️'],
  ['futurePage','รายการใหม่','🧩']
 ];
 const groups=groupNavigation(navs);
 const ids=Array.from(groups.flatMap(g=>g.items.map(x=>x[0])));
 assert.equal(ids.length,10);
 assert.equal(new Set(ids).size,10);
 assert.equal(groups.find(x=>x.id==='lateness').items.length,2);
 assert.equal(groups.find(x=>x.id==='other').items[0][0],'futurePage','future routes stay visible');
 assert.equal(pageLocation(navs,'late').group,'งานมาสายและติดตาม');
 assert.equal((renderSidebarNavigation(navs,'late').match(/data-tab="late"/g)||[]).length,1);
 assert.equal((renderSidebarNavigation(navs,'late').match(/aria-current="page"/g)||[]).length,1);
 assert.equal(groups.some(g=>g.items.some(x=>x[0]==='schoolSettings')),false,'never invent admin links');
});
test('mobile removes repeated notification action but keeps fixed bar and list route',()=>{
 let src=LiveUI.addNotificationsNavigation('mobile-nav.js',original('mobile-nav.js'));
 src=LiveUI.cleanLiveUi('mobile-nav.js',src);
 const patched=Categories.patch('mobile-nav.js',src);
 assert.match(patched,/const groups=groupNavigation\(all\)/);
 assert.match(patched,/\['notifications','แจ้งเตือน'/);
 assert.doesNotMatch(patched,/data-tab="notifications">🔔 ตั้งค่าแจ้งเตือน<\/button>/);
 assert.match(patched,/id="rdOpenMobileMenu"/);
});
test('admin section labels are clearer without changing tab IDs or in-place editor',()=>{
 const before=Inplace.patch('admin-settings.js',LiveUI.cleanLiveUi('admin-settings.js',original('admin-settings.js')));
 const after=Categories.patch('admin-settings.js',before);
 for(const id of ['overview','people','teaching','import','notifications'])
  assert.ok(after.includes("id:'"+id+"'"));
 assert.match(after,/label:'ครูและบุคลากร'/);
 assert.match(after,/label:'ครูที่ปรึกษาและตารางสอน'/);
 assert.match(after,/rd:personnel-profile-saved/);
 assert.equal(Categories.patch('admin-settings.js',after),after);
});
test('menu categorization does not alter API, authentication or navigation handlers',()=>{
 const input=original('app.js');
 const changed=Categories.patch('app.js',input);
 for(const token of ["['admin','ครูและระบบ','⚙️']", "['late','มาสาย','⏰']"])
  assert.ok(input.includes(token));
 assert.match(changed,/\['admin','ศูนย์บริหารระบบ','⚙️'\]/);
 assert.match(changed,/async function showTab\(tab/);
 assert.match(changed,/if\(!confirmAttendanceExit\(\)\)return/);
 assert.match(changed,/const sidebar=renderSidebarNavigation\(navs,state.tab\)/);
 assert.equal(Categories.patch('app.js',changed),changed);
});
test('the served LIVE app uses the same Admin Center title in both navigation lists',()=>{
 const uri=new URL('/original-ui/app.js','https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }};
 let body='';
 const response={writeHead(){},end(data){body=String(data)}};
 const handled=Preview.preview({method:'GET',url:'/web/rd-care/original-ui/app.js'},response,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  ()=>assert.fail('expected the served staff module'));
 assert.equal(handled,true);
 assert.doesNotMatch(body,/\['admin','ครูและระบบ','⚙️'\]/);
 assert.equal((body.match(/\['admin','ศูนย์บริหารระบบ','⚙️'\]/g)||[]).length,2);
});
