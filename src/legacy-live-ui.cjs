'use strict';
// Presentation-only cleanup for the live RD CONNECT site. This never touches
// the original 108-file UI bundle on disk and never changes auth/SQL APIs.
// Preserve honest errors for unsupported actions and feature-specific rules.

function patchAffairsRecipientStatusUi(source){
 let text=String(source);
 if(text.includes('RD_AFFAIRS_RECIPIENT_STATUS_V37'))return text;
 const pairs=[
  ["messageStudent:null,messageSent:[]","messageStudent:null,messageSent:[],messageRecipientError:''"],
  ["   ${student?`<div class=\"summary\"><strong>ผู้รับ:","   ${state.messageRecipientError?`<p class=\"warn\" role=\"alert\">${esc(state.messageRecipientError)}</p>`:''}\n   ${student?`<div class=\"summary\"><strong>ผู้รับ:"],
  ["  bind('[data-affairs-msg-select]','click',(_,el)=>{\n   state.messageStudent=state.messageMatches.find(x=>x.id===Number(el.dataset.affairsMsgSelect))||null;\n   return messages();\n  });","  bind('[data-affairs-msg-select]','click',async(_,el)=>{\n   const selected=state.messageMatches.find(x=>x.id===Number(el.dataset.affairsMsgSelect))||null;\n   if(!selected)return;\n   state.messageRecipientError='';\n   const result=await api('/api/affairs/messages/recipient-status?student_id='+encodeURIComponent(selected.id));\n   if(!result.available){\n    const hints={\n     student_account_not_linked:'นักเรียนยังไม่ได้เชื่อมบัญชีผู้เรียน กรุณาสร้างหรือเชื่อมบัญชีที่เมนูบัญชีนักเรียน',\n     student_account_inactive:'บัญชีผู้เรียนปิดใช้งาน กรุณาเปิดบัญชีที่เมนูบัญชีนักเรียน',\n     student_account_wrong_role:'บัญชีที่เชื่อมอยู่มีประเภทไม่ถูกต้อง โปรดให้ผู้ดูแลตรวจสอบ',\n     student_inactive:'รายชื่อนักเรียนนี้ปิดใช้งานในทะเบียน โปรดตรวจสอบก่อนส่ง'\n    };\n    state.messageRecipientError=hints[result.reason]||'ไม่พบบัญชีนักเรียนที่พร้อมรับข้อความ';\n    state.messageStudent=null;\n    return messages();\n   }\n   state.messageStudent=selected;\n   return messages();\n  });"],
  ["   state.messageStudent=null;await messages();","   state.messageStudent=null;state.messageRecipientError='';await messages();"],
 ];
 if(pairs.some(([needle])=>!text.includes(needle))){
  console.warn('RD_AFFAIRS_RECIPIENT_STATUS_LAYOUT_VARIANT');return text;
 }
 for(const [needle,replacement] of pairs)text=text.replace(needle,replacement);
 return text+'\n/* RD_AFFAIRS_RECIPIENT_STATUS_V37 */\n';
}
function patchPushClientUi(source){
 let text=String(source);
 if(text.includes('RD_PUSH_DEVICE_OWNERSHIP_V38'))return text;
 const lookup="  if(canPush)try{subscribed=Boolean(await (await sw()).pushManager.getSubscription())}catch{}";
 const own="  if(canPush)try{const sub=await (await sw()).pushManager.getSubscription();\n"+
  "   if(sub){const res=await api('/api/push/status',{method:'POST',body:{endpoint:sub.endpoint}});\n"+
  "    subscribed=res.subscribed===true}}\n  catch{}";
 const disable="  // Always unsubscribe locally, even if the user is offline during logout.";
 const safe="  // A browser subscription can belong to another login on this origin.\n"+
  "  const mine=await api('/api/push/status',{method:'POST',body:{endpoint:subscription.endpoint}});\n"+
  "  if(!mine.subscribed){if(!silent)toast('อุปกรณ์นี้ไม่ได้สมัครรับ Push ด้วยบัญชีปัจจุบัน');return false}\n";
 const read="   enabled:remote.enabled===true,publicKey:remote.publicKey||''};";
 const status="   enabled:remote.enabled===true,deliveryReady:remote.delivery_ready===true,publicKey:remote.publicKey||''};";
 const swWait=' async function sw(){return navigator.serviceWorker.ready;}';
 const swReady=' async function sw(){return navigator.serviceWorker.getRegistration?.()||null;}';
 const enableReg='  const registration=await sw();\n  let subscription=await registration.pushManager.getSubscription();';
 const enableReady="  const registration=await sw();\n  if(!registration?.pushManager){toast('ยังไม่ได้ลงทะเบียนบริการ Push บนอุปกรณ์นี้',true);return false}\n  let subscription=await registration.pushManager.getSubscription();";
 const disableSub='  const subscription=await (await sw()).pushManager.getSubscription();';
 const disableReady='  const registration=await sw();\n  if(!registration?.pushManager)return false;\n  const subscription=await registration.pushManager.getSubscription();';
 const testReg='  const registration=await sw();\n  const sub=await registration.pushManager.getSubscription();';
 const testReady="  const registration=await sw();\n  if(!registration?.pushManager)return {accepted:false,code:'device_not_registered'};\n  const sub=await registration.pushManager.getSubscription();";
 const configCall="remote=await api('/api/push/config')";
 const boundedConfig="remote=await api('/api/push/config',{timeoutMs:4500})";
 if(![lookup,disable,read,swWait,enableReg,disableSub,testReg,configCall].every(x=>text.includes(x)))return text;
 text=text.replace(lookup,own).replace(disable,safe+disable).replace(read,status)
  .replace(swWait,swReady).replace(enableReg,enableReady)
  .replace(disableSub,disableReady).replace(testReg,testReady)
  .replace(configCall,boundedConfig);
 // ServiceWorker.ready may never settle when the preview intentionally skips
 // registration. getRegistration() resolves with null and never blocks a menu.
 return text+'\n/* RD_PUSH_DEVICE_OWNERSHIP_V38 */\n';
}
// Make the live student/guardian Push enrollment responsive even when the
// initial PWA registration failed. The unmodified original UI waits forever on
// serviceWorker.ready after permission is granted; never leave the user stuck.
function patchPortalPushEnrollment(source){
 let text=String(source);
 if(text.includes('RD_PORTAL_PUSH_ENROLL_V48'))return text;
 const start=" async function subscription(){";
 const registrationRead="  const registration=await navigator.serviceWorker.ready;\n  return registration.pushManager.getSubscription();";
 const registrationWrite="  const registration=await navigator.serviceWorker.ready;\n  let sub=await registration.pushManager.getSubscription();";
 const permission="  const permitted=await Notification.requestPermission();";
 const config="  const config=await call(base+'/config');\n  if(!config.enabled||!config.publicKey)throw Error('เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า VAPID');";
 const persist="  try{await call(base+'/subscribe',{method:'POST',body:sub.toJSON()})}";
 const click="   enable().catch(error=>message(error.message,true));";
 if(![start,registrationRead,registrationWrite,permission,config,persist,click].every(x=>text.includes(x))){
  console.warn('RD_PORTAL_PUSH_ENROLL_LAYOUT_VARIANT');return text;
 }
 const helper=[
  " // Permission approval is not subscription approval: always show the stage.",
  " const progress=(status)=>{",
  "  const output=select('#'+dom('Status'));",
  "  if(output)output.textContent=status;",
  " };",
  " async function workerRegistration(install=false){",
  "  const worker=navigator.serviceWorker;",
  "  let registration;",
  "  try{registration=await worker.getRegistration?.()||null}",
  "  catch(error){if(!install)return null;throw Error('ตรวจสอบ Service Worker ไม่สำเร็จ: '+String(error?.message||error))}",
  "  if(!registration&&install){",
  "   progress('กำลังลงทะเบียนบริการ Push...');",
  "   try{registration=await worker.register('./sw.js',{updateViaCache:'none'})}",
  "   catch(error){throw Error('ลงทะเบียน Service Worker ไม่สำเร็จ: '+String(error?.message||error))}",
  "  }",
  "  if(!registration)return null;",
  "  if(registration.active)return registration;",
  "  if(!install)return null;",
  "  progress('กำลังรอให้บริการแจ้งเตือนพร้อมใช้งาน...');",
  "  return Promise.race([",
  "   worker.ready,",
  "   new Promise((_,reject)=>setTimeout(()=>reject(",
  "    Error('Service Worker ยังไม่พร้อม กรุณาโหลดหน้าเว็บใหม่แล้วลองอีกครั้ง')),8000))",
  "  ]);",
  " }"
 ].join('\n')+'\n';
 text=text.replace(start,helper+start);
 text=text.replace(registrationRead,
  "  const registration=await workerRegistration(false);\n  return registration?.pushManager?registration.pushManager.getSubscription():null;");
 text=text.replace(registrationWrite,
  "  const registration=await workerRegistration(true);\n  if(!registration?.pushManager)throw Error('อุปกรณ์นี้ยังไม่พร้อมสมัคร Push');\n  progress('กำลังสมัครรับ Push กับอุปกรณ์...');\n  let sub=await registration.pushManager.getSubscription();");
 text=text.replace(permission,"  progress('กำลังขออนุญาตการแจ้งเตือน...');\n"+permission);
 text=text.replace(config,"  progress('อนุญาตแล้ว • กำลังตรวจสอบระบบ Push...');\n"+config);
 text=text.replace(persist,"  progress('กำลังบันทึกการสมัครรับ Push ของบัญชีนี้...');\n"+persist);
 text=text.replace(click,
  "   enable().catch(error=>{\n    const reason='เปิดรับ Push ไม่สำเร็จ: '+String(error?.message||error);\n    progress(reason);message(reason,true);\n    const button=select('#'+dom('Enable'));if(button)button.disabled=false;\n   });");
 return text+'\n/* RD_PORTAL_PUSH_ENROLL_V48 */\n';
}

// In iOS standalone mode, status initialization (not just the enable action)
// may hang on a pending service-worker lookup, subscription check or fetch.
// Keep all stages observable; permission granted != registered device.
function patchPortalPushStatusRecovery(source){
 let text=String(source);
 if(text.includes('RD_PORTAL_PUSH_STATUS_V49'))return text;
 const refreshStart=text.indexOf(' async function refresh(){');
 const refreshEnd=text.indexOf(' async function enable(){',refreshStart);
 const introStart=text.indexOf(' async function introStatus(){');
 const introEnd=text.indexOf(' async function refresh(){',introStart);
 const enableStart=text.indexOf(' async function enable(){');
 const enableEnd=text.indexOf(' async function disable(',enableStart);
 const testStart=text.indexOf(' async function testPush(){');
 const testEnd=text.indexOf(' function bind(){',testStart);
 if(refreshStart<0||refreshEnd<0||introStart<0||introEnd<0||
    enableStart<0||enableEnd<0||testStart<0||testEnd<0||
    !text.includes('async function workerRegistration(install=false)')){
   console.warn('RD_PORTAL_PUSH_STATUS_LAYOUT_VARIANT');return text;
 }
 const timeout=[
  " const bounded=(job,ms,label)=>new Promise((resolve,reject)=>{",
  "  const timer=setTimeout(()=>{",
  "   const error=Error(label);error.code='push_enroll_timeout';reject(error)",
  "  },ms);",
  "  timer?.unref?.();",
  "  Promise.resolve(job).then(value=>{",
  "   if(typeof clearTimeout==='function')clearTimeout(timer);resolve(value)",
  "  },error=>{",
  "   if(typeof clearTimeout==='function')clearTimeout(timer);reject(error)",
  "  });",
  " });"
 ].join('\n')+'\n';
 const intro=[
  " async function introStatus(){",
  "  if(!supported())return {canPush:false,enabled:false,permission:'unsupported',subscribed:false};",
  "  try{",
  "   const [config,sub]=await bounded(Promise.all([call(base+'/config'),subscription()]),",
  "    8000,'ตรวจสอบ Push หมดเวลา');",
  "   const owned=sub?await bounded(call(base+'/status',{method:'POST',body:{endpoint:sub.endpoint}}),",
  "    8000,'ตรวจสอบสิทธิ์อุปกรณ์หมดเวลา'):{subscribed:false};",
  "   return {canPush:true,enabled:config.enabled===true,",
  "    permission:Notification.permission,subscribed:owned.subscribed===true};",
  "  }catch{return {canPush:true,enabled:false,permission:Notification.permission,subscribed:false}}",
  " }"
 ].join('\n')+'\n';
 const refresh=[
  " async function refresh(){",
  "  const target=select('#'+dom('Status')),enable=select('#'+dom('Enable'));",
  "  const disable=select('#'+dom('Disable')),test=select('#'+dom('Test'));",
  "  if(!target)return;",
  "  if(!supported()){",
  "   target.textContent='อุปกรณ์หรือเบราว์เซอร์นี้ยังไม่รองรับ Push';",
  "   if(enable)enable.disabled=true;if(disable)disable.disabled=true;if(test)test.disabled=true;",
  "   return;",
  "  }",
  "  progress('กำลังตรวจสอบการสมัครรับ Push ของบัญชีนี้...');",
  "  if(test)test.disabled=true;",
  "  try{",
  "   const [config,sub]=await bounded(Promise.all([call(base+'/config'),subscription()]),",
  "    8000,'การตรวจสอบสถานะ Push ใช้เวลานานเกินไป');",
  "   const owned=sub?await bounded(call(base+'/status',{method:'POST',body:{endpoint:sub.endpoint}}),",
  "    8000,'ตรวจสอบสิทธิ์อุปกรณ์ไม่สำเร็จภายในเวลาที่กำหนด'):{subscribed:false};",
  "   const enrolled=owned.subscribed===true;",
  "   target.textContent=!config.enabled?'เซิร์ฟเวอร์ยังไม่พร้อมสมัครรับ Push':",
  "    Notification.permission==='denied'?'ต้องอนุญาตการแจ้งเตือนในตั้งค่า iPhone':",
  "    enrolled&&!config.delivery_ready?'อุปกรณ์นี้เปิดรับ Push แล้ว • รอเปิดบริการจัดส่ง':",
  "    enrolled?'อุปกรณ์นี้เปิดรับ Push '+(student?'นักเรียน':'ผู้ปกครอง')+'แล้ว':",
  "    Notification.permission==='granted'?'อนุญาตแล้ว แต่ยังไม่ได้สมัครรับ Push กับบัญชีนี้':",
  "    'ยังไม่ได้เปิดรับ Push สำหรับบัญชีนี้';",
  "   if(enable)enable.disabled=!config.enabled||Notification.permission==='denied'||enrolled;",
  "   if(disable)disable.disabled=!enrolled;",
  "   if(test)test.disabled=!enrolled||!config.delivery_ready;",
  "  }catch(error){",
  "   progress('ตรวจสอบ Push ไม่สำเร็จ: '+String(error?.message||error));",
  "   if(enable)enable.disabled=Notification.permission==='denied';",
  "   if(disable)disable.disabled=true;if(test)test.disabled=true;",
  "  }",
  " }"
 ].join('\n')+'\n';
 text=text.slice(0,refreshStart)+refresh+text.slice(refreshEnd);
 const p=text.indexOf(' async function introStatus(){'),q=text.indexOf(' async function refresh(){',p);
 text=text.slice(0,p)+intro+text.slice(q);
 const e=text.indexOf(' async function enable(){'),h=text.indexOf(' async function disable(',e);
 let enableText=text.slice(e,h);
 const swap=(a,b)=>{
  if(!enableText.includes(a))throw Error('RD_PORTAL_PUSH_STATUS_ENABLE_ANCHOR_MISSING: '+a.slice(0,60));
  enableText=enableText.replace(a,b);
 };
 swap("const config=await call(base+'/config');",
  "const config=await bounded(call(base+'/config'),8000,'ตรวจสอบการตั้งค่า Push ไม่สำเร็จ');");
 swap("const registration=await workerRegistration(true);",
  "const registration=await bounded(workerRegistration(true),10000,'Service Worker ไม่พร้อมในเวลาที่กำหนด');");
 swap("let sub=await registration.pushManager.getSubscription();",
  "let sub=await bounded(registration.pushManager.getSubscription(),8000,'ตรวจสอบอุปกรณ์ Push หมดเวลา');");
 swap("if(!sub)sub=await registration.pushManager.subscribe({\n   userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)\n  });",
  "if(!sub)sub=await bounded(registration.pushManager.subscribe({\n   userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)\n  }),15000,'สมัครรับ Push กับ iPhone ใช้เวลานานเกินไป');");
 swap("try{await call(base+'/subscribe',{method:'POST',body:sub.toJSON()})}",
  "try{await bounded(call(base+'/subscribe',{method:'POST',body:sub.toJSON()}),10000,\n   'บันทึกอุปกรณ์กับเซิร์ฟเวอร์หมดเวลา กรุณากดตรวจสถานะอีกครั้ง')}");
 // On ambiguous HTTP timeout the server may have committed. Keep browser
 // subscription for retry instead of deleting it and creating a stale row.
 swap("catch(error){if(wasNew)await sub.unsubscribe().catch(()=>{});throw error}",
  "catch(error){if(wasNew&&error?.code!=='push_enroll_timeout')await sub.unsubscribe().catch(()=>{});throw error}");
 text=text.slice(0,e)+enableText+text.slice(h);
 const k=text.indexOf(' async function testPush(){'),l=text.indexOf(' function bind(){',k);
 let testText=text.slice(k,l);
 if(!testText.includes("const result=await call(base+'/test',{method:'POST',body:{endpoint:sub.endpoint}});"))
  throw Error("test action anchor missing");
 testText=testText.replace("const result=await call(base+'/test',{method:'POST',body:{endpoint:sub.endpoint}});",
  "const result=await bounded(call(base+'/test',{method:'POST',body:{endpoint:sub.endpoint}}),15000,\n   'ส่ง Push ทดสอบไม่ตอบกลับภายในเวลาที่กำหนด');");
 testText=testText.replace("network_or_crypto_error:'เครือข่ายหรือการเข้ารหัสแจ้งเตือนมีปัญหา'",
  "network_or_crypto_error:'เครือข่ายหรือการเข้ารหัสแจ้งเตือนมีปัญหา',\n   push_test_rate_limited:'ทดสอบได้อีกครั้งหลัง 1 นาที'");
 text=text.slice(0,k)+testText+text.slice(l);
 const wrapper="export function createPortalPush({call,select,message,role='guardian'}){";
 if(!text.includes(wrapper))throw Error("portal factory missing");
 // Bounded helper lives in factory scope, including both student and guardian.
 text=text.replace(wrapper,wrapper+'\n'+timeout);
 return text+'\n/* RD_PORTAL_PUSH_STATUS_V49 */\n';
}

