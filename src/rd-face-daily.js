// Volunteer pilot. Descriptors stay in this view's memory until the camera closes.
(function(){
 'use strict';
 const assets=new URL('faceapi-assets/',document.currentScript.src);
 // Private, cookie-guarded student portrait API (same base as the photo add-on).
 const photoBase=new URL('.',document.currentScript.src).pathname.replace(/\/original-ui\/$/,'/');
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
   let ready=false;
   for(const backend of ['webgl','cpu']){
    try{
     if(await api.tf.setBackend(backend)){await api.tf.ready();ready=true;break}
    }catch{/* Try the next available backend. */}
   }
   if(!ready)throw Error('เริ่มระบบประมวลผล FaceAPI ไม่สำเร็จ ลองใช้เบราว์เซอร์อื่น');
   for(const [net,file] of [[api.nets.tinyFaceDetector,'tiny_face_detector_model'],
    [api.nets.faceLandmark68TinyNet,'face_landmark_68_tiny_model'],[api.nets.faceRecognitionNet,'face_recognition_model']]){
    try{if(!net.isLoaded)await net.loadFromUri(assets.href)}
    catch{throw Error('โหลดโมเดล '+file+' ไม่สำเร็จ ให้ผู้ดูแลตรวจไฟล์ manifest และ .bin ใน faceapi-assets')}
   }
   return api;
  })().catch(error=>{modelLoad=null;throw error});
  return modelLoad;
 }
 function storeError(error){
  const code=error.errorCode||error.message;
  const known={
   face_enrollment_key_missing:'บริการ Node.js อ่าน RD_FACE_ENROLLMENT_KEY ไม่ได้ หรือค่าไม่ใช่เลขฐานสิบหก 64 ตัว ตรวจคีย์เดิมแล้วรีสตาร์ตบริการ',
   daily_face_table_missing:'ไม่พบตารางที่ใช้ตรวจใบหน้า ตรวจ face_daily_templates ในฐานข้อมูลของ RD Care และนำเข้า db/face_daily_templates.sql หากยังไม่มี',
   gate_schema_missing:'กรุณานำเข้า db/gate_arrivals.sql ก่อนเปิดจุดสแกน',
   daily_face_schema_mismatch:'คอลัมน์ตารางไม่ตรงกับรุ่นที่ติดตั้ง ให้ผู้ดูแลเทียบกับ db/face_daily_templates.sql',
   daily_face_db_access_denied:'บัญชี MariaDB ของ RD Care ไม่มีสิทธิ์อ่านตารางที่ใช้ตรวจใบหน้า',
   not_assigned:'บัญชีนี้ไม่ได้รับมอบหมายให้เช็กชื่อรายวันของห้องที่เลือก',
   forbidden:'บัญชีนี้ไม่มีสิทธิ์เปิดทะเบียนใบหน้าของห้องนี้',
   csrf_required:'กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
   legacy_api_not_yet_mapped:'อัปเดต src/legacy-compat-preview.js บนเซิร์ฟเวอร์แล้วโหลดหน้าใหม่',
   unknown_api:'บริการยังไม่รู้จัก API ฐานข้อมูลใบหน้า ตรวจรุ่น src/server.cjs และรีสตาร์ต Node.js'
  };
  if(Object.hasOwn(known,code))return known[code]+' ('+code+')';
  if(error.httpStatus===401)return 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่';
  const label=/^[a-zA-Z0-9_-]{1,64}$/.test(code)?' • '+code:'';
  return 'ตรวจฐานข้อมูลใบหน้าไม่สำเร็จ'+(error.httpStatus?' • HTTP '+error.httpStatus:' • ตรวจการเชื่อมต่อ')+label+' ดูผลคำขอ daily-face/status';
 }
 // Decode a still image without blob: URLs (CSP img-src allows only 'self' and data:).
 function readImage(blob){
  const viaDataUrl=()=>new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onerror=()=>reject(Error('อ่านไฟล์รูปไม่ได้'));
   reader.onload=()=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(Error('เบราว์เซอร์เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP'));
    image.src=reader.result;
   };
   reader.readAsDataURL(blob);
  });
  return typeof createImageBitmap==='function'?createImageBitmap(blob).catch(viaDataUrl):viaDataUrl();
 }
 // Exactly one clear face is required. Only the 128-value descriptor leaves this
 // function; the photo itself is never uploaded or kept by the registration.
 async function photoFace(api,source,preview){
  const width=source.width||source.naturalWidth,height=source.height||source.naturalHeight;
  if(!width||!height)throw Error('อ่านขนาดรูปไม่ได้');
  const scale=Math.min(1,1024/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
  source.close?.();
  try{
   const faces=await api.detectAllFaces(canvas,new api.TinyFaceDetectorOptions({inputSize:512,scoreThreshold:0.5}))
    .withFaceLandmarks(true).withFaceDescriptors();
   if(!faces.length)throw Error('ไม่พบใบหน้าในรูป ใช้รูปหน้าตรงที่เห็นใบหน้าชัดเจน');
   if(faces.length>1){faces.forEach(face=>face.descriptor.fill(0));throw Error('พบ '+faces.length+' ใบหน้าในรูป ใช้รูปที่มีนักเรียนคนเดียว')}
   const face=faces[0],box=face.detection.box;
   if(box.width<64||box.height<64){face.descriptor.fill(0);throw Error('ใบหน้าในรูปเล็กหรือไม่ชัดพอ ใช้รูปที่ใกล้ใบหน้ามากขึ้น')}
   const side=Math.min(Math.max(box.width,box.height)*1.4,canvas.width,canvas.height);
   const sx=Math.max(0,Math.min(canvas.width-side,box.x+box.width/2-side/2));
   const sy=Math.max(0,Math.min(canvas.height-side,box.y+box.height/2-side/2));
   const context=preview.getContext('2d');
   context.clearRect(0,0,preview.width,preview.height);
   context.drawImage(canvas,sx,sy,side,side,0,0,preview.width,preview.height);
   const descriptor=face.descriptor.slice();face.descriptor.fill(0);
   return descriptor;
  }finally{canvas.width=canvas.height=0}
 }
 function closest(api,descriptor,gallery){
  const scores=Array.from(gallery,([id,ref])=>({id,d:api.euclideanDistance(descriptor,ref)}))
   .filter(item=>Number.isFinite(item.d)).sort((a,b)=>a.d-b.d);
  if(!scores.length||scores[0].d>0.45||scores[1]&&scores[1].d-scores[0].d<0.08)return null;
  return scores[0].id;
 }
 function gateDashboard(panel,body,notice,request){
  panel.classList.add('rd-gate');
  const layout=document.createElement('div');
  layout.innerHTML=`<div class="gate-grid"><section class="gate-main"><h3>กล้องหน้าโรงเรียน</h3><div class="gate-idle">เปิดกล้องเพื่อเริ่มสแกน</div><div class="gate-toolbar"></div></section><aside class="gate-side">
  <div class="gate-card gate-clock"><time></time><span></span></div>
  <section class="gate-card gate-latest"><h3>บันทึกล่าสุด</h3><strong>รอการสแกน</strong><small></small></section>
  <section class="gate-card gate-list"><h3>เข้าโรงเรียนวันนี้ <span data-total>—</span></h3><span data-empty>กำลังโหลดยอดวันนี้</span><ul class="gate-feed"></ul></section>
  </aside></div>`;
  const toolbar=layout.querySelector('.gate-toolbar');
  toolbar.append(panel.querySelector('[data-facing]').parentElement,panel.querySelector('[data-usb]'),panel.querySelector('[data-open]'));
  const manual=document.createElement('section'),toggle=document.createElement('button');
  manual.className='gate-manual';manual.hidden=true;
  toggle.type='button';toggle.className='gate-manual-toggle';toggle.textContent='บันทึกด้วยมือ';
  toggle.setAttribute('aria-expanded','false');
  toolbar.append(toggle);
  toggle.onclick=()=>{
   manual.hidden=!manual.hidden;
   toggle.setAttribute('aria-expanded',String(!manual.hidden));
   if(!manual.hidden)input.focus();
  };
  manual.innerHTML='<form><label>เลขประจำตัวนักเรียน 5 หลัก <input name="student_no" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required autocomplete="off"></label> <button type="submit">ค้นหา</button></form><p role="status"></p><button type="button" hidden>ยืนยันบันทึกเข้าโรงเรียน</button>';

  const form=manual.querySelector('form'),input=form.elements.student_no,feedback=manual.querySelector('p'),confirm=manual.lastElementChild;
  let selected=null,sequence=0;
  input.oninput=()=>{sequence++;selected=null;confirm.hidden=true;feedback.textContent=''};
  form.onsubmit=async event=>{
   event.preventDefault();
   if(input.disabled||!form.reportValidity())return;
   const ticket=++sequence,code=input.value;
   selected=null;confirm.hidden=true;feedback.textContent='กำลังค้นหา…';
   try{
    const {student}=await request('lookup',{student_no:code});
    if(ticket!==sequence)return;
    if(!student){feedback.textContent='ไม่พบรายชื่อที่ยืนยันได้ กรุณาตรวจเลขประจำตัว';return}
    const name=student.full_name+' • '+student.label;
    feedback.textContent=name+(student.arrived_time?' • เข้าแล้ว '+student.arrived_time+' น.':'');
    selected={id:student.id,code,name};confirm.hidden=!!student.arrived_time;
   }catch{if(ticket===sequence)feedback.textContent='ค้นหาไม่ได้ กรุณาลองอีกครั้ง'}
  };
  confirm.onclick=async()=>{
   if(!selected||confirm.disabled)return;
   const {id,code,name}=selected;
   input.disabled=confirm.disabled=true;
   try{
    const result=await request('manual-arrive',{student_id:id,student_no:code});
    feedback.textContent=name+' • '+(result.already?'เข้าแล้ว ':'บันทึกแล้ว ')+result.time+' น.'+
     (result.status?' • รายวัน: '+({present:'มา',late:'สาย',absent:'ขาด',leave:'ลา'}[result.status]||result.status):' • หลังเวลาเกณฑ์ กรุณาตรวจที่เมนูมาสาย');
    void refresh();
   }catch{feedback.textContent='ยังยืนยันผลไม่ได้ กรุณาค้นหารหัสอีกครั้งเพื่อตรวจเวลาเข้า'}
   finally{selected=null;confirm.hidden=true;confirm.disabled=input.disabled=false;input.focus();input.select()}
  };
  const idle=layout.querySelector('.gate-idle');
  idle.before(toolbar,manual);
  idle.after(body,notice);
  panel.append(layout);
  const clock=layout.querySelector('time'),latest=layout.querySelector('.gate-latest'),feed=layout.querySelector('ul'),empty=layout.querySelector('[data-empty]');
  const review=document.createElement('details'),queue=document.createElement('div'),message=document.createElement('p');
  review.className='gate-card gate-review';review.hidden=true;review.innerHTML='<summary>ตรวจคำขอแก้ไขเวลาเข้า</summary>';review.append(queue);
  layout.querySelector('.gate-side').append(review,message);
  async function report(id,name,time,day){
   const code=window.prompt('แจ้งสแกนผิดคน: '+name+' • '+time+' น.\nเลขประจำตัว 5 หลักของนักเรียนที่เข้าจริง');
   if(!code)return;
   try{
    const {student}=await request('lookup',{student_no:code.trim()});
    if(!student||String(student.id)===String(id)){message.textContent='กรุณาตรวจรหัสนักเรียนที่เข้าจริง';return}
    const reason=window.prompt('แจ้งแก้จาก '+name+' เป็น '+student.full_name+' • '+student.label+'\nระบุเหตุผลเพื่อส่งให้ผู้ดูแลตรวจสอบ');
    if(!reason?.trim())return;
    await request('report',{id,day,time,code:code.trim(),reason:reason.trim()});
    message.textContent='ส่งคำขอแล้ว • รอผู้ดูแลตรวจสอบ';
    if(review.open)void loadQueue();
   }catch{message.textContent='ส่งคำขอไม่ได้ กรุณาตรวจรายการและคำขอที่รอตรวจ'}
  }
  async function loadQueue(){
   try{
    const {items}=await request('reviews',{});queue.replaceChildren();
    if(!items.length)queue.textContent='ไม่มีคำขอรอตรวจ';
    for(const r of items){
     const entry=document.createElement('p');
     entry.textContent=r.day+' • '+r.arrived_time+' • '+r.original_name+' ('+r.original_no+') → '+r.corrected_name+' ('+r.corrected_no+') • '+r.reason+' • สถานะรายวันเดิม: '+(r.daily_status||'ยังไม่มี')+' ';
     for(const [decision,label] of [['approved','อนุมัติ'],['rejected','ปฏิเสธ']]){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.onclick=async()=>{
       if(!window.confirm(label+'คำขอนี้? เมื่ออนุมัติ ให้ตรวจหลักฐานช่องทางอื่นก่อนแก้สถานะรายวันของคนเดิมในเมนูเช็กชื่อรายวัน'))return;
       button.disabled=true;
       try{await request('resolve',{id:r.id,decision});await loadQueue();if(archive.open){void showRecords(0);void showHistory(0)}void refresh()}
       catch{button.disabled=false;message.textContent='ดำเนินการไม่ได้ กรุณาเปิดรายการตรวจอีกครั้ง'}
      };
      entry.append(button);
     }
     queue.append(entry);
    }
   }catch{queue.textContent='โหลดคำขอไม่ได้ ตรวจสิทธิ์และตาราง gate_corrections'}
  }
  review.ontoggle=()=>{if(review.open)void loadQueue()};
  const archive=document.createElement('details');
  archive.className='gate-card gate-archive';
  archive.innerHTML='<summary>ค้นหาเวลาเข้าและประวัติการแก้ไข</summary><form><label>วันที่เข้า <input type="date" name="day"></label> <label>ห้องเรียน <input name="room" maxlength="80" placeholder="เช่น ม.3/8"></label> <label>ชื่อหรือรหัสนักเรียน <input name="term" maxlength="120" placeholder="ค้นหาชื่อหรือเลขประจำตัว"></label> <button>ค้นหา</button></form>';
  layout.append(archive);
  const filters=archive.querySelector('form'),dateInput=filters.elements.day;
  let applied={},archiveLoaded=false;
  const shortDate=new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeZone:'UTC'});
  function archiveText(tag,value){
   const element=document.createElement(tag);
   element.textContent=value;
   return element;
  }
  function archiveSection(view,title){
   const section=document.createElement('section'),heading=document.createElement('h4'),results=document.createElement('ol');
   const note=document.createElement('p'),prev=document.createElement('button'),next=document.createElement('button');
   heading.textContent=title;note.setAttribute('role','status');
   prev.textContent='ก่อนหน้า';next.textContent='ถัดไป';
   const header=document.createElement('header'),pager=document.createElement('div');
   section.className='archive-section';pager.className='archive-pages';pager.hidden=true;
   header.append(heading,note);pager.append(prev,next);
   section.append(header,results,pager);archive.append(section);
   let page=0,serial=0;
   async function show(index){
    const ticket=++serial;
    section.hidden=view==='history'&&review.hidden;
    if(section.hidden)return;
    pager.hidden=true;prev.disabled=next.disabled=true;results.replaceChildren();note.textContent='กำลังค้นหา…';
    try{
     const data=await request('status',{...applied,view,page:index});
     if(ticket!==serial||disposed)return;
     page=index;
     note.textContent=data.items.length?'หน้า '+(page+1):'ไม่พบรายการตามเงื่อนไข';
     results.start=page*50+1;
     for(const row of data.items){
      const item=document.createElement('li');
      const stamp=document.createElement('div'),person=document.createElement('div');
      stamp.className='archive-stamp';person.className='archive-person';
      stamp.append(archiveText('strong',row.time),archiveText('small',shortDate.format(new Date(row.day+'T00:00:00Z'))));
      item.append(stamp,person);
      if(view==='history'){
       person.append(archiveText('strong',row.original_name+' ('+row.original_no+') → '+row.corrected_name+' ('+row.corrected_no+')'),
        archiveText('small','เหตุผล '+row.reason+' • ผู้ตรวจ '+(row.reviewer||row.reviewed_by||'—')));
       const decision=archiveText('span',row.decision==='approved'?'อนุมัติ':'ปฏิเสธ');
       decision.className='archive-decision';decision.dataset.decision=row.decision;item.append(decision);
      }else{
       person.append(archiveText('strong',row.name),archiveText('small',[row.room,'รหัส '+row.student_no].filter(Boolean).join(' • ')));
       const button=archiveText('button','แจ้งผิดคน');button.type='button';
       button.onclick=()=>report(row.id,row.name,row.time,row.day);item.append(button);
      }
      results.append(item);
     }
     prev.disabled=page===0;next.disabled=!data.more;pager.hidden=page===0&&!data.more;
    }catch{if(ticket===serial)note.textContent='โหลดรายการไม่ได้ กรุณากดค้นหาอีกครั้ง'}
   }
   prev.onclick=()=>show(page-1);next.onclick=()=>show(page+1);
   return show;
  }
  const showRecords=archiveSection('records','รายการเข้าโรงเรียน'),showHistory=archiveSection('history','ประวัติคำขอที่ตรวจแล้ว');
  function searchArchive(){
   archiveLoaded=true;
   applied={day:dateInput.value,term:filters.elements.term.value.trim(),room:filters.elements.room.value.trim()};
   void showRecords(0);void showHistory(0);
  }
  filters.onsubmit=event=>{event.preventDefault();searchArchive()};
  archive.hidden=true;
  archive.ontoggle=()=>{if(archive.open&&!archiveLoaded)searchArchive()};
  const timeFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',timeStyle:'medium',hourCycle:'h23'});
  const dateFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'full'});
  let lastDay,version=0,disposed=false;
  const tally=layout.querySelector('[data-total]');
  async function refresh(){
   const ticket=++version;
   try{
    const summary=await request('status',{view:'arrivals'});
    if(disposed||ticket!==version)return;
    review.hidden=!summary.canReview;
    if(archive.hidden){dateInput.value=summary.day;archive.hidden=false}
    dateInput.max=summary.day;
    const items=summary.recent,first=items[0],statuses={present:'มา',late:'สาย',absent:'ขาด',leave:'ลา'};
    const display=r=>[r.name,r.room].filter(Boolean).join(' • ');
    const status=r=>statuses[r.status]||'รอตรวจสอบสถานะรายวัน';
    const rows=items.map(r=>{
     const row=document.createElement('li'),person=document.createElement('div'),meta=document.createElement('small'),stamp=document.createElement('time');
     row.dataset.status=r.status||'pending';
     person.append(document.createTextNode(display(r)),meta);meta.textContent=status(r);stamp.textContent=r.time;
     const flag=document.createElement('button');flag.type='button';flag.textContent='แจ้งผิดคน';
     flag.onclick=()=>report(r.id,display(r),r.time,summary.day);
     person.append(flag);row.append(person,stamp);return row;
    });
    feed.replaceChildren(...rows);tally.textContent=summary.total+' คน';
    empty.hidden=!!first;empty.textContent='ยังไม่มีรายการเข้าโรงเรียนวันนี้';
    latest.classList.toggle('has-record',!!first);
    latest.querySelector('strong').textContent=first?display(first):'รอการสแกน';
    latest.querySelector('small').textContent=first?'เข้า '+first.time+' น. • '+status(first):'';
   }catch{
    if(disposed||ticket!==version)return;
    empty.hidden=false;empty.textContent='อัปเดตยอดวันนี้ไม่ได้ กำลังรอลองใหม่';
   }
  }
  function tick(){
   const now=new Date(),day=dateFormat.format(now);
   if(lastDay!==day){
    lastDay=day;clock.nextElementSibling.textContent=day;tally.textContent='—';feed.replaceChildren();
    latest.classList.remove('has-record');latest.querySelector('strong').textContent='รอการสแกน';latest.querySelector('small').textContent='';
    empty.hidden=false;empty.textContent='กำลังโหลดยอดวันนี้';void refresh();
   }
   clock.textContent=timeFormat.format(now);
  }
  tick();const timer=setInterval(tick,1000),poll=setInterval(refresh,15000);
  return {refresh,dispose(){disposed=true;clearInterval(timer);clearInterval(poll)}};

 }
 function attach({list,roster,begin,active,confirmPresent,savePresent,faceStore,admin=false,registration=null,gate=false}){
  if(!list)return;
  const panel=document.createElement('section');panel.className='card stack';
  panel.innerHTML='<label>กล้องที่ใช้ <select data-facing><option value="usb">กล้อง USB / เว็บแคม</option><option value="environment">กล้องหลัง</option><option value="user">กล้องหน้า</option></select></label><div data-usb hidden><label>ชื่อกล้อง <select data-device></select></label> <button type="button" data-refresh>ค้นหาเว็บแคมอีกครั้ง</button></div><button class="button secondary" type="button" data-open>เปิดกล้องเช็กชื่อ</button><div hidden data-body><p data-help>ทดลองด้วยครูอาสาและรายชื่อจำลอง ข้อมูลใบหน้าอยู่ในหน่วยความจำและล้างเมื่อปิดกล้อง</p><div data-preview><video width="480" autoplay muted playsinline></video><div data-boxes aria-hidden="true"></div></div><small data-tracking></small><div class="row" data-tools><select data-pupil aria-label="รายชื่อสำหรับลงทะเบียน"></select><div data-consent hidden><label>เลขอ้างอิงเอกสารยินยอม <input data-ref maxlength="100"></label> <label>วันที่ลงนาม <input type="date" data-signed></label> <label>วันหมดอายุ <input type="date" data-expires></label> <button type="button" data-remove>ลบข้อมูลใบหน้าของคนที่เลือก</button></div><button type="button" data-enroll>ลงทะเบียนอาสาสมัคร</button><label><input type="checkbox" data-auto> บันทึกมาเรียนอัตโนมัติ</label><div class="row" data-candidates></div><button type="button" data-flip disabled>สลับกล้อง</button><button type="button" data-stop>ปิดกล้อง</button></div></div><p role="status" aria-live="polite"></p>';
  list.before(panel);
  const ownerDocument=panel.ownerDocument;
  const find=selector=>panel.querySelector(selector);
  const video=find('video'),select=find('[data-pupil]'),notice=find('[role=status]'),open=find('[data-open]'),
   enroll=find('[data-enroll]'),candidates=find('[data-candidates]'),body=find('[data-body]');
  const preview=find('[data-preview]'),boxes=find('[data-boxes]'),tracking=find('[data-tracking]');
  const snapshot=document.createElement('canvas');
  const context=snapshot.getContext('2d');
  let lastGateFrame=0;
  Object.assign(snapshot.style,{display:'none',width:'100%',height:'auto'});
  video.after(snapshot);
  Object.assign(preview.style,{position:'relative',width:'100%',maxWidth:'720px',overflow:'hidden'});
  Object.assign(video.style,{display:'block',width:'100%',height:'auto'});
  Object.assign(boxes.style,{position:'absolute',inset:'0',pointerEvents:'none',zIndex:'1'});
  const facing=find('[data-facing]'),controls=find('[data-tools]');
  const touch=window.matchMedia?.('(pointer: coarse)').matches;
  if(faceStore)faceStore('camera-status').then(result=>{
   if(result.available&&panel.isConnected)facing.add(new Option('กล้อง IP หน้าโรงเรียน (Hikvision)','rtsp'));
  }).catch(()=>{});
  facing.value=touch?'environment':'user';
  const usb=find('[data-usb]'),device=find('[data-device]'),refresh=find('[data-refresh]');
  let discovery=0;
  async function discover(){
   const ticket=++discovery,previous=device.value;
   const current=()=>ticket===discovery&&facing.value==='usb'&&panel.isConnected;
   device.replaceChildren();open.disabled=refresh.disabled=true;
   notice.textContent='กำลังค้นหาเว็บแคม…';
   let probe;
   try{
    const media=navigator.mediaDevices;
    let cameras=(await media.enumerateDevices()).filter(d=>d.kind==='videoinput');
    if(!current())return;
    if(!cameras.length||cameras.some(d=>!d.label||!d.deviceId)){
     probe=await media.getUserMedia({video:true,audio:false});
     if(!current())return;
     cameras=(await media.enumerateDevices()).filter(d=>d.kind==='videoinput');
    }
    if(!current())return;
    cameras.filter(d=>d.deviceId).forEach((d,i)=>device.add(new Option(d.label||'กล้อง '+(i+1),d.deviceId)));
    if(Array.from(device.options).some(o=>o.value===previous))device.value=previous;
    notice.textContent=device.value?'เลือกชื่อเว็บแคมที่เสียบกับเครื่องนี้ แล้วกดเปิดกล้อง':'ไม่พบเว็บแคม เสียบสาย USB แล้วกดค้นหาอีกครั้ง';
   }catch(error){
    if(current())notice.textContent=error.name==='NotAllowedError'?'กรุณาอนุญาตให้เว็บไซต์ใช้กล้อง แล้วกดค้นหาอีกครั้ง':'ค้นหากล้องไม่ได้ ตรวจสาย USB และเปิดเว็บไซต์ผ่าน HTTPS';
   }finally{
    probe?.getTracks().forEach(track=>track.stop());
    if(current()){refresh.disabled=false;open.disabled=!device.value}
   }
  }
  facing.onchange=()=>{
   ++discovery;usb.hidden=facing.value!=='usb';
   if(!usb.hidden)return discover();
   open.disabled=false;notice.textContent='';
  };
  refresh.onclick=discover;
  Object.assign(controls.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 15rem),1fr))',gap:'.65rem',alignItems:'center',marginTop:'.65rem'});
  Object.assign(panel.style,{minWidth:'0',maxWidth:'100%',boxSizing:'border-box'});
  for(const input of panel.querySelectorAll('select,button,input:not([type="checkbox"])')){
   Object.assign(input.style,{maxWidth:'100%',minWidth:'0',minHeight:'44px',boxSizing:'border-box',fontSize:'1rem'});
  }
  for(const label of panel.querySelectorAll('[data-consent] label'))label.style.display='block';
  let trial=null,testButton,retakeButton,testNote,testPanel;
  let cameraBox=null,photoPending=null,photoBusy=false,photoSeq=0,photoUi=null;
  let identity,readiness,goodFrames=0,imageHint='รอภาพจากกล้อง';
  function enrollmentHint(){
   if(!select.value)return 'เลือกนักเรียนก่อนบันทึก';
   if(imageHint)return imageHint;
   return consentHint();
  }
  function consentHint(){
   const ref=find('[data-ref]').value.trim(),signed=find('[data-signed]').value,expires=find('[data-expires]').value;
   const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
   if(!/^[a-zA-Z0-9ก-๙ _./-]{6,100}$/.test(ref))return 'ตรวจเลขอ้างอิงเอกสารยินยอม (6–100 ตัวอักษร)';
   if(!signed||!expires)return 'กรอกวันที่ลงนามและวันหมดอายุ';
   if(signed>today||expires<=today||expires<=signed)return 'ตรวจวันที่ลงนามและวันหมดอายุอีกครั้ง';
   return '';
  }
  function clearPhoto(){
   photoPending?.descriptor.fill(0);photoPending=null;
   if(photoUi){photoUi.result.hidden=true;photoUi.ack.checked=false;photoUi.status.textContent='';photoUi.file.value=''}
  }
  function showSelection(){
   if(photoPending&&photoPending.id!==select.value)clearPhoto();
   goodFrames=0;imageHint=cameraBox?.hidden===false?'รอภาพจากกล้อง':'เปิดกล้อง หรือลงทะเบียนจากรูปด้านล่าง';
   const pupil=roster.find(p=>String(p.id)===select.value);
   identity.textContent=pupil?[pupil.full_name,pupil.student_no&&'รหัส '+pupil.student_no,registration.room].filter(Boolean).join(' • '):'ยังไม่ได้เลือกนักเรียน';
   readiness.textContent=enrollmentHint();
  }
  const updateRoster=()=>{
   if(!registration)return;
   const chosen=select.value;
   select.replaceChildren(new Option('เลือกนักเรียน',''));
   for(const pupil of roster){
    const ready=registration.ids.has(String(pupil.id));
    if(registration.filter.checked&&ready)continue;
    select.add(new Option(pupil.roll_no+'. '+pupil.full_name+(ready?' • พร้อมสแกน':' • ยังไม่ลงทะเบียน'),String(pupil.id)));
   }
   select.value=chosen;
   if(!select.value&&select.options.length>1)select.selectedIndex=1;
   showSelection();
   registration.showProgress(roster,registration.ids);
  };
  select.hidden=enroll.hidden=true;
  if(registration){
   panel.classList.add('rd-enrollment-panel');
   const bar=document.createElement('div');
   bar.className='enrollment-setup';
   const pupilLabel=document.createElement('label');
   pupilLabel.textContent='นักเรียนที่จะลงทะเบียน';pupilLabel.append(select);
   panel.prepend(bar);bar.append(pupilLabel,facing.parentElement,find('[data-usb]'),open);
   const camera=document.createElement('div');
   camera.className='enrollment-camera';
   body.prepend(camera);camera.append(preview,tracking);
   // Consent and photo registration stay usable while the camera is closed.
   cameraBox=camera;camera.hidden=true;body.hidden=false;body.classList.add('camera-off');
   find('[data-consent]').hidden=!admin;
   const cameraButtons=document.createElement('div');
   cameraButtons.className='enrollment-camera-buttons';
   camera.append(cameraButtons);cameraButtons.append(find('[data-flip]'),find('[data-stop]'));
   const heading=document.createElement('h3');heading.textContent='เอกสารยินยอม';
   controls.prepend(heading);
   testPanel=document.createElement('section');testPanel.hidden=true;
   testPanel.innerHTML='<h3>ทดสอบคนที่เพิ่งลงทะเบียน</h3><p role="status"></p><button type="button">เริ่มทดสอบ</button> <button type="button" hidden>ถ่ายใหม่</button>';
   [testButton,retakeButton]=testPanel.querySelectorAll('button');
   testNote=testPanel.querySelector('p');controls.append(testPanel);
   testButton.onclick=()=>{
    if(enrollment||photoBusy)return;
    if(!api){testNote.textContent='เปิดกล้องลงทะเบียนก่อน แล้วกดเริ่มทดสอบ';return}
    if(trial){endTrial('ยกเลิกการทดสอบแล้ว');return}
    trial={id:registration.last,left:false,count:0,last:null};
    testButton.textContent='ยกเลิกทดสอบ';retakeButton.hidden=true;
    testNote.textContent='ชื่อที่คาดไว้: '+names.get(trial.id)+' • ถอยออกจากกรอบก่อน';
   };
   retakeButton.onclick=()=>{
    if(enrollment||trial||!registration.last)return;
    registration.filter.checked=false;updateRoster();select.value=registration.last;
    select.dispatchEvent(new Event('change'));retakeButton.hidden=true;
    notice.textContent='ถ่ายใหม่ • ตรวจชื่อ รหัส และห้อง แล้วกรอกเอกสารก่อนกดลงทะเบียน';
   };
   identity=document.createElement('strong');readiness=document.createElement('small');
   enroll.before(identity,readiness);
   const photoPanel=document.createElement('section');
   photoPanel.className='enrollment-photo';
   photoPanel.innerHTML='<h3>หรือลงทะเบียนจากรูปนักเรียน</h3><small>ใช้รูปหน้าตรงที่เห็นนักเรียนคนเดียว ไม่ต้องเปิดกล้อง • บันทึกเฉพาะข้อมูลใบหน้าที่เข้ารหัส ไม่อัปโหลดรูป</small><div class="enrollment-photo-actions"><button type="button" data-photo-system>ใช้รูปนักเรียนในระบบ</button><label>เลือกไฟล์รูป <input type="file" accept="image/jpeg,image/png,image/webp" data-photo-file></label></div><div class="enrollment-photo-result" data-photo-result hidden><canvas width="160" height="160" role="img" aria-label="ใบหน้าที่ตรวจพบในรูป"></canvas><div><label><input type="checkbox" data-photo-ack> ตรวจแล้วว่าใบหน้าในรูปเป็นนักเรียนที่เลือก</label><button type="button" data-photo-save>บันทึกใบหน้าจากรูปนี้</button></div></div><p role="status" aria-live="polite" data-photo-status></p>';
   enroll.after(photoPanel);
   const pick=selector=>photoPanel.querySelector(selector);
   photoUi={system:pick('[data-photo-system]'),file:pick('[data-photo-file]'),result:pick('[data-photo-result]'),
    canvas:pick('canvas'),ack:pick('[data-photo-ack]'),save:pick('[data-photo-save]'),status:pick('[data-photo-status]')};
   const busyPhoto=value=>{photoBusy=value;photoUi.system.disabled=photoUi.file.disabled=photoUi.save.disabled=value};
   async function usePhoto(load,label){
    const id=select.value;
    if(!id){photoUi.status.textContent='เลือกนักเรียนก่อน';return}
    if(photoBusy||enrollment||trial)return;
    const ticket=++photoSeq,current=()=>ticket===photoSeq&&select.value===id&&panel.isConnected;
    clearPhoto();busyPhoto(true);
    photoUi.status.textContent='กำลังเปิด'+label+'และโหลดโมเดล…';
    try{
     const loaded=await models(),source=await load(id);
     if(!current()){source.close?.();return}
     photoUi.status.textContent='กำลังตรวจใบหน้าในรูป…';
     const descriptor=await photoFace(loaded,source,photoUi.canvas);
     if(!current()){descriptor.fill(0);return}
     photoPending={id,descriptor};photoUi.result.hidden=false;
     photoUi.status.textContent='พบใบหน้า 1 คนใน'+label+' • ตรวจว่าเป็น '+names.get(id)+' แล้วกดบันทึก';
    }catch(error){if(ticket===photoSeq)photoUi.status.textContent=error.message}
    finally{if(ticket===photoSeq)busyPhoto(false)}
   }
   photoUi.system.onclick=()=>usePhoto(async id=>{
    const response=await fetch(photoBase+'api/student-photos/'+encodeURIComponent(id)+'/image',{credentials:'same-origin',cache:'no-store'});
    if(response.status===404)throw Error('นักเรียนคนนี้ยังไม่มีรูปในระบบ • เลือกไฟล์รูปแทน');
    if(response.status===401)throw Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    if(!response.ok)throw Error('โหลดรูปนักเรียนไม่ได้ (HTTP '+response.status+')');
    return readImage(await response.blob());
   },'รูปในระบบ');
   photoUi.file.onchange=()=>{
    const file=photoUi.file.files?.[0];
    if(!file)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)){photoUi.file.value='';photoUi.status.textContent='ใช้ไฟล์ JPG, PNG หรือ WebP';return}
    if(file.size>15*1024*1024){photoUi.file.value='';photoUi.status.textContent='ไฟล์รูปใหญ่เกิน 15 MB';return}
    void usePhoto(()=>readImage(file),'ไฟล์รูป');
   };
   photoUi.save.onclick=async()=>{
    const id=select.value,pending=photoPending;
    if(photoBusy||enrollment||trial||!pending||pending.id!==id)return;
    const hint=consentHint();
    if(hint){photoUi.status.textContent=hint;return}
    if(!photoUi.ack.checked){photoUi.status.textContent='ติ๊กยืนยันว่าใบหน้าในรูปเป็นนักเรียนที่เลือกก่อน';return}
    const name=names.get(id);
    if(!window.confirm('บันทึกใบหน้าจากรูปให้ '+name+' และตรวจเอกสารความยินยอมของผู้ปกครองและนักเรียนสำหรับการจดจำใบหน้าเพื่อเช็กชื่อแล้ว?'))return;
    busyPhoto(true);photoUi.status.textContent='กำลังบันทึกในฐานข้อมูล…';
    try{
     await faceStore('register',{student_id:id,embedding:Array.from(pending.descriptor),
      recognition_guardian_consent_verified:true,recognition_student_assent_verified:true,recognition_purpose_acknowledged:true,
      recognition_consent_reference:find('[data-ref]').value.trim(),recognition_consent_date:find('[data-signed]').value,
      recognition_expires_on:find('[data-expires]').value});
    }catch(error){
     busyPhoto(false);
     const code=error.errorCode||error.message;
     const consentErrors={face_recognition_consent_reference_required:'ตรวจเลขอ้างอิงเอกสารยินยอม',
      face_recognition_consent_window_invalid:'ตรวจวันที่ลงนามและวันหมดอายุอีกครั้ง',invalid_face_vector:'ข้อมูลใบหน้าจากรูปไม่ถูกต้อง ลองรูปอื่น',
      student_not_in_room:'นักเรียนไม่อยู่ในห้องนี้แล้ว โหลดรายชื่อใหม่'};
     photoUi.status.textContent='บันทึกไม่สำเร็จ • '+(consentErrors[code]||storeError(error));
     return;
    }
    busyPhoto(false);
    if(!panel.isConnected)return;
    registration.ids.add(id);void registration.refreshExpiry().catch(()=>{});
    registration.last=id;testPanel.hidden=false;retakeButton.hidden=true;
    testNote.textContent='คนที่เพิ่งบันทึกจากรูป: '+name+' • เปิดกล้องแล้วกดเริ่มทดสอบเพื่อตรวจว่าระบบจำได้';
    for(const field of ['[data-ref]','[data-signed]','[data-expires]'])find(field).value='';
    clearPhoto();updateRoster();select.value=id;registration.next.onclick();
    notice.textContent='บันทึก '+name+' จากรูปแล้ว • '+notice.textContent;
   };
   select.addEventListener('change',()=>{
    for(const field of ['[data-ref]','[data-signed]','[data-expires]'])find(field).value='';
    showSelection();
   });
   find('[data-consent]').addEventListener('input',()=>{readiness.textContent=enrollmentHint()||'พร้อมบันทึก'});
   select.hidden=false;
   open.textContent='เปิดกล้องลงทะเบียน';
   find('[data-auto]').parentElement.hidden=true;
   registration.filter.onchange=updateRoster;
   registration.next.onclick=()=>{
    if(enrollment)return;
    const index=roster.findIndex(p=>String(p.id)===(select.value||registration.last));
    const next=roster.slice(index+1).concat(roster.slice(0,index+1)).find(p=>!registration.ids.has(String(p.id)));
    if(next){
     if(select.value!==String(next.id))for(const field of ['[data-ref]','[data-signed]','[data-expires]'])find(field).value='';
     select.value=String(next.id);notice.textContent='คนถัดไป • '+next.full_name;
    }else{select.value='';notice.textContent='ลงทะเบียนครบแล้ว'}
    showSelection();
   };
  }
  select.add(new Option('เลือกชื่อสำหรับลงทะเบียน',''));
  for(const pupil of roster)select.add(new Option(pupil.roll_no+'. '+pupil.full_name,String(pupil.id)));
  updateRoster();
  let epoch=0,stream=null,api=null,started=false,timer=null,enrollment=null;
  let persistent=false,permission=null;
  const gallery=new Map();
  function valid(token){return epoch===token && panel.isConnected && active()}
  const names=new Map(roster.map(pupil=>[String(pupil.id),pupil.full_name]));
  const recentProof=new Map(),gateReceipts=new Map();
  let receiptDay;
  const confirmed=new Set(),saved=new Set(),streak=new Map();
  const auto=find('[data-auto]');
  auto.disabled=true;
  auto.onchange=()=>{streak.clear();enroll.disabled=select.disabled=auto.checked;candidates.replaceChildren();notice.textContent=auto.checked?'เปิดบันทึกอัตโนมัติ • กรุณามองกล้อง':'ปิดบันทึกอัตโนมัติแล้ว'};
  function clearResults(){if(registration){goodFrames=0;imageHint='รอภาพจากกล้อง';readiness.textContent=imageHint}boxes.replaceChildren();candidates.replaceChildren()}
  const flip=find('[data-flip]');
  let flipRequested=false;
  function releaseCamera(){
   stream?.getTracks().forEach(track=>track.stop());
   stream=null;video.srcObject=null;
  }
  async function replaceCamera(constraint,token){
   const next=await navigator.mediaDevices.getUserMedia({audio:false,video:{...constraint,width:{ideal:640},height:{ideal:480}}});
   if(!valid(token)){next.getTracks().forEach(track=>track.stop());return}
   stream=next;video.srcObject=next;await video.play();
  }
  async function flipCamera(token){
   const current=stream.getVideoTracks()[0]?.getSettings?.()||{};
   const previous=current.facingMode||facing.value;
   const target=previous==='user'?'environment':'user';
   clearResults();streak.clear();tracking.textContent='กำลังสลับกล้อง…';
   releaseCamera();
   try{
    await replaceCamera({facingMode:{exact:target}},token);
    if(valid(token)){
     facing.value=target;
     notice.textContent=target==='environment'?'กำลังใช้กล้องหลัง':'กำลังใช้กล้องหน้า';
    }
   }catch{
    if(!valid(token))return;
    releaseCamera();
    try{
     await replaceCamera(current.deviceId?{deviceId:{exact:current.deviceId}}:{facingMode:{ideal:previous}},token);
     if(valid(token))notice.textContent='เปิดกล้องอีกด้านไม่ได้ กลับมาใช้กล้องเดิมแล้ว';
    }catch{
     if(valid(token)){stop();notice.textContent='เชื่อมต่อกล้องไม่ได้ กรุณาเลือกกล้องแล้วเปิดอีกครั้ง'}
    }
   }
  }
  flip.onclick=()=>{
   if(!api||!active()||flip.disabled||enrollment)return;
   flipRequested=true;flip.disabled=true;notice.textContent='กำลังสลับกล้อง…';
  };
  function endTrial(message){
   trial=null;testButton.textContent='เริ่มทดสอบ';testNote.textContent=message;
  }
  function stop(){
   if(trial)endTrial('ปิดการทดสอบแล้ว');
   if(gate)preview.removeAttribute("data-live");
   ++epoch;flipRequested=false;flip.disabled=true;releaseCamera();
   for(const ref of gallery.values())ref.fill(0);
   persistent=false;permission=null;auto.checked=false;auto.disabled=true;streak.clear();
   device.disabled=refresh.disabled=false;
   lastGateFrame=0;snapshot.style.display='none';video.style.display='block';flip.hidden=false;
   snapshot.width=snapshot.height=0;tracking.textContent='';
   recentProof.clear();gallery.clear();clearTimeout(timer);enrollment=null;clearResults();body.hidden=!registration;open.disabled=false;
   if(cameraBox){cameraBox.hidden=true;enroll.hidden=true;body.classList.add('camera-off')}facing.disabled=false;api=null;
   select.disabled=false;if(registration)showSelection();else select.value='';notice.textContent='ปิดกล้องแล้ว สามารถเช็กชื่อด้วยมือได้';
  }
  const dashboard=gate?gateDashboard(panel,body,notice,faceStore):null;
  const observer=new MutationObserver(()=>{if(!panel.isConnected){dashboard?.dispose();stop();observer.disconnect();window.removeEventListener('pagehide',stop);ownerDocument.removeEventListener('visibilitychange',onVisibility)}});
  observer.observe(document.body,{subtree:true,childList:true});
  function onVisibility(){if(document.hidden&&(cameraBox?!cameraBox.hidden:!body.hidden))stop()}
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',stop);
  open.onclick=async()=>{
   if(!active())return;
   const token=++epoch;device.disabled=refresh.disabled=true;open.disabled=true;facing.disabled=true;body.hidden=false;enroll.disabled=true;
   if(cameraBox){cameraBox.hidden=false;body.classList.remove('camera-off')}
   notice.textContent='กำลังเตรียมกล้องและโมเดล…';
   let stage='config';
   try{
    if(!window.isSecureContext)throw Error('กรุณาเปิดหน้าเช็กชื่อผ่าน HTTPS เพื่อใช้กล้อง');
    if(facing.value==='rtsp'){
     video.style.display='none';snapshot.style.display='block';flip.hidden=true;
    }else{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('เบราว์เซอร์นี้ไม่รองรับกล้อง ลองเปิดลิงก์ใน Chrome หรือ Safari');
    stage='camera';notice.textContent='กำลังขอใช้กล้อง…';
    const isUsb=facing.value==='usb';
    const captureOptions={width:{ideal:640},height:{ideal:480}};
    if(isUsb){captureOptions.deviceId={exact:device.value};flip.hidden=true}
    else captureOptions.facingMode={ideal:facing.value};
    let camera;
    try{camera=await navigator.mediaDevices.getUserMedia({video:captureOptions,audio:false})}
    catch(error){
     if(isUsb||error.name!=='OverconstrainedError'||!valid(token))throw error;
     camera=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    }
    if(!valid(token)){camera.getTracks().forEach(t=>t.stop());return}
    stream=camera;video.srcObject=camera;stage='video';await video.play();if(!valid(token))return;
    }
    stage='model';notice.textContent='กล้องพร้อมแล้ว กำลังโหลดโมเดลสำหรับเช็กชื่อ…';
    const loaded=await models();if(!valid(token))return;
    stage='roster';
    let count=0;
    stage='store';
    if(faceStore){
     try{
      const status=await faceStore('status');if(!valid(token))return;
      count=status.total;persistent=true;
     }catch(error){
      if((error.errorCode||error.message)!=='daily_store_disabled')throw Error(storeError(error));
     }
    }
    if(!valid(token))return;
    if(registration&&!persistent)throw Error('ยังไม่ได้เปิดฐานข้อมูลใบหน้า');
    find('[data-consent]').hidden=!registration||!persistent||!admin;
    select.hidden=enroll.hidden=persistent&&!registration;
    enroll.textContent=persistent?'ลงทะเบียนใบหน้าในฐานข้อมูล':'ลงทะเบียนอาสาสมัคร';
    find('[data-help]').textContent=persistent?'ใช้ข้อมูลใบหน้าที่ลงทะเบียนไว้ในฐานข้อมูลของห้องนี้':'ทดลองด้วยรายชื่อจำลอง ข้อมูลใบหน้าล้างเมื่อปิดกล้อง';
    api=loaded;flip.disabled=false;if(!started){begin();started=true}
    enroll.disabled=false;auto.disabled=!count||typeof savePresent!=='function';notice.textContent=persistent?'พร้อมสแกน • ลงทะเบียนแล้ว '+count+' คน':'กล้องกำลังสแกน • ลงทะเบียนอาสาสมัครเพื่อแสดงชื่อ';
    if(gate){preview.setAttribute("data-live","");auto.checked=true;auto.hidden=true;auto.parentElement.hidden=true;enroll.hidden=select.hidden=true;
     find('[data-help]').textContent='สแกนพร้อมกันได้สูงสุด 4 คน • บันทึกเวลาเข้าเมื่อพบชื่อเดิม 3 รอบติดกัน';
     notice.textContent='พร้อมสแกน • มีข้อมูลใบหน้า '+count+' คน';
    }
    if(registration)notice.textContent='เลือกนักเรียนและตรวจเอกสารก่อนบันทึกใบหน้า';
    void scanFrame(token);
   }catch(error){
    if(epoch!==token)return;
    stop();
    const cameraErrors={
     NotAllowedError:'เบราว์เซอร์ปฏิเสธกล้อง ตรวจสิทธิ์กล้องของเว็บไซต์และระบบปฏิบัติการ',
     NotFoundError:'ไม่พบอุปกรณ์กล้อง ตรวจการเชื่อมต่อแล้วลองอีกครั้ง',
     OverconstrainedError:'ไม่พบเว็บแคมที่เลือก กรุณาเสียบกล้องแล้วกดค้นหาอีกครั้ง',
     NotReadableError:'อ่านกล้องไม่ได้ ปิดแอปหรือแท็บที่ใช้กล้องอยู่ แล้วลองอีกครั้ง'
    };
    if(stage==='camera')notice.textContent=cameraErrors[error.name]||'ขอใช้กล้องไม่สำเร็จ ('+error.name+')';
    else if(stage==='video')notice.textContent='เปิดภาพจากกล้องไม่ได้ ('+error.name+')';
    else if(stage==='roster')notice.textContent='กล้องและโมเดลพร้อม แต่เตรียมรายชื่อไม่สำเร็จ ลองโหลดหน้ารายชื่อใหม่';
    else notice.textContent=error.message;
   }
  };
  function drawFace(face,id){
   const box=face.detection.relativeBox;
   const frame=document.createElement('div'),label=document.createElement('span');
   const receipt=gate&&id?gateReceipts.get(id):null;
   const color=receipt?'#157347':gate&&id?'#8a6000':id?'#157347':'#ab2457';
   Object.assign(frame.style,{position:'absolute',boxSizing:'border-box',border:'2px solid '+color,
    left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'});
   Object.assign(label.style,{position:'absolute',left:'-2px',top:box.y*preview.clientHeight>28?'-26px':'0',
    background:color,color:'white',fontSize:'14px',lineHeight:'24px',padding:'0 4px',whiteSpace:'nowrap',
    maxWidth:(1-box.x)*preview.clientWidth+'px',overflow:'hidden',textOverflow:'ellipsis'});
   label.textContent=id===undefined?'พบใบหน้า':id?names.get(id):'ไม่ทราบชื่อ';
   if(gate&&id){
    frame.dataset.student=id;
    label.textContent=names.get(id)+' • '+(receipt?(streak.has(id)&&!receipt.already?'บันทึกแล้ว ':'เข้าแล้ว ')+receipt.time:'กำลังตรวจสอบ');
   }
   frame.append(label);boxes.append(frame);
  }
  function updateCandidates(ids){
   const visible=new Set(ids.filter(id=>id&&!confirmed.has(id)));
   for(const button of [...candidates.children])if(!visible.has(button.dataset.id))button.remove();
   for(const id of visible){
    if([...candidates.children].some(button=>button.dataset.id===id))continue;
    const button=document.createElement('button');button.type='button';button.dataset.id=id;
    button.style.minHeight='44px';button.textContent='ยืนยันมาเรียน • '+names.get(id);
    button.onclick=()=>{
     if(!active()||!button.isConnected)return;
     const changed=confirmPresent(id);confirmed.add(id);button.remove();
     notice.textContent=changed?'ยืนยันมาเรียนแล้ว รอกดบันทึกทั้งห้อง':'มีสถานะแล้ว หากต้องการแก้ไขให้เลือกด้วยมือ';
    };
    candidates.append(button);
   }
  }
  async function scanFrame(token){
   if(!valid(token)){if(epoch===token)stop();return}
   const request=enrollment,attempt=trial;
   let stage='frame';
   try{
    if(flipRequested){
     await flipCamera(token);
     if(valid(token)){flipRequested=false;flip.disabled=false}
     return;
    }
    if(facing.value==='rtsp'){
     stage='ip';
     const frame=await faceStore('camera-frame',{after:lastGateFrame});
     if(!valid(token))return;
     if(!frame.jpeg){
      tracking.textContent='กำลังรอภาพใหม่จากกล้อง IP';
      context.clearRect(0,0,snapshot.width,snapshot.height);
      clearResults();streak.clear();return;
     }
     const image=new Image();
     image.src='data:image/jpeg;base64,'+frame.jpeg;
     await image.decode();if(!valid(token))return;
     lastGateFrame=frame.sequence;
     if(snapshot.width!==image.naturalWidth||snapshot.height!==image.naturalHeight){
      snapshot.width=image.naturalWidth;snapshot.height=image.naturalHeight;
     }
     context.drawImage(image,0,0);
    }else{
     if(video.readyState<2||!video.videoWidth||!video.videoHeight){
      tracking.textContent='กำลังรอเฟรมจากกล้อง';streak.clear();clearResults();return;
     }
     const scale=Math.min(1,720/Math.max(video.videoWidth,video.videoHeight));
     const w=Math.max(1,Math.round(video.videoWidth*scale)),h=Math.max(1,Math.round(video.videoHeight*scale));
     if(snapshot.width!==w||snapshot.height!==h){snapshot.width=w;snapshot.height=h}
     context.drawImage(video,0,0,w,h);
    }
    stage='detect';
    const detections=await api.detectAllFaces(snapshot,new api.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:0.35}));
    if(!valid(token))return;
    boxes.replaceChildren();
    tracking.textContent=detections.length?'พบ '+detections.length+' ใบหน้า':'ยังไม่พบใบหน้า • หันกล้องให้เห็นใบหน้าตรงและมีแสงด้านหน้า';
    const located=detections.map(detection=>({detection}));
    located.forEach(face=>drawFace(face));
    if(registration){
     const box=detections[0]?.relativeBox;
     const sizeOK=detections.length===1&&box.width>=0.15&&box.height>=0.15;
     goodFrames=sizeOK?Math.min(2,goodFrames+1):0;
     imageHint=!located.length?'หันหน้าเข้ากล้อง':located.length>1?'ให้เพื่อนถอยออกจากกรอบ':!sizeOK?'ขยับเข้าใกล้กล้องอีกนิด':goodFrames<2?'มองกล้องค้างไว้':'';
     readiness.textContent=enrollmentHint()||'พร้อมบันทึก';
     if(request&&imageHint){
      enrollment=null;permission=null;enroll.disabled=select.disabled=false;
      notice.textContent=imageHint+' แล้วกดลงทะเบียนอีกครั้ง';return;
     }
    }
    if(attempt){
     if(trial!==attempt)return;
     if(!located.length){attempt.left=true;testNote.textContent='ชื่อที่คาดไว้: '+names.get(attempt.id)+' • กลับเข้ากรอบคนเดียว'}
     if(!attempt.left||located.length!==1){attempt.count=0;return}
    }
    if(!located.length){
     if(registration&&request){enrollment=null;permission=null;enroll.disabled=select.disabled=false;notice.textContent='ยังไม่พบใบหน้า กรุณามองกล้องแล้วกดลงทะเบียนอีกครั้ง'}
     if(gate){saved.clear();gateReceipts.clear()}
     streak.clear();updateCandidates([]);return
    }
    if(gate&&located.length>4){streak.clear();tracking.textContent='พบเกิน 4 ใบหน้า กรุณาแบ่งกลุ่มสแกนครั้งละไม่เกิน 4 คน';return}
    if(registration&&!request&&!attempt)return;
    stage='descriptor';
    const faces=await new api.DetectAllFaceLandmarksTask(Promise.resolve(located),snapshot,true).withFaceDescriptors();
    if(!valid(token))return;
    if(attempt){
     try{
      if(trial!==attempt||faces.length!==1)return;
      const result=await registration.testMatch({faces:[Array.from(faces[0].descriptor)],preview_only:true});
      if(!valid(token)||trial!==attempt)return;
      const person=result.matches[0],id=person?.id||null;
      attempt.count=attempt.last===id?attempt.count+1:1;attempt.last=id;
      if(attempt.count>=3){
       endTrial('ชื่อที่คาดไว้: '+names.get(attempt.id)+' • ระบบอ่านได้: '+(person?person.name+' • '+person.room:'ไม่พบชื่อ')+' • '+(id===attempt.id?'ตรงกัน':'กรุณาตรวจสอบ'));
       retakeButton.hidden=id===attempt.id;
      }
     }catch{if(valid(token)&&trial===attempt)endTrial('เทียบชื่อไม่สำเร็จ กรุณาทดสอบอีกครั้ง')}
     finally{faces.forEach(face=>face.descriptor.fill(0))}
     return;
    }
    if(request){
     if(faces.length===1){
      if(persistent){
       if(!window.confirm('บันทึกใบหน้าที่ถ่ายให้ '+names.get(request)+' ในฐานข้อมูล?')){
        enrollment=null;permission=null;enroll.disabled=select.disabled=false;return;
       }
       try{await faceStore('register',{student_id:request,embedding:Array.from(faces[0].descriptor),...permission})}
       catch(error){if(valid(token)){enrollment=null;permission=null;enroll.disabled=select.disabled=false;notice.textContent='บันทึกใบหน้าไม่สำเร็จ ตรวจข้อมูลยินยอม • '+error.message}return}
       if(!valid(token))return;
       if(registration){registration.ids.add(request);void registration.refreshExpiry().catch(()=>{});registration.last=request;testPanel.hidden=false;retakeButton.hidden=true;testNote.textContent='คนที่เพิ่งบันทึก: '+names.get(request);updateRoster()}
      }else{gallery.get(request)?.fill(0);gallery.set(request,faces[0].descriptor.slice())}
      if(persistent){find('[data-ref]').value='';find('[data-signed]').value='';find('[data-expires]').value=''}
      auto.disabled=typeof savePresent!=='function';
      notice.textContent='ลงทะเบียนแล้ว • '+names.get(request);
      if(registration){
       enrollment=null;
       select.value=request;
       registration.next.onclick();
       notice.textContent='บันทึก '+names.get(request)+' แล้ว • '+notice.textContent;
      }
     }else notice.textContent='ลงทะเบียนทีละคน กรุณาให้เห็นเพียงหนึ่งใบหน้าแล้วกดอีกครั้ง';
     permission=null;enrollment=null;auto.disabled=(!persistent&&!gallery.size)||typeof savePresent!=='function';enroll.disabled=select.disabled=false;
    }
    if(registration){faces.forEach(face=>face.descriptor.fill(0));return}
    let ids;
    if(persistent&&faces.length){
     stage='match';
     const match=await faceStore('match',{faces:faces.slice(0,16).map(face=>Array.from(face.descriptor))});
     if(!valid(token))return;
     ids=match.ids;
     if(gate){
      if(receiptDay!==match.day){saved.clear();gateReceipts.clear();streak.clear();receiptDay=match.day}
      recentProof.clear();
      for(const person of match.matches){
       if(!person)continue;
       names.set(person.id,person.name+' • '+person.room);
       recentProof.set(person.id,{student_id:person.id,proof:person.proof,expires:person.expires});
      }
     }
     if(!valid(token))return;
     ids=faces.map((_,i)=>names.has(ids[i])?ids[i]:null);
    }else ids=faces.map(face=>closest(api,face.descriptor,gallery));
    const unique=ids.map(id=>id&&ids.indexOf(id)===ids.lastIndexOf(id)?id:null);
    boxes.replaceChildren();
    faces.forEach((face,i)=>{drawFace(face,unique[i]);face.descriptor.fill(0)});
    if(!auto.checked){updateCandidates(unique);return}
    const visible=new Set(unique.filter(Boolean));
    for(const id of streak.keys())if(!visible.has(id)){streak.delete(id);if(gate){saved.delete(id);gateReceipts.delete(id)}}
    for(const id of visible){
     if(!valid(token)||!auto.checked)continue;
     if(saved.has(id))continue;
     const count=(streak.get(id)||0)+1;streak.set(id,count);
     if(count<3)continue;
     try{
      if(gate){
       const result=await faceStore('arrive',recentProof.get(id));
       if(!valid(token))return;
       const statuses={present:'มา',late:'สาย',absent:'ขาด',leave:'ลา'};
       const detail='เข้า '+result.time+' น. • '+(result.status?'รายวัน: '+statuses[result.status]:'หลังเวลาเกณฑ์ กรุณาดำเนินการที่เมนูมาสาย');
       gateReceipts.set(id,{time:result.time,already:result.already,text:names.get(id)+' • '+detail});
       saved.add(id);
       const frame=Array.from(boxes.children).find(box=>box.dataset.student===id);
       if(frame){
        frame.style.borderColor=frame.firstChild.style.background='#157347';
        frame.firstChild.textContent=names.get(id)+' • '+(result.already?'เข้าแล้ว ':'บันทึกแล้ว ')+result.time;
       }
       void dashboard.refresh();continue;
      }
      const changed=await savePresent(id);
      saved.add(id);
      if(valid(token))notice.textContent=(changed?'บันทึกมาเรียนแล้ว • ':'มีสถานะอยู่แล้ว • ')+names.get(id);
     }catch{
      if(valid(token)){
       if(gate){stop();notice.textContent='ตรวจผลบันทึกเข้าประตูไม่ได้ กรุณาเปิดกล้องและสแกนใหม่';return}
       auto.checked=false;auto.onchange();
       notice.textContent='ยังยืนยันผลบันทึกของ '+names.get(id)+' ไม่ได้ ระบบหยุดบันทึกอัตโนมัติ กรุณาโหลดรายชื่อตรวจสถานะก่อนเริ่มใหม่';
      }
      break;
     }
    }
    if(gate&&valid(token)){
     const receipts=Array.from(visible,id=>gateReceipts.get(id)?.text).filter(Boolean);
     notice.textContent=receipts.join(' | ')||'กำลังรอชื่อที่ตรงกัน 3 รอบติดกัน';
    }
   }catch(error){
    if(valid(token)){
     streak.clear();updateCandidates([]);
     if(stage==='match'){tracking.textContent='ตรวจพบใบหน้า แต่เทียบชื่อไม่ได้ • '+storeError(error)}
     else if(stage==='ip'){
      stop();
      const hints={ip_camera_ffmpeg_missing:'ไม่พบ FFmpeg บนเครื่อง Node.js',ip_camera_config:'ตรวจการตั้งค่า RTSP บนเซิร์ฟเวอร์',
       ip_camera_timeout:'กล้องไม่ส่งภาพ ตรวจเครือข่ายและสตรีม',ip_camera_unavailable:'เชื่อมต่อกล้องไม่ได้ ตรวจเครือข่าย บัญชีกล้อง และช่อง RTSP',
       ip_camera_forbidden:'บัญชีนี้ไม่มีสิทธิ์เปิดกล้องประตู'};
      notice.textContent='กล้อง IP • '+(hints[error.errorCode]||'รับภาพไม่ได้ ตรวจการเชื่อมต่อกล้องแล้วเปิดอีกครั้ง');
     }
     else{stop();notice.textContent=({frame:'อ่านเฟรมกล้องไม่ได้',detect:'ประมวลผลการตรวจจับใบหน้าไม่ได้',descriptor:'ตรวจพบใบหน้า แต่อ่านลักษณะใบหน้าไม่ได้'})[stage]+' • ลองเปิดกล้องอีกครั้งใน Safari หรือ Chrome'}
    }
   }finally{
    if(valid(token))timer=setTimeout(()=>scanFrame(token),persistent?500:150);
    else if(epoch===token)stop();
   }
  }
  enroll.onclick=()=>{
   if(trial||photoBusy||!api||!active()||flipRequested||auto.checked||!select.value||enrollment)return;
   if(registration&&enrollmentHint()){notice.textContent=enrollmentHint();return}
   if(persistent){
    const ref=find('[data-ref]').value.trim(),signed=find('[data-signed]').value,expires=find('[data-expires]').value;
    if(!ref||!signed||!expires){notice.textContent='กรอกเลขเอกสาร วันที่ลงนาม และวันหมดอายุ';return}
    const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    if(signed>today){notice.textContent='วันที่ลงนามต้องไม่เกินวันนี้';return}
    if(expires<=today||expires<=signed){notice.textContent='วันหมดอายุต้องอยู่หลังวันนี้และหลังวันที่ลงนาม';return}
    if(!window.confirm('ยืนยันตัวบุคคล '+names.get(select.value)+' และตรวจเอกสารความยินยอมของผู้ปกครองและนักเรียนสำหรับการจดจำใบหน้าเพื่อเช็กชื่อแล้ว?'))return;
    permission={recognition_guardian_consent_verified:true,recognition_student_assent_verified:true,recognition_purpose_acknowledged:true,recognition_consent_reference:ref,recognition_consent_date:signed,recognition_expires_on:expires};
   }else if(!window.confirm('ตรวจสอบชื่อและความยินยอมของอาสาสมัครแล้ว?'))return;
   enrollment=select.value;auto.disabled=true;enroll.disabled=select.disabled=true;
  };
  find('[data-remove]').onclick=async()=>{
   const id=select.value;
   if(!persistent||!admin||!id||enrollment||!window.confirm('ลบข้อมูลใบหน้าที่บันทึกไว้ของ '+names.get(id)+'?'))return;
   stop();
   try{await faceStore('remove',{student_id:id});if(registration){registration.ids.delete(id);void registration.refreshExpiry().catch(()=>{});updateRoster()}notice.textContent='ลบข้อมูลใบหน้าแล้ว • '+names.get(id)}
   catch(error){notice.textContent='ลบไม่สำเร็จ • '+error.message}
  };
  find('[data-stop]').textContent='ปิดกล้อง';
  find('[data-stop]').onclick=stop;
 }
 function manage({root,rooms,rosterFor,storeFor,openLegacy,testMatch}){
  root.innerHTML='<section class="card stack rd-enrollment"><div class="enrollment-room"><label>ห้องเรียน <select data-room></select></label><div><p data-count role="status"></p><progress data-progress hidden aria-label="ความคืบหน้าการลงทะเบียน"></progress></div><label><input type="checkbox" data-filter checked> เฉพาะผู้ที่ยังไม่ลงทะเบียน</label></div><details data-pending hidden><summary>ดูรายชื่อที่ยังไม่ลงทะเบียน</summary><ul></ul></details><details data-expiry hidden><summary></summary><ul></ul></details><div data-scanner></div><div class="enrollment-footer"><button type="button" class="button secondary" data-next>คนถัดไป</button><button type="button" class="button ghost" data-legacy>เปิดเครื่องมือภาพถ่าย RD Face Key เดิม</button></div></section>';
  const el=q=>root.querySelector(q),room=el('[data-room]'),slot=el('[data-scanner]'),filter=el('[data-filter]'),next=el('[data-next]'),count=el('[data-count]');
  const progress=el('[data-progress]'),pending=el('[data-pending]');
  const expiry=el('[data-expiry]');let expiryRows=[];
  function showProgress(roster,ids){
   const expired=expiryRows.filter(r=>Number(r.expired)).length;
   expiry.hidden=!expiryRows.length;
   expiry.querySelector('summary').textContent='ใกล้หมดอายุใน 30 วัน '+(expiryRows.length-expired)+' คน • หมดอายุแล้ว '+expired+' คน';
   expiry.querySelector('ul').replaceChildren(...expiryRows.map(row=>{
    const item=document.createElement('li'),pupil=roster.find(p=>String(p.id)===String(row.student_id));
    item.textContent=(pupil?.full_name||row.student_id)+' • '+(Number(row.expired)?'หมดอายุแล้ว':'ใกล้หมดอายุ')+' • '+row.expires;return item;
   }));
   const missing=roster.filter(p=>!ids.has(String(p.id))),done=roster.length-missing.length;
   count.textContent='ลงทะเบียนแล้ว '+done+' จาก '+roster.length+' คน • เหลือ '+missing.length+' คน';
   progress.max=Math.max(1,roster.length);progress.value=done;progress.hidden=!roster.length;
   pending.hidden=!missing.length;
   pending.querySelector('ul').replaceChildren(...missing.map(p=>{
    const li=document.createElement('li');li.textContent=[p.roll_no+'. '+p.full_name,p.student_no].filter(Boolean).join(' • ');return li;
   }));
  }
  for(const r of rooms)room.add(new Option(r.label,String(r.id)));
  async function load(){
   const id=room.value,anchor=document.createElement('div');
   expiry.hidden=true;expiry.open=false;expiryRows=[];progress.hidden=pending.hidden=true;pending.open=false;pending.querySelector('ul').replaceChildren();
   slot.replaceChildren(anchor);next.disabled=true;filter.disabled=true;
   if(!id){count.textContent='ไม่พบห้องเรียน';return}
   count.textContent='กำลังโหลดรายชื่อนักเรียน…';
   const current=()=>anchor.isConnected&&room.value===id;
   const faceStore=(action,body={})=>storeFor(id,action,body);
   try{
    const [data,status]=await Promise.all([rosterFor(id),faceStore('status',{include_registered:true})]);
    if(!current())return;
    if(!Array.isArray(status.registered))throw Error('กรุณาอัปเดตบริการทะเบียนใบหน้าบนเซิร์ฟเวอร์');
    expiryRows=status.expiry||[];
    attach({list:anchor,roster:data.items,active:current,begin(){},admin:true,faceStore,
     registration:{testMatch,refreshExpiry:async()=>{
      const fresh=await faceStore('status',{include_registered:true});
      if(current()){expiryRows=fresh.expiry||[];showProgress(data.items,new Set(fresh.registered.map(String)))}
     },room:room.selectedOptions[0]?.text,ids:new Set(status.registered.map(String)),filter,next,showProgress,last:null}});
    next.disabled=filter.disabled=false;
   }catch(error){if(current())count.textContent=error.message}
  }
  room.onchange=load;el('[data-legacy]').onclick=openLegacy;return load();
 }
 function gate({anchor,active,request}){
  attach({list:anchor,active,roster:[],begin(){},faceStore:request,gate:true});
 }
 window.RDFaceDaily={attach,manage,gate};
})();
