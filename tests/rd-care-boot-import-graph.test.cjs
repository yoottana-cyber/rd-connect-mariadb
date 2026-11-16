'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preview}=require('../src/legacy-preview.cjs');
function load(name){
 const output={status:0,body:'',headers:{}};
 const res={writeHead(status,headers){output.status=status;output.headers=headers;},
  end(bytes){output.body=String(bytes||'');}};
 const config={mount:'/web/rd-care',
  env:{RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',RD_OPERATION_MODE:'live'}};
 assert.equal(preview({method:'GET'},res,{pathname:'/original-ui/'+name},config,
  ()=>({'Content-Security-Policy':"default-src 'self'; script-src 'self'"}),
  (r,status,result)=>{output.status=status;output.body=JSON.stringify(result);return true}),true);
 return output;
}
function imports(js){
 const refs=new Set();
 for(const regex of [
  /\bfrom\s*['"](\.{1,2}\/[^'"]+?\.js(?:\?[^'"]*)?)['"]/g,
  /\bimport\s*['"](\.{1,2}\/[^'"]+?\.js(?:\?[^'"]*)?)['"]/g,
  /\bimport\(\s*['"](\.{1,2}\/[^'"]+?\.js(?:\?[^'"]*)?)['"]\s*\)/g
 ]){
  for(const match of js.matchAll(regex))refs.add(match[1]);
 }
 return refs;
}
test('the entire LIVE entrypoint ES module graph is actually servable as JavaScript',()=>{
 const pending=['app.js'],seen=new Set();
 while(pending.length){
  const name=pending.shift();
  if(seen.has(name))continue;
  seen.add(name);
  assert.ok(seen.size<200,'unexpected browser module import recursion');
  const response=load(name);
  assert.equal(response.status,200,'missing or invalid JS asset: '+name+' '+response.body.slice(0,100));
  assert.match(String(response.headers['Content-Type']||''),/javascript/,
   'incorrect JS MIME: '+name);
  assert.doesNotMatch(response.body,/^\s*<!doctype html/i,'server returned HTML instead of module '+name);
  for(const relative of imports(response.body)){
   const u=new URL(relative,'https://ratsada.ac.th/web/rd-care/'+name);
   assert.ok(u.pathname.startsWith('/web/rd-care/'),
    'module import escaped the mounted application: '+name+' -> '+relative);
   const child=u.pathname.slice('/web/rd-care/'.length);
   assert.match(child,/^[a-zA-Z0-9._/-]+\.js$/,'invalid module filename: '+child);
   if(!seen.has(child))pending.push(child);
  }
 }
 assert.ok(seen.has('portal-ui.js'),'student and guardian portal missing from app imports');
 assert.ok(seen.size>25,'unexpectedly small JS module graph');
});
