// Volunteer pilot. Descriptors stay in this view's memory until the camera closes.
(function(){
 'use strict';
 const assets=new URL('faceapi-assets/',document.currentScript.src);
 let modelLoad;
 function models(){
  if(!modelLoad)modelLoad=(async()=>{
   if(!window.faceapi)await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('โหลด FaceAPI ไม่สำเร็จ'))};
    script.src=new URL('face-api.js',assets);document.head.append(script);
   });
   const api=window.faceapi;
   if(!api?.nets)throw Error('โหลดไลบรารี face-api.js ไม่สำเร็จ');
   await api.tf.ready().catch(()=>{throw Error('เริ่มระบบประมวลผล FaceAPI ไม่สำเร็จ ลองใช้เบราว์เซอร์อื่น')});
   for(const [net,file] of [[api.nets.tinyFaceDetector,'tiny_face_detector_model'],
    [api.nets.faceLandmark68TinyNet,'face_landmark_68_tiny_model'],[api.nets.faceRecognitionNet,'face_recognition_model']]){
    try{if(!net.isLoaded)await net.loadFromUri(assets.href)}
    catch{throw Error('โหลดโมเดล '+file+' ไม่สำเร็จ ให้ผู้ดูแลตรวจไฟล์ manifest และ .bin ใน faceapi-assets')}
   }
   return api;
  })().catch(error=>{modelLoad=null;throw error});
  return modelLoad;
 }
 function closest(api,descriptor,gallery){
  const scores=Array.from(gallery,([id,ref])=>({id,d:api.euclideanDistance(descriptor,ref)}))
   .filter(item=>Number.isFinite(item.d)).sort((a,b)=>a.d-b.d);
  if(!scores.length||scores[0].d>0.45||scores[1]&&scores[1].d-scores[0].d<0.08)return null;
  return scores[0].id;
 }
 function attach({list,roster,begin,active,confirmPresent}){
  if(!list)return;
  const panel=document.createElement('section');panel.className='card stack';
  panel.innerHTML='<button class="button secondary" type="button" data-open>สแกนใบหน้า (ทดลอง)</button><div hidden data-body><p>ทดลองด้วยครูอาสาและรายชื่อจำลอง ข้อมูลใบหน้าอยู่ในหน่วยความจำและล้างเมื่อปิดกล้อง</p><div data-preview><video width="480" autoplay muted playsinline></video><span data-match hidden></span></div><div class="row"><select aria-label="รายชื่อจำลองสำหรับลงทะเบียน"></select><button type="button" data-enroll>ลงทะเบียนอาสาสมัคร</button><button type="button" data-scan>สแกนเพื่อเสนอชื่อ</button><button type="button" data-confirm hidden></button><button type="button" data-stop>ปิดกล้อง</button></div></div><p role="status" aria-live="polite"></p>';
  list.before(panel);
  const ownerDocument=panel.ownerDocument;
  const find=selector=>panel.querySelector(selector);
  const video=find('video'),select=find('select'),notice=find('[role=status]'),open=find('[data-open]'),
   enroll=find('[data-enroll]'),scan=find('[data-scan]'),confirm=find('[data-confirm]'),body=find('[data-body]');
  const preview=find('[data-preview]'),match=find('[data-match]');
  Object.assign(preview.style,{position:'relative',width:'100%',maxWidth:'480px'});
  Object.assign(video.style,{display:'block',width:'100%',height:'auto'});
  Object.assign(match.style,{position:'absolute',insetInline:'0',bottom:'0',background:'rgba(0,0,0,.82)',color:'white',padding:'.4rem .7rem',fontWeight:'600',overflowWrap:'anywhere',pointerEvents:'none'});
  select.add(new Option('เลือกชื่อสำหรับลงทะเบียน',''));
  for(const pupil of roster)select.add(new Option(pupil.roll_no+'. '+pupil.full_name,String(pupil.id)));
  let epoch=0,stream=null,api=null,suggested=null,started=false;
  const gallery=new Map();
  function valid(token){return epoch===token && panel.isConnected && active()}
  function clearSuggestion(){suggested=null;confirm.hidden=true;match.hidden=true;match.textContent=''}
  function stop(){
   ++epoch;stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;
   for(const ref of gallery.values())ref.fill(0);
   gallery.clear();clearSuggestion();body.hidden=true;open.disabled=false;api=null;
   select.disabled=false;select.value='';notice.textContent='ปิดกล้องแล้ว สามารถเช็กชื่อด้วยมือได้';
  }
  const observer=new MutationObserver(()=>{if(!panel.isConnected){stop();observer.disconnect();window.removeEventListener('pagehide',stop);ownerDocument.removeEventListener('visibilitychange',onVisibility)}});
  observer.observe(document.body,{subtree:true,childList:true});
  function onVisibility(){if(document.hidden&&!body.hidden)stop()}
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',stop);
  open.onclick=async()=>{
   if(!active())return;
   const token=++epoch;open.disabled=true;body.hidden=false;enroll.disabled=scan.disabled=true;
   notice.textContent='กำลังเตรียมกล้องและโมเดล…';
   let stage='config';
   try{
    if(!window.isSecureContext)throw Error('กรุณาเปิดหน้าเช็กชื่อผ่าน HTTPS เพื่อใช้กล้อง');
    if(!navigator.mediaDevices?.getUserMedia)throw Error('เบราว์เซอร์นี้ไม่รองรับกล้อง ลองเปิดลิงก์ใน Chrome หรือ Safari');
    stage='camera';notice.textContent='กำลังขอใช้กล้อง…';
    const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
    if(!valid(token)){camera.getTracks().forEach(t=>t.stop());return}
    stream=camera;video.srcObject=camera;stage='video';await video.play();if(!valid(token))return;
    stage='model';notice.textContent='กล้องพร้อมแล้ว กำลังโหลดโมเดลสำหรับเช็กชื่อ…';
    const loaded=await models();if(!valid(token))return;
    stage='roster';
    api=loaded;if(!started){begin();started=true}
    enroll.disabled=scan.disabled=false;notice.textContent='พร้อมลงทะเบียน • ผู้ที่ยังไม่ยืนยันมีสถานะรอตรวจสอบ';
   }catch(error){
    if(epoch!==token)return;
    stop();
    const cameraErrors={
     NotAllowedError:'เบราว์เซอร์ปฏิเสธกล้อง ตรวจสิทธิ์กล้องของเว็บไซต์และระบบปฏิบัติการ',
     NotFoundError:'ไม่พบอุปกรณ์กล้อง ตรวจการเชื่อมต่อแล้วลองอีกครั้ง',
     NotReadableError:'อ่านกล้องไม่ได้ ปิดแอปหรือแท็บที่ใช้กล้องอยู่ แล้วลองอีกครั้ง'
    };
    if(stage==='camera')notice.textContent=cameraErrors[error.name]||'ขอใช้กล้องไม่สำเร็จ ('+error.name+')';
    else if(stage==='video')notice.textContent='เปิดภาพจากกล้องไม่ได้ ('+error.name+')';
    else if(stage==='roster')notice.textContent='กล้องและโมเดลพร้อม แต่เตรียมรายชื่อไม่สำเร็จ ลองโหลดหน้ารายชื่อใหม่';
    else notice.textContent=error.message;
   }
  };
  async function capture(register){
   clearSuggestion();
   if(!api||!active()||scan.disabled)return;
   const id=select.value;
   if(register&&(!id||!window.confirm('อาสาสมัครยินยอมให้ใช้ใบหน้าในการทดลองครั้งนี้ และครูตรวจชื่อที่เลือกแล้ว?')))return;
   if(!register&&!gallery.size){notice.textContent='กรุณาลงทะเบียนอาสาสมัครก่อนสแกน';return}
   const token=epoch;enroll.disabled=scan.disabled=select.disabled=true;
   try{
    const faces=await api.detectAllFaces(video,new api.TinyFaceDetectorOptions()).withFaceLandmarks(true).withFaceDescriptors();
    if(!valid(token))return;
    if(faces.length!==1){notice.textContent='กรุณาให้เห็นใบหน้าชัดเจนเพียงหนึ่งคน แล้วลองอีกครั้ง';return}
    const ref=faces[0].descriptor;
    if(register){
     gallery.get(id)?.fill(0);gallery.set(id,ref);notice.textContent='ลงทะเบียนแล้ว '+select.selectedOptions[0].text;return;
    }
    suggested=closest(api,ref,gallery);ref.fill(0);
    if(suggested==null){notice.textContent='ไม่พบชื่อที่ตรงชัดเจน กรุณาสแกนใหม่หรือเช็กด้วยมือ';return}
    const pupil=roster.find(s=>String(s.id)===suggested);
    match.textContent='ผลสแกนล่าสุด • '+pupil.full_name;match.hidden=false;
    confirm.textContent='ยืนยันมาเรียน • '+pupil.full_name;confirm.hidden=false;
    notice.textContent='ตรวจสอบชื่อและบุคคลก่อนกดยืนยัน';
   }catch{if(valid(token))notice.textContent='อ่านใบหน้าไม่ได้ กรุณาลองใหม่หรือเช็กด้วยมือ'}
   finally{if(epoch===token)enroll.disabled=scan.disabled=select.disabled=false}
  }
  enroll.onclick=()=>capture(true);scan.onclick=()=>capture(false);
  confirm.onclick=()=>{
   if(!active()||suggested==null)return;
   const changed=confirmPresent(suggested);clearSuggestion();
   notice.textContent=changed?'ยืนยันมาเรียนแล้ว รอกดบันทึกทั้งห้อง':'มีสถานะแล้ว หากต้องการแก้ไขให้เลือกด้วยมือ';
  };
  find('[data-stop]').onclick=stop;
 }
 window.RDFaceDaily={attach};
})();
