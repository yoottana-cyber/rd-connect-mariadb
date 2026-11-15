'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const ROOT=path.resolve(__dirname,'..');
function view(asset,mode='live',method='GET'){
 const result={status:undefined,headers:{},body:''};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const req={method},res={
  writeHead(status,headers){result.status=status;result.headers=headers||{}},
  end(buf){result.body=String(buf||'')}
 };
 const handled=preview(req,res,{pathname:'/original-ui/'+asset},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com"}),
  (_res,status,value)=>{result.status=status;result.body=JSON.stringify(value);return true});
 assert.equal(handled,true);
 return result;
}
const css=()=>fs.readFileSync(path.join(ROOT,'src/rd-care-reference-sarabun-v8.css'),'utf8');
test('live staff HTML loads actual Sarabun font and reference skin after V7',()=>{
 const r=view('index.html');
 assert.equal(r.status,200);
 const s=r.body;
 const a=s.indexOf('modern-thai-v7.css?');
 const b=s.indexOf('fonts.googleapis.com/css2?family=Sarabun');
 const c=s.indexOf('reference-sarabun-v8.css?rd_visual=20261116_sarabun_ref_v8');
 assert.ok(a>=0&&b>a&&c>b,'Sarabun style must override V7 at end');
 assert.doesNotMatch(s,/fonts.googleapis.com\/css2\?family=Kanit/);
 assert.doesNotMatch(view('index.html','lab').body,/reference-sarabun-v8\.css/);
});
test('V8 CSS has working read-only live asset route with HEAD and no-store',()=>{
 const live=view('reference-sarabun-v8.css');
 assert.equal(live.status,200);
 assert.match(live.headers['Content-Type'],/text\/css/);
 assert.equal(live.headers['Cache-Control'],'no-store');
 assert.match(live.body,/--rd-care-font:"Sarabun"/);
 assert.equal(view('reference-sarabun-v8.css','live','HEAD').body,'');
 assert.equal(view('reference-sarabun-v8.css','lab').status,404);
});
test('Sarabun is first family; no Kanit and no CSS that hides controls',()=>{
 const s=css();
 assert.match(s,/--rd-care-font:"Sarabun","RD Care TH Sarabun PSK"/);
 assert.doesNotMatch(s,/--rd-care-font:\s*"Kanit"|display:none!important|pointer-events:none!important|visibility:hidden!important/);
 assert.doesNotMatch(s,/@import\b|url\s*\(\s*['"]?https?:/);
 assert.match(s,/:root:not\(\[data-theme="dark"\]\)/);
 assert.match(s,/@media\(max-width:780px\)/);
 assert.match(s,/\.rd-ar-page \.rd-ar-table thead th/);
});
test('reference-informed layout has burgundy sidebar, blue panel rails, white metric cards and warm red buttons',()=>{
 const s=css();
 for(const expected of [
  '.rd-shell .rd-sidebar','.rd-sidebar-link.active',
  '.rd-shell>.top','.rd-content-head',
  '.rd-care-dash-hero','.rd-settings-panel',
  '.rd-dmc-page','.rd-photo-head',
  '.stats.stat-green','.stats.stat-amber','.stats.stat-rose',
  '.quick-action','.quick-symbol',
  '.rd-ar-page','.rd-ar-table thead th',
  '.rd-portal-mobile .rd-portal-hero','.login-wrap',
  '.attendance-list .student','.attendance-list .pill',
  '--rd8-blue:#387df4'
 ])assert.ok(s.includes(expected),'missing design section '+expected);
 assert.match(s,/\.stats\{\s*background:#fff!important/);
 assert.match(s,/\.rd-sidebar\{\s*background:linear-gradient\(178deg,#581611/);
 assert.match(s,/border-top:3px solid var\(--rd8-blue\)!important/);
 assert.match(s,/\.rd-ar-page \.rd-ar-table thead th\{\s*background:#7a1f1b!important;color:#fff!important/);
});
test('reference skin changes only appearance and preserves existing status semantics and PDF',()=>{
 const s=css();
 const attendance=fs.readFileSync(path.join(ROOT,'src/rd-care-attendance-showcase.css'),'utf8');
 const pdf=fs.readFileSync(path.join(ROOT,'src/rd-care-attendance-print.css'),'utf8');
 for(const status of ['present','late','leave','absent','truancy'])
  assert.ok(attendance.includes('pill[data-status="'+status+'"]'),'status remains distinct '+status);
 assert.doesNotMatch(s,/^.*(INSERT INTO|UPDATE students|DELETE FROM|fetch\(|\.onclick=).*$/m);
 assert.match(pdf,/@page rd-daily \{size:A4 portrait/);
 assert.match(pdf,/@page rd-monthly \{size:A3 landscape/);
});
