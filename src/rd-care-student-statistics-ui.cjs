'use strict';
// Adds a safe aggregate-only CSV export without touching immutable RAR files.
const MARK='RD_CARE_STUDENT_ROOM_CSV_V1';
const CHANGES=[
  [
    " function render(){",
    " function exportRoomStatistics(){\n  const selected=filterRooms(rooms,{grade,status,search});\n  const csvCell=value=>{\n   let text=String(value??'');\n   if(/^[\\s\\u0000-\\u001f]*[=+\\-@]/.test(text))text=\"'\"+text;\n   return '\"'+text.replace(/\"/g,'\"\"')+'\"';\n  };\n  const rows=[['ระดับชั้น','ห้องเรียน','นักเรียนใช้งาน','นักเรียนพักข้อมูล','สถานะห้อง'],\n   ...selected.map(x=>['ม.'+x.grade,x.label,\n    Number(x.student_count),Number(x.inactive_count),\n    Number(x.student_count)>0?'มีนักเรียนแล้ว':'ยังไม่มีนักเรียนใช้งาน'])];\n  rows.push(['รวม '+selected.length+' ห้อง','',\n   selected.reduce((n,x)=>n+Number(x.student_count),0),\n   selected.reduce((n,x)=>n+Number(x.inactive_count),0),'']);\n  const content='\\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\\r\\n');\n  const blob=new Blob([content],{type:'text/csv;charset=utf-8'});\n  const url=URL.createObjectURL(blob);\n  const link=document.createElement('a');\n  link.href=url;link.download='RD_Care_Student_Room_Statistics.csv';\n  document.body.appendChild(link);link.click();link.remove();\n  setTimeout(()=>URL.revokeObjectURL(url),3000);\n }\n function render(){"
  ],
  [
    "   ['นักเรียนใช้งาน',sum.students,'คน',''],['ห้องเรียนทั้งหมด',sum.rooms,'ห้อง',''],",
    "   ['นักเรียนใช้งาน',sum.students,'คน',''],['นักเรียนพักข้อมูล',rooms.reduce((n,r)=>n+Number(r.inactive_count||0),0),'คน',''],['ห้องเรียนทั้งหมด',sum.rooms,'ห้อง',''],"
  ],
  [
    "   '<button type=\"button\" class=\"button secondary\" id=\"rdStatRefresh\">↻ โหลดจำนวนล่าสุด</button></header>'+",
    "   '<button type=\"button\" class=\"button secondary\" id=\"rdStatRefresh\">↻ โหลดจำนวนล่าสุด</button><button type=\"button\" class=\"button secondary\" id=\"rdStatExportCsv\">ดาวน์โหลด CSV ตามตัวกรอง</button></header>'+"
  ],
  [
    "  root.querySelector('#rdStatRefresh').addEventListener('click',()=>safeRun(load));",
    "  root.querySelector('#rdStatRefresh').addEventListener('click',()=>safeRun(load));\n  root.querySelector('#rdStatExportCsv').addEventListener('click',exportRoomStatistics);"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([needle])=>source.split(needle).length!==2)){
  console.warn('RD_CARE_STUDENT_ROOM_UI_LAYOUT_VARIANT');
  return source;
 }
 let result=source;
 for(const [before,after] of CHANGES)result=result.replace(before,after);
 return result+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
