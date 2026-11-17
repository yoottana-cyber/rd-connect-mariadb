'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const reference=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-reference-layout-v3.css'),'utf8');
const previewSource=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
function served(filename,mode='live',query='',method='GET'){
 const result={status:0,headers:{},body:''};
 const res={
  writeHead(code,headers){result.status=code;result.headers=headers},
  end(data){result.body=data?String(data):''}
 };
 const url='/web/rd-care/original-ui/'+filename+query;
 const uri=new URL('/original-ui/'+filename+query,'https://school.invalid');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const handled=preview({method,url},res,uri,cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'"}),
  (_res,status,data)=>{result.status=status;result.body=JSON.stringify(data)});
 assert.ok(handled===true||result.status>=400,'handled route or explicit 4xx rejection');
 return result;
}
function contrast(a,b){
 const luminance=hex=>{
  const n=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
   .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
  return .2126*n[0]+.7152*n[1]+.0722*n[2];
 };
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('reference layout loads last on LIVE staff, student and guardian; safe and LAB are unaffected',()=>{
 const needle='reference-layout.css?rd_visual=20261117_reference_v6_executive';
 for(const query of ['', '?login=student','?login=guardian']){
  const html=served('index.html','live',query);
  assert.equal(html.status,200);
  assert.equal(html.body.split(needle).length-1,1);
  const theme=html.body.indexOf('school-theme.css?rd_theme=');
  const referenceLink=html.body.indexOf(needle);
  assert.ok(theme>=0&&referenceLink>theme,'reference follows theme cascade');
  if(!query)assert.ok(referenceLink>html.body.indexOf('tailwind-ui.css?rd_tw='));
  else assert.equal(html.body.includes('tailwind-ui.css?rd_tw='),false,
    'portals retain their isolated JS and no new Tailwind runtime');
 }
 assert.doesNotMatch(served('index.html','live','?rd_safe=1').body,/reference-layout\.css\?rd_visual=/);
 assert.doesNotMatch(served('index.html','lab').body,/reference-layout\.css\?rd_visual=/);
 assert.equal(served('reference-layout.css','lab').status,404);
 const sheet=served('reference-layout.css');
 assert.equal(sheet.status,200);
 assert.equal(sheet.body,reference);
 assert.match(sheet.headers['Content-Type'],/text\/css/);
 assert.equal(sheet.headers['Cache-Control'],'no-store');
 const head=served('reference-layout.css','live','','HEAD');
 assert.equal(head.status,200);
 assert.equal(head.body,'');
});
test('visual system is scoped to staff and portal and covers five reference layout patterns',()=>{
 for(const token of [
  '.rd-shell.rd-tw-polished', '.rd-sidebar-nav', '.rd-content-head',
  '.dashboard-hero','.rd-care-dash-stat','.quick-action',
  '.rd-settings-panel','.rd-ar-page','.rd-affairs-attendance-table',
  '.table-wrap','.attendance-list .student','.attendance-list .pill',
  '.rd-portal-mobile','.rd-portal-card','.login-wrap'
 ])assert.ok(reference.includes(token),'missing reference-inspired pattern: '+token);
 assert.match(reference,/grid-template-columns:218px minmax\(0,1fr\)/);
 assert.match(reference,/border-top:3px solid var\(--rdr-accent\)/);
 assert.match(reference,/\.rd-shell\.rd-tw-polished \.rd-workspace .*?\{/s);
 assert.match(reference,/@media\(max-width:780px\)/);
 assert.match(reference,/@media\(max-width:390px\)/);
 assert.match(reference,/@media print/);
 assert.ok(reference.length<50000,'optional design overlay stays compact');
});
test('original green and additional ocean/burgundy theme colors are preserved',()=>{
 for(const line of [
  '--rdr-green:#07583f','--rdr-green-strong:#084b38',
  '--rdr-side:linear-gradient(180deg,#063b2d',
  '--rdr-green:#164b79','--rdr-green:#7e2931',
  ':root[data-theme="dark"]','--rdr-font:"Sarabun"'
 ])assert.ok(reference.includes(line),'missing palette/family '+line);
 assert.ok(contrast('#ecfaf1','#07543f')>=4.5);
 assert.ok(contrast('#074d38','#e7f5eb')>=4.5);
 assert.ok(contrast('#194a78','#e7f2fd')>=4.5);
 assert.ok(contrast('#75313a','#fff0ee')>=4.5);
 assert.ok(contrast('#223c38','#ffffff')>=4.5);
 assert.doesNotMatch(reference,/\.pill\[data-status|\/api\/|localStorage|sessionStorage|@import\s+url/);
});
test('visual-only overlay preserves all table columns, status handlers, data forms and print',()=>{
 assert.doesNotMatch(reference,/\bdisplay\s*:\s*none\b|visibility\s*:\s*hidden|pointer-events\s*:\s*none/i);
 assert.doesNotMatch(reference,/nth-child\(\d+\)\s*\{\s*display/);
 assert.doesNotMatch(reference,/table-layout\s*:\s*fixed|overflow-x\s*:\s*hidden/i);
 assert.match(reference,/overflow-x:auto/);
 assert.match(reference,/prefers-reduced-motion:reduce/);
 assert.match(reference,/break-inside:avoid/);
 assert.match(reference,/focus-visible/);
 assert.match(reference,/min-height:44px/);
 const staff=served('app.js').body;
 for(const contract of [
  /RD_CARE_TAILWIND_SHELL_V2/,/RD_CARE_TAILWIND_ATTENDANCE_V1/,
  /RD_CARE_ATTENDANCE_PARALLEL_READ_V1/,
  /RD_CARE_STAFF_NAV_SCROLL_TOP_V1/,
  /data-student=/,/data-status=/,
  /api\('\/api\/attendance',\{method:'POST',body\}\)/,
  /confirmAttendanceExit\(\)/
 ])assert.match(staff,contract);
 assert.match(previewSource,/if\(name==='reference-layout\.css'\)/);
 assert.doesNotMatch(reference,/^\s*(?:html|body|button|input|select|textarea)\s*\{/m,
  'new stylesheet must not reset global UI elements');
});
