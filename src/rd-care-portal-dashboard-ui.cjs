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

const MARK_V2='RD_CARE_PORTAL_DASHBOARD_V2';
function patchPortalDashboardV2(input){
 const original=String(input);
 if(original.includes(MARK_V2))return original;
 let src=patchPortalDashboard(original);
 if(!src.includes(MARK))return src;
 const replacements=[["  const topic=state.focus?.kind==='late'?'มาสาย':'หนีเรียน';","  const selectedRow=dayRows.find(row=>row.school_date===state.to);\n  const selectedPeriods=(r?.period||[]).filter(row=>row.school_date===state.to);\n  const allScores=r?.all_time_scores;\n  const portalTable=(rows,columns,formatStatus)=>r&&Array.isArray(rows)?table(rows,columns,formatStatus):'<p class=\"rd-portal-empty\" role=\"status\">ข้อมูลยังไม่พร้อม กรุณาเลือกช่วงวันที่อีกครั้ง</p>';\n  const topic=state.focus?.kind==='late'?'มาสาย':'หนีเรียน';"],["const metric=value=>r&&value!==undefined&&value!==null&&Number.isFinite(Number(value))?","const metric=value=>r&&value!==undefined&&value!==null&&value!==''&&Number.isFinite(Number(value))?"],["    ${dateFilterMarkup('home')}\n    ${!r&&state.studentId?","    ${dateFilterMarkup('home')}\n    <section class=\"rd-portal-card rd-portal-day-focus\" aria-label=\"สถานะการมาเรียนวันที่เลือก\">\n     <div class=\"rd-portal-section-heading\"><div><span class=\"rd-portal-kicker\">สถานะที่บันทึก</span>\n      <h2>${state.to===today()?'วันนี้':'วันที่ '+esc(portalDate(state.to))}</h2></div>\n      <span class=\"rd-portal-status rd-portal-status-${selectedRow?statusTone(selectedRow.status):'neutral'}\">${!r?'ข้อมูลไม่พร้อม':selectedRow?esc(statusLabel(selectedRow.status)):'ยังไม่มีบันทึก'}</span></div>\n     <p class=\"rd-portal-help\">${!r?'ไม่สามารถโหลดข้อมูลได้ กรุณาลองเลือกวันที่อีกครั้ง':selectedRow?'สถานะจากการเช็กชื่อรายวันของโรงเรียน':'ยังไม่มีการบันทึกเช็กชื่อรายวันของวันที่เลือก ไม่ได้หมายความว่านักเรียนขาดเรียน'}</p>\n     ${r&&selectedPeriods.length?'<p class=\"rd-portal-day-period\">มีบันทึกการเข้าเรียนรายคาบ '+selectedPeriods.length.toLocaleString('th-TH')+' รายการในวันที่เลือก</p>':''}\n     <button type=\"button\" class=\"rd-portal-outline rd-portal-action-small\" data-portal-open=\"attendance\">ดูรายละเอียดการมาเรียน</button>\n    </section>\n    ${!r&&state.studentId?"],["    <div class=\"rd-portal-quick-grid\">","    <section class=\"rd-portal-card rd-portal-lifetime\" aria-label=\"ผลรวมคะแนนจากรายการทั้งหมด\">\n     <div class=\"rd-portal-section-heading\"><div><span class=\"rd-portal-kicker\">ภาพรวมคะแนน</span><h2>ผลรวมจากรายการที่บันทึกทั้งหมด</h2></div><span aria-hidden=\"true\">⭐</span></div>\n     <div class=\"rd-portal-score-summary\">\n      <div><span>ความผิดคงเหลือ</span><strong>${metric(allScores?.behavior_remaining)}</strong></div>\n      <div><span>คะแนนความดี</span><strong>${metric(allScores?.good_total)}</strong></div>\n     </div>\n     <p class=\"rd-portal-help\">รวมรายการที่ยังไม่ยกเลิกทุกวันที่มีบันทึก ไม่ใช่เฉพาะช่วงวันที่เลือก • คะแนนความดีไม่ใช้หักคะแนนความผิด</p>\n     <button type=\"button\" class=\"rd-portal-text-action\" data-portal-open=\"behaviorHistory\">ดูประวัติคะแนนทั้งหมดตามช่วงวันที่ ›</button>\n    </section>\n    <div class=\"rd-portal-quick-grid\">\n     ${!guardian?'<button type=\"button\" class=\"rd-portal-quick\" data-portal-open=\"messages\"><span class=\"rd-portal-quick-icon\">✉</span><strong>ข้อความจากโรงเรียน</strong><small>'+ (state.messageUnread>0?'มี '+state.messageUnread+' ข้อความยังไม่อ่าน':'เปิดอ่านข้อความจากครูและฝ่ายกิจการ')+'</small></button>':''}"],["    ${r?.daily?.length?`<section class=\"rd-portal-card rd-portal-space-top\">","    ${!guardian&&selectedPeriods.length?'<section class=\"rd-portal-card rd-portal-space-top\"><div class=\"rd-portal-section-heading\"><div><span class=\"rd-portal-kicker\">รายคาบวันที่เลือก</span><h2>รายการบันทึกการเข้าเรียน</h2></div></div>'+table(selectedPeriods.slice(0,4),[['school_date','วันที่'],['period','คาบ'],['subject','วิชา'],['status','สถานะ']],x=>statusLabel(x.status))+'<button type=\"button\" class=\"rd-portal-outline\" data-portal-open=\"attendance\">ดูรายคาบทั้งหมด</button><p class=\"rd-portal-help\">แสดงบันทึกเช็กชื่อรายคาบ ไม่ใช่ตารางเรียนที่กำลังจะมาถึง</p></section>':''}\n    ${r?.daily?.length?`<section class=\"rd-portal-card rd-portal-space-top\">"],["     <div class=\"rd-portal-score-cards\">","     <section class=\"rd-portal-card rd-portal-lifetime\">\n      <div class=\"rd-portal-section-heading\"><div><span class=\"rd-portal-kicker\">ยอดจากบันทึกทั้งหมด</span><h2>ผลรวมทุกวันที่มีรายการ</h2></div></div>\n      <div class=\"rd-portal-score-summary\">\n       <div><span>ความผิดคงเหลือ</span><strong>${metric(allScores?.behavior_remaining)}</strong></div>\n       <div><span>คะแนนความดี</span><strong>${metric(allScores?.good_total)}</strong></div>\n      </div>\n      <p class=\"rd-portal-help\">ยอดนี้ไม่เปลี่ยนเมื่อเลือกช่วงวันที่ด้านบน และไม่นำคะแนนความดีไปหักความผิด</p>\n     </section>\n     <h2 class=\"rd-portal-period-title\">คะแนนเฉพาะช่วงวันที่เลือก</h2>\n     <div class=\"rd-portal-score-cards\">"],["<span>คะแนนความผิดสะสม</span>","<span>คะแนนความผิดในช่วงวันที่เลือก</span>"],["${table(r?.truancy,","${portalTable(r?.truancy,"],["${table(r?.late,","${portalTable(r?.late,"],["${table(r?.good,","${portalTable(r?.good,"],["${table((r?.behavior||[]).map(","${portalTable((r?.behavior||[]).map("],["<span class=\"rd-portal-count\">${r?.truancy?.length||0} รายการ</span>","<span class=\"rd-portal-count\">${r?Number(r.truancy?.length||0).toLocaleString('th-TH'):'—'} รายการ</span>"],["${state.truancy.length?state.truancy.map(e=>`<article class=\"rd-portal-notice\">","${!r?'<p class=\"rd-portal-empty\" role=\"status\">ข้อมูลแจ้งเตือนยังไม่พร้อม กรุณาลองอีกครั้ง</p>':state.truancy.length?state.truancy.map(e=>`<article class=\"rd-portal-notice\">"],["  state.records=null;\n  if(!studentId){","  state.records=null;state.truancy=[];\n  if(!studentId){"],["state.studentId=Number(e.target.value);loadRecords()","const id=Number(e.target.value);if(!state.children.some(x=>Number(x.id)===id))return;\n    state.studentId=id;state.focus=null;state.focusUnavailable=false;loadRecords()"],["     <p class=\"rd-portal-help\">ยอดคะแนนนี้เฉพาะช่วงวันที่เลือก เกณฑ์ปรับพฤติกรรมเป็นรายการต่างหากจากคะแนนความดี</p>","     <p class=\"rd-portal-help\">ตารางคะแนนในช่วงวันที่เลือกคำนวณจากรายการที่บันทึกในช่วงนั้น ไม่ใช่ยอดสะสมทั้งหมด</p>\n     ${r?.partial_history?'<p class=\"rd-portal-card rd-portal-important\" role=\"status\">รายละเอียดคะแนนที่แสดงได้สูงสุด 500 รายการในช่วงวันที่เลือก แต่ยอดรวมคำนวณจากทุกรายการ</p>':''}"],["  const dayRows=r?.daily||[];","  const hasDaily=Array.isArray(r?.daily);\n  const dayRows=hasDaily?r.daily:[];"],["<strong>${r?count(key):'–'}</strong>","<strong>${hasDaily?count(key):'—'}</strong>"],["${!r?'ข้อมูลไม่พร้อม':selectedRow?esc(statusLabel(selectedRow.status)):'ยังไม่มีบันทึก'}","${!hasDaily?'ข้อมูลไม่พร้อม':selectedRow?esc(statusLabel(selectedRow.status)):'ยังไม่มีบันทึก'}"],["${!r?'ไม่สามารถโหลดข้อมูลได้ กรุณาลองเลือกวันที่อีกครั้ง':selectedRow?","${!hasDaily?'ข้อมูลเช็กชื่อรายวันยังไม่พร้อม กรุณาลองอีกครั้ง':selectedRow?"],["<span class=\"rd-portal-count\">${r?Number(r.truancy?.length||0).toLocaleString('th-TH'):'—'} รายการ</span>","<span class=\"rd-portal-count\">${Array.isArray(r?.truancy)?r.truancy.length.toLocaleString('th-TH'):'—'} รายการ</span>"],["${r?dayRows.length.toLocaleString('th-TH'):'—'}","${hasDaily?dayRows.length.toLocaleString('th-TH'):'—'}"]];
 let staged=src;
 for(const [needle,replacement] of replacements){
  if(!staged.includes(needle)){
   console.warn('RD_CARE_PORTAL_V2_LAYOUT_VARIANT');
   return src; // atomic: leave the stable V1 dashboard unchanged
  }
  staged=staged.replace(needle,replacement);
 }
 return staged+'\n/* '+MARK_V2+' */\n';
}

