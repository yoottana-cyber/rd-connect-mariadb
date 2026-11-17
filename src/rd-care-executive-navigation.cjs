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
   " // A revoked capability disappears at the next staff login/refresh.\n"+
   " state.executiveAllowed=false;\n"+
   " try{const access=await api('/api/executive/access',{timeoutMs:5000});\n"+
   "  state.executiveAllowed=access.allowed===true;\n"+
   " }catch(error){console.warn('RD_EXECUTIVE_ACCESS_UNAVAILABLE',error?.errorCode||'unavailable')}"],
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
