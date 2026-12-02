'use strict';
// Extend the served staff module only; the archived UI is also used by other modes.
module.exports = function patchDailyScanner(source) {
  const changes = [
    [' state.savedCount=entries.length;', ' state.faceReviewed=new Set(entries.map(entry=>String(entry.student_id)));'],
    ["state.statuses[Number(btn.dataset.student)]=btn.dataset.status;", "state.faceReviewed?.add(String(btn.dataset.student));"],
    ["state.statuses[student.id]='present'}updateAttendanceControls()", null],
    [' if(daily)bindFilters(loadAttendance,{guardAttendance:true});', `
 if(daily && state.students.length && state.date===dateToday() && window.RDFaceDaily){
  const roster=state.students, room=state.roomId, day=state.date;
  window.RDFaceDaily.attach({
   list:document.querySelector('.attendance-list'), roster,
   active:()=>state.tab==='attendance' && state.roomId===room && state.date===day && day===dateToday() && state.students===roster && !state.attendanceSaving,
   begin:()=>{
    for(const s of roster)if(!state.faceReviewed.has(String(s.id)))state.statuses[s.id]=null;
    updateAttendanceControls();
   },
   admin:state.user?.role==='admin',
   faceStore:(action,body={})=>api('/api/daily-face/'+action,{method:'POST',body:{...body,classroom_id:room}}),
   savePresent:async id=>{
    if(state.statuses[id]!=null)return false;
    const result=await api('/api/attendance/face-present',{method:'POST',body:{date:day,classroom_id:room,student_id:id}});
    if(result.ok!==true||result.count!==1)throw Error('ยังตรวจสอบผลบันทึกไม่ได้');
    if(state.students===roster&&state.tab==='attendance'&&state.roomId===room&&state.date===day){
     if(state.statuses[id]==null)state.statuses[id]='present';
     state.faceReviewed.add(String(id));updateAttendanceControls();
    }
    return true;
   },
   confirmPresent:id=>{
    if(state.statuses[id])return false;
    state.statuses[id]='present';state.faceReviewed.add(String(id));updateAttendanceControls();return true;
   }
  });
 }`],
    ['function updateAttendanceControls(){', `
 for(const row of document.querySelectorAll('.attendance-list [data-id]')){
  let label=row.querySelector('[data-face-pending]');
  const pending=state.kind==='daily' && state.statuses[row.dataset.id]===null;
  if(pending&&!label){
   label=document.createElement('span');label.dataset.facePending='';label.textContent=' • รอตรวจสอบ';
   row.querySelector('.student-name')?.append(label);
  }else if(!pending)label?.remove();
 }`],
    ['async function saveAttendance(){', `
 if(state.kind==='daily' && state.students.some(s=>state.statuses[s.id]==null)){
  toast('กรุณาตรวจสอบนักเรียนที่ยังไม่มีสถานะก่อนบันทึกทั้งห้อง',true);return;
 }`]
  ];
  if(changes.some(([anchor])=>source.split(anchor).length!==2)){
    console.warn('RD_FACE_DAILY_ATTENDANCE_LAYOUT_CHANGED');
    return source;
  }
  for(const [anchor,addition] of changes){
    source=source.replace(anchor,()=>addition===null?
      "state.faceReviewed?.add(String(student.id));"+anchor:anchor+addition);
  }
  return source;
};
