'use strict';
// Adapt live-served original reports without changing immutable RAR sources.
const PANEL_MARK='/* RD_EXECUTIVE_ATTENDANCE_SNAPSHOT_V1 */';
const XLSX_MARK='/* RD_EXECUTIVE_EXCEL_NOTES_V1 */';
function once(text,changes,marker){
 if(text.includes(marker))return text;
 if(changes.some(([before])=>text.split(before).length!==2)){
  console.warn('RD_EXECUTIVE_REPORT_LAYOUT_VARIANT');
  return text;
 }
 for(const [before,after] of changes)text=text.replace(before,after);
 return text+'\n'+marker+'\n';
}
function patchPanel(source){
 const text=String(source);
 const section=`function attendanceSection(data,{print=false}={}){
  if(!data?.read_only)return print?'':'<section class="card stack"><h3>สรุปเช็กชื่อรายวัน ณ วันที่เลือก</h3><p class="warn">ยังโหลดรายงานเช็กชื่อไม่ได้ รายงานคะแนนยังใช้ได้ตามปกติ</p></section>';
  const columns=[
   ['enrolled','นักเรียนตามประวัติห้อง'],['checked','เช็กชื่อแล้ว'],
   ['unchecked','ยังไม่บันทึก'],['present','มาเรียน'],['late','มาสาย'],
   ['absent','ขาดเรียน'],['leave_count','ลา']
  ];
  const cards='<div class="rd-affairs-metrics">'+columns.map(([key,label])=>
   '<div><span>'+label+'</span><strong>'+num(data[key])+'</strong></div>').join('')+'</div>';
  const note='<p class="muted">อัตราการบันทึกเช็กชื่อ '+num(data.coverage_percent)+'%'+
   ' • อ้างอิงห้องที่สังกัดในวันที่ '+esc(data.school_date)+
   ' • ยังไม่เช็กชื่อไม่ถือเป็นขาดเรียน'+
   ' • ยอดคะแนนด้านบนอิงห้องปัจจุบัน จึงเป็นคนละฐานในการเปรียบเทียบ</p>';
  return (print?'':'<section class="card stack">')+
   '<h3>เช็กชื่อรายวัน ณ วันที่ '+esc(data.school_date)+'</h3>'+cards+note+
   (print?'':'</section>');
}
`;
 return once(text,[
  ["   ' • ห้องเรียนยึดตามทะเบียนนักเรียนปัจจุบัน</p>'+",
   "   ' • ห้องเรียนยึดตามประวัติสังกัด ณ วันเกิดเหตุ</p>'+"],
  ["export function printAffairsReport(report){",section+"export function printAffairsReport(report){"],
  ["   trendSection(report.trends,{print:true})+",
   "   attendanceSection(report.attendance_snapshot,{print:true})+\n   trendSection(report.trends,{print:true})+"],
  ["     metricCards(r.summary)+'</section>'+",
   "     metricCards(r.summary)+'</section>'+\n     attendanceSection(r.attendance_snapshot)+"],
  ["   state.data={...main,trends};",
   `   let attendance_snapshot=null;
   try{
    const data=await api('/api/affairs/report/attendance?'+query);
    if(data?.read_only===true&&data.school_date===state.to)
     attendance_snapshot=data;
   }catch(error){console.warn('RD_AFFAIRS_ATTENDANCE_SNAPSHOT_UNAVAILABLE',error?.code||'unavailable');}
   state.data={...main,trends,attendance_snapshot};`]
 ],PANEL_MARK);
}
function patchXlsx(source){
 const text=String(source);
 const additions=`  // Attendance is the dated enrollment roster, unlike lifetime score totals.
  if(report.attendance_snapshot?.read_only){
   const a=report.attendance_snapshot;
   notes.push(
    ['เช็กชื่อรายวัน ณ วันที่',String(a.school_date||'')],
    ['นักเรียนในวันที่เลือก',Number(a.enrolled||0)],
    ['เช็กชื่อแล้ว',Number(a.checked||0)],
    ['ยังไม่บันทึก',Number(a.unchecked||0)],
    ['มาเรียน',Number(a.present||0)],
    ['มาสาย',Number(a.late||0)],
    ['ขาดเรียน',Number(a.absent||0)],
    ['ลา',Number(a.leave_count||0)],
    ['อัตราบันทึกเช็กชื่อ (%)',Number(a.coverage_percent||0)],
    ['ฐานรายงาน','เช็กชื่อใช้ประวัติสังกัดในวันเกิดเหตุ ต่างจากคะแนนที่ใช้ห้องปัจจุบัน']);
  }
`;
 return once(text,[["  const categoryLabel={",additions+"  const categoryLabel={"]],XLSX_MARK);
}
module.exports={patchPanel,patchXlsx,PANEL_MARK,XLSX_MARK};
