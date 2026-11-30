'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const moduleSource=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot-mediapipe.mjs'),'utf8');
const uiSource=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.css'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');

function compile(impl){
 const adapted=moduleSource
  .replace(/^import \{FilesetResolver,FaceDetector\}.+$/m,'')
  .replace(/export async function createDetector\(/,'async function createDetector(')
  .replaceAll('import.meta.url','MODULE_URL');
 return new Function('FilesetResolver','FaceDetector','performance','MODULE_URL',
  adapted+'\nreturn createDetector;')(
  impl.resolver,impl.detector,{now:()=>16},
  'https://ratsada.ac.th/web/rd-care/original-ui/face-pilot-mediapipe.mjs');
}
test('tries standard WASM then MediaPipe ESM WASM as a compatible Safari fallback',async()=>{
 const calls=[],progress=[];
 const instance={detectForVideo(_video,stamp){
  return {detections:[{boundingBox:{originX:20,originY:50,width:45,height:65}}]};
 },close(){calls.push('close')}};
 const create=compile({
  resolver:{async forVisionTasks(url,useModule){
   calls.push(useModule?'module':'standard');
   assert.match(url,/\/original-ui\/face-vision\/wasm$/);
   return {useModule};
  }},
  detector:{async createFromOptions(fileset,config){
   assert.equal(config.runningMode,'VIDEO');
   assert.equal(config.baseOptions.delegate,'CPU');
   if(!fileset.useModule)throw new Error('Classic loader incompatible with Safari');
   return instance;
  }}
 });
 const result=await create({onStage:stage=>progress.push(stage)});
 assert.equal(result.loader,'module');
 assert.deepEqual(calls,['standard','module']);
 assert.deepEqual(progress,[
  'wasm_resolve_standard','detector_init_standard',
  'wasm_resolve_module','detector_init_module','ready'
 ]);
 assert.deepEqual(result.detect({}),[
  {boundingBox:{x:20,y:50,width:45,height:65}}
 ]);
 result.close();assert.equal(calls.at(-1),'close');
});
test('when both MediaPipe loaders fail the error identifies actual phases',async()=>{
 const create=compile({
  resolver:{async forVisionTasks(_url,mode){
   if(mode)throw new Error('ES Module loader unavailable');
   return {classic:true};
  }},
  detector:{async createFromOptions(){
   throw new Error("WebAssembly compile refused by Content Security Policy");
  }}
 });
 await assert.rejects(()=>create(),err=>{
  assert.equal(err.name,'FaceDetectorInitializationError');
  assert.equal(err.stage,'mediapipe_initialization');
  assert.equal(err.attempts.length,2);
  assert.equal(err.attempts[0].stage,'detector_init_standard');
  assert.equal(err.attempts[1].stage,'wasm_resolve_module');
  assert.match(err.attempts[0].message,/Content Security Policy/);
  return true;
 });
});
test('Safari diagnostic panel shows only sanitized error messages and trusted asset status link',()=>{
 const begin=uiSource.indexOf(' function safeErrorText(');
 const end=uiSource.indexOf(' function showFaceError(',begin);
 assert.ok(begin!==-1&&end>begin);
 const funcs=new Function(uiSource.slice(begin,end)+'\nreturn {safeErrorText,faceErrorCategory};')();
 assert.equal(funcs.faceErrorCategory(new Error('CSP blocked wasm compilation')),'CSP_BLOCK');
 assert.equal(funcs.faceErrorCategory(new Error('Failed to load module script due to MIME type')),'MODULE_OR_MIME');
 assert.equal(funcs.faceErrorCategory(new Error('NetworkError 404')),'ASSET_REQUEST');
 assert.equal(funcs.faceErrorCategory(new Error('WebAssembly.instantiate failed')),'WASM_INIT');
 assert.equal(funcs.faceErrorCategory(new Error('unknown')),'INITIALIZATION');
 assert.doesNotMatch(funcs.safeErrorText('Error: https://school.test/resource?token=private'),/token=private/);
 assert.match(uiSource,/data-face-diagnostics/);
 assert.match(uiSource,/data-face-diagnostic-text/);
 assert.match(uiSource,/face-pilot-ready\.json/);
 assert.match(css,/\.rd-face-pilot-diagnostics\[hidden\]\{display:none!important\}/);
});
test('camera stays local-only; new module and stylesheet are cache-refreshed in LIVE V3',()=>{
 assert.match(uiSource,/face-pilot-mediapipe\.mjs\?rd_face=mp03/);
 assert.match(uiSource,/onStage:phase=>\{initStage=phase\}/);
 assert.match(uiSource,/showFaceError\(active,error,initStage\)/);
 assert.match(preview,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 assert.match(preview,/face-pilot\.css\?rd_face=pilot_09_recognition_candidates/);
 assert.doesNotMatch(uiSource,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|MediaRecorder|toDataURL|toBlob|createImageBitmap/i);
 assert.doesNotMatch(moduleSource,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|MediaRecorder|toDataURL|toBlob|createImageBitmap/i);
});
