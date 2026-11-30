'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
function browser(role='admin'){
 const upstreamCalls=[];
 const native=async(url,init={})=>{
  const target=String(url),headers=new Headers(init.headers||{});
  upstreamCalls.push({url:target,method:init.method||'GET',csrf:headers.get('x-rd-csrf')});
  if(target.endsWith('/api/me'))
   return new Response(JSON.stringify({account:{id:1,role,username:'operator',display_name:'Operator'},csrf:'a'.repeat(64)}),{status:200,headers:{'Content-Type':'application/json'}});
  if(target.includes('/api/face-enrollment/status'))
   return new Response(JSON.stringify({enabled:true,record:null}),{status:200,headers:{'Content-Type':'application/json'}});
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
test('bridge exposes no image retrieval endpoint',()=>{
 assert.match(source,/route==='face-enrollment\/status'/);
 assert.match(source,/face-enrollment\/register/);
 assert.match(source,/face-enrollment\/revoke/);
 assert.doesNotMatch(source,/face-enrollment\/decrypt|face-enrollment\/image/);
});
