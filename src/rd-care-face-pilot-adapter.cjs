'use strict';
/* Staff-only face camera pilot adapter — explicitly opt-in, no biometric template,
 * no automated identity matching and no attendance write endpoint.
 * Patch the served LIVE app, never legacy-original-web/app.js on disk. */
const MARK='/* RD_CARE_FACE_CAMERA_PILOT_V1 */';
const ACCESS="(state.user?.role==='admin'||state.user?.role==='affairs'||Number(state.user?.student_affairs)===1)";
const ADMIN_ACCESS="(state.user?.role==='admin')";
const NAV="const navs=[['dashboard','หน้าหลัก','🏠'],";
const SHOW=" if(tab==='dashboard')return loadDashboard();";
const CLEANUP=" if(!confirmAttendanceExit())return; // Even re-opening the current tab must not discard edits.";
const BOOT=" if(requested==='notifications'||requested==='advisorCenter'||requested==='lateGate'){";
function patch(name,input,enabled=false){
 const source=String(input);
 if(name!=='app.js'||!enabled||source.includes(MARK))return source;
 const access=enabled==='admin'?ADMIN_ACCESS:ACCESS;
 const anchors=[NAV,SHOW,CLEANUP,BOOT];
 const missing=anchors.filter(x=>source.split(x).length!==2);
 if(missing.length){
  console.warn('RD_FACE_PILOT_ADAPTER_SKIPPED',missing.map(x=>x.slice(0,44)).join('|'));
  return source;
 }
 let out=source.replace(NAV,NAV+
  "...("+access+"?[['facePilot','ทดลองกล้องสแกนใบหน้า','📷']]:[]),");
 out=out.replace(CLEANUP,CLEANUP+
  "\n window.RDFacePilot?.stop?.(); // Release camera before switching staff pages.");
 out=out.replace(BOOT,BOOT.replace("lateGate'){", "lateGate'||requested==='facePilot'){"));
 out=out.replace(SHOW,[
 " if(tab==='facePilot'){",
 "  if(!"+access+"){",
 "   state.tab='dashboard';toast('เฉพาะเจ้าหน้าที่ที่ได้รับสิทธิ์',true);return loadDashboard();",
 "  }",
 "  mount('<section id=\"rdFacePilotRoot\" class=\"rd-face-pilot\" aria-label=\"ทดลองกล้องตรวจจับใบหน้า\"></section>');",
 "  if(typeof window.RDFacePilot?.open==='function')",
 "   return window.RDFacePilot.open({",
 "    host:document.getElementById('rdFacePilotRoot'),",
 "    search:query=>api('/api/legacy-preview/student-search?query='+encodeURIComponent(query))",
 "   });",
 "  toast('ไม่พบส่วนเสริมกล้องทดลอง กรุณาตรวจไฟล์ติดตั้ง',true);return;",
 " }",
 SHOW
 ].join('\n'));
 return out+'\n'+MARK+'\n';
}
module.exports={patch,MARK,ACCESS,ADMIN_ACCESS,NAV,SHOW,CLEANUP,BOOT};
