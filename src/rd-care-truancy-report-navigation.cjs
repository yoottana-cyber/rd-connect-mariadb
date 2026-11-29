'use strict';
// LIVE only: insert role-aware truancy report before the staff navigation guard
// captures the allowed menu. Every data call is re-authorized by MariaDB.
const MARK='RD_CARE_TRUANCY_REPORT_NAV_V1';
function patch(input){
 let s=String(input);
 if(s.includes(MARK))return s;
 const pairs=[
  ["import {API_BASE_URL} from './config.js';",
   "import {API_BASE_URL} from './config.js';\n"+
   "import {createTruancyReport} from './truancy-report.js?rd_report=20261129_v1';"],
  ["const studentAffairs=createStudentAffairs({api,mount,safeRun,toast,rooms:()=>state.rooms});",
   "const studentAffairs=createStudentAffairs({api,mount,safeRun,toast,rooms:()=>state.rooms});\n"+
   "const rdTruancyReport=createTruancyReport({api,mount,safeRun,getTab:()=>state.tab,getUser:()=>state.user,dateToday});"],
  ["state.user=me.user;state.rooms=rooms.items;",
   "state.user=me.user;state.rooms=rooms.items;\n"+
   " // The menu is only a hint. The report API always independently checks rooms.\n"+
   " state.truancyReportAccess={allowed:false};\n"+
   " try{state.truancyReportAccess=await api('/api/truancy-report/access',{timeoutMs:3500})}\n"+
   " catch{state.truancyReportAccess={allowed:false}}"],
  ["['advisorCenter','ศูนย์ครูที่ปรึกษา','🧑‍🏫'],",
   "['advisorCenter','ศูนย์ครูที่ปรึกษา','🧑‍🏫'],..."+
   "(state.truancyReportAccess?.allowed?[['truancyReport','รายงานนักเรียนหนีเรียน','📑']]:[]),"],
  ["if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'){",
   "if(requested==='truancyReport'&&state.truancyReportAccess?.allowed){\n"+
   "  history.replaceState(null,'',location.pathname+'?login=staff'+location.hash);\n"+
   "  await showTab('truancyReport');return;\n"+
   " }\n"+
   " if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'){"],
  ["if(tab==='advisorCenter')return loadAdvisorCenter();",
   "if(tab==='advisorCenter')return loadAdvisorCenter();\n"+
   " if(tab==='truancyReport'){\n"+
   "  if(!state.truancyReportAccess?.allowed){toast('บัญชีนี้ไม่มีสิทธิ์ดูรายงานหนีเรียน',true);return loadDashboard()}\n"+
   "  return rdTruancyReport.load();\n"+
   " }"]
 ];
 if(pairs.some(([old])=>s.split(old).length!==2)){
  console.warn('RD_CARE_TRUANCY_REPORT_NAV_LAYOUT_VARIANT');return input;
 }
 for(const [a,b] of pairs)s=s.replace(a,b);
 return s+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
