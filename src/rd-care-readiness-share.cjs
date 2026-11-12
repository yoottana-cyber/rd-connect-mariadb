'use strict';
// Share an aggregate, redacted Admin readiness summary: never student rows,
// room labels, usernames, internal row IDs, free text or database errors.
function format(report){
 if(!report||typeof report!=='object'||!Array.isArray(report.checks))
  throw Error('invalid_readiness_report');
 const count=n=>Number.isSafeInteger(Number(n))&&Number(n)>=0?Number(n):0;
 const status=x=>['PASS','WARN','FAIL','UNKNOWN'].includes(x)?x:'UNKNOWN';
 const summary=report.check_summary||{};
 const lines=[
  'RD Care โรงเรียนรัษฎา — ผลตรวจระบบ (ข้อมูลสรุป)',
  'ตรวจเมื่อ: '+(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(String(report.checked_at||''))?
   String(report.checked_at).slice(0,19):'ไม่ทราบเวลา'),
  'สถานะ: '+(['REQUIRES_INVESTIGATION','WARNINGS_PRESENT','REQUIRES_REAL_USER_ACCEPTANCE'].includes(report.readiness)?
   report.readiness:'UNKNOWN'),
  'PASS '+count(summary.PASS)+' / WARN '+count(summary.WARN)+
   ' / FAIL '+count(summary.FAIL)+' / UNKNOWN '+count(summary.UNKNOWN),
  'รายงานนี้ไม่ใช่การยืนยันว่าเซิร์ฟเวอร์ใช้งานครบหรือได้รับ Push จริง',
  ''
 ];
 for(const check of report.checks.slice(0,40)){
  const id=String(check?.id||'');
  if(!/^[A-Z0-9_]{2,55}$/.test(id))continue;
  const fields=Object.entries(check?.detail||{})
   .filter(([key,value])=>/^[a-z][a-z0-9_]{0,50}$/.test(key)&&
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)
   .slice(0,20)
   .map(([key,value])=>key+'='+value);
  const reason=String(check?.detail?.reason||'');
  const safeReason=/^(?:required_table_unavailable|read_only_query_failed|checksum_not_recorded|settings_table_unavailable)$/.test(reason)?
   ' reason='+reason:'';
  lines.push(id+' ['+status(check.status)+']'+(fields.length?' '+fields.join(' '):'')+safeReason);
 }
 lines.push('ไม่มีชื่อ เลขประจำตัวนักเรียน รหัสอ้างอิงรายบุคคล หรือคำอธิบายอิสระในข้อความนี้');
 return lines.join('\n');
}
module.exports={format};
