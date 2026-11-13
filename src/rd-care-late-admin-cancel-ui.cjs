'use strict';
// Apply after the existing QR correction adapter; original archived UI remains unchanged.
const marker='/* RD_LATE_QR_ADMIN_CANCEL_V1 */';
function patch(source){
 let text=String(source);
 if(text.includes(marker))return text;
 const focus='$'+'{Number(state.focus.id)}',row='$'+'{Number(item.auto_id)}';
 const correction='$'+'{lateCorrectionFields()}';
 const form='<div class="stack" data-qr-correction>'+correction;
 const focusButton='data-qr-delete="'+focus+'">แก้ไขรายการมาสาย</button>';
 const rowButton='data-qr-delete="'+row+'">แก้ไขรายการมาสาย</button></div>';
 const listener="  document.querySelectorAll('[data-qr-delete]').forEach(button=>button.addEventListener('click',()=>safeRun(async()=>{";
 if(text.split(form).length!==3||!text.includes(focusButton)||
    !text.includes(rowButton)||!text.includes(listener)){
  console.warn('RD_LATE_QR_ADMIN_CANCEL_LAYOUT_VARIANT');return text;
 }
 text=text.replaceAll(form,
  '<div class="stack" data-qr-correction><details class="rd-late-correction"><summary>แก้ไขสถานะเช็กชื่อแทน</summary>'+correction);
 text=text.replace(focusButton,
  'data-qr-delete="'+focus+'">บันทึกแก้ไขสถานะ</button></details>'+
  '<button class="button secondary" type="button" data-qr-cancel="'+focus+'">🗑️ ลบรายการมาสายนี้</button>');
 text=text.replace(rowButton,
  'data-qr-delete="'+row+'">บันทึกแก้ไขสถานะ</button></div></details>'+
  '<div class="row"><button class="button secondary" type="button" data-qr-cancel="'+row+'">🗑️ ลบรายการมาสาย</button></div>');
 const cancelListener=[
 "  document.querySelectorAll('[data-qr-cancel]').forEach(button=>button.addEventListener('click',()=>safeRun(async()=>{",
 "   const id=Number(button.dataset.qrCancel);",
 "   const item=state.queue.find(x=>Number(x.auto_id)===id);",
 "   if(!item||!item.can_delete)return;",
 "   if(!confirm('ยืนยันลบรายการมาสายของ '+item.full_name+'? สถานะ “สาย” ที่ QR บันทึกจะถูกยกเลิก และวันดังกล่าวจะเป็น “ยังไม่เช็กชื่อ” จนกว่าครูจะบันทึกใหม่'))return;",
 "   button.disabled=true;",
 "   try{",
 "    await api('/api/late/qr/auto-'+id+'/cancel',{method:'POST',body:{}});",
 "    toast('ลบรายการ QR แล้ว สถานะรายวันกลับเป็นยังไม่เช็กชื่อ กรุณาให้ครูตรวจสอบ');",
 "    if(state.focus&&Number(state.focus.id)===id)state.focus=null;",
 "    await poll(true);",
 "   }finally{if(button.isConnected)button.disabled=false}",
 "  })));"
 ].join('\n')+'\n';
 text=text.replace(listener,cancelListener+listener);
 return text+'\n'+marker+'\n';
}
module.exports={patch};
