'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base='/web/rd-connect-rebuild-lab/';
const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
function bridge(role='affairs'){
 const calls=[],csrf='d'.repeat(64);
 const window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  const route=String(url).slice((base+'api/').length);
  const data=route==='me'?
   {ok:true,account:{id:9,username:'school-user',role},csrf}:
   {ok:true,id:27,active:0,changed:true};
  return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(source,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 return {fetch:window.fetch,calls,csrf};
}
test('original affairs adjustment delete soft-disables existing rule without deleting history',async()=>{
 const {fetch,calls,csrf}=bridge('affairs');
 const response=await fetch(base+'api/affairs/behavior/adjustment-rules/delete',{
  method:'POST',headers:{Authorization:'Bearer legacy-must-not-forward',
   'Content-Type':'application/json'},body:JSON.stringify({id:27})});
 assert.equal(response.status,200);
 assert.deepEqual(calls.map(x=>x.url),[
  base+'api/me',
  base+'api/legacy-preview/score/policy/adjustment/27/state']);
 assert.equal(calls[1].options.method,'POST');
 assert.equal(calls[1].options.credentials,'same-origin');
 assert.equal(calls[1].options.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[1].options.headers.has('Authorization'),false);
 assert.deepEqual(JSON.parse(calls[1].options.body),{active:false});
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(server,/LegacyPolicy\.setActive\(p,u,policyState\[1\],policyState\[2\],await reqBody\(req\)\)/);
});
test('malformed or unrelated adjustment deletion payloads fail before network access',async()=>{
 const {fetch,calls}=bridge('admin');
 for(const body of [{id:0},{id:'27'},{id:27,active:true},{id:-5},{}]){
  const response=await fetch(base+'api/affairs/behavior/adjustment-rules/delete',{
   method:'POST',body:JSON.stringify(body)});
  assert.equal(response.status,400);
  assert.equal((await response.json()).error_code,'invalid_policy_state');
 }
 assert.equal(calls.length,0);
});
test('teacher cannot disable adjustment rules through original Student Affairs form',async()=>{
 const {fetch,calls}=bridge('teacher');
 const response=await fetch(base+'api/affairs/behavior/adjustment-rules/delete',{
  method:'POST',body:JSON.stringify({id:27})});
 assert.equal(response.status,403);
 assert.equal((await response.json()).error_code,'affairs_only');
 assert.deepEqual(calls.map(x=>x.url),[base+'api/me']);
});
