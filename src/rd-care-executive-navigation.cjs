'use strict';
// Additive LIVE staff navigation patch; no edits to immutable RAR sources.
const MARK='RD_CARE_EXECUTIVE_NAV_V1';
function patch(name,source){
 let js=String(source);
 if(name!=='app.js'||js.includes(MARK))return js;
 const pairs=[
  ["import {API_BASE_URL} from './config.js';",
   "import {API_BASE_URL} from './config.js';\nimport {createExecutiveDashboard} from './executive-dashboard.js';"],
  ["const studentAffairs=createStudentAffairs({api,mount,safeRun,toast,rooms:()=>state.rooms});",
   "const studentAffairs=createStudentAffairs({api,mount,safeRun,toast,rooms:()=>state.rooms});\n"+
   "const executiveDashboard=createExecutiveDashboard({api,mount,safeRun,getTab:()=>state.tab,\n"+
   " getUser:()=>state.user,dateToday});"],
  ["state.user=me.user;state.rooms=rooms.items;",
   "state.user=me.user;state.rooms=rooms.items;\n"+
   " // Work level is UI metadata only; accounts.role still enforces APIs.\n"+
   " state.executiveAllowed=false;\n"+
   " const rdProfiles=await Promise.allSettled([\n"+
   "  api('/api/executive/access',{timeoutMs:5000}),\n"+
   "  api('/api/personnel/profile/me',{timeoutMs:5000})\n"+
   " ]);\n"+
   " if(rdProfiles[0].status==='fulfilled')state.executiveAllowed=rdProfiles[0].value.allowed===true;\n"+
   " if(rdProfiles[1].status==='fulfilled'){\n"+
   "  const p=rdProfiles[1].value;\n"+
   "  if(['0','3','4','5'].includes(String(p.role)))state.user.work_level=String(p.role);\n"+
   "  state.user.position_code=String(p.position||'');\n"+
   " }"],
  ["function roleName(){return roles[state.user?.role]||state.user?.role;}",
   "function roleName(){\n"+
   " if(state.user?.role==='admin')return 'ผู้ดูแลระบบ';\n"+
   " if(state.user?.work_level==='5'){\n"+
   "  if(state.user.position_code==='1')return 'ผู้อำนวยการ';\n"+
   "  if(state.user.position_code==='2')return 'รองผู้อำนวยการ';\n"+
   "  if(state.user.position_code==='4')return 'ปฏิบัติหน้าที่รองผู้อำนวยการ';\n"+
   "  return 'ผู้บริหาร';\n"+
   " }\n"+
   " if(state.user?.work_level==='0')return 'บุคคลทั่วไป';\n"+
   " if(state.user?.role==='teacher'&&state.user?.work_level==='4')return 'เจ้าหน้าที่';\n"+
   " return roles[state.user?.role]||state.user?.role;\n"+
   "}"],
  ["const navs=[['dashboard','หน้าหลัก','🏠'],",
   "const navs=[['dashboard','หน้าหลัก','🏠'],...(state.executiveAllowed?[['executive','ศูนย์ข้อมูลผู้บริหาร','📊']]:[]),"],
  ["if(tab==='dashboard')return loadDashboard();",
   "if(tab==='dashboard')return loadDashboard();\n"+
   " if(tab==='executive'){\n"+
   "  if(!state.executiveAllowed){state.tab='dashboard';toast('บัญชีนี้ไม่ได้รับสิทธิ์ดูรายงานผู้บริหาร',true);return loadDashboard()}\n"+
   "  return executiveDashboard.load();\n"+
   " }"],
  ["if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'){",
   "if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'||\n"+
   " (requested==='executive'&&state.executiveAllowed)){"]
 ];
 if(pairs.some(([old])=>js.split(old).length!==2)){
  console.warn('RD_CARE_EXECUTIVE_NAV_ANCHOR_MISSING');return js;
 }
 for(const [before,after] of pairs)js=js.replace(before,after);
 return js+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