const STYLE_V2="\n/* RD_CARE_PORTAL_STYLE_V2 — role-scoped, mobile-first, no login/staff overrides */\n.rd-portal-mobile{font-size:15px;line-height:1.65}\n.rd-portal-mobile .rd-portal-day-focus,.rd-portal-mobile .rd-portal-lifetime{display:grid;gap:10px}\n.rd-portal-mobile .rd-portal-day-focus{border-left:4px solid #159568}\n.rd-portal-mobile .rd-portal-day-focus .rd-portal-section-heading,\n.rd-portal-mobile .rd-portal-lifetime .rd-portal-section-heading{margin-bottom:0;align-items:start}\n.rd-portal-mobile .rd-portal-day-focus .rd-portal-status{font-size:12px;text-align:center;white-space:normal}\n.rd-portal-mobile .rd-portal-day-period{margin:0;color:var(--pm-ink);font-size:13px}\n.rd-portal-mobile .rd-portal-action-small{min-height:44px}\n.rd-portal-mobile .rd-portal-score-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}\n.rd-portal-mobile .rd-portal-score-summary>div{min-width:0;border:1px solid var(--pm-border);background:var(--pm-bg);border-radius:14px;padding:13px;display:grid;gap:4px}\n.rd-portal-mobile .rd-portal-score-summary span{font-size:13px;color:var(--pm-sub)}\n.rd-portal-mobile .rd-portal-score-summary strong{font-size:clamp(22px,5vw,29px);font-weight:850;color:var(--pm-ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}\n.rd-portal-mobile .rd-portal-period-title{font-size:17px;color:var(--pm-ink);margin:2px 0 -6px}\n.rd-portal-mobile .rd-portal-text-action{min-height:44px;text-align:left}\n.rd-portal-mobile .rd-portal-metrics strong{font-variant-numeric:tabular-nums}\n.rd-portal-mobile .rd-portal-date-modes{grid-template-columns:repeat(4,minmax(0,1fr))}\n.rd-portal-mobile .rd-portal-date-modes button{font-size:clamp(10px,2.6vw,13px)}\n.rd-portal-mobile .rd-portal-student-pick select{font-size:16px;min-height:48px}\n.rd-portal-mobile .rd-portal-quick{min-height:110px}\n.rd-portal-mobile .rd-portal-bottom-student{grid-template-columns:repeat(6,minmax(0,1fr))}\n.rd-portal-mobile .rd-portal-bottom-guardian{grid-template-columns:repeat(5,minmax(0,1fr))}\n.rd-portal-mobile .rd-portal-bottom button{min-width:0;min-height:68px;overflow-wrap:anywhere;line-height:1.3;font-size:12px}\n.rd-portal-mobile .rd-portal-record-field small{font-size:12px}\n.rd-portal-mobile[data-role=\"guardian\"] .rd-portal-bottom button,.rd-portal-mobile[data-role=\"student\"] .rd-portal-bottom button{font-size:12px;min-height:68px}\n.rd-portal-mobile .rd-portal-bottom .rd-portal-nav-icon{font-size:24px}\n.rd-portal-mobile [data-portal-panel][hidden]{display:none!important}\n@media(max-width:400px){\n .rd-portal-mobile .rd-portal-date-modes{grid-template-columns:repeat(2,minmax(0,1fr))}\n .rd-portal-mobile .rd-portal-date-modes button{font-size:12px;min-height:44px}\n .rd-portal-mobile .rd-portal-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}\n .rd-portal-mobile .rd-portal-quick-grid{gap:9px}\n .rd-portal-mobile .rd-portal-score-summary>div{padding:10px}\n .rd-portal-mobile .rd-portal-bottom{padding-left:3px;padding-right:3px}\n .rd-portal-mobile .rd-portal-bottom button{padding:5px 1px}\n .rd-portal-mobile .rd-portal-bottom .rd-portal-nav-icon{font-size:21px}\n}\n@media(min-width:760px){\n .rd-portal-mobile .rd-portal-quick-grid{grid-template-columns:repeat(3,minmax(0,1fr))}\n .rd-portal-mobile .rd-portal-metrics{gap:13px}\n}\n[data-theme=\"dark\"] .rd-portal-mobile .rd-portal-day-focus{border-left-color:#59dca0}\n[data-theme=\"dark\"] .rd-portal-mobile .rd-portal-score-summary>div{background:#223d2d}\n";

