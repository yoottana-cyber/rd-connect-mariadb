'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../src');
const source=name=>fs.readFileSync(path.join(root,name),'utf8');
const backend=source('rd-care-theme-preferences.cjs');
const client=source('rd-care-menu-colors-live.js');
const css=source('rd-care-menu-colors.css');
const preview=require('../src/legacy-preview.cjs');
const categories=require('../src/rd-care-navigation-categories.cjs');
const server=source('server.cjs');

function fixture(initial){
 const data=new Map();
 if(initial!==undefined)data.set('school_ui_menu_colors',initial);
 const logs=[],writes=[];
 const C={err:(status,code)=>Object.assign(Error(code),{status,code})};
 const D={
  one:async(_db,sql,args)=>{assert.match(sql,/FROM app_settings WHERE setting_key=\?/);
   return data.has(args[0])?{setting_value:data.get(args[0])}:null},
  tx:async(db,fn)=>fn(db),
  log:async(_db,actor,action,entity,key)=>logs.push({actor,action,entity,key})
 };
 const S={admin:u=>{if(u?.role!=='admin')throw C.err(403,'forbidden')}};
 const db={execute:async(sql,args)=>{assert.match(sql,/INSERT INTO app_settings/);
  data.set(args[0],args[1]);writes.push(args);return [{affectedRows:1}]}};
 const m={exports:{}};
 new Function('require','module','exports',backend)(
  id=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S})[id],m,m.exports);
 return {api:m.exports,db,data,logs,writes};
}
const contrast=(background,foreground)=>{
 const lum=hex=>{
  const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
   .map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
  return c[0]*.2126+c[1]*.7152+c[2]*.0722;
 };
 const a=lum(background),b=lum(foreground);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
};
test('menu palette uses eight stable categories and accessible defaults',async()=>{
 const f=fixture();
 const p=(await f.api.readMenuColors(f.db)).menu_colors;
 assert.deepEqual(Object.keys(p).sort(),categories.GROUPS.map(g=>g.id).sort());
 for(const hex of Object.values(p))assert.ok(contrast(hex,'#ffffff')>=4.5,hex+' must contrast with white');
 assert.equal(f.writes.length,0);
});
test('only Admin may save and invalid CSS values and keys cannot reach the database',async()=>{
 const f=fixture();
 const palette={...(await f.api.readMenuColors(f.db)).menu_colors};
 const teacher={id:9,role:'teacher'},admin={id:1,role:'admin'};
 await assert.rejects(()=>f.api.saveMenuColors(f.db,teacher,{menu_colors:palette}),/forbidden/);
 for(const bad of [
  null,[],{}, {menu_colors:{}},
  {menu_colors:{...palette,unexpected:'#000000'}},
  {menu_colors:{...palette,overview:'red'}},
  {menu_colors:{...palette,overview:'var(--danger)'}},
  {menu_colors:{...palette,overview:'#123456;display:none'}},
  {menu_colors:palette,role:'admin'}
 ])await assert.rejects(()=>f.api.saveMenuColors(f.db,admin,bad),/invalid_ui_menu_colors/);
 assert.equal(f.writes.length,0);
 const changed={...palette,attendance:'#ffffff'};
 const saved=await f.api.saveMenuColors(f.db,admin,{menu_colors:changed});
 assert.equal(saved.ok,true);
 assert.equal(saved.menu_colors.attendance,'#ffffff');
 assert.equal(f.writes.length,1);
 assert.equal(f.logs[0].action,'school_ui_menu_colors_changed');
 const again=await f.api.saveMenuColors(f.db,admin,{menu_colors:changed});
 assert.equal(again.unchanged,true);
 assert.equal(f.writes.length,1);
 assert.deepEqual((await f.api.readMenuColors(f.db)).menu_colors,changed);
});
test('malformed storage never injects CSS and resolves to fixed default colors',async()=>{
 for(const val of ['not-json','{"overview":"url(javascript:alert(1))"}',
  '{"overview":"#ffffff","__proto__":{"admin":true}}']){
  const f=fixture(val);
  const p=(await f.api.readMenuColors(f.db)).menu_colors;
  assert.ok(Object.values(p).every(v=>/^#[0-9a-f]{6}$/.test(v)));
  assert.ok(!Object.hasOwn(p,'__proto__'));
 }
});
test('category foreground is selected using WCAG contrast for every possible background',async()=>{
 const f=fixture();
 const keys=Object.keys(f.api.MENU_DEFAULTS);
 const chosen=Object.fromEntries(keys.map((key,i)=>[key,
  ['#ffffff','#000000','#ffff00','#cbd5e1','#777777','#ff99cc','#121212','#00ffff'][i]]));
 const changed=[];
 const document={
  currentScript:{src:'https://ratsada.ac.th/web/rd-care/original-ui/menu-colors.js'},
  readyState:'loading',addEventListener(){},querySelector(){return null},
  documentElement:{style:{setProperty:(key,value)=>changed.push({key,value})}}
 };
 const mockFetch=async()=>({ok:true,json:async()=>({ok:true,menu_colors:chosen})});
 vm.runInNewContext(client,{document,URL,fetch:mockFetch,MutationObserver:class{},queueMicrotask});
 await new Promise(resolve=>setImmediate(resolve));
 const current=new Map(changed.map(x=>[x.key,x.value]));
 for(const [key,bg] of Object.entries(chosen)){
  assert.equal(current.get('--rd-menu-'+key+'-bg'),bg);
  const ink=current.get('--rd-menu-'+key+'-fg');
  assert.ok(['#000000','#ffffff'].includes(ink));
  assert.ok(contrast(bg,ink)>=4.5,bg+' foreground '+ink+' fails WCAG AA');
 }
});
test('only menu category UI gets the new color styles and theme toggle remains independent',()=>{
 for(const group of categories.GROUPS){
  assert.match(css,new RegExp('data-nav-group="'+group.id+'"'));
  assert.ok(css.includes('--rd-menu-'+group.id+'-bg'));
 }
 assert.match(css,/\.rd-mobile-sheet-section\[data-nav-group\]/);
 assert.match(css,/\.rd-sidebar-group\[data-nav-group\]/);
 assert.match(css,/focus-visible/);
 assert.doesNotMatch(css,/\.pill\[data-status|attendance-list|display:\s*none\s*!important/);
 assert.doesNotMatch(server,/style-src[^'\n]*unsafe-inline/);
 assert.match(server,/uri\.pathname==='\/api\/ui\/menu-colors'&&req\.method==='GET'/);
 assert.match(server,/uri\.pathname==='\/api\/ui\/menu-colors'&&req\.method==='POST'/);
 assert.match(server,/if\(req\.method==='POST'\)csrf\(req,u\)/);
 assert.match(backend,/S\.admin\(u\)/);
 assert.doesNotMatch(backend,/CREATE TABLE|ALTER TABLE|DROP TABLE/);
});
function page(name,mode='live'){
 const out={status:0,headers:{},body:''},cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(body){out.body=Buffer.isBuffer(body)?body.toString('utf8'):String(body||'')}};
 preview.preview({method:'GET',url:'/web/rd-care/original-ui/'+name},res,
  {pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"script-src 'self'; style-src 'self'"}),
  (_res,status,value)=>{out.status=status;out.body=JSON.stringify(value);return true});
 return out;
}
test('school menu color assets load after theme styles, safely bypassed in lab',()=>{
 const html=page('index.html');
 assert.equal(html.status,200);
 assert.match(html.body,/menu-colors.css\?rd_menu=20261117_v1/);
 assert.match(html.body,/menu-colors.js\?rd_menu=20261117_v1/);
 assert.ok(html.body.indexOf('menu-colors.css?')>html.body.indexOf('school-theme.css?'));
 assert.ok(html.body.indexOf('menu-colors.js?')>html.body.indexOf('school-theme.js?'));
 assert.equal(page('menu-colors.js').status,200);
 assert.equal(page('menu-colors.css').status,200);
 assert.equal(page('menu-colors.js','lab').status,404);
 assert.equal(page('menu-colors.css','lab').status,404);
 assert.equal(page('index.html','lab').body.includes('menu-colors.js'),false);
 assert.ok(!page('index.html').body.includes('unsafe-inline'));
 assert.match(categories.patch('mobile-nav.js',
  fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/mobile-nav.js'),'utf8')),/data-nav-group=/);
});
