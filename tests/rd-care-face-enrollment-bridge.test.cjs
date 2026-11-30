'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
function browser(role='admin'){
 const upstreamCalls=[];
 const native=async(url,init={})=>{
  const target=String(url),headers=new Headers(init.headers||{});
  upstreamCalls.push({url:target,method:init.method||'GET',csrf:headers.get('x-rd-csrf'),
   authorization:headers.get('authorization'),credentials:init.credentials});
  if(target.endsWith('/api/me'))
   return new Response(JSON.stringify({account:{id:1,role,username:'operator',display_name:'Operator'},csrf:'a'.repeat(64)}),{status:200,headers:{'Content-Type':'application/json'}});
  if(target.includes('/api/face-enrollment/status'))
   return new Response(JSON.stringify({enabled:true,record:null}),{status:200,headers:{'Content-Type':'application/json'}});
  if(target.includes('/api/face-enrollment/preview?'))
   return new Response(JSON.stringify({student_id:'42',mime:'image/jpeg',sample_base64:'mock',review_token:'review-proof'}),
    {status:200,headers:{'Content-Type':'application/json'}});
  if(target.endsWith('/api/face-enrollment/approve'))
   return new Response(JSON.stringify({ok:true,student_id:'42',status:'approved'}),
    {status:200,headers:{'Content-Type':'application/json'}});
  if(target.endsWith('/api/face-enrollment/register'))
   return new Response(JSON.stringify({ok:true,status:'pending_review'}),{status:200,headers:{'Content-Type':'application/json'}});
  if(target.endsWith('/api/face-enrollment/revoke'))
   return new Response(JSON.stringify({ok:true,status:'revoked'}),{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('unexpected forwarding to '+target);
 };
 const window={fetch:native};
 const sandbox={window,document:{currentScript:{src:'https://ratsada.ac.th/web/rd-care/original-ui/compat-preview.js'}},
  URL,Headers,Response,location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th/web/rd-care/original-ui/'},
  Intl,Date,console,fetch:native,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(source,sandbox,{timeout:2000});
 return {fetch:window.fetch,calls:upstreamCalls};
}
test('admin GET enrollment status uses cookie-authenticated new MariaDB route',async()=>{
 const b=browser();
 const res=await b.fetch('./api/face-enrollment/status?student_id=42');
 assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.enabled,true);
 assert.ok(b.calls.some(x=>x.url.endsWith('/api/me')));
 assert.ok(b.calls.some(x=>x.url.endsWith('/api/face-enrollment/status?student_id=42')));
});
test('admin registration and revocation forward CSRF but not a bearer token',async()=>{
 const b=browser();
 for(const action of ['register','revoke']){
  const res=await b.fetch('./api/face-enrollment/'+action,{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer OLD'},
   body:JSON.stringify({student_id:42})
  });
  assert.equal(res.status,200);
  const request=b.calls.find(x=>x.url.endsWith('/api/face-enrollment/'+action));
  assert.equal(request.csrf,'a'.repeat(64));
 }
});
test('non-admin staff cannot forward enrollment requests',async()=>{
 const b=browser('teacher');
 const response=await b.fetch('./api/face-enrollment/status?student_id=42');
 assert.equal(response.status,403);
 assert.ok(!b.calls.some(x=>x.url.includes('/api/face-enrollment/')));
});
test('Admin preview and approval are cookie-scoped, CSRF-protected, and strip legacy bearer',async()=>{
 const b=browser('admin');
 const picture=await b.fetch('./api/face-enrollment/preview?student_id=42',{
  method:'GET',headers:{Authorization:'Bearer OLD'}
 });
 assert.equal(picture.status,200);
 assert.equal((await picture.json()).student_id,'42');
 const preview=b.calls.find(x=>x.url.endsWith('/api/face-enrollment/preview?student_id=42'));
 assert.ok(preview);
 assert.equal(preview.method,'GET');
 assert.equal(preview.credentials,'same-origin');
 assert.equal(preview.authorization,null);
 assert.ok(b.calls.some(x=>x.url.endsWith('/api/me')));
 const approved=await b.fetch('./api/face-enrollment/approve',{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer OLD'},
  body:JSON.stringify({student_id:42,review_token:'review-proof'})
 });
 assert.equal(approved.status,200);
 assert.equal((await approved.json()).status,'approved');
 const request=b.calls.find(x=>x.url.endsWith('/api/face-enrollment/approve'));
 assert.ok(request);
 assert.equal(request.method,'POST');
 assert.equal(request.csrf,'a'.repeat(64));
 assert.equal(request.credentials,'same-origin');
 assert.equal(request.authorization,null);
});
test('teacher cannot preview or approve and no public image/decrypt or wrong-method route is forwarded',async()=>{
 const nonAdmin=browser('teacher');
 for(const [route,init] of [
  ['./api/face-enrollment/preview?student_id=42',{}],
  ['./api/face-enrollment/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}]
 ]){
  const response=await nonAdmin.fetch(route,init);
  assert.equal(response.status,403);
 }
 assert.ok(!nonAdmin.calls.some(x=>x.url.includes('/api/face-enrollment/')));
 const b=browser('admin');
 for(const [route,init] of [
  ['./api/face-enrollment/image?student_id=42',{}],
  ['./api/face-enrollment/decrypt?student_id=42',{}],
  ['./api/face-enrollment/approve',{}],
  ['./api/face-enrollment/preview?student_id=42',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}]
 ]){
  const response=await b.fetch(route,init);
  assert.equal(response.status,501);
 }
 assert.ok(!b.calls.some(x=>x.url.includes('/api/face-enrollment/')));
 assert.match(source,/\['face-enrollment\/status','face-enrollment\/preview'\]/);
 assert.match(source,/\['face-enrollment\/register','face-enrollment\/approve','face-enrollment\/revoke'\]/);
 assert.doesNotMatch(source,/face-enrollment\/decrypt|face-enrollment\/image/);
});
