'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../src/rd-care-face-pilot-adapter.cjs');
const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-faceapi-camera.js'),'utf8');
test('FaceAPI photo enrollment only when explicit enrollment is enabled',()=>{
 const source=[A.NAV,A.SHOW,A.CLEANUP,A.BOOT,A.ALLOWED_STAFF_TAB].join('\n');
 const off=A.patch('app.js',source,'admin',false,false,true);
 const on=A.patch('app.js',source,'admin',true,false,true);
 assert.doesNotMatch(off,/\/api\/face-enrollment/);
 assert.match(on,/\/api\/face-enrollment\/register/);
 assert.match(on,/\/api\/face-enrollment\/approve/);
 assert.match(on,/\/api\/face-enrollment\/revoke/);
 assert.doesNotMatch(on,/\/api\/face-recognition|registerReady/);
});
test('manual student selection and fresh single face for photo',()=>{
 assert.match(ui,/manualAck\?\.checked/);
 assert.match(ui,/hits\.length===1&&valid\.length===1/);
 assert.match(ui,/sampleAt/);
 assert.match(ui,/window\.RDFaceEnrollmentUI\.mount/);
 assert.doesNotMatch(ui,/withFaceDescriptors|faceRecognitionNet|\/api\/face-recognition/);
});
