'use strict';
// Protect unsaved attendance/teaching notes in the legacy LIVE application.
// Only transform the served staff UI. Never edit the archived RAR source.
const MARK='RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1';
const CHANGE=" $('#periodDay')?.addEventListener('change',e=>safeRun(async()=>{state.date=e.target.value;state.slotId=null;await loadAttendance()}));";
const SAFE=" $('#periodDay')?.addEventListener('change',e=>safeRun(async()=>{\n"+
 "  // A new period date discards both status edits and unsaved teaching notes.\n"+
 "  if(!confirmAttendanceExit()){e.target.value=state.date;return}\n"+
 "  state.date=e.target.value;state.slotId=null;await loadAttendance();\n"+
 " }));";
function patchAttendanceDraftGuard(input){
 const original=String(input);
 if(original.includes(MARK))return original;
 // There is a second #periodDay handler in the empty-timetable branch.
 // It already validates confirmAttendanceExit() and must not be changed.
 const dayHandlers=original.match(/#periodDay'\)\?\.addEventListener\('change'/g)||[];
 if(dayHandlers.length!==2||original.split(CHANGE).length!==2||
  !original.includes('function confirmAttendanceExit(){')||
  !original.includes('function renderAttendance(){')){
  console.warn('RD_CARE_ATTENDANCE_DRAFT_LAYOUT_VARIANT');
  return original;
 }
 return original.replace(CHANGE,SAFE)+'\n/* '+MARK+' */\n';
}
module.exports={patchAttendanceDraftGuard,MARK};
