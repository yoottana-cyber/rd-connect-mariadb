'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {preview}=require('../src/legacy-preview.cjs');
const root=path.resolve(__dirname,'../legacy-original-web');
const reply=(req,pathname,enabled)=>{let status,body,headers,ended;const res={writeHead(c,h){status=c;headers=h},end(data){ended=data}};const answer=(r,c,v)=>{status=c;body=v};const cfg={env:{RD_LEGACY_UI_PREVIEW:enabled?'1':'0'}};const handled=preview(req,res,{pathname},cfg,()=>({'X-Content-Type-Options':'nosniff'}),answer);return {handled,status,body,headers,ended}};
test('legacy reference is unavailable by default',()=>{const r=reply({method:'GET'},'/original-ui/',false);assert.equal(r.status,404);assert.equal(r.body.error,'not_found')});
test('legacy preview denies writes and path traversal',()=>{assert.equal(reply({method:'POST'},'/original-ui/index.html',true).status,405);for(const p of ['/original-ui/../.env','/original-ui/.htaccess','/original-ui/file.exe','/original-ui/a//b'])assert.equal(reply({method:'GET'},p,true).status,404)});
test('legacy original files are immutable source of truth when imported',{skip:!fs.existsSync(path.join(root,'app.js'))},()=>{
 const a=fs.readFileSync(path.join(root,'app.js')),hash=crypto.createHash('sha256').update(a).digest('hex');
 assert.equal(hash,'89e3ec965adae78213ee2bc1e791aab7f253474fb6250073ff557ab21f46236e');
 const files=[];const collect=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.isDirectory())collect(path.join(d,e.name));else if(e.isFile())files.push(path.join(d,e.name))}};collect(root);assert.equal(files.length,108);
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
  const hash=crypto.createHash('sha256').update(fs.readFileSync(name)).digest('hex');
  assert.equal(hash,m[1],m[2]);
 }
});
