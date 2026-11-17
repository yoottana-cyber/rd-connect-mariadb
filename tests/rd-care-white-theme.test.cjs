'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../src');
const css=fs.readFileSync(path.join(root,'rd-care-white-theme.css'),'utf8');
const chooser=fs.readFileSync(path.join(root,'rd-care-school-theme-live.js'),'utf8');
const themeCss=fs.readFileSync(path.join(root,'rd-care-school-theme-live.css'),'utf8');
const menuClient=fs.readFileSync(path.join(root,'rd-care-menu-colors-live.js'),'utf8');
const server=fs.readFileSync(path.join(root,'server.cjs'),'utf8');
const Legacy=require('../src/legacy-preview.cjs');
const source=fs.readFileSync(path.join(root,'rd-care-theme-preferences.cjs'),'utf8');
const C={err:(status,code)=>Object.assign(Error(code),{status,code})};
function fixture(initial='green'){
 let stored=initial;
 const writes=[],logs=[];
 const D={
  one:async (_db,sql,args)=>{assert.match(sql,/FROM app_settings/);return args[0]==='school_ui_theme'?{setting_value:stored}:null},
  tx:async(db,fn)=>fn(db),log:async(db,actor,action,entity,id)=>{logs.push({actor,action,entity,id})}
 };
 const S={admin(u){if(u?.role!=='admin')throw C.err(403,'forbidden')}};
 const db={execute:async(sql,args)=>{assert.match(sql,/INSERT INTO app_settings/);
  stored=args[1];writes.push(args);return [{affectedRows:1}]}};
 const mod={exports:{}};
 new Function('require','module','exports',source)(
  n=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S})[n],mod,mod.exports);
 return {api:mod.exports,db,writes,logs,stored:()=>stored};
}
function page(name,mode='live'){
 const out={status:null,headers:{},body:''};
 const cfg={mount:'/web/rd-care',env:{
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(body){out.body=String(body||'')}};
 Legacy.preview({method:'GET',url:'/web/rd-care/original-ui/'+name},res,
  {pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"default-src 'self'; style-src 'self'"}),
  (_res,status,data)=>{out.status=status;out.body=JSON.stringify(data)});
 return out;
}
const lum=hex=>{
 const p=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  .map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
 return p[0]*.2126+p[1]*.7152+p[2]*.0722;
};
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test('Admin has a fourth white theme, while the original three choices and green default persist',async()=>{
 const f=fixture();
 assert.deepEqual(f.api.THEMES,['green','burgundy','ocean','white']);
 for(const selected of f.api.THEMES){
  assert.equal(f.api.validate({theme:selected}),selected);
  assert.equal(f.api.normalize(selected),selected);
  assert.ok(chooser.includes(selected+"'"),selected+' missing client option');
 }
 assert.equal(f.api.normalize('invalid'),'green');
 assert.equal((await f.api.read(f.db)).theme,'green');
 await assert.rejects(()=>f.api.save(f.db,{role:'teacher',id:3},{theme:'white'}),/forbidden/);
 await assert.rejects(()=>f.api.save(f.db,{role:'admin',id:1},{theme:'white',role:'admin'}),/invalid_ui_theme/);
 const changed=await f.api.save(f.db,{role:'admin',id:1},{theme:'white'});
 assert.equal(changed.theme,'white');
 assert.equal(f.stored(),'white');
 assert.equal(f.logs[0].action,'school_ui_theme_changed');
 assert.equal(f.writes.length,1);
 assert.equal((await f.api.save(f.db,{role:'admin',id:1},{theme:'white'})).unchanged,true);
});
test('white selector is opt-in and excluded from manual dark mode',()=>{
 assert.match(css,/:root\[data-rd-school-theme="white"\]:not\(\[data-theme="dark"\]\)/);
 assert.doesNotMatch(css,/body\s*\{\s*display\s*:\s*none|pointer-events:\s*none/);
 assert.doesNotMatch(css,/\.pill\[data-status|\.attendance-list\s+\.pill|\/api\//);
 assert.match(css,/background:#ffffff!important;color:#172b43!important/);
 assert.match(css,/\.rd-sidebar-group\[data-nav-group\]/);
 assert.match(css,/var\(--rd-menu-group-color/);
 assert.match(css,/var\(--rd-menu-group-ink/);
 assert.match(css,/\.rd-mobile-sheet/);
 assert.match(css,/\.rd-portal-mobile/);
 assert.ok(ratio('#172b43','#ffffff')>10);
 assert.ok(ratio('#193c6c','#eaf2ff')>=4.5);
 assert.ok(ratio('#475569','#ffffff')>=4.5);
});
test('white choice appears in existing color selector without a second settings menu',()=>{
 assert.match(chooser,/allowed=\['green','burgundy','ocean','white'\]/);
 assert.match(chooser,/white:'ขาวสะอาด'/);
 assert.match(themeCss,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(themeCss,/\.rd-theme-white \.rd-theme-swatch/);
 assert.match(chooser,/redLink\.media=theme==='burgundy'\?'all':'not all'/);
 assert.match(chooser,/rdThemeAdminPanel/);
 assert.equal((chooser.match(/id="rdThemeAdminPanel"/g)||[]).length,1);
});
test('white CSS is LIVE only, loaded after all other theme / menu layers',()=>{
 const html=page('index.html').body;
 assert.ok(html.includes('white-theme.css?rd_white=20261117_v1'));
 assert.ok(html.indexOf('white-theme.css?')>html.indexOf('menu-colors.css?'));
 assert.ok(html.indexOf('white-theme.css?')>html.indexOf('reference-layout.css?'));
 assert.ok(html.includes('school-theme.js?rd_theme=20261116_v9&white=1'));
 assert.ok(html.includes('school-theme.css?rd_theme=20261116_v13_responsive&white=1'));
 assert.equal(page('white-theme.css').status,200);
 assert.match(page('white-theme.css').headers['Content-Type'],/text\/css/);
 assert.equal(page('white-theme.css','lab').status,404);
 assert.equal(page('index.html','lab').body.includes('white-theme.css'),false);
});
test('menu colors failure exposes HTTP status, supports reload, and never silently enables saving',()=>{
 assert.match(menuClient,/HTTP '\+response\.status/);
 assert.match(menuClient,/rd-menu-color-retry/);
 assert.match(menuClient,/if\(save\)save\.disabled=!ready\|\|busy\|\|!different\(\)/);
 assert.match(menuClient,/if\(!busy\)void read\(\)/);
 assert.match(server,/uri\.pathname==='\/api\/ui\/menu-colors'&&req\.method==='GET'/);
 assert.match(server,/uri\.pathname==='\/api\/ui\/menu-colors'&&req\.method==='POST'/);
});
