'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'..');
function asset(name,mode='live',method='GET'){
 const result={status:null,headers:{},body:''};
 const req={method},res={
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(body){result.body=String(body||'')}
 };
 const cfg={mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const handled=preview(req,res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"script-src 'self'; img-src 'self' data:"}),
  (_res,status,data)=>{result.status=status;result.body=JSON.stringify(data);return true});
 assert.equal(handled,true);
 return result;
}
test('Emerald V6 is served last for LIVE, not loaded in LAB, with no cache poisoning',()=>{
 const page=asset('index.html');
 assert.equal(page.status,200);
 const html=page.body;
 const old=html.indexOf('professional-ui.css');
 const oldGreen=html.indexOf('gradient-v4.css');
 const priorReport=html.indexOf('attendance-report.css');
 const newest=html.indexOf('emerald-ui-v6.css?rd_visual=20261115_emerald_v6_4');
 assert.ok(old>=0&&oldGreen>old&&priorReport>oldGreen&&newest>priorReport);
 assert.equal(asset('emerald-ui-v6.css','lab').status,404);
 assert.doesNotMatch(asset('index.html','lab').body,/emerald-ui-v6\.css/);
 const css=asset('emerald-ui-v6.css');
 assert.equal(css.status,200);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.equal(css.headers['Cache-Control'],'no-store');
 assert.match(css.body,/--rd6-hero:linear-gradient/);
 assert.equal(asset('emerald-ui-v6.css','live','HEAD').status,200);
 assert.equal(asset('emerald-ui-v6.css','live','HEAD').body,'');
});
test('New theme applies green to entire staff and family workflow without hiding UI',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 const necessary=[
  '.rd-shell .rd-sidebar','.rd-sidebar-link.active',
  '.rd-shell>.top','.rd-content-head','.dashboard-hero','.quick-action',
  '.stat-violet','.stat-blue','.stat-rose','.stat-amber',
  '.attendance-list .student','.attendance-list .pill',
  '.field input','.table th','.rd-settings-stat','.rd-dmc-page',
  '.rd-photo-dialog','.rd-ar-page','.rd-ar-hero','.rd-ar-table thead th',
  '.rd-portal-mobile[data-role="student"]',
  '.rd-portal-mobile[data-role="guardian"]',
  '.login-wrap','.login-card',':root[data-theme="dark"]',
  '@media(max-width:780px)','@media(max-width:450px)',
  '@media(prefers-reduced-motion:reduce)','@media print'
 ];
 for(const selector of necessary)
  assert.ok(css.includes(selector),'missing styled section: '+selector);
 assert.match(css,/--rd6-side:linear-gradient\(173deg,#053e31/);
 assert.match(css,/rd-ar-page \.rd-ar-table thead th\{/);
 assert.match(css,/color:#075c43!important/);
 assert.doesNotMatch(css,/@import\b|url\s*\(\s*['"]?https?:/);
 assert.doesNotMatch(css,/display:none!important|pointer-events:none!important/,
  'visual skin must not hide or disable navigation');
});
test('report hero stays white on dark-green gradient even with global h2 overrides',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 assert.match(css,/Emerald V6\.1: report contrast/);
 assert.match(css,/:root:not\(\[data-theme="dark"\]\) \.rd-shell \.rd-workspace \.rd-ar-page \.rd-ar-hero :is\(h2,p,\.rd-ar-kicker\)\{\s*color:#fff!important/);
 assert.match(css,/\.rd-ar-page \.rd-ar-hero h2\{\s*font-size:clamp\(24px/);
 assert.match(css,/\.rd-ar-page \.rd-ar-field :is\(input,select\)\{\s*font-size:15px/);
 assert.match(css,/\.rd-sidebar \.rd-sidebar-link\{\s*font-size:clamp\(13px/);
 assert.match(css,/:root\[data-theme="dark"\] \.rd-shell \.rd-workspace \.rd-ar-page \.rd-ar-hero :is\(h2,p,\.rd-ar-kicker\)\{\s*color:#fff!important/);
});
test('Attendance signal colors and danger actions remain semantically distinct',()=>{
 const skin=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 const functional=fs.readFileSync(path.join(root,'src/rd-care-attendance-showcase.css'),'utf8');
 for(const code of ['present','leave','late','absent','truancy'])
  assert.ok(functional.includes('pill[data-status="'+code+'"]'),
   'must retain visible attendance meaning '+code);
 assert.match(skin,/\.stat-rose/);
 assert.match(skin,/\.stat-amber/);
 assert.match(skin,/not\(\.danger\)/);
 assert.doesNotMatch(skin,/\.(?:warn|danger|error)\s*\{[^}]*#0(?:64f3b|75c46)/);
 assert.match(skin,/prefers-reduced-motion/);
});


function contrastRatio(hexA,hexB){
 function luminance(hex){
  const channels=hex.match(/[a-f\d]{2}/gi).map(x=>parseInt(x,16)/255)
   .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
 }
 const a=luminance(hexA),b=luminance(hexB);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
test('Emerald V6.2 keeps white text readable at EVERY stop of the dark-green hero gradient',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 assert.match(css,/Emerald V6\.2 — accessible text colors by actual surface/);
 const match=css.match(/--rd6-hero:linear-gradient\([^;]+;/);
 assert.ok(match,'dark gradient design token is present');
 const stops=[...match[0].matchAll(/#[\da-f]{6}/gi)].map(m=>m[0]);
 assert.equal(stops.length,4);
 for(const background of stops)
  assert.ok(contrastRatio('#ffffff',background)>=4.5,
   'Hero white-on-green must meet AA normal text contrast: '+background);
 assert.ok(contrastRatio('#173f31','#eaf9f0')>=7);
 assert.ok(contrastRatio('#47675a','#f5fcf8')>=4.5);
});
test('DMC headers, nested care banner, photo header and report get white text while white buttons stay dark',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 assert.match(css,/\.rd-dmc-page \.rd-dmc-head h2\s*\{\s*color:#fff!important/);
 assert.match(css,/\.rd-dmc-page \.rd-dmc-section \.rd-dmc-care-banner :is\(h2,h3,h4,p,small\)\{\s*color:#fff!important/);
 assert.match(css,/\.rd-shell \.rd-photo-head :is\(h1,h2,h3,p,small\)\s*\{\s*color:#fff!important/);
 assert.match(css,/\.rd-dmc-head \.rd-dmc-button,[\s\S]*?background:#fff!important;color:#07553d!important/);
 assert.match(css,/\.rd-ar-page \.rd-ar-hero :is\(h2,p,\.rd-ar-kicker\)\{\s*color:#fff!important/);
});
test('V6.2 preserves semantic warning, report table modes and dark-on-light inputs',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 assert.match(css,/\.stats\.stat-amber :is\([\s\S]*?color:#382c03!important/);
 assert.match(css,/\.rd-ar-kpi\.yellow :is\([\s\S]*?color:#473504!important/);
 assert.match(css,/\.table thead th\{\s*color:#155741!important/);
 assert.match(css,/\.rd-ar-table thead th\{\s*color:#fff!important/);
 assert.match(css,/::placeholder \{color:#557364;opacity:1\}/);
 assert.match(css,/\.rd-portal-mobile \.rd-portal-hero :is\(/);
 assert.doesNotMatch(css,/(?:\.rd-workspace|\.rd-dmc-page)\s+\*\s*\{\s*color:/);
 // Text contrast for the new white-label KPI gradient extremes.
 for(const dark of ['#0a8060','#158669','#b54b62','#086e9e','#486b5c'])
  assert.ok(contrastRatio('#ffffff',dark)>=4.5,
    'KPI text would be too faint on '+dark);
});


test('Emerald V6.3 separates adjacent student shortcuts and readiness buttons without changing actions',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 const app=fs.readFileSync(path.join(root,'src/rd-care-dmc-history-addon.js'),'utf8');
 const photoCss=fs.readFileSync(path.join(root,'src/rd-care-student-photos.css'),'utf8');
 assert.match(css,/Emerald V6\.3 — action spacing/);
 assert.match(css,/\.rd-global-search :is\(\.rd-photo-top-shortcut,\.rd-dmc-shortcut\)\{/);
 assert.match(css,/margin-block:12px 4px;margin-inline:0 12px/);
 assert.match(css,/#rdCareReadinessRun,#rdCareMenuApiRun/);
 assert.match(css,/column-gap:12px;row-gap:10px/);
 assert.match(css,/@media\(max-width:360px\)\{[\s\S]*?width:100%;margin:8px 0 4px/);
 assert.match(app,/rd-dmc-shortcut/);
 assert.match(photoCss,/rd-photo-top-shortcut/);
 assert.doesNotMatch(css,/pointer-events:none!important|display:none!important/);
});


test('Emerald V6.4 bright action gradients and text colors meet minimum contrast targets',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 assert.match(css,/Emerald V6\.4 · legibility audit/);
 // All gradient endpoints used with white body/action text meet 4.5:1.
 for(const background of ['#064e3b','#07543e','#0a8060','#923447','#b54b62']){
  assert.ok(contrastRatio('#ffffff',background)>=4.5,
   'white text must be readable on '+background);
 }
 // Bright warning labels must remain dark rather than being turned white.
 for(const background of ['#ffce55','#e9b43a']){
  assert.ok(contrastRatio('#382c03',background)>=4.5,
   'dark label must be readable on bright yellow '+background);
 }
 assert.ok(contrastRatio('#ffffff','#16b78c')<4.5,
  'the original bright mint endpoint was not suitable for small white text');
 assert.ok(contrastRatio('#4e665b','#ffffff')>=4.5);
 assert.ok(contrastRatio('#173f31','#eaf9f0')>=7);
 assert.match(css,/\.stats:not\(\.stat-amber\) :is\(/);
 assert.match(css,/\.stats\.stat-amber :is\(/);
 assert.match(css,/\.stats \.stat-icon\{\s*background:#eefaf3!important;\s*color:#07543e!important/);
});
test('Emerald V6.4 targets dashboard, DMC, photo header, forms, reports and portal without hiding functionality',()=>{
 const css=fs.readFileSync(path.join(root,'src/rd-care-emerald-ui-v6.css'),'utf8');
 for(const needle of [
  '.rd-care-dash-stat-note','.rd-care-dash-stat-info small',
  '.rd-photo-page .rd-photo-head','.rd-dmc-page .rd-dmc-head',
  '.rd-ar-page .rd-ar-btn:is(.active,.rd-ar-print)',
  '.rd-ar-page .rd-ar-table tbody td.status-unchecked',
  '.rd-ar-page .rd-ar-table tbody td.status-absent',
  '.rd-portal-mobile .rd-portal-hero',
  '.attendance-list .pill[data-status="present"][aria-pressed="true"]',
  '.rd-sidebar-group-heading',':root[data-theme="dark"]'
 ])assert.ok(css.includes(needle),'missing accessible text treatment for '+needle);
 assert.doesNotMatch(css,/\.rd-workspace\s+\*\s*\{\s*color:/);
 assert.doesNotMatch(css,/@import\s|pointer-events:none!important/);
});
test('A4/A3 paper CSS has legible print labels and explicit colored attendance statuses',()=>{
 const print=fs.readFileSync(path.join(root,'src/rd-care-attendance-print.css'),'utf8');
 assert.match(print,/RD Care V6\.4 — PDF legibility/);
 assert.match(print,/\.report-table thead th\{background:#07543e;color:#fff\}/);
 assert.match(print,/\.month-table \.s-unchecked\{color:#4a6256\}/);
 assert.match(print,/\.month-table \.s-absent\{color:#942d40\}/);
 assert.match(print,/@page rd-daily \{size:A4 portrait/);
 assert.match(print,/@page rd-monthly \{size:A3 landscape/);
 for(const [foreground,background] of [
  ['#ffffff','#07543e'],['#4a6256','#ffffff'],['#942d40','#fce7e8'],
  ['#365b48','#f4faf6'],['#0a6145','#e9f7ef']
 ])assert.ok(contrastRatio(foreground,background)>=4.5,
  'print/PDF contrast must pass for '+foreground+' / '+background);
});
