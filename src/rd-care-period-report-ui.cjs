'use strict';
// Period attendance schema stores present, absent, leave; late is daily only.
// The original report column must not display an invented per-period zero.
const MARK='RD_CARE_PERIOD_REPORT_LATE_NOT_TRACKED_V1';
function patch(source){
 let text=String(source);
 if(text.includes(MARK))return text;
 const rules=[
  ['<th>หนีเรียน</th><th>สาย</th><th>ลา</th>',
   '<th>หนีเรียน</th><th>สายรายคาบ*</th><th>ลา</th>'],
  ['<td>${number(x.late)}</td><td>${number(x.leave)}</td>',
   '<td title="ยังไม่มีการบันทึกสถานะมาสายแยกรายคาบ">—</td><td>${number(x.leave)}</td>'],
  ['ไม่ถือว่ารายการที่ยังไม่ได้เช็กเป็นนักเรียนขาดเรียน',
   'ไม่ถือว่ารายการที่ยังไม่ได้เช็กเป็นนักเรียนขาดเรียน • *สถานะมาสายเก็บในรายวัน ไม่ใช่รายคาบ'],
  ['เฉพาะรายการไม่เข้าคาบ มาสาย และลาในช่วงที่เลือก',
   'เฉพาะรายการไม่เข้าคาบและลาในช่วงที่เลือก (รวมหนีเรียนที่ตรวจยืนยันแล้ว)'],
  ['ไม่มีรายการไม่เข้าคาบ มาสาย หรือลา ในช่วงวันที่นี้',
   'ไม่มีรายการไม่เข้าคาบหรือลาในช่วงวันที่นี้']
 ];
 for(const [before,after] of rules){
  if(text.split(before).length!==2){
   console.warn('RD_CARE_PERIOD_REPORT_UI_LAYOUT_VARIANT',before.slice(0,40));
   return String(source);
  }
  text=text.replace(before,after);
 }
 return text+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
