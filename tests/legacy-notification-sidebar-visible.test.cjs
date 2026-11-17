'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../legacy-original-web');
const Live=require('../src/legacy-live-ui.cjs');
const served=name=>Live.addNotificationsNavigation(name,source(name));
const source=(name)=>fs.readFileSync(path.join(root,name),'utf8');
test('existing staff notification screen has a real tab handler and accessible desktop navigation item',()=>{
 const app=served('app.js');
 assert.match(app,/if\(tab==='notifications'\)return notificationSettings\.load\(\)/);
 assert.match(app,/\['notifications','ศูนย์แจ้งเตือน','🔔'\]/);
 assert.match(app,/data-tab="\$\{id\}"/);
 assert.match(app,/renderSidebarNavigation\(navs,state\.tab\)/);
 assert.match(app,/searchNavItems\(sidebarNav,sidebarSearch\.value\)/);
 assert.equal((app.match(/\['notifications','ศูนย์แจ้งเตือน','🔔'\]/g)||[]).length,1);
});
test('existing page appears in attendance sidebar group with correct title and label',()=>{
 const src=served('navigation-ui.js').replace(/\bexport\s+/g,'');
 const ctx={};
 vm.runInNewContext(src+'\nthis.nav={groupNavigation,renderSidebarNavigation,pageLocation};',ctx);
 const navs=[
  ['dashboard','หน้าหลัก','🏠'],['alerts','ตรวจสอบขาด','🔎'],
  ['notifications','ศูนย์แจ้งเตือน','🔔'],['studentAffairs','ฝ่ายกิจการนักเรียน','🏫']
 ];
 const out=ctx.nav.renderSidebarNavigation(navs,'notifications');
 assert.match(out,/data-tab="notifications"/);
 assert.match(out,/ศูนย์แจ้งเตือน/);
 assert.match(out,/aria-current="page"/);
 assert.equal((out.match(/data-tab="notifications"/g)||[]).length,1);
 const group=ctx.nav.groupNavigation(navs).find(g=>g.items.some(i=>i[0]==='notifications'));
 assert.equal(group.id,'attendance');
 assert.equal(ctx.nav.pageLocation(navs,'notifications').title,'ศูนย์แจ้งเตือน');
 assert.equal(ctx.nav.pageLocation(navs,'notifications').group,'การเช็กชื่อและติดตาม');
});
test('mobile sheet adds no duplicate notification group item now that the desktop nav includes it',()=>{
 const src=served('mobile-nav.js').replace(/^import .*;\s*/m,'').replace(/\bexport\s+/g,'');
 const captures=[];
 const groupNavigation=(items)=>{captures.push(items);
  return [{id:'attendance',label:'การเช็กชื่อและติดตาม',icon:'◷',items}]};
 const ctx={groupNavigation};
 vm.runInNewContext(src+'\nthis.mobile=mobileMarkup;',ctx);
 const navs=[['dashboard','หน้าหลัก','🏠'],['notifications','ศูนย์แจ้งเตือน','🔔']];
 const html=ctx.mobile({navs,user:{role:'teacher',display_name:'ครู'},active:()=>false,pending:0});
 assert.ok(html.includes('data-tab="notifications"'));
 assert.equal(captures.length,1);
 assert.equal(captures[0].filter(item=>item[0]==='notifications').length,1);
 assert.ok(html.includes('ศูนย์แจ้งเตือน'));
});
test('original source remains immutable while the served navigation patch is idempotent',()=>{
 for(const name of ['app.js','navigation-ui.js','mobile-nav.js']){
  const original=source(name),adapted=served(name);
  assert.notEqual(adapted,original);
  assert.equal(Live.addNotificationsNavigation(name,adapted),adapted);
 }
 assert.equal(source('app.js').includes("['notifications','ศูนย์แจ้งเตือน','🔔']"),false);
});
test('main live UI server serves the notification entry without a new route or SQL',async()=>{
 const S=require('../src/server.cjs');
 const prefix='/web/rd-connect-rebuild-lab';
 const cfg=S.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'a'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:prefix,RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 });
 async function request(file){
  const result={};
  const res={writeHead(code,headers){result.status=code;result.headers=headers},
   end(body){result.body=Buffer.isBuffer(body)?body.toString('utf8'):String(body||'')}};
  const req={url:prefix+'/'+file,method:'GET',headers:{}};
  const pool={getConnection(){throw Error('Static UI should not query database')}};
  await S.handle(req,res,{p:pool,cfg});
  return result;
 }
 const app=await request('app.js');
 assert.equal(app.status,200);
 assert.match(app.body,/\['notifications','ศูนย์แจ้งเตือน','🔔'\]/);
 const nav=await request('navigation-ui.js');
 assert.equal(nav.status,200);
 const navScript=nav.body.replace(/^export /gm,'');
 const navContext={};
 vm.runInNewContext(navScript+'\nthis.groups=groupNavigation;',navContext);
 const where=navContext.groups([['notifications','ศูนย์แจ้งเตือน','🔔']]);
 assert.equal(where.find(g=>g.items.some(item=>item[0]==='notifications')).id,'follow');
 const mobile=await request('mobile-nav.js');
 assert.equal(mobile.status,200);
 assert.match(mobile.body,/navs\.some\(\(\[id\]\)=>id==='notifications'\)/);
});

test('existing Push diagnostics remain visible and real self-device test controls are not hidden',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const css=Live.liveCss('');
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/notification-settings.js'),'utf8');
 assert.match(original,/id="rdPushDiagnostics"/);
 assert.match(original,/ตรวจสอบปัญหาการแจ้งเตือน/);
 assert.doesNotMatch(css,/#rdPushDiagnostics/);
 assert.doesNotMatch(css,/#studentPushTest[^\n]*display:none/);
 assert.match(css,/display:none!important/);
 const patch=Live.cleanLiveUi('notification-settings.js',original);
 assert.match(patch,/id="rdPushDiagnostics"/);
 assert.match(patch,/!diagnostics\?\.dispatcher\?\.ready/);
});
