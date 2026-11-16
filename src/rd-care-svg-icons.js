'use strict';
/* RD Care SVG icon layer
   Render-only: converts presentation glyphs to inline SVG, including views
   dynamically mounted by the original ES modules and existing add-ons.
   Does not change API data, user inputs, roles or application events.
   No external icon fonts, CDN, or emoji fallback is used. */
(()=>{
 if(typeof document==='undefined'||typeof MutationObserver==='undefined')return;
 const NS='http://www.w3.org/2000/svg';
 const paths=Object.freeze({
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z"/><path d="M9 21v-8h6v8"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
  book:'<path d="M12 7c-3-2-6-2-9-1v13c3-1 6-1 9 1m0-13c3-2 6-2 9-1v13c-3-1-6-1-9 1V7Z"/>',
  graduation:'<path d="m2 9 10-5 10 5-10 5L2 9ZM6 11v5c3 3 9 3 12 0v-5M22 9v7"/>',
  users:'<path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 20v-2a4 4 0 0 0-3-3.87M16 2.13a4 4 0 0 1 0 7.75"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  building:'<rect x="3" y="7" width="18" height="14" rx="1"/><path d="m3 7 9-5 9 5M9 21v-6h6v6M7 11h1M16 11h1"/>',
  chart:'<path d="M4 20V11M10 20V5M16 20v-9M22 20V8M2 20h21"/>',
  trend:'<path d="m3 17 6-6 4 4 8-9M15 6h6v6"/>',
  search:'<circle cx="10.7" cy="10.7" r="7.3"/><path d="m16 16 5 5"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19 13.5a7 7 0 0 0 0-3l2-1.6-2-3.4-2.5 1a8 8 0 0 0-2.5-1.5L13.5 2h-4l-.5 3a8 8 0 0 0-2.5 1.5l-2.5-1-2 3.4 2 1.6a7 7 0 0 0 0 3l-2 1.6 2 3.4 2.5-1A8 8 0 0 0 9 19l.5 3h4l.5-3a8 8 0 0 0 2.5-1.5l2.5 1 2-3.4-2-1.6Z"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 12-2l2.4 5M4 12l2.4 5a7 7 0 0 0 12-2"/>',
  camera:'<path d="M4 7h3l2-3h6l2 3h3v13H4V7Z"/><circle cx="12" cy="13" r="3"/>',
  photo:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
  scale:'<path d="M12 3v18M5 7h14M7 7l-4 7h8L7 7ZM17 7l-4 7h8l-4-7ZM7 21h10"/>',
  leaf:'<path d="M20 4C8 4 4 9 4 16a4 4 0 0 0 4 4c7 0 12-6 12-16ZM4 20c2-5 7-9 12-11"/>',
  pin:'<path d="m9 3 6 0-1 6 4 4v2H6v-2l4-4-1-6ZM12 15v7"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  mobile:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  shield:'<path d="m12 2 9 4v6c0 5-3 8-9 10-6-2-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
  warning:'<path d="M12 3 2 21h20L12 3ZM12 9v5M12 18h.01"/>',
  document:'<path d="M6 2h8l5 5v15H6V2ZM14 2v6h5M9 13h7M9 17h7"/>',
  trash:'<path d="M4 7h16M10 3h4M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  print:'<path d="M7 8V3h10v5M6 18H4a2 2 0 0 1-2-2v-5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v5a2 2 0 0 1-2 2h-2M7 14h10v8H7v-8Z"/><path d="M18 11h.01"/>',
  download:'<path d="M12 3v13m-5-5 5 5 5-5M4 18v3h16v-3"/>',
  link:'<path d="M10 13a5 5 0 0 0 7 .3l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.3l-3 3a5 5 0 0 0 7 7l2-2"/>',
  star:'<path d="m12 2 3 6 7 .9-5 5 .9 7-5.9-3.3L6 21l1-7.1-5-5L9 8l3-6Z"/>',
  sparkle:'<path d="m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h.01M3 12h.01M3 18h.01"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/>',
  chat:'<path d="M21 12a9 9 0 0 1-9 9H4l2-5a9 9 0 1 1 15-4Z"/>',
  heart:'<path d="M20.8 8.2C20.8 14 12 20 12 20S3.2 14 3.2 8.2a5 5 0 0 1 8.8-3.1 5 5 0 0 1 8.8 3.1Z"/>',
  hospital:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M12 7v10M7 12h10"/>',
  cloud:'<path d="M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8H7Z"/>',
  arrowLeft:'<path d="m12 19-7-7 7-7M5 12h15"/>',
  arrowDown:'<path d="M12 3v14m-6-6 6 6 6-6M5 21h14"/>',
  timer:'<circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6M12 5V3"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  checkSquare:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/>',
  dotRed:'<circle cx="12" cy="12" r="8" fill="#b42343" stroke="none"/>',
  dotBlue:'<circle cx="12" cy="12" r="8" fill="#225bb8" stroke="none"/>',
  dotOrange:'<circle cx="12" cy="12" r="8" fill="#a65b0a" stroke="none"/>',
  dotWhite:'<circle cx="12" cy="12" r="8" fill="#fff" stroke="#53677a"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'
 });
 const aliases=[
 ['home','🏠 ⌂'],['calendar','📅 🗓 🗓️'],['check','✅ ✓ ☑ ✔'],
 ['clipboard','📝 📋'],['book','📚 📘 📖'],['graduation','🎓 🎒'],
 ['users','👥 👨‍👩‍👧 🤝'],['user','👤 🧑 👩‍🏫 🧑‍🏫 👨‍🏫 ♙'],
 ['clock','⏰ 🕒 🕘 ◷ ⏱'],['bell','🔔 ♧'],['building','🏫'],
 ['chart','📊 📈 ▦'],['trend','📉'],['search','🔍 🔎 ⌕'],
 ['settings','⚙ ⚙️ ☷'],['menu','☰'],['close','✕ ❌'],
 ['refresh','🔄 ↻'],['camera','📷 📸'],['photo','🖼 🖼️'],
 ['scale','⚖ ⚖️'],['leaf','🌱 🌿'],['pin','📌 📍'],['mail','✉ ✉️ 📨'],
 ['mobile','📱 📲'],['shield','🛡 🛡️'],['warning','⚠ ⚠️ 🚨'],
 ['document','📄 📑 🧾'],['trash','🗑 🗑️'],['print','🖨 🖨️'],
 ['download','📥 ⬇ ⬇️'],['link','🔗'],['star','⭐ ★ 🌟'],
 ['sparkle','✦ ✨'],['list','☷'],['table','▤'],
 ['chat','💬'],['heart','💚 ❤️'],['hospital','🩺'],['cloud','☁ ☁️'],
 ['arrowLeft','←'],['arrowDown','⇩'],['timer','⌁'],
 ['target','◎ 🎯'],['checkSquare','☑'],['dotRed','🔴'],
 ['dotBlue','🔵'],['dotOrange','🟠'],['dotWhite','⚪']
 ];
 const symbols=new Map();
 for(const [name,variants] of aliases)
  for(const symbol of variants.split(' '))
   symbols.set(symbol.replace(/[\uFE0E\uFE0F]/g,''),name);
 const captions={home:'หน้าหลัก',calendar:'ปฏิทิน',check:'ยืนยัน',clipboard:'รายการ',
  book:'การเรียน',graduation:'นักเรียน',users:'บุคลากร',user:'ผู้ใช้',
  clock:'เวลา',bell:'แจ้งเตือน',building:'โรงเรียน',chart:'สถิติ',
  search:'ค้นหา',settings:'ตั้งค่า',menu:'เมนู',close:'ปิด',refresh:'โหลดใหม่',
  camera:'กล้อง',photo:'รูปภาพ',scale:'คะแนนพฤติกรรม',
  leaf:'ส่งเสริมนักเรียน',pin:'ติดตาม',mail:'ข้อความ',mobile:'มือถือ',
  warning:'แจ้งเตือน',document:'เอกสาร',trash:'ลบ',print:'พิมพ์',
  download:'ดาวน์โหลด',link:'ลิงก์',star:'คะแนนความดี',target:'สถานะ'};
 const pictograph=/\p{Extended_Pictographic}/u;
 // Fast constant-time prefilter: do not compare every body text node against
 // dozens of alias strings on each MutationObserver pass.
 const glyphCandidate=/[\p{Extended_Pictographic}⌂✓☑✔♙◷♧▦⌕☷✕↻✉⬇✦▤←⇩⌁◎★☰]/u;
 const decorativeIcon='.rd-mobile-icon,.rd-portal-metric-icon,.rd-portal-bottom button span,.rd-sidebar-symbol,.quick-symbol,.stat-icon,.rd-care-dash-stat-icon,.rd-portal-quick-icon,.rd-portal-section-symbol,.rd-affairs-hero-icon,.rd-hero-avatar';
 const variation=/[\uFE0E\uFE0F]/g;
 const seg=typeof Intl!=='undefined'&&typeof Intl.Segmenter==='function'?
  new Intl.Segmenter('th',{granularity:'grapheme'}):null;
 const skip='svg,script,style,noscript,textarea,option,pre,code,[contenteditable],[data-rd-no-svg],.rd-svg-icon-box,.rd-photo-shared';
 function svgFor(name){
  const icon=document.createElementNS(NS,'svg');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('fill','none');
  icon.setAttribute('stroke','currentColor');
  icon.setAttribute('stroke-width','2');
  icon.setAttribute('stroke-linecap','round');
  icon.setAttribute('stroke-linejoin','round');
  icon.setAttribute('focusable','false');
  icon.setAttribute('aria-hidden','true');
  icon.setAttribute('class','rd-svg-icon');
  icon.innerHTML=paths[name]||paths.info;
  const box=document.createElement('span');
  box.className='rd-svg-icon-box';
  box.setAttribute('data-rd-svg-icon',name);
  box.setAttribute('aria-hidden','true');
  box.appendChild(icon);
  return box;
 }
 function iconName(part,parent){
  const clean=part.replace(variation,'');
  if(clean==='©'||clean==='®'||clean==='™')return null;
  if(symbols.has(clean))return symbols.get(clean);
  if(clean==='!'&&parent.matches('.rd-mobile-icon,.rd-portal-metric-icon,.rd-portal-bottom button span'))return 'warning';
  // Unknown emojis in pupil names, messages and free-form notes are content,
  // not decorative icon controls: preserve their meaning instead of showing info.
  if(pictograph.test(part)&&parent.matches(decorativeIcon))return 'info';
  return null;
 }
 function graphemes(value){
  return seg?Array.from(seg.segment(value),e=>e.segment):
   value.match(/(?:\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)|[\s\S]/gu)||[];
 }
 function convert(node){
  if(node.nodeType!==3||!node.parentElement)return;
  const parent=node.parentElement;
  if(parent.closest(skip))return;
  const value=node.nodeValue||'';
  if(!glyphCandidate.test(value)&&!(value.includes('!')&&parent.matches(decorativeIcon)))return;
  const parts=graphemes(value), rendered=[];
  let changed=false;
  for(const part of parts){
   const name=iconName(part,parent);
   if(name){rendered.push({name,part});changed=true;}
   else rendered.push({part});
  }
  if(!changed)return;
  const lone=rendered.filter(x=>x.name).length===1&&value.trim()===rendered.find(x=>x.name).part;
  if(lone){
   const button=parent.closest('button');
   if(button&&!button.hasAttribute('aria-label')&&button.textContent.trim()===value.trim())
    button.setAttribute('aria-label',captions[rendered.find(x=>x.name).name]||'เมนู');
  }
  const frag=document.createDocumentFragment();
  let plain='';
  const flush=()=>{if(plain){frag.appendChild(document.createTextNode(plain));plain='';}};
  for(const item of rendered){
   if(!item.name){plain+=item.part;continue;}
   flush();frag.appendChild(svgFor(item.name));
  }
  flush();
  node.parentNode.replaceChild(frag,node);
 }
 // DOM additions are frequent during attendance rendering. Avoid unbounded
 // microtask loops: collect text once per added subtree, then convert a bounded
 // number per animation frame so teacher interactions and browser paint can run.
 const FRAME_TEXT_LIMIT=120;
 const FRAME_ROOT_LIMIT=48;
 // A TreeWalker is lazy in browsers. Keep only its cursor rather than eagerly
 // allocating an array of every text node in a 1,700+ pupil table.
 function scan(root){
  if(root.nodeType===3){
   let unread=true;
   return {nextNode(){if(!unread)return null;unread=false;return root;}};
  }
  if(root.nodeType!==1||root.matches(skip)||root.closest('.rd-svg-icon-box'))return null;
  return document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 }
 function start(){
  if(!document.body)return;
  const pending=new Set(),jobs=[];
  let queued=false;
  const hasIcon=text=>glyphCandidate.test(text||'')||String(text||'').includes('!');
  const enqueue=node=>{
   if(!node||!node.isConnected||![1,3].includes(node.nodeType))return;
   if(node.nodeType===3){
    if(!hasIcon(node.nodeValue)||node.parentElement?.closest(skip))return;
   }else if(node.matches(skip)||node.closest('.rd-svg-icon-box'))return;
   // Only keep the highest pending subtree, not overlapping new descendants.
   for(const candidate of pending)if(candidate===node||
    (candidate.nodeType===1&&candidate.contains?.(node)))return;
   for(const candidate of pending)if(node.nodeType===1&&node.contains?.(candidate))
    pending.delete(candidate);
   pending.add(node);
  };
  const schedule=()=>{
   if(queued)return;
   queued=true;
   if(typeof requestAnimationFrame==='function')requestAnimationFrame(flush);
   else queueMicrotask(flush);
  };
  function flush(){
   queued=false;
   let visited=0,rootsOpened=0;
   while(visited<FRAME_TEXT_LIMIT){
    if(!jobs.length){
     // Many individually inserted rows must not create thousands of walkers
     // in one frame, even when the rows contain no icon text.
     if(!pending.size||rootsOpened>=FRAME_ROOT_LIMIT)break;
     const root=pending.values().next().value;
     pending.delete(root);
     rootsOpened++;
     if(!root.isConnected)continue;
     const cursor=scan(root);
     if(cursor)jobs.push({cursor,next:cursor.nextNode()});
     continue;
    }
    const job=jobs[0],node=job.next;
    if(!node){jobs.shift();continue}
    // Prefetch before replacing the current text node. A TreeWalker whose
    // current node was removed from the DOM may otherwise stop prematurely.
    job.next=job.cursor.nextNode();
    if(node.isConnected)convert(node);
    visited++;
   }
   if(jobs.length||pending.size)schedule();
  }
  const observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.type==='characterData')enqueue(record.target);
    else for(const node of record.addedNodes)enqueue(node);
   }
   if(pending.size)schedule();
  });
  observer.observe(document.body,{childList:true,characterData:true,subtree:true});
  enqueue(document.body);
  flush();
 }

 if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',start,{once:true});
 else start();
})();