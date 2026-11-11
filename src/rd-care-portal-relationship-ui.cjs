'use strict';
// Live-only patch: immutable RAR admin screen is unchanged.
const MARK='RD_CARE_PORTAL_RELATIONSHIP_GUARD_V1';
const CHANGES=[
  [
    "   if(!confirm('ตรวจสอบความสัมพันธ์เรียบร้อย และยืนยันให้ผู้ปกครองดูข้อมูลนักเรียนคนนี้?'))return;",
    "   const guardianId=Number(f.get('guardian_account_id'));\n   const studentId=Number(f.get('student_id'));\n   const guardian=guardians.find(x=>Number(x.id)===guardianId);\n   const student=students.find(x=>Number(x.id)===studentId);\n   if(!guardian||!student||Number(guardian.active)!==1||!student.active){\n    toast('รายการผู้ปกครองหรือนักเรียนเปลี่ยนไป กรุณาโหลดรายการล่าสุดก่อนผูกบัญชี');\n    return;\n   }\n   if(!confirm('ยืนยันการเชื่อมความสัมพันธ์ตามข้อมูลที่ตรวจสอบแล้ว?'+\n    '\\nผู้ปกครอง: '+guardian.display_name+' ('+guardian.username+')'+\n    '\\nนักเรียน: '+student.full_name+' ('+student.student_no+')'+\n    '\\nห้อง: '+(rooms.find(x=>x.id===roomId)?.label||'ไม่ระบุ')+\n    '\\nเมื่อยืนยัน ผู้ปกครองจะดูข้อมูลนักเรียนคนนี้ได้'))return;"
  ],
  [
    "${esc(l.guardian_username||'')}</div></td><td>",
    "${esc(l.guardian_username||'')}</div>${l.guardian_active===0?'<div class=\"warn\">บัญชีผู้ปกครองถูกระงับ</div>':''}</td><td>"
  ],
  [
    "${esc(l.student_no)} • ${esc(l.classroom_label||'')}</span>",
    "${esc(l.student_no)} • ${esc(l.classroom_label||'ไม่มีห้องปัจจุบัน')}</span>${l.student_active===0?'<span class=\"warn\"> • ทะเบียนนักเรียนไม่ใช้งาน</span>':''}"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([old])=>source.split(old).length!==2)){
  console.warn('RD_CARE_PORTAL_RELATIONSHIP_UI_LAYOUT_VARIANT');
  return source;
 }
 let out=source;
 for(const [old,replacement] of CHANGES)out=out.replace(old,replacement);
 return out+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
