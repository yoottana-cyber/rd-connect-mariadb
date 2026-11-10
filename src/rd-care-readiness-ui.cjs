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
 "    'พบรายการที่ต้องตรวจสอบเพิ่มเติม ไม่ควรสรุปว่าพร้อมใช้งานทั้งหมด':",
 "    'ตรวจฐานข้อมูลเบื้องต้นแล้ว ยังต้องตรวจรับด้วยบัญชีและอุปกรณ์จริง';",
 "   for(const c of report.checks||[]){",
 "    const line=document.createElement('p');",
 "    const name=titles[c.id]||'รายการตรวจสอบ';",
 "    const details=Object.entries(c.detail||{}).filter(([,v])=>typeof v==='number').",
 "     map(([k,v])=>k+': '+Number(v).toLocaleString('th-TH')).join(' · ');",
 "    const roles=c.id==='ACTIVE_ACCOUNT_ROLES'?c.detail?.roles:null;",
 "    const roleLabels={admin:'Admin',teacher:'ครู',affairs:'ฝ่ายกิจการ',student:'นักเรียน',guardian:'ผู้ปกครอง'};",
 "    const roleInfo=roles?Object.entries(roles).filter(([r,v])=>Object.hasOwn(roleLabels,r)&&Number.isSafeInteger(Number(v))).",
 "     map(([r,v])=>roleLabels[r]+': '+Number(v).toLocaleString('th-TH')).join(' · '):'';",
 "    const summary=[details,roleInfo].filter(Boolean).join(' · ');",
 "    line.textContent=(c.status==='PASS'?'✓ ':c.status==='WARN'?'! ':c.status==='FAIL'?'✕ ':'? ')+",
 "     name+' — '+c.status+(summary?' ('+summary+')':'');",
 "    target.append(line);",
 "   }",
 "   const note=document.createElement('p');",
 "   note.textContent='ผลนี้ไม่ใช่การรับรองว่าเมนูทุกบทบาทหรือมือถือได้รับ Push จริง';",
 "   target.append(note);",
 "  }catch{if(target.isConnected)target.textContent='ตรวจไม่สำเร็จ กรุณาลองใหม่ หรือให้ Admin ตรวจ API และฐานข้อมูล';}",
 "  finally{if(button.isConnected)button.disabled=false;}",
 " }));",
 " $('#refreshDashboard')?.addEventListener"
 ].join('\n');
 return original.replace(anchor,panel+'\n'+anchor)
  .replace(handler,listener)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
