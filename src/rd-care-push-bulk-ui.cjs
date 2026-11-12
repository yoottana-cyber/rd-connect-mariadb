'use strict';
// Admin-only explicit future Push bulk switch; no automatic activation on deployment.
const MARK='RD_CARE_PUSH_BULK_V1';
function patch(source){
 let s=String(source);if(s.includes(MARK))return s;const prior=s;
 const group='   ${groups.map(group=>'+String.fromCharCode(96)+'<section class="rd-admin-push-group">';
 if(s.split(group).length!==2)return prior;
 s=s.replace(group,'   <div class="rd-admin-push-bulk-actions"><button type="button" class="button" data-push-all="1">เปิดการแจ้งเตือนทั้งหมด</button> <button type="button" class="button secondary" data-push-all="0">ปิดการแจ้งเตือนทั้งหมด</button></div>\n'+group);
 const close='  }));\n }\n return {load};';
 if(s.split(close).length!==2)return prior;
 const replacement="  }));\n  area.querySelectorAll('[data-push-all]').forEach(button=>button.addEventListener('click',()=>safeRun(async()=>{\n   const enabled=button.dataset.pushAll==='1';\n   if(!confirm((enabled?'เปิด':'ปิด')+'การแจ้งเตือนทุกประเภทสำหรับเหตุการณ์ใหม่ของโรงเรียน?'))return;\n   area.querySelectorAll('button,input').forEach(x=>x.disabled=true);\n   await api('/api/admin/notification-preferences/all',{method:'POST',body:{enabled}});\n   toast((enabled?'เปิด':'ปิด')+'การแจ้งเตือนทั้งหมดแล้ว • ไม่ส่งย้อนหลัง');\n   await load();\n  })));\n }\n return {load};";
 s=s.replace(close,replacement);return s+'\n/* '+MARK+' */';
}
module.exports={patch,MARK};
