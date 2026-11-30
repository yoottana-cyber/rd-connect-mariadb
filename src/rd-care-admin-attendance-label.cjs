'use strict';
/* V3 staff presentation-only: admin already has schoolwide attendance permissions.
   Correct misleading homeroom-only labels without changing classroom access. */
const MARK='/* RD_CARE_ADMIN_DAILY_ATTENDANCE_LABEL_V1 */';
const OLD_CAPTION="'สำหรับครูที่ปรึกษา • เช็กชื่อห้องที่รับผิดชอบ'";
const NEW_CAPTION="(state.user?.role==='admin'?'สำหรับผู้ดูแลระบบ • เลือกห้องเช็กชื่อได้ทุกห้อง':'สำหรับครูที่ปรึกษา • เช็กชื่อห้องที่รับผิดชอบ')";
const OLD_LABEL='<label for="room">ห้องที่รับผิดชอบ</label>';
const NEW_LABEL='<label for="room">'+'${'+"state.user?.role==='admin'?'ห้องเรียนทั้งหมด':'ห้องที่รับผิดชอบ'"+'}'+'</label>';
function patch(name,input){
 const source=String(input);
 if(name!=='app.js'||source.includes(MARK))return source;
 if(!source.includes('function renderAttendance(){')||
    source.split(OLD_CAPTION).length!==2||source.split(OLD_LABEL).length!==2){
  console.warn('RD_CARE_ADMIN_DAILY_ATTENDANCE_LABEL_SKIPPED');return source;
 }
 return source.replace(OLD_CAPTION,NEW_CAPTION)
  .replace(OLD_LABEL,NEW_LABEL)+'\n'+MARK+'\n';
}
module.exports={patch,MARK,OLD_CAPTION,NEW_CAPTION,OLD_LABEL,NEW_LABEL};