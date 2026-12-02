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
 function closest(api,descriptor,gallery){
  const scores=Array.from(gallery,([id,ref])=>({id,d:api.euclideanDistance(descriptor,ref)}))
   .filter(item=>Number.isFinite(item.d)).sort((a,b)=>a.d-b.d);
  if(!scores.length||scores[0].d>0.45||scores[1]&&scores[1].d-scores[0].d<0.08)return null;
  return scores[0].id;
 }
 function gateDashboard(panel,body,notice){
  panel.classList.add('rd-gate');
  const layout=document.createElement('div');
  layout.innerHTML=`<style>
   .rd-gate{container-type:inline-size;--ink:#172c37;--muted:#506573;--line:#d6e2e5;--accent:#2848c9;color:var(--ink);background:#f3f5fb;padding:clamp(10px,1.4vw,22px)}
   .rd-gate .gate-grid{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(250px,1fr);gap:16px;align-items:start}
   .rd-gate .gate-side{display:grid;gap:14px;min-width:0}
   .rd-gate .gate-main,.rd-gate .gate-card{min-width:0;background:#fff;border:1px solid var(--line);border-radius:18px;box-shadow:0 4px 16px #1737410b;padding:clamp(14px,1.4vw,22px)}
   .rd-gate .gate-main h3,.rd-gate .gate-card h3{color:inherit;margin:0 0 12px;font-size:1.06rem;font-weight:700}
   .rd-gate .gate-main h3{display:flex;align-items:center;gap:10px;font-size:1.18rem}
   .rd-gate .gate-main h3::before{content:"";height:20px;width:5px;background:var(--accent);border-radius:5px}
   .rd-gate .gate-toolbar,.rd-gate [data-usb]{display:flex;flex-wrap:wrap;align-items:end;gap:8px;min-width:0}
   .rd-gate .gate-toolbar{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
   .rd-gate .gate-toolbar label{display:grid;gap:4px;min-width:0;max-width:100%;color:var(--muted);font-size:.86rem;font-weight:600}
   .rd-gate .gate-toolbar select{width:min(100%,17rem);color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:9px;padding:6px 10px}
   .rd-gate button{border:1px solid var(--line);background:#f5f8f8;color:var(--ink);border-radius:9px;padding:8px 14px;cursor:pointer}
   .rd-gate button:not(:disabled):hover{border-color:var(--accent)}
   .rd-gate button:focus-visible,.rd-gate select:focus-visible{outline:3px solid #11977d;outline-offset:2px}
   .rd-gate button:disabled{opacity:.55;cursor:default}
   .rd-gate [data-open]{background:var(--accent);border-color:var(--accent);color:white;font-weight:700}
   .rd-gate .gate-clock{color:white;background:radial-gradient(ellipse at 100% 0%,#6550ff 0%,transparent 58%),linear-gradient(125deg,#132bac,#2521dd);border:0;padding:clamp(18px,2vw,30px)}
   .rd-gate .gate-clock time{display:block;font:700 clamp(2.65rem,5cqw,5rem)/1.12 system-ui;font-variant-numeric:tabular-nums;letter-spacing:-.035em}
   .rd-gate .gate-clock span{display:block;margin-top:8px;color:#d6e9ec}
   .rd-gate .gate-latest{display:grid;align-content:center;text-align:center;min-height:9rem;background:white}
   .rd-gate .gate-latest strong,.rd-gate .gate-latest small,.rd-gate li small{display:block;overflow-wrap:anywhere}
   .rd-gate .gate-latest strong{font-size:clamp(1.3rem,2.1cqw,2rem);line-height:1.4}
   .rd-gate .gate-latest small{font-size:1rem;margin-top:6px;color:#394a6a}
   .rd-gate .gate-feed{list-style:none;padding:0;margin:0;max-height:21rem;overflow-y:auto}
   .rd-gate .gate-feed li{display:grid;grid-template-columns:2rem minmax(0,1fr) auto;align-items:center;gap:.65rem;padding:10px 0;border-top:1px solid var(--line);font-weight:600}
   .rd-gate .gate-feed li::before,.rd-gate .gate-latest::before{content:"✓";display:grid;place-items:center;width:2rem;height:2rem;border-radius:50%;color:white;background:var(--accent)}
   .rd-gate .gate-latest::before{content:"◎";margin:0 auto .5rem}
   .rd-gate .gate-latest.has-record::before{content:"✓"}
   .rd-gate .gate-feed time{font-variant-numeric:tabular-nums;color:#334578}
   .rd-gate .gate-list{border-top:3px solid var(--accent)}
   .rd-gate .gate-list h3{display:flex;justify-content:space-between;gap:8px}
   .rd-gate [data-total]{color:#435797;font-size:.9rem}
   .rd-gate [data-preview][data-live]::after{content:"●  LIVE";position:absolute;top:8px;left:50%;transform:translateX(-50%);z-index:2;background:#142033db;color:white;border-radius:20px;padding:3px 10px;font:700 12px/1.5 system-ui;pointer-events:none}
   .rd-gate li small,.rd-gate [data-empty],.rd-gate [data-help],.rd-gate [data-tracking]{color:var(--muted);font-weight:400}
   .rd-gate .gate-idle{aspect-ratio:16/9;display:grid;place-content:center;justify-items:center;gap:14px;text-align:center;background:radial-gradient(ellipse at center,#244750,#142a36 70%);color:white;border-radius:12px}
   .rd-gate .gate-idle::before{content:"";width:60px;height:48px;border:2px dashed #86bcaf;border-radius:12px}
   .rd-gate .gate-main:has([data-body]:not([hidden])) .gate-idle{display:none}
   .rd-gate [data-preview]{max-width:100%!important;border-radius:12px;background:#142a36}
   .rd-gate [data-tools]{display:flex!important;flex-wrap:wrap}
   .rd-gate [hidden]{display:none!important}
   .rd-gate [role=status]{margin:10px 0 0;font-weight:600;overflow-wrap:anywhere}
   .rd-gate [role=status]:empty{display:none}
   @container (max-width:760px){.rd-gate .gate-grid{grid-template-columns:minmax(0,1fr)}}
   @container (max-width:440px){.rd-gate .gate-toolbar>*{width:100%}.rd-gate .gate-toolbar select,.rd-gate [data-usb] label{width:100%}}
  </style><div class="gate-grid"><section class="gate-main"><h3>กล้องหน้าโรงเรียน</h3><div class="gate-idle">เปิดกล้องเพื่อเริ่มสแกน</div><div class="gate-toolbar"></div></section><aside class="gate-side">
  <div class="gate-card gate-clock"><time></time><span></span></div>
  <section class="gate-card gate-latest"><h3>บันทึกล่าสุด</h3><strong>รอการสแกน</strong><small></small></section>
  <section class="gate-card gate-list"><h3>สแกนแล้วในรอบนี้ <span data-total>0 คน</span></h3><span data-empty>ยังไม่มีรายการในรอบนี้</span><ul class="gate-feed"></ul></section>
  </aside></div>`;
  const toolbar=layout.querySelector('.gate-toolbar');
  toolbar.append(panel.querySelector('[data-facing]').parentElement,panel.querySelector('[data-usb]'),panel.querySelector('[data-open]'));
  toolbar.before(body,notice);
  panel.append(layout);
  const clock=layout.querySelector('time'),latest=layout.querySelector('.gate-latest'),feed=layout.querySelector('ul'),empty=layout.querySelector('[data-empty]');
  const timeFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',timeStyle:'medium',hourCycle:'h23'});
  const dateFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'full'});
  let lastDay,total=0;
  const tally=layout.querySelector("[data-total]");
  function reset(){
   feed.replaceChildren();empty.hidden=false;total=0;tally.textContent="0 คน";latest.classList.remove("has-record");
   latest.querySelector('strong').textContent='รอการสแกน';latest.querySelector('small').textContent='';
  }
  function tick(){
   const now=new Date(),day=dateFormat.format(now);
   if(lastDay!==day){reset();clock.nextElementSibling.textContent=day;lastDay=day}
   clock.textContent=timeFormat.format(now);
  }
  tick();const timer=setInterval(tick,1000);
  return {dispose:()=>clearInterval(timer),record(name,detail,time,status){
   tick();
   latest.querySelector('strong').textContent=name;latest.querySelector('small').textContent=detail;
   latest.classList.add('has-record');tally.textContent=++total+' คน';
   const row=document.createElement('li'),person=document.createElement('div'),meta=document.createElement('small'),stamp=document.createElement('time');
   person.append(document.createTextNode(name),meta);meta.textContent=status;stamp.textContent=time;
   row.append(person,stamp);feed.prepend(row);empty.hidden=true;
   if(feed.children.length>8)feed.lastElementChild.remove();
  }};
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
   registration.count.textContent='พร้อมสแกน '+roster.filter(s=>registration.ids.has(String(s.id))).length+' จาก '+roster.length+' คน';
  };
  select.hidden=enroll.hidden=true;
  if(registration){
   open.before(select);
   select.hidden=false;
   open.textContent='เปิดกล้องลงทะเบียน';
   find('[data-auto]').parentElement.hidden=true;
   registration.filter.onchange=updateRoster;
   registration.next.onclick=()=>{
    const options=Array.from(select.options).slice(1);
    const index=options.findIndex(o=>o.value===registration.last);
    const ordered=options.slice(index+1).concat(options.slice(0,index+1));
    const next=ordered.find(o=>!registration.ids.has(o.value));
    if(next){select.value=next.value;notice.textContent='คนถัดไป • '+next.text}
    else notice.textContent='ลงทะเบียนครบแล้ว';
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
  function clearResults(){boxes.replaceChildren();candidates.replaceChildren()}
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
  function stop(){
   if(gate)preview.removeAttribute("data-live");
   ++epoch;flipRequested=false;flip.disabled=true;releaseCamera();
   for(const ref of gallery.values())ref.fill(0);
   persistent=false;permission=null;auto.checked=false;auto.disabled=true;streak.clear();
   device.disabled=refresh.disabled=false;
   lastGateFrame=0;snapshot.style.display='none';video.style.display='block';flip.hidden=false;
   snapshot.width=snapshot.height=0;tracking.textContent='';
   recentProof.clear();gallery.clear();clearTimeout(timer);enrollment=null;clearResults();body.hidden=true;open.disabled=false;facing.disabled=false;api=null;
   select.disabled=false;select.value='';notice.textContent='ปิดกล้องแล้ว สามารถเช็กชื่อด้วยมือได้';
  }
  const dashboard=gate?gateDashboard(panel,body,notice):null;
  const observer=new MutationObserver(()=>{if(!panel.isConnected){dashboard?.dispose();stop();observer.disconnect();window.removeEventListener('pagehide',stop);ownerDocument.removeEventListener('visibilitychange',onVisibility)}});
  observer.observe(document.body,{subtree:true,childList:true});
  function onVisibility(){if(document.hidden&&!body.hidden)stop()}
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',stop);
  open.onclick=async()=>{
   if(!active())return;
   const token=++epoch;device.disabled=refresh.disabled=true;open.disabled=true;facing.disabled=true;body.hidden=false;enroll.disabled=true;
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
   const color=id?'#157347':'#ab2457';
   Object.assign(frame.style,{position:'absolute',boxSizing:'border-box',border:'2px solid '+color,
    left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'});
   Object.assign(label.style,{position:'absolute',left:'-2px',top:box.y*preview.clientHeight>28?'-26px':'0',
    background:color,color:'white',fontSize:'14px',lineHeight:'24px',padding:'0 4px',whiteSpace:'nowrap',
    maxWidth:(1-box.x)*preview.clientWidth+'px',overflow:'hidden',textOverflow:'ellipsis'});
   label.textContent=id===undefined?'พบใบหน้า':id?names.get(id):'ไม่ทราบชื่อ';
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
   const request=enrollment;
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
    if(!located.length){
     if(registration&&request){enrollment=null;permission=null;enroll.disabled=select.disabled=false;notice.textContent='ยังไม่พบใบหน้า กรุณามองกล้องแล้วกดลงทะเบียนอีกครั้ง'}
     streak.clear();updateCandidates([]);return
    }
    if(gate&&located.length>4){streak.clear();tracking.textContent='พบเกิน 4 ใบหน้า กรุณาแบ่งกลุ่มสแกนครั้งละไม่เกิน 4 คน';return}
    if(registration&&!request)return;
    stage='descriptor';
    const faces=await new api.DetectAllFaceLandmarksTask(Promise.resolve(located),snapshot,true).withFaceDescriptors();
    if(!valid(token))return;
    if(request){
     if(faces.length===1){
      if(persistent){
       if(!window.confirm('บันทึกใบหน้าที่ถ่ายให้ '+names.get(request)+' ในฐานข้อมูล?')){
        enrollment=null;permission=null;enroll.disabled=select.disabled=false;return;
       }
       try{await faceStore('register',{student_id:request,embedding:Array.from(faces[0].descriptor),...permission})}
       catch(error){if(valid(token)){enrollment=null;permission=null;enroll.disabled=select.disabled=false;notice.textContent='บันทึกใบหน้าไม่สำเร็จ ตรวจข้อมูลยินยอม • '+error.message}return}
       if(!valid(token))return;
       if(registration){registration.ids.add(request);registration.last=request;updateRoster()}
      }else{gallery.get(request)?.fill(0);gallery.set(request,faces[0].descriptor.slice())}
      if(persistent){find('[data-ref]').value='';find('[data-signed]').value='';find('[data-expires]').value=''}
      auto.disabled=typeof savePresent!=='function';
      notice.textContent='ลงทะเบียนแล้ว • '+names.get(request);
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
    for(const id of streak.keys())if(!visible.has(id))streak.delete(id);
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
       dashboard.record(names.get(id),detail,result.time,result.status?statuses[result.status]:'หลังเวลาเกณฑ์');
       gateReceipts.set(id,names.get(id)+' • '+detail);saved.add(id);continue;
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
     const receipts=Array.from(visible,id=>gateReceipts.get(id)).filter(Boolean);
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
   if(!api||!active()||flipRequested||auto.checked||!select.value||enrollment)return;
   if(persistent){
    const ref=find('[data-ref]').value.trim(),signed=find('[data-signed]').value,expires=find('[data-expires]').value;
    if(!ref||!signed||!expires){notice.textContent='กรอกเลขเอกสาร วันที่ลงนาม และวันหมดอายุ';return}
    if(!window.confirm('ยืนยันตัวบุคคล '+names.get(select.value)+' และตรวจเอกสารความยินยอมของผู้ปกครองและนักเรียนสำหรับการจดจำใบหน้าเพื่อเช็กชื่อแล้ว?'))return;
    permission={recognition_guardian_consent_verified:true,recognition_student_assent_verified:true,recognition_purpose_acknowledged:true,recognition_consent_reference:ref,recognition_consent_date:signed,recognition_expires_on:expires};
   }else if(!window.confirm('ตรวจสอบชื่อและความยินยอมของอาสาสมัครแล้ว?'))return;
   enrollment=select.value;auto.disabled=true;enroll.disabled=select.disabled=true;
  };
  find('[data-remove]').onclick=async()=>{
   const id=select.value;
   if(!persistent||!admin||!id||enrollment||!window.confirm('ลบข้อมูลใบหน้าที่บันทึกไว้ของ '+names.get(id)+'?'))return;
   stop();
   try{await faceStore('remove',{student_id:id});if(registration){registration.ids.delete(id);updateRoster()}notice.textContent='ลบข้อมูลใบหน้าแล้ว • '+names.get(id)}
   catch(error){notice.textContent='ลบไม่สำเร็จ • '+error.message}
  };
  find('[data-stop]').textContent='ปิดกล้อง';
  find('[data-stop]').onclick=stop;
 }
 function manage({root,rooms,rosterFor,storeFor,openLegacy}){
  root.innerHTML='<section class="card stack"><h2>ลงทะเบียนใบหน้า</h2><label>ห้องเรียน <select data-room></select></label><p data-count role="status"></p><label><input type="checkbox" data-filter checked> เฉพาะผู้ที่ยังไม่ลงทะเบียน</label><div data-scanner></div><button type="button" class="button secondary" data-next>คนถัดไป</button><button type="button" class="button ghost" data-legacy>เปิดเครื่องมือภาพถ่าย RD Face Key เดิม</button></section>';
  const el=q=>root.querySelector(q),room=el('[data-room]'),slot=el('[data-scanner]'),filter=el('[data-filter]'),next=el('[data-next]'),count=el('[data-count]');
  for(const r of rooms)room.add(new Option(r.label,String(r.id)));
  async function load(){
   const id=room.value,anchor=document.createElement('div');
   slot.replaceChildren(anchor);next.disabled=true;filter.disabled=true;
   if(!id){count.textContent='ไม่พบห้องเรียน';return}
   count.textContent='กำลังโหลดรายชื่อนักเรียน…';
   const current=()=>anchor.isConnected&&room.value===id;
   const faceStore=(action,body={})=>storeFor(id,action,body);
   try{
    const [data,status]=await Promise.all([rosterFor(id),faceStore('status',{include_registered:true})]);
    if(!current())return;
    if(!Array.isArray(status.registered))throw Error('กรุณาอัปเดตบริการทะเบียนใบหน้าบนเซิร์ฟเวอร์');
    attach({list:anchor,roster:data.items,active:current,begin(){},admin:true,faceStore,
     registration:{ids:new Set(status.registered.map(String)),filter,next,count,last:null}});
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
