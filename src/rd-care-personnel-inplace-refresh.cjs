'use strict';
// UI-only adapter; never changes the archived original admin-settings.js.
// Refresh the existing Admin > People subtab after a personnel profile save,
// instead of reloading the entire RD Care app and landing on Dashboard.
const MARK='RD_CARE_PERSONNEL_INPLACE_REFRESH_V1';
const ANCHOR=' return {render,open:id=>{if(adminTabs.some(t=>t.id===id))tab=id;render()}};';
function patch(name,source){
 const js=String(source);
 if(name!=='admin-settings.js'||js.includes(MARK))return js;
 if(js.split(ANCHOR).length!==2||!js.includes('reload:loadAdmin')) {
  // The originating app.js passes reload:loadAdmin, not this module.
  if(js.split(ANCHOR).length!==2)throw Error('rd_personnel_inplace_admin_settings_changed');
 }
 const handler=`
 // ${MARK}: preserve tab=people, editUserId, search and filters across saves.
 document.addEventListener('rd:personnel-profile-saved',event=>{
  if(tab!=='people'||!editUserId||
   String(editUserId)!==String(event.detail?.accountId)||
   !document.getElementById('adminPersonnelEdit'))return;
  event.preventDefault(); // Signal to the add-on that refresh is available.
  const previous=document.getElementById('settingsPersonEdit');
  const previousTop=previous?.getBoundingClientRect().top;
  void safeRun(async()=>{
   await reload(); // Refresh state.users from the real API; do not leave Admin.
   const current=document.getElementById('settingsPersonEdit');
   if(current&&typeof previousTop==='number'){
    window.scrollBy(0,current.getBoundingClientRect().top-previousTop);
   }
  });
 });
`;
 return js.replace(ANCHOR,handler+ANCHOR);
}
module.exports={patch,MARK,ANCHOR};
