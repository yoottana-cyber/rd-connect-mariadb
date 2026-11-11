'use strict';
const MARK='RD_CARE_PERIOD_REPORT_PAGING_V1';
const CHANGES=[
  [
    "  periodClock=[],clockSettings=null;",
    "  periodClock=[],clockSettings=null,detailPage=1,detailHasMore=false,detailRequestToken=0;"
  ],
  [
    "  report=r.items;detailSlot=null;details=[];teachingLogs=[];renderReport();",
    "  report=r.items;detailSlot=null;details=[];teachingLogs=[];detailLimited=false;\n  detailPage=1;detailHasMore=false;detailRequestToken++;renderReport();"
  ],
  [
    " async function loadDetails(id){\n  const query=new URLSearchParams({from,to,timetable_id:String(id)});\n  const r=await api('/api/my-timetable/report?'+query);\n  if(view!=='report')return;\n  detailSlot=id;details=r.items;teachingLogs=r.teaching_logs||[];detailLimited=r.limited;renderReport();\n }",
    " async function loadDetails(id,page=1){\n  const requestFrom=from,requestTo=to,token=++detailRequestToken;\n  const query=new URLSearchParams({from:requestFrom,to:requestTo,\n   timetable_id:String(id),page:String(page)});\n  const r=await api('/api/my-timetable/report?'+query);\n  if(view!=='report'||requestFrom!==from||requestTo!==to||token!==detailRequestToken)return;\n  if(r.read_only!==true||r.page!==page||!Array.isArray(r.items))\n   throw Error('invalid_period_report_response');\n  if(page===1||detailSlot!==id)teachingLogs=r.teaching_logs||[];\n  detailSlot=id;details=r.items;detailPage=page;\n  detailHasMore=Boolean(r.has_more);detailLimited=detailHasMore;\n  renderReport();\n }"
  ],
  [
    "<h4>รายชื่อนักเรียนที่ต้องติดตาม</h4>",
    "<h4>รายชื่อนักเรียนที่ต้องติดตาม — หน้า ${number(detailPage)}</h4>"
  ],
  [
    "     ${detailLimited?'<p class=\"warn\">รายการมีจำนวนมาก แสดงสูงสุด 500 รายการ โปรดเลือกช่วงวันที่ให้แคบลง</p>':''}</section>",
    "     <nav class=\"period-report-pages\" aria-label=\"หน้ารายงาน\">\n     ${detailPage>1?'<button type=\"button\" class=\"button secondary\" id=\"periodDetailPrevious\">หน้าก่อน</button>':''}\n     <span>หน้า ${number(detailPage)} · แสดง ${number(details.length)} รายการ</span>\n     ${detailHasMore?'<button type=\"button\" class=\"button secondary\" id=\"periodDetailNext\">หน้าถัดไป</button>':''}\n     </nav></section>"
  ],
  [
    "  document.querySelector('#closePeriodDetail')?.addEventListener('click',()=>{detailSlot=null;details=[];teachingLogs=[];renderReport()});",
    "  document.querySelector('#periodDetailPrevious')?.addEventListener('click',()=>safeRun(()=>loadDetails(detailSlot,detailPage-1)));\n  document.querySelector('#periodDetailNext')?.addEventListener('click',()=>safeRun(()=>loadDetails(detailSlot,detailPage+1)));\n  document.querySelector('#closePeriodDetail')?.addEventListener('click',()=>{\n   detailRequestToken++;detailSlot=null;details=[];teachingLogs=[];\n   detailPage=1;detailHasMore=false;renderReport();\n  });"
  ]
];
const EXPORT_CHANGES=[
  [
    " function renderReport(){",
    " let exportingPeriodCsv=false;\n function periodCsvCell(value){\n  let content=String(value??'');\n  // Keep arbitrary student names and reasons inert in spreadsheet software.\n  if(/^[\\s\\u0000-\\u001f]*[=+\\-@]/.test(content))content=\"'\"+content;\n  return '\"'+content.replace(/\"/g,'\"\"')+'\"';\n }\n async function exportPeriodAllCsv(){\n  if(exportingPeriodCsv||detailSlot==null)return;\n  exportingPeriodCsv=true;\n  const id=detailSlot,requestFrom=from,requestTo=to;\n  const btn=document.querySelector('#exportPeriodCsv');\n  if(btn)btn.disabled=true;\n  try{\n   const all=[];\n   for(let page=1;page<=100;page++){\n    if(view!=='report'||detailSlot!==id||from!==requestFrom||to!==requestTo)\n     throw Error('period_export_selection_changed');\n    const query=new URLSearchParams({from:requestFrom,to:requestTo,\n      timetable_id:String(id),page:String(page)});\n    const data=await api('/api/my-timetable/report?'+query);\n    if(data.read_only!==true||data.page!==page||!Array.isArray(data.items)||\n       data.items.length>500||typeof data.has_more!=='boolean'||\n       (data.has_more&&data.items.length!==500))\n     throw Error('period_export_incomplete');\n    all.push(...data.items);\n    if(!data.has_more){\n     const statusNames={absent:'ไม่เข้าคาบ',truancy:'หนีเรียน',leave:'ลา'};\n     const cells=[['วันที่','เลขที่','เลขประจำตัว','ชื่อ-สกุล','สถานะ'],\n      ...all.map(x=>[x.school_date,x.roll_no??'',\n       x.student_no??'',x.full_name??'',statusNames[x.status]||x.status||''])];\n     const content='\\uFEFF'+cells.map(row=>row.map(periodCsvCell).join(',')).join('\\r\\n');\n     const file=new Blob([content],{type:'text/csv;charset=utf-8'});\n     const url=URL.createObjectURL(file);\n     const link=document.createElement('a');\n     link.href=url;link.download='RD_Care_Period_'+id+'_'+requestFrom+'_to_'+requestTo+'.csv';\n     document.body.appendChild(link);link.click();link.remove();\n     setTimeout(()=>URL.revokeObjectURL(url),3000);\n     toast('ส่งออก CSV ครบ '+all.length+' รายการแล้ว • นำเข้า Excel โดยตั้งคอลัมน์เลขประจำตัวเป็นข้อความเพื่อรักษาเลขศูนย์หน้า',false);\n     return;\n    }\n   }\n   throw Error('period_export_max_pages');\n  }catch(error){\n   toast('ส่งออกไม่ได้ครบทุกหน้า กรุณาลองใหม่หรือกรองช่วงวันที่ให้แคบลง (ไม่มีการสร้างไฟล์ไม่ครบ)',true);\n   throw error;\n  }finally{\n   exportingPeriodCsv=false;\n   if(btn)btn.disabled=false;\n  }\n }\n function renderReport(){"
  ],
  [
    "<button type=\"button\" id=\"closePeriodDetail\" class=\"button ghost\">ปิดรายละเอียด</button></div>",
    "<button type=\"button\" class=\"button secondary\" id=\"exportPeriodCsv\">ส่งออก CSV ทุกหน้า</button> <button type=\"button\" id=\"closePeriodDetail\" class=\"button ghost\">ปิดรายละเอียด</button></div>"
  ],
  [
    "  document.querySelector('#periodDetailNext')?.addEventListener('click',()=>safeRun(()=>loadDetails(detailSlot,detailPage+1)));",
    "  document.querySelector('#periodDetailNext')?.addEventListener('click',()=>safeRun(()=>loadDetails(detailSlot,detailPage+1)));\n  document.querySelector('#exportPeriodCsv')?.addEventListener('click',()=>safeRun(exportPeriodAllCsv));"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([needle])=>source.split(needle).length!==2)){
  console.warn('RD_CARE_PERIOD_REPORT_PAGING_LAYOUT_VARIANT');
  return source;
 }
 let result=source;
 for(const [before,after] of CHANGES)result=result.replace(before,after);
 if(EXPORT_CHANGES.some(([needle])=>result.split(needle).length!==2)){
  console.warn('RD_CARE_PERIOD_REPORT_EXPORT_LAYOUT_VARIANT');
  return source;
 }
 for(const [before,after] of EXPORT_CHANGES)result=result.replace(before,after);
 return result+'\n/* '+MARK+' */\n';
}
module.exports={MARK,patch};
