'use strict';
// Regression: Human HSE-FaceRes returns 1024 floats, NOT face-api.js 128 floats.
// Both enrollment and matching must use identical, versioned model dimensions.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../src/rd-care-face-recognition.cjs');
const recognition=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-recognition-ui.js'),'utf8');
const enrollment=fs.readFileSync(path.resolve(__dirname,'../src/rd-care-face-enrollment-ui.js'),'utf8');

function extractHarness(faces){
 const start=recognition.indexOf('  async function getVector(source){');
 const end=recognition.indexOf('  function explicitRecognitionConsent(){',start);
 assert.ok(start>=0&&end>start,'the client extractor is present');
 const state={inferenceBusy:false};
 const h={detect:async()=>({face:faces})};
 const fn=new Function('state','ensureEngine',recognition.slice(start,end)+'\nreturn getVector;');
 return fn(state,async()=>h);
}
const vector=()=>Array.from({length:1024},(_,i)=>0.01+i*0.00001);

test('FaceRes uses unique 1024D model version throughout server, client and registration',()=>{
 assert.equal(R.DIMS,1024);
 assert.equal(R.MODEL,'human-faceres-3.3.6-1024-v2');
 assert.ok(recognition.includes("const MODEL='"+R.MODEL+"'"));
 assert.ok(enrollment.includes("model_version:'"+R.MODEL+"',embedding"));
 assert.ok(enrollment.includes("ai.dimensions===1024"));
 const script=fs.readFileSync(path.resolve(__dirname,'../scripts/rd-face-recognition-setup.cjs'),'utf8');
 assert.match(script,/face_descriptor_dimensions:1024/);
});

test('fresh Human FaceRes output with 1024 floats is accepted for enrollment',async()=>{
 const v=vector();
 assert.deepEqual(await extractHarness([{embedding:v}])({}),v);
 assert.deepEqual(R.descriptor({model_version:R.MODEL,embedding:v}),v);
});

test('128D embeddings from incompatible old model are rejected instead of being silently matched',async()=>{
 await assert.rejects(()=>extractHarness([{embedding:vector().slice(0,128)}])({}),
  e=>e.message==='face_descriptor_dimension_mismatch');
 assert.throws(()=>R.descriptor({model_version:R.MODEL,embedding:vector().slice(0,128)}),
  e=>e.code==='face_descriptor_invalid');
 assert.throws(()=>R.descriptor({model_version:'human-faceres-3.3.6-v1',embedding:vector()}),
  e=>e.code==='face_descriptor_invalid');
});

test('missing, nonfinite and multiple faces fail without inventing a pupil identity',async()=>{
 await assert.rejects(()=>extractHarness([{embedding:undefined}])({}),
  e=>e.message==='face_descriptor_missing');
 await assert.rejects(()=>extractHarness([{embedding:vector().map((v,i)=>i===20?NaN:v)}])({}),
  e=>e.message==='face_descriptor_invalid_values');
 await assert.rejects(()=>extractHarness([{embedding:vector()},{embedding:vector()}])({}),
  e=>e.message==='face_count_not_one');
 await assert.rejects(()=>extractHarness([])({}),e=>e.message==='face_count_not_one');
});

test('sample failure guidance explains the error without logging biometric data',()=>{
 for(const code of ['face_descriptor_missing','face_descriptor_dimension_mismatch','face_descriptor_invalid_values']){
  assert.ok(enrollment.includes(code));
 }
 assert.match(enrollment,/FaceRes 1,024/);
 assert.doesNotMatch(enrollment,/console\.log\(embedding\)|localStorage\.setItem\(/);
});
