'use strict';
/* RD Care schoolwide menu colors. An optional UI enhancement only;
 * server enforces admin+CSRF and validates all stored hex colors.
 */
(()=>{
 const script=document.currentScript;if(!script)return;
 const scriptDir=new URL('.',script.src);
 const base=scriptDir.pathname.endsWith('/original-ui/')?new URL('../',scriptDir):scriptDir;
 const url=new URL('api/ui/menu-colors',base),meUrl=new URL('api/me',base);
 const names={
  overview:'ภาพรวม',attendance:'การเช็กชื่อและครูที่ปรึกษา',
  lateness:'งานมาสายและติดตาม',care:'พฤติกรรมและความดี',
  roster:'ทะเบียนและบัญชีผู้เรียน',report:'สถิติและรายงาน',
  follow:'แจ้งเตือนและตรวจสอบ',management:'ตั้งค่าและบริหารระบบ'
 };
 const defaults={
  overview:'#175cd3',attendance:'#047857',lateness:'#9a3412',
  care:'#7e22ce',roster:'#0f766e',report:'#334bbd',
  follow:'#be123c',management:'#475569'
 };
 const valid=/^#[0-9a-f]{6}$/i,keys=Object.keys(defaults);
 const clean=values=>{
  const out={};
  for(const key of keys){
   const candidate=values&&Object.hasOwn(values,key)?values[key]:null;
   out[key]=typeof candidate==='string'&&valid.test(candidate)?
    candidate.toLowerCase():defaults[key];
  }
  return out;
 };
 const luminance=color=>{
  const c=[1,3,5].map(start=>parseInt(color.slice(start,start+2),16)/255)
   .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return c[0]*0.2126+c[1]*0.7152+c[2]*0.0722;
 };
 // Max contrast with pure black or white is always at least 4.58:1.
 const ink=color=>{
  const l=luminance(color);
  return (l+0.05)/0.05>=1.05/(l+0.05)?'#000000':'#ffffff';
 };
 const apply=colors=>{
  const root=document.documentElement;
  for(const key of keys){
   const value=colors[key];
   root.style.setProperty('--rd-menu-'+key+'-bg',value);
   root.style.setProperty('--rd-menu-'+key+'-fg',ink(value));
  }
 };
 let saved={...defaults},draft={...defaults},ready=false,busy=false,checking=false,loadIssue='';
 apply(saved);
 const get=async endpoint=>{
  const response=await fetch(endpoint,{method:'GET',credentials:'same-origin',
   cache:'no-store',headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
 };
 const read=async()=>{
  try{
   const result=await get(url);
   if(!result||result.ok!==true||!result.menu_colors)throw Error('invalid_response');
   saved=clean(result.menu_colors);draft={...saved};ready=true;loadIssue='';apply(saved);sync();
  }catch(error){
   // Do not allow saving defaults while the real database is unavailable.
   ready=false;
   const reason=String(error?.message||'network_error');
   loadIssue=/^HTTP [0-9]{3}$/.test(reason)?reason:'ไม่สามารถเชื่อมต่อได้';
   sync();
  }
 };
 const different=()=>keys.some(key=>draft[key]!==saved[key]);
 function sync(){
  const panel=document.querySelector('#rdMenuColorPanel');if(!panel)return;
  panel.querySelectorAll('input[data-menu-category]').forEach(input=>{
   const key=input.dataset.menuCategory;
   if(keys.includes(key)&&input.value.toLowerCase()!==draft[key])input.value=draft[key];
  });
  const status=panel.querySelector('[data-menu-color-status]');
  if(status){
   status.textContent=!ready?'ยังโหลดสีจากระบบไม่ได้ ('+loadIssue+') กรุณากดลองโหลดใหม่':
    different()?'กำลังทดลองสี ยังไม่ได้บันทึกให้โรงเรียน':'ใช้ชุดสีที่บันทึกไว้แล้ว';
  }
  const save=panel.querySelector('.rd-menu-color-save');
  if(save)save.disabled=!ready||busy||!different();
  const reset=panel.querySelector('.rd-menu-color-reset');
  if(reset)reset.disabled=busy||!ready;
  const preset=panel.querySelector('.rd-menu-color-defaults');
  if(preset)preset.disabled=busy||!ready;
  const retry=panel.querySelector('.rd-menu-color-retry');
  if(retry)retry.disabled=busy;
 }
 const html=()=>'<section class="rd-menu-color-panel" id="rdMenuColorPanel" aria-label="สีหมวดเมนู">'+
  '<div class="rd-menu-color-head"><div><h3>🎨 สีแยกหมวดเมนู</h3>'+
  '<p>คลิกเลือกสีของแต่ละหมวด ดูตัวอย่างได้ทันที สีข้อความจะปรับให้ตัดกับพื้นหลังอัตโนมัติ</p></div></div>'+
  '<div class="rd-menu-color-grid">'+keys.map(key=>
   '<div class="rd-menu-color-row"><label for="rdColor_'+key+'">'+names[key]+'</label>'+
   '<input type="color" id="rdColor_'+key+'" data-menu-category="'+key+
   '" value="'+draft[key]+'" aria-label="เลือกสีหมวด '+names[key]+'"></div>'
  ).join('')+'</div><div class="rd-menu-color-actions">'+
  '<button type="button" class="rd-menu-color-save">บันทึกสีเมนูให้ทั้งโรงเรียน</button>'+
  '<button type="button" class="rd-menu-color-reset">ยกเลิกการทดลอง</button>'+
  '<button type="button" class="rd-menu-color-defaults">ใช้ชุดสีแนะนำ</button>'+ 
  '<button type="button" class="rd-menu-color-retry">ลองโหลดสีใหม่</button>'+ 
  '<span role="status" aria-live="polite" data-menu-color-status></span></div>'+
  '<p class="rd-menu-color-note">เฉพาะ Admin เปลี่ยนสีที่ใช้ร่วมกันได้ • ไม่เปลี่ยนสีสถานะ มา / สาย / ขาด / ลา</p></section>';
 function mount(){
  const existingTheme=document.getElementById('rdThemeAdminPanel');
  if(!existingTheme||!existingTheme.isConnected||
    document.getElementById('rdMenuColorPanel'))return;
  existingTheme.insertAdjacentHTML('afterend',html());
  const panel=document.getElementById('rdMenuColorPanel');
  if(!panel)return;
  panel.querySelectorAll('input[data-menu-category]').forEach(input=>{
   input.addEventListener('input',()=>{
    if(busy||!ready)return;
    const key=input.dataset.menuCategory;
    if(!keys.includes(key)||!valid.test(input.value))return;
    draft[key]=input.value.toLowerCase();apply(draft);sync();
   });
  });
  panel.querySelector('.rd-menu-color-reset').addEventListener('click',()=>{
   if(busy||!ready)return;
   draft={...saved};apply(draft);sync();
  });
  panel.querySelector('.rd-menu-color-defaults').addEventListener('click',()=>{
   if(busy||!ready)return;
   draft={...defaults};apply(draft);sync();
  });
  panel.querySelector('.rd-menu-color-retry').addEventListener('click',()=>{if(!busy)void read()});
  panel.querySelector('.rd-menu-color-save').addEventListener('click',async()=>{
   if(busy||!ready||!different())return;
   busy=true;sync();
   const status=panel.querySelector('[data-menu-color-status]');
   if(status)status.textContent='กำลังบันทึกสีเมนู…';
   try{
    const me=await get(meUrl);
    if(me.account?.role!=='admin'||typeof me.csrf!=='string'||!me.csrf)
     throw Error('admin_required');
    const response=await fetch(url,{method:'POST',credentials:'same-origin',
     cache:'no-store',headers:{'Content-Type':'application/json',
      Accept:'application/json','X-RD-CSRF':me.csrf},
     body:JSON.stringify({menu_colors:draft})});
    if(!response.ok)throw Error('save_failed');
    const result=await response.json();
    if(result.ok!==true||!result.menu_colors)throw Error('invalid_response');
    saved=clean(result.menu_colors);draft={...saved};apply(saved);
    if(status)status.textContent='บันทึกสีเมนูสำเร็จ ผู้ใช้อื่นจะเห็นสีใหม่เมื่อเปิดหน้าอีกครั้ง';
   }catch{
    draft={...saved};apply(saved);
    if(status)status.textContent='บันทึกไม่สำเร็จ ใช้สีเดิมต่อไป กรุณาลองอีกครั้ง';
   }finally{
    busy=false;sync();
   }
  });
  sync();
 }
 let queued=false;
 const check=()=>{
  if(queued||checking)return;
  queued=true;
  queueMicrotask(()=>{
   queued=false;checking=true;
   try{mount()}finally{checking=false}
  });
 };
 const attach=()=>{
  if(!document.body)return;
  new MutationObserver(check).observe(document.body,{childList:true,subtree:true});
  check();
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach,{once:true});
 else attach();
 void read();
})();