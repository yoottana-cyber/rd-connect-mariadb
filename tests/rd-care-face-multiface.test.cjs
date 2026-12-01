'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_RECOGNITION_ENABLED:'1',
 RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const admin=id=>({id,role:'admin'});
const vector=step=>Array.from({length:1024},(_,i)=>Math.sin(i*0.11)*0.05+step);
const hash='a'.repeat(64);
const makeRow=(id,v)=>{
 const wrapped=R.seal(v,String(id),hash,env);
 return {student_id:String(id),source_sample_sha256:hash,
  descriptor_cipher:wrapped.ciphertext,descriptor_nonce:wrapped.nonce,
  descriptor_tag:wrapped.tag,student_no:String(id),
  full_name:'นักเรียนทดสอบ '+id,classroom_label:'ม.3/8',roll_no:id};
};
function fakeDb(rows){
 const statements=[];
 return {statements,async execute(sql,args){
  statements.push({sql,args});
  if(sql.includes('COUNT(*) AS approved_photos'))
   return [[{approved_photos:0,incompatible_templates:0}]];
  return [rows];
 }};
}
const batch=faces=>({model_version:R.MODEL,
 faces:faces.map(embedding=>({embedding}))});
test('one Admin batch recognizes three separate people without any check-in writes',async()=>{
 const a=vector(0),b=vector(0.30),c=vector(-0.30);
 const db=fakeDb([makeRow(1,a),makeRow(2,b),makeRow(3,c)]);
 const result=await R.matchBatch(db,admin(60001),batch([a,b,c]),env);
 assert.equal(result.ok,true);
 assert.equal(result.faces_processed,3);
 assert.equal(result.attendance_written,false);
 assert.equal(result.requires_staff_confirmation,false);
 assert.deepEqual(result.matches.map(x=>x.candidate?.id),[1,2,3]);
 for(const x of result.matches){
  assert.equal(x.outcome,'candidate');
  assert.ok(x.similarity>=x.threshold);
  assert.equal(x.requires_staff_confirmation,false);
  assert.equal(x.attendance_written,false);
 }
 assert.equal(db.statements.length,1,'one gallery read for the entire video frame');
 assert.match(db.statements[0].sql,/recognition_expires_on>=\?/);
 assert.match(db.statements[0].sql,/f.status='approved'/);
 assert.doesNotMatch(db.statements[0].sql,/\bINSERT\b|\bUPDATE\b|\bDELETE\b/i);
});
test('two faces cannot be assigned the SAME student name in one frame',async()=>{
 const a=vector(0),db=fakeDb([makeRow(11,a)]);
 const result=await R.matchBatch(db,admin(60002),batch([a,a]),env);
 assert.equal(result.matches.length,2);
 for(const item of result.matches){
  assert.equal(item.outcome,'unknown');
  assert.equal(item.reason,'duplicate_face_assignment');
  assert.equal(item.candidate,null);
 }
});
test('unrecognized pupils remain anonymous, even when others match in same frame',async()=>{
 const a=vector(0),unknown=vector(1.25);
 const result=await R.matchBatch(fakeDb([makeRow(31,a)]),admin(60003),
  batch([a,unknown]),env);
 assert.equal(result.matches[0].candidate?.id,31);
 assert.equal(result.matches[1].candidate,null);
 assert.equal(result.matches[1].reason,'below_threshold');
});
test('reject arbitrary IDs, overlarge batches and non-Admin scans before SQL',async()=>{
 const v=vector(0);
 for(const bad of [
  {model_version:R.MODEL,faces:[]},
  batch([v,v,v,v,v]),
  {...batch([v]),student_id:3},
  {model_version:R.MODEL,faces:[{embedding:v,person_id:3}]},
  {model_version:R.MODEL,faces:[{embedding:[1,2,3]}]}
 ]){
  const db=fakeDb([]);
  await assert.rejects(()=>R.matchBatch(db,admin(60004),bad,env),e=>e.status===400);
  assert.equal(db.statements.length,0);
 }
 const db=fakeDb([]);
 await assert.rejects(()=>R.matchBatch(db,{id:5,role:'teacher'},batch([v]),env),
  e=>e.status===403);
 assert.equal(db.statements.length,0);
});
test('frontend displays separate camera-space boxes and never grants identities by similarity alone',()=>{
 const front=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');
 const pilot=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.js'),'utf8');
 const css=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot.css'),'utf8');
 const adapter=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-pilot-adapter.cjs'),'utf8');
 const bridge=fs.readFileSync(path.resolve(__dirname,'../src/legacy-compat-preview.js'),'utf8');
 const server=fs.readFileSync(path.resolve(__dirname,'../src/server.cjs'),'utf8');
 assert.match(front,/maxDetected:4/);
 assert.match(front,/face\?\.boxRaw/);
 assert.match(front,/state\.matchBatch\(\{/);
 assert.match(front,/Number\.isFinite\(score\).*Number\.isFinite\(threshold\)/);
 assert.match(front,/score>=threshold/);
 assert.match(front,/streak>=2/);
 assert.match(front,/multiLayer\.replaceChildren/);
 assert.match(front,/function clearMulti\(\)/);
 assert.doesNotMatch(front,/data-face-ai-confirm|confirmCandidate/);
 assert.match(css,/\.rd-face-ai-track\.is-recognized/);
 assert.match(css,/\.rd-face-ai-multi-layer\[hidden\]/);
 assert.match(adapter,/matchBatch:body=>api\('\/api\/face-recognition\/match-batch'/);
 assert.match(bridge,/face-recognition\/match-batch/);
 assert.match(server,/R\.matchBatch\(db,u/);
 assert.match(pilot,/window\.RDFaceRecognitionUI\?\.cameraStopped\?\.\(\)/);
});
test('multi-face renderer never reveals a name until two matching spatially consistent scans',()=>{
 const front=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');
 const begin=front.indexOf('  function clearMulti(){');
 const end=front.indexOf('  function showCandidate(',begin);
 assert.ok(begin>0&&end>begin);
 const layer={hidden:true,children:[],replaceChildren(...nodes){this.children=nodes}};
 const result={hidden:true},name={},scoreText={};
 const selectors={'[data-face-ai-result]':result,'[data-face-ai-name]':name,
  '[data-face-ai-score]':scoreText};
 const document={createElement(type){
  return {type,className:'',style:{},textContent:'',children:[],
   append(...nodes){this.children.push(...nodes)}};
 }};
 const state={tracks:[],active:true,isCameraActive:()=>true};
 const video={videoWidth:1000,videoHeight:600};
 const functions=new Function('state','instance','multiLayer','cameraStage','document',
  'overlay','q','text',front.slice(begin,end)+'\nreturn {renderMulti,clearMulti};');
 const {renderMulti,clearMulti}=functions(
  state,state,layer,{clientWidth:1000,clientHeight:600},document,
  {hidden:true},key=>selectors[key],(node,value)=>{node.textContent=value});
 const face={box:[.10,.15,.15,.2],embedding:Array(1024).fill(.05)};
 const hit={outcome:'candidate',threshold:.78,similarity:.95,
  candidate:{id:44,full_name:'ชื่อจำลอง 44',classroom_label:'ม.3/8',roll_no:4}};
 assert.equal(renderMulti([face],[hit],video),0);
 assert.equal(result.hidden,true);
 assert.equal(renderMulti([face],[hit],video),1);
 assert.equal(result.hidden,false);
 assert.equal(layer.children.length,1);
 assert.match(layer.children[0].className,/is-recognized/);
 assert.match(name.textContent,/ชื่อจำลอง 44/);
 assert.equal(renderMulti([face],[{outcome:'unknown',reason:'below_threshold'}],video),0);
 assert.equal(result.hidden,true);
 clearMulti();
 assert.equal(layer.hidden,true);assert.equal(layer.children.length,0);
});
