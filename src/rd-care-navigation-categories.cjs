'use strict';
// RD Care: presentation-only menu taxonomy applied to the served LIVE assets.
// The original RAR, route IDs, MariaDB permissions and staff tab guard stay intact.
const MARK='/* RD_CARE_MENU_CATEGORIES_20261117_V1 */';
const GROUPS=[
 {
  "id": "overview",
  "label": "ภาพรวม",
  "icon": "◈",
  "pages": [
   "dashboard"
  ]
 },
 {
  "id": "attendance",
  "label": "การเช็กชื่อและครูที่ปรึกษา",
  "icon": "◷",
  "pages": [
   "attendance",
   "facePilot",
   "schoolGate",
   "periodAttendance",
   "periodCheckin",
   "myTimetable",
   "advisorCenter"
  ]
 },
 {
  "id": "lateness",
  "label": "งานมาสายและติดตาม",
  "icon": "⏰",
  "pages": [
   "late",
   "lateGate",
   "lateStatistics",
   "lateFollowups"
  ]
 },
 {
  "id": "care",
  "label": "พฤติกรรมและความดี",
  "icon": "✦",
  "pages": [
   "behavior",
   "adjustment",
   "good",
   "scoreMonitor",
   "studentAffairs",
   "scorePolicyLab"
  ]
 },
 {
  "id": "roster",
  "label": "ทะเบียนและบัญชีผู้เรียน",
  "icon": "▤",
  "pages": [
   "adminStudents",
   "studentPhotos",
   "studentHistory",
   "portalStudentAccounts",
   "portalGuardianAccounts",
   "portalGuardianLinks",
   "portalAccounts"
  ]
 },
 {
  "id": "report",
  "label": "สถิติและรายงาน",
  "icon": "▥",
  "pages": [
   "studentStatistics",
   "attendanceReports",
   "truancyReport",
   "executive"
  ]
 },
 {
  "id": "follow",
  "label": "แจ้งเตือนและตรวจสอบ",
  "icon": "♧",
  "pages": [
   "notifications",
   "alerts"
  ]
 },
 {
  "id": "management",
  "label": "ตั้งค่าและบริหารระบบ",
  "icon": "⚙",
  "pages": [
   "admin",
   "schoolSettings",
   "termSnapshots",
   "timetableAudit"
  ]
 }
];
function navigation(source){
 const begin='export const NAV_GROUPS=[';
 const start=source.indexOf(begin);
 const end=start<0?-1:source.indexOf('\n];',start);
 const anchor=' const assigned=new Set(),groups=[];';
 if(start<0||end<0||source.split(anchor).length!==2){
  console.warn('RD_CARE_MENU_GROUPS_ANCHOR_CHANGED');return source;
 }
 // Each known page appears once; unknown future pages remain in Other.
 let out=source.slice(0,start)+'export const NAV_GROUPS='+JSON.stringify(GROUPS,null,1)+
  source.slice(end+3);
 out=out.replace(anchor,anchor+'\n navs=navs.filter((item,i,all)=>'+
  'all.findIndex(x=>x[0]===item[0])===i);');
 return out;
}
function staff(source){
 // The original layout and the LIVE navigation adapter both define this label.
 let out=source.replaceAll("['admin','ครูและระบบ','⚙️']","['admin','ศูนย์บริหารระบบ','⚙️']");
 const names=[
  ["['late','มาสาย','⏰']","['late','รายการมาสาย','⏰']"],
  ["['lateGate','QR มาสาย','📷']","['lateGate','จุดสแกน QR มาสาย','📷']"],
  ["['alerts','ตรวจสอบขาด','🔎']","['alerts','ติดตามการขาดเรียน','🔎']"],
  ["['adminStudents','จัดการนักเรียน','🎓']","['adminStudents','ทะเบียนนักเรียน','🎓']"]
 ];
 for(const [from,to] of names)if(out.includes(from))out=out.replace(from,to);
 return out;
}
function admin(source){
 let out=source;
 const names=[
  ["{id:'overview',label:'ภาพรวม',icon:'◫'}","{id:'overview',label:'ภาพรวมงานระบบ',icon:'◫'}"],
  ["{id:'people',label:'บัญชีบุคลากร',icon:'♙'}","{id:'people',label:'ครูและบุคลากร',icon:'♙'}"],
  ["{id:'teaching',label:'ครูและตารางสอน',icon:'▤'}","{id:'teaching',label:'ครูที่ปรึกษาและตารางสอน',icon:'▤'}"],
  ["{id:'import',label:'นำเข้าข้อมูล',icon:'⇩'}","{id:'import',label:'ศูนย์นำเข้าข้อมูล',icon:'⇩'}"],
  ["{id:'notifications',label:'ตั้งค่าการแจ้งเตือน',icon:'🔔'}","{id:'notifications',label:'ตั้งค่าการแจ้งเตือน',icon:'🔔'}"]
 ];
 for(const [from,to] of names)if(out.includes(from))out=out.replace(from,to);
 return out;
}
function mobile(source){
 // Notification remains in the role-filtered navigation group and fixed bar.
 // Remove only the third, redundant shortcut in the sheet footer.
 let out=source.replace('   <button type="button" data-tab="notifications">🔔 ตั้งค่าแจ้งเตือน</button>\n','');
 // This module serves the authenticated staff menu only. Portal login stays
 // reachable from the public sign-in chooser, not from a teacher's task menu.
 // Remove the links from served markup, not merely visually hiding them.
 const staffPortalRoleLinks=[
  '   <a class="rd-mobile-role-link" href="./?login=student">🎓 เข้าระบบนักเรียน</a>\n',
  '   <a class="rd-mobile-role-link" href="./?login=guardian">👨‍👩‍👧 เข้าระบบผู้ปกครอง</a>\n'
 ];
 for(const fragment of staffPortalRoleLinks){
  if(out.includes(fragment))out=out.replace(fragment,'');
 }
 // Add the SAME stable group ID for colorful mobile category headings.
 // This never adds or removes any navigation destination or role guard.
 const old='class="rd-mobile-sheet-section" aria-label="${esc(group.label)}"';
 const next='class="rd-mobile-sheet-section" data-nav-group="${group.id}" aria-label="${esc(group.label)}"';
 if(out.includes(old))out=out.replace(old,next);
 return out;
}
function patch(name,input){
 const source=String(input);
 if(source.includes(MARK))return source;
 let out=source;
 if(name==='navigation-ui.js')out=navigation(source);
 else if(name==='app.js')out=staff(source);
 else if(name==='admin-settings.js')out=admin(source);
 else if(name==='mobile-nav.js')out=mobile(source);
 return out===source?source:out+'\n'+MARK+'\n';
}
module.exports={patch,GROUPS,MARK};
