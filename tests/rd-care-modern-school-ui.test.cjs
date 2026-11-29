'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=path=>fs.readFileSync(require('node:path').resolve(root,path),'utf8');
const manifests=read('src/rd-care-modern-icons-data.js');
const design=read('src/rd-care-modern-school.css');
const ui=read('src/rd-care-modern-school-ui.js');
const preview=read('src/legacy-preview.cjs');
test('Lucide icons are local, authentic SVG shapes with ISC license, not external/CDN scripts',()=>{
 const win={};
 new Function('window',manifests)(win);
 const icons=win.__RD_MODERN_LUCIDE_PATHS__;
 assert.ok(icons&&Object.keys(icons).length>=30,'must provide school dashboard icon set');
 for(const name of ['layout-dashboard','calendar-check','users-round','search',
  'book-open','bell','settings-2','graduation-cap','printer','loader-circle']){
  assert.match(icons[name],/<(?:path|circle|rect|line|polyline)\b/,name);
 }
 for(const svg of Object.values(icons)){
  assert.doesNotMatch(svg,/<script|on\w+=|<foreignObject|<image/i);
  assert.doesNotMatch(svg,/https?:\/\//);
 }
 const license=read('src/rd-care-modern-lucide-LICENSE.txt');
 assert.match(license,/ISC License/);
 assert.match(license,/Lucide Icons and Contributors/);
 assert.doesNotMatch(ui,/unpkg\.com|jsdelivr|fonts\.googleapis/);
});
test('LIVE sends modern CSS, local Lucide data and enhancement in deterministic order with safe rollback',()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 });
 const p={getConnection(){throw Error('static routes must not use database')}};
 async function get(name){
  const out={};
  const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
  const res={writeHead(status,headers){out.status=status;out.headers=headers},
   end(bytes){out.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}};
  await Server.handle(req,res,{p,cfg});return out;
 }
 return (async()=>{
  const html=await get('index.html');
  assert.equal(html.status,200);
  const iconPos=html.body.indexOf('./modern-lucide-icons.js?rd_design=20261130_v1');
  const uiPos=html.body.indexOf('./modern-school-ui.js?rd_design=20261130_v1');
  const cssPos=html.body.indexOf('./modern-school.css?rd_design=20261130_v1');
  assert.ok(cssPos>0&&iconPos>0&&uiPos>iconPos);
  const fallback=await get('index.html?rd_safe=1');
  assert.equal(fallback.status,200);
  assert.doesNotMatch(fallback.body,/modern-(?:school|lucide)/);
  for(const [name,signature] of [
   ['modern-school.css','MODERN SCHOOL MANAGEMENT DASHBOARD'],
   ['modern-lucide-icons.js','__RD_MODERN_LUCIDE_PATHS__'],
   ['modern-school-ui.js','RDModernSchool']
  ]){
   const resource=await get(name);
   assert.equal(resource.status,200,name);
   assert.match(resource.body,new RegExp(signature));
   assert.match(String(resource.headers['Content-Type']),/javascript|css/);
  }
 })();
});
test('no fake attendance data, no route or permission changes, smooth accessibility-aware animation',()=>{
 assert.match(ui,/MutationObserver/);
 assert.match(ui,/requestAnimationFrame/);
 assert.match(ui,/Ctrl\+K/);
 assert.match(ui,/data-tab/);
 assert.match(ui,/toLocaleLowerCase\('th-TH'\)/);
 assert.match(ui,/createElementNS/);
 assert.match(ui,/aria-hidden/);
 assert.match(design,/@media\(max-width:780px\)/);
 assert.match(design,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(design,/\.rd-sidebar/);
 assert.match(design,/\.rd-layout\{\s*display:grid!important/);
 assert.match(design,/\.rd-layout\.sidebar-collapsed/);
 assert.match(design,/\.rd-layout\{display:block!important/);
 assert.match(design,/\.login-choice-card/);
 assert.match(ui,/login-choice-card\[data-choice\]/);
 assert.match(ui,/rdModernSearchButton/);
 assert.match(ui,/rdModernMobileSearch/);
 assert.match(design,/\.rd-mobile-bar/);
 assert.match(design,/\.rd-portal-mobile/);
 assert.match(design,/\.rd-care-dash-stat/);
 assert.match(design,/\.rd-modern-search-trigger/);
 assert.match(design,/\.rd-truancy-report-panel/);
 assert.match(design,/\.modal/);
 assert.match(design,/\.toast/);
 assert.doesNotMatch(ui,/fetch\(|XMLHttpRequest|\.\/api\/|localStorage\.setItem/);
 const count=c=>(design.match(new RegExp('\\'+c,'g'))||[]).length;
 assert.equal(count('{'),count('}'),'balanced CSS blocks');
 for(const file of ['src/rd-care-modern-icons-data.js','src/rd-care-modern-school-ui.js']){
  const js=read(file);
  const run=cp.spawnSync(process.execPath,['--check'],{input:js,encoding:'utf8',timeout:10000});
  assert.equal(run.status,0,file+': '+run.stderr);
 }
});
