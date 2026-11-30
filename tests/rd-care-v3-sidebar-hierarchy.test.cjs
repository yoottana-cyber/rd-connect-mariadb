'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(base,'src/rd-care-app-shell-v3.css'),'utf8');
const preview=fs.readFileSync(path.join(base,'src/legacy-preview.cjs'),'utf8');
const schoolTheme=fs.readFileSync(path.join(base,'src/rd-care-school-theme-live.css'),'utf8');

test('V3 staff sidebar separates category headings with a distinct surface and divider',()=>{
 assert.match(css,/RD_CARE_V3_SIDEBAR_HIERARCHY_20261130/);
 const section=css.split('RD_CARE_V3_SIDEBAR_HIERARCHY_20261130')[1];
 assert.match(section,/\.rd-sidebar \.rd-sidebar-group\{/);
 assert.match(section,/border-bottom:1px solid var\(--ui-border,#e2e8f0\)!important/);
 assert.match(section,/\.rd-sidebar-group:last-child\{/);
 assert.match(section,/\.rd-sidebar-group\[data-nav-group\] > \.rd-sidebar-group-heading\{/);
 assert.match(section,/background:#eef4fc!important;color:#475569!important/);
 assert.match(section,/box-shadow:inset 3px 0 var\(--rd-nav-group-accent,#93b5df\)!important/);
 assert.match(section,/\.rd-sidebar-group \.rd-sidebar-link\{/);
 assert.match(section,/min-height:44px!important/);
 assert.match(section,/\.rd-sidebar-group \.rd-sidebar-link:is\(\.active,\[aria-current="page"\]\)/);
 assert.match(section,/background:#2563eb!important;color:#fff!important/);
 assert.match(schoolTheme,/--rd-nav-group-accent/);
});
test('V3 hierarchy supports accessible contrast and dark backgrounds',()=>{
 assert.match(css,/:root\[data-rd-ui="v3"\]:not\(\[data-theme="dark"\]\) body/);
 assert.match(css,/:root\[data-rd-ui="v3"\]\[data-theme="dark"\] body/);
 assert.match(css,/background:#263a56!important;color:#d9e6f7!important/);
 assert.match(css,/\.rd-sidebar-group-heading[\s\S]*?opacity:1!important/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});
test('Category label surfaces stay hidden on compact iPad rail and collapsed desktop sidebar',()=>{
 const section=css.split('Match heading specificity when hiding labels in the compact iPad rail.')[1]
  ?.split('/* RD_CARE_V3_GLOBAL_STUDENT_SEARCH_RESPONSIVE_20261130')[0];
 assert.ok(section,'tablet specificity repair exists');
 // Inspect only the compact-sidebar block, not later styles such as hidden
 // student-search results. Appending other V3 modules must not break this test.
 assert.match(section,/@media\(min-width:781px\) and \(max-width:1023px\)/);
 assert.match(section,/@media\(min-width:1024px\)/);
 assert.match(section,/\.rd-sidebar-group\[data-nav-group\] > \.rd-sidebar-group-heading\{/);
 assert.match(section,/\.rd-layout\.sidebar-collapsed \.rd-sidebar/);
 assert.equal((section.match(/display:none!important/g)||[]).length,2);
});
test('V3 refreshes only the sidebar CSS while preserving existing Dashboard V3 version',()=>{
 assert.ok(preview.includes('app-shell-v3.css?rd_design=20261130_v3_04_search'));
 assert.ok(preview.includes('dashboard-v3.css?rd_design=20261130_v3_02_contrast'));
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/live&&!v3&&!staffSafe\?'<link rel="stylesheet" href="\.\/modern-school-v2\.css/);
});
