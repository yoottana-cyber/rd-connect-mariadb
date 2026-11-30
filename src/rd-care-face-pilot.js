/* RD Care Face Camera Pilot V3 — optional locally hosted face detection
 * Staff-only opt-in demonstration; no identity matching, embeddings, frame
 * uploads, persistent facial data, attendance writes, or automatic Push.
 * Actual FaceDetector support is browser-dependent; manual mode is explicit.
 */
(function(){
 'use strict';
 const rootApi=Object.freeze({open,stop});
 const MANUAL_LABEL_MS=4500; // No biometric recognition or persistent identity.
 let state=null;
 function el(tag,className,content){
  const item=document.createElement(tag);
  if(className)item.className=className;
  if(content!==undefined)item.textContent=content;
  return item;
 }
 function within(selector){return state?.host?.querySelector(selector)||null;}
 function show(message,kind='info'){
  const status=within('[data-face-status]');
  if(status){status.textContent=message;status.dataset.kind=kind}
 }
 function cameraActive(){return !!state?.stream?.getTracks().some(track=>track.readyState==='live')}
 function safeErrorText(value){
  return String(value??'ไม่ทราบสาเหตุ')
   .replace(/https?:\/\/[^\s'"<>]+/gi,'[URL ของระบบ]')
   .replace(/[A-Z]:\\[^\s'"<>]+/gi,'[ตำแหน่งไฟล์]')
   .replace(/[\r\n\t]+/g,' ')
   .slice(0,220);
 }
 function faceErrorCategory(error){
  const message=String(error?.message||error||'');
  if(/content.security.policy|csp|unsafe.eval|refused.to.compile/i.test(message))return 'CSP_BLOCK';
  if(/mime|module script/i.test(message))return 'MODULE_OR_MIME';
  if(/fetch|network|404|not.found|load.failed/i.test(message))return 'ASSET_REQUEST';
  if(/webassembly|wasm|compile|instantiate/i.test(message))return 'WASM_INIT';
  return 'INITIALIZATION';
 }
 function showFaceError(active,error,stage){
  const card=active?.host?.querySelector('[data-face-diagnostics]');
  const node=active?.host?.querySelector('[data-face-diagnostic-text]');
  const attempts=Array.isArray(error?.attempts)?error.attempts:[];
  const lines=[
   'ขั้นตอน: '+safeErrorText(stage||error?.stage||'unknown'),
   'ประเภท: '+faceErrorCategory(error?.cause||error),
   'ข้อผิดพลาด: '+safeErrorText(error?.cause?.message||error?.message||error)
  ];
  for(const attempt of attempts){
   lines.push(safeErrorText(attempt.loader)+' / '+
    safeErrorText(attempt.stage)+' / '+safeErrorText(attempt.name)+' : '+
    safeErrorText(attempt.message));
  }
  if(card&&node){card.hidden=false;node.textContent=lines.join('\n')}
  return faceErrorCategory(error?.cause||error);
 }
 function render(host){
  host.innerHTML=[
   '<header class="rd-face-pilot-head"><div>',
   '<p class="rd-face-pilot-kicker">RD CARE • CAMERA PILOT / ทดสอบเท่านั้น</p>',
   '<h2>ทดลองกล้องตรวจจับใบหน้า</h2>',
   '<p>ใช้กล้องตรวจจับตำแหน่งใบหน้าในเครื่อง และให้เจ้าหน้าที่ตรวจสอบนักเรียนด้วยตนเอง</p>',
   '</div><span class="rd-face-pilot-tag">ไม่บันทึกการมาเรียน</span></header>',
   '<div class="rd-face-pilot-alert" role="note">',
   '<strong>ข้อจำกัดของต้นแบบ:</strong> กล้องไม่ได้ระบุตัวนักเรียนอัตโนมัติ ',
   'ไม่มีการส่งภาพหรือข้อมูลใบหน้าเข้าเซิร์ฟเวอร์ ไม่สร้างข้อมูลชีวภาพ ',
   'และไม่เปลี่ยนสถานะเช็กชื่อ/มาสาย/Push การเลือกนักเรียนและยืนยันด้านล่างเป็นการจำลองเท่านั้น',
   '</div>',
   '<div class="rd-face-pilot-layout">',
   '<section class="rd-face-pilot-card" aria-label="กล้องทดลอง">',
   '<div class="rd-face-pilot-card-head"><h3>กล้องจุดสแกน</h3>',
   '<span class="rd-face-pilot-live" data-face-live>ปิดกล้อง</span></div>',
   '<div class="rd-face-pilot-stage">',
   '<video data-face-video autoplay muted playsinline aria-label="ภาพจากกล้องท้องถิ่น"></video>',
   '<canvas data-face-overlay aria-hidden="true"></canvas>',
   '<div class="rd-face-pilot-camera-caption" data-face-camera-caption hidden aria-live="polite"></div>',
   '<div class="rd-face-pilot-placeholder" data-face-placeholder>',
   '<span aria-hidden="true">◎</span><strong>ยังไม่เปิดกล้อง</strong>',
   '<small>กล้องจะเริ่มทำงานเมื่อเจ้าหน้าที่กดเปิดเท่านั้น</small></div>',
   '</div>',
   '<p class="rd-face-pilot-status" data-face-status role="status" aria-live="polite">พร้อมเริ่มทดลอง</p>',
   '<details class="rd-face-pilot-diagnostics" data-face-diagnostics hidden>',
   '<summary>รายละเอียดสำหรับแก้ไขระบบตรวจจับใบหน้า</summary>',
   '<pre data-face-diagnostic-text aria-label="รายละเอียดข้อผิดพลาด"></pre>',
   '<a target="_blank" rel="noopener noreferrer" href="./face-pilot-ready.json">ตรวจไฟล์โมเดลบนเซิร์ฟเวอร์</a>',
   '</details>',
   '<label class="rd-face-pilot-agree"><input type="checkbox" data-face-agree>',
   'ยืนยันว่าการสาธิตนี้ได้รับอนุญาต และจะไม่ใช้ผลทดสอบเป็นหลักฐานการมาเรียน</label>',
   '<div class="rd-face-pilot-controls">',
   '<button type="button" class="button" data-face-start>เปิดกล้อง</button>',
   '<button type="button" class="button secondary" data-face-stop disabled>หยุดกล้อง</button>',
   '</div>',
   '<p class="rd-face-pilot-hint">Safari/iPhone ใช้โมเดล MediaPipe ที่ติดตั้งใน RD Care; ภาพและการตรวจจับอยู่บนอุปกรณ์ ไม่ใช่ระบบระบุตัวนักเรียนอัตโนมัติ</p>',
   '</section>',
   '<section class="rd-face-pilot-card" aria-label="ตรวจสอบนักเรียนด้วยเจ้าหน้าที่">',
   '<div class="rd-face-pilot-card-head"><h3>ยืนยันข้อมูลด้วยเจ้าหน้าที่</h3>',
   '<span class="rd-face-pilot-manual">MANUAL</span></div>',
   '<label for="rdFacePilotSearch">ค้นหานักเรียนที่ได้รับอนุญาต</label>',
   '<input id="rdFacePilotSearch" type="search" data-face-search autocomplete="off"',
   ' placeholder="รหัสนักเรียนหรือชื่อ (อย่างน้อย 2 ตัวอักษร)">',
   '<p class="rd-face-pilot-hint" data-face-search-status>ค้นหาจากข้อมูลนักเรียนที่เปิดสิทธิ์ให้บุคลากรดูอยู่แล้ว</p>',
   '<div class="rd-face-pilot-results" data-face-results role="group" aria-label="รายชื่อนักเรียนที่ค้นพบ"></div>',
   '<div class="rd-face-pilot-selected" data-face-selected>',
   '<p>ยังไม่ได้เลือกนักเรียน</p></div>',
   '<button class="button rd-face-pilot-verify" type="button" data-face-verify disabled>',
   'ยืนยันและแสดงชื่อบนกล้อง (ทดลอง)</button>',
   '<p class="rd-face-pilot-hint">ป้ายชื่อในกล้องเป็นชื่อที่เจ้าหน้าที่เลือกและกดยืนยันเท่านั้น ไม่ใช่ AI ระบุตัวบุคคล ป้ายจะหายเมื่อใบหน้าหายไป มีมากกว่าหนึ่งคน หรือครบเวลา</p>',
   '</section></div>',
   '<section class="rd-face-pilot-card rd-face-pilot-session" aria-label="รายการทดสอบชั่วคราว">',
   '<div class="rd-face-pilot-card-head"><h3>ผลจำลองในหน้านี้</h3>',
   '<button type="button" class="button secondary" data-face-clear>ล้างรายการ</button></div>',
   '<p class="rd-face-pilot-hint">เก็บในหน่วยความจำของแท็บนี้เท่านั้น ปิดหน้าแล้วข้อมูลหาย ไม่ส่งไปฐานข้อมูล</p>',
   '<ol data-face-sessions class="rd-face-pilot-session-list"></ol></section>'
  ].join('');
 }
 function setButtons(){
  const start=within('[data-face-start]'),end=within('[data-face-stop]');
  if(start)start.disabled=cameraActive();
  if(end)end.disabled=!cameraActive();
  const live=within('[data-face-live]');
  if(live){live.textContent=cameraActive()?'กล้องเปิดอยู่':'ปิดกล้อง';live.dataset.running=cameraActive()?'1':'0'}
 }
 function clearFrame(){
  const canvas=within('[data-face-overlay]');
  if(canvas){canvas.width=canvas.clientWidth||1;canvas.height=canvas.clientHeight||1}
 }
 function cancelTimer(){if(state?.tick){clearTimeout(state.tick);state.tick=null}}
 function clearManualLabel(active){
  if(!active)return;
  active.confirmed=null;
  if(active.labelTimer){clearTimeout(active.labelTimer);active.labelTimer=null}
  const caption=active.host?.querySelector('[data-face-camera-caption]');
  if(caption){caption.replaceChildren();caption.hidden=true}
 }
 function showManualCaption(active,selected){
  const caption=active.host?.querySelector('[data-face-camera-caption]');
  if(!caption)return;
  caption.replaceChildren(
   el('strong','','เจ้าหน้าที่เลือก: '+selected.name),
   el('small','','ยังไม่ตรวจจับใบหน้า • ไม่ใช่ระบบระบุตัวบุคคล')
  );
  caption.hidden=false;
  active.labelTimer=setTimeout(()=>{
   if(state===active)clearManualLabel(active);
  },MANUAL_LABEL_MS);
 }
 function cameraStopped(reason){
  if(!state)return;
  cancelTimer();
  clearManualLabel(state);
  state.faceCount=0;state.lastFaceAt=0;state.lastFaces=[];
  for(const track of state.stream?.getTracks?.()||[])track.stop();
  // Dispose the WASM engine as soon as the camera stops. Do not leave video frames,
  // a WebGL context or a student name attached to another navigation session.
  try{state.detector?.close?.()}catch{}
  state.stream=null;state.detector=null;state.faceEngine=null;state.faceInitError=null;
  const video=within('[data-face-video]');
  if(video){video.pause();video.srcObject=null}
  const placeholder=within('[data-face-placeholder]');
  if(placeholder)placeholder.hidden=false;
  clearFrame();setButtons();
  if(reason)show(reason);
 }
 async function start(){
  const active=state;
  if(!active||cameraActive())return;
  if(!within('[data-face-agree]')?.checked){
   show('กรุณายืนยันการอนุญาตเพื่อทดลองก่อนเปิดกล้อง','warn');return;
  }
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
   show('กล้องต้องใช้ HTTPS และเบราว์เซอร์ที่รองรับการอนุญาตกล้อง','warn');return;
  }
  try{
   show('กำลังขออนุญาตกล้อง...');
   const stream=await navigator.mediaDevices.getUserMedia({
    audio:false,video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}}
   });
   if(state!==active||!active.host?.isConnected){
    stream.getTracks().forEach(track=>track.stop());return;
   }
   active.stream=stream;
   const video=within('[data-face-video]');
   video.srcObject=stream;
   try{await video.play()}catch(error){
    cameraStopped('เปิดภาพกล้องไม่สำเร็จ กรุณาตรวจสิทธิ์อุปกรณ์');
    return;
   }
   within('[data-face-placeholder]').hidden=true;
   active.detector=null;active.faceEngine=null;active.faceInitError=null;
   const diagnosticCard=within('[data-face-diagnostics]');
   if(diagnosticCard){diagnosticCard.hidden=true;diagnosticCard.open=false}
   if(typeof window.FaceDetector==='function'){
    try{
     active.detector=new window.FaceDetector({fastMode:true,maxDetectedFaces:3});
     active.faceEngine='native';
    }catch{active.detector=null}
   }
   // On iOS Safari, window.FaceDetector is normally absent. Use our own
   // version-pinned, same-origin MediaPipe bundle + BlazeFace WASM instead.
   if(!active.detector){
    show('กำลังเริ่มระบบตรวจจับใบหน้าบนอุปกรณ์…');
    let initStage='module_import';
    try{
     const local=await import('./face-pilot-mediapipe.mjs?rd_face=mp03');
     if(state!==active||!cameraActive()||document.hidden)return;
     initStage='wasm_resolver';
     const detector=await local.createDetector({onStage:phase=>{initStage=phase}});
     if(state!==active||!cameraActive()||document.hidden){
      detector.close();return;
     }
     active.detector=detector;active.faceEngine='mediapipe';
    }catch(error){
     if(state!==active||!cameraActive())return;
     active.detector=null;active.faceEngine=null;
     const category=showFaceError(active,error,initStage);
     let detail='ระบบเริ่มตรวจจับไม่ได้ ('+category+')';
     try{
      const probe=await import('./face-pilot-ready.mjs?rd_face=mp02');
      if(state!==active||!cameraActive())return;
      const ready=probe.default;
      if(!ready?.ready){
       const missing=Array.isArray(ready?.missing)?ready.missing:[];
       const invalid=Array.isArray(ready?.invalid)?ready.invalid:[];
       const list=[...missing,...invalid];
       detail=list.length?'ไฟล์โมเดลบนเซิร์ฟเวอร์ขาดหรือไม่ถูกต้อง: '+list.slice(0,4).join(', '):
        'ไฟล์โมเดลบนเซิร์ฟเวอร์ยังไม่พร้อม';
      }else{
       detail='ไฟล์โมเดลครบ แต่ Safari เริ่มระบบไม่ได้ ('+category+') • ดูรายละเอียดข้อผิดพลาดใต้กล้อง';
      }
     }catch{
      if(state!==active||!cameraActive())return;
      detail='ไม่สามารถตรวจความพร้อมของไฟล์โมเดลจากเซิร์ฟเวอร์';
     }
     active.faceInitError=detail;
    }
   }
   if(state!==active||!cameraActive()||document.hidden)return;
   show(active.detector?
    (active.faceEngine==='mediapipe'?
     'กล้องเปิดอยู่ • MediaPipe ตรวจจับตำแหน่งใบหน้าในเครื่อง (ไม่ระบุตัวบุคคล)':
     'กล้องเปิดอยู่ • ตรวจจับตำแหน่งใบหน้าในเครื่อง (ไม่ระบุตัวบุคคล)'):
    'กล้องเปิดอยู่ แต่ระบบตรวจจับใบหน้าไม่พร้อม • '+(active.faceInitError||
     'ให้ผู้ดูแลรัน npm.cmd run face:setup และอัปโหลด src/rd-care-face-assets ทั้งโฟลเดอร์'),
    active.detector?'ok':'warn');
   setButtons();
   stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
    if(state===active)cameraStopped('กล้องหยุดทำงานแล้ว');
   },{once:true}));
   if(active.detector)detect(active);
  }catch(error){
   if(state!==active)return;
   cameraStopped(error?.name==='NotAllowedError'?
    'ไม่ได้รับอนุญาตกล้อง กรุณาอนุญาตผ่านการตั้งค่าเบราว์เซอร์':
    'ไม่สามารถเปิดกล้องได้ กรุณาตรวจการเชื่อมต่อและการใช้งานกล้อง');
  }
 }
 function fitCanvasText(ctx,value,maxWidth){
  let str=String(value||'');
  if(ctx.measureText(str).width<=maxWidth)return str;
  while(str.length>1&&ctx.measureText(str+'…').width>maxWidth)str=str.slice(0,-1);
  return str+'…';
 }
 function drawBoxes(faces,video){
  const canvas=within('[data-face-overlay]');
  if(!canvas||!video.videoWidth||!video.videoHeight)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  canvas.width=Math.round(w);canvas.height=Math.round(h);
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
  const xoff=(w-video.videoWidth*scale)/2,yoff=(h-video.videoHeight*scale)/2;
  const active=state;
  // No face matching: display a name only after an explicit staff confirmation,
  // for a short window, and only while precisely one face is visible.
  if(active?.confirmed&&(faces.length!==1||
      active.confirmed.id!==active.selected?.id||
      Date.now()>active.confirmed.expiresAt)){
   clearManualLabel(active);
  }
  const confirmed=faces.length===1?active?.confirmed:null;
  for(const face of faces){
   const box=face.boundingBox;if(!box)continue;
   const rawX=w-(box.x*scale+xoff)-box.width*scale; // mirrored video
   const rawY=box.y*scale+yoff;
   const bw=box.width*scale,bh=box.height*scale;
   const x=Math.max(1,Math.min(w-1,rawX));
   const y=Math.max(1,Math.min(h-1,rawY));
   ctx.strokeStyle=confirmed?'#34e9a7':'#75cfff';
   ctx.lineWidth=3;ctx.strokeRect(rawX,rawY,bw,bh);
   const maxWidth=Math.max(80,w-16);
   const title=confirmed?'เจ้าหน้าที่ยืนยัน: '+confirmed.name:'พบใบหน้า · ไม่ทราบชื่อ';
   const hint=confirmed?'ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น':'ยังไม่ยืนยันตัวตน';
   ctx.font='bold 14px Sarabun, sans-serif';
   const width=Math.min(maxWidth,Math.max(170,
     Math.max(ctx.measureText(title).width,ctx.measureText(hint).width)+22));
   const lx=Math.max(8,Math.min(w-width-8,x));
   const ly=y>58?y-53:Math.min(h-51,y+bh+6);
   const top=Math.max(4,ly);
   if(top+49>h)continue;
   ctx.fillStyle=confirmed?'rgba(2,74,55,.94)':'rgba(20,36,61,.91)';
   ctx.fillRect(lx,top,width,47);
   ctx.fillStyle='#ffffff';
   ctx.font='bold 14px Sarabun, sans-serif';
   ctx.fillText(fitCanvasText(ctx,title,width-16),lx+8,top+19);
   ctx.font='12px Sarabun, sans-serif';
   ctx.fillStyle=confirmed?'#d4ffe9':'#deebfa';
   ctx.fillText(fitCanvasText(ctx,hint,width-16),lx+8,top+36);
  }
 }
 async function detect(active){
  if(state!==active||!cameraActive()||document.hidden)return;
  const video=within('[data-face-video]');
  if(!video||!video.videoWidth)return scheduleDetect(active);
  try{
   const faces=await active.detector.detect(video);
   if(state!==active||!cameraActive())return;
   active.faceCount=faces.length;active.lastFaceAt=Date.now();
   active.lastFaces=faces;
   if(faces.length!==1)clearManualLabel(active);
   drawBoxes(faces,video);
   if(faces.length>1)show('พบหลายใบหน้า • โปรดให้ยืนหน้ากล้องทีละคน (ยังไม่ได้ยืนยันตัวตน)','warn');
   else if(faces.length===1)show('พบตำแหน่งใบหน้า 1 คน • ต้องตรวจตัวตนด้วยเจ้าหน้าที่','ok');
   else show('เปิดกล้องแล้ว • ยังไม่พบใบหน้าในภาพ','info');
  }catch{
   if(state===active){
    try{active.detector?.close?.()}catch{}
    active.detector=null;active.faceEngine=null;
    active.faceCount=0;active.lastFaces=[];
    clearManualLabel(active);clearFrame();
    show('ระบบตรวจจับใบหน้าไม่พร้อม จึงไม่แสดงกรอบ • ยังคงใช้การตรวจด้วยเจ้าหน้าที่ได้','warn')
   }
  }
  if(active.detector)scheduleDetect(active);
 }
 function scheduleDetect(active){
  if(state===active&&cameraActive()&&!document.hidden)
   active.tick=setTimeout(()=>detect(active),active.faceEngine==='mediapipe'?360:850);
 }
 function stop(){
  const current=state;if(!current)return;
  cameraStopped('ปิดกล้องแล้ว');
  clearTimeout(current.searchTimer);
  current.requestId++;
  current.selected=null;
  current.history.length=0;
  document.removeEventListener('visibilitychange',current.visibility);
  window.removeEventListener('pagehide',current.pagehide);
  current.observer?.disconnect();
  state=null;
 }
 function listResults(items){
  const list=within('[data-face-results]');
  if(!list)return;
  list.replaceChildren();
  for(const row of items.slice(0,12)){
   if(!row||!Number.isSafeInteger(Number(row.id))||!row.full_name)continue;
   const button=el('button','rd-face-pilot-result');button.type='button';
   button.append(el('strong','',String(row.full_name)),
    el('small','',String(row.student_no||'')+' · '+String(row.classroom_label||'')));
   button.addEventListener('click',()=>selectStudent(row));
   list.appendChild(button);
  }
 }
 function selectStudent(row){
  if(!state)return;
  clearManualLabel(state);
  state.selected={id:Number(row.id),studentNo:String(row.student_no||''),
   name:String(row.full_name||''),room:String(row.classroom_label||'')};
  const panel=within('[data-face-selected]');panel.replaceChildren();
  const portrait=el('img','rd-face-pilot-portrait');
  portrait.alt='รูปนักเรียนที่เจ้าหน้าที่เลือก';
  portrait.src='./api/student-photos/'+state.selected.id+'/image';
  portrait.onerror=()=>portrait.remove();
  const info=el('div','rd-face-pilot-selected-info');
  info.append(el('strong','',state.selected.name),
   el('small','','รหัส '+state.selected.studentNo+' · '+state.selected.room));
  panel.append(portrait,info);
  within('[data-face-verify]').disabled=false;
 }
 function search(event){
  const active=state;if(!active)return;
  clearTimeout(active.searchTimer);active.requestId++;
  clearManualLabel(active);
  active.selected=null;
  const verify=within('[data-face-verify]');if(verify)verify.disabled=true;
  const selected=within('[data-face-selected]');if(selected)selected.replaceChildren(el('p','','ยังไม่ได้เลือกนักเรียน'));
  const list=within('[data-face-results]');if(list)list.replaceChildren();
  const q=event.target.value.trim();
  const label=within('[data-face-search-status]');
  if(q.length<2){label.textContent='กรุณาพิมพ์อย่างน้อย 2 ตัวอักษร';return}
  const seq=active.requestId;
  label.textContent='กำลังค้นหาจากข้อมูลที่ได้รับสิทธิ์...';
  active.searchTimer=setTimeout(async()=>{
   try{
    const result=await active.search(q);
    if(state!==active||seq!==active.requestId)return;
    const items=Array.isArray(result?.items)?result.items:[];
    listResults(items);
    label.textContent=items.length?'พบ '+Math.min(items.length,12)+' รายการ • เลือกและตรวจสอบด้วยเจ้าหน้าที่':'ไม่พบข้อมูลนักเรียนที่ตรงกับคำค้น';
   }catch(error){
    if(state!==active||seq!==active.requestId)return;
    label.textContent='ไม่สามารถค้นหาได้ กรุณาตรวจสิทธิ์บัญชีหรือการเชื่อมต่อ';
   }
  },320);
 }
 function verify(){
  if(!state?.selected)return;
  // Deliberately no POST, no persisted storage and no recognition-based identity.
  const current=state.selected;
  clearManualLabel(state);
  const singleFace=cameraActive()&&!!state.detector&&state.faceCount===1&&
   Date.now()-state.lastFaceAt<1800;
  if(singleFace){
   state.confirmed={id:current.id,name:current.name,
    expiresAt:Date.now()+MANUAL_LABEL_MS};
   const video=within('[data-face-video]');
   if(video)drawBoxes(state.lastFaces,video);
   show('ขึ้นชื่อที่เจ้าหน้าที่ยืนยันบนกรอบชั่วคราว • ไม่ใช่การรู้จำใบหน้าอัตโนมัติ','ok');
  }else if(cameraActive()&&!state.detector){
   showManualCaption(state,current);
   show('แสดงชื่อที่เจ้าหน้าที่เลือกในภาพกล้อง • เบราว์เซอร์นี้ยังตรวจจับใบหน้าไม่ได้','warn');
  }else{
   show('จำลองการยืนยันแล้ว แต่ยังไม่มีใบหน้าเดี่ยวที่ตรวจจับได้ จึงไม่แสดงชื่อบนกรอบ','warn');
  }
  const now=new Intl.DateTimeFormat('th-TH',{
   timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit'
  }).format(new Date());
  const entry=el('li','');
  entry.append(el('strong','',current.name),el('span','',
   current.studentNo+' · '+current.room+' · '+now+' · ทดลอง (ไม่ได้บันทึก)'));
  const list=within('[data-face-sessions]');
  list.prepend(entry);
  while(list.children.length>10)list.lastChild.remove();
  // The preview is intentionally not an attendance event or biometric match.
 }
 function open(options){
  stop();
  if(!options?.host||typeof options.search!=='function')return;
  const active={host:options.host,search:options.search,stream:null,detector:null,faceEngine:null,faceInitError:null,
   tick:null,searchTimer:null,labelTimer:null,requestId:0,selected:null,
   confirmed:null,faceCount:0,lastFaceAt:0,lastFaces:[],history:[],observer:null};
  state=active;
  render(active.host);
  active.visibility=()=>{
   if(document.hidden&&state===active)cameraStopped('หยุดกล้องเมื่อออกจากหน้าแอป');
  };
  document.addEventListener('visibilitychange',active.visibility);
  active.pagehide=()=>{if(state===active)stop()};
  window.addEventListener('pagehide',active.pagehide);
  const app=document.getElementById('app');
  if(app&&typeof MutationObserver==='function'){
   active.observer=new MutationObserver(()=>{
    if(state===active&&!active.host.isConnected)stop();
   });
   active.observer.observe(app,{childList:true});
  }
  within('[data-face-start]').addEventListener('click',start);
  within('[data-face-stop]').addEventListener('click',()=>cameraStopped('ปิดกล้องแล้ว'));
  within('[data-face-search]').addEventListener('input',search);
  within('[data-face-verify]').addEventListener('click',verify);
  within('[data-face-clear]').addEventListener('click',()=>{
   within('[data-face-sessions]').replaceChildren();
  });
 }
 window.RDFacePilot=rootApi;
})();