const QR_MOBILE_LAYOUT_V1=String.raw`
/* Confirmed QR must be unmistakable before any attendance write. */
.rd-portal-mobile .rd-portal-qr-verified{
 display:block;padding:13px 14px;border-radius:13px;
 background:#e1f7e8;border:1px solid #83caa3;
 color:#145e3b;font-size:clamp(14px,3.8vw,17px);
 font-weight:750;line-height:1.65;overflow-wrap:anywhere;
}
[data-theme="dark"] .rd-portal-mobile .rd-portal-qr-verified{
 background:#20513a;border-color:#489f73;color:#e6ffed;
}

/* RD_CARE_LATE_QR_MOBILE_LAYOUT_V1: keep student and guardian cards in viewport */
.rd-portal-mobile{max-width:100%;overflow-x:clip}
.rd-portal-mobile .rd-portal-bar{min-width:0;gap:10px}
.rd-portal-mobile .rd-portal-school{flex:1 1 auto;min-width:0}
.rd-portal-mobile .rd-portal-school div{min-width:0}
.rd-portal-mobile .rd-portal-school strong{white-space:normal;overflow-wrap:anywhere}
.rd-portal-mobile .rd-portal-role{flex:0 0 auto;max-width:42%}
.rd-portal-mobile .rd-portal-content,
.rd-portal-mobile .rd-portal-panel,
.rd-portal-mobile .rd-portal-card,
.rd-portal-mobile .rd-portal-qr-card,
.rd-portal-mobile .rd-portal-camera,
.rd-portal-mobile .rd-portal-qr-upload{min-width:0;max-width:100%}
.rd-portal-mobile .rd-portal-content{width:100%}
.rd-portal-mobile .rd-portal-qr-card form,
.rd-portal-mobile .rd-portal-qr-card .field{min-width:0}
.rd-portal-mobile .rd-portal-camera video,
.rd-portal-mobile .rd-portal-qr-upload input[type=file]{
 display:block;width:100%;max-width:100%;min-width:0;
}
.rd-portal-mobile .rd-portal-qr-upload,
.rd-portal-mobile .rd-portal-qr-card p,
.rd-portal-mobile .rd-portal-late-hint p{overflow-wrap:anywhere}
.rd-portal-mobile .rd-portal-bottom button{min-width:0;max-width:100%}
.rd-portal-mobile .rd-portal-bottom button>span:last-child{
 min-width:0;max-width:100%;overflow-wrap:anywhere;
 white-space:normal;word-break:break-word;text-align:center;
}
@media(max-width:400px){
 .rd-portal-mobile .rd-portal-bar{padding-inline:10px}
 .rd-portal-mobile .rd-portal-bottom button{font-size:10px!important}
 .rd-portal-mobile .rd-portal-bottom .rd-portal-nav-icon{font-size:21px}
}
`;

