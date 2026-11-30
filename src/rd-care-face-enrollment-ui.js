/* RD Care — private, opt-in facial sample enrollment UI.
 * This feature does not perform facial identity matching. Camera capture is
 * intentionally manual and requires a single fresh detected face + consent. */
(function(){
 'use strict';
 const VERSION='face-enrollment-v1';
 let instance=null;
 const el=(tag,cls,value)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!==undefined)node.textContent=value;
  return node;
 };
 function mount({host,getCandidate,status,register,revoke}={}){
  if(!host||typeof getCandidate!=='function'||typeof status!=='function'||
     typeof register!=='function'||typeof revoke!=='function')return;
  const section=el('section','rd-face-enroll rd-face-pilot-card');
  section.setAttribute('aria-label','ลงทะเบียนใบหน้าแบบได้รับความยินยอม');
  section.innerHTML=[
   '<h3>ลงทะเบียนตัวอย่างใบหน้า — เฉพาะผู้ดูแลระบบ</h3>',
   '<p class="rd-face-enroll-warning">ข้อมูลใบหน้าเป็นข้อมูลอ่อนไหวของนักเรียน ต้องมีหลักฐานความยินยอมที่ตรวจสอบได้จากผู้ปกครอง และการยินยอมของนักเรียนก่อนบันทึก ไม่ใช่ระบบเช็กชื่อหรือรู้จำใบหน้าอัตโนมัติ</p>',
   '<p role="status" aria-live="polite" data-enroll-state>กำลังตรวจสิทธิ์และสถานะการลงทะเบียน…</p>',
   '<form data-enroll-form hidden autocomplete="off">',
   '<label>รหัสอ้างอิงหนังสือยินยอมที่ตรวจสอบแล้ว<input data-enroll-ref maxlength="100" minlength="6" required placeholder="CONSENT-2026-001"></label>',
   '<div class="rd-face-enroll-dates">',
   '<label>วันที่ลงนาม<input data-enroll-signed type="date" required></label>',
   '<label>สิ้นสุดความยินยอม<input data-enroll-expires type="date" required></label>',
   '</div>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-guardian required> ได้ตรวจหลักฐานความยินยอมของผู้ปกครองและสิทธิถอนความยินยอมแล้ว</label>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-student required> นักเรียนรับทราบและยินยอมต่อการทดลองตามความเหมาะสม</label>',
   '<label class="rd-face-enroll-check"><input type="checkbox" data-enroll-purpose required> ยืนยันว่าใช้เพื่อลงทะเบียนแบบรอตรวจสอบ ไม่ใช้เช็กชื่อหรือระบุตัวตนโดยอัตโนมัติ</label>',
   '<div class="rd-face-enroll-actions">',
   '<button class="button" type="submit" data-enroll-save>ถ่ายภาพและลงทะเบียน (เข้ารหัส)</button>',
   '<button class="button secondary" type="button" data-enroll-revoke>ถอนการลงทะเบียนและลบตัวอย่าง</button>',
   '</div>',
   '</form>',
   '<small>ภาพตัวอย่างจะถูกครอปเฉพาะบริเวณใบหน้าที่ตรวจพบ 1 คน แล้วส่งผ่าน HTTPS เพื่อเข้ารหัสและจัดเก็บด้วยสถานะรอตรวจสอบ ไม่แสดงหรือดาวน์โหลดภาพจาก API</small>'
  ].join('');
  const old=host.querySelector('[data-face-enroll-host]');
  old?.remove();
  const holder=el('div','');
  holder.setAttribute('data-face-enroll-host','');
  holder.append(section);
  host.append(holder);
  const current={host,section,getCandidate,status,register,revoke,
    request:0,enabled:false,busy:false,studentId:null};
  instance=current;
  const q=x=>section.querySelector(x);
  const message=(text,kind='info')=>{const n=q('[data-enroll-state]');n.textContent=text;n.dataset.kind=kind};
  function selected(){
   if(instance!==current)return null;
   return current.getCandidate()?.student||null;
  }
  async function refresh(){
   if(instance!==current)return;
   const person=selected(),form=q('[data-enroll-form]');
   const n=++current.request;
   form.hidden=true;current.enabled=false;current.studentId=person?.id||null;
   if(!person){message('เลือกนักเรียนจากช่องค้นหาด้านบนก่อนลงทะเบียน');return}
   message('กำลังตรวจการเปิดใช้และประวัติการลงทะเบียน…');
   try{
    const result=await current.status(person.id);
    if(instance!==current||n!==current.request)return;
    if(!result?.enabled){
     message(result?.reason==='encryption_key_missing'?
      'ผู้ดูแลยังไม่ได้ตั้งค่ากุญแจเข้ารหัสสำหรับการลงทะเบียน':
      'ระบบลงทะเบียนใบหน้ายังไม่ได้เปิดใช้งานโดยผู้ดูแลระบบ','warn');
     return;
    }
    current.enabled=true;form.hidden=false;
    const record=result.record;
    message(record?.status==='pending_review'?
     'มีตัวอย่างใบหน้ารอตรวจสอบแล้ว • ลงทะเบียนซ้ำจะเปลี่ยนเป็นตัวอย่างใหม่':
     record?.status==='revoked'?'เคยถอนการลงทะเบียนแล้ว สามารถขอความยินยอมและลงทะเบียนใหม่ได้':
     'ยังไม่ลงทะเบียนตัวอย่างใบหน้าของนักเรียนรายนี้','ok');
    q('[data-enroll-revoke]').disabled=record?.status!=='pending_review';
   }catch(error){
    if(instance===current&&n===current.request)
     message('ไม่สามารถอ่านสถานะได้ กรุณาตรวจสิทธิ์ แผนการย้ายฐานข้อมูล และการตั้งค่าระบบ','warn');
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
  q('[data-enroll-form]').addEventListener('submit',async event=>{
   event.preventDefault();
   if(instance!==current||current.busy||!current.enabled)return;
   const before=current.getCandidate(),person=before?.student;
   if(!person||person.id!==current.studentId){message('ข้อมูลนักเรียนเปลี่ยน กรุณาเลือกใหม่','warn');return}
   current.busy=true;q('[data-enroll-save]').disabled=true;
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
    if(instance!==current||current.getCandidate()?.student?.id!==person.id)
     throw Error('ข้อมูลนักเรียนเปลี่ยน กรุณาลองใหม่');
    const result=await current.register(payload);
    if(instance!==current)return;
    message(result?.status==='pending_review'?
     'ลงทะเบียนแบบเข้ารหัสแล้ว • อยู่ระหว่างรอตรวจสอบ และยังไม่เปิดจดจำใบหน้า':
     'ระบบตอบกลับโดยไม่ยืนยันสถานะ กรุณาตรวจสอบก่อนทำซ้ำ','ok');
    await refresh();
   }catch(error){
    if(instance===current)message('ไม่สามารถลงทะเบียน: '+String(error?.message||'unknown').slice(0,140),'warn');
   }finally{
    current.busy=false;
    if(instance===current)q('[data-enroll-save]').disabled=false;
   }
  });
  q('[data-enroll-revoke]').addEventListener('click',async()=>{
   if(instance!==current||current.busy||!current.studentId||!current.enabled)return;
   const id=current.studentId;
   if(!window.confirm('ยืนยันถอนทะเบียนและลบตัวอย่างใบหน้าของนักเรียนรายนี้?'))return;
   current.busy=true;
   try{
    await current.revoke({student_id:id});
    if(instance===current){message('ถอนทะเบียนและลบภาพตัวอย่างที่เข้ารหัสแล้ว','ok');await refresh()}
   }catch(error){if(instance===current)message('ถอนทะเบียนไม่สำเร็จ: '+String(error?.message||'unknown').slice(0,120),'warn')}
   finally{current.busy=false}
  });
  current.refresh=refresh;
  void refresh();
  return {refresh,stop:()=>{if(instance===current)instance=null}};
 }
 function stop(){instance=null}
 window.RDFaceEnrollmentUI=Object.freeze({mount,stop,refresh:()=>instance?.refresh?.(),VERSION});
})();
