'use strict';
/* RD Care: independent student portrait editor for the LIVE original UI.
   Original modules and routes remain unmodified. No untrusted HTML injection. */
(()=>{
 const script=document.currentScript;
 if(!script)return;
 const url=new URL(script.src,location.href);
 const base=url.pathname.slice(0,url.pathname.lastIndexOf('/')+1).replace(/\/original-ui\/$/,'/');
 const endpoint=path=>base+path;
 let allowed=false,csrf='',lastShell=null,checking=false,dialog=null,loadSeq=0,roomId='',working=false;
 const $=s=>document.querySelector(s);
 const node=(tag,text='',cls='')=>{
  const x=document.createElement(tag);
  if(cls)x.className=cls;
  if(text)x.textContent=text;
  return x;
 };
 async function request(path,opts={}){
  const method=opts.method||'GET';
  const res=await fetch(endpoint(path),{
   method,credentials:'same-origin',cache:'no-store',
   headers:{...(method==='POST'?{'Content-Type':'application/json','X-RD-CSRF':csrf}:{})},
   ...(method==='POST'?{body:JSON.stringify(opts.data||{})}:{})
  });
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
   const errors={
    photo_upload_directory_unwritable:'เซิร์ฟเวอร์ยังไม่มีสิทธิ์เขียนโฟลเดอร์ upload/student-photos',
    photo_upload_directory_invalid:'โฟลเดอร์สำหรับรูปไม่ปลอดภัยหรือกำหนดไม่ถูกต้อง',
    photo_upload_write_failed:'บันทึกไฟล์บนเซิร์ฟเวอร์ไม่สำเร็จ กรุณาตรวจสิทธิ์โฟลเดอร์',
    not_assigned:'ไม่มีสิทธิ์ดูแลนักเรียนห้องนี้',forbidden:'บัญชีนี้ไม่มีสิทธิ์',
    csrf_required:'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
    photo_too_large_or_invalid:'รูปมีขนาดใหญ่เกินไป กรุณาเลือกรูปอื่น',
    photo_invalid_dimensions:'ขนาดภาพไม่ถูกต้อง',
    photo_must_be_webp:'รูปที่แปลงแล้วไม่ใช่ WebP กรุณาลองอีกครั้ง'
   };
   throw Error(errors[data.error]||data.error||('HTTP '+res.status));
  }
  return data;
 }
 function dispose(){
  if(!dialog)return;
  const current=dialog;dialog=null;loadSeq++;
  current.remove();
 }
 function close(){
  // Navigate with the native RD Care sidebar rather than dismissing a modal.
  const home=$('#rdSidebarNav [data-tab="dashboard"]')||$('[data-tab="dashboard"]');
  if(home&&dialog?.isConnected){home.click();return}
  dispose();
 }
 function status(text,error=false){
  const target=$('.rd-photo-status');
  if(!target)return;
  target.textContent=text;
  if(error)target.setAttribute('role','alert');
  else target.setAttribute('role','status');
 }
 async function toWebp(file){
  if(!file||file.size>8*1024*1024)throw Error('รูปต้นฉบับต้องไม่เกิน 8 MB');
  if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type) &&
     !(file.type==='' && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)))
   throw Error('รองรับ JPG, PNG, WebP หรือ HEIC (เมื่ออุปกรณ์เปิดได้)');
  let picture;
  try{
   if('createImageBitmap' in window){picture=await createImageBitmap(file)}
   else{
    const data=await new Promise((ok,no)=>{
     const reader=new FileReader();
     reader.onload=()=>ok(String(reader.result));
     reader.onerror=()=>no(Error('อ่านรูปภาพไม่ได้'));
     reader.readAsDataURL(file);
    });
    picture=await new Promise((ok,no)=>{
     const img=new Image();
     img.onload=()=>ok(img);img.onerror=()=>no(Error('เปิดรูปภาพไม่ได้'));
     img.src=data;
    });
   }
   const w=picture.width||picture.naturalWidth,h=picture.height||picture.naturalHeight;
   if(!w||!h||w*h>48000000)throw Error('ขนาดรูปภาพไม่เหมาะสม');
   const scale=Math.min(1,800/w,3200/h);
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(w*scale));
   canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext('2d');
   if(!ctx)throw Error('อุปกรณ์ไม่รองรับการปรับขนาดรูป');
   ctx.drawImage(picture,0,0,canvas.width,canvas.height);
   // Preserve the user's requested fixed 80% quality: do not silently lower it.
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.80));
   if(!blob||blob.type!=='image/webp')
    throw Error('เบราว์เซอร์นี้ไม่รองรับการแปลงเป็น WebP โปรดใช้ Chrome หรือ Edge รุ่นล่าสุด');
   if(blob.size>700*1024)
    throw Error('ไฟล์ WebP ขนาดใหญ่เกิน 700 KB กรุณาเลือกภาพที่มีรายละเอียดน้อยลง');
   return await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(Error('ไม่สามารถอ่านรูป WebP ได้'));
    reader.readAsDataURL(blob);
   });
  }finally{
   if(picture&&typeof picture.close==='function')picture.close();
  }
 }
 async function refresh(room,selected){
  const seq=++loadSeq;
  status('กำลังโหลดรายชื่อนักเรียน...');
  const grid=$('.rd-photo-grid');
  if(grid)grid.replaceChildren();
  try{
   const data=await request('api/student-photos/roster?classroom_id='+encodeURIComponent(room));
   if(seq!==loadSeq||!dialog)return;
   const rows=data.items||[];
   status('นักเรียน '+rows.length+' คน • มีรูป '+rows.filter(r=>r.has_photo).length+' คน');
   if(!rows.length){grid?.append(node('p','ไม่พบนักเรียนที่ใช้งานในห้องนี้'));return}
   for(const pupil of rows){
    const item=node('article','', 'rd-photo-item');
    const avatar=pupil.has_photo?node('img','','rd-photo-avatar'):node('span','👤','rd-photo-avatar rd-photo-placeholder');
    if(pupil.has_photo){
     avatar.alt='รูป '+pupil.full_name;
     avatar.loading='lazy';
     avatar.setAttribute('role','button');avatar.tabIndex=0;
     avatar.setAttribute('aria-label','ดูรูปใหญ่ของ '+pupil.full_name);
     avatar.dataset.rdPhotoId=String(pupil.id);
     avatar.dataset.rdPhotoName=String(pupil.full_name);
     avatar.dataset.rdPhotoClassroom=String($('.rd-photo-toolbar select')?.selectedOptions?.[0]?.textContent||'');
     avatar.dataset.rdPhotoRoll=String(pupil.roll_no);
     avatar.src=endpoint('api/student-photos/'+pupil.id+'/image?v='+encodeURIComponent(pupil.photo_version||'1'));
    }else avatar.setAttribute('aria-label','ยังไม่มีรูป');
    const info=node('div','','rd-photo-info');
    info.append(node('strong',pupil.full_name,'rd-photo-name'));
    info.append(node('span','เลขที่ '+pupil.roll_no+' · '+pupil.student_no,'rd-photo-meta'));
    const controls=node('div','','rd-photo-actions');
    const upload=node('button',pupil.has_photo?'เปลี่ยนรูป':'เพิ่มรูป');
    upload.type='button';
    const input=node('input','','rd-photo-file');
    input.type='file';input.accept='image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
    input.hidden=true;
    upload.addEventListener('click',()=>input.click());
    input.addEventListener('change',async()=>{
     const file=input.files?.[0];input.value='';
     if(!file)return;
     upload.disabled=true;working=true;
     status('กำลังปรับขนาดและบันทึกรูป '+pupil.full_name+'...');
     try{
      const image_base64=await toWebp(file);
      await request('api/student-photos/'+pupil.id,{method:'POST',data:{image_base64}});
      window.dispatchEvent(new CustomEvent('rd-student-photo-updated',{detail:{id:pupil.id}}));
      if(dialog)await refresh(room,pupil.id);
     }catch(error){status(error.message,true)}
     finally{upload.disabled=false;working=false}
    });
    controls.append(upload,input);
    if(pupil.has_photo){
     const del=node('button','ลบรูป','rd-photo-delete');
     del.type='button';
     del.addEventListener('click',async()=>{
      if(!confirm('ยืนยันลบรูปของ '+pupil.full_name+'?'))return;
      del.disabled=true;working=true;
      try{
       await request('api/student-photos/'+pupil.id+'/delete',{method:'POST',data:{}});
       window.dispatchEvent(new CustomEvent('rd-student-photo-updated',{detail:{id:pupil.id}}));
       if(dialog)await refresh(room,pupil.id);
      }catch(error){status(error.message,true);del.disabled=false}
      finally{working=false}
     });
     controls.append(del);
    }
    info.append(controls);
    item.append(avatar,info);
    grid?.append(item);
   }
  }catch(error){if(seq===loadSeq)status(error.message,true)}
 }
 async function open(){
  const host=$('#rdAddonPage[data-addon="photo"]');
  if(!host){
   const route=$('#rdSidebarNav [data-tab="studentPhotos"]')||$('[data-tab="studentPhotos"]');
   if(route)route.click();
   return;
  }
  if(dialog?.isConnected)return;
  if(dialog){dialog=null;loadSeq++}
  dialog=node('section','','rd-photo-page');
  const card=node('section','','rd-photo-dialog');
  card.setAttribute('aria-label','จัดการรูปนักเรียน');
  const head=node('div','','rd-photo-head');
  head.append(node('h2','📷 รูปนักเรียน'));
  const x=node('button','← กลับหน้าหลัก','rd-photo-close');x.type='button';x.addEventListener('click',close);
  head.append(x);
  const bar=node('div','','rd-photo-toolbar');
  const label=node('label','ห้องเรียน');
  const select=node('select');select.setAttribute('aria-label','เลือกห้องเรียน');
  bar.append(label,select);
  const help=node('p','ครูที่ปรึกษาจัดการรูปได้เฉพาะห้องของตนเอง · รองรับ JPG / PNG / WebP / HEIC (ตามอุปกรณ์) · ย่อกว้างไม่เกิน 800px และแปลงเป็น WebP คุณภาพ 80% ก่อนอัปโหลด','rd-photo-help');
  const state=node('div','กำลังตรวจสิทธิ์...','rd-photo-status');state.setAttribute('role','status');
  const grid=node('div','','rd-photo-grid');
  card.append(head,bar,help,state,grid);dialog.append(card);
  host.replaceChildren(dialog);
  select.focus();
  try{
   const data=await request('api/student-photos/rooms');
   if(!dialog)return;
   const rooms=data.items||[];
   if(!rooms.length){status('ยังไม่มีห้องเรียนที่คุณรับผิดชอบ กรุณาให้ผู้ดูแลระบบกำหนดครูที่ปรึกษา');return}
   for(const r of rooms){const option=node('option',r.label);option.value=r.id;select.append(option)}
   if(roomId&&rooms.some(r=>String(r.id)===roomId))select.value=roomId;
   roomId=select.value;
   select.addEventListener('change',()=>{roomId=select.value;void refresh(roomId)});
   await refresh(roomId);
  }catch(error){status(error.message,true)}
 }
 function install(){
  if(!allowed)return;
  // Make this a visible, permanent item directly beneath the Dashboard.
  // The old placement appended to the END of the long "care" section and
  // was hidden off-screen inside the scrolling sidebar.
  const nav=$('#rdSidebarNav')||$('.rd-sidebar-nav');
  if(nav&&!nav.querySelector('.rd-photo-nav')&&!nav.querySelector('[data-tab="studentPhotos"]')){
   const group=node('section','','rd-sidebar-group rd-photo-group');
   group.setAttribute('data-nav-group','photos');
   const b=node('button','','rd-sidebar-link rd-photo-nav');b.type='button';
   b.setAttribute('title','จัดการรูปนักเรียน');
   b.setAttribute('aria-label','รูปนักเรียน — เลือกห้องเรียนเพื่อเพิ่มหรือเปลี่ยนรูป');
   b.append(node('span','📷','rd-sidebar-symbol'),node('span','รูปนักเรียน','rd-sidebar-label'));
   b.addEventListener('click',open);
   group.append(b);
   const overview=nav.querySelector('[data-nav-group="overview"]');
   if(overview)overview.insertAdjacentElement('afterend',group);
   else nav.prepend(group);
  }
  // Admin-only shortcut adjacent to the school-wide student search.
  // It is visible without scrolling the dashboard or expanding the sidebar.
  const schoolSearch=$('.rd-global-search');
  if(schoolSearch&&!schoolSearch.querySelector('.rd-photo-top-shortcut')){
   const b=node('button','📷 จัดการรูปนักเรียน','rd-photo-top-shortcut');
   b.type='button';
   b.setAttribute('aria-label','จัดการรูปนักเรียนทุกห้อง');
   b.addEventListener('click',open);
   schoolSearch.append(b);
  }
  // Dashboard shortcut: easy to find even when the sidebar is collapsed.
  const quick=$('.rd-care-dash-shortcuts .quick-actions')||
   $('.rd-care-dash-shortcuts')||$('.smart-apps-card .quick-actions');
  if(quick&&!quick.querySelector('.rd-photo-dashboard')&&!quick.querySelector('[data-quick-tab="studentPhotos"]')){
   const b=node('button','','quick-action quick-teal rd-photo-dashboard');
   b.type='button';
   b.setAttribute('aria-label','รูปนักเรียน — เพิ่มหรือเปลี่ยนรูปนักเรียน');
   const symbol=node('span','📷','quick-symbol');
   symbol.setAttribute('aria-hidden','true');
   const content=node('span','','quick-text');
   content.append(node('strong','รูปนักเรียน'),node('small','เพิ่มหรือเปลี่ยนรูปนักเรียน'));
   b.append(symbol,content);
   b.addEventListener('click',open);
   quick.append(b);
  }
 }
 async function authorize(){
  if(checking)return;
  checking=true;
  try{
   const me=await request('api/me');
   allowed=['teacher','affairs','admin'].includes(me.account?.role);
   csrf=me.csrf||'';
   if(allowed)install();
  }catch{allowed=false;csrf=''}
  finally{checking=false}
 }
 let queued=false;
 function inspect(){
  queued=false;
  const shell=$('.rd-shell');
  if(!shell){
   lastShell=null;allowed=false;csrf='';
   dispose();
   return;
  }
  // The native SPA replaces its workspace on every menu transition.
  if(dialog&&!dialog.isConnected){dialog=null;loadSeq++}
  if(lastShell!==shell){
   lastShell=shell;allowed=false;csrf='';
   void authorize();
  }else install();
 }
 // Native navigation can open the photo editor even when the add-on's
 // optional /api/me authorization probe fails; the API still gates every read/write.
 window.RDStudentPhotos=Object.freeze({open,isBusy:()=>working});
 const observer=new MutationObserver(()=>{
  if(queued)return;queued=true;queueMicrotask(inspect);
 });
 observer.observe($('#app')||document.body,{childList:true,subtree:true});
 inspect();
})();
