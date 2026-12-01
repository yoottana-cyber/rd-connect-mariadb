'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ui=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');
const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.css'),'utf8');

function scanner(responses){
 const start=ui.indexOf('  async function scanOnce(token){');
 const end=ui.indexOf("  q('[data-face-ai-revoke]').addEventListener",start);
 assert.ok(start>=0&&end>start,'real scanner must be present');
 let camera=true;
 const state={
  active:true,token:1,timer:null,
  lastId:null,stable:0,isCameraActive:()=>camera,
  getCandidate:()=>({video:{videoWidth:640}}),
  match:async()=>responses.shift()
 };
 const changes=[];
 const messages=[];
 const hideCandidate=()=>{
  changes.push({type:'clear'});state.lastId=null;state.stable=0;
 };
 const showCandidate=(candidate,score)=>{
  changes.push({type:'show',candidate,score});
 };
 const message=msg=>messages.push(String(msg));
 const scan=new Function('state','instance','MODEL','getVector','message',
  'explainUnknown','hideCandidate','showCandidate','explainScanError','setTimeout',
  ui.slice(start,end)+'\nreturn scanOnce;')(
   state,state,'human-faceres-3.3.6-1024-v2',
   async()=>Array(1024).fill(0.001),message,
   ()=> 'ยังไม่ผ่านเกณฑ์',hideCandidate,showCandidate,
   ()=> 'กล้องไม่พร้อม',()=>777);
 return {state,scan,changes,messages,stopCamera:()=>{camera=false}};
}
const candidate={id:42,full_name:'ชื่อจำลอง',classroom_label:'ม.3/8',roll_no:3};

test('auto display after two consecutive qualified scans; no confirmation click',async()=>{
 const data={outcome:'candidate',candidate,similarity:0.91,threshold:0.78};
 const h=scanner([data,data]);
 await h.scan(1);
 assert.equal(h.changes.filter(x=>x.type==='show').length,0);
 await h.scan(1);
 assert.equal(h.changes.filter(x=>x.type==='show').length,1);
 assert.equal(h.changes.find(x=>x.type==='show').candidate.id,42);
 assert.match(h.messages.at(-1),/แสดงชื่อบนภาพกล้องอัตโนมัติ/);
 assert.doesNotMatch(ui,/data-face-ai-confirm|confirmCandidate|เจ้าหน้าที่ยืนยันว่าเป็นคนนี้/);
});

test('a low score cannot reveal a student name even if backend accidentally sends candidate',async()=>{
 const h=scanner([
  {outcome:'candidate',candidate,similarity:0.641,threshold:0.78},
  {outcome:'candidate',candidate,similarity:0.641,threshold:0.78}
 ]);
 await h.scan(1);await h.scan(1);
 assert.equal(h.changes.filter(x=>x.type==='show').length,0);
 assert.ok(h.changes.some(x=>x.type==='clear'));
});

test('unknown match immediately clears the previously displayed name',async()=>{
 const strong={outcome:'candidate',candidate,similarity:0.9,threshold:0.78};
 const h=scanner([strong,strong,{outcome:'unknown',reason:'below_threshold',candidate:null}]);
 await h.scan(1);await h.scan(1);
 assert.equal(h.changes.at(-1).type,'show');
 await h.scan(1);
 assert.equal(h.changes.at(-1).type,'clear');
 assert.equal(h.state.stable,0);
});

test('camera closing during an API request cannot display a stale name',async()=>{
 const strong={outcome:'candidate',candidate,similarity:0.9,threshold:0.78};
 const h=scanner([strong,strong]);
 await h.scan(1);h.stopCamera();await h.scan(1);
 assert.equal(h.changes.filter(x=>x.type==='show').length,0);
});

test('overlay has text-only content, clears on stop and never writes attendance',()=>{
 assert.match(ui,/cameraStage\?\.append\(overlay\)/);
 assert.match(ui,/text\(overlayName,name\)/);
 assert.match(ui,/text\(overlayMeta,schoolLine\)/);
 assert.match(ui,/overlay\.hidden=true/);
 assert.match(ui,/overlay\.hidden=false/);
 assert.match(ui,/function cameraStopped\(\)/);
 assert.match(ui,/window\.RDFaceRecognitionUI=Object\.freeze\(\{mount,stop,cameraStopped,MODEL/);
 assert.match(pilot,/window\.RDFaceRecognitionUI\?\.cameraStopped\?\.\(\)/);
 assert.match(css,/\.rd-face-ai-auto-overlay\[hidden\]/);
 assert.doesNotMatch(ui,/\/api\/attendance\/|\/api\/late\/|localStorage\.setItem|sessionStorage\.setItem/);
});
