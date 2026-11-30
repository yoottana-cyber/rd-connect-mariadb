'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');

test('face pilot student search GET reaches the existing authenticated MariaDB endpoint',async()=>{
 const requests=[];
 const origin='https://ratsada.ac.th';
 const mount='/web/rd-care/';
 const endpoint=origin+mount+'api/legacy-preview/student-search?query=19460';
 const browser={
  fetch:async(url,options)=>{
   requests.push({url,options});
   return new Response(JSON.stringify({items:[{
    id:42,student_no:'19460',full_name:'นักเรียนตัวอย่าง',
    classroom_label:'ม.3/8',roll_no:3
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
 };
 const context={
  window:browser,
  document:{currentScript:{src:origin+mount+'compat-preview.js'}},
  location:{href:origin+mount,origin},
  URL,Headers,Response,console
 };
 vm.runInNewContext(bridge,context,{timeout:1000});
 const response=await browser.fetch(endpoint);
 assert.equal(response.status,200);
 assert.equal((await response.json()).items[0].student_no,'19460');
 assert.equal(requests.length,1);
 assert.equal(new URL(requests[0].url,origin).href,endpoint);
 assert.equal(new URL(requests[0].url,origin).origin,origin);
 assert.ok(requests[0].url.startsWith(mount+'api/legacy-preview/student-search?'),
  'the compatibility bridge must keep this request under the current app mount');
 assert.equal(requests[0].options.method,'GET');
 assert.equal(requests[0].options.credentials,'same-origin');
 assert.equal(requests[0].options.headers.has('Authorization'),false);
 // Do not allow the new route mapping to forward mutations.
 const denied=await browser.fetch(endpoint,{method:'POST',body:'{}'});
 assert.equal(denied.status,501);
 assert.equal(requests.length,1);
 assert.match(server,/if\(uri\.pathname==='\/api\/legacy-preview\/student-search'\)\s+return LegacyRead\.searchStudents\(db,u,/);
});
