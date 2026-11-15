'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Shim=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const origin='https://school.example.test',mount=origin+'/web/rd-care/';
const CSRF='f'.repeat(64);
function launch({role='admin',csrf=CSRF}={}){
 const calls=[];
 const native=async(input,init={})=>{
  const url=new URL(input,mount),headers=new Headers(init.headers||{});
  calls.push({pathname:url.pathname,search:url.search,headers,method:init.method||'GET',
   body:init.body,credentials:init.credentials});
  if(url.pathname.endsWith('/api/me'))
   return new Response(JSON.stringify({ok:true,account:{id:7,role},csrf}),{status:200});
  if(url.pathname.includes('/api/student-history/'))
   return new Response(JSON.stringify({ok:true,installed:false,reason:'missing'}),{status:200});
  return new Response(JSON.stringify({ok:false,error:'not_found'}),{status:404});
 };
 const window={fetch:native};
 vm.runInNewContext(Shim,{window,document:{currentScript:{src:mount+'compat-preview.js'}},
  location:{origin,href:mount},URL,Headers,Response,Intl,console},
  {filename:'legacy-compat-preview.js'});
 return {calls,fetch:window.fetch};
}
test('DMC status, search and profile reach real API instead of simulated HTTP 501',async()=>{
 const app=launch();
 for(const route of ['status','search?q=STU123','profile?student_no=STU123','revision-status','runs','changes?student_no=STU123']){
  const r=await app.fetch(mount+'api/student-history/'+route);
  assert.equal(r.status,200,'route '+route);
 }
 assert.deepEqual(app.calls.map(c=>c.pathname.split('/').at(-1)),['status','search','profile','revision-status','runs','changes']);
 assert.equal(app.calls[1].search,'?q=STU123');
 assert.equal(app.calls[2].search,'?student_no=STU123');
 assert.ok(app.calls.every(c=>c.credentials==='same-origin'));
});
test('DMC install, preview and import require admin session and reissue cookie-bound CSRF',async()=>{
 const app=launch(),body=JSON.stringify({academic_year:2569,semester:2,rows:[]});
 for(const route of ['install','preview','import','revision-install','compare','begin','apply','finish','restore']){
  const response=await app.fetch(mount+'api/student-history/'+route,{
   method:'POST',headers:{'Content-Type':'application/json','X-RD-CSRF':'injected',
    'Authorization':'Bearer forged'},body});
  assert.equal(response.status,200);
  const actual=app.calls.at(-1);
  assert.equal(actual.pathname,mount.replace(origin,'')+'api/student-history/'+route);
  assert.equal(actual.method,'POST');assert.equal(actual.body,body);
  assert.equal(actual.headers.get('X-RD-CSRF'),CSRF);
  assert.equal(actual.headers.get('Authorization'),null);
  assert.equal(actual.headers.get('Content-Type'),'application/json');
 }
 assert.equal(app.calls.filter(c=>c.pathname.endsWith('/api/me')).length,9);
});
test('no DMC writes when user is not admin or missing server CSRF',async()=>{
 const advisor=launch({role:'teacher'});
 const denied=await advisor.fetch(mount+'api/student-history/import',{method:'POST',body:'{}'});
 assert.equal(denied.status,403);
 assert.equal(advisor.calls.length,1);
 const noCsrf=launch({csrf:''});
 const csrfResponse=await noCsrf.fetch(mount+'api/student-history/preview',{method:'POST',body:'{}'});
 assert.equal(csrfResponse.status,403);
 assert.equal(noCsrf.calls.length,1);
 const outsider=launch({role:'guardian'});
 assert.equal((await outsider.fetch(mount+'api/student-history/install',{method:'POST',body:'{}'})).status,403);
 assert.equal(outsider.calls.length,1);
 const unknown=launch();
 assert.equal((await unknown.fetch(mount+'api/student-history/delete',{method:'POST',body:'{}'})).status,501);
 assert.equal(unknown.calls.length,0);
});
