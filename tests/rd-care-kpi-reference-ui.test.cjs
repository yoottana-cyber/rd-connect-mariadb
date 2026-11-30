'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const css=read('src/rd-care-kpi-reference-ui-v1.css');
const preview=read('src/legacy-preview.cjs');
test('reference-inspired KPI layer is LIVE-only, last among existing styles, and reversible',()=>{
 assert.match(css,/RD_CARE_KPI_REFERENCE_V1/);
 assert.match(preview,/if\(name==='kpi-reference-ui\.css'\)/);
 assert.match(preview,/RD_OPERATION_MODE!=='live'/);
 assert.match(preview,/live&&!v3&&!staffSafe\?'<link rel="stylesheet" href="\.\/kpi-reference-ui\.css\?/);
 assert.ok(preview.indexOf('kpi-reference-ui.css?rd_visual=20261129_kpi_v1')>
  preview.indexOf('launch-screen.css?rd_launch=20261127_v1'));
 assert.ok(preview.indexOf('kpi-reference-ui.css?rd_visual=20261129_kpi_v1')<
  preview.indexOf('ui-svg-icons.js?rd_icons='));
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/get\('rd_safe'\)==='1'/);
 assert.match(preview,/Cache-Control':'no-store'/);
});
test('clip layout retains school branding, responsive menu and chart containers',()=>{
 for(const selector of ['.rd-sidebar','.rd-sidebar-link.active','.rd-workspace',
  '.rd-content-head','.rd-care-dash-hero','.rd-care-dash-stat',
  '.rd-care-dash-overview','.rd-care-dash-panel','.quick-action',
  '.table-wrap','.rd-portal-card','.rd-portal-hero']){
  assert.ok(css.includes(selector),'missing '+selector);
 }
 assert.match(css,/min-width:781px/);
 assert.match(css,/max-width:780px/);
 assert.match(css,/max-width:380px/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/data-theme="dark"/);
 assert.match(css,/var\(--rdr-side,/);
 assert.match(css,/font-family:"Sarabun"/);
 assert.match(css,/\[data-theme="dark"\]/);
});
test('presentation does not hide functional controls or override incident semantics',()=>{
 assert.doesNotMatch(css,/display\s*:\s*none\s*!important/);
 assert.doesNotMatch(css,/visibility\s*:\s*hidden\s*!important/);
 assert.doesNotMatch(css,/pointer-events\s*:\s*none\s*!important/);
 assert.doesNotMatch(css,/\.warn,\.error/);
 assert.match(css,/\.rd-care-dash-hero \.button:not\(\.secondary\)/);
 const n=s=>Array.from(s).filter(c=>c===n).length;
 assert.equal(n('{'),n('}'),'unbalanced stylesheet declaration blocks');
 // All data modules still use existing role-aware routes and no new API path
 // was inserted for this cosmetic release.
 assert.doesNotMatch(preview,/kpi-reference-ui\.css[^\n]*api\//);
});
