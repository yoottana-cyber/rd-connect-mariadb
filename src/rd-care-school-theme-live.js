'use strict';
/* RD Care theme control: CSS-only switching, no rewrite of existing UI modules.
 * The theme is one school-wide enum in app_settings; only Admin can save it.
 * GET is public so staff, student and guardian login pages use the same color.
 */
(()=>{
 const script=document.currentScript;
 if(!script)return;
 const scriptDir=new URL('.',script.src);
 const base=scriptDir.pathname.endsWith('/original-ui/')?
  new URL('../',scriptDir):scriptDir;
 const allowed=['green','burgundy','ocean'];
 const labels={green:'เขียวมรกต',burgundy:'แดงเลือดหมู',ocean:'น้ำเงิน'};
 const redLink=document.querySelector('link[data-rd-theme="burgundy"]');
 const apiUrl=new URL('api/ui/theme',base);
 const meUrl=new URL('api/me',base);
 const valid=t=>allowed.includes(t)?t:'green';
 let saved='green',draft='green',busy=false,checking=false;
 const apply=t=>{
  const theme=valid(t);
  // Disabled in HTML by default. Never flash a burgundy UI before settings load.
  if(redLink)redLink.media=theme==='burgundy'?'all':'not all';
  document.documentElement.setAttribute('data-rd-school-theme',theme);
 };
 const syncPanel=()=>{
  const panel=document.getElementById('rdThemeAdminPanel');
  if(!panel)return;
  panel.querySelectorAll('input[name="rdThemeChoice"]').forEach(input=>{
   input.checked=input.value===draft;
  });
  const hint=panel.querySelector('[data-theme-status]');
  if(hint)hint.textContent=draft===saved?
   'กำลังใช้งานธีม '+labels[saved]+' ทั้งโรงเรียน':
   'กำลังทดลองธีม '+labels[draft]+' (ยังไม่ได้บันทึก)';
 };
 apply('green');
 const get=async url=>{
  const r=await fetch(url,{method:'GET',credentials:'same-origin',
   cache:'no-store',headers:{'Accept':'application/json'}});
  if(!r.ok)throw Error('request_failed');
  return r.json();
 };
 void get(apiUrl).then(v=>{
  saved=valid(v.theme);draft=saved;apply(saved);syncPanel();
 }).catch(()=>{ /* Green remains the safe default if the DB is temporarily offline. */ });
 function panelHTML(){
  return '<section class="rd-theme-panel" id="rdThemeAdminPanel" aria-label="ธีมสีของระบบ">'+
   '<div class="rd-theme-panel-heading"><div><h3>🎨 ธีมสีของระบบ RD Care</h3>'+
   '<p>เลือกธีมสำหรับทุกบัญชี โดยใช้ฟอนต์ Sarabun เหมือนกันทุกธีม</p></div>'+
   '<span class="rd-theme-admin-only">เฉพาะผู้ดูแลระบบ</span></div>'+
   '<div class="rd-theme-options" role="radiogroup" aria-label="เลือกธีมสีเว็บไซต์">'+
   allowed.map(t=>'<label class="rd-theme-choice rd-theme-'+t+'">'+
    '<input type="radio" name="rdThemeChoice" value="'+t+'">'+
    '<span class="rd-theme-swatch" aria-hidden="true"><i></i><i></i><i></i></span>'+
    '<span class="rd-theme-choice-name">'+labels[t]+'</span></label>').join('')+
   '</div><div class="rd-theme-actions">'+
   '<button type="button" class="rd-theme-save">บันทึกธีมให้ทั้งโรงเรียน</button>'+
   '<button type="button" class="rd-theme-reset">ยกเลิกการทดลอง</button>'+
   '<span data-theme-status role="status" aria-live="polite"></span>'+
   '</div><p class="rd-theme-help">หลังบันทึก นักเรียน ผู้ปกครอง และครูจะเห็นธีมใหม่เมื่อรีเฟรชหรือเปิดแอปอีกครั้ง '+
   'สีแสดงสถานะการมาเรียนยังคงแยกตามความหมายเดิม</p></section>';
 }
 async function mountAdminPanel(node){
  if(checking||node.querySelector('#rdThemeAdminPanel'))return;
  checking=true;
  try{
   const me=await get(meUrl);
   if(me.account?.role!=='admin'){
    node.dataset.rdThemeNoAdmin='1';return;
   }
   if(!node.isConnected||node.querySelector('#rdThemeAdminPanel'))return;
   const host=node.querySelector('.rd-settings-tabs')||
    node.querySelector('.rd-settings-hero');
   if(!host)return;
   host.insertAdjacentHTML('afterend',panelHTML());
   const panel=node.querySelector('#rdThemeAdminPanel');
   let csrf=me.csrf||'';
   panel.querySelectorAll('input[name="rdThemeChoice"]').forEach(input=>{
    input.addEventListener('change',()=>{
     if(busy||!input.checked)return;
     draft=valid(input.value);
     apply(draft);syncPanel();
    });
   });
   const save=panel.querySelector('.rd-theme-save');
   const reset=panel.querySelector('.rd-theme-reset');
   const status=panel.querySelector('[data-theme-status]');
   reset.addEventListener('click',()=>{
    if(busy)return;
    draft=saved;apply(saved);syncPanel();
   });
   save.addEventListener('click',async()=>{
    if(busy)return;
    busy=true;save.disabled=true;reset.disabled=true;
    if(status)status.textContent='กำลังบันทึกธีม…';
    try{
     // Refresh CSRF from the current HttpOnly session, never trust a form value.
     const session=await get(meUrl);
     if(session.account?.role!=='admin'||!session.csrf)throw Error('admin_required');
     csrf=session.csrf;
     const response=await fetch(apiUrl,{method:'POST',
      credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json','Accept':'application/json',
       'X-RD-CSRF':csrf},
      body:JSON.stringify({theme:draft})});
     if(!response.ok)throw Error('save_failed');
     const value=await response.json();
     if(value.ok!==true||!allowed.includes(value.theme))throw Error('invalid_response');
     saved=value.theme;draft=saved;apply(saved);syncPanel();
     if(status)status.textContent='บันทึกสำเร็จ — ธีม '+labels[saved]+' ใช้กับทุกบัญชีเมื่อเปิดหน้าใหม่';
    }catch{
     draft=saved;apply(saved);syncPanel();
     if(status)status.textContent='บันทึกไม่สำเร็จ กรุณาเข้าสู่ระบบใหม่หรือทดลองอีกครั้ง';
    }finally{busy=false;save.disabled=false;reset.disabled=false}
   });
   syncPanel();
  }catch{
   // Existing Admin Settings works even when optional theme endpoint is offline.
  }finally{checking=false}
 }
 let queued=false;
 const check=()=>{
  if(queued)return;queued=true;
  queueMicrotask(()=>{
   queued=false;
   const node=document.querySelector('.rd-settings');
   // Leaving Settings must discard an unsaved site-wide color preview.
   if(!document.getElementById('rdThemeAdminPanel')&&draft!==saved&&!busy){
    draft=saved;apply(saved);
   }
   if(node&&!node.querySelector('#rdThemeAdminPanel')&&!node.dataset.rdThemeNoAdmin)
    void mountAdminPanel(node);
  });
 };
 const attach=()=>{
  const target=document.body;
  if(!target)return;
  const observer=new MutationObserver(check);
  observer.observe(target,{subtree:true,childList:true});
  check();
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach,{once:true});
 else attach();
})();
