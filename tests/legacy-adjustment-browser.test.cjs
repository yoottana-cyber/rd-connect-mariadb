'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),
 fs=require('node:fs'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/',csrf='4'.repeat(64),uuid='00000000-0000-4000-8000-000000000091';
function browser(role='teacher',adjustEnabled=true,confirm=true){
 const calls=[];
 const native=async(uri,options={})=>{
  const route=String(uri).slice((base+'api/').length);
  calls.push({route,method:options.method||'GET',body:options.body,headers:new Headers(options.headers||{}),
   credentials:options.credentials});
  let status=200,body={ok:true};
  if(route==='me')body={account:{id:9,username:'lab',role,display_name:'LAB'},csrf};
  else if(route==='legacy-preview/adjust/rules')body={available:true,items:[{id:2,name:'งานดูแล',points:5}]};
  else if(route==='legacy-preview/adjust/preview')body={rule:{id:2,points:5},items:[
   {student_id:11,remaining:8,eligible:true}],all_eligible:true};
  else if(route==='legacy-preview/adjust/bulk'){
   if(!adjustEnabled){status=403;body={error:'lab_adjust_write_disabled'}}
   else body={ok:true,count:1,adjusted_total:5,push:{ready:false,reason:'lab_push_disabled'}};
  }
  else if(route==='legacy-preview/score/policy')body={
   conduct:[],merit:[],adjustment:[],merit_available:true,adjustment_available:true};
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 };
 const window={fetch:native,confirm:()=>confirm};
 vm.runInNewContext(script,{window,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base+'?login=staff'},URL,Headers,Response,console});
 return {fetch:window.fetch,calls};
}
test('legacy adjustment rules and safe preview map correctly to same-origin cookie + CSRF',async()=>{
 const b=browser();
 const rules=await b.fetch(base+'api/affairs/behavior/approved-adjustments');
 assert.equal(rules.status,200);
 assert.equal((await rules.json()).items[0].points,5);
 const p=await b.fetch(base+'api/affairs/behavior/adjust/preview',{method:'POST',
  headers:{Authorization:'Bearer stale-secret'},body:JSON.stringify({student_ids:[11],adjustment_rule_id:2})});
 assert.equal(p.status,200);assert.equal((await p.json()).all_eligible,true);
 assert.deepEqual(b.calls.map(x=>x.route),['legacy-preview/adjust/rules','me','legacy-preview/adjust/preview']);
 assert.equal(b.calls.at(-1).headers.get('x-rd-csrf'),csrf);
 assert.equal(b.calls.at(-1).headers.has('authorization'),false);
 assert.equal(b.calls.at(-1).credentials,'same-origin');
});
test('legacy adjustment commit passes stable UUID and never claims Push',async()=>{
 const b=browser();
 const r=await b.fetch(base+'api/affairs/behavior/adjust/bulk',{method:'POST',body:JSON.stringify({
  student_ids:[11],adjustment_rule_id:2,reason:'ช่วยงาน',request_id:uuid
 })});
 assert.equal(r.status,200);assert.equal((await r.json()).adjusted_total,5);
 assert.equal(JSON.parse(b.calls.at(-1).body).request_id,uuid);
 assert.equal(b.calls.at(-1).headers.get('x-rd-csrf'),csrf);
});
test('guardians cannot preview/commit; server-disabled write returns Thai diagnostic',async()=>{
 const b=browser('guardian');
 const r=await b.fetch(base+'api/affairs/behavior/adjust/bulk',{method:'POST',body:'{}'});
 assert.equal(r.status,403);assert.deepEqual(b.calls.map(x=>x.route),['me']);
 const disabled=browser('teacher',false);
 const off=await disabled.fetch(base+'api/affairs/behavior/adjust/bulk',{method:'POST',
  body:JSON.stringify({student_ids:[11],adjustment_rule_id:2,request_id:uuid})});
 assert.equal(off.status,403);
 const body=await off.json();
 assert.equal(body.error_code,'lab_adjust_write_disabled');
 assert.match(body.error,/RD_LEGACY_ADJUST_WRITE_LAB=1/);
});
test('policy read/write restricted to admin or affairs, never forwards bearer',async()=>{
 const b=browser('admin');
 const p=await b.fetch(base+'api/affairs/behavior/policy');
 assert.equal(p.status,200);
 for(const [endpoint,payload] of [
  ['merit',{code:'GOOD',title:'ความดี',points:7}],
  ['adjustment',{code:'ADJ',title:'ปรับพฤติกรรม',points:5}],
  ['merit/3/state',{active:false}],
  ['adjustment/4/state',{active:true}]
 ]){
  const r=await b.fetch(base+'api/affairs/behavior/policy/'+endpoint,{
   method:'POST',headers:{Authorization:'Bearer do-not-send'},body:JSON.stringify(payload)});
  assert.equal(r.status,200,endpoint);
 }
 assert.deepEqual(b.calls.map(x=>x.route),[
  'me','legacy-preview/score/policy','legacy-preview/score/merit-rules',
  'legacy-preview/adjust/rules','legacy-preview/score/policy/merit/3/state',
  'legacy-preview/score/policy/adjustment/4/state'
 ]);
 for(const c of b.calls.filter(x=>x.method==='POST')){
  assert.equal(c.headers.get('x-rd-csrf'),csrf);
  assert.equal(c.headers.has('authorization'),false);
  assert.equal(c.credentials,'same-origin');
 }
 const user=browser('teacher');
 const denied=await user.fetch(base+'api/affairs/behavior/policy');
 assert.equal(denied.status,403);
 assert.deepEqual(user.calls.map(x=>x.route),['me']);
});
