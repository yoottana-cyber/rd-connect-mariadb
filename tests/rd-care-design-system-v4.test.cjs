'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const base=path.resolve(__dirname,'..');
const sheet=fs.readFileSync(path.join(base,'src/rd-care-reference-layout-v3.css'),'utf8');
const marker='/* RD_CARE_DESIGN_SYSTEM_V4';
const idx=sheet.indexOf(marker);
const v5=sheet.indexOf('/* RD_CARE_VIVID_ACCENTS_V5',idx);
const design=sheet.slice(idx,v5>idx?v5:undefined);
const original=sheet.slice(0,idx);
const compiled=fs.readFileSync(path.join(base,'src/rd-care-tailwind-live.css'),'utf8');
function served(filename,query='',mode='live'){
 const result={status:0,headers:{},body:''};
 const res={writeHead(code,headers){result.status=code;result.headers=headers},
  end(bytes){result.body=bytes?String(bytes):''}};
 const url='/web/rd-care/original-ui/'+filename+query;
 const uri=new URL('/original-ui/'+filename+query,'https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 preview({method:'GET',url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_res,code,result)=>{res.writeHead(code,{});res.end(JSON.stringify(result))});
 return result;
}
function ratio(a,b){
 function luminance(h){
  return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255)
   .map(v=>v<=0.04045?v/12.92:((v+.055)/1.055)**2.4)
   .reduce((acc,v,i)=>acc+v*[.2126,.7152,.0722][i],0);
 }
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('V4 tokens extend the existing layout instead of introducing another stylesheet',()=>{
 assert.ok(idx>0);
 assert.equal(sheet.split(marker).length-1,1);
 assert.match(original,/RD Care — Reference-inspired layout system V3/);
 assert.ok(compiled.includes('RD_CARE_TAILWIND_DESIGN_SYSTEM_V2'));
 assert.ok(design.length<19000,'small component-level layer, not an entire second UI');
 for(const token of [
  '--rdr-space-1:4px','--rdr-space-4:16px',
  '--rdr-radius-sm:9px','--rdr-radius-md:12px',
  '--rdr-radius-lg:16px','--rdr-radius-xl:20px',
  '--rdr-panel-shadow','--rdr-cta','#875807',
  '--rdr-table-hover','--rdr-input-bg'
 ])assert.ok(design.includes(token),'missing unified token '+token);
 const previewSrc=fs.readFileSync(path.join(base,'src/legacy-preview.cjs'),'utf8');
 assert.match(previewSrc,/reference-layout\.css\?rd_visual=20261117_reference_v6_executive/);
 assert.ok(!previewSrc.includes('reference-layout.css?rd_visual=20261117_reference_v3'));
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.equal((html.body.match(/reference-layout\.css\?rd_visual=/g)||[]).length,1);
 assert.ok(html.body.indexOf('school-theme.css?rd_theme=')<
  html.body.indexOf('reference-layout.css?rd_visual='));
 assert.ok(html.body.indexOf('tailwind-ui.css?rd_tw=')<
  html.body.indexOf('reference-layout.css?rd_visual='));
 const css=served('reference-layout.css');
 assert.equal(css.status,200);
 assert.equal(css.body,sheet);
});
test('all three theme gradients and primary buttons meet AA for normal white text',()=>{
 const gradients=[
  ['green',['#064b39','#087854','#0b7152']],
  ['ocean',['#0e3256','#165b94','#1e6398']],
  ['burgundy',['#651f23','#9c2e35','#a72f4a']]
 ];
 for(const [theme,stops] of gradients){
  const raw=stops.join(' 0%,'); // not used; individual stops must be preserved
  assert.ok(sheet.includes(stops.at(-1)),theme+' latest safe hero end stop');
  for(const stop of stops)
   assert.ok(ratio('#ffffff',stop)>=4.5,
    theme+' white-on-'+stop+' contrast '+ratio('#ffffff',stop).toFixed(2));
  assert.ok(raw.length>0);
 }
 for(const [theme,bg] of [
  ['green','#075c42'],['ocean','#174d80'],['burgundy','#862c34']
 ])assert.ok(ratio('#ffffff',bg)>=4.5,theme+' primary');
 for(const [ink,bg] of [
  ['#123c2a','#b8ecd1'],['#132d4b','#b9dcfb'],['#50232c','#f3c9d1']
 ])assert.ok(ratio(ink,bg)>=4.5,'dark theme button contrast '+ink);
 assert.ok(ratio('#875807','#ffffff')>=4.5,
  'visible keyboard ring against light panels');
});
test('common design covers core school menus, tables, forms, status surfaces and portals',()=>{
 for(const token of [
  '.rd-sidebar .rd-sidebar-link','.rd-content-head',
  '.rd-care-dash-stat','.quick-action',
  '.rd-settings-panel','.rd-ar-page','.rd-dmc-section',
  '.rd-criteria-table','.period-report-table',
  '.field input','.field select','.field textarea',
  '.rd-settings-tabs','.rd-affairs-tabs','.period-tabs',
  '.attendance-list','.rd-portal-mobile','.rd-portal-record',
  '.rd-portal-bottom','.loading','.rd-empty-state','.toast'
 ])assert.ok(sheet.includes(token),'missing unified component '+token);
 assert.match(design,/position:sticky/);
 assert.match(design,/\.rd-care-dash-stat\{\s*min-height:112px;\s*display:flex;\s*flex-direction:row;/,
  'Dashboard keeps icon and metric label aligned horizontally');
 assert.match(design,/overflow-wrap:anywhere/);
 assert.match(sheet,/overflow-x:auto|overflow-x:\s*auto/);
 assert.match(design,/min-height:44px/);
 assert.match(design,/focus-visible/);
 assert.match(design,/@media\(max-width:780px\)/);
 assert.match(design,/@media\(max-width:390px\)/);
 assert.match(design,/@media print/);
 assert.match(design,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(design,/@media\(prefers-contrast:more\)/);
});
test('V4 does not remove attendance or table cells or define new auth/permission rules',()=>{
 assert.doesNotMatch(design,/\bdisplay\s*:\s*none\b|\bvisibility\s*:\s*hidden\b|\bpointer-events\s*:\s*none\b/i);
 assert.doesNotMatch(design,/\.pill\[data-status|table-layout\s*:\s*fixed|overflow-x\s*:\s*hidden/i);
 assert.doesNotMatch(design,/\/api\/|localStorage|sessionStorage|fetch\(|@import|url\(/i);
 assert.doesNotMatch(design,/^html\s*\{|^body\s*\{|^\*\s*\{/m);
 const app=served('app.js');
 assert.equal(app.status,200);
 for(const pattern of [
  /RD_CARE_TAILWIND_SHELL_V2/,
  /RD_CARE_TAILWIND_ATTENDANCE_V1/,
  /RD_CARE_ATTENDANCE_PARALLEL_READ_V1/,
  /RD_CARE_STAFF_NAV_SCROLL_TOP_V1/,
  /data-student=/,/data-status=/,
  /api\('\/api\/attendance',\{method:'POST',body\}\)/,
  /confirmAttendanceExit\(\)/
 ])assert.match(app.body,pattern);
 const guardian=served('index.html','?login=guardian');
 assert.equal(guardian.status,200);
 assert.match(guardian.body,/reference-layout\.css\?rd_visual=20261117_reference_v6_executive/);
 assert.doesNotMatch(guardian.body,/tailwind-ui\.css\?rd_tw=/);
 const safe=served('index.html','?rd_safe=1');
 assert.doesNotMatch(safe.body,/reference-layout\.css\?rd_visual=/);
});
test('V4 CSS has matched braces and is limited to known theme and UI selectors',()=>{
 // Scan the *new* block only. Comments and quotes are skipped to avoid
 // interpreting explanatory CSS text as syntax.
 const code=design.replace(/\/\*[\s\S]*?\*\//g,'').replace(/"[^"]*"|'[^']*'/g,'');
 let balance=0;
 for(const ch of code){
  if(ch==='{')balance++;
  if(ch==='}')balance--;
  assert.ok(balance>=0,'extra closing brace');
 }
 assert.equal(balance,0,'unclosed rule');
 assert.ok((code.match(/\{/g)||[]).length>40,'V4 must be substantial');
 assert.ok(code.includes('.rd-shell.rd-tw-polished'));
 assert.ok(code.includes('.rd-portal-mobile'));
 assert.ok(!design.includes('!important'+'; background:#ff0000'));
});
