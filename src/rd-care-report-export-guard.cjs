'use strict';
// The displayed report is only exportable while its filters match the
// successfully fetched result. Do not mutate immutable original-web modules.
const MARK='RD_CARE_REPORT_EXPORT_FILTER_GUARD_V1';
function patch(source){
 const input=String(source);
 if(input.includes(MARK))return input;
 const changes=[
  ["  query:'',data:null,allRooms:[]};",
   "  query:'',data:null,allRooms:[],exportDirty:false};"],
  [" function roomOptions(){",
   ` function markExportDirty(){
  state.exportDirty=true;
  for(const id of ['#rdAffairsReportXlsx','#rdAffairsReportPrint']){
   const control=document.querySelector(id);
   if(control)control.disabled=true;
  }
  const hint=document.querySelector('#rdAffairsReportExportNotice');
  if(hint)hint.textContent='ตัวกรองเปลี่ยนแล้ว กรุณากดแสดงรายงานใหม่ก่อนส่งออก';
 }
 function exportCurrent(action){
  if(!state.data?.read_only||state.exportDirty){
   toast('กรุณากดแสดงรายงานใหม่ก่อนส่งออกข้อมูล',true);
   return;
  }
  action(state.data);
 }
 function roomOptions(){`],
  ["   '<p class=\"muted\">ช่วงวันที่สูงสุด 366 วัน • คะแนนในช่วงใช้วันที่บันทึกคะแนน'+",
   "   '<p class=\"muted\" id=\"rdAffairsReportExportNotice\" role=\"status\"></p>'+\n   '<p class=\"muted\">ช่วงวันที่สูงสุด 366 วัน • คะแนนในช่วงใช้วันที่บันทึกคะแนน'+"],
  ["  bind('#rdAffairsReportGrade','change',(_,el)=>{",
   "  bind('#rdAffairsReportForm input[name=\"from\"]','input',markExportDirty);\n  bind('#rdAffairsReportForm input[name=\"to\"]','input',markExportDirty);\n  bind('#rdAffairsReportForm input[name=\"from\"]','change',markExportDirty);\n  bind('#rdAffairsReportForm input[name=\"to\"]','change',markExportDirty);\n  bind('#rdAffairsReportGrade','change',(_,el)=>{\n   markExportDirty();"],
  ["  bind('#rdAffairsReportRoom','change',(_,el)=>{state.room=String(el.value)});",
   "  bind('#rdAffairsReportRoom','change',(_,el)=>{state.room=String(el.value);markExportDirty()});"],
  ["   state.query='';await refresh();",
   "   state.query='';markExportDirty();await refresh();"],
  ["  bind('#rdAffairsReportXlsx','click',()=>downloadAffairsReportXlsx(state.data));",
   "  bind('#rdAffairsReportXlsx','click',()=>exportCurrent(downloadAffairsReportXlsx));"],
  ["  bind('#rdAffairsReportPrint','click',()=>printAffairsReport(state.data));",
   "  bind('#rdAffairsReportPrint','click',()=>exportCurrent(printAffairsReport));"],
  [" async function refresh(){",
   " async function refresh(){\n  markExportDirty();"],
  ["  state.data={...main,trends,attendance_snapshot};",
   "  state.data={...main,trends,attendance_snapshot};\n  state.exportDirty=false;"]
 ];
 if(changes.some(([from])=>input.split(from).length!==2)){
  console.warn('RD_CARE_REPORT_EXPORT_GUARD_LAYOUT_VARIANT');
  return input; // Fail safe: do not corrupt report menu on differing RAR versions.
 }
 let out=input;
 for(const [from,to] of changes)out=out.replace(from,to);
 return out+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
