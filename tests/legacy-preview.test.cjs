'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
// Git may normalize CRLF to LF on commit; rehydrate text only to verify original manifest.
const sourceMatches=(bytes,expected)=>{if(digest(bytes)===expected)return true;const decoded=bytes.toString('utf8');if(!Buffer.from(decoded,'utf8').equals(bytes))return false;return digest(Buffer.from(decoded.replace(/\r?\n/g,'\r\n'),'utf8'))===expected};
const reply=(req,pathname,enabled)=>{let status,body,headers,ended;const res={writeHead(c,h){status=c;headers=h},end(data){ended=data}};const answer=(r,c,v)=>{status=c;body=v};const cfg={env:{RD_LEGACY_UI_PREVIEW:enabled?'1':'0'}};const handled=preview(req,res,{pathname},cfg,()=>({'X-Content-Type-Options':'nosniff'}),answer);return {handled,status,body,headers,ended}};
test('legacy reference is unavailable by default',()=>{const r=reply({method:'GET'},'/original-ui/',false);assert.equal(r.status,404);assert.equal(r.body.error,'not_found')});
test('legacy preview denies writes and path traversal',()=>{assert.equal(reply({method:'POST'},'/original-ui/index.html',true).status,405);for(const p of ['/original-ui/../.env','/original-ui/.htaccess','/original-ui/file.exe','/original-ui/a//b'])assert.equal(reply({method:'GET'},p,true).status,404)});
test('legacy original files are immutable source of truth when imported',{skip:!fs.existsSync(path.join(root,'app.js'))},()=>{
 const a=fs.readFileSync(path.join(root,'app.js'));
 assert.equal(sourceMatches(a,'89e3ec965adae78213ee2bc1e791aab7f253474fb6250073ff557ab21f46236e'),true,'Original app.js differs beyond Git line-ending normalization');
 const files=[];const collect=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.isDirectory())collect(path.join(d,e.name));else if(e.isFile())files.push(path.join(d,e.name))}};collect(root);const extra=new Set(['affairs-report.js','affairs-report-xlsx.js']);
 const newFontAssets=new Set([
  'rd-care-thsarabun.css','fonts/OFL-LICENSE.txt',
  'fonts/THSarabunPSK-regular.ttf','fonts/THSarabunPSK-bold.ttf',
  'fonts/THSarabunPSK-italic.ttf','fonts/THSarabunPSK-bold-italic.ttf'
 ]);
 const relative=files.map(f=>path.relative(root,f).split(path.sep).join('/'));
 assert.equal(files.length,116,'108 immutable RAR sources + 2 reports + 6 additive font assets');
 assert.deepEqual(relative.filter(f=>newFontAssets.has(f)).sort(),[...newFontAssets].sort());
 assert.equal(relative.filter(f=>!newFontAssets.has(f)).length,110,'archived source and report file counts stay unchanged');
 assert.equal(files.filter(f=>extra.has(path.basename(f))).length,2);
 for(const f of files)assert.equal(/\.(sqlite|db|env)$/i.test(f),false,'forbidden source '+f);
});

test('original UI manifest verifies every asset when imported',{skip:!fs.existsSync(path.resolve(__dirname,'../legacy-original-manifest.sha256'))},()=>{
 const manifest=fs.readFileSync(path.resolve(__dirname,'../legacy-original-manifest.sha256'),'utf8').trim().split(/\r?\n/);
 assert.equal(manifest.length,108);
 const seen=new Set();
 for(const entry of manifest){
  const m=/^([a-f0-9]{64})  original-web\/(.+)$/.exec(entry);assert.ok(m,'invalid manifest entry');
  assert.equal(seen.has(m[2]),false,'duplicate asset');seen.add(m[2]);
  const name=path.resolve(root,m[2]);assert.ok(name.startsWith(root+path.sep));
  assert.equal(sourceMatches(fs.readFileSync(name),m[1]),true,m[2]);
 }
});

test('LAB preview serves original login shell and local stylesheet without DB',{skip:!fs.existsSync(path.join(root,'index.html'))},()=>{
 const baseHeaders=()=>({'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'; object-src 'none'"});
 const response=(pathname)=>{
  const result={};const res={writeHead(status,headers){result.status=status;result.headers=headers},end(data){result.content=data}};
  const answer=(_res,status,obj)=>{result.status=status;result.obj=obj};
  preview({method:'GET'},res,{pathname},{env:{RD_LEGACY_UI_PREVIEW:'1'}},baseHeaders,answer);
  return result;
 };
 const page=response('/original-ui/'),css=response('/original-ui/app.css');
 assert.equal(page.status,200);assert.equal(css.status,200);
 assert.match(page.content.toString('utf8'),/<script type="module" src="\.\/app\.js"><\/script>/);
 assert.match(page.headers['Content-Security-Policy'],/img-src 'self' data: https:\/\/www\.ratsada\.ac\.th/);
 assert.match(css.headers['Content-Type'],/text\/css/);
 assert.equal(response('/original-ui/.htaccess').status,404);
});

test('legacy preview canonical URL keeps relative scripts within preview mount',()=>{
 const out={};const res={writeHead(n,h){out.status=n;out.headers=h},end(){}};
 preview({method:'GET'},res,{pathname:'/original-ui'},{env:{RD_LEGACY_UI_PREVIEW:'1'},mount:'/web/rd-connect-rebuild-lab'},()=>({'Content-Security-Policy':"default-src 'self'"}),()=>{throw Error('unexpected JSON')});
 assert.equal(out.status,308);
 assert.equal(out.headers.Location,'/web/rd-connect-rebuild-lab/original-ui/');
});
