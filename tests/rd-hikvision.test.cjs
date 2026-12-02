'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {reader,relay}=require('../src/rd-hikvision.cjs');
const jpeg=Buffer.from([255,216,0,1,255,217]);
const part=Buffer.concat([Buffer.from('--ffmpeg\r\nContent-type: image/jpeg\r\nContent-length: 6\r\n\r\n'),jpeg,Buffer.from('\r\n')]);
test('handles multipart boundaries across chunks',()=>{
 const received=[],parse=reader(frame=>received.push(frame));
 for(const byte of Buffer.concat([part,part]))parse(Buffer.from([byte]));
 assert.deepEqual(received,[jpeg,jpeg]);
 assert.throws(()=>reader(()=>{})(Buffer.from('Content-length: 2000000\r\n\r\n')));
});
test('one process per relay, no old frame after disconnect or repeated sequence',()=>{
 const proc=new EventEmitter();proc.stdout=new EventEmitter();
 let killed=false,starts=0;proc.kill=()=>{killed=true};
 const capture=relay(()=>{starts++;return proc});
 const env={RD_GATE_CAMERA_RTSP_URL:'rtsp://example.invalid/Streaming/Channels/101'};
 try{
  assert.deepEqual(capture.read(env,0),{waiting:true});
  proc.stdout.emit('data',part);
  const frame=capture.read(env,0);assert.equal(frame.jpeg,jpeg.toString('base64'));
  assert.deepEqual(capture.read(env,frame.sequence),{waiting:true});assert.equal(starts,1);
  proc.emit('exit');assert.throws(()=>capture.read(env,0),{code:'ip_camera_unavailable'});
  assert(killed);
 }finally{capture.close()}
});
