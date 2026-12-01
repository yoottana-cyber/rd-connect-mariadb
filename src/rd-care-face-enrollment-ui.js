/* RD Care — private, opt-in facial sample enrollment UI.
 * This feature does not perform facial identity matching. Camera capture is
 * intentionally manual and requires a single fresh detected face + consent. */
(function(){
 'use strict';
 const VERSION='face-enrollment-v4-one-step';
 let instance=null;
 const el=(tag,cls,value)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!==undefined)node.textContent=value;
  return node;
 };
 function reusableConsent(r,today){
  if(!r||!['approved','pending_review'].includes(r.status)||r.sample_present!==true)return null;
  const ref=String(r.consent_reference||'').trim(),signed=String(r.consent_date||'').slice(0,10),expires=String(r.expires_on||'').slice(0,10);
  if(!/^[a-zA-Z0-9ก-๙ _./-]{6,100}$/.test(ref)||!/^\d{4}-\d{2}-\d{2}$/.test(signed)||!/^\d{4}-\d{2}-\d{2}$/.test(expires)||signed>today||expires<=today||expires<=signed)return null;
  const a=Date.parse(signed),b=Date.parse(expires);
  if(!Number.isFinite(a)||!Number.isFinite(b)||b-a>366*86400000)return null;
  return {ref,signed,expires};
 }
 function mount({host,getCandidate,status,register,registerReady,recognitionStatus,preview,approve,revoke,prepareCapture,onCaptureMessage}={}){
  if(!host||typeof getCandidate!=='function'||typeof status!=='function'||
     typeof register!=='function'||typeof preview!=='function'||
     typeof approve!=='function'||typeof revoke!=='function')return;
  const oneStep=typeof registerReady==='function'&&typeof recognitionStatus==='function';
  const compact=!oneStep&&typeof prepareCapture==='function';
  const section=el('section','rd-face-enroll rd-face-pilot-card');
  section.setAttribute('aria-label','ลงทะเบียนใบหน้าแบบได้รับความยินยอม');
  section.innerHTML=[
   '<h3>บันทึกข้อมูลใบหน้านักเรียน — เฉพาะผู้ดูแลระบบ</h3>',
   '<p class="rd-face-enroll-warning">'+(oneStep?
    'ลงทะเบียนครั้งเดียวแล้วเปิดใช้การเสนอชื่อจากกล้องได้ทันที: ต้องมีเอกสารยินยอมครอบคลุมทั้งการเก็บภาพและการรู้จำใบหน้า เจ้าหน้าที่ตรวจว่าคนหน้ากล้องตรงกับทะเบียนก่อนบันทึก AI จะไม่เช็กชื่อเข้าเรียนอัตโนมัติ':
    'ข้อมูลใบหน้าเป็นข้อมูลอ่อนไหวของนักเรียน การบันทึกนี้จะจัดเก็บในฐานข้อมูลจริง ต้องมีหลักฐานความยินยอมที่ตรวจสอบได้จากผู้ปกครองและนักเรียนก่อนบันทึก และต้องมีช่องทางทางเลือกที่ไม่ใช้ใบหน้า ระบบนี้ยังไม่ใช่การรู้จำใบหน้าหรือเช็กชื่ออัตโนมัติ')+'</p>',
   '<p role="status" aria-live="polite" data-enroll-state>กำลังตรวจสิทธิ์และสถานะการบันทึก…</p>',
   '<p class="rd-face-enroll-record" data-enroll-record aria-live="polite"></p>',
   '<section class="rd-face-enroll-review" data-enroll-review hidden aria-label="ตรวจสอบและอนุมัติภาพใบหน้า">',
   '<h4>ตรวจสอบภาพใบหน้าก่อนอนุมัติ</h4>',
   '<p>เฉพาะ Admin เท่านั้นที่ดูภาพได้ ภาพเปิดเมื่อกดปุ่ม ไม่จัดเก็บในเบราว์เซอร์หลังเปลี่ยนนักเรียน</p>',
   '<button class="button secondary" type="button" data-enroll-preview>เปิดดูภาพใบหน้าที่บันทึก</button>',
   '<div data-enroll-preview-result hidden>',
   '<img data-enroll-preview-image alt="ภาพใบหน้าที่บันทึกจริง รอการตรวจยืนยันโดยเจ้าหน้าที่" width="240" height="240">',
   '<p>ตรวจว่าภาพชัดเจน ตรงกับนักเรียนที่เลือก และมีเอกสารความยินยอมจริงก่อนอนุมัติ</p>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-review-ack> ฉันตรวจภาพและข้อมูลนักเรียนตรงกันแล้ว</label>',
   '<button class="button" type="button" data-enroll-approve>ยืนยันและอนุมัติใบหน้า</button>',
   '</div>',
   '</section>',
   '<form data-enroll-form hidden autocomplete="off">',
   '<label>รหัสอ้างอิงหนังสือยินยอมที่ตรวจสอบแล้ว<input data-enroll-ref maxlength="100" minlength="6" required placeholder="CONSENT-2026-001"></label>',
   '<div class="rd-face-enroll-dates">',
   '<label>วันที่ลงนาม<input data-enroll-signed type="date" required></label>',
   '<label>สิ้นสุดความยินยอม<input data-enroll-expires type="date" required></label>',
   '</div>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-guardian required> ได้ตรวจหลักฐานความยินยอมของผู้ปกครองและสิทธิถอนความยินยอมแล้ว</label>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-student required> นักเรียนรับทราบและยินยอมต่อการจัดเก็บข้อมูลใบหน้าตามความเหมาะสม</label>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-purpose required> '+(oneStep?'ยืนยันว่าใช้เพื่อเก็บภาพและช่วยเสนอชื่อนักเรียนจากใบหน้า โดย AI ไม่ทำการเช็กชื่อเข้าเรียนอัตโนมัติ':'ยืนยันว่าใช้เพื่อบันทึกใบหน้าตามความยินยอม ไม่ใช้เช็กชื่อหรือระบุตัวตนโดยอัตโนมัติ')+'</label>',
   '<label class="rd-face-enroll-check" data-enroll-ready-label hidden><input type="checkbox" data-enroll-ready-confirm> ฉันตรวจสอบใบหน้าคนที่อยู่หน้ากล้องตรงกับนักเรียนที่เลือก และหนังสือยินยอมฉบับนี้ครอบคลุมการเก็บภาพและใช้ AI เสนอชื่อจากใบหน้าโดยเฉพาะ</label>',
   '<div class="rd-face-enroll-actions">',
   '<button class="button" type="submit" data-enroll-save>'+(oneStep?'ลงทะเบียนครั้งเดียว พร้อมใช้สแกนหน้า':'ถ่ายภาพและบันทึกลงฐานข้อมูล')+'</button>',
   '<button class="button secondary" type="button" data-enroll-revoke>ถอนทะเบียนและลบข้อมูลใบหน้า</button>',
   '</div>',
   '</form>',
   '<button class="button secondary rd-face-enroll-check-status" type="button" data-enroll-check>ตรวจสอบสถานะที่บันทึก</button>',
   '<small>'+(oneStep?'ถ่ายภาพใบหน้า 1 คน แล้วสร้างข้อมูลจำหน้าภายในอุปกรณ์และบันทึกทั้งสองอย่างเข้ารหัสในธุรกรรม MariaDB เดียว • พร้อมใช้เสนอชื่อหลังยืนยันสถานะ แต่ไม่ได้เช็กชื่อเข้าเรียนอัตโนมัติ':'ภาพตัวอย่างจะถูกครอปเฉพาะบริเวณใบหน้าที่ตรวจพบ 1 คน แล้วส่งผ่าน HTTPS เพื่อเข้ารหัสและจัดเก็บด้วยสถานะรอตรวจสอบ ไม่แสดงหรือดาวน์โหลดภาพจาก API')+'</small>'
  ].join('');
  const old=host.querySelector('[data-face-enroll-host]');
  old?.remove();
  const holder=el('div','');
  holder.setAttribute('data-face-enroll-host','');
  holder.append(section);
  host.append(holder);
  const current={host,section,getCandidate,status,register,registerReady,recognitionStatus,
    preview,approve,revoke,oneStep,recognitionReady:false,
    request:0,enabled:false,busy:false,studentId:null,reviewToken:null,reviewStudentId:null};
  instance=current;
  const q=x=>section.querySelector(x);
  q('[data-enroll-ready-label]').hidden=!oneStep;
  q('[data-enroll-ready-confirm]').required=oneStep;
  const message=(text,kind='info')=>{const n=q('[data-enroll-state]');n.textContent=text;n.dataset.kind=kind;if(compact&&typeof onCaptureMessage==='function')onCaptureMessage(text,kind)};
  let details=null,prepare=null,loadedConsent=false;
  if(compact){
   section.classList.add('rd-face-enroll-compact');
   q('.rd-face-enroll-warning').textContent='เก็บภาพเข้ารหัสเฉพาะผู้มีหลักฐานยินยอมจริง ไม่ใช้ระบุตัวบุคคลหรือเช็กชื่ออัตโนมัติ';
   const form=q('[data-enroll-form]');
   details=el('details','rd-faceapi-consent-details');details.open=true;
   details.append(el('summary','','ข้อมูลเอกสารยินยอม'));
   const ref=q('[data-enroll-ref]').closest('label');ref.before(details);details.append(ref,q('.rd-face-enroll-dates'));
   const fields=['guardian','student','purpose'].map(x=>q('[data-enroll-'+x+']'));
   const label=el('label','rd-face-enroll-check'),ack=el('input');ack.type='checkbox';ack.required=true;
   label.append(ack,document.createTextNode(' ตรวจหลักฐานยินยอมผู้ปกครองและนักเรียน แจ้งสิทธิถอน และยืนยันการเก็บภาพตามวัตถุประสงค์แล้ว'));
   fields[0].closest('label').before(label);
   for(const f of fields){f.required=false;f.closest('label').hidden=true}
   ack.addEventListener('change',()=>{for(const f of fields)f.checked=ack.checked});
   const save=q('[data-enroll-save]');save.hidden=true;
   prepare=el('button','button','เปิดกล้องเพื่อถ่ายและบันทึก');prepare.type='button';save.before(prepare);
   prepare.addEventListener('click',()=>{
    if(instance!==current||!current.enabled||current.busy)return;
    if(!form.checkValidity()){details.open=true;form.reportValidity();return}
    if(current.stored&&!window.confirm('ยืนยันถ่ายภาพใหม่แทนภาพเดิมหรือไม่?'))return;
    current.replaceConfirmed=current.stored;
    prepareCapture({student:selected(),submit:()=>{if(instance===current&&current.enabled&&!current.busy)form.requestSubmit()}});
   });
  }
  function selected(){
   if(instance!==current)return null;
   return current.getCandidate()?.student||null;
  }
  // Read-only verification after every write. The browser never receives a sample.
  async function refresh(expected=null){
   if(instance!==current)return false;
   const person=selected(),form=q('[data-enroll-form]');
   const n=++current.request;
   form.hidden=true;current.enabled=false;current.stored=false;current.recognitionReady=!oneStep;
   current.studentId=person?.id||null;
   current.reviewToken=null;current.reviewStudentId=null;
   q('[data-enroll-preview-image]').removeAttribute('src');
   q('[data-enroll-preview-result]').hidden=true;
   q('[data-enroll-review-ack]').checked=false;
   q('[data-enroll-review]').hidden=true;
   q('[data-enroll-record]').textContent='';
   if(!person){message('เลือกนักเรียนจากช่องค้นหาก่อนบันทึกใบหน้า');return false}
   message('กำลังตรวจสอบรายการในฐานข้อมูล…');
   try{
    const result=await current.status(person.id);
    if(instance!==current||n!==current.request)return false;
    if(!result?.enabled){
     message(result?.reason==='encryption_key_missing'?
      'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่ากุญแจเข้ารหัส RD_FACE_ENROLLMENT_KEY':
      'ยังไม่ได้เปิดระบบบันทึกใบหน้าที่เซิร์ฟเวอร์','warn');
     return false;
    }
    current.enabled=true;form.hidden=false;
    const ai=oneStep?await current.recognitionStatus(person.id):null;
    if(instance!==current||n!==current.request)return false;
    current.recognitionReady=!oneStep||
     (ai?.enabled===true&&ai.model_version==='human-faceres-3.3.6-1024-v2'&&ai.dimensions===1024);
    q('[data-enroll-save]').disabled=current.busy||!current.recognitionReady;
    const record=result.record;
    const pending=record?.status==='pending_review'&&record?.sample_present===true;
    const approved=record?.status==='approved'&&record?.sample_present===true;
    const stored=pending||approved;
    const deleted=record?.status==='revoked'&&record?.sample_present===false;
    q('[data-enroll-review]').hidden=!pending;
    current.stored=stored;
    if(compact&&!loadedConsent){
     loadedConsent=true;
     const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
     const date=Object.fromEntries(parts.map(p=>[p.type,p.value]));
     const saved=reusableConsent(record,date.year+'-'+date.month+'-'+date.day);
     if(saved){q('[data-enroll-ref]').value=saved.ref;q('[data-enroll-signed]').value=saved.signed;q('[data-enroll-expires]').value=saved.expires;details.open=false;details.querySelector('summary').textContent='ใช้ข้อมูลเอกสารเดิม • แตะเพื่อดูหรือแก้ไข'}
    }
    q('[data-enroll-revoke]').disabled=!stored||current.busy;
    q('[data-enroll-record]').textContent=stored?
     'มีภาพใบหน้าเข้ารหัสใน MariaDB • '+(approved?'อนุมัติแล้ว':'รอตรวจสอบ')+' • อ้างอิง '+String(record.consent_reference||'')+
      ' • หมดอายุ '+String(record.expires_on||'').slice(0,10):
     deleted?'ถอนทะเบียนแล้ว • ไม่เหลือภาพใบหน้าในตารางข้อมูลปัจจุบัน':
     'ยังไม่มีภาพใบหน้าที่บันทึกสำเร็จ';
    if(expected?.kind==='ready'){
     const ok=current.recognitionReady&&approved&&ai?.trained===true&&
      String(record.student_id)===String(expected.studentId)&&
      String(record.consent_reference)===expected.ref&&
      String(record.consent_date).slice(0,10)===expected.signed&&
      String(record.expires_on).slice(0,10)===expected.expires;
     message(ok?'ลงทะเบียนใบหน้าและสร้างข้อมูลจำหน้าสำเร็จ • พร้อมสแกนเพื่อเสนอชื่อทันที':
      'ยังยืนยันการลงทะเบียนและข้อมูลจำหน้าใน MariaDB ไม่ครบ • ตรวจสถานะก่อนกดซ้ำ',ok?'ok':'warn');
     return ok;
    }
    if(expected?.kind==='register'){
     const ok=stored&&String(record.student_id)===String(expected.studentId)&&
      String(record.consent_reference)===expected.ref&&
      String(record.consent_date).slice(0,10)===expected.signed&&
      String(record.expires_on).slice(0,10)===expected.expires;
     message(ok?'ยืนยันบันทึกใน MariaDB สำเร็จ • ข้อมูลใบหน้าเข้ารหัสแล้ว • สถานะรอตรวจสอบ':
      'เซิร์ฟเวอร์ตอบว่าบันทึกแล้ว แต่ตรวจสอบข้อมูลที่บันทึกกลับไม่ตรงกัน โปรดตรวจสอบก่อนทำซ้ำ',
      ok?'ok':'warn');
     return ok;
    }
    if(expected?.kind==='approve'){
     const ok=approved&&String(record.student_id)===String(expected.studentId);
     message(ok?'อนุมัติภาพใบหน้าเรียบร้อยแล้ว • บันทึกผลลง MariaDB พร้อมประวัติผู้อนุมัติ':
      'การอนุมัติยังไม่ได้รับการยืนยันจากฐานข้อมูล โปรดตรวจสถานะอีกครั้ง',ok?'ok':'warn');
     return ok;
    }
    if(expected?.kind==='revoke'){
     const ok=deleted&&String(record.student_id)===String(expected.studentId);
     message(ok?'ยืนยันถอนทะเบียนแล้ว • ลบตัวอย่างจากตารางปัจจุบันสำเร็จ':
      'ยังยืนยันการลบจากฐานข้อมูลไม่ได้ กรุณาตรวจสอบอีกครั้ง',ok?'ok':'warn');
     return ok;
    }
    message(oneStep&&!current.recognitionReady?
      'ยังไม่สามารถลงทะเบียนพร้อมสแกนได้ • ตรวจสถานะระบบจำหน้าและโมเดลด้านล่างก่อน':
     oneStep&&approved&&ai?.trained===true?
      'ลงทะเบียนแล้ว • พร้อมสแกนเพื่อเสนอชื่อโดยเจ้าหน้าที่ตรวจยืนยัน':
     oneStep&&approved&&ai?.trained!==true?
      'รูปใบหน้าอนุมัติแล้วแต่ยังไม่มีข้อมูลจำหน้า • ใช้ตัวเลือกสำหรับรูปเก่าด้านล่าง':
     approved?'อนุมัติข้อมูลใบหน้าแล้ว • ไม่ใช่การเปิดระบบรู้จำใบหน้าอัตโนมัติ':
     pending?'พบภาพที่บันทึกแล้ว • กดเปิดดูภาพเพื่อตรวจสอบและอนุมัติ':
     deleted?'ถอนทะเบียนแล้ว สามารถลงทะเบียนใหม่ได้เมื่อมีความยินยอม':
     'ยังไม่มีข้อมูลใบหน้าที่บันทึกสำเร็จ',stored?'ok':'info');
    return true;
   }catch{
    if(instance===current&&n===current.request)
     message(expected?'ตรวจสอบผลจากฐานข้อมูลไม่ได้ อย่ากดบันทึกซ้ำจนกว่าจะตรวจสอบสถานะ':
      'อ่านสถานะไม่ได้ กรุณาตรวจสิทธิ์และตาราง face_enrollments / face_enrollment_audit','warn');
    return false;
   }
  }
  function capture(candidate){
   if(!candidate?.student?.id||candidate.count!==1||
      Date.now()-candidate.detectedAt>1100||!candidate.video?.videoWidth)
    throw Error('ต้องเลือกนักเรียนและตรวจพบใบหน้าเพียง 1 คนอย่างต่อเนื่องก่อนถ่ายภาพ');
   const face=candidate.faces?.[0]?.boundingBox;
   if(!face||![face.x,face.y,face.width,face.height].every(Number.isFinite))
    throw Error('ยังไม่ได้รับตำแหน่งใบหน้าที่ตรวจจับได้');
   const video=candidate.video;
   const side=Math.max(face.width,face.height)*1.30;
   if(side<50)throw Error('ใบหน้าอยู่ไกลกล้องเกินไป กรุณาเข้ามาใกล้ขึ้น');
   const width=Math.min(side,video.videoWidth),height=Math.min(side,video.videoHeight);
   const sx=Math.max(0,Math.min(video.videoWidth-width,face.x+face.width/2-width/2));
   const sy=Math.max(0,Math.min(video.videoHeight-height,face.y+face.height/2-height/2));
   const canvas=document.createElement('canvas');
   canvas.width=240;canvas.height=240;
   const ctx=canvas.getContext('2d');
   if(!ctx)throw Error('ไม่สามารถเตรียมรูปตัวอย่างได้');
   ctx.drawImage(video,sx,sy,width,height,0,0,240,240);
   // toDataURL is used ONLY after explicit user submission, not continuously.
   const encoded=canvas.toDataURL('image/jpeg',0.68);
   canvas.width=0;canvas.height=0;
   if(!/^data:image\/jpeg;base64,/.test(encoded))throw Error('แปลงภาพ JPEG ไม่สำเร็จ');
   return encoded.split(',')[1];
  }
  // The preview is decrypted only after an explicit Admin click.
  q('[data-enroll-preview]').addEventListener('click',async()=>{
   const sid=current.studentId,nonce=current.request;
   if(instance!==current||current.busy||!sid)return;
   current.busy=true;
   q('[data-enroll-preview]').disabled=true;
   try{
    const result=await current.preview(sid);
    if(instance!==current||nonce!==current.request||String(current.studentId)!==String(sid))return;
    const raw=result?.sample_base64;
    if(String(result?.student_id)!==String(sid)||result.mime!=='image/jpeg'||
       typeof raw!=='string'||raw.length>260000||
       !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)||!result.review_token)
     throw Error('invalid_face_review_response');
    q('[data-enroll-preview-image]').src='data:image/jpeg;base64,'+raw;
    current.reviewToken=result.review_token;
    current.reviewStudentId=sid;
    q('[data-enroll-preview-result]').hidden=false;
    message('ภาพเปิดให้ตรวจสอบแล้ว • โปรดยืนยันว่าเป็นนักเรียนที่เลือกและได้รับความยินยอม');
   }catch{
    if(instance===current&&nonce===current.request){
     current.reviewToken=null;current.reviewStudentId=null;
     q('[data-enroll-preview-image]').removeAttribute('src');
     q('[data-enroll-preview-result]').hidden=true;
     message('เปิดภาพที่บันทึกไม่ได้ หรือสถานะ/สิทธิ์ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง','warn');
    }
   }finally{
    current.busy=false;
    if(instance===current)q('[data-enroll-preview]').disabled=false;
   }
  });
  q('[data-enroll-approve]').addEventListener('click',async()=>{
   const sid=current.studentId,nonce=current.request,token=current.reviewToken;
   if(instance!==current||current.busy||!sid||!token||
      String(current.reviewStudentId)!==String(sid))return;
   if(!q('[data-enroll-review-ack]').checked){
    message('โปรดยืนยันว่าตรวจภาพและตัวนักเรียนตรงกันแล้ว','warn');return;
   }
   if(!window.confirm('ยืนยันอนุมัติภาพใบหน้าของนักเรียนรายนี้ หลังตรวจความยินยอมและรูปภาพจริงแล้วหรือไม่?'))return;
   current.busy=true;
   q('[data-enroll-approve]').disabled=true;
   try{
    const result=await current.approve({student_id:sid,review_token:token});
    if(instance!==current||nonce!==current.request)return;
    if(result?.ok!==true||result?.status!=='approved'||
       String(result.student_id)!==String(sid)){
     message('เซิร์ฟเวอร์ไม่ยืนยันการอนุมัติ โปรดตรวจสอบสถานะ','warn');return;
    }
    await refresh({kind:'approve',studentId:sid});
   }catch{
    if(instance===current&&nonce===current.request)
     message('ไม่สามารถยืนยันการอนุมัติ กรุณากดตรวจสอบสถานะก่อนทำซ้ำ','warn');
   }finally{
    current.busy=false;
    if(instance===current)q('[data-enroll-approve]').disabled=false;
   }
  });
  q('[data-enroll-form]').addEventListener('submit',async event=>{
   event.preventDefault();
   if(instance!==current||current.busy||!current.enabled||
      (oneStep&&!current.recognitionReady))return;
   const before=current.getCandidate(),person=before?.student;
   if(!person||person.id!==current.studentId){message('ข้อมูลนักเรียนเปลี่ยน กรุณาเลือกใหม่','warn');return}
   if(current.stored&&(compact?!current.replaceConfirmed:!window.confirm('นักเรียนมีข้อมูลใบหน้าบันทึกอยู่แล้ว ยืนยันบันทึกภาพใหม่แทนข้อมูลเดิมหรือไม่?')))return;
   current.busy=true;
   q('[data-enroll-save]').disabled=true;
   q('[data-enroll-revoke]').disabled=true;
   if(prepare)prepare.disabled=true;
   let sent=false;
   try{
    const sample_base64=capture(before);
    const payload={
     student_id:person.id,consent_reference:q('[data-enroll-ref]').value.trim(),
     consent_date:q('[data-enroll-signed]').value,
     expires_on:q('[data-enroll-expires]').value,
     guardian_consent_verified:q('[data-enroll-guardian]').checked,
     student_assent_verified:q('[data-enroll-student]').checked,
     purpose_acknowledged:q('[data-enroll-purpose]').checked,
     sample_base64
    };
    if(!payload.guardian_consent_verified||!payload.student_assent_verified||
       !payload.purpose_acknowledged)throw Error('ต้องตรวจสอบหลักฐานและยืนยันความยินยอมก่อน');
    if(oneStep){
     const verified=q('[data-enroll-ready-confirm]').checked;
     if(!verified)throw Error('ต้องตรวจตัวนักเรียน และยืนยันว่าเอกสารยินยอมครอบคลุมการรู้จำใบหน้าก่อน');
     message('กำลังสร้างข้อมูลจำหน้าจากภาพที่ถ่ายในอุปกรณ์…');
     const embedding=await window.RDFaceRecognitionUI?.extractFromJpeg?.(sample_base64);
     if(!Array.isArray(embedding)||embedding.length!==1024)
      throw Error('ไม่สามารถสร้างข้อมูลจำหน้าได้ กรุณาตรวจไฟล์โมเดล Human');
     Object.assign(payload,{
      model_version:'human-faceres-3.3.6-1024-v2',embedding,
      operator_identity_verified:verified,combined_purpose_document_verified:verified,
      recognition_consent_reference:payload.consent_reference,
      recognition_consent_date:payload.consent_date,
      recognition_expires_on:payload.expires_on,
      recognition_guardian_consent_verified:payload.guardian_consent_verified&&verified,
      recognition_student_assent_verified:payload.student_assent_verified&&verified,
      recognition_purpose_acknowledged:verified
     });
    }
    if(instance!==current||current.getCandidate()?.student?.id!==person.id)
     throw Error('ข้อมูลนักเรียนเปลี่ยน กรุณาลองใหม่');
    message(oneStep?'กำลังบันทึกรูปและข้อมูลจำหน้าเข้ารหัสใน MariaDB พร้อมกัน…':
     'กำลังส่งข้อมูลใบหน้าแบบเข้ารหัสเพื่อบันทึกจริง…');
    sent=true; // The server may commit even if its response is lost. Never retry automatically.
    const result=oneStep?await current.registerReady(payload):await current.register(payload);
    if(instance!==current)return;
    if(result?.ok!==true||result?.status!==(oneStep?'approved':'pending_review')||
       (oneStep&&result.trained!==true)||String(result.student_id)!==String(person.id)){
     message('เซิร์ฟเวอร์ไม่ยืนยันการบันทึก กรุณากดตรวจสอบสถานะก่อนทำซ้ำ','warn');
     return;
    }
    await refresh({kind:oneStep?'ready':'register',studentId:person.id,
     ref:payload.consent_reference,signed:payload.consent_date,expires:payload.expires_on});
   }catch(error){
    if(instance===current){
     const reason=String(error?.message||'unknown');
     const guidance={
      face_descriptor_missing:'ตรวจพบใบหน้าแต่ Human FaceRes ไม่ส่งข้อมูลจำหน้า • ตรวจว่าโมเดล faceres.json/bin โหลดครบ และกล้องเห็นใบหน้าเดียวชัดเจน',
      face_descriptor_dimension_mismatch:'จำนวนข้อมูลจำหน้าไม่ตรงกับ Human FaceRes 1,024 ค่า • Deploy JavaScript และโมเดลรุ่นเดียวกัน จากนั้นรีเฟรชหน้าเว็บ',
      face_descriptor_invalid_values:'ข้อมูลจำหน้าจากโมเดลมีค่าผิดปกติ • กรุณาเปิดกล้องใหม่และตรวจไฟล์โมเดล',
      face_count_not_one:'ต้องมีใบหน้าชัดเจนเพียงคนเดียวในภาพเพื่อสร้างข้อมูลจำหน้า',
      face_recognition_library_invalid:'ไฟล์ Human ที่โหลดไม่ใช่ไลบรารีที่รองรับ • ตรวจ human.js บนเซิร์ฟเวอร์'
     };
     message(sent?
      'ไม่สามารถยืนยันผลบันทึก กรุณากดตรวจสอบสถานะก่อนส่งข้อมูลอีกครั้ง':
      (guidance[reason]||'ไม่สามารถเตรียมภาพเพื่อบันทึก: '+reason.slice(0,110)),'warn');
    }
   }finally{
    current.busy=false;
    if(prepare)prepare.disabled=false;
    if(instance===current){
     q('[data-enroll-save]').disabled=!current.enabled||(oneStep&&!current.recognitionReady);
     q('[data-enroll-revoke]').disabled=!current.enabled||!current.stored;
    }
   }
  });
  q('[data-enroll-revoke]').addEventListener('click',async()=>{
   if(instance!==current||current.busy||!current.studentId||!current.enabled)return;
   const id=current.studentId;
   if(!window.confirm('ยืนยันถอนทะเบียนและลบข้อมูลใบหน้าของนักเรียนรายนี้จากตารางปัจจุบัน?'))return;
   current.busy=true;
   q('[data-enroll-save]').disabled=true;
   q('[data-enroll-revoke]').disabled=true;
   try{
    const result=await current.revoke({student_id:id});
    if(instance!==current)return;
    if(result?.status!=='revoked'||String(result.student_id)!==String(id)){
     message('เซิร์ฟเวอร์ไม่ยืนยันการถอนทะเบียน กรุณากดตรวจสอบสถานะ','warn');
     return;
    }
    await refresh({kind:'revoke',studentId:id});
   }catch(error){
    if(instance===current)message('ยังไม่ยืนยันการถอนทะเบียน กรุณาตรวจสอบสถานะก่อนทำซ้ำ','warn');
   }finally{
    current.busy=false;
    if(prepare)prepare.disabled=false;
    if(instance===current){
     q('[data-enroll-save]').disabled=!current.enabled||(oneStep&&!current.recognitionReady);
     q('[data-enroll-revoke]').disabled=!current.enabled||!current.stored;
    }
   }
  });
  q('[data-enroll-check]').addEventListener('click',()=>{
   if(instance===current&&!current.busy)void refresh();
  });
  current.refresh=refresh;
  void refresh();
  return {refresh,stop:()=>{if(instance===current)instance=null}};
 }
 function stop(){instance=null}
 window.RDFaceEnrollmentUI=Object.freeze({mount,stop,refresh:()=>instance?.refresh?.(),VERSION});
})();
