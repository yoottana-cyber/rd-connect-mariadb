'use strict';
// LIVE-only Service Worker copy; archived RAR stays unchanged.
// A classroom batch only contains a count and opaque outbox id.
const MARK='RD_CARE_ADVISOR_TRUANCY_BATCH_PUSH_V1';
function patch(source){
 let s=String(source);
 if(s.includes(MARK))return s;
 const replace=(before,after)=>{
  if(s.split(before).length!==2){console.warn('RD_CARE_TRUANCY_WORKER_LAYOUT_VARIANT');return false}
  s=s.replace(before,after);return true;
 };
 if(!replace(" const test=metadata?.kind==='push_test';",
  " const test=metadata?.kind==='push_test';\n"+
  " const advisorBatch=metadata?.kind==='school_notice'&&metadata?.event_key==='truancy'&&\n"+
  "  ['teacher','affairs','admin'].includes(metadata.audience)&&\n"+
  "  Number.isSafeInteger(metadata.batch_count)&&metadata.batch_count>=1&&metadata.batch_count<=120&&\n"+
  "  Number.isSafeInteger(metadata.notice_id)&&metadata.notice_id>0;"))return source;
 if(!replace(" const link=scoreNotice?", " const link=advisorBatch?'./?tab=advisorCenter':scoreNotice?"))return source;
 if(!replace(" const title=dailyReminder?", " const title=advisorBatch?'RD Care • แจ้งหนีเรียนในห้องที่ปรึกษา':dailyReminder?"))return source;
 if(!replace(" const body=dailyReminder?",
  " const body=advisorBatch?'นักเรียนหนีเรียน '+metadata.batch_count+' คน • แตะเพื่อดูรายชื่อในศูนย์ครูที่ปรึกษา':dailyReminder?"))return source;
 if(!replace("  tag:dailyReminder?",
  "  tag:advisorBatch?'rd-care-advisor-truancy-batch-'+metadata.notice_id:\n      dailyReminder?"))return source;
 return s+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
