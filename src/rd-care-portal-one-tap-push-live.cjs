'use strict';
// Only portal students/guardians; the RAR and staff flow stay unchanged.
const MARK='/* RD_CARE_PORTAL_ONE_TAP_PUSH_V2 */';
function patch(source){
 const s=String(source);
 if(s.includes(MARK))return s;
 const start=s.indexOf(' async function enable(){');
 const end=s.indexOf(' async function disable(',start);
 if(start<0||end<0||!s.includes('async function workerRegistration(install=false)')||
  !s.includes('const bounded=')||!s.includes('const progress=')){
  console.warn('RD_CARE_PORTAL_ONE_TAP_LAYOUT_VARIANT');return s;
 }
 const replacement=" let rdCareEnrollment=null;\n async function enable(){\n  if(rdCareEnrollment)return rdCareEnrollment;\n  if(!supported())throw Error('อุปกรณ์นี้ไม่รองรับการแจ้งเตือน Push');\n  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||\n    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);\n  if(ios&&!standalone())throw Error('กรุณาเปิด RD Care จากไอคอนบนหน้าจอโฮม');\n  // Permission must be requested synchronously in the user's trusted click.\n  const permission=Notification.permission==='granted'?'granted':Notification.requestPermission();\n  const report=text=>{\n   progress(text);\n   const notice=typeof document==='undefined'?null:document.querySelector('[data-rd-push-intro] [data-rd-push-error]');\n   if(notice){notice.hidden=false;notice.textContent=text}\n  };\n  const workflow=(async()=>{\n   try{\n    report('กำลังขอสิทธิ์แจ้งเตือน...');\n    // Do not re-timeout already-granted OS consent; validate VAPID next.\n    const decision=permission==='granted'?'granted':\n     await bounded(permission,18000,'อุปกรณ์ยังไม่ตอบคำขอแจ้งเตือน');\n    if(decision!=='granted')throw Error('ยังไม่ได้อนุญาตการแจ้งเตือน');\n    report('อนุญาตแล้ว กำลังสมัคร Push ให้บัญชีนี้...');\n    const config=await bounded(call(base+'/config'),10000,'ตรวจสอบการตั้งค่า Push ไม่สำเร็จ');\n    if(!config.enabled||!config.publicKey)throw Error('เซิร์ฟเวอร์ยังไม่พร้อมสมัครรับ Push');\n    const reg=await bounded(workerRegistration(true),12000,'Service Worker ยังไม่พร้อม');\n    if(!reg?.pushManager)throw Error('อุปกรณ์นี้ยังไม่รองรับการสมัคร Push');\n    let sub=await bounded(reg.pushManager.getSubscription(),10000,'ตรวจสอบอุปกรณ์ไม่สำเร็จ');\n    if(!sub){\n     report('กำลังลงทะเบียนการแจ้งเตือนบนอุปกรณ์...');\n     sub=await bounded(reg.pushManager.subscribe({\n      userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)\n     }),20000,'อุปกรณ์ใช้เวลาสมัคร Push นานเกินไป');\n    }\n    const save=()=>bounded(call(base+'/subscribe',{method:'POST',body:sub.toJSON()}),\n     15000,'บันทึกอุปกรณ์กับบัญชีไม่สำเร็จ');\n    const verify=()=>bounded(call(base+'/status',{method:'POST',body:{endpoint:sub.endpoint}}),\n     10000,'ตรวจสอบการผูกอุปกรณ์กับบัญชีไม่สำเร็จ');\n    report('กำลังเชื่อมอุปกรณ์กับบัญชี...');\n    // A timed-out write may have committed. Verify ownership first,\n    // then retry at most once; do not ask OS permission a second time.\n    let savedError=null;\n    try{await save()}catch(error){savedError=error}\n    let owned=null;\n    try{owned=await verify()}catch(error){if(!savedError)savedError=error}\n    if(owned?.subscribed!==true){\n     report('กำลังยืนยันการสมัครกับโรงเรียนอีกครั้ง...');\n     try{await save()}catch(error){savedError=error}\n     owned=await verify();\n    }\n    if(owned?.subscribed!==true)\n     throw savedError||Error('เซิร์ฟเวอร์ยังไม่ยืนยันการสมัครรับ Push');\n    const success=config.delivery_ready===false?\n     'อุปกรณ์นี้เปิดรับ Push '+(student?'นักเรียน':'ผู้ปกครอง')+'แล้ว • รอเปิดบริการจัดส่ง':\n     'อุปกรณ์นี้เปิดรับ Push '+(student?'นักเรียน':'ผู้ปกครอง')+'แล้ว';\n    report(success);\n    const button=select('#'+dom('Enable'));\n    if(button)button.disabled=true;\n    const test=select('#'+dom('Test'));\n    if(test)test.disabled=config.delivery_ready===false;\n    message('เปิดรับการแจ้งเตือนบนอุปกรณ์นี้เรียบร้อยแล้ว');\n    return {subscribed:true,delivery_ready:config.delivery_ready===true};\n   }catch(error){\n    report('สมัครรับการแจ้งเตือนไม่สำเร็จ: '+String(error?.message||error));\n    const button=select('#'+dom('Enable'));\n    if(button&&Notification.permission!=='denied')button.disabled=false;\n    throw error;\n   }\n  })();\n  rdCareEnrollment=workflow;\n  try{return await workflow}finally{rdCareEnrollment=null}\n }\n";
 const out=s.slice(0,start)+replacement+s.slice(end);
 // Hide advanced actions until this account actually owns the endpoint.
 const refreshDisable="   if(disable)disable.disabled=!enrolled;";
 const refreshTest="   if(test)test.disabled=!enrolled||!config.delivery_ready;";
 const successTest="    if(test)test.disabled=config.delivery_ready===false;";
 if(!out.includes(refreshDisable)||!out.includes(refreshTest)||!out.includes(successTest)){
  console.warn('RD_CARE_PORTAL_ONE_TAP_CONTROLS_LAYOUT_VARIANT');
  return out+'\n'+MARK+'\n';
 }
 return out.replace(refreshDisable,"   if(disable){disable.disabled=!enrolled;disable.hidden=!enrolled;}")
  .replace(refreshTest,"   if(test){test.disabled=!enrolled||!config.delivery_ready;test.hidden=!enrolled;}")
  .replace(successTest,
   "    const disable=select('#'+dom('Disable'));\n"+
   "    if(disable){disable.disabled=false;disable.hidden=false}\n"+
   "    if(test){test.disabled=config.delivery_ready===false;test.hidden=false}")
  +'\n'+MARK+'\n';
}
module.exports={patch,MARK};
