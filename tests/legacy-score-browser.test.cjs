'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/',api=base+'api/',csrf='f'.repeat(64);
const uuid='00000000-0000-4000-8000-000000000001';
function browser(role='teacher',enabled=true,confirm=true){
 const calls=[],confirmations=[];
 const raw=async(target,options={})=>{
  const route=String(target).slice(api.length);
  const method=options.method||'GET';
  calls.push({route,method,headers:new Headers(options.headers||{}),body:options.body,
   credentials:options.credentials});
  let response={},status=200;
  if(route==='me')response={account:{id:9,role,display_name:'Test',username:'teacher'},csrf};
  else if(route==='legacy-preview/score/rules')response={items:[
   {id:1,category:'minor',name:'ทดสอบความผิด',points:5,active:1},
   {id:-7,category:'good',name:'ทำความดี',points:8,active:1}
  ]};
  else if(route==='legacy-preview/score/bulk'){
   if(!enabled){status=403;response={error:'lab_score_write_disabled'}}
   else response={ok:true,count:2,warned:1,deducted:0,push:{ready:false,reason:'lab_push_disabled',events:0}};
  }
  return new Response(JSON.stringify(response),{status,headers:{'Content-Type':'application/json'}});
 };
 const window={fetch:raw,confirm:message=>{confirmations.push(String(message));return confirm}};
 vm.runInNewContext(script,{window,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+base+'?login=staff',origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 return {fetch:window.fetch,calls,confirmations};
}
const payload=(rule=1)=>({
 student_ids:[11,12],rule_id:rule,request_id:uuid,
 school_date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
 reason:'ทดสอบ'
});
test('original score rule dropdown exposes misconduct and goodness from MariaDB',async()=>{
 const r=browser();
 const response=await r.fetch(api+'affairs/behavior/rules');
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.items[1].id,-7);
 assert.equal(data.items[1].category,'good');
 assert.deepEqual(r.calls.map(x=>x.route),['legacy-preview/score/rules']);
});
test('original staff submits misconduct and merit via cookie and CSRF, never bearer credentials',async()=>{
 const r=browser('teacher',true);
 for(const id of [1,-7]){
  const response=await r.fetch(api+'affairs/behavior/record/bulk',{
   method:'POST',headers:{Authorization:'Bearer a-legacy-worker-secret'},body:JSON.stringify(payload(id))
  });
  assert.equal(response.status,200);
  assert.equal((await response.json()).count,2);
 }
 assert.deepEqual(r.calls.map(x=>x.route),['me','legacy-preview/score/bulk','legacy-preview/score/bulk']);
 for(const c of r.calls.filter(x=>x.method==='POST')){
  assert.equal(c.credentials,'same-origin');
  assert.equal(c.headers.get('X-RD-CSRF'),csrf);
  assert.equal(c.headers.has('authorization'),false);
  assert.equal(JSON.parse(c.body).request_id,uuid);
 }
});
test('write-disabled server error gives Thai explanation without claiming score success',async()=>{
 const r=browser('teacher',false);
 const response=await r.fetch(api+'affairs/behavior/record/bulk',{
  method:'POST',body:JSON.stringify(payload())
 });
 assert.equal(response.status,403);
 const d=await response.json();
 assert.equal(d.error_code,'lab_score_write_disabled');
 assert.match(d.error,/RD_LEGACY_SCORE_WRITE_LAB=1/);
 assert.equal(r.calls.at(-1).route,'legacy-preview/score/bulk');
});
test('guardian cannot access teacher score writer, declined confirmations never call score API',async()=>{
 const guardian=browser('guardian');
 const r=await guardian.fetch(api+'affairs/behavior/record/bulk',{
  method:'POST',body:JSON.stringify(payload())
 });
 assert.equal(r.status,403);
 assert.deepEqual(guardian.calls.map(x=>x.route),['me']);
 const declined=browser('teacher',true,false);
 const no=await declined.fetch(api+'affairs/behavior/record/bulk',{
  method:'POST',body:JSON.stringify(payload(-7))
 });
 assert.equal(no.status,409);
 assert.equal((await no.json()).error_code,'score_bulk_cancelled');
 assert.deepEqual(declined.calls.map(x=>x.route),['me']);
});

test('score confirmation reflects the current notification workflow, not obsolete LAB wording',async()=>{
 const r=browser('teacher',true);
 const response=await r.fetch(api+'affairs/behavior/record/bulk',{
  method:'POST',body:JSON.stringify(payload(1))
 });
 assert.equal(response.status,200);
 assert.equal(r.confirmations.length,1);
 assert.match(r.confirmations[0],/ยืนยันบันทึกคะแนนพฤติกรรม/);
 assert.match(r.confirmations[0],/การแจ้งเตือนจะทำงานตามสิทธิ์ผู้รับและสถานะ Push/);
 assert.doesNotMatch(r.confirmations[0],/LAB:|ไม่มีการส่ง Push ในระบบทดสอบ|ขณะนี้ยังไม่มีการส่ง Push/);
});
