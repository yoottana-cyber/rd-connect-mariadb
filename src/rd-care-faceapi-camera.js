/* RD Care local position-only camera. No identity, image storage or attendance. */
(function(){
'use strict';
let cleanup=null,library=null,modelPromise=null;
const scriptBase=new URL('.',document.currentScript?.src||document.baseURI);
const assetBase=new URL('faceapi-assets/',scriptBase);
const readinessUrl=new URL('faceapi-ready.json',scriptBase);
function detail(e){return String(e?.message||e||'unknown').replace(/https?:\/\/[^\s]+/g,'[URL]').replace(/[\r\n\t]/g,' ').slice(0,180)}
async function inspectAssets(){
 const r=await fetch(readinessUrl,{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error('faceapi-ready.json HTTP '+r.status);
 const data=await r.json();
 if(data.ready!==true)throw Error('ไฟล์ไม่ครบหรือไม่ถูกต้อง: '+[...(data.missing||[]),...(data.invalid||[])].join(', '));
 return data;
}
function loadLibrary(){
 if(window.faceapi)return Promise.resolve();
 if(!library)library=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('face-api.js',assetBase).href;
  script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('faceapi_asset_missing'))};document.head.append(script);
 }).catch(e=>{library=null;throw e});
 return library;
}
function stop(){if(cleanup){const close=cleanup;cleanup=null;close()}}
function open({host}={}){stop();if(!host)return;host.classList.add('rd-faceapi-camera');host.innerHTML="<header><h1>RD Face Key</h1><p>ตรวจจับตำแหน่งใบหน้าเท่านั้น ไม่ระบุตัวบุคคล ไม่บันทึกภาพหรือเวลาเรียน</p></header><div data-rd-camera=\"stage\"><video data-rd-camera=\"video\" autoplay muted playsinline></video><canvas data-rd-camera=\"overlay\"></canvas><div data-rd-camera=\"hud\"><span data-rd-camera=\"count\">0 ใบหน้า</span> · <span data-rd-camera=\"fps\">0 FPS</span> · <span data-rd-camera=\"clock\"></span></div><div class=\"controls\"><button data-rd-camera=\"start\">เปิดกล้อง</button><button data-rd-camera=\"stop\" disabled>หยุดกล้อง</button><button data-rd-camera=\"full\">เต็มหน้าจอ</button></div></div><p role=\"status\" data-rd-camera=\"status\">พร้อมเริ่ม • กรุณาเปิดกล้องเมื่อได้รับอนุญาต</p>";cleanup=mount(host)}
function mount(host){

'use strict';
const $=id=>host.querySelector('[data-rd-camera="'+id+'"]'), video=$('video'),stage=$('stage'),canvas=$('overlay');
let stream=null,timer=null,generation=0,busy=false,backend='';
const status=t=>$('status').textContent=t;
function clear(){canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);$('count').textContent='0 ใบหน้า';$('fps').textContent='0 FPS'}
function stop(){
 generation++;clearTimeout(timer);timer=null;
 for(const track of stream?.getTracks()||[])track.stop();
 stream=null;video.srcObject=null;clear();
 $('start').disabled=false;$('stop').disabled=true;status('ปิดกล้องแล้ว');
}
async function model(){
 if(!modelPromise)modelPromise=(async()=>{
  await loadLibrary();
  const api=window.faceapi;
  if(!api?.tf||!api?.nets?.tinyFaceDetector||typeof api.detectAllFaces!=='function')throw Error('faceapi_library_invalid');
  const failures=[];
  for(const candidate of ['webgl','cpu']){
   try{
    if(await api.tf.setBackend(candidate)!==true)throw Error('backend_unavailable');
    await api.tf.ready();
    if(!api.nets.tinyFaceDetector.isLoaded)await api.nets.tinyFaceDetector.loadFromUri(assetBase.href.replace(/\/$/,''));
    // Warm up on a blank canvas, never upload or retain a camera frame.
    const blank=document.createElement('canvas');blank.width=160;blank.height=160;
    await api.detectAllFaces(blank,new api.TinyFaceDetectorOptions({inputSize:160,scoreThreshold:0.5}));
    return candidate;
   }catch(e){
    failures.push(candidate+': '+detail(e));
    try{if(api.nets.tinyFaceDetector.isLoaded)api.nets.tinyFaceDetector.dispose(false)}catch{}
   }
  }
  throw Error(failures.join(' | '));
 })().catch(e=>{modelPromise=null;throw e});
 return modelPromise;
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
 }catch(e){
  if(token===generation){stop();status('ตรวจจับไม่สำเร็จ [inference] '+detail(e))}
 }finally{busy=false}
 if(token===generation&&stream)timer=setTimeout(()=>scan(token),Math.max(20,250-(performance.now()-start)));
}
$('start').addEventListener('click',async()=>{
 if(stream)return;
 const token=++generation;$('start').disabled=true;$('stop').disabled=false;
 let phase='camera_permission';
 try{
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('ต้องเปิดผ่าน HTTPS และอนุญาตกล้อง');
  status('กำลังขออนุญาตกล้อง...');
  const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}}});
  if(token!==generation){incoming.getTracks().forEach(t=>t.stop());return}
  phase='video_play';stream=incoming;video.srcObject=stream;await video.play();
  if(token!==generation)return;
  phase='asset_check';status('กำลังตรวจไฟล์ FaceAPI บนเซิร์ฟเวอร์...');
  await inspectAssets();
  if(token!==generation)return;
  phase='model_init';status('กำลังโหลดโมเดล Tiny Face Detector...');
  backend=await model();
  if(token!==generation)return;
  status('กำลังตรวจจับตำแหน่งใบหน้าในอุปกรณ์ • '+backend.toUpperCase());scan(token);
 }catch(e){
  if(token===generation){
   stop();
   const hints={camera_permission:'เปิดกล้องไม่ได้ • ตรวจสิทธิ์กล้อง/HTTPS',video_play:'เปิดภาพวิดีโอไม่ได้',asset_check:'ไฟล์ FaceAPI บนโฮสต์ไม่พร้อม • ตรวจการอัปโหลด src/rd-care-faceapi-assets',model_init:'เริ่มโมเดลไม่ได้'};
   status(hints[phase]+' ['+phase+'] '+String(e?.name||'Error')+': '+detail(e));
  }
 }
});
$('stop').addEventListener('click',stop);
$('full').addEventListener('click',async()=>{
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(stage.classList.contains('expanded')){stage.classList.remove('expanded');return}
 try{if(stage.requestFullscreen){await stage.requestFullscreen();return}}catch{}
 stage.classList.add('expanded');
});
const onVisibility=()=>{if(document.hidden&&stream)stop()};
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',onVisibility);
function clock(){$('clock').textContent=new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})}
clock();const clockTimer=setInterval(clock,1000);
const probe=document.createElement('button');probe.type='button';probe.textContent='ตรวจไฟล์โมเดล';
host.querySelector('.controls').append(probe);
probe.addEventListener('click',async()=>{
 const token=generation;
 try{const result=await inspectAssets();if(token===generation)status('ไฟล์โมเดลครบ • FaceAPI '+result.version)}
 catch(e){if(token===generation)status('ตรวจไฟล์ไม่ผ่าน [asset_check] '+detail(e))}
});
const observer=new MutationObserver(()=>{if(!host.isConnected)close()});
observer.observe(document.body,{childList:true,subtree:true});
function close(){
 stop();clearInterval(clockTimer);observer.disconnect();
 window.removeEventListener('pagehide',stop);
 document.removeEventListener('visibilitychange',onVisibility);
 stage.classList.remove('expanded');
 if(document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{});
}
return close;

}
window.RDFacePilot=Object.freeze({open,stop});
})();
