'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'src/rd-care-school-theme-live.css'),'utf8');
const professional=fs.readFileSync(path.join(root,'src/legacy-professional-ui.css'),'utf8');
const marker='/* RD_CARE_RESPONSIVE_CONTAINMENT_V13';
const start=css.indexOf(marker);
const responsive=start<0?'':css.slice(start);
const {preview}=require('../src/legacy-preview.cjs');
function served(name){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){result.status=status;result.headers=headers},
  end(bytes){result.body=String(bytes||'')}};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'
 }};
 preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_res,status,data)=>{result.status=status;result.body=JSON.stringify(data);});
 return result;
}
test('responsive enhancement is in the existing final school theme stylesheet',()=>{
 assert.ok(start>0);
 assert.equal(css.split(marker).length-1,1,'insert only once');
 assert.match(responsive,/@media\(max-width:780px\)/);
 assert.match(responsive,/@media\(max-width:380px\)/);
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.equal((html.body.match(/school-theme\.css\?rd_theme=/g)||[]).length,1,
  'do not introduce duplicate school-theme downloads');
 assert.match(html.body,/school-theme\.css\?rd_theme=20261116_v13_responsive/);
 assert.ok(html.body.indexOf('emerald-ui-v6.css')<
  html.body.indexOf('school-theme.css?rd_theme='),
 'responsive rules must win only as the last existing style overlay');
 const servedCss=served('school-theme.css');
 assert.equal(servedCss.status,200);
 assert.equal(servedCss.body,css);
 assert.equal(servedCss.headers['Cache-Control'],'no-store');
});
test('all wide data tables keep their cells and scroll inside mobile containers',()=>{
 for(const selector of [
  '.table-wrap','.period-grid-scroll','.rd-affairs-table-scroll',
  '.rd-criteria-table-scroll','.rd-import-table-scroll',
  '.rd-ar-table-wrap','.rd-stat-table-wrap'
 ])assert.ok(responsive.includes(selector),'missing scroll wrapper '+selector);
 assert.match(responsive,/min-width:0/);
 assert.match(responsive,/max-width:100%/);
 assert.match(responsive,/overflow-x:auto/);
 assert.match(responsive,/overscroll-behavior-x:contain/);
 assert.match(responsive,/-webkit-overflow-scrolling:touch/);
 assert.doesNotMatch(responsive,/table-layout\s*:|nth-child\(\d+\)|\b(?:display|visibility)\s*:\s*(?:none|hidden)\b/i);
 assert.doesNotMatch(responsive,/overflow-x\s*:\s*hidden/);
});
test('attendance, settings and photo toolbar actions remain operable and wrap',()=>{
 for(const selector of [
  '.rd-ar-actions','.rd-photo-actions','.rd-photo-toolbar',
  '.rd-settings-tabs','.rd-affairs-tabs','.period-tabs',
  '.rd-theme-panel','.rd-theme-options','.rd-theme-actions'
 ])assert.ok(responsive.includes(selector),'missing action layout '+selector);
 assert.match(responsive,/flex-wrap:wrap/);
 assert.match(responsive,/min-height:44px/);
 assert.match(responsive,/white-space:normal/);
 assert.match(responsive,/overflow-wrap:anywhere/);
 assert.doesNotMatch(responsive,/\bpointer-events\s*:\s*none\b/);
 assert.doesNotMatch(responsive,/\bposition\s*:\s*(?:absolute|fixed)\b/);
});
test('320px phones keep all five staff and six student navigation labels legible',()=>{
 assert.match(responsive,/\.rd-mobile-bar \.rd-mobile-label/);
 assert.match(responsive,/\.rd-portal-bottom-student,\.rd-portal-bottom-guardian/);
 assert.match(responsive,/min-height:72px/);
 assert.match(responsive,/font-size:12px/);
 assert.match(responsive,/padding-bottom:calc\(100px \+ env\(safe-area-inset-bottom,0px\)\)/);
 const staff=fs.readFileSync(path.join(root,'legacy-original-web/mobile-app.css'),'utf8');
 const student=fs.readFileSync(path.join(root,'legacy-original-web/portal-mobile.css'),'utf8');
 assert.match(staff,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(student,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(responsive,/grid-template-columns/);
});
test('the mobile overlay is pure CSS and leaves theme, API, status and dark mode alone',()=>{
 assert.doesNotMatch(responsive,/@import\b|url\s*\(/i);
 assert.doesNotMatch(responsive,/\.pill\[data-status|\.status-(?:late|leave|absent|truancy)|\/api\/|fetch\s*\(/i);
 assert.doesNotMatch(responsive,/!important/);
 assert.doesNotMatch(responsive,/background\s*:/);
 assert.doesNotMatch(responsive,/color\s*:/);
 const prev=css.slice(0,start);
 assert.match(prev,/RD_CARE_ATTENDANCE_STATUS_CONTRAST_V12/);
 assert.match(prev,/RD_CARE_TRITHEME_CONTRAST_V11/);
});
test('remove the duplicate 420px dashboard font sizes while retaining 780px values',()=>{
 const start=professional.indexOf('/* RD Care Dashboard v1');
 const end=professional.indexOf('/* RD_CARE_LATE_STATION_MOBILE_V1',start);
 assert.ok(start>0&&end>start);
 const panel=professional.slice(start,end);
 const first=panel.indexOf('@media(max-width:780px)');
 const second=panel.indexOf('@media(max-width:420px)',first);
 assert.ok(first>0&&second>first);
 const medium=panel.slice(first,second),tiny=panel.slice(second);
 assert.match(medium,/\.rd-care-dash-stat-info strong\{\s*font-size:26px;\s*\}/);
 assert.doesNotMatch(tiny,/\.rd-care-dash-stat-info strong\{\s*font-size:26px;\s*\}/);
 assert.doesNotMatch(tiny,/\.rd-care-dash-stat-info small\{\s*font-size:13px;\s*\}/);
 assert.match(panel,/\.rd-care-dash-stat-info small\{\s*font-size:13px;/);
});
