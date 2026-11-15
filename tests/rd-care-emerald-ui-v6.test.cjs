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
 const newest=html.indexOf('emerald-ui-v6.css?rd_visual=20261115_emerald_v6_1');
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
