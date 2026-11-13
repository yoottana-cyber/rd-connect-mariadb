'use strict';
// The QR duty delete action must be independent of the attendance
// correction form; leave archived UI unmodified.
const marker='/* RD_LATE_QR_DIRECT_DELETE_V2 */';
function patch(source){
 let src=String(source);
 if(src.includes(marker))return src;
 const oldConfirm="if(!confirm('ต้องการลบรายการมาสายของ '+item.full_name+'? ระบบจะคืนค่าเช็กชื่อรายวันเดิมหากไม่มีครูแก้ไขใหม่ และบันทึกประวัติการลบ'))return;";
 const newConfirm="if(!confirm('ยืนยันลบรายการมาสายของ '+item.full_name+'? ระบบจะยกเลิกรายการ QR และเปลี่ยนสถานะ “สาย” ที่ QR บันทึกเป็น “ยังไม่เช็กชื่อ” เพื่อให้ครูตรวจสอบและบันทึกใหม่'))return;";
 const oldToast="toast(result.restoredDaily?'ลบรายการแล้ว และคืนสถานะเช็กชื่อเดิม':'ลบรายการแล้ว (เช็กชื่อรายวันมีการแก้ไขใหม่ หรือไม่มีรายการที่ต้องคืนค่า)');";
 const newToast="toast('ลบรายการ QR แล้ว สถานะรายวันเป็นยังไม่เช็กชื่อ กรุณาให้ครูตรวจสอบ');";
 const oldRequest="api('/api/late/qr/auto-'+id+'/delete',{method:'POST',body:{}})";
 if(!src.includes(oldConfirm)||!src.includes(oldToast)||
    !src.includes(oldRequest)||!src.includes('data-qr-delete=')||
    !src.includes('>🗑️ ลบรายการมาสาย</button>')){
  throw Error('RD_LATE_QR_DIRECT_DELETE_SOURCE_MISMATCH');
 }
 src=src.replace(oldConfirm,newConfirm).replace(oldToast,newToast);
 if(src.includes('data-qr-correct-status')||
    src.includes('กรุณาเลือกสถานะเช็กชื่อที่ถูกต้องและเหตุผลก่อนแก้ไข'))
  throw Error('RD_LATE_QR_CORRECTION_STILL_ATTACHED');
 return src+'\n'+marker+'\n';
}
module.exports={patch};
