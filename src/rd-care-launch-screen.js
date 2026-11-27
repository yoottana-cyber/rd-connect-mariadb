'use strict';
/* RD Care startup recovery. Never postpone app boot, fade login, or touch auth.
 * On a broken module load the loading state must not remain inert forever.
 */
(()=>{
 const startup=document.getElementById('rdLaunchScreen');
 if(!startup)return;
 const retry=startup.querySelector('.rd-launch-retry');
 const status=startup.querySelector('[data-rd-launch-status]');
 if(!retry||!status)return;
 retry.addEventListener('click',()=>window.location.reload());
 window.setTimeout(()=>{
  // If app.js / portal-entry.js already rendered, their #app replacement
  // detached this placeholder. Never cover the real page.
  if(!startup.isConnected||startup.parentElement?.id!=='app')return;
  status.textContent='การเชื่อมต่อใช้เวลานานกว่าปกติ';
  retry.hidden=false;
 },12000);
})();
