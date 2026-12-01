/* RD Care Face Camera Pilot V3 — optional locally hosted face detection
 * Staff-only opt-in demonstration; no identity matching, embeddings, frame
 * uploads, persistent facial data, attendance writes, or automatic Push.
 * Actual FaceDetector support is browser-dependent; manual mode is explicit.
 */
(function(){
 'use strict';
 const rootApi=Object.freeze({open,stop});
 const MANUAL_LABEL_MS=4500; // No biometric recognition or persistent identity.
 const BOX_STALE_MS=1250;
 const DRAW_INTERVAL_MS=33; // ~30 FPS on mobile; detection may run less often.
 const BOX_EASING=0.31; // Interpolates rectangles, never identifies a person.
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
 function render(host,realEnrollment=false){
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
   '<div class="rd-face-pilot-camera-states">',
   '<span class="rd-face-pilot-count" data-face-counter>ยังไม่พบใบหน้า</span>',
   '<span class="rd-face-pilot-live" data-face-live>ปิดกล้อง</span></div></div>',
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
   '<p class="rd-face-pilot-hint">ป้ายบนกรอบแสดงชื่อ ชั้น และเลขที่จากทะเบียน เมื่อเจ้าหน้าที่ตรวจสอบและยืนยันแล้วเท่านั้น ไม่ใช่ AI ระบุตัวตน หากใบหน้าหาย มีหลายคน หรือกรอบเปลี่ยนกะทันหัน ป้ายจะถูกยกเลิก</p>',
   '</section></div>',
   '<section class="rd-face-pilot-card rd-face-pilot-session" aria-label="รายการทดสอบชั่วคราว">',
   '<div class="rd-face-pilot-card-head"><h3>ผลจำลองในหน้านี้</h3>',
   '<button type="button" class="button secondary" data-face-clear>ล้างรายการ</button></div>',
   '<p class="rd-face-pilot-hint">เก็บในหน่วยความจำของแท็บนี้เท่านั้น ปิดหน้าแล้วข้อมูลหาย ไม่ส่งไปฐานข้อมูล</p>',
   '<ol data-face-sessions class="rd-face-pilot-session-list"></ol></section>'
  ].join('');
  if(realEnrollment){
   // Real enrollment uses the same local face detector but has NO simulation UI.
   // The consent form is mounted separately and only for an Admin session.
   host.querySelector('.rd-face-pilot-kicker').textContent='RD CARE • ลงทะเบียนใบหน้า';
   host.querySelector('.rd-face-pilot-head h2').textContent='ลงทะเบียนใบหน้านักเรียน';
   host.querySelector('.rd-face-pilot-head p:not(.rd-face-pilot-kicker)').textContent=
    'ค้นหานักเรียน ตรวจสอบตัวตนด้วยเจ้าหน้าที่ แล้วถ่ายภาพเพื่อบันทึกข้อมูลใบหน้าอย่างปลอดภัย';
   host.querySelector('.rd-face-pilot-tag').textContent='บันทึกใบหน้าใน MariaDB';
   host.querySelector('.rd-face-pilot-alert').textContent=
    'ข้อมูลใบหน้าเป็นข้อมูลอ่อนไหวของนักเรียน ต้องมีหลักฐานความยินยอมที่ตรวจสอบได้ก่อนบันทึก กล้องตรวจจับตำแหน่งใบหน้าเท่านั้น ไม่รู้จำตัวตนหรือเช็กชื่ออัตโนมัติ';
   host.querySelector('[data-face-status]').textContent='พร้อมเลือกนักเรียนและเปิดกล้องเพื่อลงทะเบียน';
   const consent=host.querySelector('.rd-face-pilot-agree');
   if(consent?.lastChild)consent.lastChild.textContent=
    ' ยืนยันว่าได้รับอนุญาตให้เปิดกล้องสำหรับการลงทะเบียนใบหน้า';
   const studentCard=host.querySelector('[aria-label="ตรวจสอบนักเรียนด้วยเจ้าหน้าที่"]');
   if(studentCard){
    studentCard.querySelector('h3').textContent='เลือกนักเรียนที่ลงทะเบียน';
    studentCard.querySelector('.rd-face-pilot-manual').textContent='ตรวจสอบด้วยเจ้าหน้าที่';
    const hint=studentCard.querySelector('.rd-face-pilot-hint:last-child');
    if(hint)hint.textContent='เลือกให้ตรงกับทะเบียนและตรวจสอบตัวนักเรียนจริง ก่อนกดบันทึกภาพในแบบฟอร์มด้านล่าง';
   }
   // Keep a manual name overlay for authorized staff, never a biometric match.
   const manual=host.querySelector('[data-face-verify]');
   if(manual){manual.textContent='แสดงชื่อที่เจ้าหน้าที่เลือกบนกล้อง';manual.disabled=true}
   host.querySelector('.rd-face-pilot-session')?.remove();
  }
 }
 function setButtons(){
  const start=within('[data-face-start]'),end=within('[data-face-stop]');
  if(start)start.disabled=cameraActive();
  if(end)end.disabled=!cameraActive();
  const live=within('[data-face-live]');
  if(live){live.textContent=cameraActive()?'กล้องเปิดอยู่':'ปิดกล้อง';live.dataset.running=cameraActive()?'1':'0'}
 }
 function setFaceCounter(count){
  const el=within('[data-face-counter]');
  if(!el)return;
  el.textContent=count===1?'พบใบหน้า 1 คน':count>1?'พบใบหน้า '+count+' คน':'ยังไม่พบใบหน้า';
  el.dataset.faces=count>1?'many':count===1?'one':'none';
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
   el('small','',studentSchoolLine(selected)||'ชั้น/เลขที่ไม่ระบุ'),
   el('small','','ไม่พบกรอบใบหน้า • ไม่ใช่การรู้จำบุคคล')
  );
  caption.hidden=false;
  active.labelTimer=setTimeout(()=>{
   if(state===active)clearManualLabel(active);
  },MANUAL_LABEL_MS);
 }
 function cameraStopped(reason){
  if(!state)return;
  // Immediately clear any AI-suggested student name when camera stops.
  window.RDFaceRecognitionUI?.cameraStopped?.();
  cancelTimer();
  clearManualLabel(state);
  state.faceCount=0;state.lastFaceAt=0;state.lastFaces=[];
  stopOverlayAnimation(state);
  state.smoothBoxes=[];state.previousFaceBox=null;
  setFaceCounter(0);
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
        'ไฟล์โมเดลบนเซิร์ฟเวอร์ยังไม่พร้อม • ติดตั้งไฟล์โมเดลด้วย npm.cmd run face:setup แล้วอัปโหลด src/rd-care-face-assets';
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
   if(active.detector){
    active.reduceMotion=!!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    startOverlayAnimation(active);
    detect(active);
   }
  }catch(error){
   if(state!==active)return;
   cameraStopped(error?.name==='NotAllowedError'?
    'ไม่ได้รับอนุญาตกล้อง กรุณาอนุญาตผ่านการตั้งค่าเบราว์เซอร์':
    'ไม่สามารถเปิดกล้องได้ กรุณาตรวจการเชื่อมต่อและการใช้งานกล้อง');
  }
 }
 function squared(value){return value*value}
 function safeBox(face){
  const box=face?.boundingBox;
  if(!box)return null;
  const b={x:Number(box.x),y:Number(box.y),
   width:Number(box.width),height:Number(box.height)};
  if(!Object.values(b).every(Number.isFinite)||b.width<=0||b.height<=0)return null;
  return b;
 }
 function centered(box){return {x:box.x+box.width/2,y:box.y+box.height/2}}
 function faceDistance(a,b,w,h){
  const ca=centered(a),cb=centered(b);
  return Math.sqrt(squared((ca.x-cb.x)/Math.max(1,w))+
   squared((ca.y-cb.y)/Math.max(1,h)));
 }
 function sameVisualFace(a,b,w,h){
  if(!a||!b)return false;
  const areaA=a.width*a.height,areaB=b.width*b.height;
  const ratio=Math.max(areaA,areaB)/Math.max(1,Math.min(areaA,areaB));
  return faceDistance(a,b,w,h)<0.19&&ratio<2.1;
 }
 // Ephemeral rectangle continuity for smooth drawings ONLY. These tracks never
 // have student IDs, facial features, embeddings, names, or server persistence.
 function reconcileVisualBoxes(active,faces,video){
  const next=(Array.isArray(faces)?faces:[]).slice(0,5)
   .map(safeBox).filter(Boolean);
  const prev=active.smoothBoxes||[];
  const used=new Set(),updated=[];
  for(const box of next){
   let best=-1,score=Infinity;
   for(let i=0;i<prev.length;i++){
    if(used.has(i)||!sameVisualFace(prev[i].target,box,
        video.videoWidth,video.videoHeight))continue;
    const distance=faceDistance(prev[i].target,box,video.videoWidth,video.videoHeight);
    if(distance<score){best=i;score=distance}
   }
   if(best===-1){updated.push({current:{...box},target:{...box}});continue}
   used.add(best);
   updated.push({current:prev[best].current,target:{...box}});
  }
  // A selected name must not jump to another person when the visible face
  // suddenly changes. Revoke whenever a single-face track breaks continuity.
  if(active.confirmed&&(
    next.length!==1||prev.length!==1||used.size!==1||
    !sameVisualFace(active.previousFaceBox,next[0],video.videoWidth,video.videoHeight)
  ))clearManualLabel(active);
  active.previousFaceBox=next.length===1?{...next[0]}:null;
  active.smoothBoxes=updated;
  return updated;
 }
 function fitCanvasText(ctx,value,maxWidth){
  let str=String(value||'');
  if(ctx.measureText(str).width<=maxWidth)return str;
  while(str.length>1&&ctx.measureText(str+'…').width>maxWidth)str=str.slice(0,-1);
  return str+'…';
 }
 function studentSchoolLine(student){
  const room=String(student?.room||'').trim();
  const num=Number(student?.rollNo);
  const roll=Number.isSafeInteger(num)&&num>0&&num<=200?'เลขที่ '+num:'';
  return [room?'ชั้น '+room:'',roll].filter(Boolean).join(' · ');
 }
 function drawBoxes(faces,video){
  const canvas=within('[data-face-overlay]');
  if(!canvas||!video.videoWidth||!video.videoHeight)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const dpr=Math.min(2,Math.max(1,Number(window.devicePixelRatio)||1));
  const pixelW=Math.round(w*dpr),pixelH=Math.round(h*dpr);
  // Resizing canvas allocates a new backing buffer; don't resize 30 times/sec.
  if(canvas.width!==pixelW)canvas.width=pixelW;
  if(canvas.height!==pixelH)canvas.height=pixelH;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  if(typeof ctx.setTransform==='function')ctx.setTransform(dpr,0,0,dpr,0,0);
  if(typeof ctx.clearRect==='function')ctx.clearRect(0,0,w,h);
  const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
  const xoff=(w-video.videoWidth*scale)/2,yoff=(h-video.videoHeight*scale)/2;
  const active=state;
  // A name is ONLY a temporary label selected and confirmed by a staff member.
  if(active?.confirmed&&(faces.length!==1||
      active.confirmed.id!==active.selected?.id||
      Date.now()>active.confirmed.expiresAt)){
   clearManualLabel(active);
  }
  const confirmed=faces.length===1?active?.confirmed:null;
  for(const face of faces){
   const box=safeBox(face);if(!box)continue;
   const rawX=w-(box.x*scale+xoff)-box.width*scale; // mirrored preview
   const rawY=box.y*scale+yoff;
   const bw=box.width*scale,bh=box.height*scale;
   const x=Math.max(1,Math.min(w-1,rawX));
   const y=Math.max(1,Math.min(h-1,rawY));
   ctx.strokeStyle=confirmed?'#34e9a7':'#75cfff';
   ctx.lineWidth=3;ctx.strokeRect(rawX,rawY,bw,bh);
   const title=confirmed?'เจ้าหน้าที่ยืนยัน: '+confirmed.name:'พบใบหน้า · ไม่ทราบชื่อ';
   const school=confirmed?studentSchoolLine(confirmed):'';
   const hint=confirmed?(active?.productionEnrollment?
    'เลือกโดยเจ้าหน้าที่ · ไม่ใช่การจำหน้าอัตโนมัติ':'ตรวจด้วยเจ้าหน้าที่ · ทดลองเท่านั้น'):'ยังไม่ยืนยันตัวตน';
   const lines=[title,...(school?[school]:[]),hint];
   const lineHeight=confirmed&&school?63:47;
   const maxWidth=Math.max(80,w-16);
   ctx.font='bold 14px Sarabun, sans-serif';
   const width=Math.min(maxWidth,Math.max(170,
    Math.max(...lines.map(text=>ctx.measureText(text).width))+22));
   const lx=Math.max(8,Math.min(w-width-8,x));
   const ly=y>lineHeight+10?y-lineHeight-6:y+bh+6;
   const top=Math.max(4,Math.min(h-lineHeight-4,ly));
   if(h<lineHeight+8)continue;
   ctx.fillStyle=confirmed?'rgba(2,74,55,.94)':'rgba(20,36,61,.91)';
   ctx.fillRect(lx,top,width,lineHeight);
   ctx.fillStyle='#ffffff';
   ctx.font='bold 14px Sarabun, sans-serif';
   ctx.fillText(fitCanvasText(ctx,title,width-16),lx+8,top+18);
   ctx.font='12px Sarabun, sans-serif';
   if(school){
    ctx.fillStyle='#e5fff4';
    ctx.fillText(fitCanvasText(ctx,school,width-16),lx+8,top+37);
   }
   ctx.fillStyle=confirmed?'#d4ffe9':'#deebfa';
   ctx.font='11px Sarabun, sans-serif';
   ctx.fillText(fitCanvasText(ctx,hint,width-16),lx+8,top+(school?55:36));
  }
 }
 function stopOverlayAnimation(active){
  if(active?.paintId!=null&&typeof cancelAnimationFrame==='function')
   cancelAnimationFrame(active.paintId);
  if(active){active.paintId=null;active.lastPaintAt=0}
 }
 function animateOverlay(active,now){
  if(state!==active||!cameraActive()||!active.detector||document.hidden){
   stopOverlayAnimation(active);return;
  }
  if(now-active.lastPaintAt>=DRAW_INTERVAL_MS){
   active.lastPaintAt=now;
   const video=within('[data-face-video]');
   if(video?.videoWidth){
    if(active.lastFaceAt&&Date.now()-active.lastFaceAt>BOX_STALE_MS){
     active.smoothBoxes=[];active.lastFaces=[];active.faceCount=0;
     active.previousFaceBox=null;clearManualLabel(active);setFaceCounter(0);
    }
    const ease=active.reduceMotion?1:BOX_EASING;
    for(const track of active.smoothBoxes||[]){
     for(const key of ['x','y','width','height']){
      track.current[key]+=(track.target[key]-track.current[key])*ease;
     }
    }
    drawBoxes((active.smoothBoxes||[]).map(track=>({boundingBox:track.current})),video);
   }
  }
  active.paintId=requestAnimationFrame(timestamp=>animateOverlay(active,timestamp));
 }
 function startOverlayAnimation(active){
  stopOverlayAnimation(active);
  if(typeof requestAnimationFrame!=='function'||active.reduceMotion)return;
  active.paintId=requestAnimationFrame(timestamp=>animateOverlay(active,timestamp));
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
   reconcileVisualBoxes(active,faces,video);
   setFaceCounter(faces.length);
   if(faces.length!==1)clearManualLabel(active);
   if(active.reduceMotion||typeof requestAnimationFrame!=='function')
    drawBoxes(faces,video);
   const aiRunning=!!active.host?.querySelector('.rd-face-pilot-stage.rd-face-ai-recognizing');
   if(aiRunning){
    // MediaPipe only updates the live counter. The Human FaceRes layer is
    // responsible for names; never imply that staff must click to confirm.
    if(faces.length>1)show('พบใบหน้า '+faces.length+' คน • ดูผลจับคู่จากกรอบ AI บนภาพกล้อง','ok');
    else if(faces.length===1)show('พบใบหน้า 1 คน • กำลังตรวจชื่อด้วยระบบ AI','ok');
    else show('กล้องเปิดอยู่ • รอใบหน้าที่ได้รับอนุญาต','info');
   }else{
    if(faces.length>1)show('พบหลายใบหน้า • สำหรับลงทะเบียนต้องอยู่หน้ากล้องทีละคน','warn');
    else if(faces.length===1)show('พบตำแหน่งใบหน้า 1 คน • พร้อมลงทะเบียนใบหน้า','ok');
    else show('เปิดกล้องแล้ว • ยังไม่พบใบหน้าในภาพ','info');
   }
  }catch{
   if(state===active){
    try{active.detector?.close?.()}catch{}
    active.detector=null;active.faceEngine=null;
    active.faceCount=0;active.lastFaces=[];active.smoothBoxes=[];
    active.previousFaceBox=null;stopOverlayAnimation(active);
    clearManualLabel(active);setFaceCounter(0);clearFrame();
    show('ระบบตรวจจับใบหน้าไม่พร้อม จึงไม่แสดงกรอบ • ยังคงใช้การตรวจด้วยเจ้าหน้าที่ได้','warn')
   }
  }
  if(active.detector)scheduleDetect(active);
 }
 function scheduleDetect(active){
  if(state===active&&cameraActive()&&!document.hidden)
   active.tick=setTimeout(()=>detect(active),active.faceEngine==='mediapipe'?360:480);
 }
 function stop(){
  const current=state;if(!current)return;
  cameraStopped('ปิดกล้องแล้ว');
  window.RDFaceEnrollmentUI?.stop?.();
  window.RDFaceRecognitionUI?.stop?.();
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
   const roll=Number(row.roll_no);
   const number=Number.isSafeInteger(roll)&&roll>0&&roll<=200?' · เลขที่ '+roll:'';
   button.append(el('strong','',String(row.full_name)),
    el('small','',String(row.student_no||'')+' · '+String(row.classroom_label||'')+number));
   button.addEventListener('click',()=>selectStudent(row));
   list.appendChild(button);
  }
 }
 function selectStudent(row){
  if(!state)return;
  clearManualLabel(state);
  const number=Number(row.roll_no);
  state.selected={id:Number(row.id),studentNo:String(row.student_no||''),
   name:String(row.full_name||''),room:String(row.classroom_label||''),
   rollNo:Number.isSafeInteger(number)&&number>0&&number<=200?number:null};
  const panel=within('[data-face-selected]');panel.replaceChildren();
  const portrait=el('img','rd-face-pilot-portrait');
  portrait.alt='รูปนักเรียนที่เจ้าหน้าที่เลือก';
  portrait.src='./api/student-photos/'+state.selected.id+'/image';
  portrait.onerror=()=>portrait.remove();
  const info=el('div','rd-face-pilot-selected-info');
  info.append(el('strong','',state.selected.name),
   el('small','','รหัส '+state.selected.studentNo),
   el('small','',studentSchoolLine(state.selected)||'ชั้น/เลขที่ไม่ระบุ'));
  panel.append(portrait,info);
  const verify=within('[data-face-verify]');if(verify)verify.disabled=false;
  if(typeof window!=='undefined')window.RDFaceEnrollmentUI?.refresh?.();
 }
 function search(event){
  const active=state;if(!active)return;
  clearTimeout(active.searchTimer);active.requestId++;
  clearManualLabel(active);
  active.selected=null;
  window.RDFaceEnrollmentUI?.refresh?.();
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
   state.confirmed={id:current.id,name:current.name,room:current.room,
    rollNo:current.rollNo,expiresAt:Date.now()+MANUAL_LABEL_MS};
   const video=within('[data-face-video]');
   if(video)drawBoxes(state.lastFaces,video);
   show('แสดงชื่อที่เจ้าหน้าที่เลือกบนกรอบชั่วคราว • ไม่ใช่การรู้จำใบหน้าอัตโนมัติ','ok');
  }else if(cameraActive()&&!state.detector){
   showManualCaption(state,current);
   show('แสดงชื่อที่เจ้าหน้าที่เลือกในภาพกล้อง • เบราว์เซอร์นี้ยังตรวจจับใบหน้าไม่ได้','warn');
  }else{
   show('ยังตรวจไม่พบใบหน้าเดี่ยวที่เป็นปัจจุบัน จึงไม่แสดงชื่อบนกรอบ','warn');
  }
  const now=new Intl.DateTimeFormat('th-TH',{
   timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit'
  }).format(new Date());
  const entry=el('li','');
  entry.append(el('strong','',current.name),el('span','',
   current.studentNo+' · '+studentSchoolLine(current)+' · '+now+' · ทดลอง (ไม่ได้บันทึก)'));
  const list=within('[data-face-sessions]');
  if(list){
   list.prepend(entry);
   while(list.children.length>10)list.lastChild.remove();
  }
  // The preview is intentionally not an attendance event or biometric match.
 }
 function open(options){
  stop();
  if(!options?.host||typeof options.search!=='function')return;
  const active={host:options.host,search:options.search,productionEnrollment:!!options.enrollment,
   stream:null,detector:null,faceEngine:null,faceInitError:null,
   tick:null,searchTimer:null,labelTimer:null,requestId:0,selected:null,
   confirmed:null,faceCount:0,lastFaceAt:0,lastFaces:[],smoothBoxes:[],
   previousFaceBox:null,paintId:null,lastPaintAt:0,reduceMotion:false,
   history:[],observer:null};
  state=active;
  render(active.host,!!options.enrollment);
  if(options.recognition&&typeof options.recognition.matchBatch==='function'){
   // Recognition has its own real-name overlay. The old manual verify button
   // must not be presented as a second mandatory step to Admin operators.
   const card=active.host.querySelector('[aria-label="ตรวจสอบนักเรียนด้วยเจ้าหน้าที่"]');
   if(card){
    card.setAttribute('aria-label','ค้นหานักเรียนสำหรับลงทะเบียน');
    const heading=card.querySelector('h3');
    if(heading)heading.textContent='ค้นหานักเรียนเพื่อลงทะเบียน';
    const tag=card.querySelector('.rd-face-pilot-manual');
    if(tag)tag.textContent='ใช้เมื่อลงทะเบียนเท่านั้น';
    const hint=card.querySelector('.rd-face-pilot-hint:last-child');
    if(hint)hint.textContent='ไม่ต้องค้นหาหรือเลือกชื่อก่อนสแกน • ช่องนี้ใช้เลือกนักเรียนเพื่อลงทะเบียนใบหน้าใหม่เท่านั้น';
   }
   active.host.querySelector('[data-face-verify]')?.remove();
   const title=active.host.querySelector('.rd-face-pilot-head h2');
   if(title)title.textContent='สแกนใบหน้าและแสดงชื่ออัตโนมัติ';
   const desc=active.host.querySelector('.rd-face-pilot-head p:not(.rd-face-pilot-kicker)');
   if(desc)desc.textContent='เปิดกล้องเพื่อตรวจจับนักเรียนหลายคนพร้อมกัน ระบบจะแสดงชื่อเหนือกรอบใบหน้าเมื่อจับคู่ผ่านเกณฑ์ ไม่ต้องกดยืนยัน';
   const warn=active.host.querySelector('.rd-face-pilot-alert');
   if(warn)warn.textContent='การรู้จำใบหน้าใช้ข้อมูลนักเรียนที่ได้รับความยินยอมเท่านั้น ชื่อที่ AI เสนอไม่ใช่หลักฐานการมาเรียน และไม่มีการบันทึกเช็กชื่ออัตโนมัติ';
  }
  if(options.enrollment&&typeof window.RDFaceEnrollmentUI?.mount==='function'){
   window.RDFaceEnrollmentUI.mount({
    host:active.host,...options.enrollment,
    recognitionStatus:options.recognition?.status,
    getCandidate:()=>state===active?{
     student:active.selected,video:within('[data-face-video]'),
     faces:active.lastFaces,count:active.faceCount,detectedAt:active.lastFaceAt
    }:null
   });
  }
  if(options.enrollment&&typeof window.RDFaceEnrollmentUI?.mount!=='function')
   show('ยังไม่พบโมดูลบันทึกใบหน้า กรุณาอัปเดตไฟล์ face-enrollment.js และเปิดหน้าใหม่','warn');
  // This module is opt-in and separate from MediaPipe detection and enrollment.
  // It only suggests a potential pupil; the operator still confirms the name.
  if(options.recognition&&typeof window.RDFaceRecognitionUI?.mount==='function'){
   window.RDFaceRecognitionUI.mount({
    host:active.host,...options.recognition,
    integratedRegistration:!!options.enrollment?.registerReady,
    getCandidate:()=>state===active?{
     student:active.selected,video:within('[data-face-video]'),
     faces:active.lastFaces,count:active.faceCount,detectedAt:active.lastFaceAt
    }:null,
    isCameraActive:()=>state===active&&cameraActive()
   });
  }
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
  within('[data-face-verify]')?.addEventListener('click',verify);
  // Production registration intentionally removes the simulation card and its
  // Clear button. Bind this handler only when the pilot-only controls exist.
  within('[data-face-clear]')?.addEventListener('click',()=>{
   within('[data-face-sessions]')?.replaceChildren();
  });
 }
 window.RDFacePilot=rootApi;
})();
