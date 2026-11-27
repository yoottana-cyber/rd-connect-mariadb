'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Legacy=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../src');
const css=fs.readFileSync(path.join(root,'rd-care-launch-screen.css'),'utf8');
const js=fs.readFileSync(path.join(root,'rd-care-launch-screen.js'),'utf8');
const preview=fs.readFileSync(path.join(root,'legacy-preview.cjs'),'utf8');
const archived=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/index.html'),'utf8');
function serve(name,role='staff',mode='live',safe=false){
 const url='/web/rd-care/original-ui/'+name+
  (name==='index.html'?'?login='+role+(safe?'&rd_safe=1':''):'');
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const out={status:0,headers:{},body:''};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(data){out.body=Buffer.isBuffer(data)?data.toString('utf8'):String(data||'')}};
 const found=Legacy.preview({method:'GET',url},res,
  {pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:"}),
  (_,status,payload)=>{out.status=status;out.body=JSON.stringify(payload);return true});
 assert.equal(found,true);
 return out;
}
test('LIVE staff/student/guardian initial loading view is modern and never shows a version label',()=>{
 for(const role of ['staff','student','guardian']){
  const html=serve('index.html',role).body;
  assert.match(html,/id="rdLaunchScreen"/);
  assert.match(html,/class="rd-launch"/);
  assert.match(html,/<h1 class="rd-launch-title">RD Care<\/h1>/);
  assert.match(html,/โรงเรียนรัษฎา/);
  assert.match(html,/กำลังเปิดระบบ…/);
  assert.match(html,/aria-live="polite"/);
  assert.match(html,/data-rd-launch-status/);
  assert.match(html,/rd-launch-retry" hidden/);
  assert.doesNotMatch(html,/rd-care-version-label|aria-label="เวอร์ชัน RD Care"/);
  assert.doesNotMatch(html,/กำลังเตรียม RD CONNECT/);
  assert.equal((html.match(/id="rdLaunchScreen"/g)||[]).length,1);
  assert.match(html,/<meta name="rd-connect-release" content="[a-f0-9]{20}">/);
  assert.match(html,/launch-screen\.css\?rd_launch=20261127_v1/);
  assert.match(html,/launch-screen\.js\?rd_launch=20261127_v1/);
  assert.ok(html.indexOf('launch-screen.css?rd_launch')>html.indexOf('white-theme.css?rd_white'));
  assert.ok(html.indexOf('launch-screen.js?rd_launch')>html.indexOf('school-theme.js?rd_theme'));
  assert.match(html,role==='staff'?/type="module" src="\.\/app\.js\?rd_build=/:/type="module" src="\.\/portal-entry\.js\?rd_build=/);
 }
 assert.match(serve('index.html','staff','live',true).body,/rdLaunchScreen/);
 assert.equal(archived.includes('rdLaunchScreen'),false,'archived RAR page remains untouched');
});
test('LAB still uses original loading markup and no LIVE splash assets',()=>{
 const lab=serve('index.html','student','lab').body;
 assert.doesNotMatch(lab,/id="rdLaunchScreen"/);
 assert.doesNotMatch(lab,/launch-screen\.(?:css|js)/);
 assert.match(lab,/<p class="loading">กำลังเตรียม RD Care…<\/p>/);
 assert.doesNotMatch(lab,/rd-connect-release/);
 assert.match(lab,/type="module" src="\.\/app\.js"/);
});
test('LIVE splash CSS/JS assets are same-origin, cache-safe and LAB inaccessible',()=>{
 for(const [name,type] of [['launch-screen.css',/text\/css/],['launch-screen.js',/javascript/]]){
  const loaded=serve(name);
  assert.equal(loaded.status,200);
  assert.match(loaded.headers['Content-Type'],type);
  assert.equal(loaded.headers['Cache-Control'],'no-store');
  assert.equal(serve(name,'staff','lab').status,404);
 }
 assert.match(preview,/const loading='<div id="app"><p class="loading">กำลังเตรียม RD CONNECT…<\/p><\/div>'/);
 assert.match(preview,/Build fingerprint remains in the nonvisual rd-connect-release meta tag/);
 assert.doesNotMatch(preview,/rd-care-version-label/);
});
test('visual style is responsive and accessible without artificial progress percentages',()=>{
 assert.match(css,/#app > \.rd-launch/);
 assert.match(css,/min-height:100dvh/);
 assert.match(css,/env\(safe-area-inset-bottom,0px\)/);
 assert.match(css,/font-family:"Sarabun"/);
 assert.match(css,/rd-launch-progress::before/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(css,/@media\(max-width:480px\)/);
 assert.match(css,/:root\[data-theme="dark"\]/);
 assert.match(css,/--rdr-accent/);
 assert.doesNotMatch(css,/progress-value|[1-9][0-9]?% เสร็จ|body\s*\{[^}]*overflow:hidden/);
 assert.doesNotMatch(js,/setInterval|fetch\(|localStorage|sessionStorage|document\.body\.style|password|token/);
 assert.doesNotThrow(()=>new Function(js));
});
function simulate(connected=true){
 const state={status:'กำลังเปิดระบบ…',hidden:true,click:false,timer:null,delay:null,handlers:{}};
 const retry={hidden:true,addEventListener(type,fn){state.handlers[type]=fn}};
 const status={set textContent(value){state.status=value},get textContent(){return state.status}};
 const startup={isConnected:connected,parentElement:{id:'app'},querySelector(q){
  return q==='.rd-launch-retry'?retry:q==='[data-rd-launch-status]'?status:null
 }};
 const document={getElementById:id=>id==='rdLaunchScreen'?startup:null};
 const window={setTimeout(fn,delay){state.timer=fn;state.delay=delay},
  location:{reload(){state.click=true}}};
 vm.runInNewContext(js,{document,window});
 return {state,retry,startup};
}
test('startup recovery appears only after a stalled boot and does not delay login',()=>{
 const page=simulate();
 assert.equal(page.state.delay,12000);
 assert.equal(page.retry.hidden,true);
 page.state.timer();
 assert.equal(page.retry.hidden,false);
 assert.equal(page.state.status,'การเชื่อมต่อใช้เวลานานกว่าปกติ');
 page.state.handlers.click();
 assert.equal(page.state.click,true);
});
test('when app replaces splash before timeout, recovery never obscures real page',()=>{
 const page=simulate(false);
 page.state.timer();
 assert.equal(page.retry.hidden,true);
 assert.equal(page.state.status,'กำลังเปิดระบบ…');
});
test('portal direct startup recovery and existing app routes remain present',()=>{
 const entry=fs.readFileSync(path.join(root,'rd-care-portal-entry.js'),'utf8');
 const staff=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 assert.match(entry,/if\(!ready\)recovery/);
 assert.match(staff,/function mount\(content\)/);
 assert.match(preview,/rd-connect-release/);
});
