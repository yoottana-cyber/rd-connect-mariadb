'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/rd-care-faceapi-camera.js'),'utf8');
const code=source.slice(source.indexOf('const PRESETS='),source.indexOf('async function model(){'));
const {project,mergeRects}=vm.runInNewContext(code+'\n({project,mergeRects})');
test('mirrored and letterboxed projection',()=>{
 const b={x:.1,y:.2,w:.2,h:.3};
 assert.ok(Math.abs(project(b,800,400,800,400,true,false).x-560)<.001);
 assert.equal(project(b,400,400,800,400,false,true).y,140);
});
test('rectangle smoothing and clearing',()=>{
 const b={x:.1,y:.2,w:.2,h:.3};
 const r=mergeRects(mergeRects([],[b],100),[{...b,x:.12}],200);
 assert.equal(r[0].current.x,.1);assert.equal(r[0].target.x,.12);
 assert.equal(mergeRects(r,[],300).length,0);
});
test('no descriptor or attendance routes',()=>{
 assert.match(source,/cancelAnimationFrame/);assert.match(source,/track\.stop\(\)/);
 assert.doesNotMatch(source,/withFaceDescriptors|faceRecognitionNet|\/api\/face-recognition|\/api\/attendance/);
});
