'use strict';
// Admin-only, on-demand report card in the served RD Care dashboard.
// The server independently checks the current role and never writes SQL.
const MARK='RD_CARE_ADMIN_READINESS_PANEL_V1';
function patch(source){
 const original=String(source);
 if(original.includes(MARK))return original;
 const anchor='  ${advisory}\n  <section class="rd-care-dash-section" aria-labelledby="rdCareAttendanceTitle">';
 const handler=" bindFilters(loadDashboard);\n $('#refreshDashboard')?.addEventListener";
 if(!original.includes('RD_CARE_DASHBOARD_V1')||
    original.split(anchor).length!==2||original.split(handler).length!==2){
  console.warn('RD_CARE_READINESS_DASHBOARD_VARIANT');
  return original;
 }
 const panel='  ${admin?\'<section class="rd-care-dash-section" aria-labelledby="rdCareReadinessTitle"><div class="card"><h3 id="rdCareReadinessTitle">🩺 ตรวจสุขภาพระบบ RD Care</h3><p>สำหรับผู้ดูแลระบบเท่านั้น • อ่านข้อมูลแบบสรุป ไม่แก้ฐานข้อมูล • กดเมื่อต้องการตรวจ</p><button type="button" class="button secondary" id="rdCareReadinessRun">ตรวจสถานะระบบ</button><div id="rdCareReadinessResult" role="status" aria-live="polite"></div></div></section>\':\'\'}';
 const listener=[
 " bindFilters(loadDashboard);",
 " $('#rdCareReadinessRun')?.addEventListener('click',()=>safeRun(async()=>{",
 "  const button=$('#rdCareReadinessRun'),target=$('#rdCareReadinessResult');",
 "  if(!button||!target)return;",
 "  button.disabled=true;target.textContent='กำลังตรวจสุขภาพระบบ...';",
 "  try{",
 "   const report=await api('/api/admin/rd-care/readiness');",
 "   if(!target.isConnected||state.tab!=='dashboard')return;",
 "   const titles={REQUIRED_TABLES:'ตารางหลัก',SCHEMA_CHECKSUM:'รหัสโครงสร้างฐานข้อมูล',",
 "    ACTIVE_ADMIN:'บัญชีผู้ดูแล',ACTIVE_ROSTER:'ทะเบียนนักเรียนและห้องเรียน',",
 "    ACCOUNT_LINK_ROLES:'ความถูกต้องของบัญชีที่เชื่อม',QR_LATE_DAILY_STATUS:'QR มาสายกับเช็กชื่อรายวัน',",
 "    ACTIVE_ACCOUNT_ROLES:'จำนวนบัญชีตามบทบาท',ADVISOR_ACCESS_LINKS:'สิทธิ์ครูที่ปรึกษา',",
 "    ACTIVE_ENROLLMENT_CONSISTENCY:'ประวัติสังกัดห้องเรียน',PORTAL_LINK_COVERAGE:'การเชื่อมนักเรียนและผู้ปกครอง',",
 "    SCORE_ADJUSTMENT_BALANCE:'ยอดปรับพฤติกรรม',PUSH_CONFIGURATION:'การตั้งค่าตัวส่ง Push',",
 "    PUSH_OUTBOX:'คิว Push'};",
 "   target.textContent=report.readiness==='REQUIRES_INVESTIGATION'?",
 "    'พบข้อผิดพลาดหรือรายการที่ยังตรวจไม่ได้ กรุณาตรวจสอบก่อนรับรองระบบ':",
 "    report.readiness==='WARNINGS_PRESENT'?'ไม่พบข้อผิดพลาดที่ยืนยันได้ แต่มีรายการควรตรวจเพิ่มเติม':",
 "    'การตรวจข้อมูลเบื้องต้นผ่าน ยังต้องตรวจรับด้วยบัญชีและอุปกรณ์จริง';",
 "   const summary=report.check_summary||{};",
 "   const totals=document.createElement('p');",
 "   totals.textContent='ผลตรวจ '+Number(report.checks?.length||0)+' หมวด • ผ่าน '+Number(summary.PASS||0)+",
 "    ' • ควรตรวจ '+Number(summary.WARN||0)+' • พบปัญหา '+Number(summary.FAIL||0)+",
 "    ' • ยังตรวจไม่ได้ '+Number(summary.UNKNOWN||0);",
 "   target.append(totals);",
 "   const ranks={FAIL:0,UNKNOWN:1,WARN:2,PASS:3};",
 "   const ordered=[...(report.checks||[])].sort((a,b)=>(ranks[a.status]??4)-(ranks[b.status]??4));",
 "   for(const c of ordered){",
 "    const line=document.createElement('p');",
 "    const name=titles[c.id]||'รายการตรวจสอบ';",
 "    const metricLabels={students:'นักเรียน',classrooms:'ห้องเรียน',records:'รายการ',count:'บัญชี',",
 "     invalid_accounts:'ครูที่ปรึกษาที่ใช้ไม่ได้',rooms_without_active_advisors:'ห้องที่ไม่มีครูที่ปรึกษา',",
 "     students_with_conflict:'นักเรียนข้อมูลไม่ตรง',student_links:'บัญชีนักเรียนที่เชื่อม',",
 "     guardian_covered_students:'นักเรียนที่มีผู้ปกครองเชื่อม',",
 "     students_without_student_account:'นักเรียนที่ยังไม่มีบัญชี',",
 "     students_without_linked_guardian:'นักเรียนที่ยังไม่มีผู้ปกครองเชื่อม',",
 "     active_students:'นักเรียนที่ใช้งาน',mismatched_links:'การเชื่อมผิดบทบาท'};",
 "    const details=Object.entries(c.detail||{}).filter(([,v])=>typeof v==='number').",
 "     map(([k,v])=>(metricLabels[k]||k)+': '+Number(v).toLocaleString('th-TH')).join(' · ');",
 "    const roles=c.id==='ACTIVE_ACCOUNT_ROLES'?c.detail?.roles:null;",
 "    const roleLabels={admin:'Admin',teacher:'ครู',affairs:'ฝ่ายกิจการ',student:'นักเรียน',guardian:'ผู้ปกครอง'};",
 "    const roleInfo=roles?Object.entries(roles).filter(([r,v])=>Object.hasOwn(roleLabels,r)&&Number.isSafeInteger(Number(v))).",
 "     map(([r,v])=>roleLabels[r]+': '+Number(v).toLocaleString('th-TH')).join(' · '):'';",
 "    const missing=Array.isArray(c.detail?.missing)&&c.detail.missing.length?",
 "     'ตารางที่ขาด: '+c.detail.missing.join(', '):'';",
 "    const reasonLabels={checksum_not_recorded:'ยังไม่มีรหัสโครงสร้างฐานข้อมูลที่บันทึกไว้',",
 "     read_only_query_failed:'อ่านข้อมูลเพื่อตรวจสอบไม่ได้',settings_table_unavailable:'ตารางตั้งค่าไม่พร้อม'};",
 "    const reason=c.status==='UNKNOWN'?(reasonLabels[c.detail?.reason]||'ยังยืนยันไม่ได้'):'';",
 "    const summary=[details,roleInfo,missing,reason].filter(Boolean).join(' · ');",
 "    line.textContent=(c.status==='PASS'?'✓ ':c.status==='WARN'?'! ':c.status==='FAIL'?'✕ ':'? ')+",
 "     name+' — '+c.status+(summary?' ('+summary+')':'');",
 "    target.append(line);",
 "   }",
 "   const note=document.createElement('p');",
 "   note.textContent='ผลนี้ไม่ใช่การรับรองว่าเมนูทุกบทบาทหรือมือถือได้รับ Push จริง';",
 "   target.append(note);",
 "  }catch(error){",
 "   if(!target.isConnected)return;",
 "   const status=Number(error?.httpStatus||0);",
 "   const help=status===404?",
 "    'ไม่พบ API ตรวจสุขภาพบนเซิร์ฟเวอร์ ตรวจว่าอัปโหลด src/server.cjs และ src/rd-care-readiness-live.cjs เวอร์ชันล่าสุด แล้ว Restart Node.js':",
 "    status===401?'เซสชันหมดอายุ กรุณาเข้าสู่ระบบ Admin ใหม่':",
 "    status===403?'บัญชีนี้ไม่มีสิทธิ์ Admin หรือการเข้าถึงถูกปฏิเสธ':",
 "    status===502||status===503||status===504?'เว็บเซิร์ฟเวอร์เชื่อมต่อ Node.js ไม่สำเร็จ กรุณาตรวจสถานะ Node.js และ Proxy':",
 "    status>=500?'เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์ กรุณาตรวจ Node.js Error Log และไฟล์ที่ติดตั้ง':",
 "    status>=400?'API ปฏิเสธคำขอ กรุณาตรวจเส้นทางและสิทธิ์':",
 "    'ไม่สามารถติดต่อ API ได้ หรือคำขอใช้เวลานานเกินกำหนด กรุณาตรวจเครือข่ายและ Node.js';",
 "   target.textContent='ตรวจสถานะระบบไม่สำเร็จ'+(status?' (HTTP '+status+')':'')+' — '+help;",
 "  }",
 "  finally{if(button.isConnected)button.disabled=false;}",
 " }));",
 " $('#refreshDashboard')?.addEventListener"
 ].join('\n');
 return original.replace(anchor,panel+'\n'+anchor)
  .replace(handler,listener)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
