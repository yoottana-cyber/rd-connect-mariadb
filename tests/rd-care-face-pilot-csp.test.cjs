'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Server=require('../src/server.cjs');

const original=fs.readFileSync(path.resolve(__dirname,
 '../legacy-original-web/index.html'),'utf8');
function config({version='v3',pilot,mode='live'}={}){
 const env={
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',
  RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',
  RD_OPERATION_MODE:mode,
  RD_LEGACY_UI_PREVIEW:'1',
  RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:version
 };
 if(pilot!==undefined)env.RD_FACE_PILOT_ENABLED=pilot;
 return Server.config(env);
}
async function request(cfg,relative,method='GET'){
 const received={};
 const req={method,
  url:'/web/rd-connect-rebuild-lab/'+relative,headers:{}};
 const res={
  writeHead(status,headers){received.status=status;received.headers=headers},
  end(bytes){received.body=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes||'')}
 };
 const p={getConnection(){throw Error('Static staff HTML must not access MariaDB')}};
 await Server.handle(req,res,{p,cfg});
 return received;
}
function policyMeta(html){
 const all=[...String(html).matchAll(
  /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*>/gi)];
 assert.equal(all.length,1,'exactly one original CSP meta');
 return all[0][1];
}
function hasWasmCsp(http,html){
 assert.equal(http.status,200);
 assert.match(http.headers['Content-Type'],/text\/html/);
 assert.match(http.headers['Content-Security-Policy'],
  /script-src 'self' 'wasm-unsafe-eval';/);
 assert.match(policyMeta(html),/script-src 'self' 'wasm-unsafe-eval';/);
 assert.doesNotMatch(http.headers['Content-Security-Policy'],/'unsafe-eval'/);
 assert.doesNotMatch(policyMeta(html),/'unsafe-eval'/);
 assert.match(http.headers['Content-Security-Policy'],/object-src 'none'/);
 assert.match(policyMeta(html),/object-src 'none'/);
}
test('LIVE V3 staff root document allows WASM in header AND in original HTML meta',async()=>{
 const cfg=config();
 const doc=await request(cfg,'?login=staff&tab=facePilot');
 hasWasmCsp(doc,doc.body);
 assert.match(doc.body,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 const fromDashboard=await request(cfg,'?login=staff');
 hasWasmCsp(fromDashboard,fromDashboard.body);
 // Existing session can load without an explicit ?login query parameter.
 hasWasmCsp(await request(cfg,''),(await request(cfg,'')).body);
});
test('direct original-ui staff document has matching meta and response-header permission',async()=>{
 const doc=await request(config({pilot:'1'}),'original-ui/index.html?login=staff');
 hasWasmCsp(doc,doc.body);
 const alias=await request(config({pilot:'1'}),'original-ui/?login=staff');
 hasWasmCsp(alias,alias.body);
});
test('student, guardian, RD safe-mode, V2 and disabled pilot remain strict',async()=>{
 const cases=[
  [config(),'index.html?login=student'],
  [config(),'index.html?login=guardian'],
  [config(),'index.html?login=staff&rd_safe=1'],
  [config({version:'v2'}),'index.html?login=staff'],
  [config({pilot:'0'}),'index.html?login=staff'],
  [config({pilot:'bogus'}),'index.html?login=staff'],
  [config({mode:'lab'}),'index.html?login=staff']
 ];
 for(const [cfg,route] of cases){
  const doc=await request(cfg,route);
  assert.equal(doc.status,200,route);
  assert.match(policyMeta(doc.body),/script-src 'self';/,route);
  assert.doesNotMatch(policyMeta(doc.body),/wasm-unsafe-eval/,route);
  assert.doesNotMatch(doc.headers['Content-Security-Policy'],/wasm-unsafe-eval/,route);
 }
});
test('HEAD response uses same staff policy but no HTML bytes',async()=>{
 const get=await request(config(),'index.html?login=staff');
 const head=await request(config(),'index.html?login=staff','HEAD');
 assert.equal(head.status,200);
 assert.equal(head.headers['Content-Security-Policy'],
  get.headers['Content-Security-Policy']);
 assert.equal(head.body,'');
});
test('bundled legacy original HTML is unchanged: pilot only patches served LIVE output',async()=>{
 assert.match(policyMeta(original),/script-src 'self';/);
 assert.doesNotMatch(policyMeta(original),/wasm-unsafe-eval/);
 const doc=await request(config(),'index.html?login=staff');
 assert.match(policyMeta(doc.body),/wasm-unsafe-eval/);
 const portal=await request(config(),'index.html?login=student');
 assert.match(policyMeta(portal.body),/script-src 'self';/);
 assert.doesNotMatch(portal.body,/face-pilot\.js\?rd_face=/);
});
