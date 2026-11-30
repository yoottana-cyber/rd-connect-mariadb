'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');

const css=read('src/rd-care-app-shell-v3.css');
const preview=read('src/legacy-preview.cjs');
const app=read('legacy-original-web/app.js');
const photo=read('src/rd-care-student-photos-addon.js');
const dmc=read('src/rd-care-dmc-history-addon.js');
const professional=read('src/legacy-professional-ui.css');
const scope=css.split('RD_CARE_V3_GLOBAL_STUDENT_SEARCH_RESPONSIVE_20261130')[1];

test('V3 staff search layout covers attendance and other pages, not just the dashboard',()=>{
 assert.ok(scope,'scoped V3 search styles must exist');
 assert.match(app,/class="rd-global-search" aria-label="ค้นหานักเรียนทั้งโรงเรียน"/);
 assert.match(app,/id="rdGlobalSearch"/);
 assert.match(app,/id="rdSearchFeedback"/);
 assert.match(app,/id="rdSearchResults"/);
 assert.match(professional,/\.rd-workspace:has\(> \.rd-care-dashboard\) \.rd-global-search/);
 assert.match(scope,/\.rd-shell \.rd-workspace > \.rd-global-search/);
 assert.doesNotMatch(scope,/\.rd-workspace:has\(> \.rd-care-dashboard\)/);
 assert.match(scope,/container-name:rd-v3-workspace/);
 assert.match(scope,/container-type:inline-size/);
});
test('Both authorized shortcuts retain native actions and have explicit grid placement',()=>{
 assert.match(photo,/schoolSearch\.append\(b\)/);
 assert.match(photo,/rd-photo-top-shortcut/);
 assert.match(photo,/b\.addEventListener\('click',open\)/);
 assert.match(dmc,/area\.append\(button\('📚 ประวัตินักเรียน'/);
 assert.match(dmc,/rd-dmc-shortcut/);
 assert.match(scope,/grid-template-areas:\s*"label label"\s*"input input"\s*"dmc photo"\s*"feedback feedback"\s*"results results"!important/);
 assert.match(scope,/\.rd-global-search > \.rd-dmc-shortcut\{\s*grid-area:dmc!important/);
 assert.match(scope,/\.rd-global-search > \.rd-photo-top-shortcut\{\s*grid-area:photo!important/);
 assert.match(scope,/#rdSearchFeedback\{\s*grid-area:feedback!important/);
 assert.match(scope,/#rdSearchResults\[hidden\]\{\s*display:none!important/);
});
test('V3 search responds to available content width and preserves focus and dark mode',()=>{
 assert.match(scope,/@container rd-v3-workspace \(min-width:800px\)/);
 assert.match(scope,/grid-template-areas:\s*"label input dmc photo"\s*"feedback feedback feedback feedback"/);
 assert.match(scope,/@container rd-v3-workspace \(max-width:370px\)/);
 assert.match(scope,/min-width:0!important/);
 assert.match(scope,/white-space:normal!important/);
 assert.match(scope,/:focus-visible/);
 assert.match(scope,/data-theme="dark"/);
 assert.match(scope,/#rdGlobalSearch/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});
test('V3 only refreshes staff App Shell CSS; V2 remains separately selectable',()=>{
 assert.ok(preview.includes('app-shell-v3.css?rd_design=20261130_v3_04_search'));
 assert.ok(preview.includes('dashboard-v3.css?rd_design=20261130_v3_02_contrast'));
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/live&&!v3&&!staffSafe\?'<link rel="stylesheet" href="\.\/modern-school-v2\.css/);
});
