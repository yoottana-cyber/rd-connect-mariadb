'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const css=read('src/rd-care-dashboard-v3.css');
const src=read('src/rd-care-dashboard-ui.cjs');
const app=read('legacy-original-web/app.js');
const bridge=read('src/rd-care-app-shell-v3.cjs');
test('V3 dashboard has hero, real metrics, advisor work and optional right widgets',()=>{
 assert.match(css,/\.rd-v3-dashboard-grid/);
 assert.match(css,/grid-template-areas:"hero side" "advisory side" "kpis side" "main side"/);
 assert.match(css,/\.rd-v3-dashboard-grid>\.rd-v3-dashboard-aside/);
 assert.match(css,/\.rd-care-dash-overview/);
 assert.match(css,/repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-width:1439px\)/);
 assert.match(css,/@media\(max-width:1199px\)/);
 assert.match(css,/@media\(max-width:767px\)/);
 assert.match(css,/@media\(max-width:350px\)/);
 assert.match(bridge,/rd-v3-dashboard-grid/);
 for(const anchor of ['renderAttendanceCharts(s)','statuses.map(row)','focus.map(row)',
   'dashboardFilters','teacherDailyWorkMarkup','drawAttendanceShare','data-quick-tab']){
  assert.ok(src.includes(anchor),'live dashboard data/action missing: '+anchor);
 }
 assert.match(app,/api\('\/api\/dashboard\?date='/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});
