'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {preview}=require('../src/legacy-preview.cjs');
const Nav=require('../src/rd-care-navigation-scroll.cjs');

const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const originalPortal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
function serve(name,mode='live'){
 const result={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){result.status=status;result.headers=headers},
  end(data){result.body=String(data||'')}};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 assert.equal(preview({method:'GET'},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (_res,status,data)=>{result.status=status;result.body=JSON.stringify(data);}),true);
 assert.equal(result.status,200);
 return result.body;
}
test('staff LIVE navigation scrolls to top after unsaved attendance guard and actual tab switch',()=>{
 const live=serve('app.js');
 assert.ok(live.includes(Nav.MARKER),'staff navigation feature installed');
 const guard=live.indexOf('if(!confirmAttendanceExit())return;');
 const prev=live.indexOf('const previousTab=state.tab;',guard);
 const changed=live.indexOf('portalAdminUI?.cancel();state.tab=tab;',prev);
 const scroll=live.indexOf(Nav.MARKER,changed);
 assert.ok(guard>=0&&prev>guard&&changed>prev&&scroll>changed);
 const next=live.slice(scroll+Nav.MARKER.length).trimStart().split('\n')[0];
 assert.equal(next,"if(previousTab!==tab&&typeof window.scrollTo==='function')window.scrollTo(0,0);");
 const calls=[];const win={scrollTo(...args){calls.push(args)}};
 const apply=new Function('previousTab','tab','window',next);
 apply('dashboard','attendance',win);
 assert.deepEqual(calls,[[0,0]]);
 apply('attendance','attendance',win);
 assert.deepEqual(calls,[[0,0]],'reloading same tab must preserve position');
 apply('attendance','studentPhotos',win);
 assert.deepEqual(calls,[[0,0],[0,0]],'new custom photo menu also scrolls');
 assert.equal(live.split(Nav.MARKER).length-1,1);
});
test('staff scroll enhancement is idempotent, LIVE-only, and never edits RAR originals',()=>{
 const once=Nav.patch('app.js',original);
 assert.notEqual(once,original);
 assert.equal(Nav.patch('app.js',once),once);
 assert.equal(Nav.patch('portal-ui.js',originalPortal),originalPortal);
 const lab=serve('app.js','lab');
 assert.doesNotMatch(lab,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 assert.doesNotMatch(original,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 assert.doesNotMatch(originalPortal,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
 for(const token of ['confirmAttendanceExit','dateOnAttendanceEntry','loadDashboard','loadAttendance']){
  assert.ok(once.includes(token));
 }
});
test('student and guardian already scroll on view-button navigation, not on filtering and repaint',()=>{
 const portal=serve('portal-ui.js');
 assert.match(portal,/function setPortalView\(view,scroll=false\)/);
 assert.match(portal,/if\(scroll\)window\.scrollTo\(0,0\)/);
 assert.match(portal,/setPortalView\(btn\.dataset\.portalView,true\)/);
 assert.match(portal,/setPortalView\(btn\.dataset\.portalOpen,true\)/);
 assert.match(portal,/setPortalView\(state\.view\);/);
 assert.match(portal,/if\(changed\)loadRecords\(\);else renderDashboard\(\)/);
 assert.doesNotMatch(portal,/RD_CARE_STAFF_NAV_SCROLL_TOP_V1/);
});
test('no new auth endpoints, status mutations, or extra JS entrypoint are needed',()=>{
 const adapter=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-navigation-scroll.cjs'),'utf8');
 const previewSource=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(previewSource,/require\('\.\/rd-care-navigation-scroll\.cjs'\)\.patch\(name,data\.toString\('utf8'\)\)/);
 assert.doesNotMatch(adapter,/\b(?:fetch|localStorage|sessionStorage|innerHTML|XMLHttpRequest)\b/);
 assert.doesNotMatch(adapter,/\.pill\[data-status|\/api\/|user\.role|state\.token/);
 assert.match(adapter,/if\(!js\.includes\(guard\)\|\|!js\.includes\(previous\)\|\|!js\.includes\(TARGET\)\)/);
});
