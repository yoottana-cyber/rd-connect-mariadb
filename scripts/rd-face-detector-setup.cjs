'use strict';
// One-time offline-deployment preparation. During actual school use every asset
// is served from this Node.js installation; browser never contacts a third party.
// Run: npm.cmd run face:setup  (Node >=22, HTTPS connection needed ONCE)
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const version='1.2.3';
const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@'+version+'/';
const specs=[
 ['vision_bundle.mjs',base+'vision_bundle.mjs',10000,7000000,null],
 ['vision_wasm_internal.js',base+'wasm/vision_wasm_internal.js',300000,1000000,
  '2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309'],
 ['vision_wasm_internal.wasm',base+'wasm/vision_wasm_internal.wasm',14000000,20000000,
  '225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf'],
 ['vision_wasm_module_internal.js',base+'wasm/vision_wasm_module_internal.js',300000,1000000,
  'd29996249490361715c769c6a49b43ad47e6ac9a28a8e8bce8d02b238e897851'],
 ['vision_wasm_module_internal.wasm',base+'wasm/vision_wasm_module_internal.wasm',14000000,20000000,
  'a269e84b12aefc93c9d6a4d62b01f41e5434a9fa941533bb8e75b1e3d1669e46'],
 ['blaze_face_short_range.tflite',
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  229746,229746,'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f']
];
const dest=path.resolve(__dirname,'../src/rd-care-face-assets');
const permitted=new Set(['cdn.jsdelivr.net','storage.googleapis.com']);
async function download(spec,root){
 const [name,url,min,max,expectedSha]=spec;
 const reply=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(90000)});
 const final=new URL(reply.url);
 if(!reply.ok||final.protocol!=='https:'||!permitted.has(final.hostname))
  throw Error(name+': secure asset unavailable ('+reply.status+')');
 const length=Number(reply.headers.get('content-length'));
 if(length&&length>max)throw Error(name+': exceeds size cap');
 const reader=reply.body?.getReader();if(!reader)throw Error(name+': empty download');
 const file=fs.openSync(path.join(root,name),'wx',0o644);
 const hash=crypto.createHash('sha256');let size=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>max)throw Error(name+': download too large');
   hash.update(value);fs.writeSync(file,value);
  }
 }finally{fs.closeSync(file);reader.releaseLock()}
 if(size<min||size>max)throw Error(name+': invalid size '+size);
 const actual=hash.digest('hex');
 if(expectedSha&&actual!==expectedSha)throw Error(name+': SHA-256 mismatch, refusing installation');
 const data=fs.readFileSync(path.join(root,name));
 if(name.endsWith('.wasm')&&!data.subarray(0,4).equals(Buffer.from([0,97,115,109])))
  throw Error(name+': not a WASM module');
 if(name.endsWith('.tflite')&&data.subarray(4,8).toString()!=='TFL3')
  throw Error(name+': not a TFLite model');
 if(name.endsWith('.mjs')&&!data.toString('utf8').includes('FaceDetector'))
  throw Error(name+': unexpected MediaPipe module');
 return {file:name,sha256:actual,bytes:size};
}
async function main(){
 const temp=fs.mkdtempSync(path.resolve(__dirname,'../src/.rd-face-assets-staging-'));
 let ready=false;
 try{
  const files=[];
  for(const spec of specs){
   process.stdout.write('Preparing offline Face Detector: '+spec[0]+' ... ');
   files.push(await download(spec,temp));process.stdout.write('OK\n');
  }
  fs.writeFileSync(path.join(temp,'manifest.json'),JSON.stringify({
   version,model:'BlazeFace Short Range FP16',files,created_at:new Date().toISOString()
  },null,2)+'\n');
  const backup=path.resolve(path.dirname(dest),'.rd-care-face-assets-previous');
  // Do not wipe a previous backup: accidental repeated runs are safer stopped.
  if(fs.existsSync(backup))throw Error('Please move previous backup before retry: '+backup);
  const prior=fs.existsSync(dest);
  if(prior)fs.renameSync(dest,backup);
  try{fs.renameSync(temp,dest);ready=true}
  catch(err){if(prior)fs.renameSync(backup,dest);throw err}
  if(prior)process.stdout.write('Previous detector files retained at '+backup+'\n');
  process.stdout.write('READY: '+dest+'\nCopy this ENTIRE folder to the matching server src/ folder.\n');
 }finally{if(!ready)fs.rmSync(temp,{recursive:true,force:true})}
}
if(require.main===module)main().catch(e=>{console.error('FACE_SETUP_FAILED: '+e.message);process.exitCode=1});
module.exports={specs,download,dest};
