'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../src/rd-care-face-pilot-adapter.cjs');
const ui=fs.readFileSync(path.join(__dirname,'../src/rd-care-faceapi-camera.js'),'utf8');
test('camera only routes to existing authorized attendance navigation',()=>{
 const sample=[A.NAV,A.SHOW,A.CLEANUP,A.BOOT,A.ALLOWED_STAFF_TAB].join('\n');
 const result=A.patch('app.js',sample,'all',false,true,true);
 assert.match(result,/openDaily:\(\)=>safeRun\(\(\)=>showTab\('attendance'\)\)/);
 assert.match(result,/openLateQr:\(\)=>safeRun\(\(\)=>showTab\('lateGate'\)\)/);
 assert.match(result,/window\.RDFacePilot\?\.stop\?\.\(\)/);
 assert.doesNotMatch(result,/\/api\/face-recognition|\/api\/face-enrollment/);
 assert.match(result,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\)/);
});
test('camera with explicit photo enrollment preserves navigation and admin-only scope',()=>{
 const sample=[A.NAV,A.SHOW,A.CLEANUP,A.BOOT,A.ALLOWED_STAFF_TAB].join('\n');
 const result=A.patch('app.js',sample,'all',true,true,true);
 assert.match(result,/openDaily:\(\)=>safeRun\(\(\)=>showTab\('attendance'\)\)/);
 assert.match(result,/openLateQr:\(\)=>safeRun\(\(\)=>showTab\('lateGate'\)\)/);
 assert.match(result,/window\.RDFacePilot\?\.stop\?\.\(\)/);
 assert.match(result,/if\(tab==='facePilot'\)return \(state\.user\?\.role==='admin'\)/);
 for(const route of ['status','register','preview','approve','revoke']){
  assert.ok(result.includes('/api/face-enrollment/'+route),route);
 }
 assert.doesNotMatch(result,/\/api\/face-recognition|registerReady/);
});
test('readiness is separate from camera permission and attendance writes',()=>{
 assert.match(ui,/refreshReadiness\(\);/);
 assert.match(ui,/openDaily,openLateQr/);
 assert.doesNotMatch(ui,/withFaceDescriptors|faceRecognitionNet|\/api\/attendance|\/api\/face-recognition/);
});
