'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process');
const Server=require('../src/server.cjs');
const Setup=require('../scripts/rd-face-detector-setup.cjs');
const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const bridge=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot-mediapipe.mjs'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');

function config(flag='1',version='v3'){
 return Server.config({
  RD_PUBLIC_ORIGIN:'https://ratsada.ac.th',RD_APP_SECRET:'x'.repeat(64),
  RD_DB_NAME:'ratsadaa_rebuild_lab',
  RD_APP_MOUNT:'/web/rd-connect-rebuild-lab',RD_OPERATION_MODE:'live',
  RD_LEGACY_UI_PREVIEW:'1',RD_LEGACY_AUTH_PREVIEW:'1',
  RD_CARE_UI_VERSION:version,RD_FACE_PILOT_ENABLED:flag
 });
}
async function request(cfg,name){
 const out={};
 const req={url:'/web/rd-connect-rebuild-lab/'+name,method:'GET',headers:{}};
 const res={writeHead(status,headers){out.status=status;out.headers=headers},
  end(value){out.body=Buffer.isBuffer(value)?value.toString('utf8'):String(value||'')}};
 const pool={getConnection(){throw Error('camera assets must never use school MariaDB')}};
 await Server.handle(req,res,{p:pool,cfg});return out;
}
test('setup pins MediaPipe and BlazeFace, checks WASM and official model integrity',()=>{
 assert.equal(Setup.specs.length,6);
 const names=Setup.specs.map(x=>x[0]);
 assert.deepEqual(names,[
  'vision_bundle.mjs','vision_wasm_internal.js','vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js','vision_wasm_module_internal.wasm',
  'blaze_face_short_range.tflite'
 ]);
 for(const [name,url,min,max,sha] of Setup.specs){
  assert.match(url,/^https:\/\/(cdn\.jsdelivr\.net|storage\.googleapis\.com)\//);
  assert.ok(min>0&&max>=min&&max<=20000000,name);
  if(name.endsWith('.wasm')||name.endsWith('.tflite'))
   assert.match(sha,/^[a-f0-9]{64}$/);
 }
 assert.match(Setup.specs[5][4],/^b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f$/);
 assert.match(Setup.dest,/src[\/\\]rd-care-face-assets$/);
 assert.doesNotMatch(pilot,/https?:\/\/cdn\.jsdelivr\.net|https?:\/\/storage\.googleapis\.com/);
});
test('local MediaPipe module compiles, turns detection boxes into native overlay coordinates and releases WASM',async()=>{
 const check=cp.spawnSync(process.execPath,['--check',path.resolve(__dirname,'../src/rd-care-face-pilot-mediapipe.mjs')],{encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
 // The wrapper is isolated from an actual camera and mocked here.
 const prepared=bridge.replace(/^import \{FilesetResolver,FaceDetector\}.+$/m,'')
  .replace(/export async function createDetector\(/,'async function createDetector(')
  .replaceAll('import.meta.url','MODULE_URL');
 const calls=[],wasm={closed:false,detectForVideo(_v,t){
  calls.push(t);
  return {detections:[
   {boundingBox:{originX:40,originY:70,width:120,height:140}},
   {boundingBox:{originX:190,originY:85,width:80,height:100}},
   {boundingBox:{originX:NaN,originY:0,width:10,height:10}}
  ]}
 },close(){this.closed=true}};
 const FilesetResolver={async forVisionTasks(p){assert.match(p,/\/original-ui\/face-vision\/wasm$/);return {ok:true}}};
 const FaceDetector={async createFromOptions(v,options){
  assert.equal(v.ok,true);assert.equal(options.runningMode,'VIDEO');
  assert.equal(options.baseOptions.delegate,'CPU');
  assert.match(options.baseOptions.modelAssetPath,/\/original-ui\/face-vision\/blaze_face_short_range\.tflite$/);
  return wasm;
 }};
 const fn=new Function('FilesetResolver','FaceDetector','performance','MODULE_URL',
  prepared+'\nreturn createDetector;');
 const create=fn(FilesetResolver,FaceDetector,{now:()=>42},'https://ratsada.ac.th/web/rd-connect-rebuild-lab/original-ui/face-pilot-mediapipe.mjs');
 const detector=await create();
 assert.equal(detector.engine,'mediapipe');
 assert.equal(detector.loader,'standard');
 const boxes=detector.detect({videoWidth:640,videoHeight:480});
 assert.deepEqual(boxes,[{boundingBox:{x:40,y:70,width:120,height:140}},
  {boundingBox:{x:190,y:85,width:80,height:100}}]);
 detector.detect({videoWidth:640,videoHeight:480});
 assert.ok(calls[1]>calls[0],'timestamps must be strictly increasing');
 detector.close();assert.equal(wasm.closed,true);
});
test('Safari fallback attempts local-only import and can fail without blocking camera or attendance',()=>{
 assert.match(pilot,/typeof window\.FaceDetector==='function'/);
 assert.match(pilot,/if\(!active\.detector\)\{/);
 assert.match(pilot,/await import\('\.\/face-pilot-mediapipe\.mjs\?rd_face=mp03'\)/);
 assert.match(pilot,/active\.faceEngine='mediapipe'/);
 assert.match(pilot,/active\.detector\.detect\(video\)/);
 assert.match(pilot,/state\.detector\?\.close\?\.\(\)/);
 assert.match(pilot,/active\.faceEngine==='mediapipe'\?360:480/);
 assert.match(pilot,/โมเดลด้วย npm\.cmd run face:setup/);
 assert.doesNotMatch(pilot,/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|MediaRecorder|toDataURL|toBlob|createImageBitmap|faceDescriptor|generateEmbedding|extractEmbedding/i);
 assert.doesNotMatch(bridge,/fetch\s*\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|MediaRecorder/);
});
test('LIVE V3 serves exact local ESM route, missing model fails 404 and only staff pilot page has WASM CSP',async()=>{
 const cfg=config();
 const mod=await request(cfg,'original-ui/face-pilot-mediapipe.mjs');
 assert.equal(mod.status,200);
 assert.match(mod.headers['Content-Type'],/text\/javascript/);
 assert.match(mod.body,/createDetector/);
 const img=await request(cfg,'original-ui/face-vision/blaze_face_short_range.tflite');
 assert.ok([200,404].includes(img.status));
 if(img.status===200)assert.match(img.headers['Content-Type'],/octet-stream/);
 else assert.match(img.body,/face_model_not_installed/);
 const staff=await request(cfg,'original-ui/index.html?login=staff');
 assert.equal(staff.status,200);
 assert.match(staff.headers['Content-Security-Policy'],/script-src 'self' 'wasm-unsafe-eval'/);
 assert.doesNotMatch(staff.headers['Content-Security-Policy'],/'unsafe-eval';/);
 for(const label of ['student','guardian']){
  const portal=await request(cfg,'original-ui/index.html?login='+label);
  assert.equal(portal.status,200);
  assert.doesNotMatch(portal.headers['Content-Security-Policy'],/wasm-unsafe-eval/);
 }
 const safe=await request(cfg,'original-ui/index.html?rd_safe=1');
 assert.doesNotMatch(safe.headers['Content-Security-Policy'],/wasm-unsafe-eval/);
 const off=config('0'),v2=config('1','v2');
 assert.equal((await request(off,'original-ui/face-pilot-mediapipe.mjs')).status,404);
 assert.equal((await request(v2,'original-ui/face-pilot-mediapipe.mjs')).status,404);
 assert.equal((await request(off,'original-ui/face-vision/vision_bundle.mjs')).status,404);
 assert.ok([400,404].includes((await request(cfg,'original-ui/face-vision/../../.env')).status));
 assert.ok(preview.includes("Cache-Control':name.startsWith('face-vision/')?'public, max-age=86400'"));
});
