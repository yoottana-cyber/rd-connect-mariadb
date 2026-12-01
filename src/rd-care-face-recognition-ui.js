/* RD Care — opt-in local face embeddings + server-side encrypted gallery.
 * Never treats an AI suggestion as an identity or attendance event.
 * Models run in-browser from SAME-ORIGIN assets prepared by school IT. */
(function(){
 'use strict';
 const MODEL='human-faceres-3.3.6-1024-v2';
 let instance=null;
 let loading=null;
 let model=null;
 const text=(node,value)=>{if(node)node.textContent=value};
 function mount({host,getCandidate,isCameraActive,status,reference,enroll,match,matchBatch,revoke,integratedRegistration=false}={}){
  if(!host||![getCandidate,isCameraActive,status,reference,enroll,match]
   .concat([revoke]).every(fn=>typeof fn==='function'))return;
  const section=document.createElement('section');
  section.className='rd-face-pilot-card rd-face-ai-card';
  section.setAttribute('data-face-ai-root','');
  section.setAttribute('aria-label','ระบบเสนอชื่อจากใบหน้า');
  section.innerHTML=[
   '<h3>กล้องสแกนใบหน้าและแสดงชื่อนักเรียนอัตโนมัติ</h3>',
   '<p class="rd-face-ai-notice">กล้องตรวจจับและแสดงชื่อนักเรียนที่ระบบจับคู่ผ่านเกณฑ์โดยอัตโนมัติ ไม่ต้องกดยืนยันทีละคน • ผลจาก AI ไม่ใช่หลักฐานยืนยันตัวตนและไม่บันทึกการมาเรียน</p>',
   '<p class="rd-face-ai-notice">เมื่อบันทึกใบหน้าและความยินยอมในแบบฟอร์มด้านบนสำเร็จ จะพร้อมให้กล้องเสนอชื่อได้เลย • AI ไม่ได้เช็กชื่อเข้าเรียนโดยอัตโนมัติ</p>',
   '<div class="rd-face-ai-clock" role="group" aria-label="เวลาจุดสแกน">',
   '<small>เวลาจุดสแกน • ประเทศไทย</small><strong data-face-ai-clock-time>--:--:--</strong></div>',
   '<p data-face-ai-status role="status" aria-live="polite">กำลังตรวจความพร้อมของระบบจำหน้า…</p>',
   '<details data-face-ai-existing'+(integratedRegistration?'':' open')+'>',
   '<summary>สำหรับรูปที่ลงทะเบียนไว้ก่อนหน้านี้: สร้างข้อมูลจำหน้าเพิ่มเติม</summary>',
   '<div class="rd-face-ai-consent">',
   '<label>เลขอ้างอิงเอกสารยินยอมสำหรับการรู้จำใบหน้า<input type="text" data-face-ai-consent-ref maxlength="100" placeholder="RECOG-2026-001"></label>',
   '<label>วันที่ลงนาม<input type="date" data-face-ai-consent-date></label>',
   '<label>วันสิ้นสุดความยินยอม<input type="date" data-face-ai-consent-expiry></label>',
   '<label><input type="checkbox" data-face-ai-guardian> ได้ตรวจเอกสารยินยอมเฉพาะการรู้จำจากผู้ปกครองแล้ว</label>',
   '<label><input type="checkbox" data-face-ai-student> นักเรียนรับทราบและยินยอมเฉพาะการรู้จำใบหน้าแล้ว</label>',
   '<label><input type="checkbox" data-face-ai-purpose> ยืนยันว่าการใช้เวกเตอร์เพื่อเสนอชื่อเป็นวัตถุประสงค์ที่แยกจากการลงทะเบียนรูปภาพ</label>',
   '</div>',
   '<div class="rd-face-ai-controls">',
   '<button type="button" class="button secondary" data-face-ai-enroll>สร้างข้อมูลจำหน้าจากภาพที่อนุมัติ</button>',
   '</div></details>',
   '<div class="rd-face-ai-controls">',
   '<button type="button" class="button secondary" data-face-ai-revoke>ถอนข้อมูลจำหน้า (คงรูปลงทะเบียนเดิม)</button>',
   '<button type="button" class="button" data-face-ai-start>เริ่มสแกนและแสดงชื่ออัตโนมัติ</button>',
   '<button type="button" class="button secondary" data-face-ai-stop disabled>หยุดเสนอชื่อ</button>',
   '</div>',
   '<div data-face-ai-result hidden aria-live="polite">',
   '<p><strong>ผลสแกนจากกล้อง (แสดงอัตโนมัติ ไม่ต้องกดยืนยัน)</strong></p>',
   '<p data-face-ai-name></p>',
   '<p data-face-ai-score></p>',
   '<small>ชื่อที่ AI เสนอ ไม่ใช่หลักฐานยืนยันตัวตน และไม่ได้บันทึกการมาเรียน</small>',
   '</div>',
   '<small>ไม่ใช้เกณฑ์ 0.55 ของ face-api; โมเดลนี้ใช้ Human FaceRes และต้องประเมินความแม่นยำกับอุปกรณ์โรงเรียนก่อนใช้เช็กชื่อจริง</small>'
  ].join('');
  host.querySelector('[data-face-ai-root]')?.remove();
  host.append(section);
  const q=sel=>section.querySelector(sel);
  // This local Thai clock is a display, not a recorded attendance event.
  const updateClock=()=>text(q('[data-face-ai-clock-time]'),
   new Date().toLocaleTimeString('th-TH',{
    timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
   }));
  updateClock();
  const clockTimer=setInterval(updateClock,1000);
  // The name stays inside the local Admin camera view: no photos,
  // embeddings, browser storage or attendance are written by this overlay.
  const cameraStage=host.querySelector('.rd-face-pilot-stage');
  host.querySelector('[data-face-ai-auto-overlay]')?.remove();
  const overlay=document.createElement('div');
  overlay.className='rd-face-ai-auto-overlay';
  overlay.setAttribute('data-face-ai-auto-overlay','');
  overlay.setAttribute('role','status');
  overlay.setAttribute('aria-live','polite');
  overlay.hidden=true;
  const overlayLabel=document.createElement('small');
  overlayLabel.textContent='AI เสนอชื่อจากใบหน้า';
  const overlayName=document.createElement('strong');
  overlayName.setAttribute('data-face-ai-auto-name','');
  const overlayMeta=document.createElement('span');
  overlayMeta.setAttribute('data-face-ai-auto-meta','');
  const overlayNote=document.createElement('small');
  overlayNote.textContent='ไม่ใช่การยืนยันตัวตน • ไม่บันทึกการมาเรียน';
  overlay.append(overlayLabel,overlayName,overlayMeta,overlayNote);
  cameraStage?.append(overlay);
  // Multiple independent face labels track their own camera-space rectangles.
  const multiLayer=document.createElement('div');
  multiLayer.className='rd-face-ai-multi-layer';
  multiLayer.setAttribute('data-face-ai-multi-layer','');
  multiLayer.setAttribute('aria-hidden','true');
  multiLayer.hidden=true;
  cameraStage?.append(multiLayer);
  const state={section,getCandidate,isCameraActive,
   status,reference,enroll,match,matchBatch,revoke,active:false,abort:false,timer:null,
   busy:false,inferenceBusy:false,token:0,pending:null,lastId:null,stable:0,ready:false,overlay,multiLayer,tracks:[],clockTimer};
  instance=state;
  q('[data-face-ai-enroll]').disabled=true;
  q('[data-face-ai-start]').disabled=true;
  const message=(msg,kind='info')=>{
   if(instance!==state)return;
   const node=q('[data-face-ai-status]');
   text(node,msg);node.dataset.kind=kind;
  };
  function explainUnknown(result){
   const checked=Number(result?.students_compared)||0;
   // Diagnostics are an Admin-only similarity score, NEVER identity confidence.
   // Do not expose the identity of a candidate that failed the safety gate.
   const score=Number(result?.similarity),minimum=Number(result?.threshold);
   const measured=Number.isFinite(score)&&Number.isFinite(minimum)&&
    score>=0&&score<=1&&minimum>=0&&minimum<=1?
    ' • คะแนนล่าสุด '+score.toFixed(3)+' / เกณฑ์ '+minimum.toFixed(3)+
    ' (คะแนนความใกล้เคียง ไม่ใช่ความน่าจะเป็นว่าเป็นคนเดียวกัน)':'';
   switch(result?.reason){
    case 'model_migration_needed':
     return 'ยังไม่มีข้อมูลจำหน้ารุ่นใหม่ 1,024 ค่า • พบนักเรียนที่ลงทะเบียนด้วยโมเดลเก่า ให้เลือกนักเรียน แล้วสร้างข้อมูลจำหน้าจากภาพที่อนุมัติในหัวข้อสำหรับรูปเดิม';
    case 'descriptor_not_registered':
     return 'มีภาพใบหน้าที่อนุมัติแล้ว '+String(result.approved_photos||0)+
      ' ราย แต่ยังไม่มีข้อมูลจำหน้ารุ่นที่ใช้สแกน • เลือกนักเรียนแล้วสร้างข้อมูลจำหน้าจากภาพเดิม';
    case 'no_approved_faces':
     return 'ยังไม่มีนักเรียนที่พร้อมจับคู่ในฐานข้อมูล • ลงทะเบียนให้สำเร็จจนขึ้นว่า พร้อมสแกนเพื่อเสนอชื่อ ก่อน';
    case 'below_threshold':
     return 'เปรียบเทียบกับข้อมูลที่ลงทะเบียน '+checked+
      ' รายแล้ว แต่คะแนนความใกล้เคียงยังไม่ถึงเกณฑ์'+measured+
      ' • ปรับแสง มองตรง และตรวจภาพลงทะเบียนเดิม ไม่ควรลดเกณฑ์เพื่อบังคับให้ขึ้นชื่อ';
    case 'ambiguous_match':
     return 'เปรียบเทียบกับ '+checked+
      ' รายแล้ว แต่มีผลใกล้เคียงกันมากจนไม่สามารถเลือกชื่อได้อย่างปลอดภัย'+measured+
      ' • ให้เจ้าหน้าที่ตรวจสอบตัวบุคคลด้วยวิธีอื่น';
    default:
     return 'ยังไม่พบชื่อที่น่าเชื่อถือจากข้อมูลที่ลงทะเบียน ('+checked+
      ' ราย) • โปรดตรวจสถานะการลงทะเบียนหรือใช้วิธียืนยันอื่น';
   }
  }
  function explainScanError(error){
   const reason=String(error?.message||error?.code||'');
   const guidance={
    face_camera_not_running:'กรุณากด เปิดกล้อง ก่อน แล้วค่อยกด เริ่มเสนอชื่อจากกล้อง',
    face_camera_not_ready:'กล้องยังไม่แสดงภาพ กรุณารอให้ภาพปรากฏก่อน',
    face_count_not_one:'กล้องจำหน้าได้เมื่อมีใบหน้าเพียง 1 คนในภาพ ให้ยืนตรงและมีแสงเพียงพอ',
    face_descriptor_missing:'ตรวจพบใบหน้า แต่ Human FaceRes ยังสร้างข้อมูลจำหน้าไม่ได้ • ตรวจไฟล์ faceres.json/bin',
    face_descriptor_dimension_mismatch:'ข้อมูลจำหน้าไม่ตรงกับโมเดล 1,024 ค่า • Deploy ทั้งหน้าเว็บและ Node.js เวอร์ชันล่าสุด',
    face_descriptor_invalid_values:'โมเดลคืนข้อมูลจำหน้าผิดปกติ • ปิดกล้องแล้วเปิดใหม่',
    face_inference_busy:'โมเดลกำลังประมวลผลภาพก่อนหน้า • รอการสแกนครั้งถัดไป',
    face_scan_rate_limited:'คำขอสแกนถี่เกินไป • ระบบจะตรวจอีกครั้งโดยอัตโนมัติ',
    face_scan_too_many:'กล้องพบใบหน้าเกิน 4 คน • ให้สแกนครั้งละไม่เกิน 4 คน',
    face_batch_response_invalid:'เซิร์ฟเวอร์ส่งผลจับคู่หลายคนไม่ครบ • ตรวจว่า Deploy หน้าเว็บและ API รุ่นเดียวกัน',
    face_gallery_too_large:'จำนวนข้อมูลจำหน้าเกินขีดจำกัดระบบ • ให้ Admin ตรวจการตั้งค่าจุดสแกน',
    face_recognition_disabled:'ระบบจำหน้ายังไม่เปิดใช้งานบนเซิร์ฟเวอร์',
    face_recognition_not_ready:'เซิร์ฟเวอร์ยังไม่พร้อมจำหน้า กรุณาตรวจการติดตั้งและสถานะโมเดล'
   };
   return guidance[reason]||'สแกนหรือจับคู่ไม่สำเร็จ • ตรวจการเชื่อมต่อ API และไฟล์โมเดล ห้ามถือว่าระบุตัวบุคคลได้';
  }
  function hideCandidate(){
   state.pending=null;state.lastId=null;state.stable=0;
   q('[data-face-ai-result]').hidden=true;
   text(q('[data-face-ai-name]'),'');
   text(q('[data-face-ai-score]'),'');
   overlay.hidden=true;
   text(overlayName,'');
   text(overlayMeta,'');
  }
  function clearMulti(){
   state.tracks=[];
   multiLayer.replaceChildren();
   multiLayer.hidden=true;
  }
  function renderMulti(faces,matches,video){
   if(instance!==state||!state.active||!state.isCameraActive())return 0;
   const stageWidth=cameraStage?.clientWidth||0,stageHeight=cameraStage?.clientHeight||0;
   if(!stageWidth||!stageHeight||!video?.videoWidth||!video?.videoHeight){
    clearMulti();return 0;
   }
   const scale=Math.max(stageWidth/video.videoWidth,stageHeight/video.videoHeight);
   const displayW=video.videoWidth*scale,displayH=video.videoHeight*scale;
   const xoff=(stageWidth-displayW)/2,yoff=(stageHeight-displayH)/2;
   const before=state.tracks,after=[],nodes=[],recognized=[];
   const validCounts=new Map();
   for(const m of matches){
    const id=Number(m?.candidate?.id);
    if(m?.outcome==='candidate'&&Number.isSafeInteger(id)&&id>0)
     validCounts.set(id,(validCounts.get(id)||0)+1);
   }
   for(let i=0;i<faces.length;i++){
    const face=faces[i],response=matches[i];
    const score=Number(response?.similarity),threshold=Number(response?.threshold);
    const identity=response?.candidate;
    const id=Number(identity?.id);
    const safe=response?.outcome==='candidate'&&
     Number.isSafeInteger(id)&&id>0&&validCounts.get(id)===1&&
     !!identity?.full_name&&Number.isFinite(score)&&Number.isFinite(threshold)&&
     score>=threshold;
    const box=face.box;
    let streak=0;
    if(safe){
     const center=[box[0]+box[2]/2,box[1]+box[3]/2];
     const prior=before.find(x=>x.id===id&&
      Math.hypot(x.center[0]-center[0],x.center[1]-center[1])<=0.19);
     streak=prior?Math.min(3,prior.streak+1):1;
     after.push({id,center,streak});
    }
    const visible=!!safe&&streak>=2;
    const rawX=stageWidth-(box[0]*displayW+xoff+box[2]*displayW);
    const rawY=box[1]*displayH+yoff;
    const width=box[2]*displayW,height=box[3]*displayH;
    const marker=document.createElement('div');
    marker.className='rd-face-ai-track'+(visible?' is-recognized':safe?' is-pending':' is-unknown');
    marker.style.left=rawX+'px';marker.style.top=rawY+'px';
    marker.style.width=width+'px';marker.style.height=height+'px';
    const label=document.createElement('span');
    label.className='rd-face-ai-track-label';
    if(visible){
     label.textContent=String(identity.full_name);
     const detail=document.createElement('small');
     const roll=Number(identity.roll_no);
     detail.textContent=[String(identity.classroom_label||''),
      Number.isSafeInteger(roll)&&roll>0&&roll<=200?'เลขที่ '+roll:''].filter(Boolean).join(' · ');
     marker.append(label,detail);
     recognized.push({name:String(identity.full_name),detail:detail.textContent});
    }else{
     // Show a low match score instead of a false student name.
     // These values are not identity probabilities.
     const low=response?.reason==='below_threshold'&&
      Number.isFinite(score)&&Number.isFinite(threshold)&&
      score>=0&&score<=1&&threshold>=0&&threshold<=1;
     label.textContent=safe?'กำลังตรวจซ้ำ':low?
      'คะแนน '+score.toFixed(3)+' / '+threshold.toFixed(3)+' ไม่ผ่าน':
      'ไม่พบชื่อที่ผ่านเกณฑ์';
     marker.append(label);
    }
    nodes.push(marker);
   }
   state.tracks=after;
   multiLayer.replaceChildren(...nodes);
   multiLayer.hidden=!nodes.length;
   // Do not leave the single-face result overlay over a multi-person frame.
   overlay.hidden=true;
   q('[data-face-ai-result]').hidden=!recognized.length;
   text(q('[data-face-ai-name]'),recognized.map(x=>
    x.name+(x.detail?' • '+x.detail:'')).join(' | '));
   text(q('[data-face-ai-score]'),'แสดงชื่ออัตโนมัติ '+recognized.length+
    ' จาก '+faces.length+' ใบหน้า • ไม่ได้เช็กชื่อเข้าเรียน');
   return recognized.length;
  }
  function showCandidate(suggested,score){
   if(instance!==state||!state.active||!state.isCameraActive())return;
   const name=String(suggested.full_name||'');
   const classroom=String(suggested.classroom_label||'');
   const roll=Number(suggested.roll_no);
   const schoolLine=[classroom?'ชั้น '+classroom:'',
     Number.isSafeInteger(roll)&&roll>0&&roll<=200?'เลขที่ '+roll:'']
     .filter(Boolean).join(' · ');
   text(q('[data-face-ai-name]'),name+(schoolLine?' • '+schoolLine:''));
   text(q('[data-face-ai-score]'),'คะแนนความใกล้เคียง '+String(score)+
    ' (ไม่ใช่ความน่าจะเป็นว่าเป็นคนเดียวกัน)');
   q('[data-face-ai-result]').hidden=false;
   text(overlayName,name);
   text(overlayMeta,schoolLine);
   overlay.hidden=false;
  }
  function stopScan(){
   state.active=false;state.token++;
   cameraStage?.classList.remove('rd-face-ai-recognizing');
   if(state.timer){clearTimeout(state.timer);state.timer=null}
   q('[data-face-ai-start]').disabled=!state.ready;
   q('[data-face-ai-stop]').disabled=true;
   hideCandidate();
   clearMulti();
  }
  async function ensureEngine(){
   if(model)return model;
   if(loading)return loading;
   loading=(async()=>{
    // The Human 3.3.6 IIFE bundle publishes a namespace object:
    // new Human.Human(config). Accept a direct constructor as well for
    // compatibility with differently bundled versions of Human.
    const resolveHuman=()=>{
     if(typeof window.Human?.Human==='function')return window.Human.Human;
     if(typeof window.Human==='function')return window.Human;
     return null;
    };
    if(!resolveHuman()){
     await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='./face-human/human.js?rd_face=human_3_3_6';
      script.async=true;
      script.onload=resolve;
      script.onerror=()=>reject(Error('face_recognition_assets_missing'));
      document.head.append(script);
     });
    }
    const HumanConstructor=resolveHuman();
    if(!HumanConstructor)throw Error('face_recognition_library_invalid');
    const h=new HumanConstructor({
     backend:'webgl',
     modelBasePath:'./face-human/models/',
     cacheModels:false,cacheSensitivity:0,debug:false,
     filter:{enabled:false},
     face:{
      enabled:true,
      detector:{enabled:true,modelPath:'blazeface.json',maxDetected:4,
       minConfidence:0.6,skipFrames:0,skipTime:0},
      mesh:{enabled:true,modelPath:'facemesh.json'},
      attention:{enabled:false},iris:{enabled:false},
      description:{enabled:true,modelPath:'faceres.json',
       minConfidence:0.1,skipFrames:0,skipTime:0},
      emotion:{enabled:false},antispoof:{enabled:false},
      liveness:{enabled:false}
     },
     body:{enabled:false},hand:{enabled:false},object:{enabled:false},
     gesture:{enabled:false}
    });
    await h.load();
    model=h;
    return h;
   })();
   try{return await loading}
   catch(error){loading=null;throw error}
  }
  async function getVector(source){
   if(state.inferenceBusy)throw Error('face_inference_busy');
   state.inferenceBusy=true;
   try{
    const h=await ensureEngine();
    const detected=await h.detect(source);
    const faces=detected?.face||[];
    if(faces.length!==1)throw Error('face_count_not_one');
    const values=faces[0]?.embedding;
    if(!values||typeof values.length!=='number'||values.length===0)
     throw Error('face_descriptor_missing');
    const embedding=Array.from(values);
    if(embedding.length!==1024)throw Error('face_descriptor_dimension_mismatch');
    if(embedding.some(n=>typeof n!=='number'||!Number.isFinite(n)))
     throw Error('face_descriptor_invalid_values');
    return embedding;
   }finally{state.inferenceBusy=false}
  }
  // FaceResult.boxRaw is [x,y,width,height] normalized to the source video.
  // The box is client-side only; no positions or video frames leave the browser.
  function safeRawBox(face){
   const values=face?.boxRaw;
   if(!Array.isArray(values)||values.length!==4||values.some(x=>
      typeof x!=='number'||!Number.isFinite(x)))return null;
   const [x,y,w,h]=values;
   if(w<0.025||h<0.025||w>1.5||h>1.5||x<-.5||y<-.5||x>1.5||y>1.5)
    return null;
   const left=Math.max(0,x),top=Math.max(0,y);
   const right=Math.min(1,x+w),bottom=Math.min(1,y+h);
   if(right-left<0.025||bottom-top<0.025)return null;
   return [left,top,right-left,bottom-top];
  }
  async function getVectors(source){
   if(state.inferenceBusy)throw Error('face_inference_busy');
   state.inferenceBusy=true;
   try{
    const h=await ensureEngine();
    const detected=await h.detect(source);
    const visible=Array.isArray(detected?.face)?detected.face:[];
    if(visible.length>4)throw Error('face_scan_too_many');
    return visible.map(face=>{
     const box=safeRawBox(face);
     if(!box)return null;
     const values=face?.embedding;
     const embedding=values&&typeof values.length==='number'&&values.length===1024?
      Array.from(values):null;
     const valid=embedding&&embedding.every(x=>typeof x==='number'&&Number.isFinite(x));
     return {box,embedding:valid?embedding:null};
    }).filter(Boolean);
   }finally{state.inferenceBusy=false}
  }
  function explicitRecognitionConsent(){
   const value={
    recognition_consent_reference:q('[data-face-ai-consent-ref]').value.trim(),
    recognition_consent_date:q('[data-face-ai-consent-date]').value,
    recognition_expires_on:q('[data-face-ai-consent-expiry]').value,
    recognition_guardian_consent_verified:q('[data-face-ai-guardian]').checked,
    recognition_student_assent_verified:q('[data-face-ai-student]').checked,
    recognition_purpose_acknowledged:q('[data-face-ai-purpose]').checked
   };
   if(value.recognition_consent_reference.length<6||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.recognition_consent_date)||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.recognition_expires_on)||
      !value.recognition_guardian_consent_verified||
      !value.recognition_student_assent_verified||
      !value.recognition_purpose_acknowledged)
    throw Error('recognition_specific_consent_required');
   return value;
  }
  function readinessText(result){
   const reason=String(result?.reason||'');
   if(reason==='schema_missing')return 'ยังไม่มีตาราง face_recognition_templates ใน MariaDB • ให้ Admin ติดตั้ง db/020_face_recognition_optin.sql ในฐานข้อมูลที่ Node.js ใช้งานจริง';
   if(reason==='schema_outdated')return 'ตาราง face_recognition_templates มีคอลัมน์ไม่ครบ • ตรวจสคริปต์ db/020_face_recognition_optin.sql และการติดตั้งให้ครบ';
   if(reason==='model_assets_missing'){
    const missing=Array.isArray(result?.missing_files)?
     result.missing_files.filter(v=>typeof v==='string').slice(0,7).join(', '):'';
    return 'ยังไม่ได้ติดตั้งโมเดล Human ครบ • รัน npm.cmd run face:recognition:setup แล้วอัปโหลด src/rd-care-human-assets ทั้งโฟลเดอร์'+(missing?' • ขาด: '+missing:'');
   }
   if(reason==='feature_disabled')return 'เซิร์ฟเวอร์ยังไม่ได้เปิด RD_FACE_RECOGNITION_ENABLED=1 และ RD_FACE_ENROLLMENT_ENABLED=1 • ตรวจการตั้งค่าและ Restart Node.js';
   if(reason==='encryption_key_missing')return 'RD_FACE_ENROLLMENT_KEY ไม่ถูกต้องหรือไม่ได้ตั้งค่าใน Node.js • ตรวจความยาว 64 ตัวอักษรฐานสิบหก ห้ามแสดงค่ากุญแจบนหน้าเว็บ';
   if(reason==='threshold_invalid')return 'ค่าคะแนนเสนอชื่อ RD_FACE_MATCH_SUGGEST_THRESHOLD หรือ MARGIN ไม่อยู่ในช่วงที่อนุญาต';
   return 'ตรวจสถานะโมดูลจำหน้าไม่สำเร็จ • ตรวจการเชื่อมต่อ API และบันทึกข้อผิดพลาดของ Node.js';
  }
  async function extractFromJpeg(sample){
   if(instance!==state||!state.ready)throw Error('face_recognition_not_ready');
   // Avoid competing webcam inference while the Admin is registering a pupil.
   stopScan();
   if(typeof sample!=='string'||sample.length>260000||
      sample.length<4000||!(/^[A-Za-z0-9+/]+={0,2}$/.test(sample)))
    throw Error('invalid_face_sample');
   const photo=new Image();
   try{
    await new Promise((resolve,reject)=>{
     photo.onload=resolve;photo.onerror=()=>reject(Error('face_image_decode_failed'));
     photo.src='data:image/jpeg;base64,'+sample;
    });
    if(instance!==state)throw Error('camera_page_changed');
    return await getVector(photo);
   }finally{
    photo.removeAttribute('src');
   }
  }
  state.extractFromJpeg=extractFromJpeg;
  state.stopScan=stopScan;
  async function init(){
   state.ready=false;
   try{
    const data=await state.status();
    if(instance!==state)return;
    if(data?.enabled!==true||data.model_version!==MODEL||data.dimensions!==1024){
     message(readinessText(data),'warn');
     return;
    }
    state.ready=true;
    q('[data-face-ai-enroll]').disabled=false;
    q('[data-face-ai-start]').disabled=false;
    message('โมดูลจำหน้าพร้อม • สร้างข้อมูลจำหน้าจากภาพที่อนุมัติแล้ว จากนั้นเปิดกล้องเพื่อเสนอชื่อ','ok');
   }catch{
    if(instance===state)
     message('ไม่สามารถตรวจสถานะ API จำหน้าได้ • ตรวจการ Deploy ไฟล์ src/server.cjs และการเชื่อมต่อ Node.js','warn');
   }
  }
  q('[data-face-ai-enroll]').addEventListener('click',async()=>{
   if(instance!==state||state.busy||!state.ready)return;
   const student=state.getCandidate()?.student;
   if(!student?.id){message('เลือกนักเรียนในช่องค้นหาก่อนสร้างข้อมูลจำหน้า','warn');return}
   stopScan();
   state.busy=true;
   q('[data-face-ai-enroll]').disabled=true;
   let image=null;
   try{
    const permission=explicitRecognitionConsent();
    message('กำลังตรวจความยินยอมเฉพาะการรู้จำ สถานะอนุมัติ และโหลดโมเดล...');
    const record=await state.status(student.id);
    if(record?.approved!==true)throw Error('face_approval_required');
    const result=await state.reference({student_id:student.id,...permission});
    if(instance!==state||String(state.getCandidate()?.student?.id)!==String(student.id))return;
    if(result?.student_id!=student.id||result.mime!=='image/jpeg'||
       typeof result.sample_base64!=='string'||result.sample_base64.length>260000)
     throw Error('invalid_face_reference');
    image=new Image();
    await new Promise((resolve,reject)=>{
     image.onload=resolve;image.onerror=reject;
     image.src='data:image/jpeg;base64,'+result.sample_base64;
    });
    const embedding=await getVector(image);
    if(instance!==state||String(state.getCandidate()?.student?.id)!==String(student.id))
     throw Error('student_changed');
    const saved=await state.enroll({
     student_id:student.id,model_version:MODEL,embedding,...permission
    });
    if(saved?.ok!==true||saved?.trained!==true)throw Error('face_descriptor_not_saved');
    const verified=await state.status(student.id);
    if(verified?.trained!==true)throw Error('face_descriptor_not_confirmed');
    message('บันทึกข้อมูลจำหน้าที่เข้ารหัสใน MariaDB สำเร็จ • พร้อมใช้งานเพื่อเสนอชื่อ','ok');
   }catch(error){
    if(instance===state)message(
     error?.message==='face_approval_required'?'ต้องให้ Admin อนุมัติภาพใบหน้านักเรียนก่อน':
     error?.message==='recognition_specific_consent_required'?
      'ต้องกรอกเอกสารยินยอมสำหรับการรู้จำใบหน้า พร้อมวันลงนาม วันสิ้นสุด และยืนยันทั้ง 3 ช่องก่อน':
     'สร้างข้อมูลจำหน้าไม่สำเร็จ กรุณาตรวจความยินยอมเฉพาะการรู้จำ ภาพอนุมัติ และโมเดล Human','warn');
   }finally{
    if(image){image.removeAttribute('src');image=null}
    state.busy=false;
    if(instance===state)q('[data-face-ai-enroll]').disabled=false;
   }
  });
  async function scanOnce(token){
   if(instance!==state||!state.active||token!==state.token)return;
   try{
    if(!state.isCameraActive())throw Error('face_camera_not_running');
    const info=state.getCandidate();
    // Reuse the already running local video; never send raw frames.
    const video=info?.video;
    if(!video||!video.videoWidth)throw Error('face_camera_not_ready');
    const embedding=await getVector(video);
    if(instance!==state||!state.active||token!==state.token)return;
    message('กล้องตรวจพบใบหน้าแล้ว • กำลังเปรียบเทียบกับข้อมูลจำหน้าใน MariaDB...');
    const matched=await state.match({model_version:MODEL,embedding});
    if(instance!==state||!state.active||token!==state.token)return;
    // A candidate must pass the server's threshold; no click to display,
    // but two consecutive positive matches are still required for stability.
    const score=Number(matched?.similarity),threshold=Number(matched?.threshold);
    const passed=matched?.outcome==='candidate'&&
     Number.isFinite(score)&&Number.isFinite(threshold)&&
     score>=threshold&&matched?.candidate;
    const suggested=passed?matched.candidate:null;
    if(!suggested?.id||!suggested.full_name||!state.isCameraActive()){
     hideCandidate();
     message(explainUnknown(matched),'info');
    }else{
     const id=Number(suggested.id);
     if(!Number.isSafeInteger(id)||id<=0){hideCandidate();return}
     if(state.lastId===id)state.stable++;
     else{hideCandidate();state.lastId=id;state.stable=1}
     if(state.stable>=2){
      showCandidate(suggested,score);
      message('AI แสดงชื่อบนภาพกล้องอัตโนมัติแล้ว • ไม่บันทึกการมาเรียน','ok');
     }else{
      message('พบใบหน้าที่ผ่านเกณฑ์ครั้งแรก • กำลังตรวจซ้ำเพื่อแสดงชื่อบนกล้อง...');
     }
    }
   }catch(error){
    if(instance!==state||token!==state.token)return;
    hideCandidate();
    message(explainScanError(error),'warn');
   }finally{
    if(instance===state&&state.active&&token===state.token)
     state.timer=setTimeout(()=>scanOnce(token),4500);
   }
  }
  async function scanManyOnce(token){
   if(instance!==state||!state.active||token!==state.token)return;
   try{
    if(!state.isCameraActive())throw Error('face_camera_not_running');
    const video=state.getCandidate()?.video;
    if(!video||!video.videoWidth)throw Error('face_camera_not_ready');
    const faces=await getVectors(video);
    if(instance!==state||!state.active||token!==state.token)return;
    if(!faces.length){
     clearMulti();
     q('[data-face-ai-result]').hidden=true;
     message('ไม่พบใบหน้าในกล้อง • กำลังสแกนต่อเนื่อง…');
     return;
    }
    const eligible=faces.filter(face=>Array.isArray(face.embedding));
    let results=[];
    if(eligible.length){
     message('ตรวจพบ '+faces.length+' ใบหน้า • กำลังเปรียบเทียบกับข้อมูลที่ยินยอมลงทะเบียน…');
     const response=await state.matchBatch({
      model_version:MODEL,faces:eligible.map(face=>({embedding:face.embedding}))
     });
     if(instance!==state||!state.active||token!==state.token)return;
     if(!Array.isArray(response?.matches)||response.matches.length!==eligible.length)
      throw Error('face_batch_response_invalid');
     results=response.matches;
    }
    let cursor=0;
    const aligned=faces.map(face=>Array.isArray(face.embedding)?
     results[cursor++]:{outcome:'unknown',reason:'face_descriptor_missing'});
    const visible=renderMulti(faces,aligned,video);
    if(visible){
     message('กล้องพบ '+faces.length+' ใบหน้า • แสดงชื่อ '+visible+
      ' ราย (ผ่านเกณฑ์และตรวจซ้ำ 2 ครั้ง) • ไม่บันทึกการมาเรียน','ok');
    }else if(faces.length===1){
     // A single rejected match needs its actual reason/score, not a vague
     // "no name". No weak candidate identity is revealed.
     message(aligned[0]?.reason==='face_descriptor_missing'?
      explainScanError({message:'face_descriptor_missing'}):
      explainUnknown(aligned[0]),'info');
    }else{
     message('กล้องพบ '+faces.length+
      ' ใบหน้า แต่ยังไม่มีชื่อที่ผ่านเกณฑ์ • ตรวจภาพลงทะเบียนและแสงโดยไม่ลดเกณฑ์','info');
    }
   }catch(error){
    if(instance!==state||token!==state.token)return;
    clearMulti();
    q('[data-face-ai-result]').hidden=true;
    message(explainScanError(error),'warn');
   }finally{
    if(instance===state&&state.active&&token===state.token)
     state.timer=setTimeout(()=>scanManyOnce(token),2900);
   }
  }
  q('[data-face-ai-revoke]').addEventListener('click',async()=>{
   if(instance!==state||state.busy)return;
   const student=state.getCandidate()?.student;
   if(!student?.id){message('เลือกนักเรียนก่อนถอนข้อมูลจำหน้า','warn');return}
   if(!window.confirm('ถอนข้อมูลจำหน้าเฉพาะการรู้จำของ '+student.name+
     ' โดยยังเก็บภาพลงทะเบียนเดิมไว้หรือไม่?'))return;
   stopScan();state.busy=true;q('[data-face-ai-revoke]').disabled=true;
   try{
    const result=await state.revoke({student_id:student.id});
    if(result?.ok!==true||result?.trained!==false)throw Error('recognition_revoke_not_confirmed');
    message('ถอนข้อมูลจำหน้าที่เข้ารหัสแล้ว • รูปลงทะเบียนเดิมยังอยู่','ok');
   }catch{
    message('ถอนข้อมูลจำหน้าไม่สำเร็จ กรุณาตรวจสิทธิ์และฐานข้อมูล','warn');
   }finally{
    state.busy=false;
    if(instance===state)q('[data-face-ai-revoke]').disabled=false;
   }
  });
  q('[data-face-ai-start]').addEventListener('click',async()=>{
   if(instance!==state||state.active||state.busy||!state.ready)return;
   if(!state.isCameraActive()){message('เปิดกล้องและยืนทีละคนก่อนเริ่มจำหน้า','warn');return}
   state.busy=true;
   q('[data-face-ai-start]').disabled=true;
   try{
    const info=await state.status();
    if(info?.enabled!==true||info.model_version!==MODEL)throw Error('face_recognition_disabled');
    message('กำลังโหลดโมเดลจำหน้าในอุปกรณ์…');
    await ensureEngine();
    if(instance!==state)return;
    state.active=true;const token=++state.token;
    // The modern face-name overlay replaces the legacy MediaPipe caption and
    // blue box only while the AI scan is active. Enrollment still gets guides.
    cameraStage?.classList.add('rd-face-ai-recognizing');
    q('[data-face-ai-stop]').disabled=false;
    message('กล้องเริ่มสแกนแล้ว • พบหลายคนได้พร้อมกันและแสดงชื่ออัตโนมัติเมื่อจับคู่ผ่าน 2 ครั้ง');
    if(typeof state.matchBatch==='function')void scanManyOnce(token);
    else void scanOnce(token);
   }catch{
    if(instance===state)message('เริ่มจำหน้าไม่ได้ ตรวจไฟล์ Human และการเปิดสิทธิ์โมดูลก่อน','warn');
    q('[data-face-ai-start]').disabled=false;
   }finally{state.busy=false}
  });
  q('[data-face-ai-stop]').addEventListener('click',()=>{
   stopScan();message('หยุดเสนอชื่อจากใบหน้าแล้ว');
  });
  void init();
  return {stop:stopScan};
 }
 function cameraStopped(){
  if(instance)instance.stopScan?.();
 }
 function stop(){
  if(!instance)return;
  const s=instance;
  s.stopScan?.();
  if(s.clockTimer)clearInterval(s.clockTimer);
  s.overlay?.remove();
  s.multiLayer?.remove();
  instance=null;
 }
 window.RDFaceRecognitionUI=Object.freeze({mount,stop,cameraStopped,MODEL,
  extractFromJpeg:sample=>{
   if(!instance?.ready||typeof instance.extractFromJpeg!=='function')
    throw Error('face_recognition_not_ready');
   return instance.extractFromJpeg(sample);
  }});
})();
