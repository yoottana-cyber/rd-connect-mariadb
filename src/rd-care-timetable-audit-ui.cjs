'use strict';
const MARK='RD_CARE_COMPLETE_TIMETABLE_AUDIT_V1';
const CHANGES=[
  ["<small>รายการตารางสอนทั้งหมด</small>","<small>รายการตารางสอนที่แสดง</small>"],
  [
    "data.items.filter(x=>Number(x.active)===1).length",
    "Number(data.active_count??data.items.filter(x=>Number(x.active)===1).length)"
  ],
  [
    "${data.truncated?'<p class=\"warn\">แสดงรายการสูงสุด 3,000 รายการ กรุณาตรวจส่วนเกินผ่านรายงานเพิ่มเติม</p>':''}",
    "${data.truncated?'<p class=\"warn\">แสดงรายการสูงสุด 3,000 รายการ แต่การตรวจคาบซ้อนครอบคลุมรายการที่เปิดใช้งานทั้งหมดภายในขีดจำกัดที่กำหนด</p>':''}\n      ${Number(data.unshown_conflict_count||0)>0?'<p class=\"warn\">มีคาบซ้อน '+esc(data.unshown_conflict_count)+' คู่ที่เกี่ยวข้องกับรายการนอกส่วนที่แสดง โปรดเปิดตารางสอนของครูที่เกี่ยวข้องเพื่อตรวจสอบเพิ่มเติม</p>':''}"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([from])=>source.split(from).length!==2)){
  console.warn('RD_CARE_TIMETABLE_AUDIT_LAYOUT_VARIANT');
  return source;
 }
 let out=source;
 for(const [from,to] of CHANGES)out=out.replace(from,to);
 return out+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
