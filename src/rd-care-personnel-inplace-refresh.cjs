'use strict';
// UI-only adapter; never changes the archived original admin-settings.js.
// Refresh the existing Admin > People subtab after a personnel profile save,
// instead of reloading the entire RD Care app and landing on Dashboard.
const MARK='RD_CARE_PERSONNEL_INPLACE_REFRESH_V1';
const ANCHOR=' return {render,open:id=>{if(adminTabs.some(t=>t.id===id))tab=id;render()}};';
function patch(name,source){
 let js=String(source);
 if(name!=='admin-settings.js'||js.includes(MARK))return js;
 if(js.split(ANCHOR).length!==2) {
  console.warn('RD_CARE_PERSONNEL_INPLACE_ANCHOR_CHANGED');
  return js; // Never break the rest of the school Admin screen.
 }
 const handler=`
 // ${MARK}: preserve tab=people, editUserId, search and filters across saves.
 document.addEventListener('rd:personnel-profile-saved',event=>{
  if(tab!=='people'||!editUserId||
   String(editUserId)!==String(event.detail?.accountId)||
   !document.getElementById('adminPersonnelEdit'))return;
  event.preventDefault(); // Signal to the add-on that refresh is available.
  const previous=document.getElementById('settingsPersonEdit');
  const previousTop=previous?.getBoundingClientRect().top;
  void safeRun(async()=>{
   await reload(); // Refresh state.users from the real API; do not leave Admin.
   const current=document.getElementById('settingsPersonEdit');
   if(current&&typeof previousTop==='number'){
    window.scrollBy(0,current.getBoundingClientRect().top-previousTop);
   }
  });
 });
`;
 // Work-level display only. No authorization or account role mutation.
 const displayAnchor="const roleText={teacher:'ครูผู้สอน',staff:'กิจการนักเรียน',admin:'ผู้ดูแลระบบ'};";
 const displayNew=displayAnchor+`\nconst personnelLevelLabel=u=>{\n if(u.role==='admin')return 'ผู้ดูแลระบบ';\n if(u.work_level==='5'){\n  if(u.position_code==='1')return 'ผู้อำนวยการ';\n  if(u.position_code==='2')return 'รองผู้อำนวยการ';\n  if(u.position_code==='4')return 'ปฏิบัติหน้าที่รองผู้อำนวยการ';\n  return 'ผู้บริหาร';\n }\n if(u.work_level==='0')return 'บุคคลทั่วไป';\n if(u.role==='staff'&&u.position_code==='12')return 'เจ้าหน้าที่กิจการนักเรียน';\n if(u.role==='staff')return 'ฝ่ายกิจการนักเรียน';\n if(u.work_level==='4')return 'เจ้าหน้าที่';\n return roleText[u.role]||u.role;\n};\n`;
 const rules=[
  [displayAnchor,displayNew],
  ['<th>บทบาท</th>','<th>ระดับงาน / ตำแหน่ง</th>'],
  ['<label for="settingsRoleFilter">บทบาท</label>','<label for="settingsRoleFilter">ระดับงาน</label>'],
  ["<option value=\"teacher\" ${filterRole==='teacher'?'selected':''}>ครู</option>",
   "<option value=\"executive\" ${filterRole==='executive'?'selected':''}>ผู้บริหาร</option>\n       <option value=\"teacher\" ${filterRole==='teacher'?'selected':''}>ครู</option>"],
  ['data-role="${u.role}" data-status=', 'data-role="${u.role}" data-work-level="${safe(u.work_level||\'\')}" data-status='],
  ['${safe(roleText[u.role]||u.role)}</td>','${safe(personnelLevelLabel(u))}</td>'],
  ["(filterRole==='all'||row.dataset.role===filterRole)",
   "(filterRole==='all'||(filterRole==='executive'?row.dataset.workLevel==='5':(row.dataset.role===filterRole&&!(filterRole==='teacher'&&row.dataset.workLevel==='5'))))"]
 ];
 if(rules.some(([from])=>js.split(from).length!==2)){
  console.warn('RD_CARE_PERSONNEL_WORKLEVEL_ANCHOR_CHANGED');
 }else for(const [from,to] of rules)js=js.replace(from,to);
 return js.replace(ANCHOR,handler+ANCHOR);
}
module.exports={patch,MARK,ANCHOR};
