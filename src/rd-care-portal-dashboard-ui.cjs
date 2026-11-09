'use strict';
// Presentation-only RD Care portal upgrade. No new API, SQL or role grants.
// Original legacy-original-web/portal-ui.js remains unchanged.
const MARK='RD_CARE_PORTAL_DASHBOARD_V1';
function patchPortalDashboard(input){
 let src=String(input);
 if(src.includes(MARK))return src;
 const required=[
  ' function renderDashboard(){',
  "${dateFilterMarkup('home')}",
  'const guardian=state.account.role===\'guardian\';',
  'const r=state.records;',
  '<strong>${Number(r?.good_total)||0}</strong>'
 ];
 if(!required.every(s=>src.includes(s))){
  console.warn('RD_CARE_PORTAL_DASHBOARD_LAYOUT_VARIANT');
  return src;
 }
 // Mark unavailable counts distinctly from a genuine API-supplied zero.
 src=src.replace(
  "const count=status=>dayRows.filter(x=>x.status===status).length;",
  "const count=status=>dayRows.filter(x=>x.status===status).length;\n  const metric=value=>r&&value!==undefined&&value!==null&&Number.isFinite(Number(value))?Number(value).toLocaleString('th-TH'):'—';"
 );
 src=src.replace(
  "${dateFilterMarkup('home')}\n    ${state.children.length?",
  "${state.children.length?"
 );
 const insertAfter="<section class=\"rd-portal-card\"><p class=\"rd-portal-empty\">ยังไม่มีนักเรียนที่บัญชีนี้ได้รับสิทธิ์ กรุณาติดต่อผู้ดูแลระบบของโรงเรียน</p></section>'}";
 if(!src.includes(insertAfter))return input;
 src=src.replace(insertAfter,insertAfter+"\n    ${dateFilterMarkup('home')}\n    ${!r&&state.studentId?'<p class=\"rd-portal-card rd-portal-important\" role=\"status\">ยังโหลดข้อมูลไม่สำเร็จ ตัวเลขที่แสดงเป็นขีดไม่ใช่ศูนย์ กรุณาลองเลือกช่วงวันที่ใหม่</p>':''}");
 for(const key of ['behavior_deducted','behavior_adjusted','behavior_remaining','good_total']){
  const needle="<strong>${Number(r?."+key+")||0}</strong>";
  if(!src.includes(needle))return input;
  src=src.replace(needle,"<strong>${metric(r?."+key+")}</strong>");
 }
 src=src.replace(
  '<p class="rd-portal-count-note">นับเฉพาะวันที่มีข้อมูลเช็กชื่อในช่วงที่เลือก (${dayRows.length} รายการ)</p>',
  '<p class="rd-portal-count-note">นับเฉพาะวันที่มีข้อมูลเช็กชื่อในช่วงที่เลือก (${r?dayRows.length.toLocaleString(\'th-TH\'):\'—\'} รายการ) • วันที่ไม่มีบันทึกไม่ถือว่ามาเรียนหรือขาดเรียน</p>'
 );
 src=src.replaceAll('RD CONNECT • RATSADA SCHOOL','RD CARE • RATSADA SCHOOL')
  .replaceAll('<h1>RD CONNECT</h1>','<h1>RD Care</h1>')
  .replaceAll('<strong>RD CONNECT</strong>','<strong>RD Care</strong>')
  .replaceAll('ยินดีต้อนรับสู่ RD CONNECT','ยินดีต้อนรับสู่ RD Care');
 return src+'\n/* '+MARK+' */\n';
}
module.exports={patchPortalDashboard};
