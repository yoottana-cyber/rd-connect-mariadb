'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const script=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.css'),'utf8');
const preview=fs.readFileSync(path.resolve(__dirname,'../src/legacy-preview.cjs'),'utf8');
function harness(){
 const start=script.indexOf(' function squared('),end=script.indexOf(' async function detect(active){',start);
 assert.ok(start>=0&&end>start);
 const events=[],ctx={font:'',strokeStyle:'',fillStyle:'',
  measureText:v=>({width:String(v).length*7}),
  strokeRect:(...a)=>events.push(['stroke',...a]),
  fillRect:(...a)=>events.push(['fill',...a]),
  fillText:v=>events.push(['text',v]),
  setTransform:(...a)=>events.push(['transform',...a]),
  clearRect:(...a)=>events.push(['clear',...a])};
 let allocations=0,w=0,h=0;
 const canvas={clientWidth:640,clientHeight:360,
  get width(){return w},set width(v){w=v;allocations++},
  get height(){return h},set height(v){h=v;allocations++},
  getContext:()=>ctx};
 const video={videoWidth:640,videoHeight:360};
 const state={smoothBoxes:[],previousFaceBox:null,lastFaceAt:0,
  selected:{id:11,name:'ผู้ทดสอบ',room:'ม.3/8',rollNo:7},
  confirmed:null,detector:{},reduceMotion:false,lastPaintAt:0,paintId:null};
 const face={boundingBox:{x:65,y:85,width:130,height:145}};
 let next=0,frame=null,cancelled=[];
 const DateFake={now:()=>2000};
 const fn=new Function('state','within','clearManualLabel','setFaceCounter',
  'Date','window','document','cameraActive','requestAnimationFrame','cancelAnimationFrame',
  ['BOX_STALE_MS','DRAW_INTERVAL_MS','BOX_EASING']
   .map(key=>{
    const found=script.match(new RegExp(' const '+key+'=([0-9.]+);'));
    assert.ok(found,'Missing '+key+' from browser pilot');
    return 'const '+key+'='+found[1]+';';
   }).join('\n')+
   script.slice(start,end)+'\nreturn {reconcileVisualBoxes,sameVisualFace,studentSchoolLine,drawBoxes,animateOverlay,startOverlayAnimation,stopOverlayAnimation};');
 const runtime=fn(state,selector=>selector==='[data-face-overlay]'?canvas:selector==='[data-face-video]'?video:null,
  ()=>{state.confirmed=null;events.push(['cleared'])},
  n=>events.push(['count',n]),DateFake,{devicePixelRatio:2},{hidden:false},
  ()=>true,cb=>{frame=cb;return ++next},id=>cancelled.push(id));
 return {runtime,state,face,video,canvas,events,get allocations(){return allocations},
  get frame(){return frame},cancelled};
}
test('video face rectangle moves gradually and has no identity metadata',()=>{
 const h=harness(),f=h.face;
 h.runtime.reconcileVisualBoxes(h.state,[f],h.video);
 h.runtime.reconcileVisualBoxes(h.state,[{boundingBox:{x:125,y:85,width:130,height:145}}],h.video);
 assert.equal(h.state.smoothBoxes[0].current.x,65);
 assert.equal(h.state.smoothBoxes[0].target.x,125);
 h.state.lastFaceAt=1990;
 h.runtime.animateOverlay(h.state,40);
 assert.ok(h.state.smoothBoxes[0].current.x>65&&h.state.smoothBoxes[0].current.x<125);
 assert.equal(h.state.smoothBoxes[0].name,undefined);
 assert.equal(h.state.smoothBoxes[0].embedding,undefined);
});
test('face missing, second face or new face position revokes confirmed name',()=>{
 const h=harness();
 h.runtime.reconcileVisualBoxes(h.state,[h.face],h.video);
 h.state.confirmed={id:11,name:'ผู้ทดสอบ',expiresAt:4000};
 h.runtime.reconcileVisualBoxes(h.state,[h.face],h.video);
 assert.equal(h.state.confirmed.id,11);
 h.runtime.reconcileVisualBoxes(h.state,[h.face,{boundingBox:{x:410,y:72,width:110,height:115}}],h.video);
 assert.equal(h.state.confirmed,null);
 h.runtime.reconcileVisualBoxes(h.state,[h.face],h.video);
 h.state.confirmed={id:11,name:'ผู้ทดสอบ',expiresAt:4000};
 h.runtime.reconcileVisualBoxes(h.state,[{boundingBox:{x:390,y:76,width:130,height:145}}],h.video);
 assert.equal(h.state.confirmed,null);
 h.state.confirmed={id:11,name:'ผู้ทดสอบ',expiresAt:4000};
 h.runtime.reconcileVisualBoxes(h.state,[],h.video);
 assert.equal(h.state.confirmed,null);
});
test('verified overlay shows actual classroom and roll on a retina-safe reusable canvas',()=>{
 const h=harness();
 h.state.confirmed={id:11,name:'ผู้ทดสอบ',room:'ม.3/8',rollNo:7,expiresAt:4000};
 h.runtime.drawBoxes([h.face],h.video);
 const texts=h.events.filter(x=>x[0]==='text').map(x=>x[1]);
 assert.ok(texts.includes('เจ้าหน้าที่ยืนยัน: ผู้ทดสอบ'));
 assert.ok(texts.includes('ชั้น ม.3/8 · เลขที่ 7'));
 assert.ok(texts.includes('ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น'));
 assert.equal(h.canvas.width,1280);assert.equal(h.canvas.height,720);
 const alloc=h.allocations;
 h.runtime.drawBoxes([h.face],h.video);
 assert.equal(h.allocations,alloc,'canvas buffer must not resize every frame');
 assert.ok(h.events.some(x=>x[0]==='clear'));
});
test('missing roll number is not guessed, and stale frames remove the name',()=>{
 const h=harness();
 assert.equal(h.runtime.studentSchoolLine({room:'ม.2/4'}),'ชั้น ม.2/4');
 assert.equal(h.runtime.studentSchoolLine({room:'ม.2/4',rollNo:0}),'ชั้น ม.2/4');
 h.runtime.reconcileVisualBoxes(h.state,[h.face],h.video);
 h.state.lastFaceAt=600;
 h.state.confirmed={id:11,name:'ผู้ทดสอบ',expiresAt:4000};
 h.runtime.startOverlayAnimation(h.state);
 assert.equal(typeof h.frame,'function');
 h.runtime.animateOverlay(h.state,60);
 assert.equal(h.state.confirmed,null);
 assert.equal(h.state.smoothBoxes.length,0);
 h.runtime.stopOverlayAnimation(h.state);
 assert.equal(h.state.paintId,null);
 assert.ok(h.cancelled.length>0);
});
test('staff selection carries actual school roster class and roll to preview',()=>{
 const beginning=script.indexOf(' function selectStudent(row){');
 const end=script.indexOf(' function search(event){',beginning);
 const schoolBegin=script.indexOf(' function studentSchoolLine(');
 const schoolEnd=script.indexOf(' function drawBoxes(',schoolBegin);
 assert.ok(beginning>=0&&end>beginning);
 const school=new Function(script.slice(schoolBegin,schoolEnd)+
  '\nreturn studentSchoolLine;')();
 const selectedPanel={items:[],replaceChildren(){this.items=[]},
  append(...nodes){this.items.push(...nodes)}};
 const verify={disabled:true};
 const el=(tag,cls,value)=>({tag,cls,value,children:[],append(...nodes){this.children.push(...nodes)}});
 const state={selected:null};
 const select=new Function('state','within','clearManualLabel','el','studentSchoolLine',
  script.slice(beginning,end)+'\nreturn selectStudent;')(
  state,selector=>selector==='[data-face-selected]'?selectedPanel:
   selector==='[data-face-verify]'?verify:null,
  ()=>{},el,school);
 select({id:42,student_no:'19460',full_name:'นักเรียนตัวอย่าง',
  classroom_label:'ม.3/8',roll_no:3});
 assert.equal(state.selected.name,'นักเรียนตัวอย่าง');
 assert.equal(state.selected.room,'ม.3/8');
 assert.equal(state.selected.rollNo,3);
 assert.equal(verify.disabled,false);
 const lines=selectedPanel.items.flatMap(item=>item.children||[]);
 assert.ok(lines.some(n=>n.value==='ชั้น ม.3/8 · เลขที่ 3'));
 select({id:43,student_no:'19461',full_name:'อีกคน',classroom_label:'ม.3/8',roll_no:null});
 assert.equal(state.selected.rollNo,null,'missing roll must not become number zero');
});
test('pilot remains mobile-responsive, read-only and version-pinned',()=>{
 assert.match(script,/roll_no/);
 assert.match(script,/requestAnimationFrame\(timestamp=>animateOverlay/);
 assert.match(script,/prefers-reduced-motion: reduce/);
 assert.match(script,/stopOverlayAnimation\(state\)/);
 assert.match(css,/\.rd-face-pilot-count\[data-faces="many"\]/);
 assert.match(css,/@media\(max-width:780px\)/);
 assert.match(preview,/face-pilot\.js\?rd_face=pilot_09_recognition_candidates/);
 assert.match(preview,/face-pilot\.css\?rd_face=pilot_09_recognition_candidates/);
 assert.doesNotMatch(script,/\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|MediaRecorder|toDataURL|toBlob|faceDescriptor|generateEmbedding|extractEmbedding/i);
});
