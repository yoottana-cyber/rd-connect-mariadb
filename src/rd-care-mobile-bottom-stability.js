'use strict';
/* RD Care MOBILE_BOTTOM_VIEWPORT_V1
 * Browser toolbar and virtual keyboard can move the visual viewport independently
 * from the CSS viewport. Correct only measured footer drift; no scroll lock,
 * event interception, rerender or change to mobile navigation event handlers.
 */
(()=>{
 const root=document.documentElement;
 const vv=window.visualViewport;
 if(!root||!vv||typeof window.requestAnimationFrame!=='function')return;
 let frame=0,offset=0,active=null;
 function bar(){
  const staff=document.querySelector('#app .rd-shell .rd-mobile-bar');
  if(staff&&window.innerWidth<=780)return staff;
  const portal=document.querySelector('#app .rd-portal-mobile .rd-portal-bottom');
  return portal&&window.innerWidth<=980?portal:null;
 }
 function inputFocused(){
  const element=document.activeElement;
  return !!element&&/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName||'');
 }
 function reset(){
  if(offset!==0){offset=0;root.style.setProperty('--rd-mobile-fixed-offset','0px')}
 }
 function update(){
  frame=0;
  const node=bar();
  if(!node||!node.isConnected){active=null;reset();return}
  if(node!==active){active=node;reset()}
  const rect=node.getBoundingClientRect();
  if(rect.height<1||rect.width<1||vv.height<100)return;
  // Do not raise the bottom bar over form fields when the keyboard is open.
  if(inputFocused()&&vv.height<window.innerHeight*.78){reset();return}
  const visibleBottom=vv.offsetTop+vv.height;
  const drift=rect.bottom-visibleBottom;
  if(!Number.isFinite(drift)||Math.abs(drift)<=2)return;
  // Updating bottom repositions the footer without changing its layout flow.
  const next=Math.max(-10000,Math.min(10000,Math.round(offset+drift)));
  if(next===offset)return;
  offset=next;
  root.style.setProperty('--rd-mobile-fixed-offset',offset+'px');
 }
 function schedule(){
  if(frame)return;
  frame=window.requestAnimationFrame(update);
 }
 const watch=()=>{
  const container=document.getElementById('app')||document.body;
  if(container&&typeof MutationObserver==='function')
   new MutationObserver(schedule).observe(container,{subtree:true,childList:true});
  schedule();
 };
 for(const type of ['resize','scroll'])window.addEventListener(type,schedule,{passive:true});
 for(const type of ['resize','scroll'])vv.addEventListener(type,schedule,{passive:true});
 document.addEventListener('focusin',schedule,{passive:true});
 document.addEventListener('focusout',schedule,{passive:true});
 if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',watch,{once:true});
 else watch();
})();
