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
const SAVE_ATTEMPT=" try{\\n  const body={kind:state.kind,date:state.date,classroom_id:state.roomId,";
const SAVE_ATTEMPT_SAFE=" let attemptedBody=null;\\n try{\\n  const body={kind:state.kind,date:state.date,classroom_id:state.roomId,";
const POST="  const result=await api('/api/attendance',{method:'POST',body});";
const POST_SAFE="  attemptedBody=body;\\n  const result=await api('/api/attendance',{method:'POST',body});";
const CATCH=" }catch(error){\n  updateAttendanceDraftNotice();";
const CATCH_SAFE=" }catch(error){\n  updateAttendanceDraftNotice();\n  if(error?.errorCode==='attendance_changed_reload'||\n     (Number(error?.httpStatus)===409&&String(error?.message||'').includes('ข้อมูลเช็กชื่อถูกแก้ไข')))\n   throw new Error('ข้อมูลเช็กชื่อถูกเปลี่ยนจากหน้าจออื่นแล้ว ระบบไม่ได้เขียนทับ กรุณาโหลดข้อมูลล่าสุดและตรวจสถานะก่อนบันทึกใหม่');\n  // Network timeouts may follow a successful commit. Read current state only.\n  // A matching read proves current values, not which request/actor saved them.\n  if((!error?.httpStatus||Number(error.httpStatus)>=500)&&attemptedBody){\n   try{\n    const query='?kind='+encodeURIComponent(attemptedBody.kind)+\n     '&classroom_id='+encodeURIComponent(attemptedBody.classroom_id)+\n     '&date='+encodeURIComponent(attemptedBody.date)+\n     (attemptedBody.kind==='period'?'&timetable_id='+encodeURIComponent(attemptedBody.timetable_id):'');\n    const latest=await api('/api/attendance'+query);\n    const recorded=Object.fromEntries((latest.items||[]).map(x=>[x.student_id,x.status]));\n    const same=attemptedBody.entries.every(x=>recorded[x.student_id]===x.status)&&\n     (attemptedBody.kind!=='period'||String(latest.teaching_note||'')===String(attemptedBody.teaching_note||''));\n    if(same){\n     state.attendanceServerStatuses=recorded;\n     state.attendanceBaseline=takeAttendanceSnapshot(state);\n     toast('ตรวจสอบข้อมูลล่าสุดแล้ว: สถานะในระบบตรงกับรายการที่ส่ง ไม่ต้องกดบันทึกซ้ำ',false);\n     return;\n    }\n   }catch(_readError){/* Retain draft and report the uncertain write. */}\n  }";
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
  [SERVER_BASELINE,ENTRY_MAP,CATCH,SAVE_ATTEMPT,POST].some(anchor=>original.split(anchor).length!==2)){
  console.warn('RD_CARE_ATTENDANCE_DRAFT_LAYOUT_VARIANT');
  return original;
 }
 return original.replace(CHANGE,SAFE).replace(SAVE_SUCCESS,SAFE_SUCCESS)
  .replace(SERVER_BASELINE,SERVER_BASELINE_SAFE)
  .replace(ENTRY_MAP,ENTRY_MAP_SAFE)
  .replace(SAVE_ATTEMPT,SAVE_ATTEMPT_SAFE).replace(POST,POST_SAFE)
  .replace(CATCH,CATCH_SAFE)+'\n/* '+MARK+' '+STALE_MARK+' */\n';
}
module.exports={patchAttendanceDraftGuard,MARK};
