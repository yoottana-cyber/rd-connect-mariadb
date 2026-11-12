'use strict';
const MARK='RD_CARE_PORTAL_BULK_STATUS_UI_V1';
const CHANGES=[
  [
    "  if(seq!==loadId||!result)return;",
    "  if(seq!==loadId||!result)return;\n  bulkSelected.clear();bulkPreview=null;"
  ],
  [
    " function render(notice){",
    " const bulkSelected=new Map();\n let bulkPreview=null,bulkSending=false;\n function bulkToolbar(){\n  if(mode==='links')return '';\n  const selected=[...bulkSelected.values()];\n  const count=selected.length;\n  const canSuspend=count>0&&selected.every(a=>Number(a.active)===1);\n  const canActivate=count>0&&selected.every(a=>Number(a.active)===0);\n  const panel=bulkPreview?\n   '<section class=\"card stack\" id=\"portalBulkReview\" aria-live=\"polite\">'+\n   '<h4>ตรวจสอบก่อน'+(bulkPreview.action==='activate'?'เปิดใช้':'ระงับ')+\n   'บัญชี '+bulkPreview.count+' รายการ</h4>'+\n   '<p class=\"warn\">รายการนี้ใช้ได้ 5 นาที หากบัญชีใดเปลี่ยนข้อมูลระหว่างตรวจสอบ จะยกเลิกทั้งชุดโดยไม่เปลี่ยนบางบัญชี</p>'+\n   '<div class=\"table-wrap\"><table class=\"table\"><thead><tr><th>Username</th><th>ชื่อ</th><th>สถานะปัจจุบัน</th></tr></thead><tbody>'+\n   bulkPreview.items.map(a=>'<tr><td>'+esc(a.username)+'</td><td>'+esc(a.display_name)+\n    '</td><td>'+(a.active?'ใช้งาน':'ระงับ')+'</td></tr>').join('')+\n   '</tbody></table></div>'+\n   '<label for=\"portalBulkConfirmation\">พิมพ์ <strong>'+esc(bulkPreview.confirmation)+\n   '</strong> เพื่อยืนยันการเปลี่ยนสิทธิ์และยกเลิกเซสชันของบัญชีที่เลือก</label>'+\n   '<input id=\"portalBulkConfirmation\" autocomplete=\"off\" maxlength=\"40\" placeholder=\"'+\n   esc(bulkPreview.confirmation)+'\">'+\n   '<div class=\"row\"><button type=\"button\" id=\"portalBulkCommit\" class=\"button danger\">ยืนยันบันทึก '+bulkPreview.count+\n   ' บัญชี</button><button type=\"button\" id=\"portalBulkCancel\" class=\"button ghost\">ยกเลิก</button></div></section>':'';\n  return '<section class=\"card stack\" aria-label=\"จัดการสถานะบัญชีที่เลือก\">'+\n   '<strong>เลือกแล้ว '+count+' / 50 บัญชี</strong>'+\n   '<p class=\"muted\">เลือกบัญชีทีละรายการจากหน้าที่แสดงเท่านั้น ไม่เลือกทุกบัญชีโดยอัตโนมัติ และไม่ใช้กับรายการความสัมพันธ์</p>'+\n   '<div class=\"row\"><button type=\"button\" class=\"button secondary\" id=\"portalBulkPreviewSuspend\" '+\n   (canSuspend?'':'disabled')+'>ตรวจสอบการระงับที่เลือก</button>'+\n   '<button type=\"button\" class=\"button secondary\" id=\"portalBulkPreviewActivate\" '+\n   (canActivate?'':'disabled')+'>ตรวจสอบการเปิดใช้ที่เลือก</button></div>'+\n   (count&&!canSuspend&&!canActivate?'<p class=\"warn\">กรุณาเลือกบัญชีที่มีสถานะเดียวกันในแต่ละชุด</p>':'')+\n   panel+'</section>';\n }\n async function previewBulk(action){\n  if(bulkSending||mode==='links'||!bulkSelected.size)return;\n  const selected=[...bulkSelected.values()];\n  if(selected.length>50||selected.some(a=>Number(a.active)!==(action==='suspend'?1:0))){\n   toast('กรุณาเลือกเฉพาะบัญชีที่มีสถานะตรงกับการดำเนินการ',true);return;\n  }\n  const role=mode,seq=loadId,ids=selected.map(a=>String(a.id)).sort();\n  bulkSending=true;\n  try{\n   const preview=await api('/api/admin/portal/accounts/bulk-status/preview',{\n    method:'POST',body:{role,action,ids}});\n   const stillSelected=[...bulkSelected.keys()].map(String).sort();\n   if(seq!==loadId||mode!==role||ids.join(',')!==stillSelected.join(','))return;\n   if(preview.read_only!==true||preview.role!==role||preview.action!==action||\n      preview.count!==selected.length||preview.items.length!==selected.length)\n    throw Error('portal_bulk_invalid_preview');\n   bulkPreview=preview;render();\n  }finally{bulkSending=false}\n }\n async function commitBulk(){\n  if(bulkSending||!bulkPreview)return;\n  const data=bulkPreview,phrase=String($('#portalBulkConfirmation')?.value||'');\n  if(phrase!==data.confirmation){\n   toast('คำยืนยันไม่ตรงกับจำนวนและการดำเนินการที่เลือก',true);return;\n  }\n  bulkSending=true;\n  try{\n   const saved=await api('/api/admin/portal/accounts/bulk-status/commit',{\n    method:'POST',body:{role:data.role,action:data.action,items:data.items,\n     expires_at:data.expires_at,preview_token:data.preview_token,confirmation:phrase}});\n   if(saved.ok!==true||saved.changed!==data.count)\n    throw Error('portal_bulk_result_unknown');\n   toast('ดำเนินการสำเร็จ '+saved.changed+' บัญชี');\n  }catch(error){\n   toast('ไม่สามารถยืนยันผลทั้งชุด กรุณาดูสถานะล่าสุดก่อนดำเนินการอีกครั้ง',true);\n  }finally{\n   bulkPreview=null;bulkSelected.clear();bulkSending=false;\n   await load();\n  }\n }\n\n function render(notice){"
  ],
  [
    "   ${mode!=='links'?`<div class=\"table-wrap\"><table class=\"table\"><thead>",
    "   ${mode!=='links'?`${bulkToolbar()}<div class=\"table-wrap\"><table class=\"table\"><thead>"
  ],
  [
    "<tbody>${accounts.map(a=>`<tr><td><strong>${esc(a.username)}</strong>",
    "<tbody>${accounts.map(a=>`<tr><td><input type=\"checkbox\" data-portal-bulk-id=\"${a.id}\" aria-label=\"เลือกบัญชี ${esc(a.username)}\" ${bulkSelected.has(Number(a.id))?'checked':''}> <strong>${esc(a.username)}</strong>"
  ],
  [
    "  document.querySelectorAll('[data-portal-section]').forEach(el=>el.addEventListener('click',()=>{",
    "  document.querySelectorAll('[data-portal-bulk-id]').forEach(el=>el.addEventListener('change',()=>{\n   if(mode==='links')return;\n   const id=Number(el.dataset.portalBulkId),account=accounts.find(a=>Number(a.id)===id);\n   if(!account)return;\n   if(el.checked){\n    if(bulkSelected.size>=50){el.checked=false;toast('เลือกครั้งละไม่เกิน 50 บัญชี',true);return}\n    bulkSelected.set(id,{id,active:Number(account.active)});\n   }else bulkSelected.delete(id);\n   bulkPreview=null;render();\n  }));\n  $('#portalBulkPreviewSuspend')?.addEventListener('click',()=>safeRun(()=>previewBulk('suspend')));\n  $('#portalBulkPreviewActivate')?.addEventListener('click',()=>safeRun(()=>previewBulk('activate')));\n  $('#portalBulkCommit')?.addEventListener('click',()=>safeRun(commitBulk));\n  $('#portalBulkCancel')?.addEventListener('click',()=>{bulkPreview=null;render()});\n  document.querySelectorAll('[data-portal-section]').forEach(el=>el.addEventListener('click',()=>{"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([old])=>source.split(old).length!==2)){
  console.warn('RD_CARE_PORTAL_BULK_UI_LAYOUT_VARIANT');
  return source;
 }
 let output=source;
 for(const [old,newer] of CHANGES)output=output.replace(old,newer);
 return output+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
