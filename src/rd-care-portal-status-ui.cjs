'use strict';
const MARK='RD_CARE_PORTAL_ACCOUNT_STATUS_UI_V1';
const CHANGES=[
  [
    " let total=0,summary={},page=1,pageSize=getSavedSize(),query='',loadId=0;",
    " let total=0,summary={},page=1,pageSize=getSavedSize(),query='',loadId=0,statusFilter='all';"
  ],
  [
    "fetchPortalRows(api,kind,{role,page,pageSize,query,isCurrent:()=>seq===loadId,",
    "fetchPortalRows(api,kind,{role,page,pageSize,query,status:statusFilter,isCurrent:()=>seq===loadId,"
  ],
  [
    "     <div class=\"field\"><label for=\"portalPageSize\">แสดงข้อมูล</label>",
    "     <div class=\"field\"><label for=\"portalStatusFilter\">${mode==='links'?'สถานะบัญชีผู้ปกครอง':'สถานะบัญชี'}</label>\n      <select id=\"portalStatusFilter\" name=\"status\">\n       <option value=\"all\" ${statusFilter==='all'?'selected':''}>ทั้งหมด</option>\n       <option value=\"active\" ${statusFilter==='active'?'selected':''}>ใช้งาน</option>\n       <option value=\"suspended\" ${statusFilter==='suspended'?'selected':''}>ระงับ</option>\n      </select></div>\n     <div class=\"field\"><label for=\"portalPageSize\">แสดงข้อมูล</label>"
  ],
  [
    "  $('#portalPageSize')?.addEventListener('change',e=>safeRun(async()=>{",
    "  $('#portalStatusFilter')?.addEventListener('change',e=>safeRun(async()=>{\n   statusFilter=e.target.value;query=String($('#portalSearchQuery')?.value||'').trim();page=1;await load();\n  }));\n  $('#portalPageSize')?.addEventListener('change',e=>safeRun(async()=>{"
  ],
  [
    "   e.preventDefault();query=String(new FormData(e.currentTarget).get('q')||'').trim();page=1;await load();",
    "   e.preventDefault();const form=new FormData(e.currentTarget);\n   query=String(form.get('q')||'').trim();statusFilter=String(form.get('status')||'all');\n   page=1;await load();"
  ],
  [
    "  $('#portalSearchClear')?.addEventListener('click',()=>safeRun(async()=>{query='';page=1;await load()}));",
    "  $('#portalSearchClear')?.addEventListener('click',()=>safeRun(async()=>{query='';statusFilter='all';page=1;await load()}));"
  ],
  [
    "import {fetchPortalRows,pageWindow,normalizePageSize,PORTAL_PAGE_SIZES} from './portal-table.js';",
    "import {fetchPortalRows,pageWindow,normalizePageSize,PORTAL_PAGE_SIZES} from './portal-table.js?rd_portal_filter=20261112_v1';"
  ],
  [
    "data-status-portal=\"${a.id}\" data-active=\"${a.active?0:1}\"",
    "data-status-portal=\"${a.id}\" data-active=\"${a.active?0:1}\" data-expected-active=\"${a.active?1:0}\""
  ],
  [
    "method:'POST',body:{active:Number(b.dataset.active)}});toast('ปรับสถานะแล้ว');await load();",
    "method:'POST',body:{active:Number(b.dataset.active),expected_active:Number(b.dataset.expectedActive)}});toast('ปรับสถานะแล้ว');await load();"
  ],
  [
    "   if(!confirm('ยืนยันการเปลี่ยนสถานะบัญชี? เซสชันเดิมจะถูกยกเลิก'))return;",
    "   const account=accounts.find(x=>Number(x.id)===Number(b.dataset.statusPortal));\n   if(!account){toast('ไม่พบบัญชีในรายการปัจจุบัน กรุณาโหลดข้อมูลใหม่');return}\n   if(!confirm('ยืนยัน'+(Number(b.dataset.active)?'เปิดใช้งาน':'ระงับ')+\n    'บัญชี '+account.display_name+' ('+account.username+')?'+\n    '\\\\nเมื่อเปลี่ยนสถานะ เซสชันเดิมของบัญชีจะถูกยกเลิก'))return;"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([before])=>source.split(before).length!==2)){
  console.warn('RD_CARE_PORTAL_FILTER_UI_LAYOUT_VARIANT');
  return source;
 }
 let result=source;
 for(const [before,after] of CHANGES)result=result.replace(before,after);
 return result+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
