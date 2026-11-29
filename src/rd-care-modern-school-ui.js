/* RD Care Modern School Management UI — presentation only.
 * Uses locally redistributed Lucide SVG data (ISC license).
 * Never changes API calls, role permissions, student records or form handlers.
 */
(function(){
 'use strict';
 const root=document.documentElement;
 root.classList.add('rd-modern-school');
 const GLYPHS=window.__RD_MODERN_LUCIDE_PATHS__||{};
 const NS='http://www.w3.org/2000/svg';
 const MAP=Object.freeze({
  dashboard:'layout-dashboard',attendance:'calendar-check',
  periodAttendance:'clipboard-check',periodCheckin:'clipboard-check',
  myTimetable:'book-open',advisorCenter:'users-round',
  studentAffairs:'heart-handshake',late:'clock-3',lateGate:'scan-line',
  lateStatistics:'chart-column',lateFollowups:'clock-3',
  behavior:'shield-check',scoreMonitor:'chart-no-axes-combined',
  adjustment:'heart-handshake',good:'award',alerts:'circle-alert',
  studentStatistics:'chart-column',adminStudents:'graduation-cap',
  studentPhotos:'camera',studentHistory:'file-text',
  portalStudentAccounts:'graduation-cap',portalGuardianAccounts:'users-round',
  portalGuardianLinks:'users-round',portalAccounts:'users-round',
  admin:'settings-2',schoolSettings:'settings-2',
  timetableAudit:'calendar-check',termSnapshots:'book-open',
  notifications:'bell',truancyReport:'file-text',
  attendanceReports:'chart-column',executive:'layout-dashboard',
  home:'layout-dashboard',account:'user-round',
  truancyHistory:'circle-alert',behaviorHistory:'award',
  messages:'bell',other:'menu',search:'search',
  overview:'layout-dashboard',roster:'graduation-cap',
  lateness:'clock-3',care:'heart-handshake',
  management:'settings-2',follow:'bell',report:'chart-column'
 });
 const desired=(key)=>Object.prototype.hasOwnProperty.call(GLYPHS,key)?key:'file-text';
 function make(name){
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('width','20');svg.setAttribute('height','20');
  svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','1.9');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  svg.classList.add('rd-lucide');
  // The fragment is sourced exclusively from the local, licensed icon manifest.
  svg.innerHTML=GLYPHS[desired(name)]||'';
  return svg;
 }
 function apply(element,name){
  if(!element)return;
  const k=desired(name);
  if(element.dataset.rdModernIcon===k)return;
  if(!GLYPHS[k])return;
  element.dataset.rdModernIcon=k;
  element.replaceChildren(make(k));
 }
 function iconFor(tab){return MAP[tab]||'file-text'}
 function inside(root,selector){return Array.from(root.querySelectorAll(selector))}
 function addQuickSearch(mount){
  const top=mount.querySelector('.rd-shell>.top .user');
  if(top&&!top.querySelector('#rdModernSearchButton')){
   const button=document.createElement('button');
   button.id='rdModernSearchButton';
   button.type='button';
   button.className='rd-modern-search-trigger';
   button.setAttribute('aria-label','ค้นหาเมนูอย่างรวดเร็ว');
   button.title='ค้นหาเมนู (Ctrl+K)';
   button.append(make('search'),document.createTextNode(' ค้นหาเมนู'));
   button.addEventListener('click',focusSearch);
   top.prepend(button);
  }
  const groups=mount.querySelector('.rd-mobile-sheet-groups');
  if(groups&&!groups.querySelector('#rdModernMobileSearch')){
   const label=document.createElement('label');
   label.className='rd-modern-mobile-search';
   label.textContent='ค้นหาเมนู';
   const input=document.createElement('input');
   input.id='rdModernMobileSearch';input.type='search';
   input.autocomplete='off';input.placeholder='พิมพ์เพื่อค้นหาเมนู...';
   input.setAttribute('aria-label','ค้นหาเมนูบนมือถือ');
   label.appendChild(input);groups.prepend(label);
   input.addEventListener('input',()=>{
    const term=input.value.trim().toLocaleLowerCase('th-TH');
    for(const group of groups.querySelectorAll('.rd-mobile-sheet-section')){
     let visible=0;
     for(const button of group.querySelectorAll('button[data-tab]')){
      const match=!term||button.textContent.toLocaleLowerCase('th-TH').includes(term);
      button.hidden=!match;if(match)visible++;
     }
     group.hidden=visible===0;
    }
   });
  }
 }
 function focusSearch(){
  const mount=document.querySelector('#app');if(!mount)return;
  if(window.matchMedia&&window.matchMedia('(max-width:780px)').matches){
   mount.querySelector('#rdOpenMobileMenu')?.click();
   mount.querySelector('#rdModernMobileSearch')?.focus();
  }else mount.querySelector('#rdMenuSearch')?.focus();
 }
 function decorate(){
  const mount=document.getElementById('app');if(!mount)return;
  for(const entry of inside(mount,'.login-choice-card[data-choice]')){
   apply(entry.querySelector('.login-choice-icon'),
    entry.dataset.choice==='staff'?'users-round':
    entry.dataset.choice==='student'?'graduation-cap':'heart-handshake');
  }
  for(const link of inside(mount,'.rd-sidebar-link[data-tab]')){
   apply(link.querySelector('.rd-sidebar-symbol'),iconFor(link.dataset.tab));
  }
  for(const grp of inside(mount,'.rd-sidebar-group[data-nav-group]')){
   apply(grp.querySelector('.rd-sidebar-group-heading > span:first-child'),iconFor(grp.dataset.navGroup));
  }
  for(const btn of inside(mount,'.rd-mobile-bar button')){
   apply(btn.querySelector('.rd-mobile-icon'),
     btn.id==='rdOpenMobileMenu'?'menu':iconFor(btn.dataset.tab||'dashboard'));
  }
  for(const btn of inside(mount,'.rd-mobile-sheet-grid button[data-tab]')){
   apply(btn.querySelector('span:first-child'),iconFor(btn.dataset.tab));
  }
  for(const btn of inside(mount,'.rd-portal-bottom button[data-portal-view],.rd-portal-bottom button[data-tab]')){
   apply(btn.querySelector('.rd-portal-nav-icon'),iconFor(btn.dataset.portalView||btn.dataset.tab||'home'));
  }
  // Portal markup may use data-portal-tab rather than data-portal-view.
  for(const btn of inside(mount,'.rd-portal-bottom button')){
   apply(btn.querySelector('.rd-portal-nav-icon'),
     iconFor(btn.dataset.portalView||btn.dataset.portalTab||btn.dataset.tab||'home'));
  }
  const current=mount.querySelector('.rd-sidebar-link[aria-current="page"]');
  apply(mount.querySelector('.rd-page-mark'),iconFor(current?.dataset.tab||'dashboard'));
  for(const btn of inside(mount,'.quick-action[data-quick-tab]')){
   apply(btn.querySelector('.quick-symbol'),iconFor(btn.dataset.quickTab));
  }
  for(const stat of inside(mount,'.rd-care-dash-stat')){
   const label=stat.querySelector('.rd-care-dash-stat-info small')?.textContent||'';
   const name=/นักเรียน/.test(label)?'graduation-cap':
    /ห้อง/.test(label)?'school':
    /รายวัน/.test(label)?'calendar-check':'book-open';
   apply(stat.querySelector('.stat-icon'),name);
  }
  for(const item of inside(mount,'.rd-care-dash-item')){
   const label=item.querySelector('.rd-care-dash-item-label')?.textContent||'';
   const name=/มาสาย/.test(label)?'clock-3':
    /ขาด|ตรวจสอบ/.test(label)?'circle-alert':
    /ลา/.test(label)?'file-text':'calendar-check';
   apply(item.querySelector('.rd-care-dash-item-icon'),name);
  }
  for(const btn of inside(mount,'.rd-mobile-header-actions button')){
   if(btn.id==='rdHeaderMenu')apply(btn,'menu');
   else if(btn.dataset.tab==='notifications')apply(btn,'bell');
  }
  apply(mount.querySelector('.rd-sidebar-search-symbol'),'search');
  apply(mount.querySelector('#sidebarToggle'),'menu');
  apply(mount.querySelector('#rdCloseMobileMenu'),'x');
  apply(mount.querySelector('.rd-portal-hero-mark'),'school');
  for(const button of inside(mount,'.rd-mobile-sheet-actions #rdMenuInstall'))applyButtonIcon(button,'download');
  for(const button of inside(mount,'.rd-mobile-sheet-actions #rdMenuLogout'))applyButtonIcon(button,'log-out');
  applyButtonIcon(mount.querySelector('#logout'),'log-out');
  applyButtonIcon(mount.querySelector('#refreshDashboard'),'refresh-cw');
  applyButtonIcon(mount.querySelector('#rdTruancyPrint'),'printer');
  const date=mount.querySelector('.top .rd-date-chip');
  if(date&&!date.dataset.rdModernIcon){
   date.dataset.rdModernIcon='calendar-days';
   const first=date.firstChild;
   if(first?.nodeType===3)first.textContent=first.textContent.replace(/^\s*📅\s*/, ' ');
   date.prepend(make('calendar-days'));
  }
  // Keep real user initials as the photo placeholder until a profile image
  // is provided; never substitute an unrelated stock person's photo.
  for(const avatar of inside(mount,'.rd-user-avatar')){
   avatar.classList.add('rd-modern-avatar');
  }
  for(const loading of inside(mount,'.rd-truancy-report-loading,.loading[role="status"]')){
   if(loading.dataset.rdModernLoading)continue;
   loading.dataset.rdModernLoading='1';loading.prepend(make('loader-circle'));
  }
  // Brand text is presentation only; never rewrite stored school or user data.
  for(const brand of inside(mount,
   '.rd-shell>.top .brand h1,.rd-side-brand strong,.login-choice-heading h1,.login-brand h1,'+
   '.rd-portal-school strong,.login-brand .brand-code,.login-choice-heading .brand-code,'+
   '.rd-portal-eyebrow,.rd-mobile-sheet-heading strong,.rd-mobile-account p,.rd-shell .foot')){
   if(brand.children.length===0&&brand.textContent.includes('RD CONNECT'))
    brand.textContent=brand.textContent.replace('RD CONNECT','RD Care');
  }
  addQuickSearch(mount);
  root.dataset.rdModernReady='1';
 }
 function applyButtonIcon(button,name){
  if(!button||button.dataset.rdModernButtonIcon===name)return;
  button.dataset.rdModernButtonIcon=name;
  // Only add a real icon to actual actions; preserve their Thai text and clicks.
  const first=button.firstChild;
  if(first?.nodeType===3)first.textContent=first.textContent
   .replace(/^\s*(?:↻|⬇️|↺|☰|🔔)\s*/u,' ');
  button.prepend(make(name));
 }
 let frame=0;
 function schedule(){
  if(frame)return;
  frame=(window.requestAnimationFrame||function(fn){return setTimeout(fn,16)})(()=>{
   frame=0;decorate();
  });
 }
 function start(){
  schedule();
  const target=document.querySelector('#app');
  if(!target)return;
  const targets='.rd-shell,.rd-sidebar-link,.rd-care-dashboard,.quick-action,'+
   '.rd-mobile-bar,.rd-mobile-sheet,.rd-portal-mobile,.rd-portal-bottom,.login-wrap';
  const observer=new MutationObserver(records=>{
   const relevant=records.some(record=>{
    if(record.target===target&&record.addedNodes.length)return true;
    for(const node of record.addedNodes){
     if(node.nodeType!==1||node.matches?.('.rd-lucide'))continue;
     if(node.matches?.(targets)||node.querySelector?.(targets))return true;
    }
    return false;
   });
   if(relevant)schedule();
  });
  observer.observe(target,{childList:true,subtree:true});
  window.addEventListener('pageshow',schedule,{passive:true});
  document.addEventListener('keydown',event=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
    event.preventDefault();focusSearch();
   }
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
 window.RDModernSchool={iconMarkup:name=>GLYPHS[name]?make(name).outerHTML:'',refresh:schedule};
})();
