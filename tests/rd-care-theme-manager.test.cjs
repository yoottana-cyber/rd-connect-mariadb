'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../src');
const {preview}=require('../src/legacy-preview.cjs');
const mod=fs.readFileSync(path.join(root,'rd-care-theme-preferences.cjs'),'utf8');
const client=fs.readFileSync(path.join(root,'rd-care-school-theme-live.js'),'utf8');
const css=fs.readFileSync(path.join(root,'rd-care-school-theme-live.css'),'utf8');
const server=fs.readFileSync(path.join(root,'server.cjs'),'utf8');
const previous=fs.readFileSync(path.join(root,'rd-care-reference-sarabun-v8.css'),'utf8');
function fixture(initial){
 const activity=[];
 let stored=initial;
 const C={err:(status,code)=>Object.assign(new Error(code),{status,code})};
 const D={
  one:async(db,sql,args)=>{
   activity.push({kind:'read',sql,args});
   assert.match(sql,/FROM app_settings WHERE setting_key=\?/);
   assert.deepEqual(args,['school_ui_theme']);
   return stored===undefined?null:{setting_value:stored};
  },
  tx:async(db,fn)=>{activity.push({kind:'tx'});return fn(db)},
  log:async(db,actor,action,entity,id)=>{
   activity.push({kind:'audit',actor,action,entity,id});
  }
 };
 const S={admin:u=>{if(u?.role!=='admin')throw C.err(403,'forbidden')}};
 const db={execute:async(sql,args)=>{
  activity.push({kind:'write',sql,args});
  assert.match(sql,/INSERT INTO app_settings/);
  stored=args[1];
  return [{affectedRows:1}];
 }};
 const m={exports:{}};
 new Function('require','module','exports',mod)(
  n=>({'./core.cjs':C,'./database.cjs':D,'./service.cjs':S})[n],m,m.exports);
 return {service:m.exports,db,activity,getStored:()=>stored};
}
function page(name,mode='live',method='GET'){
 const out={status:null,headers:{},body:''},cfg={
  mount:'/web/rd-care',env:{
   RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:mode
  }
 };
 const res={writeHead(n,h){out.status=n;out.headers=h},end(b){out.body=String(b||'')}};
 assert.equal(preview({method},res,{pathname:'/original-ui/'+name},cfg,
  ()=>({'Content-Security-Policy':"script-src 'self'; style-src 'self' https://fonts.googleapis.com"}),
  (_res,n,v)=>{out.status=n;out.body=JSON.stringify(v);return true}),true);
 return out;
}
test('default theme is green without adding tables; invalid stored enums fail closed to green',async()=>{
 for(const value of [undefined,'','<script>','orange']){
  const f=fixture(value);
  assert.deepEqual(await f.service.read(f.db),{ok:true,theme:'green'});
  assert.equal(f.activity.filter(x=>x.kind==='write').length,0);
 }
 for(const name of ['green','burgundy','ocean']){
  const f=fixture(name);
  assert.equal((await f.service.read(f.db)).theme,name);
 }
});
test('only admin may save one of three predefined themes with audit',async()=>{
 const f=fixture('green');
 await assert.rejects(()=>f.service.save(f.db,{role:'teacher',id:2},{theme:'ocean'}),/forbidden/);
 assert.ok(f.activity.every(x=>x.kind!=='write'));
 for(const bad of [{theme:'#ff0000'},{theme:'blue'},{theme:'ocean',privileged:true},
  {theme:'green;DROP TABLE app_settings'},{theme:null},[],null]){
  await assert.rejects(()=>f.service.save(f.db,{role:'admin',id:1},bad),/invalid_ui_theme/);
 }
 assert.equal(f.activity.filter(x=>x.kind==='write').length,0);
 const r=await f.service.save(f.db,{role:'admin',id:1},{theme:'ocean'});
 assert.deepEqual(r,{ok:true,theme:'ocean',unchanged:false});
 assert.equal(f.getStored(),'ocean');
 assert.deepEqual(f.activity.filter(x=>x.kind==='audit').map(x=>x.action),
  ['school_ui_theme_changed']);
 const again=await f.service.save(f.db,{role:'admin',id:1},{theme:'ocean'});
 assert.equal(again.unchanged,true);
 assert.equal(f.activity.filter(x=>x.kind==='write').length,1);
});
test('theme endpoints run within existing API boundaries and POST uses cookie + CSRF',()=>{
 assert.match(server,/uri\.pathname==='\/api\/ui\/theme'&&req\.method==='GET'/);
 assert.match(server,/uri\.pathname==='\/api\/ui\/theme'&&req\.method==='POST'/);
 assert.match(server,/if\(req\.method==='POST'\)csrf\(req,u\)/);
 assert.match(server,/writeEnabled\(cfg,'admin'\)/);
 assert.match(mod,/S\.admin\(u\)/);
 assert.match(mod,/D\.log\(db,u\.id,'school_ui_theme_changed'/);
 assert.doesNotMatch(mod,/CREATE TABLE|ALTER TABLE|DROP TABLE/);
});
test('green boots as default, red stylesheet disabled unless theme is burgundy',()=>{
 const r=page('index.html');
 assert.equal(r.status,200);
 const html=r.body;
 assert.match(html,/data-rd-theme="burgundy" media="not all"/);
 const index=html.indexOf('reference-sarabun-v8.css?');
 const theme=html.indexOf('school-theme.css?rd_theme=20261116_v13_responsive');
 const script=html.indexOf('school-theme.js?rd_theme=20261116_v9');
 assert.ok(index>=0&&theme>index&&script>theme);
 assert.match(html,/fonts\.googleapis\.com\/css2\?family=Sarabun/);
 assert.doesNotMatch(page('index.html','lab').body,/school-theme\.js/);
});
test('theme JS and CSS served from LIVE only, with no-store and no new deployment step',()=>{
 for(const name of ['school-theme.css','school-theme.js']){
  const live=page(name);
  assert.equal(live.status,200);
  assert.equal(live.headers['Cache-Control'],'no-store');
  assert.equal(page(name,'lab').status,404);
  assert.equal(page(name,'live','HEAD').body,'');
 }
 assert.match(page('school-theme.css').headers['Content-Type'],/css/);
 assert.match(page('school-theme.js').headers['Content-Type'],/javascript/);
 new Function(client);
 assert.match(client,/data-rd-school-theme/);
 assert.match(client,/redLink\.media=theme==='burgundy'\?'all':'not all'/);
 assert.match(client,/credentials:'same-origin'/);
 assert.match(client,/'X-RD-CSRF':csrf/);
 assert.match(client,/me\.account\?\.role!=='admin'/);
 assert.match(client,/rdThemeAdminPanel/);
 assert.match(client,/บันทึกธีมให้ทั้งโรงเรียน/);
});
test('Sarabun overrides legacy Prompt explicitly on headings and statistic labels',()=>{
 const oldCss=fs.readFileSync(path.resolve(__dirname,
  '../legacy-original-web/smart-school-ui.css'),'utf8');
 assert.ok(oldCss.includes("h1,h2,h3,h4,.button,.field label,.rd-sidebar-link,.stats strong{font-family:'Prompt'"));
 const repair=css.slice(css.indexOf('/* Sarabun final-cascade repair:'));
 assert.ok(repair.length>150,'final cascade override must exist');
 for(const selector of ['h1,h2,h3,h4,h5,h6','.stats strong',
  '.button','.field label','.rd-sidebar-link']){
  assert.ok(repair.includes(selector),'missing final font override: '+selector);
 }
 assert.ok(repair.includes('font-family:var(--rd-care-font)!important'));
 const html=page('index.html').body;
 assert.ok(html.indexOf('smart-school-ui.css')<html.indexOf('school-theme.css?'),
  'Sarabun override must load after legacy Prompt stylesheet');
});

test('Sarabun is retained and green/red/blue colors preserve attendance indicators',()=>{
 assert.match(css,/--rd-care-font:"Sarabun"/);
 assert.match(css,/data-rd-school-theme="ocean"/);
 assert.match(css,/\.rd-theme-options/);
 assert.match(css,/\.rd-theme-choice:has\(input:checked\)/);
 assert.match(css,/@media\(max-width:650px\)/);
 assert.match(previous,/--rd-care-font:"Sarabun"/);
 assert.doesNotMatch(css,/\.attendance-list \.pill\[data-status=/);
 assert.doesNotMatch(css,/display:none!important|pointer-events:none!important/);
 const attendance=fs.readFileSync(path.join(root,'rd-care-attendance-showcase.css'),'utf8');
 for(const state of ['present','leave','late','absent','truancy'])
  assert.ok(attendance.includes('pill[data-status="'+state+'"]'));
});