const SEMESTER_VIEW_STYLE_V1=String.raw`
/* Student semester selector and one clean set of score tiles on mobile. */
.rd-portal-mobile .rd-portal-semester-selector{min-width:0}
.rd-portal-mobile .rd-portal-semester-selector select{
 display:block;width:100%;max-width:100%;min-height:48px;
 padding:10px 12px;border:1px solid var(--pm-border);
 border-radius:12px;font-size:16px;background:var(--pm-bg);color:var(--pm-ink)
}
.rd-portal-mobile .rd-portal-semester-selector .rd-portal-help{overflow-wrap:anywhere}
.rd-portal-mobile [data-portal-panel="home"] .rd-portal-score-summary{
 grid-template-columns:repeat(2,minmax(0,1fr))
}
@media(max-width:360px){
 .rd-portal-mobile [data-portal-panel="home"] .rd-portal-score-summary{
  grid-template-columns:repeat(2,minmax(0,1fr));gap:7px
 }
}
`;

const ALLTIME_FILTER_STYLE_V1=String.raw`
/* Keep the all-time choice usable on small student screens. */
.rd-portal-mobile .rd-portal-date-selector[data-portal-date-selector="home"] .rd-portal-date-modes{
 grid-template-columns:repeat(5,minmax(0,1fr));
}
.rd-portal-mobile .rd-portal-day-focus[hidden]{display:none!important}
@media(max-width:520px){
 .rd-portal-mobile .rd-portal-date-selector[data-portal-date-selector="home"] .rd-portal-date-modes{
  grid-template-columns:repeat(2,minmax(0,1fr));
 }
}
`;

function patchPortalMobileCss(input){
 const src=String(input);
 if(src.includes('RD_CARE_LATE_QR_MOBILE_LAYOUT_V1'))return src;
 if(!src.includes('.rd-portal-bottom-student')&&!src.includes('.rd-portal-bottom{')){
  console.warn('RD_CARE_PORTAL_CSS_LAYOUT_VARIANT');
  return src;
 }
 return src+'\n'+STYLE_V2+'\n'+QR_MOBILE_LAYOUT_V1+'\n'+ALLTIME_FILTER_STYLE_V1+'\n'+SEMESTER_VIEW_STYLE_V1+'\n';
}

module.exports={patchPortalDashboard:patchPortalDashboardV2,patchPortalMobileCss};
