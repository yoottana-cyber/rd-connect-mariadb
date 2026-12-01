'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=name=>fs.readFileSync(path.resolve(__dirname,'../src',name),'utf8');
const pilot=src('rd-care-face-pilot.js');
const recog=src('rd-care-face-recognition-ui.js');
const css=src('rd-care-face-pilot.css');

test('automatic recognition hides just the redundant MediaPipe box and manual caption',()=>{
 assert.match(recog,/cameraStage\?\.classList\.add\('rd-face-ai-recognizing'\)/);
 assert.match(recog,/cameraStage\?\.classList\.remove\('rd-face-ai-recognizing'\)/);
 assert.match(css,/\.rd-face-pilot-stage\.rd-face-ai-recognizing > canvas\[data-face-overlay\]/);
 assert.match(css,/\.rd-face-pilot-stage\.rd-face-ai-recognizing > \[data-face-camera-caption\]/);
 assert.match(css,/display:none!important/);
 assert.doesNotMatch(css,/\.rd-face-pilot-stage > canvas\[data-face-overlay\]\s*\{display:none/);
 assert.match(recog,/cameraStage\?\.append\(multiLayer\)/);
 assert.match(recog,/multiLayer\.hidden=!nodes\.length/);
});
test('legacy counter stays useful but does not ask staff to confirm identity during live AI',()=>{
 assert.match(pilot,/const aiRunning=!!active\.host\?\.querySelector\('\.rd-face-pilot-stage\.rd-face-ai-recognizing'\)/);
 assert.match(pilot,/if\(aiRunning\)/);
 assert.match(pilot,/ดูผลจับคู่จากกรอบ AI บนภาพกล้อง/);
 assert.match(pilot,/พร้อมลงทะเบียนใบหน้า/);
 assert.doesNotMatch(pilot,/show\('พบตำแหน่งใบหน้า 1 คน • ต้องตรวจตัวตนด้วยเจ้าหน้าที่'/);
 assert.doesNotMatch(pilot,/โปรดให้ยืนหน้ากล้องทีละคน \(ยังไม่ได้ยืนยันตัวตน\)/);
});
test('unknown face exposes only numeric score and no speculative student name',()=>{
 const a=recog.indexOf('  function renderMulti(faces,matches,video){');
 const b=recog.indexOf('  function showCandidate(',a);
 assert.ok(a>=0&&b>a);
 const dom=()=>({style:{},children:[],hidden:false,textContent:'',
  append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v}});
 const layer=dom(),overlay=dom(),name=dom(),score=dom(),status=dom();
 const state={active:true,tracks:[],isCameraActive:()=>true};
 const fn=new Function('instance','state','cameraStage','multiLayer',
  'document','overlay','q','text',recog.slice(a,b)+'\nreturn renderMulti;');
 const render=fn(state,state,{clientWidth:640,clientHeight:360},
  layer,{createElement:dom},overlay,(q)=>q.includes('face-ai-name')?name:
   q.includes('face-ai-score')?score:status,(el,v)=>{el.textContent=v});
 const frame={box:[0.2,0.2,0.3,0.4]},video={videoWidth:640,videoHeight:360};
 const low={outcome:'unknown',reason:'below_threshold',similarity:0.641,
  threshold:0.78,candidate:null};
 assert.equal(render([frame],[low],video),0);
 assert.match(layer.children[0].children[0].textContent,/0\.641 \/ 0\.780 ไม่ผ่าน/);
 assert.match(layer.children[0].className,/is-unknown/);
 assert.equal(name.textContent,'');
 assert.equal(render([],[],video),0);
 assert.equal(layer.hidden,true);
});
test('no automatic attendance or bypass of similarity threshold',()=>{
 assert.match(recog,/score>=threshold/);
 assert.match(recog,/streak>=2/);
 assert.doesNotMatch(recog,/\/api\/attendance\/|\/api\/late\/|localStorage\.setItem/);
});
