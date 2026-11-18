'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),vm=require('node:vm');
const Center=require('../src/rd-care-admin-center.cjs');
const Inplace=require('../src/rd-care-personnel-inplace-refresh.cjs');
const Nav=require('../src/rd-care-navigation-categories.cjs');
const Preview=require('../src/legacy-preview.cjs');
const src=name=>fs.readFileSync(path.resolve(__dirname,'../legacy-original-web',name),'utf8');
function served(){
 return Center.patch('admin-settings.js',Nav.patch('admin-settings.js',
  Inplace.patch('admin-settings.js',src('admin-settings.js'))));
}
test('Admin Center organizes 5 original internal tabs into 4 clear groups',()=>{
 const js=served();
 assert.match(js,/RD_CARE_ADMIN_CENTER_V1/);
 assert.match(js,/ศูนย์บริหารระบบ 4 หมวด/);
 for(const name of ['บริหารบุคลากรและสิทธิ์','โครงสร้างและข้อมูลโรงเรียน',
  'ศูนย์จัดการข้อมูล','ระบบและความปลอดภัย'])
  assert.ok(js.includes(name),name);
 for(const id of ['overview','people','teaching','import','notifications'])
  assert.ok(js.includes("id:'"+id+"'"),'missing original tab '+id);
 assert.match(js,/rd:personnel-profile-saved/);
 assert.match(js,/data-settings-go="overview"/);
 assert.match(js,/data-admin-center-route/);
 assert.match(js,/data-admin-center-focus/);
 assert.doesNotMatch(js,/CREATE TABLE|ALTER TABLE|GRANT ALL/);
 assert.equal(Center.patch('admin-settings.js',js),js);
});
test('Admin Center layout renders the 4 groups, search and original editor tabs',()=>{
 const javascript=served().replace(/^import .*$/gm,'').replace(/^export /gm,'');
 let markup='',toastLog=[];
 const doc={
  querySelector(){return null},querySelectorAll(){return []},getElementById(){return null},
  addEventListener(){}
 };
 const context={document:doc,window:{},console};
 const factory=vm.runInNewContext(javascript+
  '\n;({createAdminSettings,adminTabs,adminMetrics})',context);
 let pushed=0;
 const dependencies={
  createAdminNotificationPolicy:undefined
 };
 // The static module imports its one notification factory. Supply a harmless
 // implementation to ensure only the original rendering and routing are tested.
 const compiled=vm.runInNewContext(
  'const createAdminNotificationPolicy=()=>({load:()=>{globalThis.pushed=(globalThis.pushed||0)+1}});\n'+
  javascript+'\n;({createAdminSettings,adminTabs})',
  {document:doc,window:{},console});
 const route=[];
 const editor=compiled.createAdminSettings({
  api:async()=>({}),mount:html=>{markup=html},safeRun:fn=>fn(),
  toast:message=>toastLog.push(message),
  getUsers:()=>[{id:1,role:'admin',active:true,display_name:'Admin'},
   {id:2,role:'teacher',active:true,display_name:'Teacher'}],
  getRooms:()=>[{id:1,label:'ม.1/1',advisor_user_id:2}],
  reload:async()=>{},refreshRooms:async()=>{},clearStudentCache:()=>{},
  advisorImporter:{render(){}},personnelImporter:{render(){}},
  parseCsv:()=>[],periodChoices:[],navigate:id=>route.push(id)
 });
 editor.render();
 assert.equal((markup.match(/data-admin-center-group="/g)||[]).length,4);
 assert.equal((markup.match(/data-admin-center-route="/g)||[]).length,4);
 assert.equal((markup.match(/data-admin-center-focus="/g)||[]).length,1);
 assert.match(markup,/rdAdminCenterSearch/);
 assert.match(markup,/aria-controls="rdAdminCenterGroups"/);
 assert.match(markup,/rd-admin-center-summary/);
 assert.match(markup,/ห้องที่ยังไม่มีครูที่ปรึกษา/);
 assert.match(markup,/data-settings-go="people"/);
 assert.match(markup,/data-settings-go="teaching"/);
 assert.match(markup,/data-settings-go="import"/);
 assert.match(markup,/data-settings-go="notifications"/);
 assert.doesNotMatch(markup,/rd-settings-feature-grid/);
 for(const id of ['people','teaching','import','notifications']){
  editor.open(id);
  assert.match(markup,/rd-admin-center-subnav/);
  assert.match(markup,/rd-admin-center-nav--subpage/);
  assert.doesNotMatch(markup,/rd-admin-center-summary|rdAdminCenterSearch/);
  assert.match(markup,/data-settings-go="overview"/);
 }
 editor.open('overview');
 assert.equal((markup.match(/data-admin-center-group="/g)||[]).length,4);
 assert.equal(route.length,0,'render must never navigate away automatically');
});
test('only existing authorized route IDs are offered, with no parallel accounts editor',()=>{
 const js=served();
 const original=src('app.js');
 for(const id of ['schoolSettings','termSnapshots','timetableAudit','adminStudents']){
  assert.ok(js.includes(id),id+' missing in Admin Center');
  assert.ok(original.includes("'"+id+"'"),id+' missing in real staff navigation');
 }
 assert.match(js,/typeof navigate==='function'/);
 assert.match(js,/new Set\(\['schoolSettings','termSnapshots','timetableAudit','adminStudents'\]\)/);
 assert.match(js,/adminCenterQuery/);
 assert.doesNotMatch(js,/fetch\(|\.execute\(|DROP TABLE/);
});
test('theme panel integration and readable responsive styling keep all four school themes',()=>{
 const css=Center.patch('admin-settings.css',src('admin-settings.css'));
 assert.match(css,/RD_CARE_ADMIN_CENTER_CSS_V1/);
 assert.match(css,/\.rd-admin-center-grid/);
 assert.match(css,/@media\(max-width:480px\)/);
 assert.match(css,/focus-visible/);
 assert.match(css,/--rdr-panel/);
 assert.doesNotMatch(css,/--rd-menu-group-color/);
 assert.equal(Center.patch('admin-settings.css',css),css);
 const theme=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-school-theme-live.js'),'utf8');
 assert.match(theme,/rdThemeAdminPanel/);
 assert.match(theme,/\.rd-settings-tabs/);
 assert.match(theme,/allowed=\['green','burgundy','ocean','white'\]/);
});
test('live server applies Admin Center after role and personnel adapters and leaves LAB unchanged',()=>{
 const f=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(f,/require\('\.\/rd-care-admin-center\.cjs'\)\.patch/);
 assert.ok(f.indexOf("require('./rd-care-admin-center.cjs')")>
  f.indexOf("require('./rd-care-navigation-categories.cjs')"));
 assert.match(f,/RD_CARE_ADMIN_CENTER_SKIPPED/);
 const original=src('admin-settings.js');
 assert.equal(original.includes('RD_CARE_ADMIN_CENTER_V1'),false);
 assert.equal(Center.patch('other.js',original),original);
 assert.equal(Center.patch('other.css','x'),'x');
});
