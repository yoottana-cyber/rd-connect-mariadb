'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const shell=read('src/rd-care-app-shell-v3.css');
const mobile=read('src/rd-care-mobile-v3.css');
const components=read('src/rd-care-components-v3.css');
const ui=read('src/rd-care-ui-v3.js');
const nav=read('src/rd-care-mobile-nav-mount.cjs');
test('V3 mobile fits viewport and preserves one Safari-safe bottom-navigation owner',()=>{
 assert.match(mobile,/@media\(max-width:780px\)/);
 assert.match(mobile,/@media\(min-width:781px\) and \(max-width:1023px\)/);
 assert.match(mobile,/@media\(max-width:360px\)/);
 assert.match(mobile,/body > \.rd-mobile-bar/);
 assert.match(mobile,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(mobile,/env\(safe-area-inset-bottom,0px\)/);
 assert.match(mobile,/body > \.rd-mobile-sheet:not\(\[hidden\]\)/);
 assert.match(mobile,/min-width:0!important/);
 assert.doesNotMatch(mobile,/body\s*\{[^}]*overflow-x:\s*hidden/s);
 assert.match(nav,/rdCareAttachMobileFloatingV3/);
 assert.match(nav,/rdCareRemoveMobileFloatingV3/);
 assert.match(nav,/bindMobileMenu/);
});
test('V3 command palette operates on allowed navigation, not forged API calls',()=>{
 new vm.Script(ui);
 assert.match(ui,/document\.documentElement\.dataset\.rdUi!=='v3'/);
 assert.match(ui,/#rdSidebarNav button\[data-tab\]/);
 assert.match(ui,/item\.button\.click\(\)/);
 assert.match(ui,/input\.id='rdV3MobileSearch'/);
 assert.equal((ui.match(/event\.key\.toLowerCase\(\)==='k'/g)||[]).length,1);
 assert.doesNotMatch(ui,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|\bapi\s*\(/);
 for(const css of [shell,mobile,components]){
  assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
 }
 assert.match(shell,/#2563eb/);
 assert.match(shell,/--ui-sidebar:#fff/);
 assert.match(shell,/grid-template-areas:"sidebar topbar" "sidebar content"/);
 assert.match(components,/\.rd-v3-command::backdrop/);
 assert.match(components,/:focus-visible/);
 assert.match(components,/prefers-reduced-motion:reduce/);
});
