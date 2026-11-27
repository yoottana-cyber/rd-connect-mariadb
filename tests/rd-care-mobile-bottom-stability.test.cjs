'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'../src');
const read=name=>fs.readFileSync(path.join(base,name),'utf8');
const css=read('rd-care-mobile-bottom-stability.css');
const js=read('rd-care-mobile-bottom-stability.js');
const preview=read('legacy-preview.cjs');
const Legacy=require('../src/legacy-preview.cjs');
function serve(name,login='staff',mode='live',safe=false){
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
 }};
 const url='/web/rd-care/original-ui/'+name+
  (name==='index.html'?'?login='+login+(safe?'&rd_safe=1':''):'');
 const out={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(data){out.body=Buffer.isBuffer(data)?data.toString('utf8'):String(data||'')}};
 Legacy.preview({method:'GET',url},res,
  {pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'"}),
  (_,status,obj)=>{out.status=status;out.body=JSON.stringify(obj);return true});
 return out;
}
test('mobile staff and student/guardian bars are fixed, theme-independent and leave safe bottom padding',()=>{
 for(const needle of [
  '.rd-shell .rd-mobile-bar','.rd-portal-mobile .rd-portal-bottom',
  'position:fixed!important','bottom:var(--rd-mobile-fixed-offset,0px)!important',
  'env(safe-area-inset-bottom,0px)','padding-bottom:calc(122px',
  'padding-bottom:calc(130px','z-index:60!important','z-index:90!important',
  '.rd-mobile-sheet:not([hidden])','overscroll-behavior:contain'
 ])assert.ok(css.includes(needle),'missing '+needle);
 assert.doesNotMatch(css,/body\s*\{[^}]*overflow-y:\s*hidden|touch-action:\s*none|data-tab\s*=|behavior_adjustment|display:\s*none\s*!important.*rd-mobile-bar/);
 assert.match(css,/@media print/);
 assert.doesNotMatch(css,/--rd-menu-group-color|data-rd-school-theme="green"/);
 assert.match(css,/width:min\(100%,980px\)/);
});
test('served LIVE pages load fixed-bar correction after theme CSS with no duplicate navigation',()=>{
 for(const role of ['staff','student','guardian']){
  const page=serve('index.html',role);
  assert.equal(page.status,200);
  const html=page.body;
  assert.match(html,/mobile-bottom-stability\.css\?rd_mobile_bottom=20261127_v1/);
  assert.match(html,/mobile-bottom-stability\.js\?rd_mobile_bottom=20261127_v1/);
  assert.ok(html.indexOf('mobile-bottom-stability.css?')>html.indexOf('white-theme.css?'));
  assert.ok(html.indexOf('mobile-bottom-stability.js?')>html.indexOf('school-theme.js?'));
  assert.equal((html.match(/mobile-bottom-stability\.css\?/g)||[]).length,1);
  assert.equal((html.match(/mobile-bottom-stability\.js\?/g)||[]).length,1);
 }
 for(const name of ['mobile-bottom-stability.css','mobile-bottom-stability.js']){
  assert.equal(serve(name).status,200);
  assert.match(serve(name).headers['Content-Type'],name.endsWith('.css')?/text\/css/:/javascript/);
  assert.equal(serve(name,'staff','lab').status,404);
 }
 assert.equal(serve('index.html','staff','lab').body.includes('mobile-bottom-stability'),false);
 assert.equal(serve('index.html','staff','live',true).body.includes('mobile-bottom-stability'),false);
 assert.match(preview,/RD_CARE/);
 assert.match(js,/MutationObserver/);
 assert.doesNotMatch(js,/fetch\(|localStorage|sessionStorage|preventDefault\(|stopPropagation\(|removeChild\(|appendChild\(/);
});
function simulate(role='staff'){
 let cssOffset=0,updates=[],focused=null,started=false,observed=false,barBottom=740;
 const callbacks={},queue=[],vvCallbacks={}, vv={
  offsetTop:0,height:700,addEventListener(type,fn){vvCallbacks[type]=fn}
 };
 const node={isConnected:true,getBoundingClientRect:()=>({
  height:80,width:360,bottom:barBottom-cssOffset
 })};
 const document={
  documentElement:{style:{setProperty(key,value){
   assert.equal(key,'--rd-mobile-fixed-offset');
   cssOffset=Number.parseInt(value,10);updates.push(cssOffset);
  }}},
  body:{},readyState:'complete',activeElement:null,
  getElementById:id=>id==='app'?{}:null,
  querySelector:query=>{
   if(role==='staff'&&query.includes('.rd-shell .rd-mobile-bar'))return node;
   if(role==='guardian'&&query.includes('.rd-portal-mobile .rd-portal-bottom'))return node;
   return null;
  },
  addEventListener(type,fn){callbacks[type]=fn}
 };
 const window={
  visualViewport:vv,innerWidth:360,innerHeight:800,
  addEventListener(type,fn){callbacks['window:'+type]=fn},
  requestAnimationFrame(fn){queue.push(fn);return queue.length+1}
 };
 class MutationObserver{constructor(fn){this.fn=fn}observe(){observed=true;callbacks.mutation=this.fn}}
 vm.runInNewContext(js,{document,window,MutationObserver});
 const flush=()=>{if(queue.length)queue.shift()()};
 flush();
 return {document,window,vv,node,callbacks,vvCallbacks,updates,flush,offset:()=>cssOffset,
  moveBottom:v=>{barBottom=v},observer:()=>observed};
}
test('visible-viewport correction follows address bar without following content scroll',()=>{
 for(const role of ['staff','guardian']){
  const sim=simulate(role);
  assert.equal(sim.observer(),true);
  assert.equal(sim.offset(),40,'correct initial 40px drift');
  sim.vv.height=660;
  sim.vvCallbacks.resize();
  sim.flush();
  assert.equal(sim.offset(),80,'correct browser toolbar change');
  sim.moveBottom(820);
  sim.vvCallbacks.scroll();
  sim.flush();
  assert.equal(sim.offset(),160,'correct if an ancestor moved with scroll');
  sim.moveBottom(820);
  sim.vvCallbacks.scroll();
  sim.flush();
  assert.equal(sim.offset(),160,'no oscillation when bar is aligned');
 }
});
test('keyboard focus never raises the fixed menu above on-screen form fields',()=>{
 const sim=simulate('guardian');
 assert.equal(sim.offset(),40);
 sim.document.activeElement={tagName:'INPUT'};
 sim.vv.height=300;
 sim.callbacks.focusin();
 sim.flush();
 assert.equal(sim.offset(),0,'clear correction while keyboard visible');
 sim.document.activeElement=null;
 sim.vv.height=700;
 sim.callbacks.focusout();
 sim.flush();
 assert.equal(sim.offset(),40,'restore correction after keyboard closes');
});
test('mobile scripts preserve original data-tab and portal view selection handlers',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const portal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 assert.match(app,/\$\$\('\[data-tab\]'\)\.forEach/);
 assert.match(portal,/data-portal-view/);
 assert.doesNotMatch(js,/\.innerHTML\s*=|\.replaceChildren\(|\.click\(|\.focus\(/);
});
