'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Shim=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const origin='https://ratsada.ac.th',mount=origin+'/web/rd-connect-rebuild-lab/';
const expectedCsrf='f'.repeat(64);
function boot({role='admin',noCsrf=false}={}){
 const calls=[];
 const native=async(input,init={})=>{
  const url=new URL(input,mount),headers=new Headers(init.headers||{});
  calls.push({url:url.href,method:init.method||'GET',headers,credentials:init.credentials,body:init.body});
  if(url.pathname.endsWith('/api/me'))
   return new Response(JSON.stringify({ok:true,account:{id:1,role},csrf:noCsrf?'':expectedCsrf}),{status:200});
  if(url.pathname.endsWith('/api/student-photos/rooms'))
   return new Response(JSON.stringify({items:[{id:7,label:'ม.1/1'}]}),{status:200});
  if(url.pathname.endsWith('/api/student-photos/roster'))
   return new Response(JSON.stringify({items:[]}),{status:200});
  if(/\/api\/student-photos\/42(?:\/delete|\/image)?$/.test(url.pathname))
   return new Response(JSON.stringify({ok:true}),{status:200});
  return new Response(JSON.stringify({ok:false,error:'unknown_api'}),{status:404});
 };
 const window={fetch:native};
 vm.runInNewContext(Shim,{window,document:{currentScript:{src:mount+'compat-preview.js'}},
  location:{origin,href:mount},URL,Headers,Response,Intl,console},
 {filename:'legacy-compat-preview.js'});
 return {calls,fetch:window.fetch};
}
test('photo list, roster, image and me reach server without unmapped 501',async()=>{
 const app=boot();
 const me=await app.fetch(mount+'api/me');
 assert.equal(me.status,200);
 assert.equal((await me.json()).account.role,'admin');
 const rooms=await app.fetch(mount+'api/student-photos/rooms');
 assert.equal(rooms.status,200);
 assert.equal((await rooms.json()).items[0].label,'ม.1/1');
 assert.equal((await app.fetch(mount+'api/student-photos/roster?classroom_id=7')).status,200);
 assert.equal((await app.fetch(mount+'api/student-photos/42/image?v=2')).status,200);
 assert.ok(app.calls.every(c=>c.credentials==='same-origin'));
 assert.match(app.calls[2].url,/classroom_id=7$/);
});
test('photo upload and delete forward real CSRF and original JSON but no forged auth headers',async()=>{
 const app=boot();
 const headers=new Headers({'Content-Type':'application/json','Authorization':'Bearer forged',
  'X-RD-CSRF':'forged'});
 const body=JSON.stringify({image_base64:'BASE64'});
 assert.equal((await app.fetch(mount+'api/student-photos/42',{method:'POST',headers,body})).status,200);
 const sent=app.calls.at(-1);
 assert.equal(sent.method,'POST');
 assert.equal(sent.headers.get('X-RD-CSRF'),expectedCsrf);
 assert.equal(sent.headers.get('Authorization'),null);
 assert.equal(sent.headers.get('Content-Type'),'application/json');
 assert.equal(sent.body,body);
 assert.equal((await app.fetch(mount+'api/student-photos/42/delete',{method:'POST',
  headers:{'Content-Type':'application/json'},body:'{}'})).status,200);
 assert.equal(app.calls.at(-1).headers.get('X-RD-CSRF'),expectedCsrf);
});
test('photo writes reject non-staff or missing session CSRF before reaching write API',async()=>{
 const outsider=boot({role:'guardian'});
 assert.equal((await outsider.fetch(mount+'api/student-photos/42',{method:'POST',body:'{}'})).status,403);
 assert.equal(outsider.calls.length,1);
 const noCsrf=boot({noCsrf:true});
 assert.equal((await noCsrf.fetch(mount+'api/student-photos/42/delete',{method:'POST',body:'{}'})).status,403);
 assert.equal(noCsrf.calls.length,1);
});
test('unknown write routes stay blocked by default',async()=>{
 const app=boot();
 const bad=await app.fetch(mount+'api/student-photos/42/not-real',{method:'POST'});
 assert.equal(bad.status,501);
 assert.equal(app.calls.length,0);
});
