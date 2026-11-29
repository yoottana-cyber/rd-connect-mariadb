'use strict';
// LIVE worker overlay: route anonymous grouped adviser Push to the
// authenticated truancy report, preserving every family/other notice target.
const MARK='RD_CARE_TRUANCY_REPORT_CLICK_V1';
function patch(source){
 let s=String(source);
 if(s.includes(MARK))return s;
 const substitutions=[
  ["const link=advisorBatch?'./?tab=advisorCenter':scoreNotice?",
   "const link=advisorBatch?'./?login=staff&tab=truancyReport':scoreNotice?"],
  ["  const safeStaff=safeDaily||tab==='notifications'||",
   "  const safeStaff=safeDaily||tab==='notifications'||\n"+
   "   (tab==='truancyReport'&&q.get('login')==='staff'&&!kind&&!id)||"],
  ["const body=advisorBatch?'มีนักเรียนถูกบันทึกว่าหนีเรียน '+metadata.batch_count+' คน • กรุณาตรวจสอบในศูนย์ครูที่ปรึกษาโดยเร็ว'",
   "const body=advisorBatch?'มีนักเรียนถูกบันทึกว่าหนีเรียน '+metadata.batch_count+' คน • แตะเพื่อเปิดรายงานนักเรียนหนีเรียน'"]
 ];
 if(substitutions.some(([a])=>s.split(a).length!==2)){
  console.warn('RD_CARE_TRUANCY_REPORT_CLICK_LAYOUT_VARIANT');
  return source;
 }
 for(const [a,b] of substitutions)s=s.replace(a,b);
 return s+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
