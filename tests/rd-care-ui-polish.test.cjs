'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const base=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
const Live=require('../src/legacy-live-ui.cjs');
const Mobile=require('../src/rd-care-mobile-accessibility.cjs');
const {preview}=require('../src/legacy-preview.cjs');
function page(name){
 const result={status:null,body:'',headers:{}};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},end(data){result.body=String(data||'')}};
 const cfg={mount:'/',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}};
 assert.equal(preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
  (res,code,data)=>{result.status=code;result.body=JSON.stringify(data);return true}),true);
 return result;
}
test('technical admin health check no longer pushes attendance stats below a large card',()=>{
 const app=Live.cleanLiveUi('app.js',read('legacy-original-web/app.js'));
 const start=app.indexOf('function renderDashboard(){');
 const end=app.indexOf('let attendanceRequestId=0;',start);
 const dashboard=app.slice(start,end);
 assert.ok(start>=0&&end>start);
 const daily=dashboard.indexOf('id="rdCareAttendanceTitle"');
 const trends=dashboard.indexOf('id="rdCareTrendsTitle"');
 const health=dashboard.indexOf('id="rdCareReadinessTitle"');
 assert.ok(daily>=0&&trends>daily&&health>trends);
 assert.match(dashboard,/class="rd-care-readiness-details"/);
 assert.match(dashboard,/<summary id="rdCareReadinessTitle">/);
 assert.match(dashboard,/\$\{admin\?'<section class="rd-care-dash-section"/);
 assert.ok(dashboard.includes('id="rdCareReadinessRun"'));
});
test('theme chooser discards unsaved preview after leaving settings and supports dark surfaces',()=>{
 const js=read('src/rd-care-school-theme-live.js');
 const css=read('src/rd-care-school-theme-live.css');
 assert.ok(js.includes("!document.getElementById('rdThemeAdminPanel')&&draft!==saved&&!busy"));
 assert.match(js,/draft=saved;apply\(saved\)/);
 for(const item of ['.rd-theme-panel','.rd-theme-choice',
  '.rd-theme-reset','.rd-theme-admin-only','.rd-care-readiness-details']){
  assert.ok(css.includes(item),'missing theme style '+item);
 }
 assert.match(css,/:root\[data-theme="dark"\] body \.rd-shell \.rd-workspace \.rd-theme-panel/);
 assert.match(css,/:focus-visible/);
 assert.ok(!css.includes('display:none!important}/* dark'));
});
test('mobile menu focus containment is added to live served copy only',()=>{
 const old=read('legacy-original-web/mobile-nav.js');
 const patched=Mobile.patch('mobile-nav.js',old);
 assert.notEqual(patched,old);
 assert.equal(Mobile.patch('mobile-nav.js',patched),patched);
 assert.equal(Mobile.patch('app.js',old),old);
 assert.ok(patched.includes('RD_CARE_MOBILE_FOCUS_TRAP_V1'));
 assert.match(patched,/e\.shiftKey/);
 assert.match(patched,/document\.activeElement===last/);
 assert.match(patched,/document\.activeElement===first/);
 assert.match(patched,/e\.preventDefault\(\)/);
 const served=page('mobile-nav.js');
 assert.equal(served.status,200);
 assert.ok(served.body.includes('RD_CARE_MOBILE_FOCUS_TRAP_V1'));
 assert.doesNotMatch(old,/RD_CARE_MOBILE_FOCUS_TRAP_V1/);
});
test('branding is already applied at serve time without changing PWA identity',()=>{
 const manifest=JSON.parse(page('manifest-staff.webmanifest').body);
 assert.match(manifest.name,/RD Care/);
 assert.match(manifest.short_name,/RD Care/);
 assert.equal(manifest.id,'./?rd_connect_app=staff');
 const m=page('manifest-guardian.webmanifest');
 assert.match(JSON.parse(m.body).name,/RD Care/);
 const html=page('index.html').body;
 assert.match(html,/<title>RD Care โรงเรียนรัษฎา<\/title>/);
});
