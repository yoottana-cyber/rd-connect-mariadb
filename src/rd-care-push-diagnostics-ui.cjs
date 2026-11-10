'use strict';
// Presentation only: distinguish provider acceptance on one device from
// acceptance for all. Never imply that the handset displayed a notification.
const MARK='RD_CARE_PUSH_DEVICE_RESULTS_V1';
function patch(source){
 const text=String(source);
 if(text.includes(MARK))return text;
 const anchor="   last?.receiptState==='accepted'?'ผู้ให้บริการรับคำขอ Push แล้ว (ยังไม่ยืนยันว่ามือถือแสดง)':";
 const status='<p class="muted">สถานะคิวแจ้งเตือนล่าสุด: ${esc(lastMessage)}</p>';
 if(text.split(anchor).length!==2||text.split(status).length!==2||
  !text.includes('const last=diagnostics?.recent;')){
  console.warn('RD_CARE_PUSH_DIAGNOSTICS_LAYOUT_VARIANT');
  return text;
 }
 const extra=[
  "   last?.receiptState==='pending'?'ยังมีผลตอบรับจากผู้ให้บริการที่ไม่แน่นอน ห้ามสรุปว่าส่งครบทุกอุปกรณ์':",
  "   last?.receiptState==='partial'?'ผู้ให้บริการรับคำขอเพียงบางอุปกรณ์ อีกบางอุปกรณ์ไม่สำเร็จ':",
  "   last?.receiptState==='invalid'?'อุปกรณ์ที่สมัครรับในงานล่าสุดหมดอายุ กรุณาตรวจสอบการสมัครใหม่':",
  "   last?.receiptState==='failed'?'ผู้ให้บริการไม่รับคำขอ Push ของงานล่าสุด':"
 ].join('\n');
 const counts="    ${last?.receiptCounts?'<p class=\"muted\">ผลผู้ให้บริการรายอุปกรณ์: รับคำขอ '+Math.max(0,Number(last.receiptCounts.accepted)||0)+' · ไม่สำเร็จ '+Math.max(0,Number(last.receiptCounts.failed)||0)+' · อุปกรณ์หมดอายุ '+Math.max(0,Number(last.receiptCounts.invalid)||0)+' · ยังไม่แน่ชัด '+(Math.max(0,Number(last.receiptCounts.pending)||0)+Math.max(0,Number(last.receiptCounts.retry)||0))+' (ไม่ใช่หลักฐานว่าแจ้งเตือนแสดงบนมือถือ)</p>':''}";
 return text.replace(anchor,extra+'\n'+anchor).replace(status,status+'\n'+counts)+
  '\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
