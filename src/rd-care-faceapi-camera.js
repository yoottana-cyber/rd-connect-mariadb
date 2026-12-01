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

const PRESETS={fast:{size:224,ms:170},balanced:{size:320,ms:250},detail:{size:416,ms:350}};
let inferenceBusy=false;
function project(b,w,h,vw,vh,mirror,contain){
 const s=contain?Math.min(w/vw,h/vh):Math.max(w/vw,h/vh);
 return {x:(w-vw*s)/2+(mirror?1-b.x-b.w:b.x)*vw*s,y:(h-vh*s)/2+b.y*vh*s,w:b.w*vw*s,h:b.h*vh*s};
}
// Short-lived screen rectangles only; no identity or persistent tracking.
function mergeRects(previous,next,now){
 const pool=previous.slice();
 return next.map(target=>{
  let best=-1,dist=.12;
  for(let i=0;i<pool.length;i++){
   const q=pool[i].target,d=Math.hypot(q.x+q.w/2-target.x-target.w/2,q.y+q.h/2-target.y-target.h/2);
   if(d<dist){best=i;dist=d}
  }
  const prior=best<0?null:pool.splice(best,1)[0];
  return {current:prior?{...prior.current}:{...target},target:{...target},at:now};
 });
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

const icons={
 camera:'<path d="M14 4h-4L8 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4z"/><circle cx="12" cy="13" r="3"/>',
 stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
 switch:'<path d="M4 7h15l-4-4m4 4-4 4M20 17H5l4 4m-4-4 4-4"/>',
 full:'<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/>',
 exit:'<path d="M8 3v3a2 2 0 0 1-2 2H3m13-5v3a2 2 0 0 0 2 2h3m0 8h-3a2 2 0 0 0-2 2v3M3 16h3a2 2 0 0 1 2 2v3"/>',
 check:'<path d="m9 12 2 2 4-4"/><circle cx="12" cy="12" r="9"/>'
};
function icon(name){return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>'}
function btn(id,name,label,disabled=false){return '<button type="button" data-rd-camera="'+id+'"'+(disabled?' disabled':'')+'>'+icon(name)+'<span>'+label+'</span></button>'}
function stop(){if(cleanup){const close=cleanup;cleanup=null;close()}}
function open({host,openDaily,openLateQr,search,enrollment}={}){
 stop();if(!host)return;
 host.classList.add('rd-faceapi-camera');
 host.innerHTML='<header class="rd-faceapi-header"><div><h1>RD Face Key</h1><p>ตรวจจับตำแหน่งใบหน้าในอุปกรณ์เท่านั้น • ไม่ระบุตัวบุคคล ไม่บันทึกภาพหรือเวลาเรียน</p></div><span class="rd-faceapi-engine">FaceAPI 1.7.15</span></header>'+
 '<div class="rd-faceapi-settings"><label>กล้อง<select data-rd-camera="facing"><option value="user">กล้องหน้า</option><option value="environment">กล้องหลัง</option></select></label>'+
 '<label>ความละเอียด<select data-rd-camera="resolution"><option value="640">640 × 360</option><option value="1280" selected>1280 × 720</option><option value="1920">1920 × 1080</option></select></label>'+
 '<label>โหมดตรวจจับ<select data-rd-camera="preset"><option value="fast">เร็ว</option><option value="balanced" selected>สมดุล</option><option value="detail">ละเอียด</option></select></label></div>'+
 '<div data-rd-camera="stage"><video data-rd-camera="video" autoplay muted playsinline aria-label="ภาพจากกล้อง"></video><canvas data-rd-camera="overlay" aria-hidden="true"></canvas>'+
 '<div data-rd-camera="hud"><span data-rd-camera="count">0 ใบหน้า</span><span data-rd-camera="fps">0 FPS</span><span data-rd-camera="clock"></span><span data-rd-camera="quality">กล้องปิด</span></div>'+
 '<div class="rd-faceapi-empty" data-rd-camera="empty">'+icon('camera')+'<strong>พร้อมเปิดกล้อง</strong><small>กรุณาตรวจสอบว่าผู้ที่อยู่ในพื้นที่ได้รับแจ้งก่อนเปิดกล้อง</small></div>'+
 '<div class="rd-faceapi-bottom"><p role="status" aria-live="polite" data-rd-camera="status">พร้อมเริ่ม</p><div class="controls">'+btn('start','camera','เปิดกล้อง')+btn('stop','stop','หยุดกล้อง',true)+btn('switch','switch','สลับกล้อง')+btn('full','full','เต็มหน้าจอ')+btn('probe','check','ตรวจไฟล์โมเดล')+'</div></div></div>'+
 '<p class="rd-faceapi-note">ความละเอียดเป็นค่าที่ร้องขอ อุปกรณ์อาจให้ค่าต่างกัน • FPS คืออัตราการตรวจจับ ไม่ใช่อัตราวิดีโอ</p>';
 cleanup=mount(host,{openDaily,openLateQr,search,enrollment});
}
function mount(host,{openDaily,openLateQr,search,enrollment}={}){
 const stage=host.querySelector('[data-rd-camera="stage"]');
 const $=id=>stage.querySelector('[data-rd-camera="'+id+'"]')||host.querySelector('[data-rd-camera="'+id+'"]');
 const video=$('video'),canvas=$('overlay'),ctx=canvas.getContext('2d');
 let stream=null,timer=null,raf=null,generation=0,starting=false,closed=false,backend='';
 let boxes=[],lastCompleted=0,fps=0,lastPaint=0,mirror=true,actualFacing='user';
 let sampleFaces=[],sampleAt=0,sampleSize=null,selected=null,searchSeq=0,searchTimer=null,manualAck=null,recordRoot=null;
 let captureMode=null,captureBar=null,ackHome=null;
 function captureMessage(text,kind){
  if(!captureMode)return;
  captureBar.querySelector('[data-capture-message]').textContent=text;
  if(kind==='ok'||(kind==='warn'&&!text.startsWith('ไม่สามารถเตรียมภาพ'))){
   stopCamera();exitCapture();recordRoot?.scrollIntoView({block:'start'});
  }
 }
 function prepareCapture({submit,student}){
  if(closed||captureMode||!selected||student?.id!==selected.id)return;
  captureMode={submit,studentId:student.id};manualAck.checked=false;clearSample();
  captureBar=document.createElement('div');captureBar.className='rd-faceapi-capture-bar';
  const name=document.createElement('strong');name.textContent='ถ่ายภาพ: '+selected.name;
  const message=document.createElement('p');message.dataset.captureMessage='';message.textContent='ให้มีใบหน้าเพียง 1 คน';
  const take=document.createElement('button');take.type='button';take.textContent='ถ่ายและบันทึก';take.disabled=true;take.dataset.captureTake='';
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='กลับ';
  const reopen=document.createElement('button');reopen.type='button';reopen.textContent='เปิดกล้องใหม่';
  const label=manualAck.closest('label');ackHome=document.createComment('rd-faceapi-ack');label.before(ackHome);
  captureBar.append(name,message,label,take,reopen,cancel);stage.append(captureBar);stage.classList.add('rd-faceapi-capture-mode');
  take.addEventListener('click',()=>{
   if(!captureMode||candidate().count!==1)return;
   take.disabled=true;captureBar.dataset.busy='1';captureMode.submit();updateCapture();
  });
  cancel.addEventListener('click',()=>{if(captureBar?.dataset.busy==='1')return;stopCamera();exitCapture();recordRoot?.scrollIntoView({block:'start'})});
  reopen.addEventListener('click',()=>{if(!stream&&!starting)startCamera()});
  enterFallback();if(!stream&&!starting)startCamera();updateCapture();
 }
 function exitCapture(){
  if(!captureMode)return;
  if(ackHome?.parentNode)ackHome.replaceWith(manualAck.closest('label'));
  captureBar?.remove();captureBar=null;captureMode=null;ackHome=null;
  stage.classList.remove('rd-faceapi-capture-mode');leaveFallback();fullLabel();
 }
 function updateCapture(){
  if(!captureBar)return;
  const saving=recordRoot.querySelector('[data-enroll-save]')?.disabled;
  if(captureBar.dataset.busy==='1'&&!saving)captureBar.dataset.busy='0';
  captureBar.querySelector('[data-capture-take]').disabled=candidate().count!==1||captureBar.dataset.busy==='1';
 }
 function clearSample(){sampleFaces=[];sampleAt=0;sampleSize=null}
 function candidate(){
  const live=!closed&&!starting&&!document.hidden&&stream?.getVideoTracks().some(t=>t.readyState==='live')&&!video.paused;
  const fresh=live&&manualAck?.checked&&sampleSize?.w===video.videoWidth&&sampleSize?.h===video.videoHeight&&Date.now()-sampleAt>=0&&Date.now()-sampleAt<=700;
  return {student:selected,video,faces:fresh?sampleFaces:[],count:fresh?sampleFaces.length:0,detectedAt:fresh?sampleAt:0};
 }
 function resetRecord(){
  window.RDFaceEnrollmentUI?.stop?.();
  if(!recordRoot)return;
  recordRoot.replaceChildren();
  if(!selected)return;
  window.RDFaceEnrollmentUI.mount({host:recordRoot,getCandidate:candidate,...enrollment,prepareCapture,onCaptureMessage:captureMessage});
 }
 function mountEnrollment(){
  if(typeof search!=='function'||!enrollment)return;
  const section=document.createElement('section');section.className='rd-faceapi-enrollment';
  section.innerHTML='<h2>ลงทะเบียนภาพใบหน้านักเรียน</h2><p>เลือกจากทะเบียนด้วยตนเอง ตรวจสอบตัวนักเรียนและเอกสารยินยอมก่อนบันทึกภาพเข้ารหัส ไม่สร้างรหัสจำหน้าและไม่เช็กชื่ออัตโนมัติ</p><label>ค้นหาด้วยชื่อหรือรหัสนักเรียน <input type="search" data-faceapi-search autocomplete="off" placeholder="พิมพ์อย่างน้อย 2 ตัวอักษร"></label><p role="status" data-faceapi-search-status>ยังไม่ได้เลือกนักเรียน</p><div data-faceapi-results class="rd-faceapi-results"></div><p data-faceapi-selected></p><label class="rd-faceapi-manual-check"><input type="checkbox" data-faceapi-manual-ack disabled> ตรวจสอบด้วยตนเองแล้วว่าคนหน้ากล้องตรงกับนักเรียนที่เลือก</label><div data-faceapi-record></div>';
  host.insertBefore(section,host.querySelector('.rd-faceapi-settings'));
  const q=id=>section.querySelector('[data-faceapi-'+id+']');
  manualAck=q('manual-ack');recordRoot=q('record');
  const input=q('search'),results=q('results'),label=q('search-status'),name=q('selected');
  if(typeof window.RDFaceEnrollmentUI?.mount!=='function'){
   label.textContent='ยังโหลดโมดูลลงทะเบียนไม่ได้ กรุณาอัปเดตไฟล์ face-enrollment.js';
   input.disabled=true;return;
  }
  function deselect(){
   selected=null;manualAck.checked=false;manualAck.disabled=true;name.textContent='';clearSample();resetRecord();
  }
  input.addEventListener('input',()=>{
   clearTimeout(searchTimer);const seq=++searchSeq;
   deselect();results.replaceChildren();
   const query=input.value.trim();
   if(query.length<2){label.textContent='พิมพ์อย่างน้อย 2 ตัวอักษร';return}
   label.textContent='กำลังค้นหาจากทะเบียน...';
   searchTimer=setTimeout(async()=>{
    try{
     const data=await search(query);
     if(closed||seq!==searchSeq)return;
     const items=(Array.isArray(data?.items)?data.items:[]).filter(row=>row&&Number.isSafeInteger(Number(row.id))&&Number(row.id)>0&&row.full_name).slice(0,12);
     label.textContent=items.length?'เลือกนักเรียนจากผลค้นหา':'ไม่พบข้อมูลนักเรียน';
     for(const row of items){
      const button=document.createElement('button');button.type='button';
      button.textContent=String(row.full_name)+' • '+String(row.classroom_label||'')+' • รหัส '+String(row.student_no||'')+(row.roll_no?' • เลขที่ '+String(row.roll_no):'');
      button.addEventListener('click',()=>{
       if(closed||seq!==searchSeq)return;
       ++searchSeq;results.replaceChildren();clearSample();
       selected={id:Number(row.id),name:String(row.full_name)};
       name.textContent='นักเรียนที่เลือก: '+button.textContent;
       manualAck.checked=false;manualAck.disabled=false;
       label.textContent='เลือกแล้ว • ตรวจตัวนักเรียนก่อนบันทึก';resetRecord();
      });
      results.append(button);
     }
    }catch(e){if(!closed&&seq===searchSeq)label.textContent='ค้นหาไม่ได้ กรุณาตรวจสิทธิ์และการเชื่อมต่อ'}
   },300);
  });
 }
 const status=t=>{$('status').textContent=t;if(captureBar&&captureBar.dataset.busy!=='1')captureBar.querySelector('[data-capture-message]').textContent=t};
 // These shortcuts open the existing authorized attendance pages. Camera
 // detections never create an attendance event or identify a student.
 const work=document.createElement('section');
 work.className='rd-faceapi-work';work.setAttribute('aria-label','งานเช็กชื่อ');
 work.innerHTML='<div><strong>งานเช็กชื่อของโรงเรียน</strong><p>ใช้รายชื่อนักเรียนหรือ QR เพื่อบันทึกการมาเรียนจริง กล้องนี้ไม่บันทึกการมาเรียน</p></div>';
 const actions=document.createElement('div');actions.className='rd-faceapi-work-actions';
 for(const [label,callback] of [['เช็กชื่อรายวัน',openDaily],['QR มาสาย',openLateQr]]){
  if(typeof callback!=='function')continue;
  const action=document.createElement('button');action.type='button';action.textContent=label;
  action.addEventListener('click',()=>{if(!closed&&host.isConnected)callback()});
  actions.append(action);
 }
 if(actions.childElementCount){work.append(actions);host.append(work)}
 const readiness=document.createElement('p');readiness.className='rd-faceapi-readiness';
 readiness.setAttribute('role','status');readiness.textContent='กำลังตรวจไฟล์โมเดล...';
 host.querySelector('.rd-faceapi-settings').before(readiness);
 let readinessSeq=0;
 async function refreshReadiness(){
  const request=++readinessSeq;
  readiness.dataset.state='checking';readiness.textContent='กำลังตรวจไฟล์โมเดล...';
  try{
   const result=await inspectAssets();
   if(closed||request!==readinessSeq)return;
   readiness.dataset.state='ready';readiness.textContent='โมเดลพร้อมใช้งาน • FaceAPI '+result.version;
  }catch(e){
   if(closed||request!==readinessSeq)return;
   readiness.dataset.state='error';readiness.textContent='โมเดลไม่พร้อม • '+detail(e);
  }
 }
 refreshReadiness();
 const preset=()=>PRESETS[$('preset').value]||PRESETS.balanced;
 function buttons(){
  $('start').disabled=starting||!!stream;
  $('stop').disabled=!starting&&!stream;
  for(const id of ['switch','facing','resolution'])$(id).disabled=starting;
 }
 function clear(){
  clearSample();if(manualAck)manualAck.checked=false;
  boxes=[];lastCompleted=0;fps=0;lastPaint=0;
  if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height)}
  $('count').textContent='0 ใบหน้า';$('fps').textContent='0 FPS';
 }
 function stopCamera(message='ปิดกล้องแล้ว'){
  generation++;starting=false;clearTimeout(timer);timer=null;
  if(raf!==null)cancelAnimationFrame(raf);raf=null;
  for(const track of stream?.getTracks()||[])track.stop();
  stream=null;video.srcObject=null;clear();
  $('quality').textContent='กล้องปิด';$('empty').hidden=false;buttons();status(message);updateCapture();
 }
 function expanded(){return document.fullscreenElement===stage||stage.classList.contains('expanded')}
 function paint(now){
  raf=null;if(closed||!stream)return;
  const w=video.clientWidth,h=video.clientHeight,vw=video.videoWidth,vh=video.videoHeight;
  if(w&&h&&vw&&vh&&ctx){
   const ratio=Math.min(window.devicePixelRatio||1,2),cw=Math.round(w*ratio),ch=Math.round(h*ratio);
   if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
   ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
   const ease=1-Math.exp(-Math.min(100,lastPaint?now-lastPaint:16)/85);lastPaint=now;
   boxes=boxes.filter(b=>now-b.at<=Math.max(700,preset().ms*3));
   if(!boxes.length)$('count').textContent='0 ใบหน้า';
   ctx.strokeStyle='#46e4b0';ctx.lineWidth=2.5;
   for(const b of boxes){
    for(const k of ['x','y','w','h'])b.current[k]+=(b.target[k]-b.current[k])*ease;
    const p=project(b.current,w,h,vw,vh,mirror,expanded());
    const l=Math.max(4,Math.min(22,p.w*.22,p.h*.22));
    ctx.beginPath();
    ctx.moveTo(p.x,p.y+l);ctx.lineTo(p.x,p.y);ctx.lineTo(p.x+l,p.y);
    ctx.moveTo(p.x+p.w-l,p.y);ctx.lineTo(p.x+p.w,p.y);ctx.lineTo(p.x+p.w,p.y+l);
    ctx.moveTo(p.x,p.y+p.h-l);ctx.lineTo(p.x,p.y+p.h);ctx.lineTo(p.x+l,p.y+p.h);
    ctx.moveTo(p.x+p.w-l,p.y+p.h);ctx.lineTo(p.x+p.w,p.y+p.h);ctx.lineTo(p.x+p.w,p.y+p.h-l);ctx.stroke();
   }
  }
  updateCapture();raf=requestAnimationFrame(paint);
 }
 async function scan(token){
  if(closed||token!==generation||!stream)return;
  if(inferenceBusy||!video.videoWidth||!video.videoHeight){timer=setTimeout(()=>scan(token),80);return}
  inferenceBusy=true;const start=performance.now(),p=preset(),vw=video.videoWidth,vh=video.videoHeight;
  try{
   const hits=await window.faceapi.detectAllFaces(video,new window.faceapi.TinyFaceDetectorOptions({inputSize:p.size,scoreThreshold:0.5}));
   if(closed||token!==generation||!stream)return;
   if(video.videoWidth!==vw||video.videoHeight!==vh){boxes=[];clearSample();return}
   const now=performance.now(),valid=[];
   for(const hit of hits){
    const b=hit.box;if(!b||![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<=0||b.height<=0)continue;
    valid.push({x:b.x/vw,y:b.y/vh,w:b.width/vw,h:b.height/vh});
   }
   if(enrollment&&selected&&hits.length===1&&valid.length===1&&performance.now()-start<=500){
    const b=hits[0].box;
    sampleFaces=[{boundingBox:{x:b.x,y:b.y,width:b.width,height:b.height}}];
    sampleAt=Date.now()-Math.ceil(performance.now()-start);sampleSize={w:vw,h:vh};
   }else{clearSample();if(manualAck&&hits.length!==1)manualAck.checked=false}
   boxes=mergeRects(boxes.filter(b=>now-b.at<1000),valid,now);
   $('count').textContent=valid.length+' ใบหน้า';
   if(lastCompleted){const rate=1000/Math.max(1,now-lastCompleted);fps=fps?fps*.7+rate*.3:rate;$('fps').textContent=fps.toFixed(1)+' FPS'}
   lastCompleted=now;
  }catch(e){if(token===generation&&!closed)stopCamera('ตรวจจับไม่สำเร็จ [inference] '+detail(e))}
  finally{
   inferenceBusy=false;
   if(!closed&&token===generation&&stream)timer=setTimeout(()=>scan(token),Math.max(20,preset().ms-(performance.now()-start)));
  }
 }
 async function startCamera(){
  if(closed||starting||stream)return;
  const token=++generation;starting=true;buttons();let phase='camera_permission';
  try{
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('ต้องเปิดผ่าน HTTPS และอนุญาตกล้อง');
   const requested=$('facing').value==='environment'?'environment':'user',width=Number($('resolution').value)||1280;
   status('กำลังขออนุญาตกล้อง...');
   const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:requested},width:{ideal:width},height:{ideal:Math.round(width*9/16)}}});
   if(closed||token!==generation||document.hidden){incoming.getTracks().forEach(t=>t.stop());if(!closed&&token===generation)stopCamera();return}
   phase='video_play';stream=incoming;
   const track=incoming.getVideoTracks()[0],settings=track?.getSettings?.()||{};
   actualFacing=settings.facingMode||requested;mirror=actualFacing!=='environment';
   video.classList.toggle('is-mirrored',mirror);video.srcObject=stream;
   track?.addEventListener?.('ended',()=>{if(token===generation&&!closed)stopCamera('กล้องถูกหยุดจากอุปกรณ์')},{once:true});
   await video.play();if(closed||token!==generation)return;
   $('empty').hidden=true;
   $('quality').textContent=(video.videoWidth||settings.width||0)+' × '+(video.videoHeight||settings.height||0)+(settings.facingMode?' • '+(settings.facingMode==='environment'?'กล้องหลัง':'กล้องหน้า'):' • ไม่ยืนยันด้านกล้อง');
   phase='asset_check';status('กำลังตรวจไฟล์ FaceAPI บนเซิร์ฟเวอร์...');
   await inspectAssets();if(closed||token!==generation)return;
   phase='model_init';status('กำลังโหลด Tiny Face Detector...');
   backend=await model();if(closed||token!==generation)return;
   starting=false;buttons();status('กำลังตรวจจับตำแหน่งใบหน้า • '+backend.toUpperCase());
   raf=requestAnimationFrame(paint);scan(token);
  }catch(e){
   if(!closed&&token===generation){
    const hints={camera_permission:'เปิดกล้องไม่ได้ • ตรวจสิทธิ์กล้อง/HTTPS',video_play:'เปิดภาพวิดีโอไม่ได้',asset_check:'ไฟล์ FaceAPI บนโฮสต์ไม่พร้อม',model_init:'เริ่มโมเดลไม่ได้'};
    stopCamera(hints[phase]+' ['+phase+'] '+String(e?.name||'Error')+': '+detail(e));
   }
  }
 }
 function restart(){if(stream||starting){stopCamera();startCamera()}}
 $('start').addEventListener('click',startCamera);$('stop').addEventListener('click',()=>stopCamera());
 $('switch').addEventListener('click',()=>{
  $('facing').value=(stream?actualFacing:$('facing').value)==='environment'?'user':'environment';
  if(stream)restart();else startCamera();
 });
 $('facing').addEventListener('change',restart);$('resolution').addEventListener('change',restart);
 $('preset').addEventListener('change',()=>{clearSample();boxes=[];lastCompleted=0;fps=0;$('fps').textContent='0 FPS'});
 $('probe').addEventListener('click',async()=>{
  refreshReadiness();
  if(expanded()){const token=generation;try{const result=await inspectAssets();if(!closed&&token===generation)status('ไฟล์โมเดลครบ • FaceAPI '+result.version)}catch(e){if(!closed&&token===generation)status('ตรวจไฟล์ไม่ผ่าน [asset_check] '+detail(e))}}
 });
 const placeholder=document.createComment('rd-faceapi-stage');
 let shell=null;
 function leaveFallback(){
  if(!shell)return;
  if(placeholder.parentNode)placeholder.replaceWith(stage);else stage.remove();
  shell.remove();shell=null;document.body.classList.remove('rd-faceapi-scroll-lock');stage.classList.remove('expanded');
 }
 function enterFallback(){
  if(shell||closed||!host.isConnected)return;
  stage.before(placeholder);shell=document.createElement('div');shell.className='rd-faceapi-camera rd-faceapi-full-shell';
  document.body.append(shell);shell.append(stage);stage.classList.add('expanded');document.body.classList.add('rd-faceapi-scroll-lock');fullLabel();
 }
 const fullButton=$('full');
 function fullLabel(){
  fullButton.setAttribute('aria-pressed',String(expanded()));
  fullButton.innerHTML=icon(expanded()?'exit':'full')+'<span>'+(expanded()?'ออกจากเต็มจอ':'เต็มหน้าจอ')+'</span>';
 }
 fullButton.addEventListener('click',async()=>{
  if(document.fullscreenElement===stage){try{await document.exitFullscreen()}catch{}fullLabel();return}
  if(shell){leaveFallback();fullLabel();return}
  try{if(stage.requestFullscreen){await stage.requestFullscreen();if(closed&&document.fullscreenElement===stage)await document.exitFullscreen();fullLabel();return}}catch{}
  if(closed||!host.isConnected)return;
  enterFallback();
 });
 const onFullscreen=()=>fullLabel();
 const onKey=e=>{if(e.key==='Escape'&&shell){if(captureMode){if(captureBar?.dataset.busy==='1')return;stopCamera();exitCapture()}else{leaveFallback();fullLabel();fullButton.focus()}}};
 const onVisibility=()=>{if(document.hidden&&(stream||starting))stopCamera('หยุดกล้องเมื่อออกจากหน้า')};
 const onPagehide=()=>stopCamera('หยุดกล้องเมื่อออกจากหน้า');
 document.addEventListener('fullscreenchange',onFullscreen);document.addEventListener('keydown',onKey);
 document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',onPagehide);
 function clock(){$('clock').textContent=new Date().toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok'})}
 clock();const clockTimer=setInterval(clock,1000);
 const observer=new MutationObserver(()=>{if(!host.isConnected)close()});
 observer.observe(document.body,{childList:true,subtree:true});
 function close(){
  if(closed)return;closed=true;stopCamera();clearInterval(clockTimer);observer.disconnect();
  exitCapture();clearTimeout(searchTimer);++searchSeq;selected=null;window.RDFaceEnrollmentUI?.stop?.();recordRoot?.replaceChildren();
  document.removeEventListener('fullscreenchange',onFullscreen);document.removeEventListener('keydown',onKey);
  document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',onPagehide);
  leaveFallback();if(document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{});
 }
 mountEnrollment();buttons();fullLabel();return close;
}
window.RDFacePilot=Object.freeze({open,stop});
})();
