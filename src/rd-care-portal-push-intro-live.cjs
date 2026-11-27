'use strict';
// LIVE-only first-login Push invitation. Never edit the archived RAR source.
// Browser permission is requested only inside the existing click handler.
const MARK='/* RD_CARE_PORTAL_PUSH_INTRO_V6 */';
function patch(source){
 const original=String(source);
 if(original.includes(MARK))return original;
 let s=original;
 const changes=[
  // In the portal, "Later" means snooze for one day, not permanent refusal.
  // Keep staff's established one-time behavior unchanged.
  [" try{return storage.getItem(storageKey(role,id))!=='seen'}catch{return true}",
   " try{const flag=storage.getItem(storageKey(role,id));\n  if(flag==='seen')return false;\n  if(typeof flag==='string'&&flag.startsWith('later:')){\n   const until=Number(flag.slice(6));return !Number.isFinite(until)||Date.now()>=until;\n  }\n  return true;\n }catch{return true}"],
  [" const mark=()=>{\n  try{localStorage.setItem(storageKey(role,id),'seen')}catch{}\n  el.remove();\n };\n el.querySelector('[data-rd-push-close]').addEventListener('click',mark);\n el.querySelector('[data-rd-push-later]').addEventListener('click',mark);",
   " const mark=(accepted=false)=>{\n  try{localStorage.setItem(storageKey(role,id),\n   role==='staff'||accepted?'seen':'later:'+(Date.now()+24*60*60*1000))}catch{}\n  el.remove();\n };\n el.querySelector('[data-rd-push-close]').addEventListener('click',()=>mark());\n el.querySelector('[data-rd-push-later]').addEventListener('click',()=>mark());"],
  ["   mark();\n  }).catch(err=>{",
   "   mark(true);\n  }).catch(err=>{"],
  // iPadOS Safari can report Macintosh in desktop-browsing mode.
  ["const ios=()=>/iPad|iPhone|iPod/i.test(navigator.userAgent);",
   "const ios=()=>{try{return /iPad|iPhone|iPod/i.test(navigator.userAgent)||\n  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)}catch{return false}};"],
  [" if(!['staff','guardian','student'].includes(role)||!id||!isMobile())return false;",
   " if(!['staff','guardian','student'].includes(role)||!id||(!isMobile()&&role==='staff'))return false;"],
  ["const storageKey=(role,id)=>'rd-push-intro-v1:'+role+':'+id+':'+(standalone()?'app':'web');",
   "const storageKey=(role,id)=>(role==='student'||role==='guardian'?'rd-care-push-intro-v5':'rd-push-intro-v1')+':'+role+':'+id+':'+(standalone()?'app':'web');"],
  [" const state=await check().catch(()=>null);\n if(!state||!isCurrent()||!shouldOfferPushIntro({role,id:account})||\n  document.querySelector('[data-rd-push-intro]'))return false;\n const needsInstall=ios()&&!standalone();\n if(state.subscribed||state.permission==='denied'||\n  (!state.enabled&&!needsInstall)||(!state.canPush&&!needsInstall))return false;",
   " const needsInstall=ios()&&!standalone();\n const permission=typeof Notification==='undefined'?'unsupported':Notification.permission;\n if(!isCurrent()||!shouldOfferPushIntro({role,id:account})||\n  document.querySelector('[data-rd-push-intro]'))return false;\n if(role==='staff'){\n  const state=await check().catch(()=>null);\n  if(!state||!isCurrent()||document.querySelector('[data-rd-push-intro]')||\n   state.subscribed||state.permission==='denied'||\n   (!state.enabled&&!needsInstall)||(!state.canPush&&!needsInstall))return false;\n }"],
  [" el.setAttribute('aria-label','เปิดการแจ้งเตือน RD CONNECT');",
   " el.setAttribute('aria-label','เปิดการแจ้งเตือน RD Care');"],
  ["<strong>เปิดรับแจ้งเตือน RD CONNECT</strong>",
   "<strong>เปิดรับแจ้งเตือน RD Care</strong>"],
  ["'บน iPhone ให้ติดตั้งจาก Safari ไปยังหน้าจอโฮม แล้วเปิดแอปจากไอคอนเพื่ออนุญาต Push'",
   "'บน iPhone ให้เพิ่ม RD Care ไปยังหน้าจอโฮมผ่าน Safari แล้วเปิดจากไอคอนเพื่ออนุญาต Push'"],
  ["'เปิดรับแจ้งเตือนสำหรับ'+label+' เพื่อไม่พลาดรายการสำคัญ โดยไม่แสดงข้อมูลนักเรียนบนหน้าจอล็อก'",
   "permission==='denied'?'การแจ้งเตือนถูกปฏิเสธไว้แล้ว ให้เปิดสิทธิ์จากการตั้งค่าของอุปกรณ์':\n    permission==='unsupported'?'อุปกรณ์หรือเบราว์เซอร์นี้ยังไม่รองรับ Push':\n    'เปิดรับแจ้งเตือนสำหรับ'+label+' เพื่อไม่พลาดรายการสำคัญ โดยไม่แสดงข้อมูลนักเรียนบนหน้าจอล็อก'"],
  ["$"+"{needsInstall?'วิธีติดตั้งบน iPhone':'เปิดรับการแจ้งเตือน'}",
   "$"+"{needsInstall?'วิธีติดตั้งบน iPhone':permission==='denied'?'วิธีเปิดสิทธิ์แจ้งเตือน':'เปิดรับการแจ้งเตือน'}"],
  ["  if(needsInstall){\n   const output=el.querySelector('[data-rd-push-error]');\n   output.hidden=false;output.textContent='Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิด RD CONNECT จากไอคอน';\n   return;\n  }",
   "  if(needsInstall||permission==='denied'||permission==='unsupported'){\n   const output=el.querySelector('[data-rd-push-error]');\n   output.hidden=false;\n   output.textContent=needsInstall?'Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิด RD Care จากไอคอน':\n    permission==='denied'?'เปิดสิทธิ์แจ้งเตือนของ RD Care ในตั้งค่าอุปกรณ์หรือเบราว์เซอร์ แล้วเปิด Push จากเมนูบัญชี':\n    'ใช้เบราว์เซอร์ที่รองรับ Push หรือเปิดแอปจากไอคอนหน้าจอโฮมบน iPhone';\n   return;\n  }"],
  [" document.body.append(el);",
   " document.body.append(el);\n // Status lookup must never block or suppress the first-use invitation.\n // No permission request is issued by this asynchronous read-only check.\n if(role!=='staff')void Promise.resolve().then(()=>check()).then(status=>{\n  if(!el.isConnected)return;\n  if(!isCurrent()){el.remove();return}\n  if(status?.subscribed){\n   try{localStorage.setItem(storageKey(role,id),'seen')}catch{}\n   el.remove();return;\n  }\n  if(status?.enabled===false&&!needsInstall){\n   const hint=el.querySelector('[data-rd-push-error]');\n   if(hint){hint.hidden=false;hint.textContent='ระบบ Push ยังตรวจสอบความพร้อมไม่ได้หรือยังไม่เปิดให้สมัครอุปกรณ์ กรุณาตรวจสอบในเมนูบัญชี'}\n  }\n }).catch(()=>{\n  if(!el.isConnected||!isCurrent())return;\n  const hint=el.querySelector('[data-rd-push-error]');\n  if(hint){hint.hidden=false;hint.textContent='ยังตรวจสอบ Push ไม่สำเร็จ แต่สามารถกดเปิดแจ้งเตือนเพื่อลองใหม่ได้'}\n });"]
 ];
 for(const [before,after] of changes){
  if(s.split(before).length!==2){
   console.warn('RD_CARE_PORTAL_PUSH_INTRO_LAYOUT_VARIANT');
   return original;
  }
  s=s.replace(before,after);
 }
 // In LIVE student/guardian Push, only confirmed server ownership ends
 // onboarding successfully. A never-settling Promise must not lock the CTA.
 const pending=[
  "  Promise.resolve(operation).then(ok=>{",
  "   if(ok===false){button.disabled=false;return}",
  "   mark(true);",
  "  }).catch(err=>{"
 ].join('\n');
 const guarded=[
  "  const timeout=setTimeout(()=>{",
  "   if(!el.isConnected)return;",
  "   button.disabled=false;",
  "   const output=el.querySelector('[data-rd-push-error]');",
  "   output.hidden=false;",
  "   output.textContent='ยังไม่ได้รับการยืนยัน Push จากโรงเรียน กรุณาลองอีกครั้งหรือปิดแล้วเปิด RD Care ใหม่';",
  "  },45000);",
  "  Promise.resolve(operation).then(ok=>{",
  "   if(!el.isConnected)return;",
  "   if(role!=='staff'&&ok?.subscribed!==true)",
  "    throw Error('ยังไม่ยืนยันว่าอุปกรณ์สมัครรับ Push กับบัญชีนี้สำเร็จ');",
  "   if(ok===false){button.disabled=false;return}",
  "   mark(true);",
  "  }).catch(err=>{"
 ].join('\n');
 if(s.split(pending).length!==2){
  console.warn('RD_CARE_PORTAL_PUSH_CONFIRMATION_LAYOUT_VARIANT');
  return original;
 }
 s=s.replace(pending,guarded);
 s=s.replace(
  "   output.hidden=false;output.textContent=String(err?.message||'ไม่สามารถเปิดแจ้งเตือนได้');\n  });",
  "   output.hidden=false;output.textContent=String(err?.message||'ไม่สามารถเปิดแจ้งเตือนได้');\n  }).finally(()=>clearTimeout(timeout));"
 );
 // Wording is kept in the LIVE output; archived copy remains byte-identical.
 s=s.replaceAll('บน iPhone','บน iPad/iPhone').replaceAll('วิธีติดตั้งบน iPhone','วิธีติดตั้งบน iPad/iPhone');
 return s+'\n'+MARK+'\n';
}
module.exports={patch,MARK};
