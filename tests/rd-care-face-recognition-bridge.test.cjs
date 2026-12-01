'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
function browser(role='admin'){
 const calls=[];
 const native=async(url,opts={})=>{
  const raw=String(url),headers=new Headers(opts.headers||{});
  calls.push({url:raw,method:opts.method||'GET',csrf:headers.get('x-rd-csrf'),
   auth:headers.get('Authorization'),credentials:opts.credentials});
  if(raw.endsWith('/api/me')){
   return new Response(JSON.stringify({account:{id:1,username:'admin',role,
    display_name:'Admin'},csrf:'f'.repeat(64)}),
    {status:200,headers:{'Content-Type':'application/json'}});
  }
  if(raw.includes('/api/face-recognition/')){
   return new Response(JSON.stringify({ok:true,enabled:true,model_version:'human-faceres-3.3.6-1024-v2'}),
    {status:200,headers:{'Content-Type':'application/json'}});
  }
  throw Error('unexpected upstream '+raw);
 };
 const window={fetch:native};
 const sandbox={window,document:{currentScript:{src:
   'https://ratsada.ac.th/web/rd-care/original-ui/compat-preview.js'}},
  URL,Headers,Response,location:{
   origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th/web/rd-care/original-ui/'},
  Intl,Date,console,fetch:native,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(bridge,sandbox,{timeout:2000});
 return {fetch:window.fetch,calls};
}
test('Admin enrollment and match use cookie session + current CSRF without legacy bearer',async()=>{
 const b=browser();
 for(const action of ['enroll','match','match-batch','revoke','register-ready']){
  const res=await b.fetch('./api/face-recognition/'+action,{
   method:'POST',
   headers:{'Content-Type':'application/json',Authorization:'Bearer OLD'},
   body:JSON.stringify({model_version:'human-faceres-3.3.6-1024-v2',embedding:[]})
  });
  assert.equal(res.status,200);
  const forwarded=b.calls.find(x=>x.url.endsWith('/api/face-recognition/'+action));
  assert.ok(forwarded);
  assert.equal(forwarded.method,'POST');
  assert.equal(forwarded.csrf,'f'.repeat(64));
  assert.equal(forwarded.auth,null);
  assert.equal(forwarded.credentials,'same-origin');
 }
});
test('approved image reference requires a consent-bearing POST with CSRF',async()=>{
 const b=browser();
 const response=await b.fetch('./api/face-recognition/reference',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({student_id:42,recognition_consent_reference:'RECOG-001'})
 });
 assert.equal(response.status,200);
 const forwarded=b.calls.find(x=>x.url.endsWith('/api/face-recognition/reference'));
 assert.ok(forwarded);
 assert.equal(forwarded.method,'POST');
 assert.equal(forwarded.csrf,'f'.repeat(64));
 assert.equal(forwarded.credentials,'same-origin');
 assert.ok(b.calls.some(x=>x.url.endsWith('/api/me')));
});
test('teachers may not forward any recognition or reference request',async()=>{
 const b=browser('teacher');
 for(const [uri,init] of [
  ['./api/face-recognition/status',{}],
  ['./api/face-recognition/reference',{method:'POST',body:'{}'}],
  ['./api/face-recognition/enroll',{method:'POST',body:'{}'}],
  ['./api/face-recognition/match',{method:'POST',body:'{}'}],
  ['./api/face-recognition/match-batch',{method:'POST',body:'{}'}],
  ['./api/face-recognition/revoke',{method:'POST',body:'{}'}],
  ['./api/face-recognition/register-ready',{method:'POST',body:'{}'}]
 ]){
  const res=await b.fetch(uri,init);
  assert.equal(res.status,403);
 }
 assert.equal(b.calls.filter(x=>x.url.includes('/api/face-recognition/')).length,0);
});
test('no unauthorized gallery export or wrong-method API escapes the bridge',async()=>{
 const b=browser();
 for(const [uri,init] of [
  ['./api/face-recognition/gallery',{}],
  ['./api/face-recognition/reference',{}],
  ['./api/face-recognition/match',{}],
  ['./api/face-recognition/match-batch',{}],
  ['./api/face-recognition/all',{}]
 ]){
  const res=await b.fetch(uri,init);
  assert.equal(res.status,501);
 }
 assert.equal(b.calls.filter(x=>x.url.includes('/api/face-recognition/')).length,0);
});
