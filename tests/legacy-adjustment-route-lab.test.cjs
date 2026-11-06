'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),
 Server=require('../src/server.cjs'),D=require('../src/database.cjs'),
 A=require('../src/legacy-adjustment-lab.cjs'),P=require('../src/legacy-score-policy-lab.cjs'),
 C=require('../src/core.cjs');
const mount='/web/rd-connect-rebuild-lab',token='1'.repeat(64),csrf='2'.repeat(64);
const cfg=(adjust=false,score=false,preview=true)=>Server.config({
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'z'.repeat(64),
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:mount,
 RD_LEGACY_UI_PREVIEW:preview?'1':'0',RD_LEGACY_AUTH_PREVIEW:preview?'1':'0',
 RD_LEGACY_ADJUST_WRITE_LAB:adjust?'1':'0',RD_LEGACY_SCORE_WRITE_LAB:score?'1':'0'
});
async function send(p,cfg,url,method='POST',body={},withCsrf=true){
 const bytes=JSON.stringify(body),data={};
 const req={url:mount+'/api/legacy-preview/'+url,method,headers:{
  cookie:'rd_session='+token,
  'content-type':'application/json','content-length':String(Buffer.byteLength(bytes)),
  ...(withCsrf?{'x-rd-csrf':csrf}:{})
 },async *[Symbol.asyncIterator](){yield Buffer.from(bytes)}};
 const res={setHeader(){},writeHead(status){data.status=status},end(text){data.value=JSON.parse(String(text))}};
 await Server.handle(req,res,{p,cfg});return data;
}
test('adjust preview is available read-only with explicit LAB session and CSRF, but write is default-denied',async()=>{
 const oldOne=D.one,oldPreview=A.preview,oldSubmit=A.submit;
 let countPreview=0,countSubmit=0;
 D.one=async(_db,sql)=>{assert.match(sql,/FROM sessions/);return {
  id:9,role:'teacher',username:'test',display_name:'test',csrf_hash:C.sha(csrf)}};
 A.preview=async()=>{countPreview++;return {all_eligible:true,items:[]}};
 A.submit=async()=>{countSubmit++;return {ok:true,count:1}};
 const p={async getConnection(){return {release(){}}}};
 try{
  const safe=await send(p,cfg(),'adjust/preview','POST',{student_ids:[11],adjustment_rule_id:2});
  assert.equal(safe.status,200);assert.equal(countPreview,1);
  const off=await send(p,cfg(),'adjust/bulk');
  assert.equal(off.status,403);assert.equal(off.value.error,'lab_adjust_write_disabled');
  assert.equal(countSubmit,0);
  const noCsrf=await send(p,cfg(true),'adjust/bulk','POST',{},false);
  assert.equal(noCsrf.status,403);assert.equal(noCsrf.value.error,'csrf_required');
  assert.equal(countSubmit,0);
  const on=await send(p,cfg(true),'adjust/bulk');
  assert.equal(on.status,200);assert.equal(countSubmit,1);
  const noUi=await send(p,cfg(true,false,false),'adjust/bulk');
  assert.equal(noUi.status,403);assert.equal(countSubmit,1);
 }finally{D.one=oldOne;A.preview=oldPreview;A.submit=oldSubmit}
});
test('policy state and adjustment rule creation are separately LAB-gated',async()=>{
 const oldOne=D.one,oldSet=P.setActive,oldCreate=A.createRule;
 let states=0,creates=0;
 D.one=async(_db,sql)=>{assert.match(sql,/FROM sessions/);return {
  id:1,role:'admin',username:'admin',display_name:'Admin',csrf_hash:C.sha(csrf)}};
 P.setActive=async()=>{states++;return {ok:true,active:0}};
 A.createRule=async()=>{creates++;return {ok:true,id:7}};
 const p={async getConnection(){return {release(){}}}};
 try{
  assert.equal((await send(p,cfg(),'score/policy/merit/3/state','POST',{active:false})).status,403);
  assert.equal((await send(p,cfg(),'score/policy/adjustment/2/state','POST',{active:false})).status,403);
  assert.equal((await send(p,cfg(),'adjust/rules','POST',{code:'A02',title:'ปรับพฤติกรรม',points:5})).status,403);
  assert.equal(states,0);assert.equal(creates,0);
  assert.equal((await send(p,cfg(true,false),'score/policy/adjustment/2/state','POST',{active:false})).status,200);
  assert.equal((await send(p,cfg(true,false),'adjust/rules','POST',{code:'A02',title:'ปรับพฤติกรรม',points:5})).status,200);
  assert.equal((await send(p,cfg(false,true),'score/policy/merit/3/state','POST',{active:false})).status,200);
  assert.equal(states,2);assert.equal(creates,1);
 }finally{D.one=oldOne;P.setActive=oldSet;A.createRule=oldCreate}
});
