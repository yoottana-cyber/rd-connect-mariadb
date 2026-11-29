'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(base,file),'utf8');
const css=read('src/rd-care-modern-school-v2.css');
const ui=read('src/rd-care-modern-school-v2.js');
const dash=read('src/rd-care-dashboard-ui.cjs');

test('V2 changes live dashboard document structure instead of only recoloring the old layout',()=>{
 assert.match(dash,/rd-care-dash-board rd-v2-dashboard-grid/);
 assert.match(dash,/rd-v2-hero-kicker/);
 const start=dash.indexOf('mount(',dash.indexOf('const dashboardFilters='));
 const end=dash.indexOf('drawAttendanceShare(',start);
 assert.ok(start>=0&&end>start);
 const template=dash.slice(start,end);
 assert.ok(template.indexOf('rd-care-dash-hero')<template.indexOf('rd-care-dash-summary'));
 assert.ok(template.indexOf('rd-care-dash-summary')<template.indexOf('rd-care-dash-column rd-care-dash-main'));
 assert.ok(template.indexOf('rd-care-dash-column rd-care-dash-main')<template.indexOf('rd-care-dash-analysis'));
 assert.ok(template.indexOf('rd-care-dash-analysis')<template.indexOf('aria-label="งานติดตามและตัวกรอง"'));
 assert.match(template,/overview\.map\(card\)/);
 assert.match(template,/renderAttendanceCharts\(s\)/);
 assert.match(template,/statuses\.map\(row\)/);
 assert.match(template,/focus\.map\(row\)/);
 assert.match(template,/dashboardFilters/);
 assert.match(template,/data-quick-tab/);
});

test('V2 layout has a real navy rail / topbar / workspace grid, responsive cards and accessible search dialog',()=>{
 assert.match(css,/grid-template-areas:"rail bar" "rail body"/);
 assert.match(css,/grid-area:rail!important/);
 assert.match(css,/grid-area:bar!important/);
 assert.match(css,/grid-area:body!important/);
 assert.match(css,/rd-v2-dashboard-grid/);
 assert.match(css,/grid-column:1\/-1!important/);
 assert.match(css,/@media\(max-width:780px\)/);
 assert.match(css,/@media\(max-width:420px\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/html\[data-theme="dark"\]/);
 assert.match(css,/rd-v2-command::backdrop/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
 assert.doesNotMatch(ui,/fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|\.\/api\//);
 new vm.Script(ui,{filename:'rd-care-modern-school-v2.js'});
 assert.match(ui,/#rdSidebarNav button\[data-tab\]/);
 assert.match(ui,/stopImmediatePropagation/);
 assert.match(ui,/showModal/);
 assert.match(ui,/item\.button\.click\(\)/);
});

test('LIVE serves V2 after V1 and the safe staff fallback excludes both',async()=>{
 const Server=require('../src/server.cjs');
 const cfg=Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'
 });
 const p={getConnection(){throw Error('static routes cannot query database')}};
 const get=async name=>{
  const out={};
  const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
  const res={writeHead(status,headers){out.status=status;out.headers=headers},
   end(body){out.body=Buffer.isBuffer(body)?body.toString('utf8'):String(body||'')}};
  await Server.handle(req,res,{p,cfg});return out;
 };
 const html=await get('index.html');
 assert.equal(html.status,200);
 for(const resource of ['modern-school.css','modern-school-v2.css','modern-school-ui.js','modern-school-v2.js']){
  assert.ok(html.body.includes('./'+resource+'?rd_design=20261130_'));
  const asset=await get(resource);
  assert.equal(asset.status,200,resource);
  assert.ok(asset.body.length>100,resource);
  assert.match(String(asset.headers['Content-Type']),/css|javascript/);
 }
 assert.ok(html.body.indexOf('./modern-school.css?')<html.body.indexOf('./modern-school-v2.css?'));
 assert.ok(html.body.indexOf('./modern-school-ui.js?')<html.body.indexOf('./modern-school-v2.js?'));
 const fallback=await get('index.html?rd_safe=1');
 assert.equal(fallback.status,200);
 assert.doesNotMatch(fallback.body,/modern-school-v2\.(?:css|js)/);
});
