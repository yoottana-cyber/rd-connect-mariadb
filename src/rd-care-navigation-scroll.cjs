'use strict';
/*
 * LIVE-only staff navigation enhancement. Preserve the original archived UI
 * and all tab data / attendance guards. Scroll only on a confirmed tab change,
 * never on redraws, date filters, saves, or a rejected unsaved-attendance exit.
 * Student/guardian portal navigation already scrolls via setPortalView(...,true).
 */
const MARKER='/* RD_CARE_STAFF_NAV_SCROLL_TOP_V1 */';
const TARGET="portalAdminUI?.cancel();state.tab=tab;";
function patch(name,source){
 const js=String(source);
 if(name!=='app.js'||js.includes(MARKER))return js;
 const guard="if(!confirmAttendanceExit())return;";
 const previous="const previousTab=state.tab;";
 if(!js.includes(guard)||!js.includes(previous)||!js.includes(TARGET)){
  console.warn('RD_CARE_NAV_SCROLL_ANCHOR_MISSING');
  return js;
 }
 if(!(js.indexOf(guard)<js.indexOf(previous)&&js.indexOf(previous)<js.indexOf(TARGET))){
  console.warn('RD_CARE_NAV_SCROLL_ORDER_MISMATCH');
  return js;
 }
 return js.replace(TARGET,TARGET+'\n'+
  ' '+MARKER+'\n'+
  " if(previousTab!==tab&&typeof window.scrollTo==='function')window.scrollTo(0,0);");
}
module.exports={patch,MARKER};
