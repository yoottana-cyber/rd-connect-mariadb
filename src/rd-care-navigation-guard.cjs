'use strict';
// Navigation is presentation-only. All sensitive data/operations MUST still be
// authorized by the MariaDB API. Keep the served original source intact.
const STAFF_MARK='RD_CARE_STAFF_NAV_GUARD_V1';
const MOBILE_MARK='RD_CARE_STAFF_MOBILE_NAV_V1';

function patchStaffNavigation(input){
 const source=String(input);
 if(source.includes(STAFF_MARK))return source;
 const begin=source.indexOf(' const navs=[',source.indexOf('function chrome(content){'));
 const end=source.indexOf(';\n const sidebar=',begin);
 const dispatch="async function showTab(tab,{preserveDate=false}={}){\n";
 const quick="const shortcuts=items=>items.map(([tab,icon,title,desc,tone])=>";
 if(begin<0||end<begin||!source.includes(dispatch)||!source.includes(quick)){
  console.warn('RD_STAFF_NAV_LAYOUT_VARIANT');
  return source;
 }
 // Derive ALL visible pages and shortcut authorization from precisely the
 // SAME role-aware nav expression, rather than maintaining two permissions lists.
 const menuExpression=source.slice(begin+' const navs='.length,end);
 if(!menuExpression.includes("['dashboard'")||!menuExpression.includes("state.user?.role==='admin'"))
  return source;
 const helper=[
  'function staffNavigationItems(){return '+menuExpression+';}',
  'function allowedStaffTab(tab){',
  ' if(typeof tab!==\'string\')return false;',
  " const normalized=tab==='periodCheckin'?'periodAttendance':",
  "  tab==='portalAccounts'?'portalStudentAccounts':tab;",
  ' return staffNavigationItems().some(([id])=>id===normalized);',
  '}'
 ].join('\n')+'\n';
 // Retain the byte-for-byte legacy chrome() nav expression: existing
 // menu discovery and the notification test harness depend on its shape.
 let out=source;
 const chromeIndex=out.indexOf('function chrome(content){');
 if(chromeIndex<0)return source;
 out=out.slice(0,chromeIndex)+helper+out.slice(chromeIndex);
 const guarded=dispatch+
  " if(typeof allowedStaffTab==='function'&&!allowedStaffTab(tab)){\n"+
  "  toast('บัญชีนี้ไม่มีสิทธิ์หรือไม่มีเมนูที่เลือก กรุณาเปิดจากเมนูหลัก',true);\n"+
  "  return;\n"+
  " }\n";
 out=out.replace(dispatch,guarded);
 // A hidden/unsupported route should never be presented as a quick action.
 out=out.replace(quick,
  'const shortcuts=items=>items.filter(([tab])=>allowedStaffTab(tab)).map(([tab,icon,title,desc,tone])=>');
 return out+'\n/* '+STAFF_MARK+' */\n';
}

function patchMobileNavigation(input){
 const source=String(input);
 if(source.includes(MOBILE_MARK))return source;
 const navLine=" const bottom=\`<nav class=\"rd-mobile-bar\" aria-label=\"เมนูหลักบนมือถือ\">";
 const buttonLoop="\${buttons.map(([id,label,icon],i)=>";
 if(!source.includes(navLine)||!source.includes(buttonLoop)){
  console.warn('RD_STAFF_MOBILE_LAYOUT_VARIANT');return source;
 }
 // Do not offer a fixed bar item if the role-filtered sidebar does not have it.
 let out=source.replace(navLine,
  " const granted=new Set(navs.map(([id])=>id));\n"+
  " const visibleButtons=buttons.filter(([id])=>granted.has(id));\n"+
  navLine);
 out=out.replace(buttonLoop,
  "\${visibleButtons.map(([id,label,icon],i)=>");
 // Stop relying on the index for the colored primary button: filtering may
 // change indices for roles with narrower access.
 out=out.replace("i===2?'rd-mobile-primary':''","id===primary?'rd-mobile-primary':''");
 return out+'\n/* '+MOBILE_MARK+' */\n';
}
module.exports={patchStaffNavigation,patchMobileNavigation,STAFF_MARK,MOBILE_MARK};
