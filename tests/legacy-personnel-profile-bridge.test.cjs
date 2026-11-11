'use strict';
// Exercise the browser's actual staff API bridge. No network or database.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
const addon=fs.readFileSync(path.resolve(__dirname,'../src/legacy-personnel-profile-addon.js'),'utf8');
const base='/web/rd-connect-rebuild-lab/';
const csrf='f'.repeat(64);
const fields={title:'นาย',firstname:'วิชัย',lastname:'ตัวอย่าง',username2:'teacher01',
 role:'3',position:'3',person_type:'1',subject:'2',mobile_no:'0812345678',
 national_id:'',password:'',revision:'b'.repeat(64)};
function browser(role='teacher'){
 const calls=[];
 const native=async(input,init={})=>{
  const url=String(input);
  calls.push({url,method:String(init.method||'GET').toUpperCase(),
   csrf:init.headers?.get?.('X-RD-CSRF')||null,credentials:init.credentials,
   body:init.body});
  const body=url.endsWith('/api/me')?
   {ok:true,account:{id:role==='admin'?1:2,username:'teacher01',role,
    display_name:'นายวิชัย ตัวอย่าง'},csrf}:
   {ok:true,username2:'teacher01',login_role:'teacher',...fields};
  return new Response(JSON.stringify(body),{status:200,
   headers:{'Content-Type':'application/json'}});
 };
 const window={fetch:native};
 vm.runInNewContext(source,{
  window,document:{currentScript:{src:'https://school.example'+base+'compat-preview.js'}},
  location:{href:'https://school.example'+base,origin:'https://school.example'},
  URL,Response,Headers,console
 });
 return {window,calls};
}
test('teacher full self profile GET uses authenticated MariaDB endpoint, not legacy 501',async()=>{
 const {window,calls}=browser();
 const res=await window.fetch(base+'api/personnel/profile/me');
 assert.equal(res.status,200);
 const data=await res.json();
 assert.equal(data.username2,'teacher01');
 assert.deepEqual(calls.map(x=>x.url),[base+'api/me',
  base+'api/legacy-preview/personnel/profile/me']);
});
test('teacher self profile POST retrieves CSRF from the live session and strips browser authorization',async()=>{
 const {window,calls}=browser();
 const res=await window.fetch(base+'api/personnel/profile/me',{
  method:'POST',headers:{'Authorization':'Bearer stale','X-RD-CSRF':'bogus'},
  body:JSON.stringify(fields)});
 assert.equal(res.status,200);
 const write=calls.at(-1);
 assert.equal(write.method,'POST');
 assert.equal(write.url,base+'api/legacy-preview/personnel/profile/me');
 assert.equal(write.csrf,csrf);
 assert.equal(write.credentials,'same-origin');
 assert.equal(JSON.parse(write.body).firstname,'วิชัย');
});
test('teacher cannot use Admin full-profile endpoints even for another staff account',async()=>{
 const {window,calls}=browser('teacher');
 for(const method of ['GET','POST']){
  const response=await window.fetch(base+'api/admin/personnel-profile/99',{
   method,body:method==='POST'?JSON.stringify(fields):undefined});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error_code,'admin_required');
 }
 assert.equal(calls.filter(x=>x.url.includes('legacy-preview/admin/personnel-profile')).length,0);
});
test('Admin can edit a teacher full profile through the same role and CSRF bridge',async()=>{
 const {window,calls}=browser('admin');
 const uri=base+'api/admin/personnel-profile/2';
 assert.equal((await window.fetch(uri)).status,200);
 assert.equal((await window.fetch(uri,{method:'POST',body:JSON.stringify({
  ...fields,login_role:'affairs',active:'1'
 })})).status,200);
 const write=calls.at(-1);
 assert.equal(write.url,base+'api/legacy-preview/admin/personnel-profile/2');
 assert.equal(write.csrf,csrf);
 assert.equal(JSON.parse(write.body).login_role,'affairs');
});
test('malformed profile POST rejected by legacy bridge before any database write',async()=>{
 const {window,calls}=browser('admin');
 const uri=base+'api/admin/personnel-profile/2';
 const response=await window.fetch(uri,{method:'POST',body:'[]'});
 assert.equal(response.status,400);
 assert.equal((await response.json()).error_code,'invalid_personnel_account_request');
 assert.equal(calls.filter(x=>x.url.includes('legacy-preview/admin/personnel-profile')).length,0);
});
test('browser addon only calls supported bridge routes and includes desktop/mobile self access',()=>{
 assert.match(addon,/me:'personnel\/profile\/me'/);
 assert.match(addon,/admin\/personnel-profile/);
 assert.doesNotMatch(addon,/legacy-preview\/admin\/personnel-profile/);
 assert.match(addon,/rdPersonnelMobile/);
 assert.match(addon,/rdPersonnelSelf/);
 assert.match(addon,/stopImmediatePropagation/);
 assert.match(addon,/delete data\.display_name/);
});

test('old or invalid profile submissions stop before the protected personnel write',async()=>{
 const {window,calls}=browser('admin');
 const uri=base+'api/admin/personnel-profile/2';
 for(const body of [
  {...fields,revision:undefined},
  {...fields,revision:'x'.repeat(64)},
  {...fields,revision:null}
 ]){
  const response=await window.fetch(uri,{method:'POST',body:JSON.stringify(body)});
  assert.equal(response.status,400);
  assert.equal((await response.json()).error_code,'personnel_revision_required');
 }
 assert.equal(calls.filter(x=>x.url.includes('legacy-preview/admin/personnel-profile')).length,0);
});
test('editor sends backend revision in protected self and admin requests',async()=>{
 for(const role of ['teacher','admin']){
  const {window,calls}=browser(role);
  const url=role==='admin'?base+'api/admin/personnel-profile/2':
   base+'api/personnel/profile/me';
  const res=await window.fetch(url,{method:'POST',body:JSON.stringify(fields)});
  assert.equal(res.status,200);
  const forwarded=JSON.parse(calls.at(-1).body);
  assert.equal(forwarded.revision,'b'.repeat(64));
  assert.equal(calls.at(-1).csrf,csrf);
 }
});