function patchPushPortalUi(source){
 let text=String(source);
 if(text.includes('RD_PUSH_PORTAL_DISPATCH_STATUS_V38'))return text;
 const found="   target.textContent=!config.enabled?'เซิร์ฟเวอร์ยังไม่พร้อมส่ง Push':";
 const status="   target.textContent=!config.enabled?'เซิร์ฟเวอร์ยังไม่พร้อมรับสมัคร Push':\n"+
  "    !config.delivery_ready&&owned.subscribed?'อุปกรณ์นี้สมัครรับ Push แล้ว • รอเปิดบริการจัดส่ง':";
 const test="   const test=select('#'+dom('Test'));if(test)test.disabled=!owned.subscribed||!config.enabled;";
 const disabled="   const test=select('#'+dom('Test'));if(test)test.disabled=!owned.subscribed||!config.delivery_ready;";
 if(!text.includes(found)||!text.includes(test))return text;
 text=text.replace(found,status).replace(test,disabled)
  .replace("   network_or_crypto_error:'เครือข่ายหรือการเข้ารหัสแจ้งเตือนมีปัญหา'",
   "   network_or_crypto_error:'เครือข่ายหรือการเข้ารหัสแจ้งเตือนมีปัญหา',\n   dispatcher_not_active:'ยังไม่ได้เปิดบริการจัดส่ง Push ของ MariaDB'");
 return text+'\n/* RD_PUSH_PORTAL_DISPATCH_STATUS_V38 */\n';
}
// The original notification center already receives the dispatcher diagnostics.
// Show the worker state separately from device opt-in and provider receipts.
function patchPushDispatcherStatus(source){
 let text=String(source);
 const marker='/* RD_PUSH_WORKER_STATUS_V54 */';
 if(text.includes(marker))return text;
 const key='  const deviceCount=Number(diagnostics?.registeredDevices||0);';
 const field='    <p class="muted">อุปกรณ์ที่บัญชีนี้สมัครรับในระบบ: ${deviceCount} เครื่อง</p>';
 if(text.split(key).length!==2||text.split(field).length!==2){
  console.warn('RD_PUSH_WORKER_STATUS_LAYOUT_VARIANT');
  return text;
 }
 const state=[
  '   const worker=diagnostics?.dispatcher;',
  '   const workerReady=worker?.ready===true;',
  '   const workerCode=worker?.code;',
  "   const workerMessage=!diagnostics||!worker?'ยังตรวจสอบตัวส่ง Push ไม่สำเร็จ':",
  "    workerReady?'ตัวส่ง Push ทำงานล่าสุดแล้ว (ไม่ได้ยืนยันว่าแจ้งเตือนแสดงบนมือถือ)':",
  "    workerCode==='dispatcher_no_heartbeat'?'ตั้งค่าตัวส่งแล้ว แต่ยังไม่พบประวัติการทำงาน':",
  "    workerCode==='dispatcher_heartbeat_stale'?'ไม่พบการทำงานล่าสุดของตัวส่ง Push กรุณาตรวจเซิร์ฟเวอร์':",
  "    workerCode==='dispatcher_not_active'?'ยังไม่ได้เปิดบริการจัดส่ง Push':",
  "    workerCode==='cutover_required'?'ยังไม่ได้กำหนดเวลาเริ่มส่ง Push':",
  "    workerCode==='database_not_allowed'?'ฐานข้อมูลยังไม่พร้อมสำหรับตัวส่ง Push':",
  "    workerCode==='missing_settings'?'การตั้งค่า VAPID ยังไม่ครบ':",
  "    'ตัวส่ง Push ยังไม่พร้อม กรุณาตรวจการตั้งค่า';",
  '   const workerDate=worker?.lastRun?Date.parse(worker.lastRun):NaN;',
  "   const workerTime=Number.isFinite(workerDate)?new Date(workerDate).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):'ไม่มีข้อมูล';"
 ].join('\n');
 const display='    <p class="${workerReady?\'ok\':\'warn\'}" role="status">สถานะบริการส่ง Push: ${esc(workerMessage)}</p>\n'+
  '    <p class="muted">บันทึกการทำงานล่าสุด (เวลาไทย): ${esc(workerTime)}</p>\n';
 text=text.replace(key,state+'\n'+key)
  .replace(field,display+field);
 return text+'\n'+marker+'\n';
}
function patchPushStaffSettings(source){
 let text=String(source);
 if(text.includes('RD_PUSH_STAFF_STATUS_V38'))return text;
 const status="   st.subscribed?'อุปกรณ์นี้เปิดรับการแจ้งเตือนแล้ว':'ยังไม่ได้เปิด Push บนอุปกรณ์นี้';";
 const info="   st.subscribed&&!st.deliveryReady?'อุปกรณ์นี้สมัครรับไว้แล้ว แต่บริการจัดส่ง Push ยังไม่เปิด':\n"+
  "   st.subscribed?'อุปกรณ์นี้สมัครรับการแจ้งเตือนแล้ว':'ยังไม่ได้เปิด Push บนอุปกรณ์นี้';";
 if(!text.includes(status)||!text.includes("!diag?.ready?'disabled'"))return text;
 text=text.replace(status,info)
  .replace("!diag?.ready?'disabled'","!diag?.ready||!diagnostics?.dispatcher?.ready?'disabled'")
  .replace("     network_or_crypto_error:'เครือข่ายขัดข้องหรือเข้ารหัส Push ไม่สำเร็จ',",
   "     network_or_crypto_error:'เครือข่ายขัดข้องหรือเข้ารหัส Push ไม่สำเร็จ',\n     dispatcher_not_active:'บริการจัดส่ง Push ของ MariaDB ยังไม่เปิดใช้งาน',")
  .replace('ผลแจ้งเตือนหนีเรียนล่าสุด: ', 'สถานะคิวแจ้งเตือนล่าสุด: ')
  // A HTTP 2xx is provider acceptance, not confirmed phone display.
  .replace("   last?.state==='delivered'?'ผู้ให้บริการรับ Push ล่าสุดแล้ว (ยังไม่รับประกันว่ามือถือแสดง)':",
   "   last?.receiptState==='accepted'?'ผู้ให้บริการรับคำขอ Push แล้ว (ยังไม่ยืนยันว่ามือถือแสดง)':\n   last?.state==='sent'?'คิวระบุว่าส่งแล้ว แต่ยังไม่มีหลักฐานตอบรับรายอุปกรณ์':")
  .replace("'ส่ง Push ล่าสุดไม่สำเร็จ': 'ยังไม่มีผลส่ง Push ที่บันทึกไว้'",
   "'ส่ง Push ล่าสุดไม่สำเร็จ':\n   last?.state==='processing'?'กำลังดำเนินการส่ง':\n   last?.state==='queued'?'อยู่ในคิวรอส่ง': 'ยังไม่มีผลส่ง Push ที่บันทึกไว้'");
 const signature="export function createNotificationSettings({api,pwaTools,mount,toast,safeRun,showTab,getAlerts}){";
 const entry=" async function load(){\n  const st=await pwaTools.check();";
 const pending="  const pending=Math.max(0,Number(snapshot?.alerts||0));";
 if([signature,entry,pending,...["api('/api/dashboard?date='+encodeURIComponent(day))","api('/api/truancy/advisor')","api('/api/push/diagnostics')"]].every(x=>text.includes(x))){
  text=text.replace(signature,"export function createNotificationSettings({api,pwaTools,mount,toast,safeRun,showTab,getAlerts,getTab=()=> 'notifications'}){")
   .replace(entry," async function load(){\n  if(getTab()!=='notifications')return;\n  mount('<section class=\"card stack rd-notification-loading\" role=\"status\"><h2>🔔 ศูนย์แจ้งเตือน</h2><p>กำลังตรวจสอบสถานะการแจ้งเตือน...</p></section>');\n  const st=await pwaTools.check();\n  if(getTab()!=='notifications')return;")
   .replace(pending,"  if(getTab()!=='notifications')return;\n  const pending=Math.max(0,Number(snapshot?.alerts||0));");
  text=text.replace("api('/api/dashboard?date='+encodeURIComponent(day))","api('/api/dashboard?date='+encodeURIComponent(day),{timeoutMs:4500})");
  text=text.replace("api('/api/truancy/advisor')","api('/api/truancy/advisor',{timeoutMs:4500})");
  text=text.replace("api('/api/push/diagnostics')","api('/api/push/diagnostics',{timeoutMs:4500})");
 }
 return text+'\n/* RD_PUSH_STAFF_STATUS_V38 */\n';
}

