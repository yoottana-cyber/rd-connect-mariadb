'use strict';
/* Staff-only face camera pilot adapter — explicitly opt-in, no biometric template,
 * no automated identity matching and no attendance write endpoint.
 * Patch the served LIVE app, never legacy-original-web/app.js on disk. */
const MARK='/* RD_CARE_FACE_CAMERA_PILOT_V1 */';
const ACCESS="(state.user?.role==='admin'||state.user?.role==='affairs'||Number(state.user?.student_affairs)===1)";
const ADMIN_ACCESS="(state.user?.role==='admin')";
const NAV="const navs=[['dashboard','หน้าหลัก','🏠'],";
const ALLOWED_STAFF_TAB=" return staffNavigationItems().some(([id])=>id===normalized);";
const SHOW=" if(tab==='dashboard')return loadDashboard();";
const CLEANUP=" if(!confirmAttendanceExit())return; // Even re-opening the current tab must not discard edits.";
const BOOT=" if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'){";
// The Executive LIVE adapter extends the authorized startup tabs first.
const BOOT_EXEC=" if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'||\n (requested==='executive'&&state.executiveAllowed)){";
function patch(name,input,enabled=false,productionEnrollment=false,productionRecognition=false,cameraOnly=false,dailyStore=false,gateIds=""){
 const source=String(input);
 if(name!=='app.js'||!enabled||source.includes(MARK))return source;
 const access=cameraOnly||productionEnrollment?ADMIN_ACCESS:(enabled==='admin'?ADMIN_ACCESS:ACCESS);
 const menuTitle=cameraOnly&&dailyStore?'ลงทะเบียนใบหน้า':cameraOnly?'RD Face Key • กล้อง':productionEnrollment?'ลงทะเบียนใบหน้านักเรียน':'ทดลองกล้องสแกนใบหน้า';
 const boot=source.includes(BOOT_EXEC)?BOOT_EXEC:BOOT;
 const anchors=[NAV,SHOW,CLEANUP,boot,ALLOWED_STAFF_TAB];
 const missing=anchors.filter(x=>source.split(x).length!==2);
 if(missing.length){
  console.warn('RD_FACE_PILOT_ADAPTER_SKIPPED',missing.map(x=>x.slice(0,44)).join('|'));
  return source;
 }
 let out=source.replace(NAV,NAV+
  "...("+access+"?[['facePilot','"+menuTitle+"','📷']]:[]),");
 // The earlier role-aware navigation guard snapshots the menu before this
 // optional pilot entry is appended. Permit only this route using the same
 // role expression used by the visible menu and pilot page handler.
 out=out.replace(ALLOWED_STAFF_TAB,
  " if(tab==='facePilot')return "+access+";\n"+ALLOWED_STAFF_TAB);
 out=out.replace(CLEANUP,CLEANUP+
  "\n window.RDFacePilot?.stop?.(); // Release camera before switching staff pages.");
 out=out.replace(boot,boot===BOOT_EXEC?
  boot.replace("requested==='lateGate'||", "requested==='lateGate'||requested==='facePilot'||"):
  boot.replace("lateGate'){", "lateGate'||requested==='facePilot'){"));
 if(cameraOnly&&dailyStore){
  const ids=String(gateIds||'').split(',').map(x=>x.trim()).filter(x=>/^[1-9]\d*$/.test(x));
  const gateAccess="(state.user?.role==='admin'||"+JSON.stringify(ids)+".includes(String(state.user?.id)))";
  out=out.replace(NAV,NAV+"...("+gateAccess+"?[['schoolGate','สแกนเข้าโรงเรียน','🏫']]:[]),");
  out=out.replace(ALLOWED_STAFF_TAB," if(tab==='schoolGate')return "+gateAccess+";\n"+ALLOWED_STAFF_TAB);
  out=out.replace("requested==='facePilot'","requested==='schoolGate'||requested==='facePilot'");
  out=out.replace(SHOW,[
   " if(tab==='schoolGate'){",
   "  if(!"+gateAccess+")return loadDashboard();",
   "  mount('<section class=\"card stack\"><h2>สแกนเข้าโรงเรียน</h2><p>สแกนพร้อมกันได้สูงสุด 4 คนต่อกล้อง กรุณาหันหน้าเข้ากล้อง ระบบค้นหาจากทุกห้องที่ลงทะเบียนใบหน้าไว้</p><div id=\"rdGateAnchor\"></div></section>');",
   "  return window.RDFaceDaily.gate({anchor:document.getElementById('rdGateAnchor'),active:()=>state.tab==='schoolGate',request:(action,body={})=>api('/api/school-gate/'+action,{method:'POST',body})});",
   " }",SHOW
  ].join('\n'));
 }
 if(cameraOnly){
  out=out.replace(SHOW,[
   " if(tab==='facePilot'){",
   "  if(!"+ADMIN_ACCESS+"){state.tab='dashboard';toast('เฉพาะผู้ดูแลระบบ',true);return loadDashboard()}",
   "  mount('<section id=\"rdFacePilotRoot\" aria-label=\"RD Face Key\"></section>');",
   ...(dailyStore?[
    "  const root=document.getElementById('rdFacePilotRoot');",
   ]:[]),
   (dailyStore?"  const openLegacy=()=>{root.replaceChildren();return window.RDFacePilot.open({host:root,":"  if(typeof window.RDFacePilot?.open==='function')return window.RDFacePilot.open({host:document.getElementById('rdFacePilotRoot'),")+"openDaily:()=>safeRun(()=>showTab('attendance')),openLateQr:()=>safeRun(()=>showTab('lateGate')),"+
   (productionEnrollment?[
    "search:query=>api('/api/legacy-preview/student-search?query='+encodeURIComponent(query)),",
    "enrollment:{status:id=>api('/api/face-enrollment/status?student_id='+encodeURIComponent(id)),",
    "register:body=>api('/api/face-enrollment/register',{method:'POST',body}),",
    "preview:id=>api('/api/face-enrollment/preview?student_id='+encodeURIComponent(id)),",
    "approve:body=>api('/api/face-enrollment/approve',{method:'POST',body}),",
    "revoke:body=>api('/api/face-enrollment/revoke',{method:'POST',body})}"
   ].join(''):"")+
   "});",
   ...(dailyStore?[
    "  };",
    "  return window.RDFaceDaily.manage({root,rooms:state.rooms,openLegacy,rosterFor:id=>api('/api/students?classroom_id='+encodeURIComponent(id)+'&date='+dateToday()),storeFor:(id,action,body)=>api('/api/daily-face/'+action,{method:'POST',body:{...body,classroom_id:id}})});"
   ]:[]),
   "  toast('ไม่พบไฟล์กล้อง FaceAPI',true);return;",
   " }",SHOW
  ].join('\n'));
  return out+'\n'+MARK+'\n';
 }
 const recognitionRows=productionRecognition?[
 "    recognition:state.user?.role==='admin'?{",
 "     status:id=>api('/api/face-recognition/status'+(id==null?'':'?student_id='+encodeURIComponent(id))),",
 "     reference:body=>api('/api/face-recognition/reference',{method:'POST',body}),",
 "     enroll:body=>api('/api/face-recognition/enroll',{method:'POST',body}),",
 "     match:body=>api('/api/face-recognition/match',{method:'POST',body}),",
 "     matchBatch:body=>api('/api/face-recognition/match-batch',{method:'POST',body}),",
 "     revoke:body=>api('/api/face-recognition/revoke',{method:'POST',body})",
 "    }:null,"
 ]:[];
 out=out.replace(SHOW,[
 " if(tab==='facePilot'){",
 "  if(!"+access+"){",
 "   state.tab='dashboard';toast('เฉพาะเจ้าหน้าที่ที่ได้รับสิทธิ์',true);return loadDashboard();",
 "  }",
 "  mount('<section id=\"rdFacePilotRoot\" class=\"rd-face-pilot\" aria-label=\"ทดลองกล้องตรวจจับใบหน้า\"></section>');",
 "  if(typeof window.RDFacePilot?.open==='function')",
 "   return window.RDFacePilot.open({",
 "    host:document.getElementById('rdFacePilotRoot'),",
 "    search:query=>api('/api/legacy-preview/student-search?query='+encodeURIComponent(query)),",
 "    enrollment:state.user?.role==='admin'?{",
 "     status:id=>api('/api/face-enrollment/status?student_id='+encodeURIComponent(id)),",
 "     register:body=>api('/api/face-enrollment/register',{method:'POST',body}),",
 ...(productionRecognition?["     registerReady:body=>api('/api/face-recognition/register-ready',{method:'POST',body}),"]:[]),
 "     preview:id=>api('/api/face-enrollment/preview?student_id='+encodeURIComponent(id)),",
 "     approve:body=>api('/api/face-enrollment/approve',{method:'POST',body}),",
 "     revoke:body=>api('/api/face-enrollment/revoke',{method:'POST',body})",
 "    }:null,",
 ...recognitionRows,
 "   });",
 "  toast('ไม่พบส่วนเสริมกล้องทดลอง กรุณาตรวจไฟล์ติดตั้ง',true);return;",
 " }",
 SHOW
 ].join('\n'));
 return out+'\n'+MARK+'\n';
}
module.exports={patch,MARK,ACCESS,ADMIN_ACCESS,NAV,SHOW,CLEANUP,BOOT,BOOT_EXEC,ALLOWED_STAFF_TAB};
