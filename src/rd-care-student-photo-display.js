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
 const $=(s,root=document)=>root.querySelector(s);
 const idOf=v=>/^[1-9]\d{0,9}$/.test(String(v||''))?String(v):null;
 let scheduled=false,active=false,requestNumber=0;
 function slot(target,rawId,type='small'){
  const id=idOf(rawId);if(!target||!id)return;
  let s=$(':scope > .rd-photo-shared',target);
  if(!s){
   s=document.createElement('span');
   s.className='rd-photo-shared rd-photo-shared-'+type;
   s.setAttribute('aria-hidden','true');
   target.prepend(s);
  }
  if(s.dataset.rdPhotoId!==id){
   s.dataset.rdPhotoId=id;
   s.dataset.photoState='';
  }
  if(!s.dataset.photoState&&!s.querySelector('img')&&s.textContent!=='👤')s.textContent='👤';
 }
 function collect(){
  const staff=$('.rd-shell');
  if(staff){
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
 function paint(id){
  const info=stored.get(id);
  if(!info)return;
  document.querySelectorAll('[data-rd-photo-id]').forEach(s=>{
   if(s.dataset.rdPhotoId!==id)return;
   const state=info.version||'none';
   if(s.dataset.photoState===state)return;
   s.dataset.photoState=state;
   s.replaceChildren();
   if(!info.version){s.textContent='👤';return}
   const img=document.createElement('img');
   img.alt='';img.loading='lazy';img.decoding='async';
   img.src=api('api/student-photos/'+id+'/image?v='+encodeURIComponent(info.version));
   img.addEventListener('error',()=>{
    if(s.contains(img)){s.dataset.photoState='none';s.replaceChildren('👤')}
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
   const received=new Map((json.items||[]).map(x=>[String(x.id),String(x.photo_version||'')]));
   for(const id of ids){
    stored.set(id,{version:received.get(id)||null});
    paint(id);
   }
  }catch{
   // A failed request must never block attendance, scores or portal UI.
   if(seq===requestNumber)for(const id of ids){
    stored.set(id,{version:null});
    paint(id);
   }
  }finally{for(const id of ids)pending.delete(id)}
 }
 function inspect(){
  scheduled=false;
  const loggedIn=Boolean($('.rd-shell,.rd-portal-mobile'));
  if(!loggedIn){
   if(active){stored.clear();pending.clear();requestNumber++}
   active=false;
   return;
  }
  active=true;
  collect();
  const needed=new Set();
  document.querySelectorAll('[data-rd-photo-id]').forEach(s=>{
   const id=idOf(s.dataset.rdPhotoId);
   if(!id)return;
   if(stored.has(id))paint(id);
   else if(!pending.has(id))needed.add(id);
  });
  const list=[...needed];
  for(let start=0;start<list.length;start+=80){
   const group=list.slice(start,start+80);
   group.forEach(id=>pending.add(id));
   void lookup(group,requestNumber);
  }
 }
 function schedule(){
  if(scheduled)return;
  scheduled=true;
  queueMicrotask(inspect);
 }
 window.addEventListener('rd-student-photo-updated',event=>{
  const id=idOf(event.detail?.id);
  if(!id)return;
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
