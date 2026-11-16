'use strict';
// Add keyboard focus containment to the existing mobile sheet without
// changing its role-based menus, event IDs or saved login state.
function patch(name,source){
 const text=String(source);
 if(name!=='mobile-nav.js'||text.includes('RD_CARE_MOBILE_FOCUS_TRAP_V1'))return text;
 const old=" sheet?.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)});";
 if(text.split(old).length!==2){
  console.warn('RD_CARE_MOBILE_FOCUS_ANCHOR_MISSING');
  return text;
 }
 const next=[
  " // RD_CARE_MOBILE_FOCUS_TRAP_V1",
  " sheet?.addEventListener('keydown',e=>{",
  "  if(e.key==='Escape'){e.preventDefault();toggle(false);return;}",
  "  if(e.key!=='Tab'||sheet.hidden)return;",
  "  const items=[...sheet.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex=\\\"-1\\\"])')]",
  "   .filter(el=>!el.hidden&&el.getAttribute('aria-hidden')!=='true');",
  "  if(!items.length){e.preventDefault();sheet.focus();return;}",
  "  const first=items[0],last=items[items.length-1];",
  "  if(e.shiftKey&&(document.activeElement===first||!sheet.contains(document.activeElement))){",
  "   e.preventDefault();last.focus();",
  "  }else if(!e.shiftKey&&(document.activeElement===last||!sheet.contains(document.activeElement))){",
  "   e.preventDefault();first.focus();",
  "  }",
  " });"
 ].join('\n');
 return text.replace(old,next);
}
module.exports={patch};
