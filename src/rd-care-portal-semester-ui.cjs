'use strict';
// Replace the STUDENT home panel only. Guardian and other student tabs stay intact.
const MARK='RD_CARE_SEMESTER_STUDENT_HOME_V1';
const HOME=`
 function studentSemesterHome(){
  const data=state.semesterSummary;
  const fmt=value=>value===undefined||value===null||!Number.isFinite(Number(value))?'—':Number(value).toLocaleString('th-TH');
  const value=(object,key)=>data?.available&&object?fmt(object[key]):'—';
  const student=state.children.find(x=>Number(x.id)===Number(state.studentId));
  const options=data?.options||[{value:'current',label:'ภาคเรียนปัจจุบัน'},{value:'all',label:'ทุกภาคเรียน'}];
  const selected=state.semesterScope;
  const displayLabel=data?.period?
   'ภาคเรียนที่ '+data.period.semester+' / '+data.period.academic_year:
   selected==='all'?'ทุกภาคเรียน':'ภาคเรียนปัจจุบัน';
  const range=data?.period?
   'ตั้งแต่ '+portalDate(data.period.start)+' ถึง '+portalDate(data.period.effective_end):
   selected==='all'?'ตั้งแต่เริ่มมีบันทึกในระบบถึงปัจจุบัน':'ตั้งแต่วันเปิดภาคเรียนถึงปัจจุบัน';
  const stat=(label,number)=>'<div><span>'+label+'</span><strong>'+number+'</strong></div>';
  return \`<section class="rd-portal-panel" data-portal-panel="home">
    <section class="rd-portal-card rd-portal-student-pick">
     <div class="rd-portal-section-heading"><div><span class="rd-portal-kicker">ข้อมูลนักเรียน</span><h2>\${student?esc(student.full_name):'ยังไม่มีข้อมูลนักเรียนที่เชื่อมบัญชี'}</h2></div></div>
     \${student?'<p class="rd-portal-help">ชั้น '+esc(student.classroom_label)+' • เลขประจำตัว '+esc(student.student_no)+'</p>':''}
    </section>
    <section class="rd-portal-card rd-portal-semester-selector">
     <div class="rd-portal-section-heading"><div><span class="rd-portal-kicker">เลือกข้อมูลที่ต้องการดู</span><h2>\${esc(displayLabel)}</h2></div></div>
     <label for="rdStudentSemesterSelect" class="rd-portal-label">ภาคเรียน</label>
     <select id="rdStudentSemesterSelect" data-portal-semester-scope aria-label="เลือกภาคเรียน">
      \${options.map(item=>'<option value="'+esc(item.value)+'" '+(selected===item.value?'selected':'')+'>'+esc(item.label||('ภาคเรียนที่ '+item.semester+' / '+item.academic_year))+'</option>').join('')}
     </select>
     <p class="rd-portal-help">\${esc(data?.available?range:'ยังไม่สามารถสรุปช่วงภาคเรียนนี้ได้')}</p>
     \${!data?.available?'<p class="rd-portal-important" role="status">'+esc(data?.reason==='semester_dates_not_configured'?'ยังไม่ได้ตั้งวันเปิด–ปิดภาคเรียนปัจจุบัน':data?.reason==='semester_not_current'?'วันที่ปัจจุบันอยู่นอกช่วงภาคเรียนที่ตั้งค่า':'ไม่สามารถโหลดสรุปของภาคเรียนนี้ได้ กรุณาลองอีกครั้ง')+'</p>':''}
     \${data?.available&&options.length<=2?'<p class="rd-portal-help">ยังไม่มีช่วงวันที่ของภาคเรียนย้อนหลังที่บันทึกไว้ Admin สามารถเพิ่มได้ในเมนูตั้งค่าโรงเรียน</p>':''}
    </section>
    <section class="rd-portal-card" aria-label="สรุปการมาเรียนของภาคเรียน">
     <div class="rd-portal-section-heading"><h2>การมาเรียนรายวัน</h2><button type="button" class="rd-portal-text-action" data-portal-open="attendance">ดูประวัติ</button></div>
     <div class="rd-portal-metrics">
      \${[['present','มา','✓'],['late','สาย','◷'],['leave','ลา','⌁'],['absent','ขาด','!']].map(([code,label,sign])=>'<div class="rd-portal-metric rd-portal-metric-'+code+'"><span class="rd-portal-metric-symbol">'+sign+'</span><strong>'+value(data?.daily,code)+'</strong><span>'+label+'</span></div>').join('')}
     </div>
     <p class="rd-portal-count-note">มีบันทึกเช็กชื่อรายวัน \${value(data?.daily,'total')} วัน • ไม่มีบันทึกไม่ถือว่าขาดเรียน</p>
    </section>
    <section class="rd-portal-card" aria-label="สรุปรายคาบและพฤติกรรม">
     <div class="rd-portal-section-heading"><h2>การเรียนรายคาบและพฤติกรรม</h2></div>
     <div class="rd-portal-score-summary">
      \${stat('บันทึกเช็กชื่อรายคาบ',value(data,'period_records'))}
      \${stat('เหตุการณ์หนีเรียน',value(data?.incidents,'truancy'))}
      \${stat('เหตุการณ์ความผิด',value(data?.incidents,'total'))}
      \${stat('การตักเตือน (ไม่หักคะแนน)',value(data?.incidents,'warnings'))}
     </div>
    </section>
    <section class="rd-portal-card" aria-label="สรุปคะแนนของภาคเรียน">
     <div class="rd-portal-section-heading"><h2>คะแนนพฤติกรรมและความดี</h2><button type="button" class="rd-portal-text-action" data-portal-open="behaviorHistory">ดูประวัติคะแนน</button></div>
     <div class="rd-portal-score-summary">
      \${stat('คะแนนความผิด',value(data?.scores,'behavior_deducted'))}
      \${stat('ปรับพฤติกรรมแล้ว',value(data?.scores,'behavior_adjusted'))}
      \${stat('ความผิดคงเหลือ',value(data?.scores,'behavior_remaining'))}
      \${stat('คะแนนความดี',value(data?.scores,'good_total'))}
     </div>
     <p class="rd-portal-help">คะแนนความดีแยกจากคะแนนความผิด ไม่หักล้างกัน • ไม่รวมรายการที่ยกเลิก</p>
    </section>
    <div class="rd-portal-quick-grid">
     <button type="button" class="rd-portal-quick" data-portal-open="attendance"><span class="rd-portal-quick-icon">▦</span><strong>ประวัติการมาเรียน</strong><small>รายวันและรายคาบ</small></button>
     <button type="button" class="rd-portal-quick" data-portal-open="behaviorHistory"><span class="rd-portal-quick-icon">⭐</span><strong>คะแนน</strong><small>ความผิดและความดี</small></button>
     <button type="button" class="rd-portal-quick" data-portal-open="late"><span class="rd-portal-quick-icon">◷</span><strong>ลงชื่อมาสาย</strong><small>สแกน QR</small></button>
     <button type="button" class="rd-portal-quick" data-portal-open="messages"><span class="rd-portal-quick-icon">✉</span><strong>ข้อความจากโรงเรียน</strong><small>\${state.messageUnread>0?'ยังไม่อ่าน '+state.messageUnread+' ข้อความ':'เปิดอ่านข้อความ'}</small></button>
    </div>
    <div class="rd-portal-card rd-portal-release-action">
     <div><strong>การอัปเดตแอปนักเรียน</strong>
      <p class="rd-portal-help">ตรวจสอบหน้าเว็บเวอร์ชันใหม่ โดยไม่ออกจากระบบหรือลบการตั้งค่าการแจ้งเตือน</p></div>
     <button type="button" class="rd-portal-outline" data-portal-student-update>ตรวจสอบอัปเดต</button>
    </div>
    <p class="rd-portal-help" data-rd-student-home-release="semester-20261113-v3">หน้าหลักรูปแบบภาคเรียน • รุ่น 2026.11.13</p>
   </section>\`;
 }
`;
function patch(input){
 const original=String(input);
 if(original.includes(MARK))return original;
 let s=original;
 function one(from,to){
  if(s.split(from).length!==2)throw Error('semester_home_layout_variant: '+from.slice(0,75));
  s=s.replace(from,to);
 }
 try{
  one(" const pushParams=new URLSearchParams(location.search);",
   " state.semesterScope='current';state.semesterSummary=null;\n const pushParams=new URLSearchParams(location.search);");
  one("state.role=role;state.scoreScope='term';state.termScoreInfo=null;",
   "state.role=role;state.scoreScope='term';state.termScoreInfo=null;state.semesterScope='current';state.semesterSummary=null;");
  one("const [records,notices,inbox,accountNotices,accountPrefs,termScores]=await Promise.all([",
   "const [records,notices,inbox,accountNotices,accountPrefs,termScores,semesterSummary]=await Promise.all([");
  one("state.scoreScope==='term'?call('/api/portal/term-scores?student_id='+encodeURIComponent(studentId)).catch(()=>({available:false,reason:'semester_load_failed'})):Promise.resolve(null)",
   "state.scoreScope==='term'?call('/api/portal/term-scores?student_id='+encodeURIComponent(studentId)).catch(()=>({available:false,reason:'semester_load_failed'})):Promise.resolve(null),\n    state.account?.role==='student'?call('/api/portal/semester-summary?student_id='+encodeURIComponent(studentId)+'&scope='+encodeURIComponent(state.semesterScope)).catch(()=>({available:false,reason:'summary_load_failed',options:[{value:'current',label:'ภาคเรียนปัจจุบัน'},{value:'all',label:'ทุกภาคเรียน'}]})):Promise.resolve(null)");
  one("   state.termScoreInfo=termScores;",
   "   state.semesterSummary=semesterSummary;\n   state.termScoreInfo=termScores;");
  one(' function renderDashboard(){',HOME+'\n function renderDashboard(){');
  const from='<section class="rd-portal-panel" data-portal-panel="home">';
  const to='<section class="rd-portal-panel" data-portal-panel="attendance">';
  const renderStart=s.indexOf(' function renderDashboard(){');
  const start=s.indexOf(from,renderStart),end=s.indexOf(to,start+from.length);
  if(start<0||end<=start||s.indexOf(from,start+from.length)>=0)
   throw Error('semester_home_panel_variant');
  // Keep the guardian's existing panel untouched. Render one clean student panel.
  s=s.slice(0,start)+'\${guardian?\`'+s.slice(start,end)+'\`:studentSemesterHome()}'+s.slice(end);
  one("  bindDateFilters();\n  root.querySelector('[data-portal-export-scores]')",
   "  bindDateFilters();\n  root.querySelector('[data-portal-semester-scope]')?.addEventListener('change',event=>{\n   const selected=event.target.value;\n   if(selected===state.semesterScope||!state.semesterSummary?.options?.some(x=>x.value===selected))return;\n   state.semesterScope=selected;state.semesterSummary=null;loadRecords();\n  });\n  root.querySelector('[data-portal-export-scores]')");
  // Manual recovery is always available on the student's redesigned home,
  // even when their original installation missed the worker update event.
  one("  bindDateFilters();",
   "  bindDateFilters();\\n  root.querySelector('[data-portal-student-update]')?.addEventListener('click',async event=>{\\n   const button=event.currentTarget;button.disabled=true;\\n   try{\\n    const response=await fetch(new URL('api/ui-build',document.baseURI).href,{cache:'no-store',credentials:'same-origin'});\\n    if(!response.ok)throw Error('เซิร์ฟเวอร์ยังไม่มี API ตรวจสอบเวอร์ชันใหม่');\\n    const build=await response.json();\\n    if(build.student_dashboard!=='semester')throw Error('เซิร์ฟเวอร์ยังไม่ได้ติดตั้งแดชบอร์ดใหม่');\\n    const running=document.querySelector('meta[name=\\\"rd-connect-release\\\"]')?.content||'';\\n    if(build.version===running){message('แอปนักเรียนเป็นเวอร์ชันล่าสุดแล้ว');return}\\n    if(!window.confirm('พบเวอร์ชันใหม่ของแอปนักเรียน บันทึกข้อมูลที่กำลังกรอกก่อนโหลดหน้าใหม่ ยืนยันอัปเดตหรือไม่?'))return;\\n    try{const sw=await navigator.serviceWorker?.getRegistration?.();await sw?.update?.()}catch{}\\n    const target=new URL(location.href);target.searchParams.set('rd_ui_refresh',String(build.version).slice(0,20));\\n    location.replace(target.href);\\n   }catch(error){message('ตรวจอัปเดตไม่ได้: '+String(error.message||error),true)}\\n   finally{if(button.isConnected)button.disabled=false}\\n  });");
  return s+'\n/* '+MARK+' */\n';
 }catch(error){console.warn('RD_CARE_SEMESTER_HOME_LAYOUT_VARIANT',error.message);return original}
}
module.exports={patch,MARK};
