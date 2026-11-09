'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=path.resolve(__dirname,'..');
const professional=fs.readFileSync(path.join(src,'src/legacy-professional-ui.css'),'utf8');
const patch=professional.split('/* RD Care — Thai Readability v1')[1];
const fallback=fs.readFileSync(path.join(src,'public/font.css'),'utf8');
const fallbackHtml=fs.readFileSync(path.join(src,'public/index.html'),'utf8');
const preview=fs.readFileSync(path.join(src,'src/legacy-preview.cjs'),'utf8');
test('readability improvements cover real LIVE pages without editing the signed original UI',()=>{
 assert.ok(patch,'RD Care typography patch must be served after existing styling');
 for(const area of ['.rd-shell','.rd-workspace','.rd-sidebar','.table',
  '.rd-settings','.rd-portal-mobile','.rd-portal-bottom','.login-wrap',
  '.rd-mobile-bar','.field label','.quick-action']){
  assert.ok(patch.includes(area),'no readable typography for '+area);
 }
 assert.match(patch,/font-size:16px/);
 assert.match(patch,/font-size:14px/);
 assert.match(patch,/font-size:13px/);
 assert.match(patch,/line-height:1\.7/);
 assert.match(patch,/@media\(max-width:780px\)/);
 assert.match(patch,/@media\(max-width:360px\)/);
 assert.match(patch,/@media print/);
 assert.doesNotMatch(patch,/\.rd-portal-score\b/,'large student score must not shrink');
 assert.doesNotMatch(patch,/\b(?:display\s*:\s*none|visibility\s*:\s*hidden|pointer-events\s*:\s*none|!important)\b/);
 assert.doesNotMatch(patch,/@import|url\(\s*['"]?https?:/,'no external font fetch dependency');
});
test('browser-native Thai font stack works for Android iPhone and Windows',()=>{
 for(const css of [professional,fallback]){
  for(const font of ['Noto Sans Thai','Leelawadee UI','Thonburi','Tahoma'])
   assert.ok(css.includes(font),'Thai font fallback missing '+font);
 }
 assert.match(fallback,/body\{font-size:16px;line-height:1\.72\}/);
 assert.match(fallback,/\.table th,\.table td\{font-size:14px/);
 assert.match(fallback,/input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\),select,textarea/);
 assert.match(fallback,/@media\(max-width:780px\)/);
 assert.match(fallback,/\.mobile-bar \.mobile-label\{font-size:10px\}/);
});
test('font refresh is versioned in both the main original-web and fallback entrypoints',()=>{
 assert.match(preview,/professional-ui\.css\?rd_visual=20261109_readability_v1/);
 assert.match(fallbackHtml,/font\.css\?v=font20261109_readable_v2/);
 assert.equal((fallbackHtml.match(/font\.css\?v=/g)||[]).length,1);
 assert.doesNotMatch(fallbackHtml,/fonts\.googleapis\.com|fonts\.gstatic\.com/);
 assert.match(fallbackHtml,/<title>RD Care/);
});
test('typography patch does not change API, DB, auth, password or device UI identifiers',()=>{
 for(const css of [patch,fallback]){
  assert.doesNotMatch(css,/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage)\s*\(/);
  assert.doesNotMatch(css,/rd_connect_[a-z_]+|rd_session|student_enrollments|guardian_student_links/);
  assert.doesNotMatch(css,/position\s*:\s*(?:fixed|absolute)/);
 }
 const original=fs.readFileSync(path.join(src,'legacy-original-web/index.html'),'utf8');
 assert.doesNotMatch(original,/professional-ui\.css|font20261109_readable_v2/);
});
