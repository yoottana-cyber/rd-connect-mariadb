'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../src/core.cjs'),D=require('../src/database.cjs'),Score=require('../src/legacy-score-bulk.cjs'),Server=require('../src/server.cjs');
const mount='/web/rd-connect-rebuild-lab',token='1'.repeat(64),csrf='2'.repeat(64);
function config(enabled,preview=true){return Server.config({
 RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'a'.repeat(64),
 RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:mount,
 RD_LEGACY_UI_PREVIEW:preview?'1':'0',RD_LEGACY_AUTH_PREVIEW:preview?'1':'0',
 RD_LEGACY_SCORE_WRITE_LAB:enabled?'1':'0'
})}
async function call(pool,cfg,route,body,hasCsrf=true){
 const bytes=JSON.stringify(body);
 const req={url:mount+'/api/legacy-preview/score/'+route,method:'POST',headers:{
  cookie:'rd_session='+token,'content-type':'application/json',
  'content-length':String(Buffer.byteLength(bytes)),
  ...(hasCsrf?{'x-rd-csrf':csrf}:{})
 },async *[Symbol.asyncIterator](){yield Buffer.from(bytes)}};
 const out={},res={setHeader(){},writeHead(status,headers){out.status=status;out.headers=headers},
  end(buffer){out.json=JSON.parse(String(buffer))}};
 await Server.handle(req,res,{p:pool,cfg});return out;
}
test('original UI score writes require explicit LAB opt-in and valid session CSRF',async()=>{
 const prevOne=D.one,oldSubmit=Score.submit,oldCreate=Score.createMeritRule;
 let role='teacher',saved=0,created=0;
 D.one=async(_db,sql,args)=>{
  assert.match(sql,/FROM sessions/);
  assert.deepEqual(args,[C.sha(token)]);
  return {id:9,role,display_name:'LAB Teacher',username:'lab_teacher',csrf_hash:C.sha(csrf)};
 };
 Score.submit=async(_pool,u)=>{if(u.role==='guardian')throw C.err(403,'forbidden');saved++;return {ok:true,count:2,lab_only:true,push:{ready:false}}};
 Score.createMeritRule=async(_pool,u)=>{if(!['admin','affairs'].includes(u.role))throw C.err(403,'forbidden');created++;return {ok:true,id:-3}};
 const pool={async getConnection(){return {release(){}}}};
 const body={student_ids:[11,12],rule_id:1,reason:'test',
  request_id:'00000000-0000-4000-8000-000000000001',school_date:C.bkkNow().day};
 try{
  const off=await call(pool,config(false),'bulk',body);
  assert.equal(off.status,403);assert.equal(off.json.error,'lab_score_write_disabled');
  const noCsrf=await call(pool,config(true),'bulk',body,false);
  assert.equal(noCsrf.status,403);assert.equal(noCsrf.json.error,'csrf_required');
  const noPreview=await call(pool,config(true,false),'bulk',body);
  assert.equal(noPreview.status,403);
  assert.equal(saved,0);
  const yes=await call(pool,config(true),'bulk',body);
  assert.equal(yes.status,200);assert.equal(yes.json.count,2);assert.equal(saved,1);
  role='guardian';
  const denied=await call(pool,config(true),'bulk',body);
  assert.equal(denied.status,403);assert.equal(denied.json.error,'forbidden');assert.equal(saved,1);
  role='admin';
  const create=await call(pool,config(true),'merit-rules',{code:'GOOD',title:'GOOD',points:5});
  assert.equal(create.status,200,'service itself checks admin/affairs; route never bypasses auth');
  assert.equal(created,1);
 }finally{D.one=prevOne;Score.submit=oldSubmit;Score.createMeritRule=oldCreate}
});
