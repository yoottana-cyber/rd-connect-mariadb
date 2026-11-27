'use strict';
/* RD Care MOBILE_BOTTOM_VIEWPORT_V2
 * No visualViewport correction and no cumulative offsets. On some iPhones
 * browser toolbar/scroll changes made that approach lift the bar mid-page.
 *
 * The staff shell may contain transforms/paint containment from optional
 * skins. Move the EXISTING mobile controls to body so position:fixed has a
 * stable containing block, while preserving all already attached listeners.
 *
 * Keep portal navigation INSIDE its original #app root: portal-ui.js queries
 * that root to toggle active items. It is stabilized by CSS bottom:0 only.
 */
(()=>{
 let started=false,pending=false;
 const floating={bar:null,shade:null,sheet:null};
 const selectors={
  bar:'.rd-mobile-bar',
  shade:'.rd-mobile-shade',
  sheet:'.rd-mobile-sheet'
 };
 function clear(){
  for(const key of Object.keys(floating)){
   const old=floating[key];
   if(old&&old.parentNode===document.body)old.remove();
   floating[key]=null;
  }
 }
 function arrange(){
  pending=false;
  const app=document.getElementById('app');
  const body=document.body;
  if(!app||!body){clear();return}
  const shell=app.querySelector('.rd-shell');
  if(!shell){clear();return}
  for(const [key,selector] of Object.entries(selectors)){
   const current=shell.querySelector(selector);
   const old=floating[key];
   if(!current)continue; // A moved node is no longer inside #app.
   if(old&&old!==current&&old.parentNode===body)old.remove();
   // Adopt rather than clone: all existing click/focus handlers survive.
   body.appendChild(current);
   floating[key]=current;
  }
 }
 function schedule(){
  if(pending)return;
  pending=true;
  // Observer fires after app.js has attached its button event handlers.
  Promise.resolve().then(arrange);
 }
 function start(){
  if(started)return;
  started=true;
  const app=document.getElementById('app');
  if(!app||typeof MutationObserver!=='function')return;
  new MutationObserver(schedule).observe(app,{childList:true,subtree:true});
  schedule();
 }
 if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();
