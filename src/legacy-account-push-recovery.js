'use strict';
// Optional account-scoped Push recovery panel. Does not alter the mandatory
// portal login module, Service Worker, credentials, or the original RAR files.
// No permission prompt, subscription or provider test runs without a click.
(()=>{
 const script=document.currentScript;
 if(!script||typeof MutationObserver==='undefined')return;
 const root=document.querySelector('#app');
 if(!root)return;
 const appBase=new URL('./',script.src);
 const roleSet=new Set(['student','guardian']);
 let observing=false,checking=false;
 const errNames={
  device_not_registered:'บัญชีนี้ยังไม่ได้บันทึกอุปกรณ์รับ Push',
  push_vapid_not_ready:'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่ากุญแจ Push',
  push_test_rate_limited:'ตรวจการรับแจ้งเตือนได้อีกครั้งใน 1 นาที',
  dispatcher_not_active:'ตัวส่ง Push ยังไม่ทำงาน',
  provider_rejected:'ผู้ให้บริการ Push ปฏิเสธคำขอ',
  network_or_crypto_error:'การเชื่อมต่อผู้ให้บริการ Push มีปัญหา',
  csrf_required:'สิทธิ์หมดอายุ กรุณาออกแล้วเข้าสู่ระบบใหม่',
  invalid_portal_role:'บัญชีที่เข้าสู่ระบบไม่ตรงกับประเภทอุปกรณ์',
  invalid_subscription_keys:'กุญแจรับ Push ของอุปกรณ์ไม่ถูกต้อง',
  invalid_subscription:'ข้อมูลสมัครรับ Push ไม่ถูกต้อง'
 };
 const bounded=(job,ms,reason)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error(reason)),ms);
  Promise.resolve(job).then(
   value=>{clearTimeout(timer);resolve(value)},
   error=>{clearTimeout(timer);reject(error)}
  );
 });
 const endpoint=role=>new URL('api/portal/'+
  (role==='student'?'student-push':'push')+'/',appBase);
 async function api(url,{method='GET',body,ms=10000}={}){
  const response=await bounded(fetch(url.href,{
   method,headers:{'Content-Type':'application/json'},
   credentials:'same-origin',cache:'no-store',
   body:body===undefined?undefined:JSON.stringify(body)
  }),ms,'เซิร์ฟเวอร์ไม่ตอบกลับภายในเวลาที่กำหนด');
  const data=await bounded(response.json().catch(()=>({})),ms,
   'อ่านผลตอบกลับของเซิร์ฟเวอร์ไม่สำเร็จ');
  if(!response.ok)throw Error(errNames[data.error]||data.error||
    'เซิร์ฟเวอร์ตอบ HTTP '+response.status);
  return data;
 }
 const isStandalone=()=>Boolean(navigator.standalone||
  window.matchMedia?.('(display-mode: standalone)').matches);
 const supported=()=>window.isSecureContext&&
  'serviceWorker' in navigator&&'PushManager' in window&&
  'Notification' in window;
 const keyBytes=value=>Uint8Array.from(
  atob(value.replace(/-/g,'+').replace(/_/g,'/')
    .padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
 async function workerRegistration(install,setStatus){
  const worker=navigator.serviceWorker;
  let reg=await bounded(worker.getRegistration(),8000,
   'ตรวจสอบ Service Worker นานเกินไป');
  if(!reg&&install){
   setStatus('กำลังลงทะเบียนบริการรับแจ้งเตือน...');
   reg=await bounded(worker.register('./sw.js',{updateViaCache:'none'}),
    10000,'ลงทะเบียน Service Worker ไม่สำเร็จภายในเวลาที่กำหนด');
  }
  if(!reg)return null;
  if(reg.active)return reg;
  if(!install)return null;
  setStatus('กำลังรอให้ Service Worker พร้อมใช้งาน...');
  return bounded(worker.ready,10000,'Service Worker ยังไม่พร้อม กรุณาเปิดแอปใหม่');
 }
 function mount(account,role){
  if(account.querySelector('[data-rd-push-recovery]'))return;
  const doc=account.ownerDocument||document;
  const section=doc.createElement('section');
  section.className='rd-portal-push-recovery';
  section.style.margin='12px 0 0';
  section.dataset.rdPushRecovery='1';
  const heading=doc.createElement('h2');
  heading.textContent='การตรวจสอบเพิ่มเติม';
  heading.hidden=true;
  const description=doc.createElement('p');
  description.textContent='ใช้เฉพาะกรณีเปิดรับแล้วแต่การแจ้งเตือนยังไม่ทำงาน';
  description.hidden=true;
  const open=doc.createElement('button');
  open.type='button';open.className='rd-portal-outline';
  open.textContent='มีปัญหาการแจ้งเตือน? ตรวจสอบเพิ่มเติม';
  const details=doc.createElement('div');
  details.hidden=true;details.style.display='none';
  const status=doc.createElement('p');
  status.setAttribute('role','status');
  status.setAttribute('aria-live','polite');
  status.textContent='ยังไม่ได้ตรวจสถานะ';
  const controls=doc.createElement('div');
  controls.className='rd-portal-settings-actions';
  const verify=doc.createElement('button');
  verify.type='button';verify.className='rd-portal-outline';
  verify.textContent='ตรวจสถานะอีกครั้ง';
  const enable=doc.createElement('button');
  enable.type='button';enable.className='rd-portal-primary';
  enable.textContent='สมัครรับ Push อุปกรณ์นี้';
  const test=doc.createElement('button');
  test.type='button';test.className='rd-portal-outline';
  test.textContent='ตรวจการรับแจ้งเตือน';
  test.disabled=true;
  controls.append(verify,enable,test);
  details.append(status,controls);
  section.append(heading,description,open,details);
  const pushSection=account.querySelector('.rd-portal-push-settings');
  if(pushSection?.insertAdjacentElement)
   pushSection.insertAdjacentElement('afterend',section);
  else account.append(section);
  const base=endpoint(role);
  let busy=false,enrolled=false,deliveryReady=false;
  const setStatus=value=>{status.textContent=String(value)};
  const stateButtons=value=>{
   verify.disabled=value;enable.disabled=value;test.disabled=value;
  };
  async function refresh(){
   if(!supported()){
    setStatus('อุปกรณ์หรือเบราว์เซอร์นี้ยังไม่รองรับ Push');
    enable.disabled=true;test.disabled=true;return;
   }
   setStatus('กำลังตรวจสถานะ Push...');
   const [config,reg]=await Promise.all([
    api(new URL('config',base)),
    workerRegistration(false,setStatus)
   ]);
   const subscription=reg?.pushManager?
    await bounded(reg.pushManager.getSubscription(),8000,
     'ตรวจสอบการสมัครรับ Push ของอุปกรณ์นานเกินไป'):null;
   const owned=subscription?
    await api(new URL('status',base),{
     method:'POST',body:{endpoint:subscription.endpoint}
    }):{subscribed:false};
   const isOwned=owned.subscribed===true;
   enrolled=isOwned;deliveryReady=config.delivery_ready===true;
   enable.disabled=!config.enabled||isOwned||
    Notification.permission==='denied';
   test.disabled=!enrolled||!deliveryReady;
   if(!config.enabled)
    setStatus('เซิร์ฟเวอร์ยังไม่พร้อมสมัครรับ Push');
   else if(Notification.permission==='denied')
    setStatus('ต้องอนุญาตการแจ้งเตือนในการตั้งค่าอุปกรณ์');
   else if(isOwned)
    setStatus(config.delivery_ready?
     'อุปกรณ์นี้สมัครรับการแจ้งเตือนสำหรับบัญชีนี้แล้ว':
     'สมัครรับ Push แล้ว • กำลังรอตัวส่งแจ้งเตือน');
   else if(Notification.permission==='granted')
    setStatus('อนุญาตการแจ้งเตือนแล้ว แต่ยังไม่ได้สมัครรับ Push กับบัญชีนี้');
   else setStatus('ยังไม่ได้อนุญาตและสมัครรับ Push สำหรับบัญชีนี้');
  }
  async function safeRefresh(){
   if(busy)return;
   busy=true;stateButtons(true);
   try{await bounded(refresh(),20000,'ตรวจสถานะ Push นานเกินไป')}
   catch(error){
    setStatus('ตรวจ Push ไม่สำเร็จ: '+String(error?.message||error));
    enable.disabled=!supported()||Notification.permission==='denied';
    test.disabled=true;
   }finally{busy=false;verify.disabled=false}
  }
  open.addEventListener('click',()=>{
   details.hidden=!details.hidden;
   details.style.display=details.hidden?'none':'block';
   if(!details.hidden)void safeRefresh();
  });
  verify.addEventListener('click',()=>{void safeRefresh()});
  enable.addEventListener('click',()=>{
   if(busy)return;
   if(!supported()){setStatus('อุปกรณ์นี้ไม่รองรับ Push');return}
   if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!isStandalone()){
    setStatus('iPhone: ต้องเปิดแอปจากไอคอนบนหน้าจอโฮมก่อน');return;
   }
   // Invoke the permission prompt directly in the user gesture, not after
   // any async API/worker call. Consent alone is not a successful subscription.
   const permission=Notification.permission==='granted'?
    Promise.resolve('granted'):Notification.requestPermission();
   busy=true;stateButtons(true);
   void (async()=>{
    setStatus('กำลังตรวจสอบสิทธิ์แจ้งเตือนบนอุปกรณ์...');
    if(await bounded(permission,15000,'ไม่ได้รับคำตอบการอนุญาต Push')!=='granted')
     throw Error('ยังไม่ได้อนุญาตการแจ้งเตือน');
    setStatus('อนุญาตแล้ว • กำลังตรวจการตั้งค่า Push ของโรงเรียน...');
    const config=await api(new URL('config',base));
    if(!config.enabled||!config.publicKey)
     throw Error('เซิร์ฟเวอร์ยังไม่พร้อมเปิดรับ Push');
    const reg=await workerRegistration(true,setStatus);
    if(!reg?.pushManager)throw Error('Service Worker ไม่รองรับการสมัครรับ Push');
    setStatus('กำลังสมัครรับ Push กับอุปกรณ์...');
    let subscription=await bounded(reg.pushManager.getSubscription(),9000,
     'ตรวจสอบการสมัครรับของอุปกรณ์นานเกินไป');
    if(!subscription){
     subscription=await bounded(reg.pushManager.subscribe({
      userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)
     }),15000,'สมัครรับ Push กับ iPhone นานเกินไป');
    }
    setStatus('กำลังบันทึกอุปกรณ์กับบัญชีที่เข้าสู่ระบบ...');
    await api(new URL('subscribe',base),{
     method:'POST',body:subscription.toJSON(),ms:15000
    });
    const ownership=await api(new URL('status',base),{
     method:'POST',body:{endpoint:subscription.endpoint}
    });
    if(ownership.subscribed!==true)
     throw Error('ยังตรวจไม่พบอุปกรณ์ที่บันทึกกับบัญชีนี้');
    setStatus('สมัครรับ Push กับบัญชีนี้สำเร็จ'+
     (config.delivery_ready?'':' • รอตัวส่งแจ้งเตือน'));
    enrolled=true;deliveryReady=config.delivery_ready===true;
    test.disabled=!deliveryReady;enable.disabled=true;
   })().catch(error=>{
    setStatus('สมัครรับ Push ไม่สำเร็จ: '+String(error?.message||error));
    enable.disabled=false;
   }).finally(()=>{busy=false;verify.disabled=false});
  });
  test.addEventListener('click',()=>{
   if(busy)return;
   busy=true;stateButtons(true);
   void (async()=>{
    setStatus('กำลังส่งข้อความตรวจการรับแจ้งเตือน…');
    const reg=await workerRegistration(false,setStatus);
    const subscription=reg?.pushManager?
     await bounded(reg.pushManager.getSubscription(),8000,
      'ตรวจสอบอุปกรณ์นานเกินไป'):null;
    if(!subscription)throw Error('ยังไม่มีการสมัครรับ Push บนอุปกรณ์นี้');
    const result=await api(new URL('test',base),{
     method:'POST',body:{endpoint:subscription.endpoint},ms:16000
    });
    if(result.accepted){
     setStatus('ผู้ให้บริการรับคำขอแล้ว กรุณาดูข้อความแจ้งเตือนบนอุปกรณ์นี้');
    }else{
     setStatus('ส่งข้อความตรวจการรับแจ้งเตือนไม่สำเร็จ: '+
      (errNames[result.code]||result.code||'ไม่ทราบสาเหตุ')+
      (result.providerStatus?' (HTTP '+result.providerStatus+')':''));
    }
   })().catch(error=>{
    setStatus('ส่งข้อความตรวจการรับแจ้งเตือนไม่สำเร็จ: '+String(error?.message||error));
   }).finally(()=>{busy=false;verify.disabled=false;
    // Fetch the account-scoped ownership/dispatch state again on demand.
    enable.disabled=enrolled;test.disabled=!enrolled||!deliveryReady;
   });
  });
 }
 async function inspect(){
  const account=root.querySelector('[data-portal-panel="account"]');
  if(!account||account.querySelector('[data-rd-push-recovery]')||checking)return;
  const role=account.closest('.rd-portal-mobile')?.dataset.role;
  if(!roleSet.has(role))return;
  checking=true;
  try{
   const me=await api(new URL('api/portal/auth/me',appBase),{ms:8000});
   if(me.account?.role===role&&account.isConnected&&
      !account.querySelector('[data-rd-push-recovery]'))mount(account,role);
  }catch{/* Never affect the original login or attendance UI. */}
  finally{checking=false}
 }
 const observer=new MutationObserver(()=>{
  if(observing)return;
  observing=true;
  setTimeout(()=>{observing=false;void inspect()},100);
 });
 observer.observe(root,{childList:true,subtree:true});
 void inspect();
})();
