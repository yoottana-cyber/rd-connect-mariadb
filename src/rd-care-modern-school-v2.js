/* RD Care V2 interaction shell. No API, permission, or storage changes. */
(function(){
 'use strict';
 const ROOT='#app .rd-shell';
 let frame=0;
 let dialog=null;
 let lastTrigger=null;
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
 };
 function staff(){return document.querySelector(ROOT)}
 function navItems(){
  const shell=staff();
  if(!shell)return [];
  const found=new Map();
  for(const button of shell.querySelectorAll('#rdSidebarNav button[data-tab]')){
   if(button.disabled||!button.dataset.tab)continue;
   if(!found.has(button.dataset.tab)){
    const label=button.querySelector('.rd-sidebar-label')?.textContent?.trim()||button.textContent.trim();
    found.set(button.dataset.tab,{button,label});
   }
  }
  return Array.from(found.values());
 }
 function setupDialog(){
  if(dialog&&dialog.isConnected)return dialog;
  dialog=el('dialog','rd-v2-command');
  dialog.id='rdV2Command';
  dialog.setAttribute('aria-label','ค้นหาเมนู RD Care');
  dialog.innerHTML='<div class="rd-v2-command-inner"><div class="rd-v2-command-title"><strong>ค้นหาเมนู</strong><button type="button" data-v2-close aria-label="ปิดค้นหา">ปิด ✕</button></div><input class="rd-v2-command-input" type="search" autocomplete="off" placeholder="พิมพ์ชื่อเมนูที่ต้องการ..." aria-label="ค้นหาจากเมนูที่ได้รับสิทธิ์"></div><div class="rd-v2-command-results" id="rdV2Results" role="list"></div><div class="rd-v2-command-hint">Ctrl + K เพื่อค้นหา · Esc เพื่อปิด · Enter เพื่อเปิดเมนู</div>';
  const input=dialog.querySelector('input');
  input.addEventListener('input',()=>showResults(input.value));
  dialog.querySelector('[data-v2-close]').addEventListener('click',close);
  dialog.addEventListener('click',e=>{if(e.target===dialog)close()});
  dialog.addEventListener('close',()=>{if(lastTrigger?.isConnected)lastTrigger.focus({preventScroll:true});lastTrigger=null});
  dialog.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&!dialog.showModal){close();return}
   if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
   const buttons=Array.from(dialog.querySelectorAll('.rd-v2-command-results button'));
   if(!buttons.length)return;
   const index=buttons.indexOf(document.activeElement);
   const next=event.key==='ArrowDown'?index+1:index-1;
   buttons[(next+buttons.length)%buttons.length]?.focus();
   event.preventDefault();
  });
  document.body.append(dialog);
  return dialog;
 }
 function showResults(term){
  if(!dialog)return;
  const target=dialog.querySelector('#rdV2Results');
  const needle=String(term||'').trim().toLocaleLowerCase('th-TH');
  const matches=navItems().filter(x=>x.label.toLocaleLowerCase('th-TH').includes(needle));
  target.replaceChildren();
  if(!matches.length){target.append(el('p','rd-v2-command-empty','ไม่พบเมนูที่ค้นหา'));return}
  for(const item of matches.slice(0,45)){
   const button=el('button','','');
   button.type='button';button.setAttribute('role','listitem');
   button.append(el('span','',item.label),el('small','','เปิดเมนู'));
   button.addEventListener('click',()=>{
    close();
    if(item.button.isConnected&&!item.button.disabled)item.button.click();
   });
   target.append(button);
  }
 }
 function open(trigger){
  if(!staff())return;
  lastTrigger=trigger||document.activeElement;
  const popup=setupDialog();
  const input=popup.querySelector('input');
  input.value='';showResults('');
  if(typeof popup.showModal==='function'){if(!popup.open)popup.showModal()}
  else popup.setAttribute('open','');
  input.focus({preventScroll:true});
 }
 function close(){
  if(!dialog)return;
  if(typeof dialog.close==='function'&&dialog.open)dialog.close();
  else {dialog.removeAttribute('open');if(lastTrigger?.isConnected)lastTrigger.focus();lastTrigger=null}
 }
 function updateShell(){
  const shell=staff();
  if(!shell)return;
  const top=shell.querySelector(':scope > .top');
  if(!top)return;
  let context=top.querySelector('#rdV2PageContext');
  if(!context){
   context=el('div','rd-v2-page-context');context.id='rdV2PageContext';
   context.append(el('small','','RD CARE  /  SCHOOL WORKSPACE'),el('strong','','ภาพรวม'));
   top.prepend(context);
  }
  const selected=shell.querySelector('.rd-sidebar-link[aria-current="page"],.rd-sidebar-link.active');
  const current=selected?.querySelector('.rd-sidebar-label')?.textContent?.trim()||'หน้าหลัก';
  const title=context.querySelector('strong');
  if(title.textContent!==current)title.textContent=current;
  const user=top.querySelector('.user');
  if(user&&!top.querySelector('#rdModernSearchButton')){
   const button=el('button','rd-modern-search-trigger','⌕  ค้นหาเมนู');
   button.type='button';button.id='rdModernSearchButton';
   button.title='ค้นหาเมนู (Ctrl+K)';
   button.setAttribute('aria-label','ค้นหาเมนู');
   user.prepend(button);
  }
  document.documentElement.dataset.rdV2Ready='1';
 }
 function schedule(){
  if(frame)return;
  const raf=window.requestAnimationFrame||function(fn){return setTimeout(fn,16)};
  frame=raf(()=>{frame=0;updateShell()});
 }
 function start(){
  schedule();
  const mount=document.querySelector('#app');
  if(mount&&typeof MutationObserver==='function'){
   const watcher=new MutationObserver(records=>{
    if(records.some(record=>Array.from(record.addedNodes).some(node=>
      node.nodeType===1&&(node.matches?.('.rd-shell,.rd-sidebar-link')||
       node.querySelector?.('.rd-shell,.rd-sidebar-link')))))schedule();
   });
   watcher.observe(mount,{childList:true,subtree:true});
  }
  document.addEventListener('click',event=>{
   const trigger=event.target.closest?.('#rdModernSearchButton');
   if(trigger&&staff()){
    event.preventDefault();event.stopImmediatePropagation();open(trigger);
   }
  },true);
  document.addEventListener('keydown',event=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&staff()){
    event.preventDefault();event.stopImmediatePropagation();open(document.activeElement);
   }
  },true);
  window.addEventListener('pageshow',schedule,{passive:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
 window.RDCareV2={openSearch:open,refresh:schedule};
})();