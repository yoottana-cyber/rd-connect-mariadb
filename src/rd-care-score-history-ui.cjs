'use strict';
// Live-only score-history presentation guard; the server remains authoritative.
// The archived portal/teacher UI source files are not edited.
const MARK='RD_CARE_SCORE_HISTORY_INTEGRITY_V1';
function patchPopup(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 const remain='  const remaining=Number(scores.behavior_remaining)||0;';
 const metrics='   <div class="row rd-score-popup-metrics">';
 if(source.split(remain).length!==2||source.split(metrics).length!==2||
    !source.includes("const {student,mode,scores,items,hasMore}=state;")){
  console.warn('RD_SCORE_HISTORY_INTEGRITY_LAYOUT_VARIANT');
  return source;
 }
 const safe=[
  "  const remaining=scores.score_integrity_issue||scores.behavior_remaining==null||",
  "   scores.behavior_remaining===''||!Number.isFinite(Number(scores.behavior_remaining))?",
  "   '—':Number(scores.behavior_remaining);"
 ].join('\n');
 const caution=[
  "   \${scores.score_integrity_issue?",
  "    '<p class=\"warn\" role=\"alert\">พบยอดคะแนนผิดปกติ เช่น ปรับพฤติกรรมมากกว่าคะแนนความผิด หรือมีผลรวมที่ไม่ถูกต้อง ระบบไม่ยืนยันยอดความผิดคงเหลือ กรุณาตรวจสอบประวัติกับฝ่ายกิจการนักเรียนก่อนยกเลิกหรือปรับคะแนน</p>':''}",
  "   \${scores.history_details_partial?",
  "    '<p class=\"muted\" role=\"status\">ข้อมูลรายละเอียดบางส่วนโหลดจากประวัติพื้นฐาน วันของบางรายการอาจเป็นวันที่บันทึกเข้าระบบ ไม่ใช่วันที่เกิดเหตุการณ์</p>':''}"
 ].join('\n');
 return source.replace(remain,safe).replace(metrics,caution+'\n'+metrics)+
  '\n/* '+MARK+' */\n';
}
module.exports={patchPopup,MARK};
