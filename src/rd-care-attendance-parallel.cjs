'use strict';
// LIVE read-only attendance optimization. Existing MariaDB and guardian/advisor
// authorization remain on the two original GET endpoints. Never cache register
// entries across a save, transfer, class/date change or another user's edit.
const MARKER='/* RD_CARE_ATTENDANCE_PARALLEL_READ_V1 */';
function patch(name,input){
 const js=String(input);
 if(name!=='app.js'||js.includes(MARKER))return js;
 const start=js.indexOf('async function loadAttendance(){');
 const end=js.indexOf('\nfunction statusCounts(){',start);
 if(start<0||end<=start||!js.includes('RD_CARE_ATTENDANCE_STAGED_V1')){
  console.warn('RD_CARE_ATTENDANCE_PARALLEL_STAGE_MISSING');
  return js;
 }
 let body=js.slice(start,end);
 const oldRoster=[
  " const studentsResponse=await api('/api/students?classroom_id='+roomId+'&date='+encodeURIComponent(date));",
  " if(requestId!==attendanceRequestId||state.tab!==tab||state.date!==date||state.kind!==kind||state.roomId!==roomId)return;",
  " state.students=studentsResponse.items;",
  " state.rosterInfo=studentsResponse.roster_info||null;",
  " const slotId=kind==='period'?state.slotId:null;",
  " const q='?kind='+kind+'&classroom_id='+roomId+'&date='+encodeURIComponent(date)+(kind==='period'?'&timetable_id='+slotId:'');"
 ].join('\n');
 const oldHistory=[
  " const attendanceData=await api('/api/attendance'+q);",
  " const entries=attendanceData.items;",
  " if(requestId!==attendanceRequestId||state.tab!==tab||state.date!==date||state.kind!==kind||state.roomId!==roomId||(kind==='period'&&state.slotId!==slotId))return;"
 ].join('\n');
 const oldStage=" setRdStage('กำลังโหลดรายชื่อนักเรียน');";
 const oldHistoryStage=" setRdStage('กำลังโหลดข้อมูลเช็กชื่อที่บันทึกไว้');\n";
 if(!body.includes(oldRoster)||!body.includes(oldHistory)||
    !body.includes(oldStage)||!body.includes(oldHistoryStage)){
  console.warn('RD_CARE_ATTENDANCE_PARALLEL_LAYOUT_VARIANT');
  return js;
 }
 const newRoster=[
  ' '+MARKER,
  " const slotId=kind==='period'?state.slotId:null;",
  " const q='?kind='+kind+'&classroom_id='+roomId+'&date='+encodeURIComponent(date)+(kind==='period'?'&timetable_id='+slotId:'');",
  ' const rdStarted=Date.now();',
  " const rdRosterRequest=api('/api/students?classroom_id='+roomId+'&date='+encodeURIComponent(date))",
  '  .then(value=>({value,elapsed:Date.now()-rdStarted}));'
 ].join('\n');
 const newHistory=[
  " const [rdRosterResult,rdAttendanceResult]=await Promise.all([",
  '  rdRosterRequest,',
  "  api('/api/attendance'+q).then(value=>({value,elapsed:Date.now()-rdStarted}))",
  ' ]);',
  // Don't update any editable state until BOTH requests match the active
  // request; a late reply for a different room/date must never be painted.
  " if(requestId!==attendanceRequestId||state.tab!==tab||state.date!==date||state.kind!==kind||state.roomId!==roomId||(kind==='period'&&state.slotId!==slotId))return;",
  ' const studentsResponse=rdRosterResult.value;',
  ' const attendanceData=rdAttendanceResult.value;',
  ' state.students=studentsResponse.items;',
  ' state.rosterInfo=studentsResponse.roster_info||null;',
  ' const entries=attendanceData.items;',
  ' if(rdRosterResult.elapsed>3500||rdAttendanceResult.elapsed>3500)',
  "  console.warn('RD_CARE_ATTENDANCE_SLOW_READ',{roster_ms:rdRosterResult.elapsed,attendance_ms:rdAttendanceResult.elapsed});"
 ].join('\n');
 body=body.replace(oldRoster,newRoster).replace(oldHistory,newHistory)
  .replace(oldStage," setRdStage('กำลังโหลดรายชื่อนักเรียน • กำลังโหลดข้อมูลเช็กชื่อที่บันทึกไว้');")
  .replace(oldHistoryStage,'');
 return js.slice(0,start)+body+js.slice(end);
}
module.exports={patch,MARKER};
