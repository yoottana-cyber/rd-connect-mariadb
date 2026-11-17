'use strict';
// RD Care Tailwind visual refresh: style the existing staff shell in LIVE only.
// Keep every original button, data-tab, search field, role and PWA control.
// The .rd-tw-polished opt-in class scopes the accompanying CSS to staff UI.
const MARK='RD_CARE_TAILWIND_SHELL_V2';
const OLD='<main class="shell rd-shell">';
const NEW='<main class="shell rd-shell rd-tw-polished tw:font-sarabun tw:min-w-0">';
function patch(name,input){
 const js=String(input);
 if(name!=='app.js'||js.includes(MARK))return js;
 if(js.split(OLD).length!==2||
    !js.includes('class="rd-sidebar"')||
    !js.includes('class="rd-workspace"')||
    !js.includes('id="rdMenuSearch"')||
    !js.includes('id="sidebarToggle"')||
    !js.includes('data-tab="')){
  console.warn('RD_CARE_TW_SHELL_LAYOUT_VARIANT');
  return js;
 }
 return js.replace(OLD,NEW)+'\n/* '+MARK+' */\n';
}
module.exports={patch,MARK};
