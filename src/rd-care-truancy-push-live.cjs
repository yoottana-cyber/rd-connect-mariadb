'use strict';
// LIVE-only Service Worker adapter. The archived RAR remains unchanged.
// Grouped adviser Push carries a non-identifying count and outbox id only.
const MARK='RD_CARE_ADVISOR_TRUANCY_BATCH_PUSH_V1';
const PRIORITY_MARK='RD_CARE_ADVISOR_TRUANCY_PRIORITY_V2';
function patch(source){
 let s=String(source);
 if(s.includes(PRIORITY_MARK))return s;
 const replace=(before,after)=>{
  if(s.split(before).length!==2){
   console.warn('RD_CARE_TRUANCY_WORKER_LAYOUT_VARIANT');return false;
  }
  s=s.replace(before,after);return true;
 };
 if(!s.includes(MARK)){
  if(!replace(" const test=metadata?.kind==='push_test';",
   " const test=metadata?.kind==='push_test';\n"+
   " const advisorBatch=metadata?.kind==='school_notice'&&metadata?.event_key==='truancy'&&\n"+
   "  ['teacher','affairs','admin'].includes(metadata.audience)&&\n"+
   "  Number.isSafeInteger(metadata.batch_count)&&metadata.batch_count>=1&&metadata.batch_count<=120&&\n"+
   "  Number.isSafeInteger(metadata.notice_id)&&metadata.notice_id>0;"))return source;
  if(!replace(" const link=scoreNotice?",
   " const link=advisorBatch?'./?tab=advisorCenter':scoreNotice?"))return source;
  if(!replace(" const title=dailyReminder?",
   " const title=advisorBatch?'RD Care • แจ้งหนีเรียนในห้องที่ปรึกษา':dailyReminder?"))return source;
  if(!replace(" const body=dailyReminder?",
   " const body=advisorBatch?'นักเรียนหนีเรียน '+metadata.batch_count+' คน • แตะเพื่อดูรายชื่อในศูนย์ครูที่ปรึกษา':dailyReminder?"))return source;
  if(!replace("  tag:dailyReminder?",
   "  tag:advisorBatch?'rd-care-advisor-truancy-batch-'+metadata.notice_id:\n      dailyReminder?"))return source;
 }
 // Strong presentation emphasis; iOS may ignore requireInteraction or vibrate.
 if(!replace("const title=advisorBatch?'RD Care • แจ้งหนีเรียนในห้องที่ปรึกษา'",
  "const title=advisorBatch?'🔴 สำคัญ • แจ้งนักเรียนหนีเรียน'"))return source;
 if(!replace("const body=advisorBatch?'นักเรียนหนีเรียน '+metadata.batch_count+' คน • แตะเพื่อดูรายชื่อในศูนย์ครูที่ปรึกษา'",
  "const body=advisorBatch?'มีนักเรียนถูกบันทึกว่าหนีเรียน '+metadata.batch_count+' คน • กรุณาตรวจสอบในศูนย์ครูที่ปรึกษาโดยเร็ว'"))return source;
 if(!replace("renotify:false,requireInteraction:urgent,",
  "renotify:false,requireInteraction:urgent||advisorBatch,"))return source;
 if(!replace("...(urgent?{vibrate:[180,100,180]}:{}),",
  "...((urgent||advisorBatch)?{vibrate:[180,100,180]}:{}),"))return source;
 return s+'\n/* '+MARK+' */\n/* '+PRIORITY_MARK+' */\n';
}
module.exports={patch,MARK,PRIORITY_MARK};
