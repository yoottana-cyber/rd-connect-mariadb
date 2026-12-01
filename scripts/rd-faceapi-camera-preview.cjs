'use strict';
// Standalone, local-only camera preview. No recognition, enrollment, DB or attendance.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const VERSION='1.7.15';
const ROOT=path.resolve(__dirname,'../node_modules/.rd-faceapi-preview-'+VERSION);
const BASE='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@'+VERSION+'/';
const assets={
 'face-api.js':['dist/face-api.js','application/javascript',100000,12000000],
 'tiny_face_detector_model-weights_manifest.json':['model/tiny_face_detector_model-weights_manifest.json','application/json',100,1000000],
 'tiny_face_detector_model.bin':['model/tiny_face_detector_model.bin','application/octet-stream',1000,5000000]
};
async function setup(root=ROOT){
 fs.mkdirSync(path.dirname(root),{recursive:true});
 if(fs.existsSync(root)){
  const checked=require('../src/rd-care-faceapi-readiness.cjs').inspect(root);
  if(checked.ready){console.log('Camera detection assets already ready: '+root);return}
  throw Error('Existing directory incomplete. Rename it before reinstall: '+root+' | '+[...checked.missing,...checked.invalid].join(', '));
 }
 const tmp=fs.mkdtempSync(root+'-');
 try{
  for(const [name,[remote,,min,max]] of Object.entries(assets)){
   const response=await fetch(BASE+remote,{redirect:'error',signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw Error(name+': HTTP '+response.status);
   let size=0;const chunks=[];
   for await(const chunk of response.body){
    size+=chunk.length;if(size>max)throw Error(name+': too large');
    chunks.push(Buffer.from(chunk));
   }
   if(size<min)throw Error(name+': incomplete');
   const data=Buffer.concat(chunks);
   if(name.endsWith('.json')){
    const groups=JSON.parse(data.toString('utf8'));
    const files=groups.flatMap(g=>g.paths);
    if(files.length!==1||files[0]!=='tiny_face_detector_model.bin')throw Error('Unexpected model manifest');
   }
   fs.writeFileSync(path.join(tmp,name),data);
  }
  if(fs.existsSync(root))throw Error('Asset directory already exists; remove it manually only if reinstalling.');
  fs.renameSync(tmp,root);
  console.log('Camera detection assets ready.');
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
const html='<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RD Care Camera Preview</title><link rel="stylesheet" href="/style.css"><script defer src="/face-api.js"></script><script defer src="/camera.js"></script></head><body><main><header><h1>RD Care • FaceAPI Camera</h1><p>ตรวจจับตำแหน่งใบหน้าเท่านั้น ไม่ระบุตัวบุคคล ไม่บันทึกภาพหรือเวลาเรียน</p></header><div id="stage"><video id="video" autoplay muted playsinline></video><canvas id="overlay"></canvas><div id="hud"><span id="count">0 ใบหน้า</span> · <span id="fps">0 FPS</span> · <span id="clock"></span></div><div class="controls"><button id="start">เปิดกล้อง</button><button id="stop" disabled>หยุดกล้อง</button><button id="full">เต็มหน้าจอ</button></div></div><p role="status" id="status">พร้อมเริ่ม</p></main></body></html>';
const css='*{box-sizing:border-box}body{margin:0;background:#101b26;color:#f0f6f8;font:16px system-ui,sans-serif}main{max-width:1050px;margin:auto;padding:16px}h1{font-size:clamp(20px,4vw,30px);margin:4px 0}header p{color:#c3d2db}#stage{position:relative;aspect-ratio:16/9;background:#050b10;border-radius:16px;overflow:hidden;isolation:isolate}video,canvas{position:absolute;width:100%;height:100%;inset:0}video{object-fit:cover;transform:scaleX(-1)}canvas{pointer-events:none}#hud{position:absolute;top:12px;left:12px;padding:8px;background:#102432e8;border-radius:8px}.controls{position:absolute;bottom:max(12px,env(safe-area-inset-bottom));left:12px;right:12px;display:flex;gap:8px;flex-wrap:wrap}button{background:#164d3c;color:white;border:1px solid #579b83;border-radius:8px;padding:10px 15px;min-height:44px;font:inherit}button:disabled{opacity:.45}#stage.expanded,#stage:fullscreen{position:fixed;inset:0;width:100%;height:100%;aspect-ratio:auto;border-radius:0;z-index:100}';
const js=String.raw`
'use strict';
const $=id=>document.getElementById(id), video=$('video'),stage=$('stage'),canvas=$('overlay');
let stream=null,timer=null,generation=0,ready=null,busy=false;
const status=t=>$('status').textContent=t;
function clear(){canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);$('count').textContent='0 ใบหน้า';$('fps').textContent='0 FPS'}
function stop(){
 generation++;clearTimeout(timer);timer=null;
 for(const track of stream?.getTracks()||[])track.stop();
 stream=null;video.srcObject=null;clear();
 $('start').disabled=false;$('stop').disabled=true;status('ปิดกล้องแล้ว');
}
async function model(){
 if(!ready)ready=(async()=>{
  if(!window.faceapi)throw Error('library_missing');
  await faceapi.tf.ready();
  await faceapi.nets.tinyFaceDetector.loadFromUri('/');
 })().catch(e=>{ready=null;throw e});
 return ready;
}
function draw(boxes){
 const w=stage.clientWidth,h=stage.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
 const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
 const xoff=(w-video.videoWidth*scale)/2,yoff=(h-video.videoHeight*scale)/2;
 ctx.strokeStyle='#42dfac';ctx.lineWidth=3;
 for(const hit of boxes){
  const b=hit.box;if(!b)continue;
  ctx.strokeRect(w-(b.x+b.width)*scale-xoff,b.y*scale+yoff,b.width*scale,b.height*scale);
 }
 $('count').textContent=boxes.length+' ใบหน้า';
}
async function scan(token){
 if(token!==generation||!stream)return;
 if(busy||!video.videoWidth||!video.videoHeight){timer=setTimeout(()=>scan(token),100);return}
 busy=true;const start=performance.now();
 try{
  const hits=await faceapi.detectAllFaces(video,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.5}));
  if(token!==generation||!stream)return;
  draw(hits);
  $('fps').textContent=(1000/Math.max(250,performance.now()-start)).toFixed(1)+' FPS (ประมาณ)';
 }catch{
  if(token===generation){stop();status('ตรวจจับไม่สำเร็จ กรุณาเปิดกล้องใหม่')}
 }finally{busy=false}
 if(token===generation&&stream)timer=setTimeout(()=>scan(token),Math.max(20,250-(performance.now()-start)));
}
$('start').addEventListener('click',async()=>{
 if(stream)return;
 const token=++generation;$('start').disabled=true;$('stop').disabled=false;
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('camera_unavailable');
  status('กำลังโหลดโมเดลและขออนุญาตกล้อง');
  const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}}});
  if(token!==generation){incoming.getTracks().forEach(t=>t.stop());return}
  stream=incoming;video.srcObject=stream;await video.play();await model();
  if(token!==generation)return;
  status('กำลังตรวจจับตำแหน่งใบหน้าในอุปกรณ์');scan(token);
 }catch{
  if(token===generation){stop();status('เปิดกล้องหรือโหลดโมเดลไม่ได้ ตรวจสิทธิ์กล้องและไฟล์ติดตั้ง')}
 }
});
$('stop').addEventListener('click',stop);
$('full').addEventListener('click',async()=>{
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(stage.classList.contains('expanded')){stage.classList.remove('expanded');return}
 try{if(stage.requestFullscreen){await stage.requestFullscreen();return}}catch{}
 stage.classList.add('expanded');
});
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
function clock(){$('clock').textContent=new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})}
clock();setInterval(clock,1000);
`;
function serve(){
 for(const name of Object.keys(assets))if(!fs.existsSync(path.join(ROOT,name)))throw Error('Run this script with --setup first.');
 const pages={'/':[html,'text/html; charset=utf-8'],'/style.css':[css,'text/css; charset=utf-8'],'/camera.js':[js,'application/javascript; charset=utf-8']};
 const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
  const route=req.url.split('?')[0];
  const page=Object.hasOwn(pages,route)?pages[route]:null;
  const name=route.slice(1);
  if(page){res.setHeader('Content-Type',page[1]);res.end(req.method==='HEAD'?undefined:page[0]);return}
  if(Object.hasOwn(assets,name)){
   res.setHeader('Content-Type',assets[name][1]);
   if(req.method==='HEAD')res.end();else fs.createReadStream(path.join(ROOT,name)).on('error',()=>res.destroy()).pipe(res);
   return;
  }
  res.writeHead(404).end();
 });
 server.listen(8765,'127.0.0.1',()=>console.log('Camera preview: http://127.0.0.1:8765'));
}
if(require.main===module){
 if(process.argv.includes('--setup')||process.argv.includes('--live-setup'))setup(process.argv.includes('--live-setup')?path.resolve(__dirname,'../src/rd-care-faceapi-assets'):ROOT).catch(e=>{console.error(e.message);process.exitCode=1});
 else try{serve()}catch(e){console.error(e.message);process.exitCode=1}
}
