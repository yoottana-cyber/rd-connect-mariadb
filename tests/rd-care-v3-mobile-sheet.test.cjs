'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
const original=read('legacy-original-web/mobile-nav.js');
const groups=require('../src/rd-care-navigation-categories.cjs');
const v3Css=read('src/rd-care-mobile-v3.css');
const dashboard=read('src/rd-care-dashboard-v3.css');
const preview=read('src/legacy-preview.cjs');

test('staff drawer omits student and guardian sign-in links without changing source or staff actions',()=>{
 const served=groups.patch('mobile-nav.js',original);
 assert.match(original,/href="\.\/\?login=student"/);
 assert.match(original,/href="\.\/\?login=guardian"/);
 assert.doesNotMatch(served,/href="\.\/\?login=(student|guardian)"/);
 assert.doesNotMatch(served,/rd-mobile-role-link/);
 for(const id of ['rdMobileSheet','rdOpenMobileMenu','rdCloseMobileMenu',
  'rdMenuInstall','rdMenuLogout','rdMenuTheme','rd-mobile-sheet-groups','rd-mobile-bar']){
  assert.ok(served.includes(id),'staff control missing '+id);
 }
 assert.match(served,/\[\x27notifications\x27,\x27แจ้งเตือน\x27/);
 assert.doesNotMatch(served,/<button type="button" data-tab="notifications">🔔 ตั้งค่าแจ้งเตือน<\/button>/);
 assert.match(served,/data-nav-group/);
 assert.equal(groups.patch('mobile-nav.js',served),served);
 assert.equal(groups.patch('portal-ui.js',original),original);
});
test('V3 sheet scrolls as a single iOS-safe pane and its footer cannot cover menu choices',()=>{
 const section=v3Css.split('RD_CARE_V3_MOBILE_SHEET_SCROLL_FIX_20261130')[1];
 assert.ok(section,'responsive staff drawer must be present');
 assert.match(section,/body > \.rd-mobile-sheet:not\(\[hidden\]\)\{/);
 assert.match(section,/overflow-y:auto!important/);
 assert.match(section,/max-height:calc\(100dvh - env\(safe-area-inset-top,0px\) - 10px\)!important/);
 assert.match(section,/\.rd-mobile-sheet-groups\{[\s\S]*?overflow:visible!important/);
 assert.match(section,/\.rd-mobile-sheet-actions\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
 assert.match(section,/position:static!important/);
 assert.match(section,/padding:13px 13px calc\(24px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
 assert.match(section,/\.rd-mobile-sheet-heading\{[\s\S]*?position:sticky!important/);
 assert.match(section,/body > \.rd-mobile-sheet \.rd-mobile-role-link\{[\s\S]*?display:none!important/);
});
test('V3 bottom check-in has no giant inherited circular button or ring covering nearby actions',()=>{
 const section=v3Css.split('RD_CARE_V3_MOBILE_SHEET_SCROLL_FIX_20261130')[1];
 assert.match(section,/\.rd-mobile-bar \.rd-mobile-primary\{/);
 assert.match(section,/width:100%!important/);
 assert.match(section,/margin-top:0!important/);
 assert.match(section,/border-radius:12px!important/);
 assert.match(section,/\.rd-mobile-primary::after\{[\s\S]*?content:none!important/);
 assert.match(section,/\.rd-mobile-primary::before,/);
 assert.match(v3Css,/z-index:91!important/);
 assert.match(v3Css,/body > \.rd-mobile-shade:not\(\[hidden\]\)/);
 assert.match(dashboard,/RD_CARE_V3_COMPACT_MOBILE_HERO_20261130/);
 assert.match(dashboard,/height:auto!important/);
 assert.match(dashboard,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
 for(const src of [v3Css,dashboard]){
  assert.equal((src.match(/{/g)||[]).length,(src.match(/}/g)||[]).length);
 }
});
test('mobile repair is versioned, LIVE staff-only and leaves student/guardian entry separate',()=>{
 assert.ok(preview.includes('mobile-v3.css?rd_design=20261130_v3_05_mobile'));
 assert.ok(preview.includes('dashboard-v3.css?rd_design=20261130_v3_05_mobile'));
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/if\(compat&&cfg\.env\.RD_OPERATION_MODE==='live'&&\s*\['navigation-ui\.js','mobile-nav\.js','app\.js','admin-settings\.js'\]/);
 assert.match(preview,/rd-care-navigation-categories\.cjs/);
 assert.doesNotMatch(v3Css,/^\s*\.rd-portal-mobile\s*\{/m);
});
