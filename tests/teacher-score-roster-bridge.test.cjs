'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const S=require('../src/service.cjs'),D=require('../src/database.cjs'),Server=require('../src/server.cjs');
const Live=require('../src/legacy-live-ui.cjs');
const base='/web/rd-connect-rebuild-lab/';
test('live score recorder uses separate schoolwide room/roster lookup, leaving original RAR files unchanged',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../legacy-original-web/score-recording.js'),'utf8');
 assert.match(source,/api\('\/api\/students\?classroom_id='/);
 const result=Live.cleanLiveUi('score-recording.js',source);
 assert.match(result,/RD_SCORE_SCHOOLWIDE_SELECTION_V1/);
 assert.match(result,/api\('\/api\/classrooms\/catalog'\)/);
 assert.match(result,/api\('\/api\/score\/roster\?classroom_id='/);
 assert.match(result,/scoreSelectedRoomId=Number\(e\.target\.value\)/);
 assert.doesNotMatch(result,/api\('\/api\/students\?classroom_id='/);
 assert.equal(Live.cleanLiveUi('score-recording.js',result),result);
 assert.doesNotThrow(()=>new Function(result.replace(/^export /gm,'')));
});
test('original UI score roster bridge forwards GET with cookie and no bearer secret',async()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const calls=[],window={fetch:async(url,options={})=>{
  calls.push({url:String(url),options});
  return new Response(JSON.stringify({items:[{id:12}]}),
   {headers:{'Content-Type':'application/json'}});
 }};
 vm.runInNewContext(code,{window,
  document:{currentScript:{src:'https://ratsada.ac.th'+base+'compat-preview.js'}},
  location:{origin:'https://ratsada.ac.th',href:'https://ratsada.ac.th'+base},
  URL,Headers,Response,console});
 const response=await window.fetch(base+'api/score/roster?classroom_id=8',{
  headers:{Authorization:'Bearer ignored'}});
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).items,[{id:12}]);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,base+'api/legacy-preview/score/roster?classroom_id=8');
 assert.equal(calls[0].options.credentials,'same-origin');
 assert.equal(calls[0].options.headers.has('Authorization'),false);
});
test('native score roster endpoint permits teachers while denying student portal accounts',async()=>{
 const oldOne=D.one,session='f'.repeat(64),captured=[];
 let currentRole='teacher';
 D.one=async(_db,sql)=>{
  assert.match(sql,/FROM sessions s JOIN accounts a/);
  return {id:7,username:'school',role:currentRole,display_name:'Test'};
 };
 const db={async execute(sql,args){
  captured.push({sql,args});
  return [[{id:12,student_no:'00012',full_name:'Test Student',roll_no:1,classroom_id:8}]];
 },release(){}};
 const env={RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',RD_APP_MOUNT:base.slice(0,-1),
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1'};
 const cfg=Server.config(env),pool={getConnection:async()=>db};
 async function query(route){
  const output={},res={
   writeHead(status,headers){output.status=status;output.headers=headers},
   end(body){output.value=JSON.parse(String(body))},
   setHeader(){}};
  const req={method:'GET',url:base+'api/'+route,
   headers:{cookie:'rd_session='+session}};
  await Server.handle(req,res,{p:pool,cfg});
  return output;
 }
 try{
  let answer=await query('legacy-preview/score/roster?classroom_id=8');
  assert.equal(answer.status,200);
  assert.equal(answer.value.items.length,1);
  assert.deepEqual(captured[0].args,['8']);
  currentRole='student';
  answer=await query('legacy-preview/score/roster?classroom_id=8');
  assert.equal(answer.status,403);
  assert.equal(answer.value.error,'forbidden');
  assert.equal(captured.length,1);
 }finally{D.one=oldOne}
});
