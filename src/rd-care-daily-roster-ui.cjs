'use strict';
const MARK='RD_CARE_DAILY_ROSTER_REPORT_V1';
const CHANGES=[
  [
    "  query:'',data:null,allRooms:[],exportDirty:false};",
    "  query:'',data:null,allRooms:[],exportDirty:false,rosterSearch:''};"
  ],
  [
    " function roomOptions(){",
    " function dailyRosterSection(report){\n  const roster=report?.attendance_roster;\n  return '<section class=\"card stack\"><h3>รายชื่อนักเรียนตามวันที่เลือก</h3>'+\n   '<p class=\"muted\">ใช้ห้องเรียนตามประวัติสังกัด ณ วันที่สิ้นสุดของรายงาน'+\n   ' รวมผู้ที่เคยอยู่ในทะเบียนแม้ปัจจุบันไม่ได้ใช้งาน • รายการยังไม่เช็กชื่อไม่ใช่ขาดเรียน</p>'+\n   '<div class=\"row\"><button type=\"button\" class=\"button secondary\" id=\"rdDailyRosterLoad\">'+\n   'แสดงรายชื่อเช็กชื่อรายวัน</button>'+\n   (roster?'<button type=\"button\" class=\"button secondary\" id=\"rdDailyRosterCsv\">ส่งออกรายชื่อทั้งหมด CSV</button>':'')+\n   '</div>'+(roster?'<label for=\"rdDailyRosterSearch\">ค้นหาชื่อนักเรียน / เลขประจำตัว / ห้องเรียน</label>'+\n   '<input id=\"rdDailyRosterSearch\" type=\"search\" maxlength=\"80\" value=\"'+esc(state.rosterSearch)+'\">'+\n   '<div id=\"rdDailyRosterRows\"></div>':'')+'</section>';\n }\n function renderDailyRosterRows(){\n  const table=document.querySelector('#rdDailyRosterRows'),roster=state.data?.attendance_roster;\n  if(!table||!roster)return;\n  const search=state.rosterSearch.trim().toLocaleLowerCase('th');\n  const rows=roster.items.filter(x=>!search||\n   [x.student_no,x.full_name,x.classroom_label].some(v=>String(v).toLocaleLowerCase('th').includes(search)));\n  const status={present:'มาเรียน',absent:'ขาดเรียน',late:'มาสาย',leave:'ลา',unchecked:'ยังไม่เช็กชื่อ'};\n  table.innerHTML='<p class=\"muted\">พบ '+num(rows.length)+' จาก '+num(roster.items.length)+\n   ' คน • แสดงสูงสุด 200 คนบนหน้าจอ • CSV ส่งออกครบตามวันที่เลือก</p>'+\n   '<div class=\"table-wrap\"><table class=\"table\"><thead><tr>'+\n   '<th>ห้อง</th><th>เลขที่</th><th>เลขประจำตัว</th><th>ชื่อ-สกุล</th><th>สถานะ</th>'+\n   '</tr></thead><tbody>'+(rows.length?rows.slice(0,200).map(x=>'<tr>'+\n   '<td>'+esc(x.classroom_label)+'</td><td>'+esc(x.roll_no??'—')+'</td>'+\n   '<td>'+esc(x.student_no)+'</td><td>'+esc(x.full_name)+'</td>'+\n   '<td>'+esc(status[x.status]||x.status)+'</td></tr>').join(''):\n   '<tr><td colspan=\"5\">ไม่มีรายการตามเงื่อนไขค้นหา</td></tr>')+'</tbody></table></div>';\n }\n function dailyRosterSignature(){\n  return [state.from,state.to,state.grade,state.room].join('|');\n }\n async function loadDailyRoster(){\n  if(state.exportDirty||!state.data?.read_only){\n   toast('กรุณากดแสดงรายงานใหม่ก่อนเปิดรายชื่อนักเรียน',true);return;\n  }\n  const signature=dailyRosterSignature(),original=state.data;\n  const q=new URLSearchParams({from:state.from,to:state.to,grade:state.grade,\n   classroom_id:state.room});\n  const data=await api('/api/affairs/report/attendance/roster?'+q);\n  if(dailyRosterSignature()!==signature||state.exportDirty||state.data!==original)return;\n  if(data?.read_only!==true||data.school_date!==state.to||!Array.isArray(data.items))\n   throw Error('invalid_daily_attendance_roster');\n  state.data={...state.data,attendance_roster:data};\n  state.rosterSearch='';draw();\n }\n function dailyRosterCsvCell(value){\n  let text=String(value??'');\n  if(/^[\\s\\u0000-\\u001f]*[=+\\-@]/.test(text))text=\"'\"+text;\n  return '\"'+text.replace(/\"/g,'\"\"')+'\"';\n }\n function downloadDailyRosterCsv(){\n  const roster=state.data?.attendance_roster;\n  if(state.exportDirty||!roster?.read_only||roster.school_date!==state.to){\n   toast('กรุณากดแสดงรายงานใหม่และโหลดรายชื่อนักเรียนก่อนส่งออก',true);return;\n  }\n  const status={present:'มาเรียน',absent:'ขาดเรียน',late:'มาสาย',leave:'ลา',unchecked:'ยังไม่เช็กชื่อ'};\n  const rows=[['วันที่','ห้อง','เลขที่','เลขประจำตัว','ชื่อ-สกุล','สถานะ'],\n   ...roster.items.map(x=>[roster.school_date,x.classroom_label,x.roll_no??'',\n    x.student_no,x.full_name,status[x.status]||x.status])];\n  const csv='\\uFEFF'+rows.map(row=>row.map(dailyRosterCsvCell).join(',')).join('\\r\\n');\n  const file=new Blob([csv],{type:'text/csv;charset=utf-8'});\n  const url=URL.createObjectURL(file),link=document.createElement('a');\n  link.href=url;link.download='RD_Care_Daily_Attendance_'+roster.school_date+'.csv';\n  document.body.appendChild(link);link.click();link.remove();\n  setTimeout(()=>URL.revokeObjectURL(url),3000);\n  toast('ส่งออกรายชื่อ '+roster.items.length+' คนแล้ว • นำเข้า Excel โดยกำหนดเลขประจำตัวเป็นข้อความเพื่อรักษาศูนย์หน้า',false);\n }\n function roomOptions(){"
  ],
  [
    "    attendanceSection(r.attendance_snapshot)+",
    "    attendanceSection(r.attendance_snapshot)+\n    dailyRosterSection(r)+"
  ],
  [
    "  bind('#rdAffairsReportXlsx','click',()=>exportCurrent(downloadAffairsReportXlsx));",
    "  bind('#rdDailyRosterLoad','click',async()=>{\n   try{await loadDailyRoster()}catch(error){toast('ไม่สามารถโหลดรายชื่อเช็กชื่อรายวันได้',true)}\n  });\n  bind('#rdDailyRosterSearch','input',(_,el)=>{\n   state.rosterSearch=String(el.value||'');renderDailyRosterRows();\n  });\n  bind('#rdDailyRosterCsv','click',()=>downloadDailyRosterCsv());\n  bind('#rdAffairsReportXlsx','click',()=>exportCurrent(downloadAffairsReportXlsx));"
  ],
  [
    "  renderStudentTable();",
    "  renderStudentTable();renderDailyRosterRows();"
  ]
];
function patch(input){
 const source=String(input);
 if(source.includes(MARK))return source;
 if(CHANGES.some(([before])=>source.split(before).length!==2)){
  console.warn('RD_CARE_DAILY_ROSTER_UI_LAYOUT_VARIANT');
  return source;
 }
 let out=source;
 for(const [from,to] of CHANGES)out=out.replace(from,to);
 return out+'\n/* '+MARK+' */\n';
}
module.exports={MARK,patch};
