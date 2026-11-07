'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const app='/web/rd-connect-rebuild-lab/',api=app+'api/';
const src=fs.readFileSync(path.join(__dirname,'../src/legacy-compat-preview.js'),'utf8');
function browser(){
 const calls=[];
 const native=async(url,init={})=>{
  calls.push({url:String(url),method:init.method||'GET',headers:new Headers(init.headers||{}),credentials:init.credentials});
  let response={ok:true,items:[]};
  if(String(url).endsWith('/api/legacy-preview/score-monitor'))response={read_only:true,items:[{student_id:7,good_total:10}]};
  if(String(url).endsWith('/api/legacy-preview/score-history?student_id=7&offset=0'))response={read_only:true,items:[{score_type:'good',points:10}],good_total:10};
  if(String(url).endsWith('/api/legacy-preview/admin/users'))response={items:[{id:1,role:'admin'}]};
  return new Response(JSON.stringify(response),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const win={fetch:native};
 vm.runInNewContext(src,{
  window:win,document:{currentScript:{src:'https://ratsada.ac.th'+app+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+app,origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console
 });
 return {fetch:win.fetch,calls};
}
test('original UI score tracking/search/history and admin list use cookie-scoped same-origin endpoints',async()=>{
 const {fetch,calls}=browser();
 const cases=[
  ['affairs/behavior/monitor/summary','legacy-preview/score-monitor'],
  ['affairs/behavior/monitor/history?student_id=7&offset=0','legacy-preview/score-history?student_id=7&offset=0'],
  ['affairs/behavior/students?query=%E0%B8%AA%E0%B8%A1','legacy-preview/student-search?query=%E0%B8%AA%E0%B8%A1'],
  ['affairs/behavior/rules','legacy-preview/score/rules'],
  ['admin/users','legacy-preview/admin/users'],
  ['admin/students?classroom_id=1','legacy-preview/admin/students?classroom_id=1'],
  ['admin/student-search?q=LAB','legacy-preview/admin/student-search?query=LAB'],
 ];
 for(const [from,to] of cases){
  const r=await fetch(api+from,{headers:{Authorization:'Bearer legacy-do-not-send'}});
  assert.equal(r.status,200,from);
  assert.equal(calls.at(-1).url,api+to);
  assert.equal(calls.at(-1).credentials,'same-origin');
  assert.equal(calls.at(-1).headers.has('authorization'),false);
 }
 assert.equal(calls.length,cases.length);
});
test('unsupported score rollback remains unmapped and is not sent to MariaDB',async()=>{
 const {fetch,calls}=browser();
 const response=await fetch(api+'affairs/behavior/adjust/rollback',{method:'POST',body:'{}'});
 assert.equal(response.status,501);
 assert.equal((await response.json()).error_code,'legacy_api_not_yet_mapped');
 assert.equal(calls.length,0);
});
test('score cancellation is mapped but rejects missing staff session before mutation',async()=>{
 const {fetch,calls}=browser();
 const response=await fetch(api+'behavior/records/1/delete',{method:'POST',body:'{}'});
 assert.equal(response.status,403);
 assert.equal((await response.json()).error_code,'staff_role_required');
 // The bridge checks /me; it must not dispatch the mutation without staff/CSRF.
 assert.deepEqual(calls.map(x=>x.url),[api+'me']);
});
