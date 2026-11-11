'use strict';
// Protect unsaved attendance/teaching notes in the legacy LIVE application.
// Only transform the served staff UI. Never edit the archived RAR source.
const MARK='RD_CARE_ATTENDANCE_DATE_DRAFT_GUARD_V1';
const STALE_MARK='RD_CARE_ATTENDANCE_STALE_WRITE_GUARD_V2';
const CHANGE=" $('#periodDay')?.addEventListener('change',e=>safeRun(async()=>{state.date=e.target.value;state.slotId=null;await loadAttendance()}));";
const SAFE=" $('#periodDay')?.addEventListener('change',e=>safeRun(async()=>{\n"+
 "  // A new period date discards both status edits and unsaved teaching notes.\n"+
 "  if(!confirmAttendanceExit()){e.target.value=state.date;return}\n"+
 "  state.date=e.target.value;state.slotId=null;await loadAttendance();\n"+
 " }));";

const SAVE_START="async function saveAttendance(){";
const SAVE_SUCCESS="  await loadAttendance();\n }catch(error){";
const SAFE_SUCCESS=[
 "  // A confirmed POST and a failed follow-up GET are different outcomes.",
 "  try{await loadAttendance()}",
 "  catch(refreshError){",
 "   // Do not tell teachers to submit again after a confirmed commit.",
 "   toast('บันทึกเช็กชื่อสำเร็จแล้ว แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาเปิดหน้านี้ใหม่เพื่อตรวจสอบผล โดยไม่ต้องกดบันทึกซ้ำ',true);",
 "  }",
 " }catch(error){"
].join('\n');
const SERVER_BASELINE=" state.savedCount=entries.length;";
const SERVER_BASELINE_SAFE=" state.savedCount=entries.length;\n state.attendanceServerStatuses=Object.fromEntries(entries.map(x=>[x.student_id,x.status]));";
const ENTRY_MAP="entries:state.students.map(s=>({student_id:s.id,status:state.statuses[s.id]}))";
const ENTRY_MAP_SAFE="entries:state.students.map(s=>({student_id:s.id,status:state.statuses[s.id],\n    expected_status:Object.hasOwn(state.attendanceServerStatuses||{},s.id)?state.attendanceServerStatuses[s.id]:null}))";
const CATCH=" }catch(error){\n  updateAttendanceDraftNotice();";
const CATCH_SAFE=" }catch(error){\n  updateAttendanceDraftNotice();\n  if(error?.errorCode==='attendance_changed_reload'||\n     (Number(error?.httpStatus)===409&&String(error?.message||'').includes('ข้อมูลเช็กชื่อถูกแก้ไข')))\n   throw new Error('ข้อมูลเช็กชื่อถูกเปลี่ยนจากหน้าจออื่นแล้ว ระบบไม่ได้เขียนทับ กรุณาโหลดข้อมูลล่าสุดและตรวจสถานะก่อนบันทึกใหม่');";
function patchAttendanceDraftGuard(input){
 const original=String(input);
 if(original.includes(MARK))return original;
 // There is a second #periodDay handler in the empty-timetable branch.
 // It already validates confirmAttendanceExit() and must not be changed.
 const dayHandlers=original.match(/#periodDay'\)\?\.addEventListener\('change'/g)||[];
 if(dayHandlers.length!==2||original.split(CHANGE).length!==2||
  !original.includes(SAVE_START)||original.split(SAVE_SUCCESS).length!==2||
  !original.includes('function confirmAttendanceExit(){')||
  !original.includes('function renderAttendance(){')||
  [SERVER_BASELINE,ENTRY_MAP,CATCH].some(anchor=>original.split(anchor).length!==2)){
  console.warn('RD_CARE_ATTENDANCE_DRAFT_LAYOUT_VARIANT');
  return original;
 }
 return original.replace(CHANGE,SAFE).replace(SAVE_SUCCESS,SAFE_SUCCESS)
  .replace(SERVER_BASELINE,SERVER_BASELINE_SAFE)
  .replace(ENTRY_MAP,ENTRY_MAP_SAFE)
  .replace(CATCH,CATCH_SAFE)+'\n/* '+MARK+' '+STALE_MARK+' */\n';
}
module.exports={patchAttendanceDraftGuard,MARK};
