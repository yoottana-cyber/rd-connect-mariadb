'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'src/legacy-professional-ui.css'),'utf8');
const ui=css.split('/* RD Care • Mobile Workspaces v1')[1];
function served(name,mode='live'){
 const result={};
 const req={method:'GET'};
 const res={
  writeHead(status,headers){result.status=status;result.headers=headers},
  end(body){result.body=body?String(body):''}
 };
 const handled=preview(req,res,{pathname:'/original-ui/'+name},{
  mount:'/web/rd-connect-rebuild-lab',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}
 },()=>({'Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'"}),
 (_res,status,obj)=>{result.status=status;result.body=JSON.stringify(obj)});
 // preview() sends through res; some synchronous static routes return undefined.
 assert.ok(handled===undefined||handled===true);
 return result;
}
test('all major record interfaces receive mobile-first improvements in the LIVE CSS layer',()=>{
 assert.ok(ui,'missing RD Care responsive enhancement');
 for(const selector of [
  '.rd-mobile-sheet-grid button','.rd-mobile-sheet-actions button',
  '.rd-mobile-sheet-heading button','.period-grid-scroll',
  '.rd-criteria-table-scroll','.rd-import-table-scroll',
  '.rd-affairs-table-scroll','.period-tabs button','.rd-affairs-tabs button',
  '.portal-account-tabs .button','.rd-att-filters','.rd-criteria-filters',
  '.rd-stat-filters','.score-search','.portal-list-controls',
  '.rd-portal-date-grid','.rd-affairs-modal-dialog','.table-wrap'
 ])assert.ok(ui.includes(selector),'missing responsive selector '+selector);
 assert.match(ui,/@media\(max-width:780px\)/);
 assert.match(ui,/@media\(max-width:560px\)/);
 assert.match(ui,/@media\(max-width:390px\)/);
 assert.match(ui,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(ui,/grid-template-columns:minmax\(0,1fr\)/);
});
test('mobile tables retain all original data cells and horizontal scrolling',()=>{
 assert.match(ui,/overflow-x:auto/);
 assert.match(ui,/overscroll-behavior-x:contain/);
 assert.match(ui,/scrollbar-color:/);
 assert.match(ui,/\.rd-shell \.rd-workspace \.table :is\(th,td\)/);
 assert.match(ui,/min-height:44px/);
 assert.doesNotMatch(ui,/\b(?:display\s*:\s*none|visibility\s*:\s*hidden|pointer-events\s*:\s*none)\b/i);
 assert.doesNotMatch(ui,/\b(?:position\s*:\s*(?:fixed|absolute)|!important|z-index\s*:|table-layout\s*:)\b/i);
 assert.doesNotMatch(ui,/\b(?:column-count|nth-child\(.*\)\s*\{\s*display)\b/i);
});
test('responsive patch changes presentation only, no requests, login or schema state',()=>{
 assert.doesNotMatch(ui,/@import|url\s*\(\s*['"]?https?:/i);
 assert.doesNotMatch(ui,/\b(?:fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|innerHTML|addEventListener)\b/);
 assert.doesNotMatch(ui,/\b(?:display\s*:\s*contents|overflow\s*:\s*hidden|animation\s*:)\b/i);
 const unchanged=fs.readFileSync(path.join(root,'legacy-original-web/mobile-app.css'),'utf8');
 assert.doesNotMatch(unchanged,/RD Care • Mobile Workspaces v1/);
});
test('new CSS is served only in LIVE, after the original design CSS, with cache-busting',()=>{
 const html=served('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/rd-design-system\.css/);
 assert.match(html.body,/professional-ui\.css\?rd_visual=20261109_dashboard_v3/);
 assert.ok(html.body.indexOf('rd-design-system.css')<html.body.indexOf('professional-ui.css'));
 const styles=served('professional-ui.css');
 assert.equal(styles.status,200);
 assert.match(styles.headers['Content-Type'],/text\/css/);
 assert.equal(styles.body,css);
 assert.equal(styles.headers['Content-Length'],Buffer.byteLength(css));
 assert.equal(served('professional-ui.css','lab').status,404);
 assert.doesNotMatch(served('index.html','lab').body,/rd_visual=20261109_dashboard_v3/);
});
test('mobile controls remain keyboard-accessible and login/portal role selectors are not altered',()=>{
 for(const token of [
  '.rd-mobile-sheet-grid button','.rd-mobile-sheet-actions button',
  '.rd-mobile-sheet-heading button','.period-tabs button',
  '.rd-settings-tabs button','.rd-affairs-tabs button'
 ])assert.ok(ui.includes(token));
 assert.match(ui,/min-width:44px/);
 assert.match(ui,/min-height:46px/);
 assert.match(ui,/min-height:48px/);
 assert.ok(css.includes('focus-visible'),'existing focus indicator must be preserved');
 assert.doesNotMatch(ui,/\.login-wrap.*\{\s*display:/);
 assert.doesNotMatch(ui,/\.rd-portal-mobile.*\{\s*display:/);
});
