'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'..','src',name),'utf8');
const shell=read('rd-care-app-shell-v3.css');
const dash=read('rd-care-dashboard-v3.css');
const school=read('rd-care-school-theme-live.css');
const preview=read('legacy-preview.cjs');

function luminance(hex){
 const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>
  v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
function contrast(a,b){
 const [light,dark]=[luminance(a),luminance(b)].sort((x,y)=>y-x);
 return (light+.05)/(dark+.05);
}

test('V3 blue-white reference palette keeps normal-text contrast at 4.5:1',()=>{
 for(const [ink,paper] of [
  ['#233b5b','#ffffff'], // available staff sidebar
  ['#475569','#ffffff'], // category headings
  ['#ffffff','#2563eb'], // selected menu and primary button
  ['#1f4b89','#eaf3ff'], // blue welcome heading
  ['#425776','#e5f1ff'], // blue welcome description
  ['#1d4ed8','#ffffff']  // secondary button
 ]){
  assert.ok(contrast(ink,paper)>=4.5,ink+' on '+paper+' failed WCAG AA');
 }
});
test('V3 overrides legacy school theme nav ink only inside the staff scope',()=>{
 assert.match(school,/--rd-access-nav-ink/);
 assert.match(school,/\.rd-sidebar-link:not\(\.active\)/);
 assert.match(shell,/V3 contrast contract/);
 assert.match(shell,/:root\[data-rd-ui="v3"\]:not\(\[data-theme="dark"\]\)/);
 assert.match(shell,/--rd-access-nav-ink:#233b5b/);
 assert.match(shell,/\.rd-sidebar-nav \.rd-sidebar-link:not\(\.active\):not\(\[aria-current="page"\]\)/);
 assert.match(shell,/color:#233b5b!important;opacity:1!important/);
 assert.match(shell,/\.rd-sidebar-link:is\(\.active,\[aria-current="page"\]\)/);
 assert.match(shell,/background:#2563eb!important;color:#fff!important/);
 assert.match(shell,/data-theme="dark"/);
 assert.doesNotMatch(shell,/^\s*body\s*\{/m);
});
test('V3 welcome hero beats previously configured burgundy, ocean and green themes',()=>{
 assert.match(dash,/V3 dashboard contrast contract/);
 assert.match(dash,/\.rd-workspace \.rd-care-dashboard \.rd-v3-hero/);
 assert.match(dash,/background:linear-gradient\(110deg,#eaf3ff/);
 assert.match(dash,/color:#1f4b89!important/);
 assert.match(dash,/color:#425776!important/);
 assert.match(dash,/\.button\.secondary/);
 assert.match(dash,/:root\[data-rd-ui="v3"\]\[data-theme="dark"\]/);
 for(const source of [shell,dash]){
  assert.equal((source.match(/{/g)||[]).length,(source.match(/}/g)||[]).length);
 }
});
test('LIVE staff serves fresh V3 contrast CSS without enabling V2 visual layers',()=>{
 for(const [name,version] of [
  ['app-shell-v3.css','20261130_v3_03_sidebar'],
  ['dashboard-v3.css','20261130_v3_02_contrast']
 ]){
  assert.ok(preview.includes('./'+name+'?rd_design='+version),
   name+' must use the matching versioned CSS cache key');
 }
 assert.match(preview,/const v3=live&&!portalRoute&&!staffSafe&&/);
 assert.match(preview,/live&&!v3&&!staffSafe\?'<link rel="stylesheet" href="\.\/modern-school-v2\.css/);
 assert.match(preview,/if\(v3\)output=output\.replace\('<html'/);
});
