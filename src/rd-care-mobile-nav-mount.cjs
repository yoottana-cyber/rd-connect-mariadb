'use strict';
/*
 RD Care mobile navigation v3 — attach the original, already-bound staff
 controls synchronously within app.js mount(). Previous observer-driven
 adoption raced with the app's event binding and tab redraw. The guardian /
 student portal stays fully inside #app and is never patched here.
 No API, permission, attendance, database or archived RAR changes.
*/
const MARK='/* RD_CARE_MOBILE_NAV_MOUNT_V3 */';
const SOURCE_MOUNT='function mount(content){';
const SOURCE_BIND=' bindMobileMenu({install:()=>pwaTools.install(),logout,safeRun});';
const SOURCE_LOGIN='function renderLogin(){';
const SOURCE_LATE='function renderStudentLate(){';
const FUNCTIONS=`
function rdCareRemoveMobileFloatingV3(){
 for(const selector of ['body > .rd-mobile-bar','body > .rd-mobile-shade','body > .rd-mobile-sheet']){
  // These exact classes are owned by the legacy staff shell. Remove all
  // stale instances, including an old V2 bar from a cached PWA release.
  for(const node of document.querySelectorAll(selector))node.remove();
 }
}
function rdCareAttachMobileFloatingV3(){
 const shell=document.querySelector('#app .rd-shell');
 if(!shell)return;
 // Move the SAME elements after bindMobileMenu attaches its handlers.
 // Body is a stable containing block for position:fixed in Safari.
 for(const selector of ['.rd-mobile-bar','.rd-mobile-shade','.rd-mobile-sheet']){
  const node=shell.querySelector(selector);
  if(node){
   node.dataset.rdCareFloating='v3';
   document.body.appendChild(node);
  }
 }
}
`;
function patch(name,input){
 const source=String(input);
 if(name!=='app.js'||source.includes(MARK))return source;
 if([SOURCE_MOUNT,SOURCE_BIND,SOURCE_LOGIN,SOURCE_LATE].some(anchor=>source.split(anchor).length!==2)){
  console.warn('RD_CARE_MOBILE_NAV_V3_MOUNT_ANCHOR_CHANGED');
  return source;
 }
 let out=source;
 out=out.replace(SOURCE_MOUNT,SOURCE_MOUNT+'\n rdCareRemoveMobileFloatingV3();');
 out=out.replace(SOURCE_BIND,SOURCE_BIND+'\n rdCareAttachMobileFloatingV3();');
 out=out.replace(SOURCE_LOGIN,SOURCE_LOGIN+'\n rdCareRemoveMobileFloatingV3();');
 out=out.replace(SOURCE_LATE,SOURCE_LATE+'\n rdCareRemoveMobileFloatingV3();');
 return out+'\n'+FUNCTIONS+'\n'+MARK+'\n';
}
module.exports={MARK,patch};
