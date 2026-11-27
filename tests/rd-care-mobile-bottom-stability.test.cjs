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
test('staff bar stays fixed at bottom zero: no cumulative visual viewport offset',()=>{
 assert.match(css,/body > \.rd-mobile-bar/);
 assert.match(css,/position:fixed!important;top:auto!important;bottom:0!important/);
 assert.match(css,/inset-block-end:0!important/);
 assert.match(css,/z-index:60!important/);
 assert.match(css,/padding-bottom:calc\(10px \+ env\(safe-area-inset-bottom,0px\)\)/);
 assert.match(css,/\.rd-shell\{\s*padding-bottom:calc\(122px/);
 assert.doesNotMatch(css,/--rd-mobile-fixed-offset/);
 assert.doesNotMatch(js,/--rd-mobile-fixed-offset|visualViewport|getBoundingClientRect|window\.scrollY/);
 assert.doesNotMatch(js,/\.addEventListener\(['"]scroll['"]/);
 assert.match(css,/@supports \(overflow:clip\)/);
 assert.doesNotMatch(css,/overflow-y:\s*hidden|touch-action:\s*none/);
});
test('menu sheet keeps its stacking order and portal keeps active-tab root',()=>{
 assert.match(css,/body > \.rd-mobile-shade:not\(\[hidden\]\)/);
 assert.match(css,/body > \.rd-mobile-sheet:not\(\[hidden\]\)/);
 assert.match(css,/z-index:65!important/);
 assert.match(css,/z-index:66!important/);
 assert.match(css,/\.rd-portal-mobile \.rd-portal-bottom/);
 assert.match(css,/width:min\(100%,980px\)/);
 assert.match(css,/bottom:0!important/);
 assert.match(js,/Keep portal navigation INSIDE its original #app root/);
 assert.match(css,/@media print/);
 assert.doesNotMatch(js,/fetch\(|localStorage|sessionStorage|preventDefault\(|stopPropagation\(/);
 assert.doesNotMatch(js,/innerHTML\s*=|replaceChildren|cloneNode/);
});
test('LIVE staff/student/guardian load V2 footer assets after themes and safe UI can bypass',()=>{
 for(const role of ['staff','student','guardian']){
  const page=serve('index.html',role);
  assert.equal(page.status,200);
  const html=page.body;
  assert.match(html,/mobile-bottom-stability\.css\?rd_mobile_bottom=20261127_v2_fixed_body/);
  assert.match(html,/mobile-bottom-stability\.js\?rd_mobile_bottom=20261127_v2_fixed_body/);
  assert.ok(html.indexOf('mobile-bottom-stability.css?')>html.indexOf('white-theme.css?'));
  assert.ok(html.indexOf('mobile-bottom-stability.js?')>html.indexOf('school-theme.js?'));
  assert.equal((html.match(/mobile-bottom-stability\.css\?/g)||[]).length,1);
  assert.equal((html.match(/mobile-bottom-stability\.js\?/g)||[]).length,1);
 }
 for(const name of ['mobile-bottom-stability.css','mobile-bottom-stability.js']){
  const result=serve(name);
  assert.equal(result.status,200);
  assert.match(result.headers['Content-Type'],name.endsWith('.css')?/text\/css/:/javascript/);
  assert.equal(serve(name,'staff','lab').status,404);
 }
 assert.equal(serve('index.html','staff','lab').body.includes('mobile-bottom-stability'),false);
 assert.equal(serve('index.html','staff','live',true).body.includes('mobile-bottom-stability'),false);
 assert.match(preview,/RD_CARE/);
});
function simulate(){
 const queue=[],state={page:'staff'},elements={},removed=[],seen=[],clicks=[];
 const app={isConnected:true,querySelector(sel){return sel==='.rd-shell'&&state.page==='staff'?shell:null}};
 const body={children:[],appendChild(node){
  if(node.parentNode===shell)node.parentNode=null;
  if(node.parentNode===body)body.children.splice(body.children.indexOf(node),1);
  node.parentNode=body;body.children.push(node);return node;
 }};
 const shell={querySelector(selector){
  return Object.values(elements).find(n=>n.selector===selector&&n.parentNode===shell)||null;
 }};
 const create=(name,selector)=>({
  name,selector,parentNode:shell,onclick(){clicks.push(name)},
  remove(){removed.push(name);const i=body.children.indexOf(this);if(i>=0)body.children.splice(i,1);this.parentNode=null}
 });
 const names={bar:'.rd-mobile-bar',shade:'.rd-mobile-shade',sheet:'.rd-mobile-sheet'};
 for(const [key,selector] of Object.entries(names))elements[key]=create(key,selector);
 const document={readyState:'complete',body,getElementById:id=>id==='app'?app:null};
 let observer;
 class MutationObserver{
  constructor(fn){this.fn=fn;observer=this}
  observe(target,options){seen.push({target,options})}
 }
 const promise={resolve(){return{then(fn){queue.push(fn)}}}};
 vm.runInNewContext(js,{document,MutationObserver,Promise:promise});
 const flush=()=>{while(queue.length)queue.shift()()};
 return {app,body,doc:document,state,elements,removed,clicks,seen,
  create,flush,mutation(){observer.fn()},shell,names};
}
test('moves existing staff navbar/sheet/shade into body and keeps listeners',()=>{
 const sim=simulate();
 assert.equal(sim.seen.length,1);
 assert.equal(sim.seen[0].target,sim.app);
 sim.flush();
 assert.deepEqual(Array.from(sim.body.children,el=>el.name),['bar','shade','sheet']);
 for(const el of Object.values(sim.elements)){
  assert.equal(el.parentNode,sim.body);
  el.onclick();
 }
 assert.deepEqual(sim.clicks,['bar','shade','sheet']);
 sim.mutation();sim.flush();
 assert.equal(sim.body.children.length,3,'no duplicate bars on own DOM moves');
});
test('re-render replaces old staff navbar and logout removes the fixed controls',()=>{
 const sim=simulate();sim.flush();
 const replacement=sim.create('new-bar','.rd-mobile-bar');
 sim.elements.newBar=replacement;
 sim.mutation();sim.flush();
 assert.ok(sim.removed.includes('bar'));
 assert.equal(replacement.parentNode,sim.body);
 assert.equal(sim.body.children.length,3);
 sim.state.page='login';
 sim.mutation();sim.flush();
 assert.equal(sim.body.children.length,0);
 assert.ok(sim.removed.includes('new-bar'));
 assert.ok(sim.removed.includes('shade'));
 assert.ok(sim.removed.includes('sheet'));
});
test('portal navigation is never moved out of #app (portal-ui.js depends on root queries)',()=>{
 const sim=simulate();sim.flush();
 sim.state.page='guardian';
 const portal={name:'portal-nav',parentNode:sim.app};
 sim.app.portal=portal;
 sim.mutation();sim.flush();
 assert.equal(sim.body.children.length,0,'remove old staff controls when changing role');
 assert.equal(portal.parentNode,sim.app);
 const portalJs=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 assert.match(portalJs,/root\.querySelectorAll\('\[data-portal-view\]'\)/);
});
test('original navigation handlers and auth routes stay unchanged',()=>{
 const staff=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
 const portal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 assert.match(staff,/\$\$\('\[data-tab\]'\)\.forEach/);
 assert.match(portal,/data-portal-view/);
 assert.match(js,/body\.appendChild\(current\)/);
 assert.doesNotMatch(js,/\.click\(|\.focus\(/);
});
