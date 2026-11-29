'use strict';
// LIVE-only presentation counters. Read numbers from role-authorized endpoints;
// never present historical notification totals as "unread".
const MARK='RD_CARE_MENU_COUNTERS_V1';
const CSS=String.raw`
.rd-care-menu-badge:not([hidden]){display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#bd263c;color:#fff;font:700 11px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;margin-inline-start:5px;vertical-align:middle;box-shadow:0 0 0 2px #fff}
.rd-sidebar-link .rd-care-menu-badge{margin-inline-start:auto;flex-shrink:0}
.rd-mobile-bar button,.rd-mobile-sheet-grid button,.rd-portal-bottom button{position:relative}
.rd-mobile-bar .rd-care-menu-badge,.rd-portal-bottom .rd-care-menu-badge{position:absolute;top:2px;right:3px;margin:0;pointer-events:none}
.rd-mobile-sheet-grid .rd-care-menu-badge{margin-inline-start:5px}
@media(max-width:390px){.rd-mobile-bar .rd-care-menu-badge,.rd-portal-bottom .rd-care-menu-badge{top:0;right:0;font-size:10px;height:17px;min-width:17px}}
`;
function patch(name,source){
 let s=String(source);
 if(!['app.js','portal-ui.js','navigation-ui.js','mobile-nav.js'].includes(name))return s;
 if(s.includes(MARK))return s;
 const swap=(a,b)=>{if(s.split(a).length!==2){console.warn('RD_CARE_BADGE_LAYOUT_VARIANT_'+name);return false}s=s.replace(a,b);return true};
 if(name==='portal-ui.js'){
  const a='<span class="rd-portal-nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>';
  const b='<span class="rd-portal-nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>'+
   '${id===\'messages\'&&Number(state.messageUnread)>0?\'<span class="rd-care-menu-badge" aria-label="ข้อความยังไม่อ่าน \'+Math.min(99,Math.floor(Number(state.messageUnread)))+\' รายการ">\'+(Number(state.messageUnread)>99?\'99+\':Math.floor(Number(state.messageUnread)))+\'</span>\':\'\'}';
  if(!swap(a,b))return source;
 }else if(name==='navigation-ui.js'){
  const a="export function renderSidebarNavigation(navs,current){";
  const b="export function renderSidebarNavigation(navs,current,counts={}){";
  if(!swap(a,b))return source;
  const k="'<span class=\"rd-sidebar-label\">'+label+'</span></button>';";
  const v="'<span class=\"rd-sidebar-label\">'+label+'</span>'+\n"+
   "    ((Number(counts[id])||0)>0?'<span class=\"rd-care-menu-badge\" data-rd-menu-count=\"'+id+'\" aria-label=\"รอตรวจสอบ '+Math.floor(Number(counts[id]))+' รายการ\">'+(Number(counts[id])>99?'99+':Math.floor(Number(counts[id])))+'</span>':'<span class=\"rd-care-menu-badge\" data-rd-menu-count=\"'+id+'\" hidden></span>')+'</button>';";
  if(!swap(k,v.replace('\\n','\n')))return source;
 }else if(name==='mobile-nav.js'){
  if(!swap('export function mobileMarkup({navs,user,active,pending=0}){','export function mobileMarkup({navs,user,active,pending=0,counts={}}){'))return source;
  const a="  ${id==='notifications'&&pending>0?";
  const b="  ${(id==='alerts'||id==='advisorCenter')?\x60<span class=\"rd-care-menu-badge\" data-rd-menu-count=\"\x24{id}\" \\x24{Number(counts[id])>0?'':'hidden'} aria-label=\"รอตรวจสอบ \\x24{Math.floor(Number(counts[id])||0)} รายการ\">\\x24{Number(counts[id])>99?'99+':Math.floor(Number(counts[id])||0)}\\x60</span>\x60:''}\n  ${id==='notifications'&&pending>0?";
  // Use direct syntactically readable template source to avoid nested escaping.
  const b2=[
   "  ${(id==='advisorCenter'||id==='alerts')?\x60<span class=\"rd-care-menu-badge\" data-rd-menu-count=\"\x24{id}\" \\x24{Number(counts[id])>0?'':'hidden'} aria-label=\"รอตรวจสอบ \\x24{Math.floor(Number(counts[id])||0)} รายการ\">\\x24{Number(counts[id])>99?'99+':Math.floor(Number(counts[id])||0)}</span>\x60:''}",
   "  ${id==='notifications'&&pending>0?"
  ].join('\n').replaceAll('\\x24','\x24');
  if(!swap(a,b2))return source;
  const k="<span aria-hidden=\"true\">${icon}</span><span>${esc(label)}</span>";
  const v="<span aria-hidden=\"true\">${icon}</span><span>${esc(label)}</span>"+
   "${(id==='advisorCenter'||id==='alerts')?\x60<span class=\"rd-care-menu-badge\" data-rd-menu-count=\"\x24{id}\" \\x24{Number(counts[id])>0?'':'hidden'}>\\x24{Number(counts[id])>99?'99+':Math.floor(Number(counts[id])||0)}</span>\x60:''}".replaceAll('\\x24','\x24');
  if(!swap(k,v))return source;
 }else if(name==='app.js'){
  // A count is a pending advisor-review count, never a "new notification" total.
  if(!swap(" const sidebar=renderSidebarNavigation(navs,state.tab);",
   " if(state.menuBadgeUser!==state.user?.id)state.menuPending=0;\n const badgeCounts={advisorCenter:Math.max(0,Number(state.menuPending||0)),alerts:Math.max(0,Number(state.menuPending||0))};\n const sidebar=renderSidebarNavigation(navs,state.tab,badgeCounts);"))return source;
  if(!swap("pending:Number(state.stats?.alerts||0)})","pending:0,counts:badgeCounts})"))return source;
  if(!swap(" state.stats=overview;"," state.stats=overview;void rdRefreshMenuPending();"))return source;
  if(!swap("const referenceCache=createRequestCache();",
   "const referenceCache=createRequestCache();\n"+
   "let rdMenuLoadSerial=0;\n"+
   "async function rdRefreshMenuPending(){\n"+
   " if(!state.user)return;const serial=++rdMenuLoadSerial;\n"+
   " if(state.menuBadgeUser!==state.user.id){state.menuPending=0;state.menuBadgeUser=state.user.id;}\n"+
   " try{const latest=await api('/api/alerts/count');\n"+
   " if(serial!==rdMenuLoadSerial||!state.user)return;\n"+
   " state.menuPending=Number.isSafeInteger(Number(latest?.pending))&&Number(latest.pending)>0?Number(latest.pending):0;\n"+
   " document.querySelectorAll('[data-rd-menu-count=\"advisorCenter\"],[data-rd-menu-count=\"alerts\"]').forEach(el=>{\n"+
   "  const n=state.menuPending;el.hidden=!n;el.textContent=n>99?'99+':String(Math.floor(n));\n"+
   "  el.setAttribute('aria-label','รอตรวจสอบ '+Math.floor(n)+' รายการ');\n"+
   " });\n"+
   " }catch{/* Keep existing count rather than invent one. */}\n"+
   "}"))return source;
  if(!swap(" scorePopup.close();if(tab!=='lateGate')lateGate.destroy();portalAdminUI?.cancel();state.tab=tab;",
   " scorePopup.close();if(tab!=='lateGate')lateGate.destroy();portalAdminUI?.cancel();state.tab=tab;\n if(tab!=='dashboard'&&typeof rdRefreshMenuPending==='function')void rdRefreshMenuPending();"))return source;
  // Update the badge after a successful adviser review without changing tabs.
  if(!swap("toast('บันทึกผลการตรวจสอบแล้ว');await loadAdvisorCenter();",
   "toast('บันทึกผลการตรวจสอบแล้ว');await loadAdvisorCenter();void rdRefreshMenuPending();"))return source;
  if(!swap("toast('บันทึกผลการตรวจสอบแล้ว');await loadAlerts()}",
   "toast('บันทึกผลการตรวจสอบแล้ว');await loadAlerts();void rdRefreshMenuPending()}"))return source;
 }
 return s+'\n/* '+MARK+' */\n';
}
module.exports={patch,CSS,MARK};
