'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const js=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/',csrf='e'.repeat(64);
function adminBrowser(role='admin',writeEnabled=true){
 const calls=[];
 const native=async(url,options={})=>{
  const route=String(url).slice((base+'api/').length);
  calls.push({route,method:options.method||'GET',headers:new Headers(options.headers||{}),body:options.body,credentials:options.credentials});
  let status=200,reply={ok:true};
  if(route==='me')reply={account:{id:1,username:'lab-admin',display_name:'LAB',role},csrf};
  else if(route==='classrooms')reply={items:[{id:1,label:'ม.1/1'},{id:2,label:'ม.1/2'}]};
  else if(route==='legacy-preview/admin/rooms')
   reply={items:[{classroom_id:1,advisors:[{id:77,display_name:'ครูหนึ่ง'},{id:88,display_name:'ครูสอง'}]},{classroom_id:2,advisors:[]}]};
  else if(route.startsWith('legacy-preview/admin/')&&options.method==='POST'){
   if(!writeEnabled){status=403;reply={ok:false,error:'lab_admin_write_disabled'}}
   else reply={ok:true,history_retained:true};
  }
  return new Response(JSON.stringify(reply),{status,headers:{'Content-Type':'application/json'}});
 };
 const w={fetch:native};
 vm.runInNewContext(js,{window:w,document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{href:'https://ratsada.ac.th'+base+'?login=staff',origin:'https://ratsada.ac.th'},
  URL,Headers,Response,console});
 return {fetch:w.fetch,calls};
}
test('original admin classrooms show two actual room advisors, never treating admin as advisor',async()=>{
 const {fetch,calls}=adminBrowser();
 const login=await fetch(base+'api/auth/me');
 assert.equal(login.status,200);
 const response=await fetch(base+'api/classrooms');
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.items[0].advisor_user_id,77);
 assert.equal(result.items[0].advisor2_user_id,88);
 assert.equal(result.items[1].advisor_user_id,null);
 assert.deepEqual(calls.map(x=>x.route),['me','classrooms','legacy-preview/admin/rooms']);
});
test('admin staff write forms send cookie+CSRF only to opt-in MariaDB route',async()=>{
 const {fetch,calls}=adminBrowser();
 const payloads=[
  ['admin/users',{username:'lab_teacher',password:'abcdefgh',role:'teacher',display_name:'LAB'}],
  ['admin/users/99',{display_name:'LAB 2',active:1,student_affairs:true}],
  ['admin/users/99/delete',{confirm:'lab_teacher'}],
  ['admin/advisor',{classroom_id:1,teacher_user_id:77,teacher2_user_id:88}],
  ['admin/timetable',{classroom_id:1,teacher_user_id:77,day_of_week:1,period:2,end_period:3,subject_code:'V101',subject:'Computing'}]
 ];
 for(const [path,payload] of payloads){
  const r=await fetch(base+'api/'+path,{method:'POST',headers:{Authorization:'Bearer should-never-forward'},body:JSON.stringify(payload)});
  assert.equal(r.status,200,path);
 }
 assert.equal(calls[0].route,'me');
 const posts=calls.filter(x=>x.method==='POST');
 assert.equal(posts.length,5);
 for(const call of posts){
  assert.equal(call.headers.get('x-rd-csrf'),csrf);
  assert.equal(call.headers.has('authorization'),false);
  assert.equal(call.credentials,'same-origin');
  assert.ok(call.route.startsWith('legacy-preview/admin/'));
 }
});
test('non-admin cannot invoke admin write endpoint through old UI',async()=>{
 const {fetch,calls}=adminBrowser('teacher');
 const r=await fetch(base+'api/admin/advisor',{method:'POST',body:'{"classroom_id":1,"teacher_user_id":7}'});
 assert.equal(r.status,403);
 assert.deepEqual(calls.map(x=>x.route),['me']);
});
test('write-disabled admin sees Thai message and never claims mutation succeeded',async()=>{
 const {fetch,calls}=adminBrowser('admin',false);
 const r=await fetch(base+'api/admin/users',{method:'POST',
  body:'{"username":"test","password":"abcdefgh","role":"teacher","display_name":"LAB"}'});
 assert.equal(r.status,403);
 const result=await r.json();
 assert.equal(result.error_code,'lab_admin_write_disabled');
 assert.match(result.error,/RD_LEGACY_ADMIN_WRITE_LAB=1/);
 assert.deepEqual(calls.map(x=>x.route),['me','legacy-preview/admin/users']);
});
