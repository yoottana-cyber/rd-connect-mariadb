'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Msg=require('../src/legacy-student-messages-live.cjs');
const D=require('../src/database.cjs');
const BASE='/web/rd-connect-rebuild-lab/';
const admin={id:1,role:'admin'},affairs={id:2,role:'affairs'};
function rig(recipient){
 const prior=D.one,queries=[];
 D.one=async(_db,sql,args=[])=>{
  queries.push({sql,args});
  if(sql.includes('information_schema.TABLES'))return {n:1};
  if(sql.includes('FROM students s'))return recipient;
  throw Error('unexpected SQL '+sql);
 };
 return {queries,restore(){D.one=prior}};
}
test('eligible student recipient is confirmed by internal id and active link, never student_no',async()=>{
 const m=rig({student_active:1,account_id:14,account_role:'student',account_active:1});
 try{
  const status=await Msg.recipientStatus({},affairs,'99');
  assert.deepEqual(status,{student_id:99,available:true,reason:null,account_linked:true});
  assert.equal(m.queries.length,2);
  assert.deepEqual(m.queries[1].args,['99']);
  assert.match(m.queries[1].sql,/sl.student_id=s.id/);
  assert.match(m.queries[1].sql,/WHERE s.id=\?/);
  assert.doesNotMatch(JSON.stringify(status),/password|username/);
 }finally{m.restore()}
});
test('missing, suspended, wrong-role and archived accounts are not eligible',async()=>{
 const cases=[
  [{student_active:1,account_id:null,account_role:null,account_active:null},'student_account_not_linked'],
  [{student_active:1,account_id:14,account_role:'student',account_active:0},'student_account_inactive'],
  [{student_active:1,account_id:14,account_role:'guardian',account_active:1},'student_account_wrong_role'],
  [{student_active:0,account_id:14,account_role:'student',account_active:1},'student_inactive']
 ];
 for(const [record,reason] of cases){
  const m=rig(record);
  try{
   const status=await Msg.recipientStatus({},admin,99);
   assert.equal(status.available,false);
   assert.equal(status.reason,reason);
   assert.equal(status.account_linked,record.account_id!==null);
  }finally{m.restore()}
 }
});
test('unknown students get 404; teacher/student/guardian cannot enumerate account readiness',async()=>{
 const m=rig(null);
 try{
  await assert.rejects(()=>Msg.recipientStatus({},admin,99),{code:'portal_student_not_found'});
  const before=m.queries.length;
  for(const role of ['teacher','student','guardian']){
   await assert.rejects(()=>Msg.recipientStatus({}, {role,id:4},99),{code:'affairs_only'});
  }
  assert.equal(m.queries.length,before);
 }finally{m.restore()}
});
test('legacy browser maps recipient GET and localizes server 409 without changing role or login',async()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const csrf='a'.repeat(64),calls=[];
 const win={fetch:async(url,init={})=>{
  const u=String(url);
  calls.push({url:u,init});
  const data=u.endsWith('/api/me')?{account:{id:1,role:'admin'},csrf}:
   u.includes('/recipient-status')?{available:false,reason:'student_account_not_linked'}:
    {error:'student_message_recipient_unavailable'};
  return new Response(JSON.stringify(data),{status:u.includes('/messages/send')?409:200,
   headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(src,{window:win,
  document:{currentScript:{src:'https://ratsada.ac.th'+BASE+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+BASE},
  URL,Headers,Response,console});
 const status=await win.fetch(BASE+'api/affairs/messages/recipient-status?student_id=99');
 assert.equal(status.status,200);
 assert.equal((await status.json()).reason,'student_account_not_linked');
 const send=await win.fetch(BASE+'api/affairs/messages/send',{method:'POST',
  headers:{Authorization:'Bearer old-token'},body:'{"student_id":99,"subject":"พบครู","body":"กรุณามาพบครู","request_id":"68c1d938-a334-46ab-80a1-7224b4a87c02"}'});
 assert.equal(send.status,409);
 const failure=await send.json();
 assert.notEqual(failure.error,'student_message_recipient_unavailable');
 assert.match(failure.error,/บัญชี/);
 assert.equal(failure.error_code,'student_message_recipient_unavailable');
 assert.deepEqual(calls.map(c=>c.url),[
  BASE+'api/legacy-preview/affairs/messages/recipient-status?student_id=99',
  BASE+'api/me',BASE+'api/legacy-preview/affairs/messages/send'
 ]);
 assert.equal(calls[2].init.credentials,'same-origin');
 assert.equal(calls[2].init.headers.get('X-RD-CSRF'),csrf);
 assert.equal(calls[2].init.headers.has('Authorization'),false);
});
test('original student affairs UI checks recipient before showing compose and does not mutate credentials',()=>{
 const original=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/student-affairs.js'),'utf8');
 const ui=require('../src/legacy-live-ui.cjs');
 const served=ui.cleanLiveUi('student-affairs.js',original);
 assert.match(served,/recipient-status\?student_id=/);
 assert.match(served,/state\.messageRecipientError/);
 assert.match(served,/student_account_not_linked/);
 assert.match(served,/role="alert"/);
 assert.match(served,/if\(!result\.available\)/);
 assert.match(served,/state\.messageStudent=null/);
 assert.doesNotMatch(served,/INSERT INTO student_account_links|CREATE TABLE accounts/);
 assert.equal(ui.cleanLiveUi('student-affairs.js',served),served);
 assert.doesNotThrow(()=>new Function(served.replace(/^import .*;$/gm,'').replace(/^export /gm,'')));
});
test('original server GET route runs through account permission gate',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(src,/LegacyStudentMessages\.recipientStatus\(db,u,uri\.searchParams\.get\('student_id'\)\)/);
});
