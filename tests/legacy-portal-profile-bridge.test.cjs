'use strict';
// Browser compatibility flow, without a database or real network.
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const addon=fs.readFileSync(path.resolve(__dirname,'../src/legacy-portal-profile-addon.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/',csrf='a'.repeat(64);
function harness(role='guardian'){
 const calls=[],window={fetch:async (input,init={})=>{
  const url=String(input);
  const headers=new Headers(init.headers||{});
  calls.push({url,method:init.method||'GET',headers,body:init.body,credentials:init.credentials});
  const payload=url.endsWith('/api/me')||url.endsWith('/api/portal/auth/me')?
   {ok:true,account:{id:role==='admin'?1:22,role,username:'guardian22'},csrf}:
   {ok:true,id:22,username:'guardian22',display_name:'ชื่อผู้ปกครอง',role};
  return new Response(JSON.stringify(payload),{status:200,headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(bridge,{
  window,document:{currentScript:{src:'https://school.example'+base+'compat-preview.js'}},
  location:{href:'https://school.example'+base,origin:'https://school.example'},
  URL,Response,Headers,console
 });
 return {window,calls};
}
test('guardian own profile is loaded via portal-specific authenticated session',async()=>{
 const {window,calls}=harness();
 const response=await window.fetch(base+'api/portal/profile/me');
 assert.equal(response.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/portal/auth/me',base+'api/legacy-preview/portal/profile/me']);
});
test('guardian updates display/Username with CSRF added by bridge and no bearer secret',async()=>{
 const {window,calls}=harness();
 const response=await window.fetch(base+'api/portal/profile/me',{
  method:'POST',headers:{Authorization:'Bearer stale','X-RD-CSRF':'fake'},
  body:JSON.stringify({username:'newguardian',display_name:'ผู้ปกครองใหม่',current_password:'Correct123456'})});
 assert.equal(response.status,200);
 const sent=calls.at(-1);
 assert.equal(sent.url,base+'api/legacy-preview/portal/profile/me');
 assert.equal(sent.method,'POST');
 assert.equal(sent.credentials,'same-origin');
 assert.equal(sent.headers.get('X-RD-CSRF'),csrf);
 assert.equal(sent.headers.has('Authorization'),false);
 assert.equal(JSON.parse(sent.body).username,'newguardian');
});
test('ordinary portal users cannot see or edit another portal account via Admin route',async()=>{
 for(const role of ['guardian','student','teacher']){
  const {window,calls}=harness(role);
  for(const method of ['GET','POST']){
   const response=await window.fetch(base+'api/admin/portal/accounts/22/edit',
    {method,body:method==='POST'?'{}':undefined});
   assert.equal(response.status,403);
   const error=await response.json();
   assert.equal(error.error_code,'admin_required');
  }
  assert.ok(!calls.some(x=>x.url.includes('legacy-preview/admin/portal/accounts/22/edit')));
 }
});
test('Admin gets and writes edit profile after verified staff cookie and CSRF',async()=>{
 const {window,calls}=harness('admin');
 const uri=base+'api/admin/portal/accounts/22/edit';
 assert.equal((await window.fetch(uri)).status,200);
 assert.equal((await window.fetch(uri,{method:'POST',
  body:JSON.stringify({username:'newguardian',display_name:'ผู้ปกครองใหม่',active:1})})).status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',base+'api/legacy-preview/admin/portal/accounts/22/edit',
  base+'api/me',base+'api/legacy-preview/admin/portal/accounts/22/edit']);
 const last=calls.at(-1);assert.equal(last.headers.get('X-RD-CSRF'),csrf);
});
test('invalid JSON and arrays are rejected before any account updates',async()=>{
 const {window,calls}=harness('admin');
 const uri=base+'api/admin/portal/accounts/22/edit';
 const r=await window.fetch(uri,{method:'POST',body:'[]'});
 assert.equal(r.status,400);
 assert.equal((await r.json()).error_code,'invalid_portal_profile_request');
 assert.equal(calls.some(x=>x.url.includes('legacy-preview/admin/portal/accounts')),false);
});
test('enhancement does not change original account or portal UI and is only served for LIVE',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-admin.js'),'utf8');
 const ui=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/portal-ui.js'),'utf8');
 assert.doesNotMatch(original,/rdEditPortal/);
 assert.doesNotMatch(ui,/rdSelfPortalProfile/);
 assert.match(addon,/data-reset-portal/);
 assert.match(addon,/rdSelfPortalProfile/);
 assert.match(addon,/current_password/);
 assert.doesNotThrow(()=>new Function(addon));
 const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
 assert.match(preview,/portal-profile-addon\.js\?rd_portal_profile=20261109_v1/);
 assert.match(preview,/if\(name==='portal-profile-addon.js'\)/);
 assert.match(preview,/RD_OPERATION_MODE!=='live'/);
});
