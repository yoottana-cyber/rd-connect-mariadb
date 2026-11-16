'use strict';
/* Read-only shared student photo presentation. Every image and presence check
 * uses the same private, cookie-authenticated MariaDB routes as the editor.
 * Original archived school UI files are never altered. */
(()=>{
 const script=document.currentScript;
 if(!script)return;
 const base=new URL('.',script.src).pathname.replace(/\/original-ui\/$/,'/');
 const api=path=>base+path;
 const stored=new Map(),pending=new Set();
 // Limit photo metadata requests from large attendance/roster pages. The
 // private photo API still authorizes each pupil; no persistent cache.
 const PHOTO_BATCH_SIZE=80,MAX_ACTIVE_PHOTO_BATCHES=3;
 const photoQueue=[];
 let activeBatches=0;
 const $=(s,root=document)=>root.querySelector(s);
 const idOf=v=>/^[1-9]\d{0,9}$/.test(String(v||''))?String(v):null;
 let scheduled=false,active=false,requestNumber=0;

 // The full-size image uses the same HttpOnly-cookie-guarded, private WebP API.
 // Never open arbitrary image URLs, public file paths or unlinked pupil photos.
 let zoom=null,zoomTrigger=null,previousOverflow='';
 function photoUrl(source){
  try{
   const url=new URL(source,location.href);
   const prefix=api('api/student-photos/');
   if(url.origin!==location.origin||!url.pathname.startsWith(prefix))return null;
   if(!/^[1-9]\d{0,9}\/image$/.test(url.pathname.slice(prefix.length)))return null;
   return url.href;
  }catch{return null}
 }
 function closeZoom(){
  if(!zoom)return;
  document.removeEventListener('keydown',zoomKeyboard,true);
  zoom.remove();
  zoom=null;
  document.body.style.overflow=previousOverflow;
  if(zoomTrigger?.isConnected&&typeof zoomTrigger.focus==='function')zoomTrigger.focus({preventScroll:true});
  zoomTrigger=null;
 }
 function zoomKeyboard(e){
  if(!zoom)return;
  if(e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation();closeZoom();return;
  }
  if(e.key==='Tab'){
   // The dialog has only one keyboard control; prevent focus escaping behind it.
   e.preventDefault();e.stopImmediatePropagation();
   zoom.querySelector('.rd-photo-zoom-close')?.focus();
  }
 }
 function openZoom(trigger){
  const thumbnail=trigger?.matches?.('img.rd-photo-avatar')?trigger:trigger?.querySelector?.('img');
  if(!thumbnail)return;
  const safe=photoUrl(thumbnail.currentSrc||thumbnail.src);
  if(!safe)return;
  if(zoom)closeZoom();
  const modal=document.createElement('div');
  modal.className='rd-photo-zoom-backdrop';
  const dialog=document.createElement('section');
  dialog.className='rd-photo-zoom-dialog';
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-labelledby','rdPhotoZoomTitle');
  const head=document.createElement('div');
  head.className='rd-photo-zoom-head';
  const title=document.createElement('h2');
  title.id='rdPhotoZoomTitle';
  title.textContent='รูปนักเรียน';
  const close=document.createElement('button');
  close.type='button';close.className='rd-photo-zoom-close';
  close.textContent='ปิด ✕';
  close.addEventListener('click',closeZoom);
  head.append(title,close);
  const image=document.createElement('img');
  image.className='rd-photo-zoom-image';
  image.alt=thumbnail.alt||'รูปนักเรียนขนาดใหญ่';
  image.decoding='async';
  const feedback=document.createElement('p');
  feedback.className='rd-photo-zoom-note';
  feedback.setAttribute('role','status');
  const id=trigger.dataset.rdPhotoId;
  const details=stored.get(id)||{
   full_name:trigger.dataset.rdPhotoName,
   classroom_label:trigger.dataset.rdPhotoClassroom,
   roll_no:trigger.dataset.rdPhotoRoll
  };
  const name=document.createElement('strong');
  name.className='rd-photo-zoom-student-name';
  name.textContent=String(details.full_name||'ไม่ระบุชื่อ');
  const classroom=document.createElement('span');
  classroom.className='rd-photo-zoom-student-room';
  const classLabel=String(details.classroom_label||'ไม่ระบุชั้น');
  const roll=Number(details.roll_no);
  classroom.textContent='ชั้น '+classLabel+' · เลขที่ '+(Number.isInteger(roll)&&roll>0?roll:'ไม่ระบุ');
  feedback.append(name,classroom);
  image.addEventListener('error',()=>{
   image.hidden=true;
   feedback.textContent='ไม่สามารถเปิดรูปนี้ได้ กรุณาตรวจสอบการเข้าสู่ระบบหรือสิทธิ์การดูรูป';
  },{once:true});
  image.src=safe;
  dialog.append(head,image,feedback);
  modal.append(dialog);
  modal.addEventListener('click',e=>{if(e.target===modal)closeZoom()});
  zoomTrigger=trigger;
  previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  zoom=modal;
  document.body.append(modal);
  document.addEventListener('keydown',zoomKeyboard,true);
  close.focus();
 }
 // Capture prevents a photo tap within a score checkbox label, search result,
 // or student row from triggering that unrelated row action.
 document.addEventListener('click',event=>{
  if(zoom)return;
  const target=event.target?.closest?.('.rd-photo-shared[role="button"],img.rd-photo-avatar[role="button"]');
  if(!target)return;
  if(!target.matches('img.rd-photo-avatar')&&!target.querySelector('img'))return;
  event.preventDefault();event.stopPropagation();
  openZoom(target);
 },true);
 document.addEventListener('keydown',event=>{
  const target=event.target?.closest?.('.rd-photo-shared[role="button"],img.rd-photo-avatar[role="button"]');
  if(!target||!['Enter',' '].includes(event.key)||zoom)return;
  event.preventDefault();event.stopPropagation();
  openZoom(target);
 },true);

 function slot(target,rawId,type='small'){
  const id=idOf(rawId);if(!target||!id)return;
  let s=$(':scope > .rd-photo-shared',target);
  if(!s){
   s=document.createElement('span');
   s.className='rd-photo-shared rd-photo-shared-'+type;
   // The SVG icon observer must not convert this dynamic placeholder.
   s.setAttribute('data-rd-no-svg','');
   s.setAttribute('aria-hidden','true');
   target.prepend(s);
  }
  if(s.dataset.rdPhotoId!==id){
   s.dataset.rdPhotoId=id;
   s.dataset.photoState='';
  }
  // Existing spans may have been converted by a previously cached SVG module.
  // Never rewrite the replacement SVG back to an emoji: doing so creates a
  // MutationObserver microtask loop and freezes the whole staff tab.
  s.setAttribute('data-rd-no-svg','');
  if(!s.dataset.photoState&&!s.querySelector('img,svg,.rd-svg-icon-box')&&s.textContent!=='👤')s.textContent='👤';
 }
 function collect(){
  const staff=$('.rd-shell');
  if(staff){
   document.querySelectorAll('.late-qr-entry .rd-late-pupil-name[data-rd-late-photo]').forEach(name=>
    slot(name,name.dataset.rdLatePhoto,'late'));
   document.querySelectorAll('.student[data-id]').forEach(row=>
    slot($('.student-name',row),row.dataset.id));
   document.querySelectorAll('[data-admin-student-row]').forEach(row=>
    slot($('td:nth-child(2)',row),$('[data-edit-student]',row)?.dataset.editStudent));
   document.querySelectorAll('[data-search-student]').forEach(row=>
    slot($('.rd-search-result-name',row),row.dataset.searchStudent));
   document.querySelectorAll('.score-student-row').forEach(row=>
    slot($('label > span',row),$('[data-score-choice]',row)?.dataset.scoreChoice));
   document.querySelectorAll('.score-selected-chip').forEach(row=>
    slot(row,$('[data-score-remove]',row)?.dataset.scoreRemove));
   for(const selector of ['.rd-monitor-student-link[data-monitor-detail]',
    '[data-score-monitor-detail]']){
    document.querySelectorAll(selector).forEach(button=>{
     const id=button.dataset.monitorDetail||button.dataset.scoreMonitorDetail;
     const td=button.closest('td');
     if(td)slot(td,id);
    });
   }
  }
  const portal=$('.rd-portal-mobile');
  if(portal){
   const picker=$('#portalStudent',portal)||$('[data-portal-child-picker]',portal);
   const id=idOf(picker?.value);
   if(id){
    slot($('.rd-portal-hero',portal),id,'hero');
    const card=$('#portalStudent',portal)?.closest('.rd-portal-student-pick');
    slot(card,id,'card');
    if(portal.dataset.role==='student')
     slot($('.rd-portal-profile',portal),id,'profile');
   }
  }
 }
 function paint(id,targets){
  const info=stored.get(id);
  if(!info)return;
  // Inspect passes the current node directly; lookup passes a batch of
  // matching nodes, avoiding a full document query once per pupil.
  (targets||document.querySelectorAll('[data-rd-photo-id="'+id+'"]')).forEach(s=>{
   const state=info.version||'none';
   if(s.dataset.photoState===state)return;
   s.dataset.photoState=state;
   s.replaceChildren();
   if(!info.version){
    s.removeAttribute('role');s.removeAttribute('tabindex');
    s.setAttribute('aria-hidden','true');
    s.removeAttribute('aria-label');
    s.textContent='👤';return;
   }
   s.setAttribute('role','button');s.tabIndex=0;
   s.removeAttribute('aria-hidden');
   s.setAttribute('aria-label','ดูรูปนักเรียนขนาดใหญ่');
   const img=document.createElement('img');
   img.alt='';img.loading='lazy';img.decoding='async';
   img.src=api('api/student-photos/'+id+'/image?v='+encodeURIComponent(info.version));
   img.addEventListener('error',()=>{
    if(s.contains(img)){
     s.dataset.photoState='none';s.removeAttribute('role');s.removeAttribute('tabindex');
     s.setAttribute('aria-hidden','true');s.removeAttribute('aria-label');
     s.replaceChildren('👤')
    }
   },{once:true});
   s.append(img);
  });
 }
 async function lookup(ids,seq){
  try{
   const response=await fetch(api('api/student-photos/visible?ids='+ids.join(',')),{
    method:'GET',credentials:'same-origin',cache:'no-store'
   });
   if(!response.ok)throw Error('Photo presence unavailable');
   const json=await response.json();
   if(seq!==requestNumber)return;
   const received=new Map((json.items||[]).map(x=>[String(x.id),x]));
   for(const id of ids){
    const item=received.get(id);
    stored.set(id,{version:item?.photo_version||null,
     full_name:item?.full_name||'',classroom_label:item?.classroom_label||'',
     roll_no:item?.roll_no??null});
   }
   const receivedIds=new Set(ids);
   document.querySelectorAll('[data-rd-photo-id]').forEach(slot=>{
    const id=slot.dataset.rdPhotoId;
    if(receivedIds.has(id))paint(id,[slot]);
   });
  }catch{
   // A failed request must never block attendance, scores or portal UI.
   if(seq===requestNumber){
    for(const id of ids)stored.set(id,{version:null});
    const requested=new Set(ids);
    document.querySelectorAll('[data-rd-photo-id]').forEach(slot=>{
     const id=slot.dataset.rdPhotoId;
     if(requested.has(id))paint(id,[slot]);
    });
   }
  }finally{
   // An obsolete session must not clear a newer session's in-flight IDs.
   if(seq===requestNumber)for(const id of ids)pending.delete(id);
  }
 }
 function drainPhotoQueue(){
  while(activeBatches<MAX_ACTIVE_PHOTO_BATCHES&&photoQueue.length){
   const job=photoQueue.shift();
   if(job.seq!==requestNumber)continue;
   activeBatches++;
   void lookup(job.ids,job.seq).finally(()=>{
    if(job.seq!==requestNumber)return;
    activeBatches--;
    drainPhotoQueue();
   });
  }
 }
 function inspect(){
  scheduled=false;
  const loggedIn=Boolean($('.rd-shell,.rd-portal-mobile'));
  if(!loggedIn){
   if(active){
    closeZoom();stored.clear();pending.clear();requestNumber++;
    photoQueue.length=0;activeBatches=0;
   }
   active=false;
   return;
  }
  active=true;
  collect();
  const needed=new Set();
  document.querySelectorAll('[data-rd-photo-id]').forEach(s=>{
   const id=idOf(s.dataset.rdPhotoId);
   if(!id)return;
   if(stored.has(id))paint(id,[s]);
   else if(!pending.has(id))needed.add(id);
  });
  const list=[...needed];
  for(let start=0;start<list.length;start+=PHOTO_BATCH_SIZE){
   const group=list.slice(start,start+PHOTO_BATCH_SIZE);
   group.forEach(id=>pending.add(id));
   photoQueue.push({ids:group,seq:requestNumber});
  }
  drainPhotoQueue();
 }
 function schedule(){
  if(scheduled)return;
  scheduled=true;
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(inspect);
  else queueMicrotask(inspect);
 }
 window.addEventListener('rd-student-photo-updated',event=>{
  const id=idOf(event.detail?.id);
  if(!id)return;
  if(zoom)closeZoom();
  stored.delete(id);
  document.querySelectorAll('[data-rd-photo-id]').forEach(el=>{
   if(el.dataset.rdPhotoId===id)el.dataset.photoState='';
  });
  schedule();
 });
 new MutationObserver(schedule).observe($('#app')||document.body,{
  childList:true,subtree:true,attributes:false
 });
 schedule();
})();
