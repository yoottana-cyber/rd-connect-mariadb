'use strict';
// Final portal presentation adapter. Keep the historical detail picker (max 90 days)
// and lifetime summary independent; no unbounded rows or cross-student data.
const MARK='RD_CARE_STUDENT_ALLTIME_HOME_V1';
function patch(source){
 const original=String(source);
 if(original.includes(MARK))return original;
 let s=original;
 function one(a,b){
  if(s.split(a).length!==2)throw Error('student_alltime_layout_variant: '+a.slice(0,65));
  s=s.replace(a,b);
 }
 try{
  one(' const pushParams=new URLSearchParams(location.search);',
   " state.summaryMode='all';state.allTime=null;\n const pushParams=new URLSearchParams(location.search);");
  one("state.role=role;state.scoreScope='term';state.termScoreInfo=null;",
   "state.role=role;state.scoreScope='term';state.termScoreInfo=null;state.summaryMode='all';state.allTime=null;");
  one('state.records=null;state.truancy=[];',
   'state.records=null;state.truancy=[];state.allTime=null;');
  one('const [records,notices,inbox,accountNotices,accountPrefs,termScores]=await Promise.all([',
   'const [records,notices,inbox,accountNotices,accountPrefs,termScores,overview]=await Promise.all([');
  one("state.scoreScope==='term'?call('/api/portal/term-scores?student_id='+encodeURIComponent(studentId)).catch(()=>({available:false,reason:'semester_load_failed'})):Promise.resolve(null)",
   "state.scoreScope==='term'?call('/api/portal/term-scores?student_id='+encodeURIComponent(studentId)).catch(()=>({available:false,reason:'semester_load_failed'})):Promise.resolve(null),\n    state.account?.role==='student'?call('/api/portal/all-time?student_id='+encodeURIComponent(studentId)).catch(()=>({unavailable:true})):Promise.resolve(null)");
  one('   state.termScoreInfo=termScores;',
   "   state.allTime=overview&&!overview.unavailable?overview:null;\n   state.termScoreInfo=termScores;");
  one('  const r=state.records;',
   "  const r=state.records;\n  const allTimeHome=!guardian&&state.summaryMode==='all';\n  const lifetime=state.allTime;\n  const allMetric=value=>lifetime&&value!==null&&value!==undefined&&Number.isFinite(Number(value))?Number(value).toLocaleString('th-TH'):'—';");
  one('  const label=state.from===state.to?',
   "  const summaryAll=scope==='home'&&state.account?.role==='student'&&state.summaryMode==='all';\n  const label=summaryAll?'ข้อมูลสะสมทุกวันที่มีบันทึก':state.from===state.to?");
  one('  const current=state.filterMode||portalPeriodMode(state.from,state.to,today());',
   "  const current=summaryAll?'all':state.filterMode||portalPeriodMode(state.from,state.to,today());");
  one("${[['today','วันนี้'],['last30','30 วันล่าสุด']",
   "${[...(scope==='home'&&state.account?.role==='student'?[['all','ทั้งหมด']]:[]),['today','วันนี้'],['last30','30 วันล่าสุด']");
  one("if(apply)apply.hidden=mode==='today';","if(apply)apply.hidden=mode==='today'||mode==='all';");
  one("const mode=button.dataset.portalDateMode;\n    if(mode==='last30'){",
   "const mode=button.dataset.portalDateMode;\n     if(mode==='all'){\n      if(state.account?.role!=='student'||wrapper.dataset.portalDateSelector!=='home')return;\n      state.summaryMode='all';if(!state.allTime)loadRecords();else renderDashboard();return;\n     }\n     if(mode==='last30'){\n      if(state.account?.role==='student')state.summaryMode='selected';");
  one("if(mode==='today'){\n     const next=checkedPortalPeriod",
   "if(mode==='today'){\n      if(state.account?.role==='student')state.summaryMode='selected';\n      const next=checkedPortalPeriod");
  one("     const next=checkedPortalPeriod(state.filterMode,values,today());",
   "     const next=checkedPortalPeriod(state.filterMode,values,today());\n      if(state.account?.role==='student')state.summaryMode='selected';");
  one('  setMode(state.filterMode);',
   "   setMode(state.view==='home'&&state.account?.role==='student'&&state.summaryMode==='all'?'all':state.filterMode);");
  one('<h2>${state.from===state.to?\'สรุปวันที่เลือก\':\'สรุปช่วงวันที่เลือก\'}</h2>',
   "<h2>${allTimeHome?'สรุปการมาเรียนสะสมทุกวัน':state.from===state.to?'สรุปวันที่เลือก':'สรุปช่วงวันที่เลือก'}</h2>");
  one("<strong>${hasDaily?count(key):'—'}</strong>",
   "<strong>${allTimeHome?allMetric(lifetime?.daily?.[key]):hasDaily?count(key):'—'}</strong>");
  one("นับเฉพาะวันที่มีข้อมูลเช็กชื่อในช่วงที่เลือก (${hasDaily?dayRows.length.toLocaleString('th-TH'):'—'} รายการ)",
   "${allTimeHome?'นับเฉพาะวันที่มีบันทึกเช็กชื่อสะสม':'นับเฉพาะวันที่มีข้อมูลเช็กชื่อในช่วงที่เลือก'} (${allTimeHome?allMetric(lifetime?.daily?.total):hasDaily?dayRows.length.toLocaleString('th-TH'):'—'} รายการ)");
  one('<section class="rd-portal-card rd-portal-day-focus" aria-label="สถานะการมาเรียนวันที่เลือก">',
   '<section class="rd-portal-card rd-portal-day-focus" aria-label="สถานะการมาเรียนวันที่เลือก" ${allTimeHome?\'hidden\':\'\'}>');
  one("${r?.daily?.length?`<section class=\"rd-portal-card rd-portal-space-top\">",
   "${!allTimeHome&&r?.daily?.length?`<section class=\"rd-portal-card rd-portal-space-top\">");
  const lifetimeBlock=[
   '    ${allTimeHome?`<section class="rd-portal-card rd-portal-lifetime" aria-label="ประวัติการเรียนสะสม">',
   '     <div class="rd-portal-section-heading"><div><span class="rd-portal-kicker">จากทุกวันที่มีบันทึก</span><h2>ประวัตินักเรียนสะสม</h2></div></div>',
   '     <div class="rd-portal-score-summary">',
   '      <div><span>บันทึกเช็กชื่อรายคาบ</span><strong>${allMetric(lifetime?.period_records)}</strong></div>',
   '      <div><span>เหตุการณ์หนีเรียน</span><strong>${allMetric(lifetime?.incidents?.truancy)}</strong></div>',
   '      <div><span>เหตุการณ์พฤติกรรม</span><strong>${allMetric(lifetime?.incidents?.total)}</strong></div>',
   '      <div><span>รายการตักเตือน (0 คะแนน)</span><strong>${allMetric(lifetime?.incidents?.warnings)}</strong></div>',
   '     </div>',
   '     <p class="rd-portal-help">นับรายการที่บันทึกจริงเท่านั้น ไม่รวมเหตุการณ์ที่ยกเลิก • รายละเอียดรายวันและคะแนนตามช่วงเวลายังดูได้จากตัวกรอง</p>',
   '     <button type="button" class="rd-portal-outline" data-portal-open="attendance">ดูประวัติการมาเรียนรายวันและรายคาบ</button>',
   '    </section>`: \x27\x27}',
   '    <div class="rd-portal-quick-grid">'
  ].join('\n').replace("\\x27\\x27","''");
  one('    <div class="rd-portal-quick-grid">',lifetimeBlock);
  return s+'\n/* '+MARK+' */\n';
 }catch(error){console.warn('RD_CARE_STUDENT_ALLTIME_LAYOUT_VARIANT',error.message);return original}
}
module.exports={patch,MARK};
