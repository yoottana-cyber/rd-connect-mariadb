'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
const {patchPortalDashboard}=require('../src/rd-care-portal-dashboard-ui.cjs');
test('RD Care student/guardian patch is non-destructive, idempotent and valid JavaScript',()=>{
 const once=patchPortalDashboard(original);
 assert.match(once,/RD_CARE_PORTAL_DASHBOARD_V1/);
 assert.equal(patchPortalDashboard(once),once);
 assert.match(once,/ยินดีต้อนรับสู่ RD Care/);
 assert.match(once,/const metric=value=>/);
 assert.match(once,/metric\(r\?\.good_total\)/);
 assert.match(once,/metric\(r\?\.behavior_deducted\)/);
 assert.match(once,/ยังโหลดข้อมูลไม่สำเร็จ/);
 assert.ok(once.indexOf("''}\n    ${dateFilterMarkup('home')}")<0 || once.includes('RD_CARE_PORTAL_DASHBOARD_V1'));
 assert.doesNotThrow(()=>new Function(once.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
 assert.doesNotMatch(original,/RD_CARE_PORTAL_DASHBOARD_V1/);
});
test('LIVE delivery includes the dashboard patch without changing original bundle',()=>{
 const Live=require('../src/legacy-live-ui.cjs');
 const served=Live.cleanLiveUi('portal-ui.js',original);
 assert.match(served,/RD_CARE_PORTAL_DASHBOARD_V1/);
 assert.equal(Live.cleanLiveUi('portal-ui.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')));
});
test('unknown layout safely preserves source',()=>{
 const variant='export const legacy=true;';
 assert.equal(patchPortalDashboard(variant),variant);
});

test('V2 keeps unknown attendance distinct from zero and displays lifetime and period scores separately',()=>{
 const served=patchPortalDashboard(original);
 assert.match(served,/RD_CARE_PORTAL_DASHBOARD_V2/);
 assert.match(served,/const hasDaily=Array.isArray\(r\?\.daily\)/);
 assert.match(served,/const dayRows=hasDaily\?r\.daily:\[\]/);
 assert.match(served,/hasDaily\?count\(key\):'—'/);
 assert.match(served,/allScores=r\?\.all_time_scores/);
 assert.match(served,/metric\(allScores\?\.behavior_remaining\)/);
 assert.match(served,/metric\(allScores\?\.good_total\)/);
 assert.match(served,/คะแนนความผิดในช่วงวันที่เลือก/);
 assert.match(served,/ตารางคะแนนในช่วงวันที่เลือกคำนวณจากรายการที่บันทึกในช่วงนั้น/);
 assert.match(served,/ข้อมูลแจ้งเตือนยังไม่พร้อม/);
 assert.match(served,/state\.focus=null;state\.focusUnavailable=false;loadRecords\(\)/);
 assert.match(served,/data-portal-open="messages"/);
 const home=served.slice(served.indexOf('frame(`<section class="rd-portal-hero"'));
 assert.ok(home.indexOf('id="portalStudent"')<home.indexOf("${dateFilterMarkup('home')}"));
 assert.doesNotMatch(original,/RD_CARE_PORTAL_DASHBOARD_V2/);
});
test('LIVE portal CSS is responsive and served with fresh stylesheet URL, without changing original file',()=>{
 const {patchPortalMobileCss}=require('../src/rd-care-portal-dashboard-ui.cjs');
 const cssOriginal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-mobile.css'),'utf8');
 const patched=patchPortalMobileCss(cssOriginal);
 assert.match(patched,/RD_CARE_PORTAL_STYLE_V2/);
 assert.match(patched,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
 assert.match(patched,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(patched,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(patched,/@media\(max-width:400px\)/);
 assert.equal(patchPortalMobileCss(patched),patched);
 assert.doesNotMatch(cssOriginal,/RD_CARE_PORTAL_STYLE_V2/);
 const Preview=require('../src/legacy-preview.cjs');
 const cfg={mount:'/web/rd-connect-rebuild-lab',env:{RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}};
 function served(name){
  let code=0,body='';
  Preview.preview({method:'GET'},{writeHead(n){code=n},end(b){body=String(b||'')}},
   {pathname:'/original-ui/'+name},cfg,
   ()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:"}),
   ()=>{throw Error('unexpected');});
  assert.equal(code,200);return body;
 }
 assert.match(served('portal-mobile.css'),/RD_CARE_PORTAL_STYLE_V2/);
 assert.match(served('index.html'),/portal-mobile\.css\?rd_dashboard=20261113_qr_v1/);
});
