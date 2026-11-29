'use strict';
// LIVE badge augmentation for the existing staff navigation system.
// A badge counts real, non-void truancy incidents in the most recent 30 days.
// It is NOT an unread notification count and never changes another badge.
const MARK='RD_CARE_TRUANCY_REPORT_BADGE_V1';
function patch(name,input){
 let source=String(input);
 if(source.includes(MARK))return source;
 if(name==='mobile-nav.js'){
  const old="(id==='advisorCenter'||id==='alerts')";
  if(source.split(old).length!==3){
   console.warn('RD_CARE_TRUANCY_MOBILE_BADGE_VARIANT');return input;
  }
  source=source.replaceAll(old,"(id==='advisorCenter'||id==='alerts'||id==='truancyReport')");
  return source+'\n/* '+MARK+' */\n';
 }
 if(name!=='app.js')return source;
 const hook="let rdMenuLoadSerial=0;";
 const add=[
  "let rdTruancyBadgeSerial=0;",
  "async function rdRefreshTruancyReportCount(){",
  " const userId=state.user?.id;",
  " const serial=++rdTruancyBadgeSerial;",
  " if(!userId||!state.truancyReportAccess?.allowed){",
  "  state.truancyReportCount=0;return;",
  " }",
  " try{",
  "  const latest=await api('/api/truancy-report/count',{timeoutMs:9000});",
  "  if(serial!==rdTruancyBadgeSerial||String(state.user?.id)!==String(userId))return;",
  "  const count=Number(latest?.count);",
  "  if(latest?.read_only!==true||!Number.isSafeInteger(count)||count<0)return;",
  "  state.truancyReportCount=count;",
  "  document.querySelectorAll('[data-rd-menu-count=\"truancyReport\"]').forEach(el=>{",
  "   el.hidden=count===0;",
  "   el.textContent=count>99?'99+':String(count);",
  "   el.setAttribute('aria-label','หนีเรียนใน 30 วันที่ผ่านมา '+count+' เหตุการณ์');",
  "  });",
  " }catch{/* Do not fabricate numbers if the counter is unavailable. */}",
  "}",
  "// Reopen the app after a background Push: refresh without polling or writes.",
  "document.addEventListener('visibilitychange',()=>{",
  " if(document.visibilityState==='visible')void rdRefreshTruancyReportCount();",
  "});"
 ].join('\n');
 const edits=[
  [hook,hook+'\n'+add],
  ["state.user=me.user;state.rooms=rooms.items;",
   "state.user=me.user;state.rooms=rooms.items;\n"+
   " if(state.truancyBadgeUser!==state.user?.id){\n"+
   "  state.truancyReportCount=0;state.truancyBadgeUser=state.user?.id;\n"+
   " }"],
  ["const badgeCounts={advisorCenter:Math.max(0,Number(state.menuPending||0)),alerts:Math.max(0,Number(state.menuPending||0))};",
   "const badgeCounts={advisorCenter:Math.max(0,Number(state.menuPending||0)),alerts:Math.max(0,Number(state.menuPending||0)),truancyReport:Math.max(0,Number(state.truancyReportCount||0))};"],
  ["state.stats=overview;void rdRefreshMenuPending();",
   "state.stats=overview;void rdRefreshMenuPending();void rdRefreshTruancyReportCount();"],
  ["if(tab!=='dashboard'&&typeof rdRefreshMenuPending==='function')void rdRefreshMenuPending();",
   "if(tab!=='dashboard'&&typeof rdRefreshMenuPending==='function')void rdRefreshMenuPending();\n if(typeof rdRefreshTruancyReportCount==='function')void rdRefreshTruancyReportCount();"],
  ["window.addEventListener('focus',()=>{void renewStaffRememberedSession()});",
   "window.addEventListener('focus',()=>{void renewStaffRememberedSession();void rdRefreshTruancyReportCount()});"]
 ];
 if(edits.some(([old])=>source.split(old).length!==2)){
  console.warn('RD_CARE_TRUANCY_APP_BADGE_VARIANT');return input;
 }
 for(const [old,next] of edits)source=source.replace(old,next);
 return source+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
