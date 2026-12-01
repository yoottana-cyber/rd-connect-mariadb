/* RD Care local position-only camera. No identity, image storage or attendance. */
(function(){
'use strict';
let cleanup=null,library=null;
function loadLibrary(){
 if(window.faceapi)return Promise.resolve();
 if(!library)library=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('./faceapi-assets/face-api.js',document.baseURI).href;
  script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('faceapi_asset_missing'))};document.head.append(script);
 }).catch(e=>{library=null;throw e});
 return library;
}
function stop(){if(cleanup){const close=cleanup;cleanup=null;close()}}
function open({host}={}){stop();if(!host)return;host.classList.add('rd-faceapi-camera');host.innerHTML="<header><h1>RD Face Key</h1><p>ตรวจจับตำแหน่งใบหน้าเท่านั้น ไม่ระบุตัวบุคคล ไม่บันทึกภาพหรือเวลาเรียน</p></header><div data-rd-camera=\"stage\"><video data-rd-camera=\"video\" autoplay muted playsinline></video><canvas data-rd-camera=\"overlay\"></canvas><div data-rd-camera=\"hud\"><span data-rd-camera=\"count\">0 ใบหน้า</span> · <span data-rd-camera=\"fps\">0 FPS</span> · <span data-rd-camera=\"clock\"></span></div><div class=\"controls\"><button data-rd-camera=\"start\">เปิดกล้อง</button><button data-rd-camera=\"stop\" disabled>หยุดกล้อง</button><button data-rd-camera=\"full\">เต็มหน้าจอ</button></div></div><p role=\"status\" data-rd-camera=\"status\">พร้อมเริ่ม • กรุณาเปิดกล้องเมื่อได้รับอนุญาต</p>";cleanup=mount(host)}
function mount(host){

'use strict';
const $=id=>host.querySelector('[data-rd-camera="'+id+'"]'), video=$('video'),stage=$('stage'),canvas=$('overlay');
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
  await loadLibrary();
  if(!window.faceapi)throw Error('library_missing');
  await faceapi.tf.ready();
  await faceapi.nets.tinyFaceDetector.loadFromUri(new URL('./faceapi-assets/',document.baseURI).href.replace(/\/$/,''));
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
const onVisibility=()=>{if(document.hidden)stop()};
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',onVisibility);
function clock(){$('clock').textContent=new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})}
clock();const clockTimer=setInterval(clock,1000);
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
