'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Legacy=require('../src/legacy-preview.cjs');
const Root=path.resolve(__dirname,'..');

test('native student-photo menu and dashboard shortcut are visible by staff role',()=>{
 const app=fs.readFileSync(path.join(Root,'legacy-original-web/app.js'),'utf8');
 const nav=fs.readFileSync(path.join(Root,'legacy-original-web/navigation-ui.js'),'utf8');
 const appPatched=Legacy.patchStudentPhotoNavigation('app.js',app);
 const navPatched=Legacy.patchStudentPhotoNavigation('navigation-ui.js',nav);
 assert.notEqual(app,appPatched);
 assert.notEqual(nav,navPatched);
 assert.match(appPatched,/studentPhotos','รูปนักเรียน','📷'/);
 assert.match(appPatched,/data-quick-tab/);
 assert.match(appPatched,/studentHistory','ประวัตินักเรียน','📚'/);
 assert.match(appPatched,/rdAddonPage/);
 assert.match(appPatched,/window\.RDStudentPhotos/);
 assert.match(appPatched,/ยังโหลดหน้า/);
 assert.match(appPatched,/teacher','staff','affairs/);
 assert.match(navPatched,/pages:\['dashboard','studentPhotos','studentHistory','attendanceReports'\]/);
 assert.equal(Legacy.patchStudentPhotoNavigation('app.js',appPatched),appPatched);
 assert.equal(Legacy.patchStudentPhotoNavigation('other.js',app),app);
});

test('served LIVE app.js and navigation-ui.js carry native menu, without editing archived originals',async()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_APP_SECRET:'x'.repeat(64),
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 });
 async function get(route){
  return new Promise((resolve,reject)=>{
   const req={method:'GET',url:'/web/rd-connect-rebuild-lab'+route,headers:{}};
   const res={
    writeHead(status,headers){this.status=status;this.headers=headers},
    end(body){resolve({status:this.status,headers:this.headers,body})}
   };
   Server.handle(req,res,{cfg,p:{getConnection(){throw Error('static must not need DB')}}}).catch(reject);
  });
 }
 const home=await get('/');
 assert.equal(home.status,200);
 assert.match(String(home.body),/student-photo-addon\.js\?rd_photo=20261115_page80/);
 const app=await get('/app.js');
 assert.equal(app.status,200);
 assert.match(String(app.body),/studentPhotos','รูปนักเรียน','📷'/);
 assert.match(String(app.body),/rdAddonPage/);
 assert.match(String(app.body),/window\.RDStudentDMC/);
 assert.match(String(app.body),/ยังโหลดหน้า/);
 // Regression: the server-side navigation guard MUST authorize both new tabs
 // for Admin, teacher and staff using the same menu model as the visible UI.
 // Previously the guard was applied first and captured an older menu list.
 const served=String(app.body);
 const from=served.indexOf('function staffNavigationItems(){');
 const to=served.indexOf('function chrome(content){',from);
 assert.ok(from>=0&&to>from,'LIVE navigation helper is installed');
 const helper=served.slice(from,to);
 for(const role of ['admin','teacher','staff','affairs']){
  const state={user:{id:1,role,student_affairs:role==='affairs'?1:0}};
  const allowed=new Function('state','canTeach',helper+
   '\nreturn {allowed:allowedStaffTab,items:staffNavigationItems()};')(
    state,()=>['teacher','staff'].includes(role));
  for(const id of ['studentPhotos','studentHistory','attendanceReports']){
   assert.equal(allowed.allowed(id),true,role+' must access '+id);
   assert.ok(allowed.items.some(item=>item[0]===id),role+' must see '+id);
  }
 }
 const portalState={user:{id:6,role:'student'}};
 const denied=new Function('state','canTeach',helper+
  '\nreturn allowedStaffTab;')(portalState,()=>false);
 assert.equal(denied('studentPhotos'),false);
 assert.equal(denied('studentHistory'),false);
 const nav=await get('/navigation-ui.js');
 assert.equal(nav.status,200);
 const navScript=String(nav.body).replace(/^export /gm,'');
 const navContext={};
 require('node:vm').runInNewContext(navScript+'\nthis.groups=groupNavigation;',navContext);
 const groups=navContext.groups([
  ['studentPhotos','รูปนักเรียน','📷'],
  ['studentHistory','ประวัตินักเรียน','📚'],
  ['attendanceReports','สถิติและรายงานการมาเรียน','📊']
 ]);
 assert.equal(groups.find(g=>g.id==='roster').items.length,2);
 assert.equal(groups.find(g=>g.id==='report').items.length,1);
});