// Keep the existing original UI byte-identical, and add a visible fallback
// when Notification Center cannot load (e.g. old PWA/browser module caching).
function patchNotificationOpenInStaffApp(source){
 let text=String(source);
 if(text.includes('RD_NOTIFY_OPEN_V42'))return text;
 const open=" if(tab==='notifications')return notificationSettings.load();";
 const handler=[
  " if(tab==='notifications'){",
  "  // RD_NOTIFY_OPEN_V42: show the selected page before waiting on Push.",
  "  mount('<section class=\"card stack\" role=\"status\"><h2>🔔 ศูนย์แจ้งเตือน</h2><p>กำลังเปิดศูนย์แจ้งเตือน...</p></section>');",
  "  let done=false;",
  "  const retry=()=>{",
  "   if(state.tab!=='notifications')return;",
  "   const button=$('#rdNotificationRetry');",
  "   button?.addEventListener('click',()=>safeRun(()=>showTab('notifications')));",
  "  };",
  "  const warning=(details)=>{",
  "   if(state.tab!=='notifications')return;",
  "   mount('<section class=\"card stack\" role=\"alert\"><h2>🔔 ศูนย์แจ้งเตือน</h2><p>'+esc(details)+'</p><button type=\"button\" id=\"rdNotificationRetry\" class=\"button secondary\">ลองเปิดอีกครั้ง</button></section>');",
  "   retry();",
  "  };",
  "  const timer=setTimeout(()=>{",
  "   if(!done)warning('ตรวจสอบสถานะการแจ้งเตือนนานเกินไป กรุณาลองเปิดอีกครั้ง หรือแจ้งผู้ดูแลระบบ');",
  "  },6500);",
  "  try{await notificationSettings.load()}",
  "  catch(error){warning('เปิดศูนย์แจ้งเตือนไม่สำเร็จ: '+String(error?.message||error))}",
  "  finally{done=true;clearTimeout(timer)}",
  "  return;",
  " }"
 ].join('\n');
 if(!text.includes(open))return text;
 text=text.replace(open,handler)
  .replace(/from (['"])\.\/notification-settings\.js(?:\?[^'"]*)?\1;/,
   "from './notification-settings.js?rd_notify_review=20261108_v55';")
  .replace(/from (['"])\.\/pwa-client\.js(?:\?[^'"]*)?\1;/,
   "from './pwa-client.js?rd_notify_open=20261106_v42';");
 return text;
}
function patchNotificationSettingsTimeout(source){
 let text=String(source);
 if(text.includes('RD_NOTIFY_SETTINGS_TIMEOUT_V42'))return text;
 const old="  const st=await pwaTools.check();";
 const replacement=[
  "  // RD_NOTIFY_SETTINGS_TIMEOUT_V42: device registration must never block the page.",
  "  const st=await Promise.race([",
  "   Promise.resolve(pwaTools.check()).catch(()=>null),",
  "   new Promise(resolve=>setTimeout(()=>resolve(null),2200))",
  "  ])||{installed:false,canInstall:false,canPush:false,permission:'unsupported',",
  "   subscribed:false,enabled:false,checkUnavailable:true};"
 ].join('\n');
 if(!text.includes(old))return text;
 text=text.replace(old,replacement);
 const infoOld="  const info=!st.canPush?";
 const infoNew="  const info=st.checkUnavailable?'ยังตรวจสอบสถานะ Push ไม่สำเร็จ แต่ศูนย์แจ้งเตือนยังเปิดใช้งานได้':!st.canPush?";
 if(text.includes(infoOld))text=text.replace(infoOld,infoNew);
 return text;
}
function replaceAll(source,pairs){
 let output=source;
 for(const [before,after] of pairs)output=output.split(before).join(after);
 return output;
}
function patchAttendanceCopy(source){
 if(!source.includes('state.pushFeedback'))return source;
 const caution=source.indexOf(' ${!daily?\'<p class="warn">🚨 เมื่อบันทึก “หนีเรียน”');
 const roster=source.indexOf(' <div class="row between"><div><h3>รายชื่อนักเรียน',caution);
 const confirmText=/^  'ยืนยันบันทึกสถานะหนีเรียนและหักคะแนนพฤติกรรม [^'\n]+'$/m;
 const feedback=/^  state\.pushFeedback=state\.kind==='period'[^\n]*;\n/m;
 const toast="  toast('บันทึกสำเร็จ '+result.saved+' คน'+(result.push?.reason==='no_subscribers'?' • ยังไม่มีอุปกรณ์รับ Push':''));";
 if(caution<0||roster<=caution||!confirmText.test(source)||!feedback.test(source)||!source.includes(toast)){
  console.warn('RD_CARE_ATTENDANCE_COPY_LAYOUT_VARIANT');
  return source;
 }
 const saved=[
  '  const truancyChanged=Number(result.truancy_new)>0||Number(result.truancy_reversed)>0;',
  "  const notificationNote=state.kind==='period'&&truancyChanged&&result.push?.reason==='push_not_ready'?",
  "   ' • ยังไม่สามารถส่งการแจ้งเตือนเหตุหนีเรียนได้':",
  "   result.push?.reason==='no_subscribers'?' • ยังไม่มีอุปกรณ์รับการแจ้งเตือน':'';",
  "  toast('บันทึกเช็กชื่อสำเร็จ '+result.saved+' คน'+notificationNote);"
 ].join('\n');
 return (source.slice(0,caution)+source.slice(roster))
  .replace('pushFeedback:null,','')
  .replace(feedback,'')
  .replace(confirmText,"  'ยืนยันบันทึกสถานะหนีเรียนหรือไม่? ระบบจะคำนวณคะแนนพฤติกรรมตามเกณฑ์ของโรงเรียน'")
  .replace(toast,saved);
}

const notificationCheckMessages=[
 ['ส่ง Push ทดสอบถึงอุปกรณ์นี้','ตรวจการรับแจ้งเตือนบนอุปกรณ์นี้'],
 ['ทดสอบด้วยข้อความทั่วไป ไม่ส่งข้อมูลนักเรียน และไม่สร้างเหตุหนีเรียน',
  'ระบบใช้ข้อความทั่วไปเพื่อตรวจการรับแจ้งเตือนบนอุปกรณ์นี้'],
 ['กำลังทดสอบการส่ง Push...','กำลังส่งข้อความตรวจการรับแจ้งเตือน…'],
 ['ยังไม่สามารถส่ง Push ทดสอบได้','ส่งข้อความตรวจการรับแจ้งเตือนไม่สำเร็จ'],
 ['ส่ง Push ทดสอบไม่ตอบกลับภายในเวลาที่กำหนด','ส่งข้อความตรวจการรับแจ้งเตือนหมดเวลา'],
 ['ทดสอบได้อีกครั้งหลัง 1 นาที','ตรวจการรับแจ้งเตือนได้อีกครั้งใน 1 นาที'],
 ['ผู้ให้บริการตอบรับ Push ทดสอบแล้ว โปรดตรวจสอบการแจ้งเตือนบนมือถือ',
  'ผู้ให้บริการรับคำขอแล้ว กรุณาดูข้อความแจ้งเตือนบนอุปกรณ์นี้'],
 ['ส่ง Push ทดสอบไม่สำเร็จ','ส่งข้อความตรวจการรับแจ้งเตือนไม่สำเร็จ'],
 ['Cloudflare Worker ยังตั้งค่ากุญแจ VAPID ไม่ครบ','ระบบแจ้งเตือนยังไม่พร้อมใช้งาน']
];

function cleanFallbackUi(name,source){
 if(name==='app.js')return replaceAll(source,[
  ['<span class="lab-badge">เวอร์ชันทดสอบ MariaDB • ยังไม่เปิดใช้งานจริง</span>',''],
  [' · ระบบทดสอบแยกจากระบบเดิม',''],
  ['<span class="lab-badge">LAB • MariaDB</span>',''],
  ['<span class="hint">ระบบทดสอบ MariaDB • ยังไม่อนุมัติให้ใช้งานจริง</span>',''],
  ["${metric('สถานะระบบ','ทดสอบ')}",''],
  [' รายการ ลงฐานทดสอบ?',' รายการหรือไม่?']
 ]);
 if(name==='parity.js')return replaceAll(source,[
  ['<p class="hint">ขั้นตอนนี้ใช้ข้อมูลทดลองบนฐาน LAB เท่านั้น ห้ามนำข้อมูลนักเรียนจริงเข้าระบบก่อนผ่านการทดสอบด้านความปลอดภัยและกู้คืนข้อมูล</p>',''],
  [' รายการ ในฐาน LAB?',' รายการหรือไม่?']
 ]);
 return source;
}

const apiMessages=[
 ["เมนูนี้อยู่ระหว่างเชื่อมต่อกับ MariaDB ในระบบทดสอบ จึงยังไม่สามารถบันทึกหรือโหลดข้อมูลส่วนนี้ได้",
  "เมนูนี้ยังไม่เปิดให้ใช้งาน กรุณาติดต่อผู้ดูแลระบบ"],
 ["ระบบทดสอบยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน",
  "ยังไม่รองรับทะเบียนนักเรียนย้อนหลัง กรุณาเลือกวันที่ปัจจุบัน"],
 ["ข้อมูลภาพรวมย้อนหลังยังไม่พร้อมในระบบทดสอบ","ยังไม่รองรับข้อมูลภาพรวมย้อนหลัง"],
 ["ระบบทดสอบยังไม่ได้เปิดการบันทึกเช็กชื่อรายวัน ให้ผู้ดูแลเปิด RD_LEGACY_DAILY_WRITE_LAB=1 ก่อน",
  "ยังไม่สามารถบันทึกเช็กชื่อรายวันได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกเช็กชื่อในระบบทดสอบ","ยกเลิกการบันทึกเช็กชื่อ"],
 ["การบันทึกเช็กชื่อรายคาบใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_PERIOD_WRITE_LAB=1 หลังสำรองข้อมูล",
  "ยังไม่สามารถบันทึกเช็กชื่อรายคาบได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้ติดตั้งตารางบันทึกการสอนใน MariaDB กรุณาให้ผู้ดูแลสำรองข้อมูลและติดตั้ง db/002_period_teaching_notes_lab.sql ก่อน",
  "ยังไม่สามารถบันทึกรายละเอียดการสอนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกเช็กชื่อรายคาบใน LAB","ยกเลิกการบันทึกเช็กชื่อรายคาบ"],
 ["กรุณาเข้าสู่ระบบด้วยบัญชีครูใน LAB","กรุณาเข้าสู่ระบบด้วยบัญชีครู"],
 ["ยังไม่ได้เปิดให้เพิ่มตารางสอนใน LAB กรุณาตั้ง RD_LEGACY_TIMETABLE_WRITE_LAB=1 แล้ว Restart แอป LAB",
  "ยังไม่สามารถเพิ่มตารางสอนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้เปิดการแก้ไขข้อมูลผู้ดูแลระบบใน MariaDB กรุณาเปิด RD_LEGACY_ADMIN_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว",
  "ยังไม่สามารถแก้ไขข้อมูลผู้ใช้งานได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["การบันทึกคะแนนพฤติกรรมและคะแนนความดีใน LAB ยังปิดอยู่ กรุณาเปิด RD_LEGACY_SCORE_WRITE_LAB=1 หลังสำรองข้อมูลแล้ว",
  "ยังไม่สามารถบันทึกคะแนนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยังไม่ได้ติดตั้งตารางเสริมคะแนนใน MariaDB กรุณาสำรองฐานและติดตั้ง db/003_score_bulk_lab.sql ก่อน",
  "ยังไม่สามารถบันทึกคะแนนได้ เนื่องจากข้อมูลเกณฑ์หรือระบบคะแนนยังไม่พร้อม กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกคะแนนใน LAB","ยกเลิกการบันทึกคะแนน"],
 ["ระบบปรับพฤติกรรมยังไม่ติดตั้งตาราง 004_adjustment_lab.sql ใน MariaDB LAB",
  "ยังไม่มีตารางคะแนนหรือปรับพฤติกรรมที่จำเป็นใน MariaDB กรุณาตรวจโครงสร้างฐานข้อมูลก่อนบันทึก"],
 ["ยังไม่ได้เปิดการบันทึกปรับพฤติกรรมใน LAB กรุณาตั้ง RD_LEGACY_ADJUST_WRITE_LAB=1 หลังสำรองข้อมูล",
  "ยังไม่เปิดให้บันทึกการปรับพฤติกรรม กรุณาติดต่อผู้ดูแลระบบ"],
 ["การบันทึกปรับพฤติกรรมยังถูกปิดในโหมดทดสอบ กรุณาตั้งค่า RD_LEGACY_ADJUST_WRITE_LAB=1 แล้ว Restart Node.js",
  "ยังไม่เปิดให้บันทึกการปรับพฤติกรรม กรุณาติดต่อผู้ดูแลระบบ"],
 ["การจัดการเกณฑ์คะแนนส่วนนี้ยังปิดอยู่ กรุณาเปิดสวิตช์ LAB ที่เกี่ยวข้องหลังสำรองข้อมูล",
  "ยังไม่สามารถจัดการเกณฑ์คะแนนได้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ยกเลิกการบันทึกปรับพฤติกรรม LAB","ยกเลิกการบันทึกปรับพฤติกรรม"],
 ["LAB เท่านั้น: ",""],
 ["LAB: ยืนยันบันทึก","ยืนยันบันทึก"],
 ["ลงฐานข้อมูลทดสอบ MariaDB","ลงฐานข้อมูล MariaDB"],
 ["ระหว่างทดสอบจะยังไม่ส่ง Push","ขณะนี้ยังไม่ส่ง Push"],
 ["ไม่มีการส่ง Push ในระบบทดสอบ","ขณะนี้ยังไม่มีการส่ง Push"],
 ["ระบบทดสอบ","ระบบ"],
 ["ใน LAB?","หรือไม่?"],
 ["ใน LAB หรือไม่?","หรือไม่?"]
];
const policyMessages=[
 ["// Approved school score criteria editor. Loaded only in the MariaDB LAB UI.",
  "// Approved school score criteria editor for RD CONNECT."],
 ["จัดการเกณฑ์คะแนน (MariaDB LAB)","จัดการเกณฑ์คะแนน"],
 ["LAB ไม่ส่ง Push และไม่ลบ/แก้คะแนนย้อนหลังเมื่อระงับเกณฑ์",
  "การระงับเกณฑ์ไม่มีผลต่อประวัติคะแนนที่บันทึกไปแล้ว"],
 ["ยังไม่ติดตั้งตารางเสริม กรุณาสำรองข้อมูลแล้วติดตั้ง SQL ตามคู่มือ",
  "ยังไม่เปิดใช้งานเกณฑ์ส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ"],
 ["ระบบอยู่ในโหมดอ่านอย่างเดียว กรุณาให้ผู้ดูแลเปิดสวิตช์การบันทึกใน LAB เมื่อพร้อมทดสอบ",
  "ยังไม่เปิดใช้งานการเพิ่มเกณฑ์ กรุณาติดต่อผู้ดูแลระบบ"],
 [" ใน LAB?","?"],
 ["ใน LAB หรือไม่?","หรือไม่?"]
];
// Adapt only the served legacy UI. The original source is kept unchanged.
function patchAffairsMonitorUi(source){
 // Reuse the oldest supported, cookie-authenticated student score-history
 // read route. School servers may have a previous compat-preview.js without
 // the newer /affairs/behavior/monitor/history route, returning 501.
 // This is a read-only request and does not change permissions or scores.
 const stableSource=source.replace(
  "api('/api/affairs/behavior/monitor/history?student_id='+id+'&offset='+offset)",
  "api('/api/behavior?student_id='+id+'&offset='+offset)");
 // A script already adapted during an earlier pass must remain byte-stable.
 if(stableSource.includes('id="affairsMonitorRoom"')&&
    stableSource.includes("api('/api/affairs/behavior/monitor/summary')")&&
    stableSource.includes("mode:'all',esc,readOnly:true"))
  return stableSource;
 const pairs=[["grade:0,monitorQuery:'',monitorLimit:100,","grade:0,monitorRoomId:0,monitorQuery:'',monitorLimit:100,"],["api('/api/affairs/behavior/summary?date='+encodeURIComponent(bangkokToday()))","api('/api/affairs/behavior/monitor/summary')"],["scoreHistoryTables({items:state.monitorScore?.items||[],mode:'all',esc})","scoreHistoryTables({items:state.monitorScore?.items||[],mode:'all',esc,readOnly:true})"],["const [score,cases]=await Promise.all([\n   api('/api/behavior?student_id='+id+'&offset='+offset),\n   more?Promise.resolve(null):api('/api/affairs/cases?student_id='+id)\n  ]);","const score=await api('/api/behavior?student_id='+id+'&offset='+offset);"],["if(cases)state.monitorCases=cases.items||[];",""],["const byGrade=state.grade?all.filter(x=>Number(x.grade)===state.grade):all;\n  const query=state.monitorQuery.trim().toLocaleLowerCase('th-TH');\n  const visible=byGrade.filter(x=>!query||String(x.full_name||'').toLocaleLowerCase('th-TH').includes(query)||\n    String(x.student_no||'').toLocaleLowerCase('th-TH').includes(query)||\n    String(x.classroom_label||'').toLocaleLowerCase('th-TH').includes(query));\n  const sum=key=>byGrade.reduce((n,x)=>n+Number(x[key]||0),0);","const byGrade=state.grade?all.filter(x=>Number(x.grade)===state.grade):all;\n  const roomOptions=[...new Map(byGrade.map(x=>[Number(x.classroom_id),{id:Number(x.classroom_id),label:String(x.classroom_label||'')}])).values()];\n  if(state.monitorRoomId&&!roomOptions.some(x=>x.id===state.monitorRoomId))state.monitorRoomId=0;\n  const byRoom=state.monitorRoomId?byGrade.filter(x=>Number(x.classroom_id)===state.monitorRoomId):byGrade;\n  const query=state.monitorQuery.trim().toLocaleLowerCase('th-TH');\n  const visible=byRoom.filter(x=>!query||String(x.full_name||'').toLocaleLowerCase('th-TH').includes(query)||\n    String(x.student_no||'').toLocaleLowerCase('th-TH').includes(query)||\n    String(x.classroom_label||'').toLocaleLowerCase('th-TH').includes(query));\n  const sum=key=>visible.reduce((n,x)=>n+Number(x[key]||0),0);"],["<div class=\"field smallbox\"><label for=\"affairsMonitorQuery\">ค้นหานักเรียน / รหัส / ห้อง</label>","<div class=\"field smallbox\"><label for=\"affairsMonitorRoom\">เลือกห้องเรียน</label>\n     <select id=\"affairsMonitorRoom\"><option value=\"0\">ทุกห้องเรียน</option>\n      ${roomOptions.map(room=>`<option value=\"${room.id}\" ${room.id===state.monitorRoomId?'selected':''}>${esc(room.label)}</option>`).join('')}\n     </select></div>\n    <div class=\"field smallbox\"><label for=\"affairsMonitorQuery\">ค้นหานักเรียน / รหัส / ห้อง</label>"],["<span>นักเรียนในระดับที่เลือก</span><strong>${byGrade.length}</strong>","<span>นักเรียนที่พบ</span><strong>${visible.length}</strong>"],["<th>ความดี</th><th>ความผิด</th><th>ปรับแล้ว</th><th>ความผิดคงเหลือ</th><th>รายละเอียด</th>","<th>ความดี</th><th>ความผิด</th><th>ปรับแล้ว</th><th>ความผิดคงเหลือ</th><th>รายการ</th><th>รายละเอียด</th>"],["<td>${Number(row.behavior_adjusted)||0}</td><td><strong>${Number(row.behavior_remaining)||0}</strong></td>","<td>${Number(row.behavior_adjusted)||0}</td><td><strong>${Number(row.behavior_remaining)||0}</strong></td><td>${Number(row.events)||0}</td>"],["<tr><td colspan=\"7\">ยังไม่มีนักเรียนที่ตรงกับตัวกรอง</td></tr>","<tr><td colspan=\"8\">ยังไม่มีนักเรียนที่ตรงกับตัวกรอง</td></tr>"],["bind('#affairsGradeSelect','change',(_,el)=>{state.grade=Number(el.value);return monitor(false)});","bind('#affairsGradeSelect','change',(_,el)=>{state.grade=Number(el.value);state.monitorRoomId=0;return monitor(false)});\n  bind('#affairsMonitorRoom','change',(_,el)=>{state.monitorRoomId=Number(el.value);return monitor(false)});"]];
 let text=stableSource;
 // Apply optional UI layout changes as a complete set only. Otherwise a
 // customized original script could reference a variable added by just one
 // half of the patch, breaking the browser even though the server responded.
 const compatible=pairs.every(([before,after])=>
  text.includes(before)||text.includes(after));
 if(compatible){
  for(const [before,after] of pairs)if(text.includes(before))
   text=text.replace(before,after);
 }else{
  console.warn('RD_AFFAIRS_UI_LAYOUT_VARIANT_USING_SAFE_CORE');
  // Preserve the original layout; only make independent API/read-only fixes.
  for(const index of [1,2,3]){
   const [before,after]=pairs[index];
   if(text.includes(before))text=text.replace(before,after);
  }
  // The old cases variable is removed only when the preceding history
  // request has been converted, otherwise preserve the old code unchanged.
  if(text.includes("const score=await api('/api/behavior?student_id=")){
   const [before,after]=pairs[4];
   if(text.includes(before))text=text.replace(before,after);
  }
 }
 // Cases/guardian acknowledgments have no MariaDB API yet. Do not show a
 // misleading empty history in the otherwise live, read-only score modal.
 const start=text.indexOf('   <h4>มาตรการภาคทัณฑ์และทัณฑ์บน</h4>');
 const end=text.indexOf('  </section></div>',start);
 if(start<0||end<=start){
  if(start>=0)console.warn('RD_AFFAIRS_CASES_LAYOUT_VARIANT');
  return text;
 }
 return text.slice(0,start)+text.slice(end);
}
// Schoolwide adjustment ledger: only UI; uses already authenticated score
// summary and history endpoints. Keep optional layouts from causing HTTP 500.
function patchAffairsAdjustmentsUi(source){
 let text=String(source);
 // The old tracking screen used an unmapped API. Correct it independently
 // of optional filters, including on customized school UI bundles.
 text=text.split("api('/api/affairs/behavior/summary?date='+encodeURIComponent(bangkokToday()))")
  .join("api('/api/affairs/behavior/monitor/summary')");
 // The adjustment history opens in the existing read-only student detail
 // popup, with criterion titles/dates supplied by the MariaDB read adapter.
 text=text.replace('สถานะเป็นเพียงข้อมูลคะแนน ไม่ใช่คำตัดสินพฤติกรรมนักเรียน',
  'สถานะเป็นข้อมูลการบันทึกคะแนน ไม่ใช่คำตัดสินพฤติกรรมนักเรียน • กดดูรายละเอียดเพื่อดูวันที่ เกณฑ์ และประวัติปรับพฤติกรรม • คะแนนความดีแยกต่างหาก');
 if(text.includes('id="affairsAdjustmentRoom"')&&
    text.includes("bind('#affairsAdjustmentLimit','change'"))return text;
 const pairs=[["adjustmentGrade:0,adjustmentStatus:'all',adjustmentQuery:'',","adjustmentGrade:0,adjustmentRoomId:0,adjustmentStatus:'all',adjustmentQuery:'',adjustmentLimit:100,"],["  const byGrade=state.adjustmentGrade?items.filter(row=>Number(row.grade)===state.adjustmentGrade):items;\n  const query=state.adjustmentQuery.trim().toLocaleLowerCase('th-TH');\n  const visible=byGrade.filter(row=>{\n   if(state.adjustmentStatus!=='all'&&improvementStatus(row)!==state.adjustmentStatus)return false;\n   return !query||[row.full_name,row.student_no,row.classroom_label].some(value=>\n    String(value||'').toLocaleLowerCase('th-TH').includes(query));\n  });\n  const sum=key=>byGrade.reduce((n,row)=>n+Number(row[key]||0),0);","  const byGrade=state.adjustmentGrade?items.filter(row=>Number(row.grade)===state.adjustmentGrade):items;\n  const roomOptions=[...new Map(byGrade.map(row=>[Number(row.classroom_id),\n   {id:Number(row.classroom_id),label:String(row.classroom_label||'')}])).values()]\n   .sort((a,b)=>a.label.localeCompare(b.label,'th'));\n  if(state.adjustmentRoomId&&!roomOptions.some(row=>row.id===state.adjustmentRoomId))\n   state.adjustmentRoomId=0;\n  const byRoom=state.adjustmentRoomId?byGrade.filter(row=>Number(row.classroom_id)===state.adjustmentRoomId):byGrade;\n  const query=state.adjustmentQuery.trim().toLocaleLowerCase('th-TH');\n  const visible=byRoom.filter(row=>{\n   if(state.adjustmentStatus!=='all'&&improvementStatus(row)!==state.adjustmentStatus)return false;\n   return !query||[row.full_name,row.student_no,row.classroom_label].some(value=>\n    String(value||'').toLocaleLowerCase('th-TH').includes(query));\n  });\n  const sum=key=>visible.reduce((n,row)=>n+Number(row[key]||0),0);"],["    <div class=\"field smallbox\"><label for=\"affairsAdjustmentStatus\">สถานะ</label>","     <div class=\"field smallbox\"><label for=\"affairsAdjustmentRoom\">ห้องเรียน</label>\n      <select id=\"affairsAdjustmentRoom\"><option value=\"0\">ทุกห้องเรียน</option>\n       ${roomOptions.map(room=>`<option value=\"${room.id}\" ${room.id===state.adjustmentRoomId?'selected':''}>${esc(room.label)}</option>`).join('')}\n      </select></div>\n     <div class=\"field smallbox\"><label for=\"affairsAdjustmentStatus\">สถานะ</label>"],["    <div class=\"field smallbox\"><label for=\"affairsAdjustmentQuery\">ค้นหาชื่อ รหัส หรือห้อง</label>","     <div class=\"field smallbox\"><label for=\"affairsAdjustmentLimit\">แสดงรายชื่อ</label>\n      <select id=\"affairsAdjustmentLimit\">\n       ${[['50','50 คน'],['100','100 คน'],['200','200 คน'],['0','ทั้งหมด']].map(([value,label])=>\n        `<option value=\"${value}\" ${Number(value)===state.adjustmentLimit?'selected':''}>${label}</option>`).join('')}\n      </select></div>\n     <div class=\"field smallbox\"><label for=\"affairsAdjustmentQuery\">ค้นหาชื่อ รหัส หรือห้อง</label>"],["<span>นักเรียนที่มีประวัติความผิด</span><strong>${byGrade.length}</strong>","<span>นักเรียนที่พบ</span><strong>${visible.length}</strong>"],["    ${visible.map(row=>`<tr>","     ${visible.slice(0,state.adjustmentLimit||visible.length).map(row=>`<tr>"],["  bind('#affairsAdjustmentGrade','change',(_,el)=>{state.adjustmentGrade=Number(el.value);return trackAdjustments(false)});","   bind('#affairsAdjustmentGrade','change',(_,el)=>{state.adjustmentGrade=Number(el.value);state.adjustmentRoomId=0;return trackAdjustments(false)});\n   bind('#affairsAdjustmentRoom','change',(_,el)=>{state.adjustmentRoomId=Number(el.value);return trackAdjustments(false)});"],["  bind('#affairsAdjustmentQuery','change',(_,el)=>{state.adjustmentQuery=el.value;return trackAdjustments(false)});","   bind('#affairsAdjustmentQuery','change',(_,el)=>{state.adjustmentQuery=el.value;return trackAdjustments(false)});\n   bind('#affairsAdjustmentLimit','change',(_,el)=>{state.adjustmentLimit=Number(el.value);return trackAdjustments(false)});"]];
 if(pairs.some(([before])=>!text.includes(before))){
  console.warn('RD_AFFAIRS_ADJUSTMENT_LAYOUT_VARIANT');
  return text;
 }
 for(const [before,after] of pairs)text=text.replace(before,after);
 return text;
}
// Preserve the exact original UI on disk while making student name/detail
// buttons responsive even if MariaDB history loads slowly or returns an error.
function patchAffairsDetailClickUi(source){
 let text=String(source);
 if(text.includes('async function showMonitorDetail({more=false}={})'))return text;
 const pairs=[["monitorStudent:null,monitorScore:null,monitorCases:[],","monitorStudent:null,monitorScore:null,monitorCases:[],monitorLoading:false,monitorError:'',"],["   <div class=\"rd-affairs-metrics\">\n    <div class=\"good\"><span>คะแนนความดีสะสม</span>","    <div class=\"rd-affairs-metrics\" style=\"${state.monitorScore?'':'display:none'}\">\n     <div class=\"good\"><span>คะแนนความดีสะสม</span>"],["   ${scoreHistoryTables({items:state.monitorScore?.items||[],mode:'all',esc,readOnly:true})}","    ${state.monitorLoading?'<p class=\"muted\" role=\"status\">กำลังโหลดประวัติคะแนนจากระบบ...</p>':''}\n    ${state.monitorError?`<div class=\"warn\" role=\"alert\">ไม่สามารถโหลดประวัติได้: ${esc(state.monitorError)} <button type=\"button\" class=\"button secondary\" id=\"affairsMonitorRetry\">ลองโหลดอีกครั้ง</button></div>`:''}\n    ${state.monitorScore?scoreHistoryTables({items:state.monitorScore.items||[],mode:'all',esc,readOnly:true}):''}"],["   state.monitorStudent=null;state.monitorScore=null;state.monitorCases=[];","   state.monitorStudent=null;state.monitorScore=null;state.monitorCases=[];state.monitorError='';state.monitorLoading=false;"],[" function bindMonitorDialog(){","  async function showMonitorDetail({more=false}={}){\n   if(!state.monitorStudent||state.monitorLoading)return;\n   state.monitorError='';state.monitorLoading=true;\n   // Open the modal immediately, before fetching score history from MariaDB.\n   await redrawScorePage();\n   try{await loadMonitorStudentDetail({more})}\n   catch(error){state.monitorError=String(error?.message||'ไม่สามารถอ่านข้อมูลจากระบบได้')}\n   finally{\n    state.monitorLoading=false;\n    await redrawScorePage();\n   }\n   document.getElementById('affairsMonitorClose')?.focus();\n  }\n  function bindMonitorDialog(){"],["  bind('[data-monitor-detail]','click',async(_,el)=>{\n   const student=state.scoreSummary.find(x=>Number(x.student_id)===Number(el.dataset.monitorDetail));\n   if(!student)return;\n   state.monitorStudent=student;await loadMonitorStudentDetail();await redrawScorePage();\n   document.getElementById('affairsMonitorClose')?.focus();\n  });","   bind('[data-monitor-detail]','click',async(_,el)=>{\n    const student=state.scoreSummary.find(x=>Number(x.student_id)===Number(el.dataset.monitorDetail));\n    if(!student){toast('ไม่พบรายชื่อนักเรียน กรุณาอัปเดตข้อมูลอีกครั้ง',true);return}\n    state.monitorStudent=student;state.monitorScore=null;\n    await showMonitorDetail();\n   });"],["  bind('#affairsMonitorMore','click',async()=>{\n   await loadMonitorStudentDetail({more:true});await redrawScorePage();\n   document.getElementById('affairsMonitorClose')?.focus();\n  });","   bind('#affairsMonitorMore','click',()=>showMonitorDetail({more:true}));\n   bind('#affairsMonitorRetry','click',()=>showMonitorDetail());"]];
 if(pairs.some(([before])=>!text.includes(before))){
  console.warn('RD_AFFAIRS_DETAIL_LAYOUT_VARIANT');
  return text;
 }
 for(const [before,after] of pairs)text=text.replace(before,after);
 return text;
}

// Independent compatibility fix for the original school UI. Opening a score
// detail also fetched an unmapped probation/cases API. That returned HTTP 501,
// blocking the score history even when MariaDB score data was available.
// Do not fabricate cases; skip that unsupported read request only.
function stabilizeAffairsDetailHistory(source){
 let text=String(source);
 const unsupportedCases=/api\(\s*(['"])\/api\/affairs\/cases\?student_id=\1\s*\+\s*id\s*\)/g;
 text=text.replace(unsupportedCases,'Promise.resolve(null)');
 text=text.replace(
  /\/api\/affairs\/behavior\/monitor\/history\?student_id=/g,
  '/api/behavior?student_id=');
 // Not implemented is different from "no history".
 text=text.replaceAll('ยังไม่มีมาตรการภาคทัณฑ์หรือทัณฑ์บน',
   'ประวัติมาตรการยังไม่แสดงในหน้าติดตามคะแนน');
 if(!text.includes('RD_AFFAIRS_SCORE_DETAIL_V21'))
  text+='\n/* RD_AFFAIRS_SCORE_DETAIL_V21 */\n';
 return text;
}
// Independently add the classroom selector to Student Affairs > Score Monitor.
// Unlike the earlier all-or-nothing UI patch, this only requires the monitor
// function's stable semantic anchors, so minor school UI variations still work.
function ensureAffairsMonitorRoomDropdown(source){
 let text=String(source);
 const marker='RD_AFFAIRS_MONITOR_ROOM_V22';
 const start=text.indexOf('async function monitor(refresh=true){');
 const end=start>=0?text.indexOf('const improvementStatus=',start):-1;
 if(start<0||end<=start){
  console.warn('RD_AFFAIRS_MONITOR_ROOM_FUNCTION_NOT_FOUND');
  return text;
 }
 let body=text.slice(start,end);
 // Preserve the working student-name modal and history API unchanged.
 if(!body.includes('id="affairsMonitorRoom"')){
  const gradeAnchor=/const\s+byGrade\s*=\s*state\.grade\?all\.filter\(x=>Number\(x\.grade\)===state\.grade\):all;/;
  if(!/const\s+roomOptions\s*=/.test(body)){
   if(!gradeAnchor.test(body))return text;
   body=body.replace(gradeAnchor,match=>match+'\n'+("  const roomOptions=[...new Map(byGrade.filter(x=>x.classroom_id!=null)\n   .map(x=>[String(x.classroom_id),{id:String(x.classroom_id),label:String(x.classroom_label||'')}])).values()]\n   .sort((a,b)=>a.label.localeCompare(b.label,'th',{numeric:true}));\n  if(state.monitorRoomId&&!roomOptions.some(room=>String(room.id)===String(state.monitorRoomId)))\n   state.monitorRoomId=0;\n  const byRoom=state.monitorRoomId?\n   byGrade.filter(x=>String(x.classroom_id)===String(state.monitorRoomId)):byGrade;"));
  }
  if(!/const\s+byRoom\s*=/.test(body))return text;
  body=body.replace(/const\s+visible\s*=\s*byGrade\.filter/,'const visible=byRoom.filter');
  body=body.replace(/const\s+sum\s*=\s*key\s*=>\s*byGrade\.reduce/,'const sum=key=>visible.reduce');
  const queryLabel='<div class="field smallbox"><label for="affairsMonitorQuery">';
  if(!body.includes(queryLabel))return text;
  body=body.replace(queryLabel,("     <div class=\"field smallbox\"><label for=\"affairsMonitorRoom\">เลือกห้องเรียน</label>\n      <select id=\"affairsMonitorRoom\"><option value=\"0\">ทุกห้องเรียน</option>\n       ${roomOptions.map(room=>`<option value=\"${esc(room.id)}\" ${String(room.id)===String(state.monitorRoomId||0)?'selected':''}>${esc(room.label)}</option>`).join('')}\n      </select></div>\n     ")+queryLabel);
 }
 // Update the count label independently too: older school layouts may
 // have skipped the earlier optional all-or-nothing metrics patch.
 body=body.replace(
  '<span>นักเรียนในระดับที่เลือก</span><strong>${byGrade.length}</strong>',
  '<span>นักเรียนที่พบ</span><strong>${visible.length}</strong>');
 // A selected room must filter the register AND its summary, not only the UI.
 if(/const\s+visible\s*=\s*byGrade\.filter/.test(body))
  body=body.replace(/const\s+visible\s*=\s*byGrade\.filter/,'const visible=byRoom.filter');
 if(/const\s+sum\s*=\s*key\s*=>\s*byGrade\.reduce/.test(body))
  body=body.replace(/const\s+sum\s*=\s*key\s*=>\s*byGrade\.reduce/,'const sum=key=>visible.reduce');
 const gradeBind=/bind\('#affairsGradeSelect','change',\(_,el\)=>\{state\.grade=Number\(el\.value\);(?:state\.monitorRoomId=0;)?return monitor\(false\)\}\);/;
 if(!gradeBind.test(body))return text;
 body=body.replace(gradeBind,"bind('#affairsGradeSelect','change',(_,el)=>{state.grade=Number(el.value);state.monitorRoomId=0;return monitor(false)});");
 if(!body.includes("bind('#affairsMonitorRoom','change'")){
  const gradeLine="bind('#affairsGradeSelect','change',(_,el)=>{state.grade=Number(el.value);state.monitorRoomId=0;return monitor(false)});";
  body=body.replace(gradeLine,gradeLine+'\n  '+"bind('#affairsMonitorRoom','change',(_,el)=>{state.monitorRoomId=Number(el.value)||0;return monitor(false)});");
 }
 const ready=/const\s+byRoom\s*=/.test(body)&&
  body.includes('const visible=byRoom.filter')&&
  body.includes('const sum=key=>visible.reduce')&&
  body.includes('id="affairsMonitorRoom"')&&
  body.includes("bind('#affairsMonitorRoom','change'");
 if(!ready){console.warn('RD_AFFAIRS_MONITOR_ROOM_INCOMPLETE');return text;}
 text=text.slice(0,start)+body+text.slice(end);
 if(!text.includes('monitorRoomId:'))
  text=text.replace(/grade:\s*0,\s*monitorQuery:/,'grade:0,monitorRoomId:0,monitorQuery:');
 if(!text.includes(marker))text+='\n/* '+marker+' */\n';
 return text;
}
// The original Student Affairs screen already has case forms and review
// controls. Bind them to live endpoints without changing the source bundle.
function patchAffairsCasesUi(source){
 let text=String(source);
 if(text.includes('RD_AFFAIRS_CASES_V23'))return text;
 // Make the case tab independent from optional adjustment-rule extension:
 // the history of measures still loads if the separate score module is absent.
 text=text.replace(
  "api('/api/affairs/behavior/adjustment-rules')]);",
  "api('/api/affairs/behavior/adjustment-rules').catch(()=>({items:[]}))]);");
 text=text.replace(
  'state.cases=cases.items;state.score=score;state.adjustmentRules=adjustments.items||[];',
  'state.cases=cases.items||[];state.score=score;state.adjustmentRules=adjustments.items||[];');
 const start=text.indexOf(' async function cases(){');
 const end=start>=0?text.indexOf(' return {load};',start):-1;
 if(start<0||end<=start){console.warn('RD_AFFAIRS_CASES_LAYOUT_VARIANT');return text;}
 let body=text.slice(start,end);
 const formStart=body.indexOf('<div class="grid two"><form id="affairsAdjustment" class="stack">');
 const formEnd=formStart>=0?body.indexOf('<form id="affairsNewCase" class="stack">',formStart):-1;
 // Use the dedicated Adjustment menu for score changes; never offer
 // a button wired to an unmapped old adjustment endpoint here.
 if(formStart>=0&&formEnd>formStart)
  body=body.slice(0,formStart)+
   '<div class="grid two"><div class="card stack"><h3>ปรับพฤติกรรม</h3><p class="muted">ใช้เมนูบันทึกการปรับพฤติกรรมเพื่อบันทึกคะแนนและประวัติแยกจากมาตรการภาคทัณฑ์/ทัณฑ์บน</p></div>'+
   body.slice(formEnd);
 const changes=[
  ["state.cases=cases.items;state.score=score;state.adjustmentRules=adjustments.items||[];",
   "state.cases=cases.items||[];state.score=score;state.adjustmentRules=adjustments.items||[];"],
  ["api('/api/affairs/behavior/adjustment-rules')]);",
   "api('/api/affairs/behavior/adjustment-rules').catch(()=>({items:[]}))]);"],
  ["${esc(c.state)}",
   "${esc(({active:'กำลังติดตาม',resolved:'เสร็จสิ้น',cancelled:'ยกเลิก'})[c.state]||c.state)}"],
  ["e.preventDefault();const f=new FormData(e.currentTarget);\n   await api('/api/affairs/cases',{method:'POST',body:{student_id:student.id,",
   "e.preventDefault();const f=new FormData(e.currentTarget);\n   const requestId=state.caseRequestId||(state.caseRequestId=crypto.randomUUID());\n   await api('/api/affairs/cases',{method:'POST',body:{student_id:student.id,request_id:requestId,"],
  ["toast('บันทึกมาตรการและประวัติเรียบร้อย');await cases();",
   "state.caseRequestId=null;toast('บันทึกมาตรการและประวัติเรียบร้อย');await cases();"],
  ["state.selectedStudent=state.studentMatches.find(x=>x.id===Number(el.dataset.affairsStudent));return cases();",
   "state.selectedStudent=state.studentMatches.find(x=>x.id===Number(el.dataset.affairsStudent));state.caseRequestId=null;return cases();"],
  ["       </form>\n      </article>",
   "        </form>\n        ${c.reviews?.length?`<details><summary>ประวัติการติดตาม ${c.reviews.length} ครั้ง</summary>${c.reviews.map(r=>`<p class=\"muted\">${esc(formatThaiDateTime(r.created_at))} • ${esc(r.reviewer_name)} • ${esc(({active:'กำลังติดตาม',resolved:'เสร็จสิ้น',cancelled:'ยกเลิก'})[r.new_state]||r.new_state)} • ${esc(r.resolution)}</p>`).join('')}</details>`:''}\n       </article>"],
 ];
 for(const [before,after] of changes){
  if(!body.includes(before)){
   console.warn('RD_AFFAIRS_CASES_OPTIONAL_UI_VARIANT',before.slice(0,45));
   continue;
  }
  body=body.replace(before,after);
 }
 // The original student case tab retains its existing report and edit forms.
 text=text.slice(0,start)+body+text.slice(end);
 if(!text.includes('caseRequestId:'))text=text.replace(
  "selectedStudent:null,studentMatches:[],cases:[],score:null,",
  "selectedStudent:null,studentMatches:[],cases:[],score:null,caseRequestId:null,");
 return text+'\n/* RD_AFFAIRS_CASES_V23 */\n';
}
// Explicit advisor notification button in the original cases screen.
// It only queues a generic inbox event after staff confirm a real case.
function patchAffairsCaseAdvisorNotice(source){
 let text=String(source);
 if(text.includes('RD_AFFAIRS_CASE_ADVISOR_NOTICE_V24'))return text;
 const start=text.indexOf(' async function cases(){');
 const end=start>=0?text.indexOf(' return {load};',start):-1;
 if(start<0||end<=start)return text;
 let body=text.slice(start,end);
 const form='<form class="stack" data-affairs-review="${c.id}">';
 const handler="  bind('[data-affairs-review]','submit',async(e,el)=>{";
 if(!body.includes(form)||!body.includes(handler)){
  console.warn('RD_AFFAIRS_CASE_NOTICE_LAYOUT_VARIANT');return text;
 }
 const noticeMarkup=[
  '<div class="row"><button type="button" class="button secondary"',
  ' data-affairs-case-notify="${c.id}" ${c.advisors_notified?\'disabled\':\'\'}>',
  '${c.advisors_notified?\'✓ เข้าคิวแจ้งครูที่ปรึกษาแล้ว\':\'🔔 แจ้งครูที่ปรึกษา\'}</button></div>',
  '<p class="muted">การแจ้งเตือนใช้ข้อความทั่วไป ไม่ระบุชื่อนักเรียนหรือรายละเอียดมาตรการ',
  ' • เข้าคิวแล้วไม่ได้หมายความว่า Push ส่งถึงมือถือสำเร็จ</p>'
 ].join('');
 const eventHandler=[
  "  bind('[data-affairs-case-notify]','click',async(_,el)=>{",
  "   const id=Number(el.dataset.affairsCaseNotify);",
  "   if(!Number.isSafeInteger(id)||id<1)return;",
  "   if(!confirm('ยืนยันเข้าคิวแจ้งครูที่ปรึกษาของห้องปัจจุบัน?\\nข้อความจะไม่แสดงชื่อนักเรียนบนหน้าจอล็อก'))return;",
  "   el.disabled=true;",
  "   try{",
  "    const result=await api('/api/affairs/cases/'+id+'/notify-advisors',{method:'POST',body:{}});",
  "    toast(result.already_queued?'รายการนี้เคยเข้าคิวแจ้งครูที่ปรึกษาแล้ว':",
  "      result.queued?'เข้าคิวแจ้งครูที่ปรึกษา '+result.queued+' บัญชีแล้ว (ยังไม่ยืนยัน Push ถึงมือถือ)':",
  "      'ยังไม่มีครูที่ปรึกษาที่มีสิทธิ์และเปิดรับการแจ้งเตือน');",
  "    await cases();",
  "   }finally{if(el.isConnected)el.disabled=false}",
  "  });"
 ].join('\n');
 body=body.replace(form,noticeMarkup+form);
 body=body.replace(handler,eventHandler+'\n'+handler);
 text=text.slice(0,start)+body+text.slice(end);
 return text+'\n/* RD_AFFAIRS_CASE_ADVISOR_NOTICE_V24 */\n';
}
// Account-scoped, generic advisor inbox in the existing staff notification center.
function patchAdvisorInboxUi(source){
 let text=String(source);
 if(text.includes('RD_AFFAIRS_ADVISOR_INBOX_V24'))return text;
 const fetchAnchor='  const last=diagnostics?.recent;';
 const cardAnchor='   <section class="card stack"><h3>📱 ติดตั้ง RD CONNECT ลงมือถือ</h3>';
 if(!text.includes(fetchAnchor)||!text.includes(cardAnchor)){
  console.warn('RD_AFFAIRS_INBOX_LAYOUT_VARIANT');return text;
 }
 text=text.replace(fetchAnchor,
  "  const advisorInbox=await api('/api/notifications').catch(()=>null);\n"+fetchAnchor);
 text=text.replace(cardAnchor,"    <section class=\"card stack\"><h3>📨 งานประสานจากฝ่ายกิจการนักเรียน</h3>\n     <p class=\"muted\">แสดงเฉพาะข้อความที่ส่งถึงบัญชีปัจจุบัน ไม่แสดงชื่อนักเรียนหรือรายละเอียดมาตรการใน Push</p>\n     ${advisorInbox===null?'<p class=\"warn\">ไม่สามารถอ่านรายการแจ้งเตือนจากเซิร์ฟเวอร์ได้</p>':\n      (advisorInbox.items||[]).filter(x=>x.event_key===\"behavior\"&&x.title===\"แจ้งงานติดตามจากฝ่ายกิจการนักเรียน\").length?\n      (advisorInbox.items||[]).filter(x=>x.event_key===\"behavior\"&&x.title===\"แจ้งงานติดตามจากฝ่ายกิจการนักเรียน\")\n       .slice(0,20).map(x=>`<article class=\"rd-affairs-advisor-inbox\"><strong>${esc(x.title)}</strong>\n       <p>${esc(x.body)}</p><small>${esc(x.created_at)} • ${esc(x.state===\"sent\"?\"ส่งเข้าผู้ให้บริการแล้ว\":x.state===\"failed\"?\"ยังส่ง Push ไม่สำเร็จ\":\"อยู่ในคิวแจ้งเตือน\")}</small></article>`).join(\"\"):\n      '<p class=\"muted\">ยังไม่มีรายการประสานจากฝ่ายกิจการนักเรียน</p>'}\n     <p class=\"muted\">รายการอาจปรากฏในแอปก่อนส่ง Push ถึงมือถือ กรุณาติดต่อฝ่ายกิจการนักเรียนเพื่อขอรายละเอียดตามสิทธิ์</p>\n    </section>"+'\n'+cardAnchor);
 return text+'\n/* RD_AFFAIRS_ADVISOR_INBOX_V24 */\n';
}
// Add the report tab to the original Student Affairs module without changing
// any original source file or the already working behavior score/detail tabs.
function patchAffairsReportUi(source){
 let text=String(source);
 if(text.includes('RD_AFFAIRS_REPORT_V25'))return text;
 const importAnchor="import {scoreHistoryTables} from './score-history.js';";
 const tabAnchor="['messages','✉️','ส่งข้อความนักเรียน']";

 const routeAnchor="  if(tab==='messages')return messages();";
 if(![importAnchor,tabAnchor,routeAnchor].every(x=>text.includes(x))){
  console.warn('RD_AFFAIRS_REPORT_LAYOUT_VARIANT');return text;
 }
 text=text.replace(importAnchor,importAnchor+
  "\nimport {createAffairsReportPanel} from './affairs-report.js?rd_daily_roster=20261111_v1';");
 text=text.replace(tabAnchor,tabAnchor+",['reports','🧾','รายงานฝ่ายกิจการ']");

 text=text.replace(routeAnchor,routeAnchor+"\n  if(tab==='reports')return createAffairsReportPanel({api,frame,bind,rooms,toast}).load();");
undefined
 return text+'\n/* RD_AFFAIRS_REPORT_V25 */\n';
}
// Keep the source RAR byte-identical. Only the JavaScript served to browsers
// receives its existing (previously mobile-only) notification tab in the sidebar.
function addNotificationsNavigation(name,source){
 let text=String(source);
 if(name==='app.js'){
  const old="['alerts','ตรวจสอบขาด','🔎'],...(state.user?.role==='admin'?";
  const next="['alerts','ตรวจสอบขาด','🔎'],['notifications','ศูนย์แจ้งเตือน','🔔'],...(state.user?.role==='admin'?";
  if(text.includes(old))text=text.replace(old,next);
 }
 if(name==='navigation-ui.js'){
  const old="pages:['attendance','periodAttendance','myTimetable','advisorCenter','late','lateGate','alerts']";
  const next="pages:['attendance','periodAttendance','myTimetable','advisorCenter','late','lateGate','alerts','notifications']";
  if(text.includes(old))text=text.replace(old,next);
 }
 if(name==='mobile-nav.js'){
  const old="const all=[...navs,['notifications','แจ้งเตือน','🔔']];";
  const next="const all=navs.some(([id])=>id==='notifications')?navs:[...navs,['notifications','แจ้งเตือน','🔔']];";
  if(text.includes(old))text=text.replace(old,next);
 }
 return text;
}
// The old 'มาสาย' menu still calls endpoints for temporary codes and manual
// requests that do not exist in the MariaDB bridge. Reuse the existing
// authorized permanent-QR station for that menu instead of displaying 501.
// This changes only the served live UI; source RAR assets remain untouched.
// The original student editor expects a transfer-plan service absent from the
// current MariaDB schema. Keep the real enrollment history usable without
// pretending plans exist or enabling an unsafe immediate classroom change.
// The same teacher may advise more than one room in either import mode.
// The original JavaScript still prohibits a duplicate username within one room.
function patchAdvisorImportMultipleRooms(source){
 let text=String(source);
 const marker='/* RD_ADVISOR_MULTI_ROOM_V57 */';
 if(text.includes(marker))return text;
 const before="  else if(byUser.has(item.username)&&existingMode==='skip')\n   message='Username ซ้ำในไฟล์ ให้ใช้โหมดแทนที่หากครูดูแลหลายห้อง';\n";
 if(text.split(before).length!==2){
  console.warn('RD_ADVISOR_IMPORT_LAYOUT_VARIANT');return text;
 }
 return text.replace(before,'')+'\n'+marker+'\n';
}
// Add cancellation of a pending plan without changing original RAR files.
// Retains the separate 'move today' confirmation and chosen destination roll.
function patchStudentTransferCancelUi(source){
 let text=String(source);
 const marker='/* RD_STUDENT_TRANSFER_CANCEL_V59 */';
 if(text.includes(marker))return text;
 const needle="data-target=\"${esc(p.to_room)}\">ย้ายวันนี้</button>`:'—'}</td>";
 const replace="data-target=\"${esc(p.to_room)}\">ย้ายวันนี้</button>`:'—'}${p.state==='planned'?`<button type=\"button\" class=\"button ghost\" data-cancel-transfer=\"${p.id}\">ยกเลิกแผน</button>`:''}</td>";
 const anchor=" document.querySelectorAll('[data-execute-transfer]').forEach";
 if(text.split(needle).length!==2||text.split(anchor).length!==2){
  console.warn('RD_TRANSFER_CANCEL_LAYOUT_VARIANT');return text;
 }
 const handler=`
 document.querySelectorAll('[data-cancel-transfer]').forEach(btn=>btn.addEventListener('click',()=>safeRun(async()=>{
  const planId=Number(btn.dataset.cancelTransfer),studentId=adminStudentState.editId;
  if(!Number.isSafeInteger(planId)||planId<1||!studentId)return;
  if(!confirm('ยืนยันยกเลิกแผนย้ายห้องนี้? ห้องปัจจุบันและประวัตินักเรียนจะไม่เปลี่ยน'))return;
  btn.disabled=true;
  try{
   await api('/api/admin/transfer-plans/'+planId+'/cancel',{method:'POST',body:{}});
   const plans=await api('/api/admin/transfer-plans?student_id='+studentId);
   adminTransferState.items=plans.items||[];
   toast('ยกเลิกแผนย้ายห้องแล้ว');renderAdminStudents();
  }finally{if(btn.isConnected)btn.disabled=false}
 })));
`;
 return text.replace(needle,replace).replace(anchor,handler+anchor)+'\n'+marker+'\n';
}
function patchStudentEnrollmentHistoryUi(source){
 let text=String(source);
 if(text.includes('RD_STUDENT_HISTORY_FALLBACK_V56'))return text;
 const pairs=[
  ["const adminTransferState={studentId:null,items:[],history:[]};",
   "const adminTransferState={studentId:null,items:[],history:[],plansUnavailable:false};"],
  ["adminStudentState.editId=id;adminTransferState.studentId=id;adminTransferState.items=[];adminTransferState.history=[];",
   "adminStudentState.editId=id;adminTransferState.studentId=id;adminTransferState.items=[];adminTransferState.history=[];adminTransferState.plansUnavailable=false;"],
  ["api('/api/admin/transfer-plans?student_id='+id),",
   "api('/api/admin/transfer-plans?student_id='+id).catch(error=>{if(error?.httpStatus===501)return {items:[],unavailable:true};throw error}),"],
  ["adminTransferState.items=plans.items;adminTransferState.history=history.items;",
   "adminTransferState.items=plans.items||[];adminTransferState.history=history.items||[];adminTransferState.plansUnavailable=plans.unavailable===true;"],
  ['<form id="adminTransferForm" class="stack">',
   '${adminTransferState.plansUnavailable?\'<p class="warn" role="status">ระบบแผนย้ายห้องยังไม่พร้อมใช้งาน แต่สามารถดูประวัติห้องเรียนจริงด้านล่างได้ กรุณาอย่าเปลี่ยนห้องผ่านการแก้ไขข้อมูลทั่วไป</p>\':\'\'}<form id="adminTransferForm" class="stack" ${adminTransferState.plansUnavailable?\'hidden\':\'\'}>'],
  ["const result=await api('/api/admin/transfer-plans/'+planId+'/execute',{method:'POST',body:{}});",
   "const requestedRoll=window.prompt('เลขที่ในห้องปลายทาง (1–200)',String(current.roll_no));\n    if(requestedRoll===null)return;\n    if(!/^[1-9]\\d{0,2}$/.test(requestedRoll.trim())||Number(requestedRoll)>200)throw Error('กรุณาระบุเลขที่ปลายทาง 1–200');\n    const result=await api('/api/admin/transfer-plans/'+planId+'/execute',{method:'POST',body:{roll_no:Number(requestedRoll)}});"]
 ];
 if(pairs.some(([a])=>text.split(a).length!==2)){
  console.warn('RD_STUDENT_HISTORY_LAYOUT_VARIANT');return text;
 }
 for(const [a,b] of pairs)text=text.replace(a,b);
 return text+'\n/* RD_STUDENT_HISTORY_FALLBACK_V56 */\n';
}
function patchOriginalLateMenuUi(source){
 const text=String(source);
 const old=" if(tab==='late')return loadLate();";
 const next=" if(tab==='late')return lateGate.load({noticeId:null});";
 if(text.includes(next))return text;
 if(!text.includes(old))return text;
 return text.replace(old,next);
}
// Keep the immutable original RAR module unchanged; only the served LIVE
// module receives release-aware PWA notices and non-disruptive refresh checks.
function patchPwaUpdateNotifier(source){
 const text=String(source);
 if(text.includes('RD_PWA_RELEASE_V50'))return text;
 const start=text.indexOf('export async function registerPwaUpdates(');
 if(start<0)return text;
 return text.slice(0,start)+"export async function registerPwaUpdates({\n navigatorRef=typeof navigator!=='undefined'?navigator:null,\n windowRef=typeof window!=='undefined'?window:null,\n documentRef=typeof document!=='undefined'?document:null,\n onUpdate=()=>showPwaUpdateNotice(),\n onError=()=>{}\n}={}){\n if(!navigatorRef?.serviceWorker||!windowRef||!documentRef)return null;\n const location=windowRef.location;\n if(location.protocol!=='https:'&&\n  !(location.hostname==='localhost'||location.hostname==='127.0.0.1'))return null;\n const serviceWorker=navigatorRef.serviceWorker;\n const loadedVersion=documentRef.querySelector?.('meta[name=\"rd-connect-release\"]')?.content||'';\n // The loaded HTML pins the running frontend version. A newer backend alone\n // must not silently replace a user's unsaved school attendance form.\n let hadController=Boolean(serviceWorker.controller);\n let notified=false;\n const notify=()=>{if(notified)return;notified=true;onUpdate()};\n const handleControllerChange=()=>{\n  if(!hadController){hadController=true;return}\n  notify();\n };\n serviceWorker.addEventListener('controllerchange',handleControllerChange);\n try{\n  const registration=await serviceWorker.register('./sw.js',{updateViaCache:'none'});\n  // Both waiting workers and server-side UI patches count as a new release.\n  // Changes to Node adapters do not necessarily change the worker script.\n  const lookForWorker=worker=>{\n   if(!worker)return;\n   if(worker.state==='installed'&&hadController){notify();return}\n   worker.addEventListener?.('statechange',()=>{\n    if(worker.state==='installed'&&hadController)notify();\n   });\n  };\n  if(hadController&&registration.waiting)notify();\n  lookForWorker(registration.installing);\n  registration.addEventListener?.('updatefound',()=>lookForWorker(registration.installing));\n  async function checkVersion(){\n   if(!loadedVersion||typeof windowRef.fetch!=='function')return;\n   // This endpoint contains a code fingerprint only, never account data.\n   const url=new URL('api/app-version',registration.scope||location.href);\n   const response=await windowRef.fetch(url.href,{\n    method:'GET',cache:'no-store',credentials:'same-origin'\n   });\n   if(!response.ok)return;\n   const result=await response.json();\n   if(/^[a-f0-9]{20}$/.test(result?.version||'')&&\n     result.version!==loadedVersion)notify();\n  }\n  let lastCheck=0;\n  const check=()=>{\n   if(documentRef.visibilityState==='hidden'||navigatorRef.onLine===false)return;\n   const current=Date.now();\n   if(current-lastCheck<CHECK_INTERVAL_MS)return;\n   lastCheck=current;\n   Promise.resolve(registration.update()).catch(onError);\n   Promise.resolve(checkVersion()).catch(onError);\n  };\n  windowRef.addEventListener('online',()=>{lastCheck=0;check()});\n  windowRef.addEventListener('pageshow',check);\n  windowRef.addEventListener('focus',()=>{lastCheck=0;check()});\n  documentRef.addEventListener('visibilitychange',check);\n  // Updates are checked only while the PWA is open. Never auto-reload.\n  const interval=windowRef.setInterval(check,CHECK_INTERVAL_MS);\n  windowRef.addEventListener('pagehide',()=>windowRef.clearInterval(interval),{once:true});\n  check();\n  return registration;\n }catch(error){\n  serviceWorker.removeEventListener?.('controllerchange',handleControllerChange);\n  onError(error);\n  return null;\n }\n}\n\n/* RD_PWA_RELEASE_V50 */\n";
}
// Show a newly reset password immediately, before any asynchronous refresh can
// remove the one-time secret. The immutable original RAR is never modified.
function patchPortalResetCredentialDisplay(source){
 let text=String(source);
 if(text.includes('RD_RESET_SECRET_VISIBLE_V52'))return text;
 const factory="export function createPortalAdmin({api,mount,toast,rooms,safeRun,navigate=()=>{},view='student'}){";
 const original="toast('รีเซ็ตรหัสผ่านสำเร็จ');await load({username:account.username,temporary_password:r.temporary_password});";
 if(!text.includes(factory)||!text.includes(original)){
  console.warn('RD_RESET_SECRET_LAYOUT_VARIANT');return text;
 }
 const helper=[
  " function showResetCredentialOnce(response){",
  "  const username=String(response?.username||'');",
  "  const secret=response?.temporary_password;",
  "  if(typeof secret!=='string'||!secret)throw Error('รีเซ็ตรหัสผ่านแล้ว แต่เซิร์ฟเวอร์ไม่ส่งรหัสชั่วคราวกลับมา กรุณารีเซ็ตอีกครั้ง');",
  "  const workspace=document.querySelector('.portal-accounts-workspace');",
  "  if(!workspace)throw Error('ไม่พบพื้นที่แสดงรหัสชั่วคราว กรุณารีเซ็ตใหม่อีกครั้ง');",
  "  const old=document.getElementById('portalResetCredentialNotice');",
  "  if(old){const previous=old.querySelector('[data-reset-secret]');if(previous)previous.value='';old.remove()}",
  "  const panel=document.createElement('section');",
  "  panel.id='portalResetCredentialNotice';panel.className='card stack';",
  "  panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');",
  "  panel.innerHTML='<h3>รหัสผ่านใหม่ (แสดงครั้งเดียว)</h3>'+",
  "   '<p class=\"warn\">กรุณาคัดลอกรหัสนี้ก่อนกดปิด รหัสผ่านจะไม่แสดงย้อนหลัง และห้ามแชร์ในกลุ่ม</p>'+",
  "   '<div class=\"field\"><label>Username</label><input data-reset-username readonly autocomplete=\"off\"></div>'+",
  "   '<div class=\"field\"><label>รหัสผ่านชั่วคราว</label><input data-reset-secret type=\"text\" readonly autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\"></div>'+",
  "   '<div class=\"row\" style=\"gap:8px;flex-wrap:wrap\">'+",
  "    '<button type=\"button\" class=\"button\" data-reset-copy>คัดลอกรหัสผ่าน</button>'+",
  "    '<button type=\"button\" class=\"button secondary\" data-reset-close>ปิดการแสดงรหัส</button></div>'+",
  "   '<p data-reset-copy-status role=\"status\"></p>';",
  "  const userField=panel.querySelector('[data-reset-username]');",
  "  const secretField=panel.querySelector('[data-reset-secret]');",
  "  const status=panel.querySelector('[data-reset-copy-status]');",
  "  userField.value=username;secretField.value=secret;",
  "  workspace.prepend(panel);",
  "  panel.scrollIntoView?.({block:'start'});",
  "  panel.querySelector('[data-reset-copy]').addEventListener('click',async()=>{",
  "   try{if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable');",
  "    await navigator.clipboard.writeText(secretField.value);status.textContent='คัดลอกรหัสผ่านแล้ว';",
  "   }catch{secretField.focus();secretField.select();",
  "    status.textContent='เลือกรหัสผ่านแล้ว กรุณากดคัดลอกด้วยตนเอง'}",
  "  });",
  "  panel.querySelector('[data-reset-close]').addEventListener('click',()=>{",
  "   secretField.value='';userField.value='';panel.remove();",
  "  });",
  " }"
 ].join('\n')+'\n';
 text=text.replace(factory,factory+'\n'+helper);
 text=text.replace(original,
  "showResetCredentialOnce(r);toast('รีเซ็ตรหัสผ่านสำเร็จ กรุณาคัดลอกรหัสก่อนปิด');");
 return text+'\n/* RD_RESET_SECRET_VISIBLE_V52 */\n';
}

// Existing MariaDB portal password-change API works, but the ordinary account
// page never exposes the first-login-only form. Adapt only LIVE-served UI.
function patchPortalSelfPasswordUi(source){
 // This enhancement must NEVER make the core student/guardian login
 // JavaScript return HTTP 500, even if the server has older original UI.
 const original=String(source);
 try{
 let text=original;
 if(text.includes('RD_PORTAL_SELF_PASSWORD_V53'))return text;
 const profile=' • โรงเรียนรัษฎา</p></section>\n    ${!guardian?';
 const secure=' • โรงเรียนรัษฎา</p></section>\n    <section class="rd-portal-card rd-portal-password-settings"><h2>ความปลอดภัยบัญชี</h2><p>เปลี่ยนรหัสผ่านของคุณได้ด้วยตนเอง</p><button type="button" class="rd-portal-outline" id="portalChangePasswordOpen">เปลี่ยนรหัสผ่าน</button></section>\n    ${!guardian?';
 const bind="  if(state.account.role==='student'){\n   studentPush.bind();";
 if(!text.includes(profile)||!text.includes(bind))throw Error('portal_password_account_layout_mismatch');
 text=text.replace(profile,secure);
 text=text.replace(bind,
  "  select('#portalChangePasswordOpen')?.addEventListener('click',()=>showPasswordChange());\n"+bind);
 const start=text.indexOf(' function showPasswordChange(){');
 const end=text.indexOf(' async function logout(){',start);
 if(start<0||end<start)throw Error('portal_password_form_layout_mismatch');
 let form=text.slice(start,end);
 if(!form.includes('id="portalChangeForm"'))throw Error('portal_password_form_missing');
 form=form.replace('บัญชีนี้ยังใช้รหัสผ่านชั่วคราว กรุณาเปลี่ยนก่อนดูข้อมูล',
  'กรอกรหัสผ่านปัจจุบัน (หรือรหัสชั่วคราวที่เพิ่งรีเซ็ต) แล้วตั้งรหัสใหม่');
 form=form.replace('รหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)', 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)');
 form=form.replaceAll('minlength="4"','minlength="8"');
 const logoutButton='<button type="button" class="button secondary full" id="portalLogout">ออกจากระบบ</button>';
 if(!form.includes(logoutButton))throw Error('portal_password_cancel_anchor_missing');
 form=form.replace(logoutButton,
  '<button type="button" class="button secondary full" id="portalChangeCancel">กลับไปบัญชีของฉัน</button>\n   '+logoutButton);
 form=form.replace("  select('#portalLogout').addEventListener('click',logout);",
  "  select('#portalLogout').addEventListener('click',logout);\n  select('#portalChangeCancel')?.addEventListener('click',()=>renderDashboard());");
 text=text.slice(0,start)+form+text.slice(end);
 return text+'\n/* RD_PORTAL_SELF_PASSWORD_V53 */\n';
 }catch(error){
  console.warn('RD_PORTAL_PASSWORD_ENHANCEMENT_SKIPPED',
   String(error?.message||'source_layout_mismatch').slice(0,100));
  return original;
 }
}
// Keep schoolwide score selection available without giving attendance access
// to rooms outside a teacher's advisory or timetable assignment.
function patchScoreRecorderClassrooms(source){
 let text=String(source);
 const marker='/* RD_SCORE_SCHOOLWIDE_SELECTION_V1 */';
 if(text.includes(marker))return text;
 const pairs=[
  [" const roomLabel=()=>rooms().find(r=>Number(r.id)===Number(getRoomId()))?.label||'';",
   " let scoreRooms=null,scoreSelectedRoomId=null;\n const scoreRoomId=()=>scoreSelectedRoomId??getRoomId();\n const roomLabel=()=>(scoreRooms||rooms()).find(r=>Number(r.id)===Number(scoreRoomId()))?.label||'';"],
  ['<select id="scoreRoom">${rooms().map(r=>',
   '<select id="scoreRoom">${(scoreRooms||rooms()).map(r=>'],
  ["Number(r.id)===Number(getRoomId())?'selected':''",
   "Number(r.id)===Number(scoreRoomId())?'selected':''"],
  ["rememberDraft();setRoomId(Number(e.target.value));await load();",
   "rememberDraft();scoreSelectedRoomId=Number(e.target.value);await load();"],
  ["  const key=mode(),u=modes[key],roomId=getRoomId();",
   "   const key=mode(),u=modes[key];\n   const catalog=await api('/api/classrooms/catalog');\n   scoreRooms=Array.isArray(catalog.items)?catalog.items:[];\n   if(!scoreRooms.some(r=>Number(r.id)===Number(scoreRoomId())))scoreSelectedRoomId=Number(scoreRooms[0]?.id||0);\n   const roomId=scoreRoomId();"],
  ["api('/api/students?classroom_id='+roomId),",
   "api('/api/score/roster?classroom_id='+roomId),"],
  ["if(mode()!==key||getRoomId()!==roomId)return;",
   "if(mode()!==key||scoreRoomId()!==roomId)return;"]
 ];
 if(pairs.some(([needle])=>text.split(needle).length!==2)){
  console.warn('RD_SCORE_SELECTION_LAYOUT_VARIANT');
  return text;
 }
 for(const [needle,replacement] of pairs)text=text.replace(needle,replacement);
 return text+'\n'+marker+'\n';
}
function cleanLiveUi(name,source){
 // LIVE portal is composed by multiple role-scoped adapters. Once the final
 // portal menu badge marker is present, replaying the full chain can reinsert
 // direct Push handlers and reorder UI markup. Return the served module intact.
 if(name==='portal-ui.js'&&String(source).includes('RD_CARE_MENU_COUNTERS_V1')&&
    String(source).includes('RD_CARE_PORTAL_PUSH_HISTORY_V1'))return String(source);
 let text=addNotificationsNavigation(name,source);
 text=require('./rd-care-timetable-head-ui.cjs').patch(name,text);
 if(name==='admin-settings.js'){
  // Keep username as the option value's underlying account ID, not as a
  // visible suffix beside a teacher's name in adviser/teaching dropdowns.
  // Account search and audit remain unchanged.
  const visible='\${safe(u.display_name)} (@\${safe(u.username)})';
  if(text.split(visible).length!==3){
   console.warn('RD_CARE_STAFF_DROPDOWN_LAYOUT_VARIANT');
   return text;
  }
  return text.replaceAll(visible,'\${safe(u.display_name)}');
 }
 if(name==='compat-preview.js')return replaceAll(text,apiMessages);
 if(name==='score-policy-lab.js')return replaceAll(text,policyMessages);
 if(name==='sw.js')return require('./rd-care-truancy-push-report-live.cjs').patch(
  require('./rd-care-truancy-push-live.cjs').patch(replaceAll(text,[
  ['ทดสอบการแจ้งเตือน','ตรวจการรับแจ้งเตือน'],
  ['การแจ้งเตือนทดสอบจาก RD CONNECT (ไม่มีเหตุการณ์นักเรียน)',
   'ข้อความตรวจการรับแจ้งเตือนสำหรับอุปกรณ์นี้']
 ])));
 if(name==='score-history.js')return text.replace(
  'aria-label="ลบรายการคะแนนที่ตนเองบันทึก">ลบ</button>',
  'aria-label="ยกเลิกรายการคะแนนที่ได้รับอนุญาต">ยกเลิก</button>');
 if(name==='score-history-popup.js')return require('./rd-care-score-history-ui.cjs').patchPopup(replaceAll(text,[
  ['ยืนยันลบรายการคะแนนที่คุณบันทึกเอง? ระบบเก็บหลักฐานการลบไว้',
   'ยืนยันยกเลิกรายการคะแนนนี้? ระบบจะเก็บรายการและหลักฐานการยกเลิกไว้'],
  ['ลบรายการและปรับยอดคะแนนใหม่แล้ว',
   'ยกเลิกรายการและคำนวณยอดคะแนนใหม่แล้ว']
 ]));
 if(name==='affairs-report.js')return require('./rd-care-daily-roster-ui.cjs').patch(
  require('./rd-care-report-export-guard.cjs').patch(
   require('./legacy-executive-report-ui.cjs').patchPanel(text)));
 if(name==='affairs-report-xlsx.js')return require('./legacy-executive-report-ui.cjs').patchXlsx(text);
 if(name==='student-statistics.js')return require('./rd-care-student-statistics-ui.cjs').patch(text);
 if(name==='timetable-audit.js')return require('./rd-care-timetable-audit-ui.cjs').patch(text);
 if(name==='navigation-ui.js')return require('./rd-care-menu-badges-live.cjs').patch(name,
  require('./rd-care-late-followups-ui.cjs').patchNavigation(
   require('./rd-care-late-statistics-ui.cjs').patchNavigation(text)));
 if(name==='portal-table.js')return require('./rd-care-portal-list-filter.cjs').patch(text);
 if(name==='teacher-score-monitor.js'){
  // Warn about schoolwide ledger inconsistencies without changing scores.
  const needle="    <div class=\"score-monitor-notice\">";
  const message="     ${bySelection.some(row=>Boolean(row.score_integrity_issue))?'<p class=\"warn\" role=\"alert\">พบคะแนนปรับพฤติกรรมมากกว่าคะแนนความผิดในข้อมูลที่เลือก กรุณาตรวจสอบประวัติการแก้ไขเช็กชื่อและคะแนนย้อนหลังกับฝ่ายกิจการ ระบบจะไม่แก้ไขคะแนนโดยอัตโนมัติ</p>':''}\n";
  if(text.includes('RD_SCORE_INTEGRITY_MONITOR_V1'))return text;
  if(text.includes(needle))return text.replace(needle,message+needle)+
   '\n/* RD_SCORE_INTEGRITY_MONITOR_V1 */\n';
  console.warn('RD_SCORE_INTEGRITY_UI_ANCHOR_MISSING');
  return text;
 }
 if(name==='period-center.js')return require('./rd-care-period-report-paging.cjs').patch(
  require('./rd-care-period-report-ui.cjs').patch(text));
 if(name==='score-recording.js')return require('./rd-care-score-retry-guard.cjs').patchScoreRecording(patchScoreRecorderClassrooms(text));
 if(name==='behavior-adjustment.js')return require('./rd-care-score-retry-guard.cjs').patchBehaviorAdjustment(text);
 if(name==='app.js'){
  text=patchAttendanceCopy(text);
  text=require('./rd-care-late-followups-ui.cjs').patchApp(
   require('./rd-care-late-statistics-ui.cjs').patchApp(text));
  // The notification panel receives a current-tab guard: a slow diagnostics
  // reply may not mount over another screen selected by the user.
  text=text.replace(
   "getAlerts:()=>state.stats?.alerts||0});",
   "getAlerts:()=>state.stats?.alerts||0,getTab:()=>state.tab,getRole:()=>state.user?.role});");
  // Remove the 5-room pilot preflight panel; never fake an import action.
  // The live school's real all-room importer remains separately accessible.
  const scraps=[
   "import {createPilotImportPreflight} from './pilot-import-preflight.js';",
   "const pilotImportPreflight=createPilotImportPreflight({rooms:()=>state.rooms});",
   '<div id="pilotImportHolder"></div>',
   "pilotImportPreflight.render($('#pilotImportHolder'));"
  ];
  for(const item of scraps)text=text.replace(item,'');
  text=replaceAll(text,[
   ["API จัดการนักเรียนยังไม่พร้อมใน Worker ที่เผยแพร่อยู่ (ต้อง Deploy Worker เวอร์ชันใหม่ก่อน)",
    "ไม่สามารถโหลดข้อมูลนักเรียนได้ กรุณาลองใหม่หรือติดต่อผู้ดูแลระบบ"],
   ["ยังไม่สามารถเปิดเมนูปรับพฤติกรรม (LAB)","ยังไม่สามารถเปิดเมนูปรับพฤติกรรม"],
   ["ยังไม่สามารถเปิดจัดการเกณฑ์คะแนน (LAB)","ยังไม่สามารถเปิดเมนูจัดการเกณฑ์คะแนน"],
   ["โปรดตรวจสอบไฟล์ score-policy-lab.js แล้วลองอีกครั้ง","กรุณาลองอีกครั้งหรือติดต่อผู้ดูแลระบบ"],
   ["นักเรียนตัวอย่าง","ชื่อนักเรียน"],
   ['name="student_no" required maxlength="40" value="${esc(edit.student_no)}"',
    'name="student_no" readonly required maxlength="40" value="${esc(edit.student_no)}"'],
   ["บัญชีและสิทธิ์ผู้ปกครองจะถูกยกเลิก แต่โรงเรียนจะเก็บประวัติเช็กชื่อและคะแนนเดิมไว้",
    "นักเรียนจะถูกนำออกจากทะเบียนที่ใช้งาน แต่โรงเรียนจะเก็บประวัติเช็กชื่อและคะแนนเดิมไว้"],
   ['data-delete-student="${s.id}">ลบข้อมูล</button>',
    'data-delete-student="${s.id}">นำออกจากทะเบียน</button>'],
   ["feedback.textContent=response.items.length?'พบ ${response.items.length} รายการ (แสดงสูงสุด 20 รายการ)'",
    "feedback.textContent=response.items.length?`พบ ${response.items.length} รายการ (แสดงสูงสุด 20 รายการ)`"]
  ]);
  // Load the updated duty QR code rather than a cached staff module.
  text=text.replace(/from (['"])\.\/late-gate\.js(?:\?[^'"]*)?\1;/,
   "from './late-gate.js?rd_late_delete=20261113_v2';");
  // Invalidate cached admin accounts JS after the one-time reset-display fix.
  text=text.replace(/from (['"])\.\/portal-admin\.js(?:\?[^'"]*)?\1;/,
   "from './portal-admin.js?rd_portal_bulk=20261112_v4';");
  text=text.replace(/from (['"])\.\/portal-ui\.js(?:\?[^'"]*)?\1;/,
   "from './portal-ui.js?rd_late_qr=20261113_v3&rd_student_alltime=20261113_v1&rd_semester_home=20261113_v2&rd_student_dashboard_v3=20261113_v1&rd_build="+require('./web-release.cjs').version+"\';");
  text=text.replace(/from (['"])\.\/advisor-import\.js(?:\?[^'"]*)?\1;/,
   "from './advisor-import.js?rd_multi_room=20261108_v57';");
  text=text.replace(/from (['"])\.\/my-timetable\.js(?:\?[^'"]*)?\1;/,
   "from './my-timetable.js?rd_head_schedule=20261111_v1';");
  text=text.replace(/from (['"])\.\/period-center\.js(?:\?[^'"]*)?\1;/,
   "from './period-center.js?rd_history_paging=20261111_v1';");
  text=text.replace(/from (['"])\.\/student-statistics\.js(?:\?[^'"]*)?\1;/,
   "from './student-statistics.js?rd_statistics_csv=20261112_v1';");
  text=text.replace(/from (['"])\.\/timetable-audit\.js(?:\?[^'"]*)?\1;/,
   "from './timetable-audit.js?rd_timetable_audit=20261112_v1';");
  // Force a new browser module URL after the score detail bugfix.
  text=text.replace(/from (['"])\.\/student-affairs\.js(?:\?[^'"]*)?\1;/,
   "from './student-affairs.js?rd_daily_roster=20261111_v1';");
  text=text.replace(/from (['"])\.\/notification-settings\.js(?:\?[^'"]*)?\1;/,
   "from './notification-settings.js?rd_notify_review=20261108_v55';");
  const rendered=require('./rd-care-menu-badges-live.cjs').patch(name,
   require('./rd-care-readiness-ui.cjs').patch(
    require('./rd-care-attendance-draft-guard.cjs').patchAttendanceDraftGuard(
    require('./rd-care-navigation-guard.cjs').patchStaffNavigation(
     require('./rd-care-dashboard-ui.cjs').patchDashboard(
      patchNotificationOpenInStaffApp(patchOriginalLateMenuUi(patchStudentTransferCancelUi(patchStudentEnrollmentHistoryUi(require('./rd-care-truancy-report-navigation.cjs').patch(text))))))))));
  return require('./rd-care-truancy-report-badge-live.cjs').patch(name,
   require('./rd-care-advisor-priority-ui.cjs').patch(rendered));
 }
 if(name==='mobile-nav.js')return require('./rd-care-truancy-report-badge-live.cjs').patch(name,
  require('./rd-care-menu-badges-live.cjs').patch(name,
  require('./rd-care-navigation-guard.cjs').patchMobileNavigation(text)));
 if(name==='advisor-import.js')return patchAdvisorImportMultipleRooms(text);
 if(name==='notification-settings.js')return replaceAll(require('./rd-care-push-diagnostics-ui.cjs').patch(
  require('./legacy-push-review-ui.cjs').patch(patchNotificationSettingsTimeout(patchPushDispatcherStatus(patchPushStaffSettings(patchAdvisorInboxUi(text)))))),
  notificationCheckMessages);
 if(name==='push-intro.js')return require('./rd-care-portal-push-intro-live.cjs').patch(text);
 if(name==='pwa-client.js')return patchPushClientUi(text);
 if(name==='pwa-updates.js')return patchPwaUpdateNotifier(text);
 if(name==='guardian-push.js'){
  // iPadOS often identifies as Macintosh (desktop-class Safari).
  // Do not attempt Notification.requestPermission() in a regular Safari tab.
  const output=replaceAll(
   patchPortalPushStatusRecovery(patchPortalPushEnrollment(patchPushPortalUi(text))),
   notificationCheckMessages);
  const oldGuard="if(/iPad|iPhone|iPod/.test(navigator.userAgent)&&!standalone())";
  const newGuard="if((/iPad|iPhone|iPod/.test(navigator.userAgent)||"+
   "(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))&&!standalone())";
  if(!output.includes(oldGuard))
   console.warn('RD_CARE_IPADOS_PUSH_GUARD_LAYOUT_VARIANT');
  const ipadPatched=output.replace(oldGuard,newGuard)
   .replace('iPhone ต้องเพิ่ม RD CONNECT ไปหน้าจอโฮมใน Safari และเปิดจากไอคอนก่อน',
    'iPad/iPhone ต้องเพิ่ม RD Care ไปหน้าจอโฮมผ่าน Safari และเปิดจากไอคอนก่อน');
  return require('./rd-care-portal-one-tap-push-live.cjs').patch(ipadPatched);
 }
 if(name==='student-affairs.js'){
  text=patchAffairsRecipientStatusUi(text);
  // Idempotent per-submit UUID prevents accidental duplicate private messages.
  // Never claim Push delivery: dispatcher may still be inactive in this LAB.
  text=replaceAll(text,[
   ["student_id:student.id,subject:String(f.get('subject')||''),body:String(f.get('body')||'')}});",
    "student_id:student.id,request_id:crypto.randomUUID(),subject:String(f.get('subject')||''),body:String(f.get('body')||'')}});"],
   ["'บันทึกข้อความแล้ว • ส่ง Push เข้าคิวสำหรับอุปกรณ์นักเรียน'",
    "'บันทึกข้อความแล้ว • เข้าคิว Push (ยังไม่ยืนยันการส่งถึงอุปกรณ์)'"],
   ["'บันทึกข้อความในแอปแล้ว • นักเรียนยังไม่ได้เปิดรับ Push'",
    "'บันทึกข้อความในแอปแล้ว • ยังไม่มีอุปกรณ์นักเรียนที่พร้อมรับ Push'"]
  ]);
  text=require('./rd-care-message-retry-ui.cjs').patch(text);
  // Avoid re-applying inline markup substitutions when a server-side
  // deployment already carries the adapted UI. Rewriting a second time can
  // duplicate template fragments; it must never break the JS response.
  if(text.includes('กติกาการตักเตือน: เล็กน้อยเตือน 2 ครั้ง')&&
     text.includes("api('/api/affairs/behavior/monitor/summary')"))
   return patchAffairsReportUi(patchAffairsCaseAdvisorNotice(patchAffairsCasesUi(ensureAffairsMonitorRoomDropdown(stabilizeAffairsDetailHistory(patchAffairsDetailClickUi(patchAffairsAdjustmentsUi(patchAffairsMonitorUi(text))))))));
  // Student Affairs reminders now have a live MariaDB backend. Keep the
  // original attendance schedule, holiday settings and manual-action UI.
  // When backend deployment is incomplete, show the existing status warning
  // instead of crashing attendance or silently removing the controls.
  text=replaceAll(text,[
   ["api('/api/affairs/closed-days'),","api('/api/affairs/closed-days').catch(()=>({items:[]})),"],
   ["const settings=result.setting,days=String(settings.weekdays||'1,2,3,4,5').split(',').map(Number);",
    "const settings=result.setting||{auto_enabled:false,reminder_time:'08:15',weekdays:'1,2,3,4,5'},days=String((result.setting||{}).weekdays||'1,2,3,4,5').split(',').map(Number);"]
  ]);
  const base=replaceAll(text,[["${criteria.markup(kind)}",""],["api('/api/affairs/behavior/rules'),","api('/api/affairs/behavior/conduct-policy'),"],["<h3>${title}</h3>","<h3>${title}</h3>${isAdjustment&&adjustments.available===false?'<p class=\"warn\" role=\"alert\">ยังเพิ่มเกณฑ์ปรับพฤติกรรมไม่ได้: ตารางที่จำเป็นยังไม่ครบ '+esc((adjustments.missing_tables||[]).join(', '))+' กรุณาให้ผู้ดูแลตรวจสอบฐานข้อมูลก่อนบันทึก</p>':isGood&&data.merit_available===false?'<p class=\"warn\" role=\"alert\">ยังเพิ่มเกณฑ์ความดีไม่ได้: ตารางระบบคะแนนความดีในฐานข้อมูลยังไม่ครบ กรุณาให้ผู้ดูแลตรวจสอบก่อนบันทึก</p>':isAdjustment&&adjustments.write_enabled===false?'<p class=\"warn\" role=\"alert\">ยังไม่สามารถบันทึกเกณฑ์ปรับพฤติกรรมได้ กรุณาติดต่อผู้ดูแลระบบ</p>':isGood&&data.merit_write_enabled===false?'<p class=\"warn\" role=\"alert\">ยังไม่สามารถบันทึกเกณฑ์คะแนนความดีได้ กรุณาติดต่อผู้ดูแลระบบ</p>':isGood||isAdjustment?'<p class=\"muted\">เพิ่มหรือแก้ไขเกณฑ์ได้ที่แบบฟอร์มด้านล่าง โดยไม่เปลี่ยนประวัติคะแนนนักเรียน</p>':'<p class=\"muted\">กติกาการตักเตือน: เล็กน้อยเตือน 2 ครั้ง ปานกลางเตือน 1 ครั้ง ร้ายแรงและร้ายแรงมากหักตั้งแต่ครั้งแรก</p>'}"],["await api(isAdjustment?'/api/affairs/behavior/adjustment-rules':'/api/affairs/behavior/rules',","await api(isAdjustment?'/api/affairs/behavior/adjustment-rules':isGood?'/api/affairs/behavior/merit-rules':'/api/affairs/behavior/rules',"],["await api(kind==='adjustment'?'/api/affairs/behavior/adjustment-rules/delete':","await api(kind==='adjustment'?'/api/affairs/behavior/adjustment-rules/delete':kind==='good'?'/api/affairs/behavior/merit-rules/delete':"],["<button type=\"submit\" class=\"button\">${selected?'บันทึกแก้ไขเกณฑ์':'เพิ่มเกณฑ์คะแนน'}</button>","<button type=\"submit\" class=\"button\" ${isAdjustment&&(adjustments.available===false||adjustments.write_enabled===false)||isGood&&(data.merit_available===false||data.merit_write_enabled===false)?'disabled title=\"ระบบเกณฑ์คะแนนยังไม่พร้อม\"':''}>${selected?'บันทึกแก้ไขเกณฑ์':'เพิ่มเกณฑ์คะแนน'}</button>"]]);
  return patchAffairsReportUi(patchAffairsCaseAdvisorNotice(patchAffairsCasesUi(ensureAffairsMonitorRoomDropdown(stabilizeAffairsDetailHistory(patchAffairsDetailClickUi(patchAffairsAdjustmentsUi(patchAffairsMonitorUi(base))))))));
 }
 if(name==='affairs-attendance-table.js'){
  // Keep the visible per-room manual Push button and its status column.
  // Preserve the extra per-status daily counts added to the live UI.
  return replaceAll(text,[
   ['<th scope="col">ทั้งหมด</th><th scope="col">เช็กแล้ว</th>',
    '<th scope="col">ทั้งหมด</th><th scope="col">เช็กแล้ว</th><th scope="col">สถานะรายวัน</th>'],
   ['   <td class="rd-att-num">${checked}</td>',
    '   <td class="rd-att-num">${checked}</td>\n   <td class="rd-att-status-counts">มา ${safeCount(row.present)} · ขาด ${safeCount(row.absent)} · ลา ${safeCount(row.leave)} · สาย ${safeCount(row.late)}</td>'],
   ['colspan="8" class="rd-att-empty"','colspan="9" class="rd-att-empty"']
  ]);
 }
 if(name==='late-gate.js'){
  const cleaned=replaceAll(text,[
   ["ครูเวรควรตรวจสอบรายชื่อกับผู้มาถึงจริง และลบรายการที่ผิดพลาด",
    "ครูเวรควรตรวจสอบรายชื่อกับผู้มาถึงจริง หากข้อมูลผิดพลาด ให้ผู้ดูแลระบบตรวจสอบและแก้ไขพร้อมบันทึกหลักฐาน"]
  ]);
  // One direct delete action, no mandatory correction/status form.
  const decorated=cleaned;
  const old='<div class="row between"><strong>${esc(item.full_name)}</strong><span class="tag">';
  const patched='<div class="row between"><strong class="rd-late-pupil-name" data-rd-late-photo="${Number(item.student_id)}">${esc(item.full_name)}</strong><span class="tag">';
  const withPhoto=decorated.includes(old)?decorated.replace(old,patched):decorated;
  return require('./rd-care-late-statistics-ui.cjs').patch(require('./rd-care-late-delete-ui.cjs').patch(withPhoto));
 }
 if(name==='student-late-qr-scanner.js'){
  // Inform the user when the camera actually starts rather than leaving
  // a perpetual "opening camera" message. Keep the original decoder API.
  text=text.replace(
   "onDetected,onInvalid=()=>{},",
   "onDetected,onInvalid=()=>{},onReady=()=>{},onDecodeFailure=()=>{},"
  ).replace(
   "   await scanner.start();\n   if(current!==generation&&camera===scanner)stop();",
   "   await scanner.start();\n   if(current===generation)onReady();\n   if(current!==generation&&camera===scanner)stop();"
  );
  text=text.replace(
   "  const scanner=new QrScanner(video,detected=>{",
   "  let reportedDecodeError=false;\n  const scanner=new QrScanner(video,detected=>{"
  ).replace(
   "   highlightCodeOutline:true\n  });",
   "   highlightCodeOutline:true,\n   onDecodeError:error=>{\n    const detail=String(error?.message||error||'');\n    if(/no qr code found/i.test(detail))return;\n    if(!reportedDecodeError){reportedDecodeError=true;onDecodeFailure(error)}\n   }\n  });"
  );
  return text;
 }
 if(name==='portal-ui.js'){
  // Keep the student/guardian account screen simple until enrollment succeeds.
  // Disable/Test remain available after the device is verified as subscribed.
  for(const id of ['studentPushDisable','guardianPushDisable','studentPushTest','guardianPushTest']){
   text=text.replace('id="'+id+'"','id="'+id+'" hidden');
  }
  text=text.replaceAll('>เปิดรับ Push</button>','>เปิดรับการแจ้งเตือน</button>');
  // The installed portal's welcome button can call the existing Push API
  // synchronously from the original trusted user click (important on iOS).
  // The closure checks the authenticated account role on each invocation.
  const pushFactory=" const studentPush=createPortalPush({call,select,message,role:'student'});";
  if(text.includes(pushFactory))text=text.replace(pushFactory,pushFactory+"\n"+
   " root.__rdCarePortalPushCall=(role,action,body)=>{\n"+
   "  if(!state.token||!state.account?.id||state.account.role!==role)\n"+
   "   throw Error('บัญชีหมดสิทธิ์ใช้งาน Push กรุณาเข้าสู่ระบบใหม่');\n"+
   "  if(!['config','subscribe','status'].includes(action))\n"+
   "   throw Error('ไม่อนุญาตคำสั่ง Push นี้');\n"+
   "  const base=role==='student'?'/api/portal/student-push':'/api/portal/push';\n"+
   "  return call(base+'/'+action,action==='config'?{}:{method:'POST',body});\n"+
   " };\n"+
   " root.__rdCarePortalEnablePush=role=>root.__rdCarePortalPushEnroll(role);");
  else console.warn('RD_PORTAL_PUSH_DIRECT_GESTURE_ANCHOR_MISSING');
  // The staff app offers its Push invitation directly after login. Mirror
  // this for student/guardian BEFORE the dashboard's network requests; a
  // stalled attendance request must never hide the first-use invitation.
  const entry=" async function showDashboard(){\n  try{";
  const welcome=[
   " async function showDashboard(){",
   "  if(state.token&&state.account?.id&&!portalPushIntroPending&&",
   "   ['student','guardian'].includes(state.account.role)){",
   "   const role=state.account.role,id=state.account.id;",
   "   const push=role==='student'?studentPush:guardianPush;",
   "   portalPushIntroPending=true;",
   "   // This offers an in-app choice; it does NOT ask OS permission on login.",
   "   void offerPushIntro({role,id,check:push.introStatus,enable:()=>root.__rdCarePortalPushEnroll(role),",
   "    isCurrent:()=>!!state.token&&state.account?.role===role&&state.account?.id===id",
   "   }).catch(error=>console.warn('RD_PORTAL_PUSH_INTRO_UNAVAILABLE',",
   "    String(error?.message||'unavailable')))",
   "    .finally(()=>{portalPushIntroPending=false});",
   "  }",
   "  try{"
  ].join('\n');
  if(text.includes(entry))text=text.replace(entry,welcome);
  else console.warn('RD_PORTAL_PUSH_LOGIN_ENTRY_LAYOUT_VARIANT');
  // First-login consent prompt remains fresh after each LIVE deployment.
  text=text.replace("from './push-intro.js';",
   "from './push-intro.js?rd_care_intro=20261127_v7';");
  text=text.replace("from './guardian-push.js';",
   "from './guardian-push.js?rd_care_onetap=20261127_v4';");
  // A prompt from a signed-out account must not remain on screen.
  text=text.replace(" async function logout(){\n  requestVersion++;",
   " async function logout(){\n  document.querySelector('[data-rd-push-intro]')?.remove();\n  requestVersion++;");
  // The original QR file-picker handler read 'input' while initializing
  // that same const, throwing ReferenceError on every selected image.
  // Repair only the served LIVE portal; keep the archived RAR intact.
  text=text.replace(
   "const input=event.currentTarget,file=input.files?.[0];",
   "const input=event.currentTarget,file=event.currentTarget.files?.[0];"
  );
  // A camera error can be retried from its panel, and file upload stays visible.
  text=text.replace(
   "    panel.hidden=true;\n    message(lateCameraError(error),true);",
   "    panel.hidden=false;\n    message(lateCameraError(error),true);"
  );
  if(!text.includes('/* RD_CARE_LATE_SCAN_FEEDBACK_V2 */')){
  // A valid QR scan must never disappear silently because a tab changed
  // during camera decode. Show a prominent confirmation and focus its button.
  text=text.replace(
   "   if(state.account?.role!=='student'||state.view!=='late')return;\n   acceptLateQr('gate');\n   renderDashboard();\n   message('สแกน QR ของโรงเรียนสำเร็จ กรุณากดยืนยันลงชื่อมาสาย');",
   "    if(state.account?.role!=='student'){\n     acceptLateQr('gate');showLogin('student');\n     message('อ่าน QR สำเร็จ กรุณาเข้าสู่ระบบด้วยบัญชีนักเรียน',false);return;\n    }\n    acceptLateQr('gate');state.view='late';renderDashboard();\n    select('#studentLateQrForm')?.scrollIntoView({block:'center'});\n    select('#studentLateQrForm button[type=\"submit\"]')?.focus({preventScroll:true});\n    message('อ่าน QR สำเร็จ กรุณากดยืนยันลงชื่อมาสาย',false);"
  );
  text=text.replace(
   " const lateScanner=createStudentLateQrScanner({\n  onDetected:",
   " const lateScanner=createStudentLateQrScanner({\n  onReady:()=>{\n   const status=select('#studentLateScanStatus');\n   if(status)status.textContent='กล้องพร้อมแล้ว กำลังอ่าน QR ของโรงเรียน…';\n  },\n  onDetected:"
  );
  text=text.replace(
   "     <form id=\"studentLateQrForm\" class=\"stack\">",
   "     <p class=\"rd-portal-qr-verified\" role=\"status\">✓ อ่าน QR ของโรงเรียนสำเร็จแล้ว กรุณากดปุ่มยืนยันด้านล่างเพื่อบันทึกมาสาย</p>\n     <form id=\"studentLateQrForm\" class=\"stack\">"
  );
  // Distinct module URLs defeat cached portal/scanner code after a deploy.
  text=text.replace(
   "from './student-late-qr-scanner.js';",
   "from './student-late-qr-scanner.js?rd_late_scan=20261113_v3';"
  );
   text+='\n/* RD_CARE_LATE_SCAN_FEEDBACK_V2 */\n';
  }
  if(text.includes('/* RD_CARE_LATE_SCAN_FEEDBACK_V2 */')&&
     !text.includes('onDecodeFailure:()=>{')){
   text=text.replace(
    "  onDetected:()=>{",
    "  onDecodeFailure:()=>{\n   const status=select('#studentLateScanStatus');\n   const help='ตัวอ่าน QR ภายในแอปมีปัญหา กรุณาปิดกล้องแล้วเปิดใหม่ หรือเลือกภาพ QR จากเครื่อง';\n   if(status)status.textContent=help;\n   message(help,true);\n  },\n  onDetected:()=>{"
   );
  }
  text=patchPortalSelfPasswordUi(text);
  // The original pre-QR temporary-code late report has no live API.
  // Avoid exposing a button which returns HTTP 501 to students.
  text=text.replace(
   "'<button type=\"button\" id=\"studentLateEntry\" class=\"button secondary full\">แจ้งมาสายด้วยรหัสจากครูเวร (แบบเดิม)</button>'",
   "'<p class=\"muted\">นักเรียนที่มาสายให้สแกน QR ณ จุดลงชื่อมาสายของโรงเรียน</p>'"
  ).replace("   select('#studentLateEntry')?.addEventListener('click',onLegacyLateReport);",'');
  // Leave the original RAR UI unchanged. Explain authentication failures
  // without revealing whether a named account exists in school records.
  const loginStart=text.indexOf("select('#portalLoginForm').addEventListener('submit'");
  const loginEnd=text.indexOf(' function showPasswordChange()',loginStart);
  if(loginStart>=0&&loginEnd>loginStart){
   const fragment=text.slice(loginStart,loginEnd);
   const catchClause="}catch(error){message(error.message,true)}finally{if(button.isConnected)button.disabled=false}";
   const explanation=[
    "}catch(error){",
    " const reason=String(error?.message||'');",
    " const safe={",
    "  invalid_credentials:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีไม่พร้อมใช้งาน กรุณาตรวจสอบข้อมูลที่โรงเรียนออกให้',",
    "  login_temporarily_locked:'บัญชีถูกพักการเข้าสู่ระบบชั่วคราว กรุณารอประมาณ 15 นาที หรือติดต่อผู้ดูแลระบบเพื่อรีเซ็ตรหัสผ่าน',",
    "  invalid_login:'รูปแบบชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'",
    " };",
    " message(safe[reason]||reason,true)",
    "}finally{if(button.isConnected)button.disabled=false}"
   ].join('\n');
   if(fragment.includes(catchClause))
    text=text.slice(0,loginStart)+fragment.replace(catchClause,explanation)+text.slice(loginEnd);
  }
  text=require('./rd-care-portal-dashboard-ui.cjs').patchPortalDashboard(text);
  text=text.replace("from './guardian-push.js';","from './guardian-push.js?rd_push=20261106_v49';");
  return require('./rd-care-menu-badges-live.cjs').patch(name,
   require('./rd-care-student-dashboard-v3-ui.cjs').patch(require('./rd-care-portal-term-scores-ui.cjs').patch(require('./rd-care-portal-alerts-ui.cjs').patch(replaceAll(text,[
   ['ใช้บัญชีที่โรงเรียนออกให้และต้องเปลี่ยนรหัสผ่านชั่วคราวในการเข้าใช้ครั้งแรก',
    'ใช้บัญชีที่โรงเรียนออกให้ สามารถเปลี่ยนรหัสผ่านภายหลังได้ในเมนูบัญชี'],
   ["<div class=\"field\"><label for=\"lateQrReason\">สาเหตุที่มาสาย (ไม่บังคับ)</label>",
    "<p class=\"rd-portal-help\">ระบบบันทึกเวลาจากเซิร์ฟเวอร์ ส่วนสาเหตุยังไม่รองรับการจัดเก็บในฐานข้อมูลรุ่นนี้</p>"],
   ["<textarea id=\"lateQrReason\" maxlength=\"300\" name=\"reason\" placeholder=\"ระบุสาเหตุที่มาสาย\"></textarea></div>",""],
   ["ครูเวรสามารถแก้ไขรายการที่ผิดพลาดได้ โดยมีการบันทึกประวัติ",
    "หากข้อมูลผิดพลาด ให้ติดต่อผู้ดูแลระบบเพื่อตรวจสอบและแก้ไขตามหลักฐาน"],
   ["เปิดใช้งานและส่ง Push ทดสอบได้ในแท็บบัญชี หากมีเหตุการณ์ ระบบจะแจ้งประเภทและเปิดรายละเอียดที่เกี่ยวข้องหลังเข้าสู่ระบบ",
    "การตั้งค่าการแจ้งเตือนสามารถจัดการได้ในแท็บบัญชี"],
   ["ส่ง Push ทดสอบ</button>","ตรวจการรับแจ้งเตือน</button>"],
   ["การทดสอบไม่สร้างประวัติการเข้าเรียน",""],
   ["Push ทดสอบไม่สร้างรายการนักเรียน",""]
  ])))));
 }
 if(name==='admin-notification-policy.js'){
  return require('./rd-care-push-bulk-ui.cjs').patch(replaceAll(text,[
   ['เฉพาะอุปกรณ์ที่สมัครรับ Push ด้วยตนเองเท่านั้นที่จะรับแจ้งเตือนได้',
    'สวิตช์นี้ตั้งค่าสิทธิ์ส่ง Push ของโรงเรียน ไม่รับรองว่าระบบจัดส่ง Push กำลังทำงาน ต้องเปิดบริการจัดส่งแยกต่างหาก และส่งเฉพาะอุปกรณ์ที่ยินยอม'],
   ['การแจ้งเตือนคะแนนจะไม่ส่งย้อนหลัง',
    'รายการคิวที่ถูกปิดจะไม่ถูกส่งย้อนหลังเมื่อเปิดใช้งานอีกครั้ง']
  ]));
 }
 if(name==='term-snapshots.js'){
  // Read-only preview works before 007 is installed, but capture requires storage.
  return replaceAll(text,[
   ["     <button class=\"button\" type=\"button\" id=\"termCapture\" ${busy?'disabled':''}>",
    "     ${v.setup_required?'<p class=\"warn\">ยังไม่ได้ติดตั้งตารางข้อมูลอ้างอิงภาคเรียน กรุณาสำรองฐานข้อมูลและติดตั้ง db/007_term_snapshots_live.sql ก่อน</p>':''}\n     <button class=\"button\" type=\"button\" id=\"termCapture\" ${busy||!v.capture_allowed?'disabled':''}>"]
  ]);
 }
 if(name==='school-settings.js'){
  // The existing audit_logs table records actor/time but no old/new JSON.
  // Do not make the original UI claim a detailed setting diff was stored.
  return require('./rd-care-semester-admin-ui.cjs').patch(replaceAll(text,[
   ['บันทึกผู้แก้ไข วันเวลา และค่าก่อน–หลัง เพื่อให้ตรวจสอบย้อนหลังได้',
    'แสดงผู้แก้ไขและวันเวลาจากบันทึกระบบ โดยฐานข้อมูลรุ่นนี้ยังไม่เก็บรายละเอียดค่าก่อน–หลัง'],
   [".join(' • ')||'ไม่มีค่าเปลี่ยน';",
    ".join(' • ')||'บันทึกการปรับตั้งค่าระบบ (ไม่มีรายละเอียดค่าก่อน–หลัง)';"]
  ]));
 }
 if(name==='portal-admin.js'){
  text=patchPortalResetCredentialDisplay(text);
  // The MariaDB account hashing policy requires 8+ characters; never claim
  // that 4-character passwords can be saved. Keep old menu layouts intact.
  return require('./rd-care-portal-bulk-status-ui.cjs').patch(
   require('./rd-care-portal-status-ui.cjs').patch(
    require('./rd-care-portal-relationship-ui.cjs').patch(replaceAll(text,[
   ['minlength="4" maxlength="128"','minlength="8" maxlength="128"'],
   ['อย่างน้อย 4 ตัวอักษร','อย่างน้อย 8 ตัวอักษร'],
   ['placeholder="ตั้งรหัสผู้ปกครอง"','placeholder="อย่างน้อย 8 ตัวอักษร"'],
   ['>ลบบัญชี</button>','>นำบัญชีออก</button>'],
   ['ลบบัญชี '+"'+account.display_name+'"+' พร้อมยกเลิกเซสชัน/สิทธิ์ที่เชื่อมโยง?',
    'นำบัญชีออก '+"'+account.display_name+'"+' พร้อมยกเลิกเซสชัน/สิทธิ์ที่เชื่อมโยง?'],
   ['ลบบัญชีแล้ว ข้อมูลการเช็กชื่อและคะแนนนักเรียนยังอยู่',
    'นำบัญชีออกจากระบบแล้ว ประวัติเช็กชื่อและคะแนนยังอยู่']
  ]))));
 }
 if(name==='portal-roster-import.js'){
  return replaceAll(text,[
   ['r.student_password.length<4','r.student_password.length<8'],
   ['r.guardian_password.length<4','r.guardian_password.length<8'],
   ['4–128 ตัว','8–128 ตัว'],
   ['Worker ใช้ทรัพยากรเกิน','ระบบใช้ทรัพยากรเกิน'],
   ['หนึ่งรหัสผ่านต่อ Worker','หนึ่งรหัสผ่านต่อคำขอ'],
   ['ปัญหาการเชื่อมต่อ Worker','ปัญหาการเชื่อมต่อระบบ'],
   ['กรุณาตรวจสอบ Worker Logs','กรุณาตรวจสอบบันทึกระบบ'],
   ['Worker Logs','บันทึกระบบ'],
   ['Cloudflare Pages','ระบบ'],
   ['Worker','ระบบ']
  ]);
 }
 if(name==='unified-import.js'){
  // Keep the RAR source intact. Patch only the served live import interface:
  // student_no is the student identity; roll_no is not a uniqueness key.
  return replaceAll(text,[
   ["const labels=new Set(rooms.map(r=>r.label)),ids=new Set(),names=new Set(),rolls=new Set();",
    "const labels=new Set(rooms.map(r=>r.label)),ids=new Set(),names=new Set();"],
   ["   const rollkey=values.classroom+':'+values.roll_no;",""],
   ["values.roll_no>100","values.roll_no>200"],
   ["เลขที่ต้องอยู่ในช่วง 1–100","เลขที่ต้องอยู่ในช่วง 1–200"],
   ["values.student_no.length>40","values.student_no.length>32"],
   ["values.full_name.length>120","values.full_name.length>180"],
   ["{3,40}$/i.test(values.username)","{3,80}$/i.test(values.username)"],
   ["values.password.length<4||values.password.length>128",
    "values.password.length<8||values.password.length>128"],
   ["Password ต้องยาว 4–128 ตัว","Password ต้องยาว 8–128 ตัว"],
   ["else if(ids.has(key)||(!rosterOnly&&names.has(uname))||rolls.has(rollkey))message='ข้อมูลซ้ำในไฟล์ (รหัสนักเรียน / Username / เลขที่ในห้อง)';",
    "else if(ids.has(key)||(!rosterOnly&&names.has(uname)))message='ข้อมูลซ้ำในไฟล์ (เลขประจำตัวนักเรียน / Username)';"],
   ["if(!message){ids.add(key);if(uname&&!rosterOnly)names.add(uname);rolls.add(rollkey)}",
    "if(!message){ids.add(key);if(uname&&!rosterOnly)names.add(uname)}"],
   ["ตรวจสอบการเชื่อมต่อ Worker/D1","ตรวจสอบการเชื่อมต่อฐานข้อมูล"],
   ["Worker/D1 พร้อมนำเข้า • จำกัดการบันทึกทีละ 1 คน",
    "ฐานข้อมูลพร้อมนำเข้า"],
   ["เลือกไฟล์ได้ทั้งโรงเรียน (เช่น 1,750 คน) ระบบแบ่งตรวจครั้งละ 25 คน และบันทึกทีละคน เพื่อลดข้อผิดพลาด Cloudflare D1 โดยแยกธุรกรรม หากแถวใดผิดพลาดจะข้ามเฉพาะแถวนั้น ไม่ยกเลิกรายการอื่น และแสดงจำนวนเพิ่ม/อัปเดต/ข้าม",
    "เลือกไฟล์รายชื่อนักเรียนทั้งโรงเรียนได้ ระบบประมวลผลเป็นชุดและแสดงผลเพิ่ม อัปเดต และรายการที่ต้องตรวจสอบ"],
   ["มีการประมวลผลรหัสผ่านซึ่งอาจเกินข้อจำกัด CPU ของ MariaDB",
    "ระบบจะสร้างหรืออัปเดตบัญชีนักเรียนที่ระบุ"],
   ["ข้อมูลเดิมจาก Worker","ข้อมูลเดิมจากระบบ"],
   ["Worker","MariaDB"],
   ["D1","MariaDB"]
  ]);
 }
 if(name==='portal-roster-import.js'||name==='student-file-jobs.js'){
  // Keep existing 501/error behavior for endpoints not implemented in MariaDB.
  return replaceAll(text,[
   ["Cloudflare Pages","ระบบ"],
   ["Worker Logs","บันทึกข้อผิดพลาดของระบบ"],
   ["Worker","ระบบ"],
   ["D1","ฐานข้อมูล"]
  ]);
 }
 return text;
}
const liveCss=css=>css+"\n/* Hide obsolete import diagnostics only; allow real, self-owned Push tests. */\n"+
 "#pilotImportHolder,#unifiedCheckApi{display:none!important}\n"+
 "/* Visible, non-interactive release indicator; does not cover footer buttons. */\n"+
 ".rd-care-version-label{display:block;width:fit-content;margin:12px auto 8px;"+
 "padding:3px 9px;border-radius:20px;font:12px/1.5 system-ui,sans-serif;"+
 "color:var(--muted,#64748b);background:var(--surface,#f1f5f9);text-align:center;"+
 "pointer-events:none}\n"+require('./rd-care-menu-badges-live.cjs').CSS+require('./rd-care-advisor-priority-ui.cjs').CSS;
module.exports={cleanLiveUi,cleanFallbackUi,addNotificationsNavigation,patchNotificationOpenInStaffApp,patchNotificationSettingsTimeout,liveCss};
