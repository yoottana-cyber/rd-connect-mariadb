'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const script=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.css'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');

function drawHarness(initial){
 const start=script.indexOf(' function squared(');
 const end=script.indexOf(' async function detect(active){',start);
 assert.ok(start>=0&&end>start,'face overlay helpers should exist');
 const events=[];
 const ctx={
  font:'',fillStyle:'',strokeStyle:'',lineWidth:0,
  measureText(value){return {width:String(value).length*7}},
  strokeRect(...values){events.push(['stroke',...values])},
  fillRect(...values){events.push(['fill',...values])},
  fillText(value){events.push(['text',value])}
 };
 const canvas={clientWidth:640,clientHeight:360,width:0,height:0,
  getContext(type){assert.equal(type,'2d');return ctx}};
 const get=selector=>selector==='[data-face-overlay]'?canvas:null;
 const state={
  confirmed:null,selected:{id:42,name:'นักเรียนทดลอง',room:'ม.3/8',rollNo:3},
  host:{querySelector(){return null}},...initial
 };
 let cleared=0;
 const clearManualLabel=()=>{cleared++;state.confirmed=null};
 const now={value:1000};
 const FakeDate={now:()=>now.value};
 const make=new Function('within','state','clearManualLabel','Date','window',
  script.slice(start,end)+'\nreturn drawBoxes;');
 const draw=make(get,state,clearManualLabel,FakeDate,{devicePixelRatio:1});
 const video={videoWidth:640,videoHeight:360};
 const face={boundingBox:{x:80,y:95,width:160,height:160}};
 return {draw,events,canvas,ctx,state,now,face,video,
  clearCount:()=>cleared};
}
test('one detected face shows name only after staff approval, as a visibly manual label',()=>{
 const h=drawHarness({confirmed:{id:42,name:'นักเรียนทดลอง',expiresAt:4000}});
 h.draw([h.face],h.video);
 const text=h.events.filter(x=>x[0]==='text').map(x=>x[1]);
 assert.ok(text.includes('เจ้าหน้าที่ยืนยัน: นักเรียนทดลอง'));
 assert.ok(text.includes('ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น'));
 assert.equal(h.events.filter(x=>x[0]==='stroke').length,1);
 assert.equal(h.clearCount(),0);
 // Mirrors box position like the video preview instead of drawing a shifted label.
 const stroke=h.events.find(x=>x[0]==='stroke');
 assert.equal(stroke[1],640-80-160);
});
test('unverified, multiple, missing and expired faces never inherit an earlier pupil name',()=>{
 const h=drawHarness({});
 h.draw([h.face],h.video);
 assert.doesNotMatch(h.events.filter(x=>x[0]==='text').join(' '),/นักเรียนทดลอง/);
 assert.match(h.events.filter(x=>x[0]==='text').join(' '),/ไม่ทราบชื่อ/);
 h.events.length=0;
 h.state.confirmed={id:42,name:'นักเรียนทดลอง',expiresAt:4000};
 h.draw([h.face,{boundingBox:{x:320,y:65,width:90,height:120}}],h.video);
 assert.equal(h.state.confirmed,null);
 assert.equal(h.clearCount(),1);
 assert.doesNotMatch(h.events.filter(x=>x[0]==='text').join(' '),/นักเรียนทดลอง/);
 h.state.confirmed={id:42,name:'นักเรียนทดลอง',expiresAt:4000};
 h.draw([],h.video);
 assert.equal(h.state.confirmed,null,'zero faces revoke the label');
 h.state.confirmed={id:42,name:'นักเรียนทดลอง',expiresAt:900};
 h.draw([h.face],h.video);
 assert.equal(h.state.confirmed,null,'expired approval is revoked');
 h.state.confirmed={id:42,name:'นักเรียนทดลอง',expiresAt:4000};
 h.state.selected={id:7,name:'คนอื่น'};
 h.draw([h.face],h.video);
 assert.equal(h.state.confirmed,null,'changing student cancels approval');
});
function verifyHarness({detector=true,camera=true,faceCount=1,faceAge=0,production=false}={}){
 const start=script.indexOf(' function verify(){'),end=script.indexOf(' function open(options){',start);
 assert.ok(start>=0&&end>start);
 const messages=[],draws=[],captions=[],entries=[];
 const state={
  selected:{id:42,studentNo:'STUDENT-DEMO',name:'นักเรียนทดลอง',room:'ม.3/8',rollNo:3},
  detector:detector?{}:null,faceCount,lastFaceAt:Date.now()-faceAge,
  lastFaces:[{boundingBox:{x:1,y:2,width:3,height:4}}],confirmed:null,productionEnrollment:production
 };
 function element(tag,cls,text){
  return {tag,cls,text,children:[],append(...items){this.children.push(...items)}};
 }
 const list={children:entries,prepend(item){entries.unshift(item)},
  get lastChild(){return entries[entries.length-1]},removeChild(item){
   const index=entries.indexOf(item);if(index>=0)entries.splice(index,1)
  }};
 const video={videoWidth:100,videoHeight:100};
 const within=selector=>selector==='[data-face-video]'?video:
  selector==='[data-face-sessions]'&&!production?list:null;
 const clearManualLabel=()=>{state.confirmed=null};
 const make=new Function('state','clearManualLabel','cameraActive','within',
  'drawBoxes','show','showManualCaption','MANUAL_LABEL_MS','el','Date','Intl','studentSchoolLine',
  script.slice(start,end)+'\nreturn verify;');
 const verify=make(state,clearManualLabel,()=>camera,within,
  (...args)=>draws.push(args),
  (...args)=>messages.push(args),
  (...args)=>captions.push(args),4500,element,Date,Intl,
  student=>[student.room,student.rollNo?'เลขที่ '+student.rollNo:''].filter(Boolean).join(' · '));
 return {state,verify,entries,messages,draws,captions};
}
test('manual confirm permits a short label only on a fresh single face; no POST',()=>{
 const h=verifyHarness();
 h.verify();
 assert.equal(h.state.confirmed?.id,42);
 assert.equal(h.state.confirmed?.rollNo,3);
 assert.equal(h.state.confirmed?.room,'ม.3/8');
 assert.ok(h.state.confirmed.expiresAt>Date.now());
 assert.equal(h.draws.length,1);
 assert.equal(h.entries.length,1);
 assert.ok(h.messages.some(x=>String(x[0]).includes('ไม่ใช่การรู้จำใบหน้าอัตโนมัติ')));
 assert.doesNotMatch(script,/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|MediaRecorder|toDataURL|toBlob|localStorage|sessionStorage|faceDescriptor|generateEmbedding/);
});
test('live registration shows only a staff-selected name, without simulated sessions or automatic recognition',()=>{
 const h=verifyHarness({production:true});
 assert.doesNotThrow(()=>h.verify());
 assert.equal(h.state.confirmed?.name,'นักเรียนทดลอง');
 assert.equal(h.entries.length,0,'no simulated attendance list in production registration');
 assert.ok(h.messages.some(x=>String(x[0]).includes('ไม่ใช่การรู้จำใบหน้าอัตโนมัติ')));
 const frame=drawHarness({productionEnrollment:true,
  confirmed:{id:42,name:'นักเรียนทดลอง',expiresAt:4000}});
 frame.draw([frame.face],frame.video);
 const labels=frame.events.filter(x=>x[0]==='text').map(x=>x[1]);
 assert.ok(labels.includes('เจ้าหน้าที่ยืนยัน: นักเรียนทดลอง'));
 assert.ok(labels.includes('เลือกโดยเจ้าหน้าที่ · ไม่ใช่การจำหน้าอัตโนมัติ'));
});
test('manual confirm without browser face detection never asserts a face identity',()=>{
 const unsupported=verifyHarness({detector:false});
 unsupported.verify();
 assert.equal(unsupported.state.confirmed,null);
 assert.equal(unsupported.draws.length,0);
 assert.equal(unsupported.captions.length,1);
 assert.ok(unsupported.messages.some(x=>String(x[0]).includes('ยังตรวจจับใบหน้าไม่ได้')));
 const many=verifyHarness({faceCount:2});
 many.verify();
 assert.equal(many.state.confirmed,null);
 assert.equal(many.draws.length,0);
 const stale=verifyHarness({faceAge:2500});
 stale.verify();
 assert.equal(stale.state.confirmed,null);
 const off=verifyHarness({camera:false});
 off.verify();
 assert.equal(off.state.confirmed,null);
});
test('camera overlay, removal, and current asset version are user-visible',()=>{
 assert.match(script,/MANUAL_LABEL_MS=4500/);
 assert.match(script,/if\(faces\.length!==1\)clearManualLabel\(active\)/);
 assert.match(script,/clearManualLabel\(state\)/);
 assert.match(script,/clearManualLabel\(active\)/);
 assert.match(script,/data-face-camera-caption/);
 assert.match(script,/ยืนยันและแสดงชื่อบนกล้อง \(ทดลอง\)/);
 assert.match(css,/\.rd-face-pilot-camera-caption\[hidden\]\{display:none!important\}/);
 assert.match(preview,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 assert.match(preview,/face-pilot\.css\?rd_face=pilot_09_recognition_candidates/);
 assert.equal((css.match(/{/g)||[]).length,(css.match(/}/g)||[]).length);
});
