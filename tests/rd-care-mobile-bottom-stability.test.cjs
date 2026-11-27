'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const Legacy=require('../src/legacy-preview.cjs');
const Mobile=require('../src/rd-care-mobile-nav-mount.cjs');
const src=path.resolve(__dirname,'../src');
const read=name=>fs.readFileSync(path.join(src,name),'utf8');
const css=read('rd-care-mobile-bottom-stability.css');
const inert=read('rd-care-mobile-bottom-stability.js');
const adapter=read('legacy-preview.cjs');
const app=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/app.js'),'utf8');
const portal=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
const patched=Mobile.patch('app.js',app);
function serve(name,role='staff',mode='live',safe=false){
 const url='/web/rd-care/original-ui/'+name+(name==='index.html'?'?login='+role+(safe?'&rd_safe=1':''):'');
 const cfg={mount:'/web/rd-care',env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const out={status:0,headers:{},body:''};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(data){out.body=Buffer.isBuffer(data)?data.toString('utf8'):String(data||'')}};
 assert.equal(Legacy.preview({method:'GET',url},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'"}),
  (_,code,data)=>{out.status=code;out.body=JSON.stringify(data);return true}),true);
 return out;
}
test('V3 mounts original staff mobile controls synchronously after binding, not by observer',()=>{
 assert.match(patched,/RD_CARE_MOBILE_NAV_MOUNT_V3/);
 assert.match(patched,/bindMobileMenu\(\{install:\(\)=>pwaTools\.install\(\),logout,safeRun\}\);\n rdCareAttachMobileFloatingV3\(\);/);
 assert.match(patched,/function mount\(content\)\{\n rdCareRemoveMobileFloatingV3\(\);/);
 assert.match(patched,/function renderLogin\(\)\{\n rdCareRemoveMobileFloatingV3\(\);/);
 assert.match(patched,/function renderStudentLate\(\)\{\n rdCareRemoveMobileFloatingV3\(\);/);
 assert.equal(Mobile.patch('app.js',patched),patched);
 assert.equal(Mobile.patch('portal-ui.js',portal),portal);
 const actual=serve('app.js').body;
 assert.match(actual,/RD_CARE_MOBILE_NAV_MOUNT_V3/);
 assert.match(actual,/onBodyMobileNav/);
 const compile=cp.spawnSync(process.execPath,['--input-type=module','--check'],
  {input:patched,encoding:'utf8'});
 assert.equal(compile.status,0,compile.stderr||'app.js syntax invalid');
});
test('stale V2 mover is inert and current HTML never loads it again',()=>{
 assert.doesNotMatch(inert,/MutationObserver|appendChild\(|visualViewport|addEventListener/);
 assert.doesNotThrow(()=>new Function(inert));
 assert.doesNotMatch(adapter,/<script defer src="\.\x2fmobile-bottom-stability\.js/);
 assert.match(adapter,/require\('\.\/rd-care-mobile-nav-mount\.cjs'\)\.patch/);
 for(const role of ['staff','student','guardian']){
  const html=serve('index.html',role).body;
  assert.equal(serve('index.html',role).status,200);
  assert.match(html,/mobile-bottom-stability\.css\?rd_mobile_bottom=20261127_v3_sync/);
  assert.doesNotMatch(html,/src="\.\/mobile-bottom-stability\.js/);
  assert.equal((html.match(/mobile-bottom-stability\.css\?/g)||[]).length,1);
 }
 const safe=serve('index.html','staff','live',true).body;
 assert.doesNotMatch(safe,/mobile-bottom-stability\.(?:js|css)/);
 const lab=serve('index.html','staff','lab').body;
 assert.doesNotMatch(lab,/mobile-bottom-stability\.(?:js|css)/);
});
function fixture(){
 const selectors=['.rd-mobile-bar','.rd-mobile-shade','.rd-mobile-sheet'];
 const body={nodes:[],appendChild(node){
  if(node.parentElement?.nodes){
   const old=node.parentElement.nodes.indexOf(node);
   if(old>=0)node.parentElement.nodes.splice(old,1);
  }
  node.parentElement=this;this.nodes.push(node);
 }};
 const shell={nodes:[],querySelector(q){return this.nodes.find(n=>n.selector===q)||null}};
 const doc={body,querySelector(q){
  if(q==='#app .rd-shell')return shell;
  if(q.startsWith('body > ')){
   return body.nodes.find(n=>n.selector===q.slice('body > '.length))||null;
  }
  return null;
 },querySelectorAll(q){
  return q.startsWith('body > ')?
   body.nodes.filter(n=>n.selector===q.slice('body > '.length)):[];
 }};
 const helpers=patched.slice(patched.indexOf('function rdCareRemoveMobileFloatingV3()'));
 const controllers=new Function('document',helpers+'\n return {remove:rdCareRemoveMobileFloatingV3,attach:rdCareAttachMobileFloatingV3};')(doc);
 const add=(tag='A')=>{
  const nodes=selectors.map(selector=>{
   const node={selector,tag,dataset:{},parentElement:shell,events:[],
    addEventListener(kind,cb){this.events.push({kind,cb})},
    remove(){
     const index=this.parentElement?.nodes?.indexOf(this)??-1;
     if(index>=0)this.parentElement.nodes.splice(index,1);
     this.parentElement=null;
    }};
   shell.nodes.push(node);
   return node;
  });
  return nodes;
 };
 return {doc,body,shell,controllers,add};
}
test('mobile bar, shade and sheet preserve button handlers after adopting the same DOM nodes',()=>{
 const f=fixture(),nodes=f.add();
 nodes[0].addEventListener('click',()=>{nodes[0].clicked=true});
 f.controllers.attach();
 assert.equal(f.body.nodes.length,3);
 assert.deepEqual(f.body.nodes,nodes);
 assert.ok(nodes.every(x=>x.parentElement===f.body&&x.dataset.rdCareFloating==='v3'));
 nodes[0].events[0].cb();
 assert.equal(nodes[0].clicked,true);
 f.controllers.attach();
 assert.equal(f.body.nodes.length,3,'no duplicate when attach is called twice');
});
test('tab re-render replaces the 3 previous controls, and logout removes them',()=>{
 const f=fixture(),old=f.add('old');
 f.controllers.attach();
 f.controllers.remove();
 assert.equal(f.body.nodes.length,0,'old controls removed before re-render');
 const fresh=f.add('fresh');
 f.controllers.attach();
 assert.equal(f.body.nodes.length,3);
 assert.ok(f.body.nodes.every(x=>x.tag==='fresh'));
 assert.ok(old.every(x=>x.parentElement===null));
 f.controllers.remove();
 assert.equal(f.body.nodes.length,0,'logout removes footer');
});
test('guard protects unrelated DOM controls, and student/guardian portal remains untouched',()=>{
 const f=fixture();
 f.add();f.controllers.attach();
 const other={selector:'.rd-foreign-nav',dataset:{rdCareFloating:'other'},parentElement:f.body,
  remove(){throw Error('unrelated navbar must not be removed')}};
 f.body.nodes.push(other);
 f.controllers.remove();
 assert.deepEqual(f.body.nodes,[other]);
 assert.match(portal,/root\.querySelectorAll\('\[data-portal-view\]'\)/);
 assert.equal(Mobile.patch('portal-ui.js',portal),portal);
});
test('fixed bottom CSS preserves safe area, modal precedence and mobile scroll',()=>{
 assert.match(css,/:root body > \.rd-mobile-bar/);
 assert.match(css,/position:fixed!important;top:auto!important;bottom:0!important/);
 assert.match(css,/padding-bottom:calc\(10px \+ env\(safe-area-inset-bottom,0px\)\)/);
 assert.match(css,/z-index:60!important/);
 assert.match(css,/z-index:65!important/);
 assert.match(css,/z-index:66!important/);
 assert.match(css,/\.rd-portal-mobile \.rd-portal-bottom/);
 assert.match(css,/@supports \(overflow:clip\)/);
 assert.doesNotMatch(css,/--rd-mobile-fixed-offset|overflow-y:\s*hidden|touch-action:\s*none/);
});
test('old UI remains untouched and changed JS contains no new API or storage operations',()=>{
 assert.equal(app.includes(Mobile.MARK),false);
 assert.match(adapter,/patchStaffMenuDelegation/);
 assert.match(adapter,/require\('\.\/rd-care-mobile-nav-mount\.cjs'\)\.patch/);
 const v3=read('rd-care-mobile-nav-mount.cjs');
 assert.doesNotMatch(v3,/fetch\(|localStorage|sessionStorage|api\(|\.execute\(|db\.|CREATE TABLE/);
 assert.doesNotMatch(v3,/innerHTML\s*=|addEventListener/);
});


test('menu button, backdrop, theme and logout handlers survive the synchronous body move',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/mobile-nav.js'),'utf8');
 const fn=source.slice(source.indexOf('export function bindMobileMenu('))
  .replace('export function bindMobileMenu','function bindMobileMenu');
 const nodes={},log=[];
 for(const id of ['open','header','close','sheet','shade','install','logout','theme','themeToggle']){
  nodes[id]={id,hidden:id==='sheet'||id==='shade',events:{},attrs:{},isConnected:true,
   addEventListener(type,fn){this.events[type]=fn},
   setAttribute(name,val){this.attrs[name]=val},focus(){log.push('focus:'+id)}};
 }
 nodes.themeToggle.click=()=>log.push('theme');
 const byId={'#rdMobileSheet':'sheet','#rdMobileShade':'shade','#rdOpenMobileMenu':'open',
  '#rdHeaderMenu':'header','#rdCloseMobileMenu':'close','#rdMenuInstall':'install',
  '#rdMenuLogout':'logout','#rdMenuTheme':'theme',
  '.top [data-theme-toggle]':'themeToggle'};
 const document={activeElement:nodes.open,querySelector:s=>nodes[byId[s]]||null};
 const bind=new Function('document',fn+'\nreturn bindMobileMenu;')(document);
 bind({install:()=>log.push('install'),logout:()=>log.push('logout'),safeRun:fn=>fn()});
 const f=fixture();f.add();f.controllers.attach();
 nodes.open.events.click();
 assert.equal(nodes.sheet.hidden,false);
 assert.equal(nodes.shade.hidden,false);
 assert.equal(nodes.open.attrs['aria-expanded'],'true');
 nodes.close.events.click();
 assert.equal(nodes.sheet.hidden,true);
 assert.equal(nodes.shade.hidden,true);
 nodes.install.events.click();nodes.logout.events.click();nodes.theme.events.click();
 assert.ok(log.includes('install'));
 assert.ok(log.includes('logout'));
 assert.ok(log.includes('theme'));
 assert.equal(f.body.nodes.length,3,'floating controls survive menu actions');
});
