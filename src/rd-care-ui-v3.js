/* RD Care UI V3: staff-only presentation adapter. No API or authorization changes. */
(function(){
 'use strict';
 if(document.documentElement.dataset.rdUi!=='v3')return;
 let queued=false,dialog=null,trigger=null,observer=null;
 const qs=(s,root=document)=>root.querySelector(s);
 const qsa=(s,root=document)=>Array.from(root.querySelectorAll(s));
 const node=(tag,cls,txt)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;
  if(txt!==undefined)n.textContent=txt;return n;
 };
 const shell=()=>qs('#app .rd-shell[data-rd-ui="v3"]');
 function allowed(){
  const seen=new Set();
  return qsa('#rdSidebarNav button[data-tab]',shell()||document).filter(button=>{
   const id=button.dataset.tab;
   if(!id||button.disabled||seen.has(id))return false;
   seen.add(id);return true;
  }).map(button=>({
   button,id:button.dataset.tab,
   title:qs('.rd-sidebar-label',button)?.textContent?.trim()||button.textContent.trim()
  }));
 }
 function createDialog(){
  if(dialog?.isConnected)return dialog;
  dialog=node('dialog','rd-v3-command');dialog.id='rdV3Command';
  dialog.setAttribute('aria-label','ค้นหาเมนู RD Care');
  dialog.innerHTML='<div class="rd-v3-command-header"><strong>ค้นหาเมนู RD Care</strong>'+
   '<button type="button" data-v3-close aria-label="ปิดการค้นหา">✕</button></div>'+
   '<input type="search" aria-label="ค้นหาเมนูที่ได้รับสิทธิ์" placeholder="พิมพ์ชื่อเมนู...">'+
   '<div class="rd-v3-command-results"></div>'+
   '<div class="rd-v3-command-note">Ctrl+K เพื่อค้นหา · Enter เพื่อเลือก · Esc เพื่อปิด</div>';
  const input=qs('input',dialog);
  input.addEventListener('input',()=>results(input.value));
  qs('[data-v3-close]',dialog).addEventListener('click',closeSearch);
  dialog.addEventListener('click',e=>{if(e.target===dialog)closeSearch()});
  dialog.addEventListener('close',()=>{
   if(trigger?.isConnected)trigger.focus({preventScroll:true});trigger=null;
  });
  dialog.addEventListener('keydown',e=>{
   if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
   const options=qsa('.rd-v3-command-results button',dialog);
   if(!options.length)return;
   const pos=options.indexOf(document.activeElement);
   if(e.key==='Enter'&&document.activeElement===input){
    e.preventDefault();options[0].click();return;
   }
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    const next=(pos+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
    options[next].focus();
   }
  });
  document.body.appendChild(dialog);return dialog;
 }
 function results(term){
  if(!dialog)return;
  const list=qs('.rd-v3-command-results',dialog);
  list.replaceChildren();
  const filter=String(term||'').trim().toLocaleLowerCase('th-TH');
  const matches=allowed().filter(x=>x.title.toLocaleLowerCase('th-TH').includes(filter));
  if(!matches.length){list.appendChild(node('p','rd-v3-command-empty','ไม่พบเมนูที่ได้รับสิทธิ์'));return}
  for(const item of matches.slice(0,50)){
   const b=node('button','','');b.type='button';
   b.append(node('span','',item.title),node('small','','เปิดเมนู'));
   b.addEventListener('click',()=>{
    closeSearch();
    if(item.button.isConnected&&!item.button.disabled)item.button.click();
   });
   list.appendChild(b);
  }
 }
 function openSearch(source){
  if(!shell())return;
  trigger=source||document.activeElement;
  const d=createDialog();
  const input=qs('input',d);input.value='';results('');
  if(typeof d.showModal==='function'){if(!d.open)d.showModal()}
  else d.setAttribute('open','');
  input.focus({preventScroll:true});
 }
 function closeSearch(){
  if(!dialog)return;
  if(dialog.open&&typeof dialog.close==='function')dialog.close();
  else {dialog.removeAttribute('open');if(trigger?.isConnected)trigger.focus();trigger=null}
 }
 const ICON_MAP={
  dashboard:'layout-dashboard',attendance:'calendar-check',
  periodAttendance:'clipboard-check',periodCheckin:'clipboard-check',
  myTimetable:'book-open',advisorCenter:'users-round',
  studentAffairs:'heart-handshake',late:'clock-3',lateGate:'scan-line',
  behavior:'shield-check',scoreMonitor:'chart-column',
  adjustment:'heart-handshake',good:'award',alerts:'circle-alert',
  studentStatistics:'chart-column',adminStudents:'graduation-cap',
  studentPhotos:'camera',portalStudentAccounts:'graduation-cap',
  portalGuardianAccounts:'users-round',portalGuardianLinks:'users-round',
  notifications:'bell',admin:'settings-2',schoolSettings:'settings-2',
  timetableAudit:'calendar-check',termSnapshots:'book-open',
  overview:'layout-dashboard',attendanceGroup:'calendar-check',
  lateness:'clock-3',care:'heart-handshake',roster:'graduation-cap',
  report:'chart-column',follow:'bell',management:'settings-2',
  lateStatistics:'chart-column',lateFollowups:'clock-3',
  studentHistory:'file-text',truancyReport:'file-text',
  executive:'layout-dashboard'
 };
 function applyIcon(target,name){
  if(!target||target.dataset.rdV3Icon===name)return;
  const paths=window.__RD_MODERN_LUCIDE_PATHS__||{};
  const data=paths[name]||paths['file-text'];
  if(!data)return;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,val] of Object.entries({
   viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',
   stroke:'currentColor','stroke-width':'1.9',
   'stroke-linecap':'round','stroke-linejoin':'round',
   'aria-hidden':'true',focusable:'false'
  }))svg.setAttribute(key,val);
  svg.classList.add('rd-lucide');
  // Only fragments from our bundled ISC-licensed Lucide asset, never user content.
  svg.innerHTML=data;
  target.replaceChildren(svg);
  target.dataset.rdV3Icon=name;
 }
 function decorateIcons(){
  const root=shell();if(!root)return;
  for(const item of qsa('.rd-sidebar-link[data-tab]',root)){
   applyIcon(qs('.rd-sidebar-symbol',item),ICON_MAP[item.dataset.tab]||'file-text');
  }
  for(const group of qsa('.rd-sidebar-group[data-nav-group]',root)){
   applyIcon(qs('.rd-sidebar-group-heading > span:first-child',group),
    ICON_MAP[group.dataset.navGroup]||'layout-dashboard');
  }
  for(const stat of qsa('.rd-care-dash-stat',root)){
   const name=qs('.rd-care-dash-stat-info small',stat)?.textContent||'';
   applyIcon(qs('.stat-icon',stat),/นักเรียน/.test(name)?'graduation-cap':
    /ห้อง/.test(name)?'school':/รายวัน/.test(name)?'calendar-check':'book-open');
  }
  for(const button of qsa('.quick-action[data-quick-tab]',root)){
   applyIcon(qs('.quick-symbol',button),ICON_MAP[button.dataset.quickTab]||'file-text');
  }
  for(const button of qsa('body > .rd-mobile-bar button')){
   applyIcon(qs('.rd-mobile-icon',button),
    button.id==='rdOpenMobileMenu'?'menu':ICON_MAP[button.dataset.tab]||'layout-dashboard');
  }
  for(const button of qsa('body > .rd-mobile-sheet .rd-mobile-sheet-grid button[data-tab]')){
   applyIcon(qs('span:first-child',button),ICON_MAP[button.dataset.tab]||'file-text');
  }
 }
 function updateTopbar(){
  const root=shell(),top=root&&qs(':scope > .top',root);if(!top)return;
  let context=qs('#rdV3PageContext',top);
  if(!context){
   context=node('div','rd-v3-page-context');context.id='rdV3PageContext';
   context.append(node('small','','RD Care / School Management'),node('strong','','หน้าหลัก'));
   top.prepend(context);
  }
  const active=qs('.rd-sidebar-nav .rd-sidebar-link[aria-current="page"],.rd-sidebar-nav .rd-sidebar-link.active',root);
  const title=qs('.rd-sidebar-label',active||root)?.textContent?.trim()||'หน้าหลัก';
  if(qs('strong',context).textContent!==title)qs('strong',context).textContent=title;
  if(!qs('#rdV3Search',top)){
   const button=node('button','rd-v3-search-trigger');button.id='rdV3Search';
   button.type='button';button.setAttribute('aria-label','ค้นหาเมนู');
   button.title='ค้นหาเมนู (Ctrl+K)';
   button.append(node('span','','⌕  ค้นหาเมนู'),node('kbd','','Ctrl K'));
   context.after(button);
  }
 }
 function updateMobileSearch(){
  const sheet=qs('body > .rd-mobile-sheet');
  if(!sheet)return;
  let input=qs('#rdV3MobileSearch',sheet);
  if(!input){
   input=node('input','rd-v3-mobile-search');input.id='rdV3MobileSearch';
   input.type='search';input.placeholder='ค้นหาเมนู...';input.autocomplete='off';
   input.setAttribute('aria-label','ค้นหาเมนูในหน้ารวมเมนู');
   qs('.rd-mobile-sheet-heading',sheet)?.after(input);
   input.addEventListener('input',()=>{
    const term=input.value.trim().toLocaleLowerCase('th-TH');
    for(const group of qsa('.rd-mobile-sheet-section',sheet)){
     let matches=0;
     for(const item of qsa('button[data-tab]',group)){
      const show=item.textContent.toLocaleLowerCase('th-TH').includes(term);
      item.hidden=!show;if(show)matches++;
     }
     group.hidden=Boolean(term)&&!matches;
    }
   });
  }
 }
 function decorate(){
  updateTopbar();updateMobileSearch();decorateIcons();
 }
 function schedule(){
  if(queued)return;queued=true;
  (window.requestAnimationFrame||((fn)=>setTimeout(fn,16)))(()=>{
   queued=false;decorate();
  });
 }
 function start(){
  schedule();
  const app=qs('#app');
  if(app&&typeof MutationObserver==='function'){
   observer=new MutationObserver(records=>{
    if(records.some(r=>r.addedNodes.length>0||r.removedNodes.length>0))schedule();
   });
   observer.observe(app,{childList:true,subtree:false});
  }
  document.addEventListener('click',event=>{
   const search=event.target.closest?.('#rdV3Search');
   if(search&&shell()){event.preventDefault();openSearch(search)}
  },true);
  document.addEventListener('keydown',event=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&shell()){
    event.preventDefault();openSearch(document.activeElement);return;
   }
   const sheet=qs('body > .rd-mobile-sheet:not([hidden])');
   if(event.key==='Tab'&&sheet&&sheet.contains(event.target)){
    const focus=qsa('button:not([disabled]):not([hidden]),input:not([disabled]):not([hidden]),a[href]',sheet)
     .filter(el=>el.getClientRects().length>0);
    if(focus.length){
     const first=focus[0],last=focus[focus.length-1];
     if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
     else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    }
   }
  },true);
  document.addEventListener('click',event=>{
   const menu=event.target.closest?.('body > .rd-mobile-sheet button[data-tab]');
   if(menu&&qs('body > .rd-mobile-sheet:not([hidden])')){
    qs('#rdCloseMobileMenu')?.click();
   }
  });
  window.addEventListener('pageshow',schedule,{passive:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();
