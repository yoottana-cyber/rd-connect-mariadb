'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Server=require('../src/server.cjs');
const ROOT=path.resolve(__dirname,'..');
const fontCss=fs.readFileSync(path.join(ROOT,'legacy-original-web/rd-care-thsarabun.css'),'utf8');
const publicCss=fs.readFileSync(path.join(ROOT,'public/rd-care-thsarabun.css'),'utf8');
const publicHtml=fs.readFileSync(path.join(ROOT,'public/index.html'),'utf8');
const archive=fs.readFileSync(path.join(ROOT,'legacy-original-web/index.html'),'utf8');
const expected={
 regular:'697a8df1e87c1b27bd4269e0e477abaafa363c55',
 bold:'671a890d7e5cd4f163d5ca8b2d2bd26091f47d80',
 italic:'09a560df463dd1b4e7355dd91de459cbd430f419',
 'bold-italic':'cb08d21f7cb21c68ac1d8f63a365e89fa8b14d38'
};
function gitSha(b){return crypto.createHash('sha1')
 .update('blob '+b.length+'\0').update(b).digest('hex')}
test('actual TH Sarabun PSK fonts are bundled, unmodified and licensed, not just named in CSS',()=>{
 for(const [style,sha] of Object.entries(expected)){
  for(const folder of ['public','legacy-original-web']){
   const file=path.join(ROOT,folder,'fonts','THSarabunPSK-'+style+'.ttf');
   const bytes=fs.readFileSync(file);
   assert.ok(bytes.length>100000,'font must contain real glyphs, not a placeholder: '+file);
   assert.equal(bytes.readUInt32BE(0),0x00010000,'valid TrueType SFNT header: '+file);
   assert.equal(gitSha(bytes),sha,'exact upstream font blob: '+file);
  }
 }
 for(const folder of ['public','legacy-original-web']){
  const license=fs.readFileSync(path.join(ROOT,folder,'fonts','OFL-LICENSE.txt'),'utf8');
  assert.match(license,/SIL OPEN FONT LICENSE Version 1\.1/);
 }
});
test('optional self-hosted 4-cut font assets remain identical but are not forced across the site',()=>{
 assert.equal(fontCss,publicCss);
 assert.equal((fontCss.match(/@font-face\s*\{/g)||[]).length,4);
 for(const style of Object.keys(expected))assert.ok(fontCss.includes('fonts/THSarabunPSK-'+style+'.ttf'));
 assert.match(fontCss,/font-family:"RD Care TH Sarabun PSK"/);
 assert.match(fontCss,/--rd-font-th:var\(--rd-care-font\)/);
 assert.match(fontCss,/--rdp-font-readable:var\(--rd-care-font\)/);
 assert.match(fontCss,/body :where\(\*\):not\(\.material-icons\)/);
 assert.match(fontCss,/not\(svg \*\)/);
 assert.match(fontCss,/font-family:var\(--rd-care-font\)!important/);
 assert.doesNotMatch(fontCss,/(?:fonts\.googleapis|fonts\.gstatic|https?:\/\/)/);
 assert.doesNotMatch(publicHtml,/rd-care-thsarabun\.css/);
 assert.match(publicHtml,/font\.css\?v=font20261109_readable_v2/);
 assert.doesNotMatch(archive,/rd-care-thsarabun\.css/,'immutable old UI is not rewritten');
 const preview=fs.readFileSync(path.join(ROOT,'src/legacy-preview.cjs'),'utf8');
 assert.doesNotMatch(preview,/rd-care-thsarabun\.css\?v=psk20261113c/);
 assert.match(preview,/\.ttf':'font\/ttf'/);
});

test('all role surfaces have readable TH Sarabun PSK sizes without altering icon faces or component layout',()=>{
 assert.match(fontCss,/\.rd-shell \.rd-sidebar :is\(\.rd-sidebar-link,\.rd-sidebar-label\)/);
 assert.match(fontCss,/\.rd-workspace \.rd-care-dash-stat-info small/);
 assert.match(fontCss,/\.rd-workspace \.rd-care-dash-shortcuts \.quick-text strong/);
 assert.match(fontCss,/\.rd-workspace \.table :is\(th,td\)/);
 assert.match(fontCss,/\.rd-portal-mobile \.rd-portal-bottom button/);
 assert.match(fontCss,/\.login-wrap \.field label/);
 assert.match(fontCss,/@media\(max-width:420px\)/);
 assert.match(fontCss,/@media print/);
 assert.ok(fontCss.indexOf('legibility pass b')>fontCss.indexOf('body svg text'));
 assert.doesNotMatch(fontCss,/font-family:[^;\n]*Prompt/i);
});

test('self-hosted font resolver prefers uploaded public CSS and safely falls back to archived assets',()=>{
 const os=require('node:os'),Legacy=require('../src/legacy-preview.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rd-care-psk-route-'));
 const pub=path.join(tmp,'public'),old=path.join(tmp,'legacy-original-web');
 fs.mkdirSync(pub);fs.mkdirSync(old);
 try{
  assert.equal(Legacy.resolveFontAsset('rd-care-thsarabun.css',pub,old),null);
  const oldCss=path.join(old,'rd-care-thsarabun.css');
  fs.writeFileSync(oldCss,'/* fallback */');
  assert.deepEqual(Legacy.resolveFontAsset('rd-care-thsarabun.css',pub,old),
   {file:fs.realpathSync(oldCss),source:'legacy-original-web'});
  const pubCss=path.join(pub,'rd-care-thsarabun.css');
  fs.writeFileSync(pubCss,'/* preferred */');
  assert.deepEqual(Legacy.resolveFontAsset('rd-care-thsarabun.css',pub,old),
   {file:fs.realpathSync(pubCss),source:'public'});
  assert.equal(Legacy.resolveFontAsset('../../.env',pub,old),null);
  assert.equal(Legacy.resolveFontAsset('index.html',pub,old),null);
  fs.mkdirSync(path.join(pub,'fonts'));
  const ttf=path.join(pub,'fonts','THSarabunPSK-regular.ttf');
  fs.writeFileSync(ttf,Buffer.from([0,1,0,0]));
  assert.equal(Legacy.resolveFontAsset('fonts/THSarabunPSK-regular.ttf',pub,old).file,
   fs.realpathSync(ttf));
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test('font routes are exact public-to-legacy fallback and expose diagnostics',()=>{
 const source=fs.readFileSync(path.join(ROOT,'src/legacy-preview.cjs'),'utf8');
 assert.match(source,/if\(RD_FONT_ASSETS\.has\(name\)\)/);
 assert.match(source,/X-RD-Font-Source/);
 assert.match(source,/font_asset_missing/);
});
test('actual global font selector is syntactically continuous, including exclusion pseudo-classes',()=>{
 const main=fontCss.slice(fontCss.indexOf('body :where(*)'),fontCss.indexOf('body svg text'));
 assert.ok(main.startsWith('body :where(*):not(.material-icons)'));
 assert.ok(main.includes(':not(svg):not(svg *){'));
 assert.ok(main.includes('font-family:var(--rd-care-font)!important'));
 assert.doesNotMatch(main,/:\s+not\s*\(/i,
  'A line break between colon and not() invalidates the entire CSS rule');
 assert.equal(main.match(/:not\(/g)?.length,11);
 assert.equal(main.match(/\{/g)?.length,1);
});

test('the pre-PSK readable font stack is the active style for every user entrypoint',()=>{
 const src=fs.readFileSync(path.join(ROOT,'src/legacy-preview.cjs'),'utf8');
 const base=fs.readFileSync(path.join(ROOT,'public/font.css'),'utf8');
 const professional=fs.readFileSync(path.join(ROOT,'src/legacy-professional-ui.css'),'utf8');
 assert.doesNotMatch(publicHtml,/<link[^>]+rd-care-thsarabun\.css/);
 assert.doesNotMatch(src,/<link[^>]+rd-care-thsarabun\.css/);
 assert.match(publicHtml,/\.\/font\.css\?v=font20261109_readable_v2/);
 assert.match(src,/professional-ui\.css\?rd_visual=20261109_dashboard_v3/);
 assert.match(base,/--rd-font-th:'Noto Sans Thai','Leelawadee UI','Thonburi',Tahoma/);
 assert.match(professional,/--rdp-font-readable:'Noto Sans Thai','Leelawadee UI','Thonburi',Tahoma/);
 assert.doesNotMatch(publicHtml,/<script[^>]+fonts\/THSarabunPSK/);
});

const rootCfg={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
 RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
 RD_APP_SECRET:'x'.repeat(64),RD_DB_NAME:'ratsadaa_rebuild_lab'};
async function http(url,{legacy=true,method='GET'}={}){
 const env={...rootCfg,RD_LEGACY_UI_PREVIEW:legacy?'1':'0',
  RD_LEGACY_AUTH_PREVIEW:legacy?'1':'0',RD_OPERATION_MODE:'live'};
 const req={method,url:'/web/rd-connect-rebuild-lab'+url,headers:{}};
 const p={getConnection(){throw Error('font static access must not open MariaDB')}};
 return new Promise((resolve,reject)=>{
  let status,headers;
  const res={writeHead(code,h){status=code;headers=h},
   end(data){resolve({status,headers,body:data})}};
  Server.handle(req,res,{cfg:Server.config(env),p}).catch(reject);
 });
}
test('public fallback uses original Thai type stack while optional fonts remain safely served',async()=>{
 const html=await http('/',{legacy:false});
 assert.equal(html.status,200);
 assert.doesNotMatch(String(html.body),/rd-care-thsarabun\.css/);
 const css=await http('/rd-care-thsarabun.css',{legacy:false});
 assert.equal(css.status,200);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.match(css.headers['Content-Security-Policy'],/font-src 'self'/);
 for(const style of Object.keys(expected)){
  const font=await http('/fonts/THSarabunPSK-'+style+'.ttf',{legacy:false});
  assert.equal(font.status,200);
  assert.equal(font.headers['Content-Type'],'font/ttf');
  assert.equal(font.body.length,fs.statSync(path.join(ROOT,'public/fonts/THSarabunPSK-'+style+'.ttf')).size);
 }
});
test('actual LIVE original UI retains professional font stack and optional font file routes',async()=>{
 const html=await http('/');
 assert.equal(html.status,200);
 const markup=String(html.body);
 assert.doesNotMatch(markup,/rd-care-thsarabun\.css/);
 assert.match(markup,/professional-ui\.css\?rd_visual=20261109_dashboard_v3/);
 assert.equal(markup.includes('rd-care-thsarabun.css'),false);
 const css=await http('/rd-care-thsarabun.css');
 assert.equal(css.status,200);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.match(String(css.body),/THSarabunPSK-regular\.ttf/);
 for(const style of Object.keys(expected)){
  const font=await http('/fonts/THSarabunPSK-'+style+'.ttf');
  assert.equal(font.status,200);
  assert.equal(font.headers['Content-Type'],'font/ttf');
  assert.match(font.headers['Content-Security-Policy'],/font-src 'self'/);
 }
 const direct=await http('/original-ui/rd-care-thsarabun.css');
 assert.equal(direct.status,200);
 const head=await http('/fonts/THSarabunPSK-regular.ttf',{method:'HEAD'});
 assert.equal(head.status,200);
 assert.equal(head.body,undefined);
});
test('other unlisted font routes and mutation methods are not exposed',async()=>{
 for(const [url,legacy] of [
  ['/fonts/random.ttf',false],['/fonts/private.ttf',true],
  ['/original-ui/fonts/.env',true]]){
  const result=await http(url,{legacy});
  assert.equal(result.status,404,url);
 }
 for(const legacy of [true,false]){
  const response=await http('/fonts/THSarabunPSK-regular.ttf',{legacy,method:'POST'});
  assert.equal(response.status,405);
 }
});
