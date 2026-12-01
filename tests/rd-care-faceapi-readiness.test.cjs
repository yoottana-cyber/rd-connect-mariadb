'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {inspect}=require('../src/rd-care-faceapi-readiness.cjs');
test('FaceAPI readiness distinguishes missing, invalid and present files',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rd-faceapi-'));
 try{
  assert.equal(inspect(dir).missing.length,3);
  fs.writeFileSync(path.join(dir,'face-api.js'),Buffer.alloc(100000));
  fs.writeFileSync(path.join(dir,'tiny_face_detector_model.bin'),Buffer.alloc(1000));
  const manifest=path.join(dir,'tiny_face_detector_model-weights_manifest.json');
  fs.writeFileSync(manifest,JSON.stringify([{paths:['wrong.bin'],weights:[]}])+' '.repeat(100));
  assert.deepEqual(inspect(dir).invalid,['tiny_face_detector_model-weights_manifest.json']);
  fs.writeFileSync(manifest,JSON.stringify([{paths:['tiny_face_detector_model.bin'],weights:[]}])+' '.repeat(100));
  assert.equal(inspect(dir).ready,true);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
