'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const model=R.MODEL;
const env={RD_FACE_ENROLLMENT_ENABLED:'1',RD_FACE_RECOGNITION_ENABLED:'1',
 RD_FACE_ENROLLMENT_KEY:crypto.randomBytes(32).toString('hex')};
const hash='d'.repeat(64);
const vector=()=>Array.from({length:1024},(_,i)=>Math.sin(i*.07)*.035+i*.00001);
const diff=(v,amount)=>v.map(n=>n+amount);
const actor=id=>({id,role:'admin'});
function makeRow(id,v){
 const c=R.seal(v,String(id),hash,env);
 return {student_id:String(id),student_no:String(id),
  full_name:'นักเรียนจำลอง '+id,roll_no:id,classroom_label:'ม.3/8',
  source_sample_sha256:hash,descriptor_cipher:c.ciphertext,
  descriptor_nonce:c.nonce,descriptor_tag:c.tag};
}
function gallery(rows){
 const statements=[];
 return {statements,async execute(sql,args){
  statements.push({sql,args});
  if(sql.includes('COUNT(*) AS approved_photos'))
   return [[{approved_photos:0,incompatible_templates:0}]];
  return [rows];
 }};
}
const request=(...vs)=>({model_version:model,faces:vs.map(embedding=>({embedding}))});
test('multi-face uses one authenticated, read-only gallery query, returns independent names',async()=>{
 const v=vector(),v2=diff(v,.3);
 const db=gallery([makeRow(42,v),makeRow(43,v2)]);
 const r=await R.matchBatch(db,actor(902001),request(v,v2),env);
 assert.equal(r.ok,true);
 assert.equal(r.faces_processed,2);
 assert.equal(r.attendance_written,false);
 assert.equal(r.requires_staff_confirmation,false);
 assert.equal(r.matches.length,2);
 assert.deepEqual(r.matches.map(m=>m.candidate.id),[42,43]);
 assert.equal(db.statements.length,1);
 assert.match(db.statements[0].sql,/recognition_expires_on>=/);
 assert.match(db.statements[0].sql,/model_version=\?/);
 assert.doesNotMatch(db.statements[0].sql,/INSERT|UPDATE|DELETE/i);
 assert.equal(JSON.stringify(r).includes('embedding'),false);
});
test('duplicates are suppressed rather than labeling two people as one pupil',async()=>{
 const v=vector(),db=gallery([makeRow(42,v)]);
 const r=await R.matchBatch(db,actor(902002),request(v,diff(v,.001)),env);
 assert.deepEqual(r.matches.map(m=>m.outcome),['unknown','unknown']);
 assert.ok(r.matches.every(m=>m.candidate===null));
 assert.ok(r.matches.every(m=>m.reason==='duplicate_face_assignment'));
});
test('a low-confidence result returns no name even without a staff confirmation button',async()=>{
 const v=vector(),db=gallery([makeRow(42,v)]);
 const r=await R.matchBatch(db,actor(902003),request(diff(v,10)),env);
 assert.equal(r.matches[0].outcome,'unknown');
 assert.equal(r.matches[0].candidate,null);
 assert.equal(r.matches[0].reason,'below_threshold');
 assert.equal(r.attendance_written,false);
});
test('batch refuses over-capacity, forged identity and wrong descriptor before SQL',async()=>{
 for(const payload of [
  request(vector(),vector(),vector(),vector(),vector()),
  {...request(vector()),student_id:42},
  {model_version:model,faces:[{student_id:42,embedding:vector()}]},
  request(Array(128).fill(.1))
 ]){
  const db=gallery([]);
  await assert.rejects(()=>R.matchBatch(db,actor(902020),payload,env),
   error=>error.status===400);
  assert.equal(db.statements.length,0);
 }
 const db=gallery([]);
 await assert.rejects(()=>R.matchBatch(db,{id:902021,role:'teacher'},
  request(vector()),env),error=>error.status===403);
 assert.equal(db.statements.length,0);
});
test('live camera UI keeps enrollment search but removes only the obsolete manual-name button',()=>{
 const read=p=>fs.readFileSync(path.resolve(__dirname,'../src',p),'utf8');
 const pilot=read('rd-care-face-pilot.js');
 const client=read('rd-care-face-recognition-ui.js');
 const adapter=read('rd-care-face-pilot-adapter.cjs');
 const server=read('server.cjs');
 const bridge=read('legacy-compat-preview.js');
 const html=read('legacy-preview.cjs');
 const css=read('rd-care-face-pilot.css');
 assert.match(pilot,/querySelector\('\[data-face-verify\]'\)\?\.remove\(\)/);
 assert.match(pilot,/ค้นหานักเรียนเพื่อลงทะเบียน/);
 assert.match(client,/async function scanManyOnce\(token\)/);
 assert.match(client,/renderMulti\(faces,aligned,video\)/);
 assert.match(client,/state\.matchBatch\(\{/);
 assert.match(client,/getVectors\(video\)/);
 assert.match(client,/streak>=2/);
 assert.match(adapter,/matchBatch:body=>api\('\/api\/face-recognition\/match-batch'/);
 assert.match(server,/R\.matchBatch\(db,u/);
 assert.match(bridge,/face-recognition\/match-batch/);
 assert.match(css,/\.rd-face-ai-track\.is-recognized/);
 assert.match(html,/pilot_13_multiface_clock/);
 assert.match(html,/recognition_10_multiface_clock/);
 assert.doesNotMatch(client,/data-face-ai-confirm|window\.confirm\('เจ้าหน้าที่ตรวจสอบแล้ว/);
 assert.doesNotMatch(client,/\/api\/attendance\/|\/api\/late\/|localStorage\.setItem/);
});
