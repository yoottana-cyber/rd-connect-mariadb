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
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([needle])=>source.split(needle).length!==2)){
  console.warn('RD_CARE_PERIOD_REPORT_PAGING_LAYOUT_VARIANT');
  return source;
 }
 let result=source;
 for(const [before,after] of CHANGES)result=result.replace(before,after);
 return result+'\n/* '+MARK+' */\n';
}
module.exports={MARK,patch};
